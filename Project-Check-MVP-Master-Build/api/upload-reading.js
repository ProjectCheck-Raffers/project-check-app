/*
 * Upload reading: one photo or one drawing page per request, read by an AI vision model. OFF by default.
 *
 * Env vars (Vercel project settings):
 *   PROJECT_CHECK_UPLOAD_READING=on          turns the feature on (anything else: this route returns 404)
 *   GEMINI_API_KEY                           optional; direct Google Gemini API, takes priority over the AI Gateway (sent in a header, never logged)
 *   AI_GATEWAY_API_KEY                       optional; used when GEMINI_API_KEY is not set; if neither is set the Vercel OIDC token is used
 *   PROJECT_CHECK_UPLOAD_READING_MODEL       optional; defaults to gemini-2.5-flash (a leading 'google/' is accepted; any vision-capable model)
 *   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY   used to check the signed-in user's token
 *
 * Request:  POST JSON { name, dataUrl, page? }   header Authorization: Bearer <Supabase access token>
 *           (the older { images:[{name,dataUrl}] } form is accepted for exactly one image)
 * Response: { name, page, result:{ isDrawing, facts, doors, titleBlock, revision, elevationsShown, notes,
 *             drainCoverOrManhole, pylonOrOverheadLine, railwayLine, trees }, results:[result] }
 * One AI call per page returns the drawing facts AND the site features. Readings only cross-check the client's answers.
 */
const R=require('./_reading');
const rateCheck=R.makeRateLimiter(60,60000); // per IP per instance; one request per drawing page
const MAX_DATA_URL=3.5*1024*1024;
const PROMPT='You look at one site photo or one page of a building drawing. '+R.SCHEMA_TEXT+R.RULES;

const RETRY_STATUS=[408,429,500,502,503,504];
const BACKOFF_MS=[800,2000];
const BUDGET_MS=55000,ATTEMPT_MS=40000,MIN_ATTEMPT_MS=6000;
// Only temporary failures are retried: those gateway statuses, or no HTTP answer at all (network error, timeout).
function isTransient(e){
  if(!e)return false;
  if(Number.isInteger(e.status))return RETRY_STATUS.includes(e.status);
  return true;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function chatWithRetry(token,content){
  const t0=Date.now();
  for(let attempt=1;;attempt++){
    const left=BUDGET_MS-(Date.now()-t0);
    try{return await R.gatewayChat(token,content,Math.max(1000,Math.min(ATTEMPT_MS,left)))}
    catch(e){
      const wait=BACKOFF_MS[attempt-1];
      if(attempt>BACKOFF_MS.length||!isTransient(e)||BUDGET_MS-(Date.now()-t0)-wait<MIN_ATTEMPT_MS)throw e;
      R.logFail('gateway-retry','attempt='+attempt+' failed, '+(Number.isInteger(e.status)?'status='+e.status:'no response ('+((e&&e.name)||'error')+')')+', retrying in '+wait+'ms');
      await sleep(wait);
    }
  }
}

module.exports=async function uploadReading(request,response){
  response.setHeader('Cache-Control','private, no-store');
  if(!R.featureOn())return response.status(404).end();
  if(request.method!=='POST')return R.sendError(response,405,'Method not allowed. Use POST.',{Allow:'POST'});
  const auth=await R.verifyUser(request);
  if(!auth.ok)return R.sendError(response,auth.status,auth.status===401?'Sign in required':'Not available');
  if(!(await R.gateStage2(auth,response)))return;
  const wait=rateCheck(request);
  if(wait)return R.sendError(response,429,'Too many requests. Please try again shortly.',{'Retry-After':String(wait)});
  let body=request.body;
  if(typeof body==='string'){try{body=JSON.parse(body)}catch(e){body=null}}
  let image=body&&typeof body==='object'?body:null;
  if(image&&Array.isArray(image.images)){
    if(image.images.length!==1)return response.status(400).json({error:'Send one image per request'});
    image=image.images[0];
  }
  if(!image||typeof image.dataUrl!=='string'||!/^data:image\/(png|jpe?g|webp);base64,/i.test(image.dataUrl))return response.status(400).json({error:'Send one PNG, JPG or WebP dataUrl'});
  if(image.dataUrl.length>MAX_DATA_URL)return response.status(413).json({error:'Image too large'});
  const pageCheck=R.validateReadingPage(body&&body.page);
  if(!pageCheck.ok)return response.status(pageCheck.status).json({error:pageCheck.message});
  if(!(await R.gateDailyQuota(auth,response)))return;
  const token=await R.gatewayToken(request);
  if(!token){R.logFail('gateway','no gateway token available (upload-reading)');return response.status(404).end()}
  const name=String(image.name||'').slice(0,120),page=pageCheck.page;
  let step='gateway';
  try{
    const raw=await chatWithRetry(token,[{type:'text',text:PROMPT},{type:'image_url',image_url:{url:image.dataUrl}}]);
    step='parse';
    const parsed=R.parseJson(raw);
    if(!Object.keys(parsed).length)R.logFail('parse','model reply had no JSON object, length='+String(raw||'').length);
    const result=R.sanitiseReading(parsed);
    return response.status(200).json({name,page,result,results:[{name,...result}]});
  }catch(e){
    R.logFail(step,R.errInfo(e));
    return response.status(502).json({name,page,failed:true,error:'Could not read this page'});
  }
};

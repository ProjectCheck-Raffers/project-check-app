/*
 * Upload reading: one photo or one drawing page per request, read by an AI vision model. OFF by default.
 *
 * Env vars (Vercel project settings):
 *   PROJECT_CHECK_UPLOAD_READING=on          turns the feature on (anything else: this route returns 404)
 *   AI_GATEWAY_API_KEY                       optional; if not set the Vercel OIDC token is used (never sent to the browser or logged)
 *   PROJECT_CHECK_UPLOAD_READING_MODEL       optional; defaults to 'google/gemini-2.5-flash' (any vision-capable gateway model)
 *   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY   used to check the signed-in user's token
 *
 * Request:  POST JSON { name, dataUrl, page? }   header Authorization: Bearer <Supabase access token>
 *           (the older { images:[{name,dataUrl}] } form is accepted for exactly one image)
 * Response: { name, page, result:{ isDrawing, facts, doors, titleBlock, revision, elevationsShown, notes,
 *             drainCoverOrManhole, pylonOrOverheadLine, railwayLine, trees }, results:[result] }
 * One AI call per page returns the drawing facts AND the site features. Readings only cross-check the client's answers.
 */
const R=require('./_reading');
const MAX_DATA_URL=3.5*1024*1024;
const PROMPT='You look at one site photo or one page of a building drawing. '+R.SCHEMA_TEXT+R.RULES;

module.exports=async function uploadReading(request,response){
  response.setHeader('Cache-Control','private, no-store');
  if(!R.featureOn())return response.status(404).end();
  if(request.method!=='POST')return response.status(405).end();
  const auth=await R.verifyUser(request);
  if(!auth.ok)return response.status(auth.status).json({error:auth.status===401?'Sign in required':'Not available'});
  let body=request.body;
  if(typeof body==='string'){try{body=JSON.parse(body)}catch(e){body=null}}
  let image=body&&typeof body==='object'?body:null;
  if(image&&Array.isArray(image.images)){
    if(image.images.length!==1)return response.status(400).json({error:'Send one image per request'});
    image=image.images[0];
  }
  if(!image||typeof image.dataUrl!=='string'||!/^data:image\/(png|jpe?g|webp);base64,/i.test(image.dataUrl))return response.status(400).json({error:'Send one PNG, JPG or WebP dataUrl'});
  if(image.dataUrl.length>MAX_DATA_URL)return response.status(413).json({error:'Image too large'});
  const token=await R.gatewayToken(request);
  if(!token){R.logFail('gateway','no gateway token available (upload-reading)');return response.status(404).end()}
  const name=String(image.name||'').slice(0,120),page=Number.isFinite(Number(body&&body.page))?Number(body.page):null;
  let step='gateway';
  try{
    const raw=await R.gatewayChat(token,[{type:'text',text:PROMPT},{type:'image_url',image_url:{url:image.dataUrl}}],50000);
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

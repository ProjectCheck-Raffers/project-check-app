const S2=require('./_stage2-mode');
/*
 * Shared helpers for the drawing-reading functions (api/upload-reading.js, api/drawing-dwg.js).
 * The leading underscore keeps Vercel from exposing this file as a route.
 *
 * Provider: GEMINI_API_KEY set -> direct Google Gemini API (takes priority); otherwise the Vercel AI Gateway
 * (AI_GATEWAY_API_KEY, else Vercel OIDC). Unset GEMINI_API_KEY to switch back; no code change is needed.
 *
 * Nothing here logs tokens or keys. Readings only cross-check the client's own answers; nothing here fills one in.
 */
const GATEWAY_URL='https://ai-gateway.vercel.sh/v1/chat/completions';
const DEFAULT_MODEL='google/gemini-2.5-flash';
const GEMINI_BASE='https://generativelanguage.googleapis.com/v1beta/models/';
const GEMINI_DEFAULT_MODEL='gemini-2.5-flash';
const FACT_KEYS=['buildingWidth','buildingLength','eavesHeight','ridgeHeight','roofPitch'];
const FACT_RANGES={buildingWidth:[1,500,'m'],buildingLength:[1,500,'m'],eavesHeight:[1,60,'m'],ridgeHeight:[1,60,'m'],roofPitch:[0,60,'deg']};
const DOOR_TYPES=['roller shutter','personnel','fire exit','sectional','other'];
const CONFIDENCES=['high','medium','low'];
const MAX_DOORS=20;

// Diagnostic line for Vercel runtime logs. Callers pass only step names, status codes, exit codes and short excerpts, never tokens, keys, signed URLs or file contents.
function logFail(step,detail){
  try{console.error('[reading] failed step='+step+(detail?' '+String(detail).replace(/\s+/g,' ').slice(0,900):''))}catch(e){}
}
const errInfo=e=>'name='+(e&&e.name||'Error')+' message='+String(e&&e.message||e).slice(0,300);

const featureOn=()=>process.env.PROJECT_CHECK_UPLOAD_READING==='on';
const modelName=()=>process.env.PROJECT_CHECK_UPLOAD_READING_MODEL||DEFAULT_MODEL;

// The signed-in user's Supabase access token is verified with Supabase itself.
async function verifyUser(request){
  const header=String((request.headers&&(request.headers.authorization||request.headers.Authorization))||'');
  const m=header.match(/^Bearer\s+([A-Za-z0-9._~+\/-]+=*)$/);
  if(!m){logFail('auth','missing or malformed bearer header');return {ok:false,status:401}}
  const base=String(process.env.SUPABASE_URL||'').replace(/\/+$/,''),anon=process.env.SUPABASE_PUBLISHABLE_KEY;
  if(!base||!anon){logFail('auth','SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY not set');return {ok:false,status:503}}
  try{
    const res=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,Authorization:'Bearer '+m[1]},signal:AbortSignal.timeout(10000)});
    if(!res.ok){logFail('auth','supabase status='+res.status);return {ok:false,status:401}}
    const user=await res.json();
    if(!(user&&user.id))logFail('auth','supabase returned no user id');
    return user&&user.id?{ok:true,userId:user.id,email:typeof user.email==='string'?user.email:'',token:m[1]}:{ok:false,status:401};
  }catch(e){logFail('auth',errInfo(e));return {ok:false,status:401}}
}

// Paid Stage 2 gate. The caller's own plan row (public.subscriptions, written only by the Stripe webhook) is read with the
// service role, the same check as api/stage2-access.js: active, not paused, not cancelled. While Stripe is not configured
// the app is in preview mode and access is allowed, as it is there. Returns { ok:true } or { ok:false, status }.
async function requireStage2Entitlement(userOrId){
  const user=typeof userOrId==='string'?{id:userOrId,email:''}:(userOrId&&typeof userOrId==='object'?{id:userOrId.userId||userOrId.id||'',email:userOrId.email||''}:null);
  const access=await S2.resolveStage2Access({user});
  if(access.ok)return {ok:true,mode:access.mode,preview:access.mode==='open'||access.mode==='allowlist'};
  return {ok:false,status:access.status||403,mode:access.mode,message:access.message};
}
async function gateStage2(userOrId,response){
  const ent=await requireStage2Entitlement(userOrId);
  if(ent.ok)return true;
  if(ent.status===403)sendError(response,403,ent.message||'Stage 2 subscription required');
  else if(ent.status===401)sendError(response,401,'Sign in required');
  else sendError(response,503,ent.message||'Could not check your plan. Please try again.');
  return false;
}

const geminiKey=()=>String(process.env.GEMINI_API_KEY||'').trim();
// 'gemini-direct' when GEMINI_API_KEY is set (takes priority), else 'gateway'.
const readingProvider=()=>geminiKey()?'gemini-direct':'gateway';
const geminiModel=()=>{
  const m=String(process.env.PROJECT_CHECK_UPLOAD_READING_MODEL||'').trim().replace(/^google\//i,'');
  return m||GEMINI_DEFAULT_MODEL;
};

// GEMINI_API_KEY (direct Google Gemini API) first; otherwise the AI Gateway key, otherwise the Vercel OIDC token.
// With Gemini direct no OIDC token is needed: a non-secret marker is returned and gatewayChat reads the key itself.
async function gatewayToken(request){
  if(geminiKey()){console.error('[reading] provider=gemini-direct');return 'gemini-direct'}
  const used=(source,token)=>{console.error('[reading] provider=gateway auth source='+source);return token};
  if(process.env.AI_GATEWAY_API_KEY)return used('api-key',process.env.AI_GATEWAY_API_KEY);
  const h=request&&request.headers&&request.headers['x-vercel-oidc-token'];
  if(h)return used('oidc-header',String(h));
  if(process.env.VERCEL_OIDC_TOKEN)return used('oidc-env',process.env.VERCEL_OIDC_TOKEN);
  try{
    const mod=require('@vercel/oidc');
    if(mod&&typeof mod.getVercelOidcToken==='function'){const t=await mod.getVercelOidcToken();if(t)return used('oidc-lib',t)}
  }catch(e){logFail('gateway','oidc-lib '+errInfo(e))}
  return used('none','');
}

// OpenAI-style content (string, or parts of {type:'text'} / {type:'image_url'}) -> Gemini parts. Unknown parts are ignored.
function toGeminiParts(content){
  const list=Array.isArray(content)?content:[{type:'text',text:String(content==null?'':content)}];
  const parts=[];
  list.forEach(p=>{
    if(typeof p==='string'){if(p)parts.push({text:p});return}
    if(!p||typeof p!=='object')return;
    if(p.type==='text'&&typeof p.text==='string'){parts.push({text:p.text});return}
    if(p.type==='image_url'){
      const url=String(p.image_url&&typeof p.image_url==='object'?p.image_url.url:p.image_url||'');
      const m=url.match(/^data:([^;,]+);base64,(.*)$/is);
      if(m)parts.push({inlineData:{mimeType:m[1],data:m[2]}});
      else if(/^https?:\/\//i.test(url))parts.push({text:'Image URL (not attached): '+url.slice(0,300)});
    }
  });
  return parts;
}
function redactKey(text){
  let t=String(text||'');const k=geminiKey();
  if(k)t=t.split(k).join('[redacted]');
  return t.replace(/AIza[0-9A-Za-z_-]{20,}/g,'[redacted]');
}
async function geminiChat(content,timeoutMs){
  const started=Date.now(),total=timeoutMs||50000,key=geminiKey();
  const url=GEMINI_BASE+encodeURIComponent(geminiModel())+':generateContent';
  const send=async withJson=>{
    const generationConfig={temperature:0};
    if(withJson)generationConfig.responseMimeType='application/json';
    return fetch(url,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({contents:[{role:'user',parts:toGeminiParts(content)}],generationConfig}),signal:AbortSignal.timeout(Math.max(1000,total-(Date.now()-started)))});
  };
  let res=await send(true);
  if(!res.ok&&(res.status===400||res.status===422))res=await send(false);
  if(!res.ok){
    let excerpt='';try{excerpt=redactKey((await res.text()).replace(/\s+/g,' ')).slice(0,300)}catch(e){}
    const err=new Error('gemini '+res.status+(excerpt?': '+excerpt:''));
    err.status=res.status;
    throw err;
  }
  const json=await res.json();
  const cparts=json&&json.candidates&&json.candidates[0]&&json.candidates[0].content&&json.candidates[0].content.parts;
  return Array.isArray(cparts)?cparts.map(x=>x&&typeof x.text==='string'?x.text:'').join(''):'';
}

// One chat call. content is a string (text only) or an array of parts (text + image). Throws on any provider failure.
async function gatewayChat(token,content,timeoutMs){
  if(geminiKey())return geminiChat(content,timeoutMs);
  const started=Date.now(),total=timeoutMs||50000;
  const send=async withJson=>{
    const body={model:modelName(),temperature:0,messages:[{role:'user',content}]};
    if(withJson)body.response_format={type:'json_object'};
    return fetch(GATEWAY_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(Math.max(1000,total-(Date.now()-started)))});
  };
  let res=await send(true);
  if(!res.ok&&(res.status===400||res.status===422))res=await send(false);
  if(!res.ok){
    let excerpt='';try{excerpt=(await res.text()).replace(/\s+/g,' ').slice(0,300)}catch(e){}
    const err=new Error('gateway '+res.status+(excerpt?': '+excerpt:''));
    err.status=res.status;
    throw err;
  }
  const json=await res.json();
  return json&&json.choices&&json.choices[0]&&json.choices[0].message?json.choices[0].message.content:'';
}

// Per-IP in-memory rate limit (per serverless instance), same style as api/site-constraints.js.
// Drawing reading sends one request per page, so the limit is generous. Call after auth so anonymous floods hit 401 first.
function makeRateLimiter(limit,windowMs){
  const hits=new Map(),MAX_KEYS=5000;
  const ipOf=req=>{
    const h=(req&&req.headers)||{},xff=h['x-forwarded-for'];
    const first=String(Array.isArray(xff)?xff[0]:xff||'').split(',')[0].trim();
    if(first)return first.slice(0,64);
    const real=String(Array.isArray(h['x-real-ip'])?h['x-real-ip'][0]:h['x-real-ip']||'').trim();
    if(real)return real.slice(0,64);
    return String((req&&req.socket&&req.socket.remoteAddress)||'unknown').slice(0,64);
  };
  // Returns 0 when allowed, else seconds to wait.
  return function check(req,now){
    now=now||Date.now();
    if(hits.size>=MAX_KEYS){
      for(const [k,v] of hits)if(v.reset<=now)hits.delete(k);
      while(hits.size>=MAX_KEYS)hits.delete(hits.keys().next().value);
    }
    const ip=ipOf(req);let e=hits.get(ip);
    if(!e||e.reset<=now){e={count:0,reset:now+windowMs};hits.set(ip,e)}
    e.count++;
    return e.count>limit?Math.max(1,Math.ceil((e.reset-now)/1000)):0;
  };
}
// Clean JSON error (no detail beyond the message).
function sendError(res,status,message,headers){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','private, no-store');
  Object.keys(headers||{}).forEach(k=>res.setHeader(k,headers[k]));
  return res.status(status).send(JSON.stringify({error:message}));
}

function parseJson(raw){
  if(raw&&typeof raw==='object'&&!Array.isArray(raw))return raw;
  const text=String(raw||'');
  try{const v=JSON.parse(text);if(v&&typeof v==='object')return v}catch(e){}
  const m=text.match(/\{[\s\S]*\}/);
  if(m){try{const v=JSON.parse(m[0]);if(v&&typeof v==='object')return v}catch(e){}}
  return {};
}

const str=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f]+/g,' ').trim().slice(0,max):'';
const toNumber=v=>{if(typeof v==='number')return Number.isFinite(v)?v:null;if(typeof v==='string'&&/^\s*-?\d+(\.\d+)?\s*$/.test(v))return Number(v);return null};
const pickConfidence=v=>CONFIDENCES.includes(v)?v:'low';

const emptyFact=()=>({value:null,unit:null,text:'',confidence:'low',status:'not shown'});
function sanitiseFact(key,raw){
  const range=FACT_RANGES[key];
  if(!raw||typeof raw!=='object'||!range)return emptyFact();
  let value=toNumber(raw.value);
  if(value===null||raw.status==='not shown')return emptyFact();
  if(range[2]==='m'){
    if(raw.unit==='mm')value=value/1000;
    else if(raw.unit!=='m'&&raw.unit!==null&&raw.unit!==undefined)return emptyFact();
  }else if(raw.unit!=='deg'&&raw.unit!==null&&raw.unit!==undefined)return emptyFact();
  value=Math.round(value*1000)/1000;
  if(value<range[0]||value>range[1])return emptyFact();
  return {value,unit:range[2],text:str(raw.text,80),confidence:pickConfidence(raw.confidence),status:'shown'};
}
function metres(v){
  const n=toNumber(v);
  if(n===null||n<=0)return null;
  if(n<=20)return Math.round(n*1000)/1000;
  if(n>=300&&n<=20000)return Math.round(n)/1000; // plainly millimetres
  return null;
}
function sanitiseDoor(raw){
  if(!raw||typeof raw!=='object')return null;
  const width=metres(raw.width),height=metres(raw.height);
  if(width===null&&height===null)return null;
  return {type:DOOR_TYPES.includes(raw.type)?raw.type:'other',width,height,elevation:str(raw.elevation,40),position:str(raw.position,80),confidence:pickConfidence(raw.confidence)};
}
const SITE_KEYS=['drainCoverOrManhole','pylonOrOverheadLine','railwayLine','trees'];
const SITE_VALUES=['seen','not_seen','unclear'];

// Turns whatever the model said into the one shape the browser uses. Anything invalid becomes "not shown".
function sanitiseReading(raw){
  const d=raw&&typeof raw==='object'?raw:{};
  const facts={};
  FACT_KEYS.forEach(k=>{facts[k]=sanitiseFact(k,d.facts&&d.facts[k])});
  const doors=(Array.isArray(d.doors)?d.doors:[]).slice(0,MAX_DOORS).map(sanitiseDoor).filter(Boolean);
  const tb=d.titleBlock&&typeof d.titleBlock==='object'?d.titleBlock:{};
  const out={
    isDrawing:d.isDrawing===true,
    facts,doors,
    titleBlock:{drawingNumber:str(tb.drawingNumber,60),title:str(tb.title,120),scale:str(tb.scale,40)},
    revision:str(d.revision,40),
    elevationsShown:(Array.isArray(d.elevationsShown)?d.elevationsShown:[]).map(x=>str(x,40)).filter(Boolean).slice(0,12),
    notes:str(d.notes,200)
  };
  SITE_KEYS.forEach(k=>{out[k]=SITE_VALUES.includes(d[k])?d[k]:'unclear'});
  return out;
}
// A reading that came with errors from the file converter: nothing may look more certain than "low".
function forceLowConfidence(reading){
  FACT_KEYS.forEach(k=>{if(reading.facts[k])reading.facts[k].confidence='low'});
  reading.doors.forEach(x=>{x.confidence='low'});
  return reading;
}

const SCHEMA_TEXT='Reply with strict JSON only, no other text, in exactly this shape: '
+'{"isDrawing":true|false,'
+'"facts":{"buildingWidth":F,"buildingLength":F,"eavesHeight":F,"ridgeHeight":F,"roofPitch":F},'
+'"doors":[{"type":"roller shutter|personnel|fire exit|sectional|other","width":metres or null,"height":metres or null,"elevation":"as labelled, e.g. North, Front, Elevation A","position":"short plain text as labelled or dimensioned","confidence":"high|medium|low"}],'
+'"titleBlock":{"drawingNumber":"","title":"","scale":""},"revision":"","elevationsShown":["labels of the elevations on this page"],"notes":"one short plain sentence",'
+'"drainCoverOrManhole":"seen|not_seen|unclear","pylonOrOverheadLine":"seen|not_seen|unclear","railwayLine":"seen|not_seen|unclear","trees":"seen|not_seen|unclear"}. '
+'Each F is {"value":number or null,"unit":"m"|"mm"|"deg"|null,"text":"the exact text seen on the drawing","confidence":"high|medium|low","status":"shown"|"not shown"}. ';
const RULES='Rules: read only what is written or dimensioned on the drawing. Never estimate by scaling off the drawing. Never guess. Anything that is not written is "not shown" with value null and text "". '
+'Convert millimetres to metres in "value" (unit "m") but keep the original wording in "text". Roof pitch is in degrees ("deg"); if only a ratio is written, leave it "not shown". '
+'buildingWidth and buildingLength mean the main building\'s overall external grid or footprint dimension, not the site boundary or the sheet border. eavesHeight and ridgeHeight are heights of the building, not of other objects. '
+'Doors: list only doors that are written or dimensioned, with widths and heights in metres. '
+'Set isDrawing to false for a photograph, a letter or a page that is not a building drawing. '
+'drainCoverOrManhole, pylonOrOverheadLine, railwayLine and trees: "seen" only when clearly visible, "not_seen" when you can see the page and it is not there, "unclear" otherwise.';


const DEFAULT_DAILY_LIMIT=30;
const DEFAULT_MAX_PAGES=8;
const dailyFallbackHits=new Map();

function dailyReadingLimit(){
  const raw=Number(process.env.PROJECT_CHECK_AI_DAILY_LIMIT);
  if(Number.isFinite(raw)&&raw>=1)return Math.min(1000,Math.floor(raw));
  return DEFAULT_DAILY_LIMIT;
}
function maxReadingPages(){
  const raw=Number(process.env.PROJECT_CHECK_UPLOAD_MAX_PAGES);
  if(Number.isFinite(raw)&&raw>=1)return Math.min(50,Math.floor(raw));
  return DEFAULT_MAX_PAGES;
}
function utcDayKey(nowMs){
  const d=new Date(typeof nowMs==='number'?nowMs:Date.now());
  return d.toISOString().slice(0,10);
}
function validateReadingPage(rawPage,maxPages){
  const cap=Number.isInteger(maxPages)&&maxPages>=1?maxPages:maxReadingPages();
  if(rawPage===undefined||rawPage===null||rawPage==='')return {ok:true,page:null};
  const n=Number(rawPage);
  if(!Number.isInteger(n)||n<1)return {ok:false,status:400,message:'Page number must be a whole number starting from 1.'};
  if(n>cap)return {ok:false,status:400,message:'Only the first '+cap+' pages of a drawing can be read automatically.'};
  return {ok:true,page:n};
}
function memoryDailyQuota(userId,limit,nowMs){
  const day=utcDayKey(nowMs),key=userId+':'+day;
  for(const k of dailyFallbackHits.keys()){if(!k.endsWith(':'+day))dailyFallbackHits.delete(k)}
  const current=dailyFallbackHits.get(key)||0;
  if(current>=limit)return {ok:false,used:current,limit,usageDate:day,source:'memory'};
  const next=current+1;
  dailyFallbackHits.set(key,next);
  return {ok:true,used:next,limit,usageDate:day,source:'memory'};
}
function resetMemoryDailyQuota(){dailyFallbackHits.clear()}

async function consumeDailyQuota(userId,bearerToken,opts){
  const limit=(opts&&Number.isInteger(opts.limit)&&opts.limit>=1)?opts.limit:dailyReadingLimit();
  const nowMs=opts&&typeof opts.nowMs==='number'?opts.nowMs:Date.now();
  const fetchImpl=(opts&&opts.fetchImpl)||fetch;
  const base=String((opts&&opts.supabaseUrl!==undefined?opts.supabaseUrl:process.env.SUPABASE_URL)||'').replace(/\/+$/,'');
  const anon=(opts&&opts.supabaseAnonKey!==undefined?opts.supabaseAnonKey:process.env.SUPABASE_PUBLISHABLE_KEY)||'';
  if(base&&anon&&bearerToken){
    try{
      const res=await fetchImpl(base+'/rest/v1/rpc/consume_ai_reading_quota',{
        method:'POST',
        headers:{apikey:anon,Authorization:'Bearer '+bearerToken,'Content-Type':'application/json'},
        body:JSON.stringify({p_limit:limit}),
        signal:AbortSignal.timeout(8000)
      });
      if(res.ok){
        const data=await res.json();
        return {ok:Boolean(data&&data.allowed),used:Number(data&&data.used||0),limit:Number(data&&data.limit||limit),usageDate:String(data&&data.usage_date||utcDayKey(nowMs)),source:'db'};
      }
      logFail('daily-quota-rpc','status='+res.status+', falling back to per-instance daily counter');
    }catch(e){
      logFail('daily-quota-rpc',errInfo(e)+', falling back to per-instance daily counter');
    }
  }
  return memoryDailyQuota(userId,limit,nowMs);
}
function dailyQuotaMessage(limit){
  return "You have reached today's limit of "+limit+" AI drawing readings. Please try again tomorrow.";
}
async function gateDailyQuota(auth,response,opts){
  const res=await consumeDailyQuota(auth.userId,auth.token,opts);
  if(res.ok)return true;
  sendError(response,429,dailyQuotaMessage(res.limit));
  return false;
}

module.exports={GATEWAY_URL,DEFAULT_DAILY_LIMIT,DEFAULT_MAX_PAGES,dailyReadingLimit,maxReadingPages,validateReadingPage,consumeDailyQuota,gateDailyQuota,dailyQuotaMessage,resetMemoryDailyQuota,DEFAULT_MODEL,FACT_KEYS,featureOn,modelName,logFail,errInfo,verifyUser,requireStage2Entitlement,gateStage2,gatewayToken,gatewayChat,readingProvider,toGeminiParts,makeRateLimiter,sendError,parseJson,sanitiseReading,sanitiseFact,sanitiseDoor,forceLowConfidence,SCHEMA_TEXT,RULES,SITE_KEYS};

/*
 * Shared helpers for the drawing-reading functions (api/upload-reading.js, api/drawing-dwg.js).
 * The leading underscore keeps Vercel from exposing this file as a route.
 *
 * Nothing here logs tokens or keys. Readings only cross-check the client's own answers; nothing here fills one in.
 */
const GATEWAY_URL='https://ai-gateway.vercel.sh/v1/chat/completions';
const DEFAULT_MODEL='google/gemini-2.5-flash';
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
    return user&&user.id?{ok:true,userId:user.id}:{ok:false,status:401};
  }catch(e){logFail('auth',errInfo(e));return {ok:false,status:401}}
}

// AI Gateway key if set, otherwise the Vercel OIDC token.
async function gatewayToken(request){
  const used=(source,token)=>{console.error('[reading] gateway auth source='+source);return token};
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

// One chat call. content is a string (text only) or an array of parts (text + image). Throws on any gateway failure.
async function gatewayChat(token,content,timeoutMs){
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

module.exports={GATEWAY_URL,DEFAULT_MODEL,FACT_KEYS,featureOn,modelName,logFail,errInfo,verifyUser,gatewayToken,gatewayChat,parseJson,sanitiseReading,sanitiseFact,sanitiseDoor,forceLowConfidence,SCHEMA_TEXT,RULES,SITE_KEYS};

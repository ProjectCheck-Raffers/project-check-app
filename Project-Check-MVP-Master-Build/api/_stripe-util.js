// Shared helpers for the Stripe endpoints. Zero dependencies (Node built-in fetch and crypto).
const SITE_ORIGINS=['https://project-check-app.vercel.app','https://project-check-app-git-review-project-check.vercel.app','https://www.projectcheck.co.uk','https://projectcheck.co.uk'];
function allowedOrigins(request){
  const list=SITE_ORIGINS.slice();
  const extra=(process.env.PROJECT_CHECK_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
  list.push(...extra);
  const host=request&&request.headers&&request.headers.host;
  if(host&&/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host))list.push('http://'+host);
  return list;
}
// Returns a safe absolute URL only when it is on an allowed origin; otherwise the fallback.
function safeUrl(value,request,fallbackPath){
  const origins=allowedOrigins(request);
  try{
    const u=new URL(String(value||''));
    if(origins.includes(u.origin)&&(u.protocol==='https:'||u.protocol==='http:'))return u.toString();
  }catch(e){}
  return fallbackPath===null?null:origins[0]+(fallbackPath||'/');
}
async function readJson(request){
  if(request.body&&typeof request.body==='object'&&!Buffer.isBuffer(request.body))return request.body;
  let raw=request.body;
  if(Buffer.isBuffer(raw))raw=raw.toString('utf8');
  if(typeof raw==='string'){try{return JSON.parse(raw||'{}')}catch(e){return {}}}
  return {};
}
function methodNotAllowed(response,allow){
  response.setHeader('Allow',allow);
  response.status(405).json({error:'Method Not Allowed'});
}
async function stripePost(path,params){
  const res=await fetch('https://api.stripe.com/v1/'+path,{
    method:'POST',
    headers:{'Authorization':'Bearer '+process.env.STRIPE_SECRET_KEY,'Content-Type':'application/x-www-form-urlencoded'},
    body:params.toString()
  });
  const data=await res.json().catch(()=>({}));
  return {ok:res.ok,status:res.status,data};
}
module.exports={allowedOrigins,safeUrl,readJson,methodNotAllowed,stripePost};

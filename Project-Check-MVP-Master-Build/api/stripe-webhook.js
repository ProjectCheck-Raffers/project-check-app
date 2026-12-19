// Stripe webhook: verifies the signature and syncs subscription status to Supabase.
const crypto=require('crypto');
const {methodNotAllowed}=require('./_stripe-util');
const TOLERANCE_SECONDS=300;
function readRaw(request){
  return new Promise((resolve,reject)=>{
    if(Buffer.isBuffer(request.body))return resolve(request.body);
    if(typeof request.body==='string')return resolve(Buffer.from(request.body,'utf8'));
    const chunks=[];
    request.on('data',c=>chunks.push(Buffer.isBuffer(c)?c:Buffer.from(c)));
    request.on('end',()=>resolve(Buffer.concat(chunks)));
    request.on('error',reject);
  });
}
function verifySignature(raw,header,secret,now){
  if(!header||!secret)return false;
  let timestamp='';const signatures=[];
  for(const part of String(header).split(',')){
    const i=part.indexOf('=');if(i<0)continue;
    const k=part.slice(0,i).trim(),v=part.slice(i+1).trim();
    if(k==='t')timestamp=v;else if(k==='v1')signatures.push(v);
  }
  const ts=Number(timestamp);
  if(!ts||!signatures.length)return false;
  const current=Math.floor((now||Date.now())/1000);
  if(Math.abs(current-ts)>TOLERANCE_SECONDS)return false;
  const expected=crypto.createHmac('sha256',secret).update(timestamp+'.'+raw.toString('utf8'),'utf8').digest();
  return signatures.some(sig=>{
    if(!/^[0-9a-f]{64}$/i.test(sig))return false;
    const candidate=Buffer.from(sig,'hex');
    return candidate.length===expected.length&&crypto.timingSafeEqual(candidate,expected);
  });
}
// Writes subscription status to Supabase when configured. Matches on stripe_subscription_id first, then user/project metadata.
async function syncToSupabase(update){
  const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)return {synced:false,reason:'supabase-not-configured'};
  const record={
    status:update.status,
    active:update.status==='active',
    paused:update.status==='paused',
    cancelled:update.status==='cancelled',
    stripe_customer_id:update.customerId||null,
    stripe_subscription_id:update.subscriptionId||null,
    updated_at:new Date().toISOString()
  };
  if(update.userId)record.user_id=update.userId;
  if(update.projectId)record.project_id=update.projectId;
  const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const base=url.replace(/\/$/,'')+'/rest/v1/subscriptions';
  let res;
  if(update.userId){
    res=await fetch(base+'?on_conflict=user_id',{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(record)});
  }else if(update.subscriptionId){
    res=await fetch(base+'?stripe_subscription_id=eq.'+encodeURIComponent(update.subscriptionId),{method:'PATCH',headers:{...headers,Prefer:'return=minimal'},body:JSON.stringify(record)});
  }else return {synced:false,reason:'no-identifier'};
  return {synced:res.ok,status:res.status};
}
function interpret(event){
  const object=event&&event.data&&event.data.object;
  if(!object)return null;
  switch(event.type){
    case 'checkout.session.completed':
      if(object.payment_status!=='paid')return null; // Bacs Direct Debit: wait for async_payment_succeeded
    // falls through
    case 'checkout.session.async_payment_succeeded':
      return {status:'active',customerId:object.customer,subscriptionId:object.subscription,userId:object.metadata&&object.metadata.user_id,projectId:object.metadata&&object.metadata.project_id};
    case 'customer.subscription.paused':
      return {status:'paused',customerId:object.customer,subscriptionId:object.id,userId:object.metadata&&object.metadata.user_id,projectId:object.metadata&&object.metadata.project_id};
    case 'customer.subscription.resumed':
      return {status:'active',customerId:object.customer,subscriptionId:object.id,userId:object.metadata&&object.metadata.user_id,projectId:object.metadata&&object.metadata.project_id};
    case 'customer.subscription.deleted':
      return {status:'cancelled',customerId:object.customer,subscriptionId:object.id,userId:object.metadata&&object.metadata.user_id,projectId:object.metadata&&object.metadata.project_id};
    default:return null;
  }
}
async function stripeWebhook(request,response){
  if(request.method!=='POST')return methodNotAllowed(response,'POST');
  const secret=process.env.STRIPE_WEBHOOK_SECRET;
  if(!secret)return response.status(503).json({error:'Webhook not configured'});
  let raw;
  try{raw=await readRaw(request)}catch(e){return response.status(400).json({error:'Could not read body'})}
  if(!verifySignature(raw,request.headers['stripe-signature'],secret))return response.status(400).json({error:'Invalid signature'});
  let event;
  try{event=JSON.parse(raw.toString('utf8'))}catch(e){return response.status(400).json({error:'Invalid payload'})}
  const update=interpret(event);
  if(!update)return response.status(200).json({received:true,handled:false});
  try{
    const result=await syncToSupabase(update);
    if(result.synced===false&&result.status)return response.status(500).json({error:'Sync failed'}); // let Stripe retry
    return response.status(200).json({received:true,handled:true,synced:!!result.synced});
  }catch(e){
    return response.status(500).json({error:'Sync failed'});
  }
}
module.exports=stripeWebhook;
module.exports.config={api:{bodyParser:false}};
module.exports.verifySignature=verifySignature;
module.exports.interpret=interpret;

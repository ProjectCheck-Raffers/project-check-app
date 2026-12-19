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
function restHeaders(key,extra){return {apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',...(extra||{})}}
async function errorCode(res){try{const j=await res.json();return j&&j.code?String(j.code):''}catch(e){return ''}}
// Records the event id. Returns 'new' or 'duplicate'; throws on any other failure.
async function recordEvent(base,key,event){
  const res=await fetch(base+'/stripe_events',{method:'POST',headers:restHeaders(key,{Prefer:'return=minimal'}),body:JSON.stringify({event_id:event.id,event_type:String(event.type||'').slice(0,100)})});
  if(res.ok)return 'new';
  if(res.status===409||(await errorCode(res))==='23505')return 'duplicate';
  throw new Error('event-record-failed');
}
// Best effort: frees the event id so Stripe's retry is processed instead of being dropped as a duplicate.
async function releaseEvent(base,key,eventId){
  try{await fetch(base+'/stripe_events?event_id=eq.'+encodeURIComponent(eventId),{method:'DELETE',headers:restHeaders(key,{Prefer:'return=minimal'})})}catch(e){}
}
async function patchRows(url,key,record){
  const res=await fetch(url,{method:'PATCH',headers:restHeaders(key,{Prefer:'return=representation'}),body:JSON.stringify(record)});
  if(!res.ok)throw new Error('write-failed');
  const rows=await res.json().catch(()=>null);
  if(!Array.isArray(rows))throw new Error('write-failed');
  return rows.length;
}
// Writes subscription status to Supabase. Matches on the user in metadata first, then stripe_subscription_id.
// Ordering is enforced in the write itself: rows are only changed while last_event_created <= this event's time,
// so an older event can never overwrite newer state.
// Returns {synced:true} | {synced:false,reason}. Throws on any Supabase failure so the caller returns 500.
async function syncToSupabase(update,created,base,key){
  const record={
    status:update.status,
    active:update.status==='active',
    paused:update.status==='paused',
    cancelled:update.status==='cancelled',
    last_event_created:created,
    updated_at:new Date().toISOString()
  };
  if(update.customerId)record.stripe_customer_id=String(update.customerId);
  if(update.subscriptionId)record.stripe_subscription_id=String(update.subscriptionId);
  if(update.projectId)record.project_id=String(update.projectId);
  if(update.userId){
    const filter=base+'/subscriptions?user_id=eq.'+encodeURIComponent(update.userId)+'&last_event_created=lte.'+created;
    if(await patchRows(filter,key,record))return {synced:true};
    const insert=await fetch(base+'/subscriptions?on_conflict=user_id',{method:'POST',headers:restHeaders(key,{Prefer:'resolution=ignore-duplicates,return=representation'}),body:JSON.stringify({...record,user_id:update.userId})});
    if(!insert.ok){
      if((await errorCode(insert))==='23503')return {synced:false,reason:'unknown-user'}; // user no longer exists; retrying cannot help
      throw new Error('write-failed');
    }
    const inserted=await insert.json().catch(()=>null);
    if(!Array.isArray(inserted))throw new Error('write-failed');
    if(inserted.length)return {synced:true};
    // A row exists. Either it is newer (stale) or it was created between our two calls, so try once more.
    if(await patchRows(filter,key,record))return {synced:true};
    return {synced:false,stale:true};
  }
  const filter=base+'/subscriptions?stripe_subscription_id=eq.'+encodeURIComponent(update.subscriptionId);
  if(await patchRows(filter+'&last_event_created=lte.'+created,key,record))return {synced:true};
  const res=await fetch(filter+'&select=last_event_created&limit=1',{headers:restHeaders(key)});
  if(!res.ok)throw new Error('write-failed');
  const rows=await res.json().catch(()=>null);
  if(!Array.isArray(rows))throw new Error('write-failed');
  return rows.length?{synced:false,stale:true}:{synced:false,reason:'no-match'};
}
function subscriptionStatus(object){
  if(object.status==='paused'||object.pause_collection)return 'paused';
  switch(object.status){
    case 'active':case 'trialing':return 'active';
    case 'canceled':return 'cancelled';
    default:return 'inactive'; // past_due, unpaid, incomplete, incomplete_expired
  }
}
function interpret(event){
  const object=event&&event.data&&event.data.object;
  if(!object)return null;
  const meta=object.metadata||{};
  switch(event.type){
    case 'checkout.session.completed':
      if(object.payment_status!=='paid')return null; // Bacs Direct Debit: wait for async_payment_succeeded
    // falls through
    case 'checkout.session.async_payment_succeeded':
      return {status:'active',customerId:object.customer,subscriptionId:object.subscription,userId:meta.user_id,projectId:meta.project_id};
    case 'customer.subscription.paused':
      return {status:'paused',customerId:object.customer,subscriptionId:object.id,userId:meta.user_id,projectId:meta.project_id};
    case 'customer.subscription.resumed':
      return {status:'active',customerId:object.customer,subscriptionId:object.id,userId:meta.user_id,projectId:meta.project_id};
    case 'customer.subscription.updated':
      return {status:subscriptionStatus(object),customerId:object.customer,subscriptionId:object.id,userId:meta.user_id,projectId:meta.project_id};
    case 'customer.subscription.deleted':
      return {status:'cancelled',customerId:object.customer,subscriptionId:object.id,userId:meta.user_id,projectId:meta.project_id};
    default:return null;
  }
}
async function stripeWebhook(request,response){
  if(request.method!=='POST')return methodNotAllowed(response,'POST');
  const secret=process.env.STRIPE_WEBHOOK_SECRET;
  if(!secret)return response.status(503).json({error:'Webhook not configured'});
  const supabaseUrl=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!supabaseUrl||!key)return response.status(500).json({error:'Webhook storage not configured'}); // never 200 when we cannot record anything
  let raw;
  try{raw=await readRaw(request)}catch(e){return response.status(400).json({error:'Could not read body'})}
  if(!verifySignature(raw,request.headers['stripe-signature'],secret))return response.status(400).json({error:'Invalid signature'});
  let event;
  try{event=JSON.parse(raw.toString('utf8'))}catch(e){return response.status(400).json({error:'Invalid payload'})}
  if(!event||typeof event.id!=='string'||!/^[A-Za-z0-9_]{1,255}$/.test(event.id))return response.status(400).json({error:'Invalid event'});
  const created=Number(event.created);
  if(!Number.isInteger(created)||created<0)return response.status(400).json({error:'Invalid event'});
  const base=supabaseUrl.replace(/\/$/,'')+'/rest/v1';
  try{
    if(await recordEvent(base,key,event)==='duplicate')return response.status(200).json({received:true,duplicate:true});
  }catch(e){
    return response.status(500).json({error:'Could not record event'});
  }
  // Retry safety: the event id is recorded before processing. If processing then fails and we return 500, the id is
  // deleted again first, otherwise Stripe's retry would be treated as a duplicate and the update would be lost.
  try{
    const update=interpret(event);
    if(!update)return response.status(200).json({received:true,handled:false});
    if(!update.userId&&!update.subscriptionId)return response.status(200).json({received:true,handled:false}); // nothing to match on
    const result=await syncToSupabase(update,created,base,key);
    if(result.stale)return response.status(200).json({received:true,handled:false,stale:true});
    return response.status(200).json({received:true,handled:!!result.synced,synced:!!result.synced});
  }catch(e){
    await releaseEvent(base,key,event.id);
    return response.status(500).json({error:'Sync failed'});
  }
}
module.exports=stripeWebhook;
module.exports.config={api:{bodyParser:false}};
module.exports.verifySignature=verifySignature;
module.exports.interpret=interpret;

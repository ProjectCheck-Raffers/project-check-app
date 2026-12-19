// Creates a Stripe Billing Portal session so a customer can manage or cancel their plan.
// The customer is always looked up from the verified signed-in user; any customer id in the request is ignored.
const {safeUrl,readJson,methodNotAllowed,stripePost,verifySupabaseUser,unauthorized}=require('./_stripe-util');
const CUSTOMER=/^cus_[A-Za-z0-9]{6,100}$/;
async function lookupCustomerId(userId){
  const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)throw new Error('not-configured');
  const res=await fetch(url.replace(/\/$/,'')+'/rest/v1/subscriptions?user_id=eq.'+encodeURIComponent(userId)+'&select=stripe_customer_id&limit=1',{headers:{apikey:key,Authorization:'Bearer '+key}});
  if(!res.ok)throw new Error('lookup-failed');
  const rows=await res.json();
  if(!Array.isArray(rows))throw new Error('lookup-failed');
  return rows[0]&&rows[0].stripe_customer_id?String(rows[0].stripe_customer_id):'';
}
module.exports=async function stripePortal(request,response){
  response.setHeader('Cache-Control','no-store');
  if(request.method!=='POST')return methodNotAllowed(response,'POST');
  if(!process.env.STRIPE_SECRET_KEY){
    return response.status(200).json({configured:false,mode:'preview'});
  }
  const user=await verifySupabaseUser(request);
  if(!user)return unauthorized(response);
  const body=await readJson(request);
  let customerId;
  try{customerId=await lookupCustomerId(user.id)}catch(e){
    return response.status(500).json({error:'Could not open the billing portal. Please try again.'});
  }
  if(!customerId||!CUSTOMER.test(customerId))return response.status(404).json({error:'No billing account found.'});
  const returnUrl=safeUrl(body.returnUrl,request,'/');
  if(!returnUrl)return response.status(400).json({error:'A valid returnUrl is required.'});
  const params=new URLSearchParams();
  params.set('customer',customerId);
  params.set('return_url',returnUrl);
  try{
    const result=await stripePost('billing_portal/sessions',params);
    if(!result.ok||!result.data.url){
      return response.status(502).json({configured:true,error:'Could not open the billing portal. Please try again.'});
    }
    return response.status(200).json({configured:true,url:result.data.url});
  }catch(error){
    return response.status(502).json({configured:true,error:'Could not reach the payment provider. Please try again.'});
  }
};

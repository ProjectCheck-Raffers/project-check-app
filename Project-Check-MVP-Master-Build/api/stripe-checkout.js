// Creates a Stripe Checkout Session for the Stage 2 monthly plan.
// Returns { configured:false } until STRIPE_SECRET_KEY and STRIPE_PRICE_ID are set, so the app stays in preview mode.
const {safeUrl,readJson,methodNotAllowed,stripePost,verifySupabaseUser,unauthorized}=require('./_stripe-util');
const ID=/^[A-Za-z0-9_-]{1,100}$/;
const EMAIL=/^[^\s@]{1,100}@[^\s@]{1,200}$/;
module.exports=async function stripeCheckout(request,response){
  response.setHeader('Cache-Control','no-store');
  if(request.method!=='POST')return methodNotAllowed(response,'POST');
  if(!process.env.STRIPE_SECRET_KEY||!process.env.STRIPE_PRICE_ID){
    return response.status(200).json({configured:false,mode:'preview',message:'Stripe billing not yet enabled'});
  }
  // The user is identified only by the verified Supabase session, never by anything in the request body.
  const user=await verifySupabaseUser(request);
  if(!user)return unauthorized(response);
  const body=await readJson(request);
  const projectId=ID.test(String(body.projectId||''))?String(body.projectId):'';
  const userId=user.id;
  const email=EMAIL.test(user.email||'')?user.email:'';
  const returnUrl=safeUrl(body.returnUrl,request,'/stage2Summary');
  const successUrl=safeUrl(body.successUrl,request,null)||returnUrl;
  const cancelUrl=safeUrl(body.cancelUrl,request,null)||returnUrl;
  const params=new URLSearchParams();
  params.set('mode','subscription');
  params.set('line_items[0][price]',process.env.STRIPE_PRICE_ID);
  params.set('line_items[0][quantity]','1');
  params.set('payment_method_types[0]','card');
  params.set('payment_method_types[1]','bacs_debit');
  params.set('client_reference_id',userId);
  params.set('metadata[user_id]',userId);
  params.set('metadata[project_id]',projectId);
  params.set('subscription_data[metadata][user_id]',userId);
  params.set('subscription_data[metadata][project_id]',projectId);
  params.set('success_url',successUrl);
  params.set('cancel_url',cancelUrl);
  if(email)params.set('customer_email',email);
  try{
    const result=await stripePost('checkout/sessions',params);
    if(!result.ok||!result.data.url){
      return response.status(502).json({configured:true,error:'Could not start checkout. Please try again.'});
    }
    return response.status(200).json({configured:true,id:result.data.id,url:result.data.url});
  }catch(error){
    return response.status(502).json({configured:true,error:'Could not reach the payment provider. Please try again.'});
  }
};

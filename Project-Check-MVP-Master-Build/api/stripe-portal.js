// Creates a Stripe Billing Portal session so a customer can manage or cancel their plan.
const {safeUrl,readJson,methodNotAllowed,stripePost}=require('./_stripe-util');
const CUSTOMER=/^cus_[A-Za-z0-9]{6,100}$/;
module.exports=async function stripePortal(request,response){
  response.setHeader('Cache-Control','no-store');
  if(request.method!=='POST')return methodNotAllowed(response,'POST');
  if(!process.env.STRIPE_SECRET_KEY){
    return response.status(200).json({configured:false,mode:'preview'});
  }
  const body=await readJson(request);
  const customerId=String(body.customerId||'');
  const returnUrl=safeUrl(body.returnUrl,request,null);
  if(!CUSTOMER.test(customerId)||!returnUrl){
    return response.status(400).json({error:'A valid customerId and returnUrl are required.'});
  }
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

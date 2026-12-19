// Tells the app whether the signed-in user may open Stage 2 (active, unpaused plan).
// While Stripe is not configured it reports preview mode and allows access, as before.
const {verifySupabaseUser,unauthorized}=require('./_stripe-util');
module.exports=async function stage2Access(request,response){
  response.setHeader('Cache-Control','no-store');
  if(request.method!=='GET'&&request.method!=='HEAD'){
    response.setHeader('Allow','GET, HEAD');
    return response.status(405).json({error:'Method Not Allowed'});
  }
  if(!process.env.STRIPE_SECRET_KEY||!process.env.STRIPE_PRICE_ID){
    return response.status(200).json({configured:false,allowed:true,mode:'preview'});
  }
  const user=await verifySupabaseUser(request);
  if(!user)return unauthorized(response);
  const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)return response.status(500).json({error:'Could not check your plan. Please try again.'});
  let row;
  try{
    const res=await fetch(url.replace(/\/$/,'')+'/rest/v1/subscriptions?user_id=eq.'+encodeURIComponent(user.id)+'&select=status,active,paused,cancelled&limit=1',{headers:{apikey:key,Authorization:'Bearer '+key}});
    if(!res.ok)throw new Error('lookup-failed');
    const rows=await res.json();
    if(!Array.isArray(rows))throw new Error('lookup-failed');
    row=rows[0];
  }catch(e){
    return response.status(500).json({error:'Could not check your plan. Please try again.'});
  }
  return response.status(200).json({configured:true,allowed:row?.active===true&&!row?.paused&&!row?.cancelled,status:row?.status||'inactive',paused:!!row?.paused});
};

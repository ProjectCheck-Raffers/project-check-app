// Tells the app whether the signed-in user may open Stage 2.
// Controlled by STAGE2_MODE ("coming-soon" default | "open" | "paid") and optional STAGE2_ALLOW_EMAILS.
const {verifySupabaseUser,unauthorized}=require('./_stripe-util');
const {resolveStage2Access}=require('./_stage2-mode');
module.exports=async function stage2Access(request,response){
  response.setHeader('Cache-Control','no-store');
  if(request.method!=='GET'&&request.method!=='HEAD'){
    response.setHeader('Allow','GET, HEAD');
    return response.status(405).json({error:'Method Not Allowed'});
  }
  const user=await verifySupabaseUser(request);
  const access=await resolveStage2Access({user});
  if(access.status===401)return unauthorized(response);
  if(access.status>=500)return response.status(500).json({error:access.message||'Could not check your plan. Please try again.'});
  const payload={
    configured:access.configured,
    allowed:access.allowed,
    mode:access.mode,
    stage2Mode:access.stage2Mode
  };
  if(access.message)payload.message=access.message;
  if(access.subscriptionStatus)payload.status=access.subscriptionStatus;
  if(typeof access.paused==='boolean')payload.paused=access.paused;
  return response.status(200).json(payload);
};

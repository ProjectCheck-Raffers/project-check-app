/*
 * Server-side Stage 2 access mode resolver.
 *
 * Env vars:
 *   STAGE2_MODE          "coming-soon" (default when unset) | "open" | "paid"
 *   STAGE2_ALLOW_EMAILS  optional comma-separated list of emails allowed into Stage 2 while in "coming-soon" mode
 *
 * In "paid" mode, STRIPE_SECRET_KEY, STRIPE_PRICE_ID, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are all required.
 * If any of them is missing, "paid" mode fails closed as "coming-soon", never "open".
 */
const STAGE2_COMING_SOON_MESSAGE="Stage 2 is coming soon. Your Stage 1 report is ready now, and we'll let you know when Stage 2 opens.";

function getStage2Mode(env){
  const e=env||process.env;
  const raw=String(e.STAGE2_MODE||'').trim().toLowerCase();
  if(raw==='open')return 'open';
  if(raw==='paid')return 'paid';
  return 'coming-soon';
}

function parseAllowEmails(env){
  const e=env||process.env;
  const out=new Set();
  for(const part of String(e.STAGE2_ALLOW_EMAILS||'').split(',')){
    const email=part.trim().toLowerCase();
    if(email)out.add(email);
  }
  return out;
}

function isEmailAllowedInComingSoon(email,env){
  const clean=String(email||'').trim().toLowerCase();
  if(!clean)return false;
  return parseAllowEmails(env).has(clean);
}

async function resolveStage2Access({user,env,fetchImpl}={}){
  const e=env||process.env;
  const mode=getStage2Mode(e);
  if(mode==='open'){
    return {ok:true,status:200,configured:false,allowed:true,mode:'open',stage2Mode:'open'};
  }
  if(mode==='coming-soon'){
    if(user&&isEmailAllowedInComingSoon(user.email,e)){
      return {ok:true,status:200,configured:false,allowed:true,mode:'allowlist',stage2Mode:'coming-soon'};
    }
    return {
      ok:false,
      status:403,
      configured:true,
      allowed:false,
      mode:'coming-soon',
      stage2Mode:'coming-soon',
      message:STAGE2_COMING_SOON_MESSAGE
    };
  }
  // mode === 'paid': fail closed as coming-soon if Stripe or Supabase service role is not configured.
  const url=String(e.SUPABASE_URL||'').replace(/\/+$/,'');
  const key=e.SUPABASE_SERVICE_ROLE_KEY||'';
  if(!e.STRIPE_SECRET_KEY||!e.STRIPE_PRICE_ID||!url||!key){
    return {
      ok:false,
      status:403,
      configured:true,
      allowed:false,
      mode:'coming-soon',
      stage2Mode:'paid',
      message:STAGE2_COMING_SOON_MESSAGE
    };
  }
  if(!user||!user.id){
    return {ok:false,status:401,configured:true,allowed:false,mode:'paid',stage2Mode:'paid',message:'Sign in required'};
  }
  const doFetch=fetchImpl||fetch;
  try{
    const res=await doFetch(
      url+'/rest/v1/subscriptions?user_id=eq.'+encodeURIComponent(user.id)+'&select=status,active,paused,cancelled&limit=1',
      {headers:{apikey:key,Authorization:'Bearer '+key},signal:AbortSignal.timeout(10000)}
    );
    if(!res.ok){
      return {ok:false,status:503,configured:true,allowed:false,mode:'paid',stage2Mode:'paid',message:'Could not check your plan. Please try again.'};
    }
    const rows=await res.json();
    if(!Array.isArray(rows)){
      return {ok:false,status:503,configured:true,allowed:false,mode:'paid',stage2Mode:'paid',message:'Could not check your plan. Please try again.'};
    }
    const row=rows[0];
    const allowed=Boolean(row&&row.active===true&&!row.paused&&!row.cancelled);
    return {
      ok:allowed,
      status:allowed?200:403,
      configured:true,
      allowed,
      mode:'paid',
      stage2Mode:'paid',
      subscriptionStatus:(row&&row.status)||'inactive',
      paused:Boolean(row&&row.paused)
    };
  }catch(err){
    return {ok:false,status:503,configured:true,allowed:false,mode:'paid',stage2Mode:'paid',message:'Could not check your plan. Please try again.'};
  }
}

module.exports={STAGE2_COMING_SOON_MESSAGE,getStage2Mode,parseAllowEmails,isEmailAllowedInComingSoon,resolveStage2Access};

// Serves /platform-config.js from Vercel environment variables so no key is stored in the repo.
const {getStage2Mode}=require('./_stage2-mode');
module.exports=function platformConfig(request,response){
  if(request.method!=='GET'&&request.method!=='HEAD'){
    response.setHeader('Allow','GET, HEAD');
    response.status(405).send('Method Not Allowed');
    return;
  }
  const config={
    supabaseUrl:process.env.SUPABASE_URL||'',
    supabaseAnonKey:process.env.SUPABASE_PUBLISHABLE_KEY||'',
    turnstileSiteKey:process.env.TURNSTILE_SITE_KEY||'',
    environment:process.env.PROJECT_CHECK_ENVIRONMENT||'test',
    uploadReading:process.env.PROJECT_CHECK_UPLOAD_READING==='on',
    stage2Mode:getStage2Mode(),
    // Optional comma-separated override. When unset, app.js uses its default exempt list.
    ...((process.env.PROJECT_LIMIT_EXEMPT_EMAILS||'').trim()
      ? {projectLimitExemptEmails:process.env.PROJECT_LIMIT_EXEMPT_EMAILS.split(',').map(e=>e.trim().toLowerCase()).filter(Boolean)}
      : {})
  };
  response.setHeader('Content-Type','application/javascript; charset=utf-8');
  response.setHeader('Cache-Control','public, max-age=0, must-revalidate');
  response.status(200).send('window.PROJECT_CHECK_PLATFORM_CONFIG='+JSON.stringify(config)+';\n');
};

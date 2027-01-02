/* 
 * Project Check secure test-platform adapter.
 * Supabase Auth provides real accounts; Postgres RLS isolates customer data;
 * project_events is an append-only chronological record.
 */
(function(){
// The signed-out review runs entirely in its own browser session.
if(new URLSearchParams(location.search).get('menu-preview')==='1')return;
const cfg=window.PROJECT_CHECK_PLATFORM_CONFIG||{};
const enabled=Boolean(cfg.supabaseUrl&&cfg.supabaseAnonKey&&window.supabase);
const client=enabled?window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const PENDING_PROFILE_KEY="projectcheck_pending_profile_v1";
const hasText=value=>typeof value==="string"&&value.trim().length>0;
function rememberPendingProfile(profile){
 try{localStorage.setItem(PENDING_PROFILE_KEY,JSON.stringify({...profile,savedAt:Date.now()}))}catch(e){console.error("Project Check: could not retain pending registration profile",e)}
}
function pendingProfileFor(user){
 try{
  const raw=localStorage.getItem(PENDING_PROFILE_KEY),pending=raw?JSON.parse(raw):null;
  if(!pending||typeof pending!=="object")return {};
  if(Date.now()-Number(pending.savedAt||0)>7*24*60*60*1000){localStorage.removeItem(PENDING_PROFILE_KEY);return {}}
  if(String(pending.email||"").toLowerCase()!==String(user.email||"").toLowerCase()||pending.userId!==user.id){localStorage.removeItem(PENDING_PROFILE_KEY);return {}}
  return {name:pending.name,company:pending.company,companyAddress:pending.companyAddress,email:pending.email,mobile:pending.mobile};
 }catch(e){return {}}
}
function clearPendingProfile(){try{localStorage.removeItem(PENDING_PROFILE_KEY)}catch(e){}}
function pruneExpiredPendingProfile(){
 try{
  const raw=localStorage.getItem(PENDING_PROFILE_KEY);
  if(!raw)return;
  const pending=JSON.parse(raw);
  if(!pending||typeof pending!=="object"||Date.now()-Number(pending.savedAt||0)>7*24*60*60*1000){
   localStorage.removeItem(PENDING_PROFILE_KEY);
  }
 }catch(e){try{localStorage.removeItem(PENDING_PROFILE_KEY)}catch(err){}}
}
pruneExpiredPendingProfile();

const isAdminProfile=profile=>profile?.is_admin===true;
let lastSnapshot="";
function assert(error){if(error)throw error}
function profileFromUser(user,overrides={}){
 const m=user.user_metadata||{},first=(...values)=>{const found=values.find(hasText);return found?found.trim():""};
 return {id:user.id,full_name:first(overrides.name,m.full_name),company_name:first(overrides.company,m.company_name),company_address:first(overrides.companyAddress,m.company_address),business_email:first(overrides.email,user.email),mobile_number:first(overrides.mobile,m.mobile_number),updated_at:new Date().toISOString()};
}
// project_events must stay small: the full project already lives in
// projects.project_data, so an update event records only WHICH fields changed
// (names, capped), never their values, document text or map images.
const EVENT_NAME_CAP=40,EVENT_LIST_CAP=25;
const sameValue=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function changedNames(old,next){
 const names=[],keys=new Set([...Object.keys(old||{}),...Object.keys(next||{})]);
 for(const k of keys)if(!sameValue(old?.[k],next?.[k]))names.push(String(k).slice(0,EVENT_NAME_CAP));
 return names;
}
function changeSummary(old,next){
 const top=changedNames(old,next),facts=changedNames(old?.facts,next?.facts);
 return {changed:top.slice(0,EVENT_LIST_CAP),facts_changed:facts.slice(0,EVENT_LIST_CAP),more:Math.max(0,top.length-EVENT_LIST_CAP)+Math.max(0,facts.length-EVENT_LIST_CAP),stage:next?.stage||null};
}
function chronologicalChanges(previous,next){
 const events=[],at=new Date().toISOString(),before=previous||{projects:[]};
 const oldProjects=new Map((before.projects||[]).map(p=>[p.id,p]));
 for(const p of next.projects||[]){
  const old=oldProjects.get(p.id);
  if(!old)events.push({project_id:p.id,event_type:"project.created",occurred_at:p.created||at,payload:{name:p.name,address:p.address||"",stage:p.stage}});
  else if(JSON.stringify(old)!==JSON.stringify(p))events.push({project_id:p.id,event_type:"project.updated",occurred_at:at,payload:changeSummary(old,p)});
 }
 return events;
}
// ---- Password recovery ----
// The recovery link lands on /?recovery=1 (or carries type=recovery in the URL hash). The link also signs the
// user in with a recovery session, so the app must show the "Choose a new password" form first and never open
// the normal signed-in view. Read the URL now: Supabase clears the hash once it has used it.
function urlLooksLikeRecovery(){
 try{
  const q=new URLSearchParams(window.location.search),h=new URLSearchParams(window.location.hash.replace(/^#/,""));
  return q.get("recovery")==="1"||q.get("type")==="recovery"||h.get("type")==="recovery";
 }catch(e){return false}
}
let recoveryPending=urlLooksLikeRecovery();
const recoveryListeners=new Set();
function announceRecovery(){recoveryPending=true;recoveryListeners.forEach(fn=>{try{fn()}catch(e){console.error("Project Check: recovery handler failed",e)}})}
// Never await Supabase calls inside this callback (it can deadlock the auth lock); it only raises a flag.
if(client)client.auth.onAuthStateChange(event=>{if(event==="PASSWORD_RECOVERY")setTimeout(announceRecovery,0)});
function isRecovering(){return recoveryPending}
function clearRecovery(){recoveryPending=false}
function onPasswordRecovery(fn){recoveryListeners.add(fn);return()=>recoveryListeners.delete(fn)}
const turnstileSiteKey=typeof cfg.turnstileSiteKey==="string"?cfg.turnstileSiteKey.trim():"";
async function signIn(email,password,captchaToken){
 if(!enabled)throw new Error("Platform is not configured");
 email=String(email||"").trim().toLowerCase();
 const credentials={email,password};if(captchaToken)credentials.options={captchaToken};
 const {data,error}=await client.auth.signInWithPassword(credentials);assert(error);
 
 return data.user
}
// ---- Two-factor sign-in (Supabase TOTP) ----
// A verified TOTP factor means the account must reach assurance level aal2
// before the app opens. Unverified factors are leftovers from an abandoned
// enrolment and are removed before any new enrolment so it can be repeated.
async function mfaCleanupUnverified(){
 const {data,error}=await client.auth.mfa.listFactors();assert(error);
 const stale=(data?.all||[]).filter(f=>f.factor_type==="totp"&&f.status!=="verified");
 for(const f of stale){const {error:ue}=await client.auth.mfa.unenroll({factorId:f.id});assert(ue)}
}
async function mfaStatus(){
 if(!enabled)return {enabled:false,factorId:null};
 const {data,error}=await client.auth.mfa.listFactors();assert(error);
 const verified=(data?.totp||[]).find(f=>f.status==="verified")||(data?.all||[]).find(f=>f.factor_type==="totp"&&f.status==="verified");
 return {enabled:Boolean(verified),factorId:verified?verified.id:null};
}
// Supabase returns the QR code as an SVG data URL (or raw SVG). Re-encode it
// as a plain image data URL so it is only ever shown through <img>, never as HTML.
function safeQrSrc(raw){
 if(typeof raw!=="string")return "";
 let svg=raw.trim();
 if(/^data:image\/svg\+xml/i.test(svg)){
  svg=svg.slice(svg.indexOf(",")+1);
  try{svg=decodeURIComponent(svg)}catch(e){}
 }
 if(!/^<svg[\s>]/i.test(svg))return "";
 return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
}
async function mfaEnroll(){
 if(!enabled)throw new Error("Platform is not configured");
 await mfaCleanupUnverified();
 const {data,error}=await client.auth.mfa.enroll({factorType:"totp",friendlyName:"Project Check "+new Date().toISOString().slice(0,10)+" "+Math.random().toString(36).slice(2,6)});assert(error);
 return {factorId:data.id,qrSrc:safeQrSrc(data.totp?.qr_code),secret:data.totp?.secret||""};
}
async function mfaVerifyEnrollment(factorId,code){
 if(!enabled)throw new Error("Platform is not configured");
 const {error}=await client.auth.mfa.challengeAndVerify({factorId,code:String(code||"").replace(/\s+/g,"")});assert(error);
 return true;
}
async function mfaCancelEnrollment(factorId){
 if(!enabled||!factorId)return;
 const {error}=await client.auth.mfa.unenroll({factorId});assert(error);
}
async function mfaUnenroll(factorId){
 if(!enabled)throw new Error("Platform is not configured");
 const {error}=await client.auth.mfa.unenroll({factorId});assert(error);
 return true;
}
async function mfaNeedsChallenge(){
 if(!enabled)return false;
 const {data,error}=await client.auth.mfa.getAuthenticatorAssuranceLevel();assert(error);
 return data.nextLevel==="aal2"&&data.currentLevel!=="aal2";
}
async function mfaChallengeVerify(code){
 if(!enabled)throw new Error("Platform is not configured");
 const status=await mfaStatus();
 if(!status.factorId)throw new Error("No authenticator app is set up for this account.");
 const {error}=await client.auth.mfa.challengeAndVerify({factorId:status.factorId,code:String(code||"").replace(/\s+/g,"")});assert(error);
 return true;
}
async function requestPasswordReset(email){
 if(!enabled)throw new Error("Platform is not configured");
 const redirectTo=new URL("/?recovery=1",window.location.origin).toString();
 const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo});assert(error);
}
async function updatePassword(password){
 if(!enabled)throw new Error("Platform is not configured");
 const {data:{session},error:se}=await client.auth.getSession();assert(se);if(!session)throw new Error("This password recovery link is invalid or has expired.");
 const {data,error}=await client.auth.updateUser({password});assert(error);recoveryPending=false;return data.user;
}
async function signUp({email,password,name,company,companyAddress,mobile,marketingConsent,captchaToken,companyNumber,companyCheck,companyStatus}){
if(!enabled)throw new Error("Platform is not configured");
email=String(email||"").trim().toLowerCase();
const metadata={full_name:name,company_name:company,company_address:companyAddress,mobile_number:mobile,marketing_consent:Boolean(marketingConsent)};
// Companies House check result, kept in the user's auth metadata (no profiles column needed).
if(['verified','unverified','sole_trader'].includes(companyCheck)){metadata.company_check=companyCheck;metadata.company_number=companyCheck==='sole_trader'?null:(companyNumber||null);metadata.company_status=companyCheck==='sole_trader'?null:(companyStatus||null)}

const signUpOptions={data:metadata,emailRedirectTo:window.location.origin};if(captchaToken)signUpOptions.captchaToken=captchaToken;
const {data,error}=await client.auth.signUp({email,password,options:signUpOptions});assert(error);
const identities=data.user?.identities;
if(!data.user||!Array.isArray(identities)||identities.length===0){clearPendingProfile();throw new Error("This email is already linked to an account. Sign in instead, then update your details in Profile & Settings.")}
rememberPendingProfile({userId:data.user.id,email,name,company,companyAddress,mobile});
if(data.session){const {error:pe}=await client.from("profiles").upsert(profileFromUser(data.user,{email,name,company,companyAddress,mobile}),{onConflict:"id"});assert(pe);clearPendingProfile()}
return data;
}
async function resendConfirmation(email,captchaToken){
 if(!enabled)throw new Error("Platform is not configured");
 email=String(email||"").trim().toLowerCase();
 if(!email)throw new Error("Enter your business email.");
 const options={emailRedirectTo:window.location.origin};if(captchaToken)options.captchaToken=captchaToken;
 const {error}=await client.auth.resend({type:"signup",email,options});assert(error);
}
async function signOut(){if(enabled){const {error}=await client.auth.signOut();assert(error)}}
async function hydrateState(){
 if(!enabled)return {enabled:false,user:null,users:[],projects:[]};
 const {data:{session},error:se}=await client.auth.getSession();assert(se);const user=session?.user;if(!user)return {enabled:true,user:null,users:[],projects:[]};
 // A stored or recovered session that still needs its second factor must never open the app.
 if(await mfaNeedsChallenge())return {enabled:true,user:null,users:[],projects:[],mfaRequired:true};
 let {data:profile,error:pe}=await client.from("profiles").select("*").eq("id",user.id).maybeSingle();assert(pe);
 const pending=pendingProfileFor(user),registration=profileFromUser(user,pending);
 if(!profile){
  // Idempotent: a second hydrate (session restore racing the confirmation sign-in, or a second tab)
  // must never hit HTTP 409 on profiles_pkey. A row that already exists is left untouched, then re-read.
  const {error:ie}=await client.from("profiles").upsert(registration,{onConflict:"id",ignoreDuplicates:true});assert(ie);
  const {data:existing,error:ee}=await client.from("profiles").select("*").eq("id",user.id).maybeSingle();assert(ee);
  profile=existing||registration;
 }
 {
  // Auth metadata belongs to this exact signed-in user and is the source
  // recorded during registration/profile updates. Prefer it (and the
  // short-lived matching pending registration record) over a stale profile
  // row so details from an earlier test/customer can never win by fallback.
  const repaired={...profile,full_name:hasText(registration.full_name)?registration.full_name:profile.full_name,company_name:hasText(registration.company_name)?registration.company_name:profile.company_name,company_address:hasText(registration.company_address)?registration.company_address:(profile.company_address||""),business_email:hasText(registration.business_email)?registration.business_email:profile.business_email,mobile_number:hasText(registration.mobile_number)?registration.mobile_number:profile.mobile_number};
  if(repaired.full_name!==profile.full_name||repaired.company_name!==profile.company_name||repaired.company_address!==(profile.company_address||"")||repaired.business_email!==profile.business_email||repaired.mobile_number!==profile.mobile_number){repaired.updated_at=new Date().toISOString();const {is_admin:_ignoredAdmin,...repairedWrite}=repaired;const {error:ue}=await client.from("profiles").upsert(repairedWrite,{onConflict:"id"});assert(ue);profile=repaired}
 }
 if(hasText(profile.full_name)&&hasText(profile.company_name)&&hasText(profile.business_email)&&hasText(profile.mobile_number))clearPendingProfile();
 const {data:rows,error:re}=await client.from("projects").select("project_data").eq("owner_id",user.id).order("created_at",{ascending:true});assert(re);
 const projects=(rows||[]).map(r=>({...r.project_data,owner:user.id}));
 const localUser={id:user.id,email:profile.business_email||user.email,name:profile.full_name||"",company:profile.company_name||"",companyAddress:profile.company_address||"",mobile:profile.mobile_number||""};
 lastSnapshot=JSON.stringify({projects,users:[localUser]});
 return {enabled:true,user:{id:user.id,email:localUser.email,authEmail:user.email||'',isCeo:isAdminProfile(profile)},users:[localUser],projects};
}
async function captureState(state){
 if(!enabled)return {enabled:false};
 const {data:{session:cs},error:cse}=await client.auth.getSession();assert(cse);if(!cs)return {enabled:true,synced:false,reason:"signed-out"};const {data:{user},error:ue}=await client.auth.getUser();if(ue&&(ue.name==="AuthSessionMissingError"||/session missing/i.test(ue.message||"")))return {enabled:true,synced:false,reason:"signed-out"};assert(ue);if(!user)return {enabled:true,synced:false,reason:"signed-out"};
 const rawCurrent=JSON.parse(JSON.stringify(state)),current={...rawCurrent,user:rawCurrent.user?.id===user.id?rawCurrent.user:{id:user.id,email:user.email},users:(rawCurrent.users||[]).filter(item=>item.id===user.id),projects:(rawCurrent.projects||[]).filter(project=>project.owner===user.id)},previous=lastSnapshot?JSON.parse(lastSnapshot):null;
 const account=(state.users||[]).find(u=>u.id===state.user?.id)||{};
 let {error}=await client.from("profiles").upsert(profileFromUser(user,account),{onConflict:"id"});assert(error);
 const metadata=user.user_metadata||{},metadataChanged=(hasText(account.name)&&account.name!==metadata.full_name)||(hasText(account.company)&&account.company!==metadata.company_name)||(hasText(account.companyAddress)&&account.companyAddress!==metadata.company_address)||(hasText(account.mobile)&&account.mobile!==metadata.mobile_number);
 if(metadataChanged){const {error:me}=await client.auth.updateUser({data:{full_name:account.name||"",company_name:account.company||"",company_address:account.companyAddress||"",mobile_number:account.mobile||""}});assert(me);clearPendingProfile()}
 // Only upsert projects that have actually changed since the last snapshot.
 // This prevents a stale in-memory copy of another project from overwriting
 // a newer edit that was saved in a different session.
 const previousProjects=new Map((previous?.projects||[]).map(p=>[p.id,p]));
 for(const p of (current.projects||[])){
  const old=previousProjects.get(p.id);
  if(old && JSON.stringify(old)===JSON.stringify(p)) continue; // unchanged
  ({error}=await client.from("projects").upsert({id:p.id,owner_id:user.id,name:p.name,building_use:p.facts?.buildingUse||null,site_address:p.address||null,dimensions:{length:p.facts?.length||null,width:p.facts?.width||null,height:p.facts?.height||null,roofPitch:p.facts?.roofPitch||null},stage:p.stage,project_data:p,updated_at:new Date().toISOString()}));assert(error)
 }
 const events=chronologicalChanges(previous,current);
 if(events.length){({error}=await client.from("project_events").insert(events.map(e=>({...e,actor_id:user.id}))));assert(error)}
 lastSnapshot=JSON.stringify(current);return {enabled:true,synced:true,eventCount:events.length};
}
async function deleteProject(projectId){
 if(!enabled)throw new Error("Platform is not configured");
 const {data:{session:cs},error:cse}=await client.auth.getSession();assert(cse);if(!cs)throw new Error("Sign in required");const {data:{user},error:ue}=await client.auth.getUser();assert(ue);if(!user)throw new Error("Sign in required");
 const {data:owned,error:oe}=await client.from("projects").select("id").eq("id",projectId).eq("owner_id",user.id).maybeSingle();assert(oe);
 if(!owned)throw new Error("Project not found or you do not have permission to delete it.");
 const prefix=`${user.id}/${projectId}`,paths=[];let offset=0;
 while(true){
  const {data:objects,error:le}=await client.storage.from("project-documents").list(prefix,{limit:100,offset,sortBy:{column:"name",order:"asc"}});assert(le);
  const batch=(objects||[]).filter(item=>item&&item.name).map(item=>`${prefix}/${item.name}`);paths.push(...batch);
  if(!objects||objects.length<100)break;offset+=objects.length;
 }
 if(paths.length){const {error:re}=await client.storage.from("project-documents").remove(paths);assert(re)}
 const {data:deleted,error:de}=await client.from("projects").delete().eq("id",projectId).eq("owner_id",user.id).select("id").maybeSingle();assert(de);
 if(!deleted)throw new Error("Project deletion was not completed.");
 lastSnapshot="";return {deleted:true,id:projectId,removedDocuments:paths.length};
}
async function uploadProjectDocument(projectId,file){
 if(!enabled)throw new Error("Platform is not configured");
 const guard=window.UploadGuard;if(!guard)throw new Error("Upload checks did not load. Please refresh and try again.");
 const {data:{session:cs},error:cse}=await client.auth.getSession();assert(cse);if(!cs)throw new Error("Sign in required");const {data:{user},error:ue}=await client.auth.getUser();assert(ue);if(!user)throw new Error("Sign in required");
 // Defence in depth: the UI validates first, but the stored file is always checked again here.
 let upload,contentType,storedExt,name;
 if(guard.isPrepared(file)){
  const v=await guard.validate(file);if(!v.ok)throw new Error(v.message);
  upload=file;contentType=v.contentType;storedExt=v.storedExt;name=guard.sanitiseName(file.name);
 }else{
  const prep=await guard.prepare(file);if(!prep.ok)throw new Error(prep.message);
  upload=prep.file;contentType=prep.contentType;storedExt=prep.storedExt;name=prep.name;
 }
 // Every stored upload (new files, replacements and quotations) asks the server first.
 let access=null;
 try{
  const response=await fetch("/api/stage2-access",{method:"GET",headers:{Authorization:"Bearer "+cs.access_token},credentials:"omit",cache:"no-store"});
  const data=await response.json().catch(()=>null);
  if(response.ok&&data&&typeof data.allowed==="boolean")access=data;
 }catch(e){access=null}
 if(!access||access.allowed!==true){
  throw new Error((access&&access.message)||(access?"Stage 2 needs an active plan. Choose Unlock Stage 2 to continue.":"Could not check access to Stage 2. Please try again."));
 }
 const {data:storedProject,error:projectErr}=await client.from("projects").select("project_data").eq("id",projectId).eq("owner_id",user.id).maybeSingle();assert(projectErr);
 const complete=d=>Boolean(d&&(d.stage1Complete===true||d.stage2Complete===true));
 if(!complete(storedProject&&storedProject.project_data)){
  // Stage 1 may have been completed moments ago while its save was still in progress.
  const local=typeof state!=="undefined"&&state&&state.user&&state.user.id===user.id?state:null;
  const localProject=local&&(local.projects||[]).find(p=>p&&String(p.id)===String(projectId)&&p.owner===user.id);
  if(localProject&&complete(localProject)){
   await captureState(local);
   const {data:again,error:againErr}=await client.from("projects").select("project_data").eq("id",projectId).eq("owner_id",user.id).maybeSingle();assert(againErr);
   if(!complete(again&&again.project_data))throw new Error("Complete Stage 1 before uploading files. Uploads are only available in Stage 2.");
  }else{
   throw new Error("Complete Stage 1 before uploading files. Uploads are only available in Stage 2.");
  }
 }
 const path=guard.storagePath(user.id,projectId,storedExt);
 let {error}=await client.storage.from("project-documents").upload(path,/^(doc|rtf)$/.test(storedExt)?upload.slice(0,upload.size,contentType):upload,{contentType});assert(error);
 ({error}=await client.from("documents").insert({project_id:projectId,owner_id:user.id,storage_path:path,original_name:name,mime_type:contentType,size_bytes:upload.size}));assert(error);
 ({error}=await client.from("project_events").insert({project_id:projectId,actor_id:user.id,event_type:"document.uploaded",payload:{name:name,type:contentType,size:upload.size}}));assert(error);
 return path;
}
async function deleteProjectDocument(projectId,entry){
 try{
  if(!enabled)return {removed:false,error:"Platform is not configured."};
  if(!entry||!entry.storagePath)return {removed:true,count:0};
  const {data:{session:cs},error:cse}=await client.auth.getSession();
  if(cse||!cs)return {removed:false,error:"Please sign in again to delete this file."};
  const {data:{user},error:ue}=await client.auth.getUser();
  if(ue||!user)return {removed:false,error:"Please sign in again to delete this file."};
  const prefix=user.id+"/"+projectId+"/";
  const paths=[entry.storagePath,...(Array.isArray(entry.versions)?entry.versions.map(v=>v&&v.storagePath):[])].filter(path=>typeof path==="string"&&path.startsWith(prefix));
  const unique=[...new Set(paths)];
  if(!unique.length)return {removed:false,error:"This file path could not be verified for your account."};
  const {error:re}=await client.storage.from("project-documents").remove(unique);assert(re);
  const {error:de}=await client.from("documents").delete().in("storage_path",unique).eq("owner_id",user.id);assert(de);
  return {removed:true,count:unique.length};
 }catch(error){
  console.warn("Stored document could not be removed",error);
  return {removed:false,error:(error&&error.message)||"The stored file could not be deleted. Please try again."};
 }
}
async function listUserStoragePaths(userId){
 const paths=new Set();
 const queue=[userId];
 while(queue.length){
  const folder=queue.shift();
  let offset=0;
  while(true){
   const {data:items,error}=await client.storage.from("project-documents").list(folder,{limit:100,offset,sortBy:{column:"name",order:"asc"}});
   assert(error);
   const list=items||[];
   for(const item of list){
    if(!item||!item.name)continue;
    const full=folder+"/"+item.name;
    // Supabase Storage folders have id === null; files have a non-null id.
    if(item.id===null)queue.push(full);else paths.add(full);
   }
   if(list.length<100)break;
   offset+=list.length;
  }
 }
 // Also include any storage_path recorded in public.documents for this user.
 const {data:docRows,error:docErr}=await client.from("documents").select("storage_path").eq("owner_id",userId);
 assert(docErr);
 for(const row of docRows||[]){
  if(row&&typeof row.storage_path==="string"&&row.storage_path.startsWith(userId+"/"))paths.add(row.storage_path);
 }
 return [...paths];
}
async function deleteAccount(){
 if(!enabled)throw new Error("Platform is not configured.");
 const {data:{session:cs},error:cse}=await client.auth.getSession();assert(cse);
 if(!cs)throw new Error("Please sign in again before deleting your account.");
 const {data:{user},error:ue}=await client.auth.getUser();assert(ue);
 if(!user)throw new Error("Please sign in again before deleting your account.");
 // Step 1: remove all stored files under this user's private folder first.
 // If any file removal fails, stop immediately so no half-deleted account is left behind.
 let paths=[];
 try{
  paths=await listUserStoragePaths(user.id);
  for(let i=0;i<paths.length;i+=100){
   const chunk=paths.slice(i,i+100);
   const {error:re}=await client.storage.from("project-documents").remove(chunk);
   assert(re);
  }
 }catch(error){
  throw new Error("We could not remove your uploaded files, so your account was not deleted. Please try again.");
 }
 // Step 2: atomically delete all DB rows (projects, documents, invites, profile, auth user) via SECURITY DEFINER RPC scoped to auth.uid().
 const {error:rpcErr}=await client.rpc("delete_my_account");
 if(rpcErr){
  throw new Error(rpcErr.message||"Your account could not be deleted just now. Please try again.");
 }
 // Step 3: clear local browser storage and end the local session.
 clearPendingProfile();
 try{localStorage.removeItem("projectcheck_master_v1")}catch(e){}
 try{sessionStorage.removeItem("projectcheck_stage1_review_v1")}catch(e){}
 lastSnapshot="";
 try{await client.auth.signOut({scope:"local"})}catch(e){}
 return {deleted:true,removedFiles:paths.length};
}
async function projectDocumentUrl(projectId,entry){
 if(!enabled)throw new Error("Platform is not configured");
 const {data:{session:cs},error:cse}=await client.auth.getSession();assert(cse);if(!cs)throw new Error("Sign in required");const {data:{user},error:ue}=await client.auth.getUser();assert(ue);if(!user)throw new Error("Sign in required");
 let path=entry.storagePath;
 if(!path){
  const {data:rows,error}=await client.from("documents").select("storage_path").eq("project_id",projectId).eq("owner_id",user.id).eq("original_name",entry.name).limit(2);assert(error);
  if(!rows?.length)throw new Error("This older record has no stored file. Use Replace to attach it.");
  if(rows.length!==1)throw new Error("More than one stored file has this name. Use Replace to attach the correct revision.");
  path=rows[0].storage_path;
 }
 if(!path.startsWith(user.id+"/"+projectId+"/"))throw new Error("Document does not belong to this project.");
 const safeName=window.UploadGuard?window.UploadGuard.sanitiseName(entry.name):"document";
 const signed=await client.storage.from("project-documents").createSignedUrl(path,60,{download:safeName});
 const {data,error}=signed;assert(error);
 return data.signedUrl;
}
// Drawing reading: the signed-in user's access token (sent as a Bearer token to /api/upload-reading and /api/drawing-dwg),
// and a short-lived signed link to a stored file (always a download link, like every other signed link here; the server fetches it, nothing is shown in the page).
async function accessToken(){
 if(!enabled)return "";
 const {data:{session}}=await client.auth.getSession();
 return session?.access_token||"";
}
async function storedFileSignedUrl(path,seconds=120){
 if(!enabled)throw new Error("Platform is not configured");
 const {data:{user},error:ue}=await client.auth.getUser();assert(ue);if(!user)throw new Error("Sign in required");
 if(!path||!String(path).startsWith(user.id+"/"))throw new Error("File does not belong to this account.");
 const safeName="drawing";
 const {data,error}=await client.storage.from("project-documents").createSignedUrl(path,seconds,{download:safeName});assert(error);
 return data.signedUrl;
}
window.ProjectCheckPlatform={accessToken,storedFileSignedUrl,projectDocumentUrl,enabled,client,turnstileSiteKey,mfaStatus,mfaEnroll,mfaVerifyEnrollment,mfaCancelEnrollment,mfaUnenroll,mfaNeedsChallenge,mfaChallengeVerify,signIn,requestPasswordReset,updatePassword,isRecovering,clearRecovery,onPasswordRecovery,signUp,resendConfirmation,signOut,hydrateState,captureState,deleteProject,deleteAccount,deleteProjectDocument,uploadProjectDocument};
})();

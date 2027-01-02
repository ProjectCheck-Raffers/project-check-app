
const KEY='projectcheck_master_v1';
const stage1ReviewRequested=new URLSearchParams(location.search).get('menu-preview')==='1';
const STAGE1_REVIEW_KEY='projectcheck_stage1_review_v1';
// stage3ImpactRegister (Batch 5, 2026-08-26): a GLOBAL (not per-project),
// INTERNAL-only governance list — see createStage3ImpactRegisterEntry()/
// addStage3ImpactRegisterEntry() in evidence.js. Started empty at Batch 5;
// the Planning Batch 2 Impact Register correction (2026-08-26) seeds
// exactly four authorised entries on load (see
// seedPlanningBatch2ImpactRegisterEntries(), called just after loadState()
// below) — nothing else populates it.
const defaultState={user:null,users:[],projects:[],stage3ImpactRegister:[]};
// Malformed/corrupted localStorage (manual tampering, a partial write, a future
// schema change) must never crash the whole app on load with an uncaught
// JSON.parse throw — fail safe to a fresh empty state instead of a blank page.

// Shallow-copies obj without any own "__proto__"/"constructor"/"prototype"
// key. JSON.parse gives a tampered value like {"__proto__":{...}} an
// ordinary *own* property literally named "__proto__" — it doesn't rewrite
// the object's real prototype by itself — but spreading that property
// forward into runtime state would still carry the name into later code,
// where a plain `target[key]=value` assignment elsewhere could trigger the
// real accessor and pollute a genuine prototype. Stripped at the one point
// untrusted localStorage data enters the app, before anything downstream
// (including a future change) ever sees it. See loadState().
function stripProtoKeys(obj){
let out={};
for(let k of Object.keys(obj)){if(k==='__proto__'||k==='constructor'||k==='prototype')continue;out[k]=obj[k]}
return out;
}
function loadState(){
try{
let raw=localStorage.getItem(KEY);
if(!raw)return {...defaultState};
let parsed=JSON.parse(raw);
if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {...defaultState};
let clean=stripProtoKeys(parsed);
// Field-level shape check too — a tampered/partial value like {users:"oops"}
// would otherwise pass the object check above and crash later on
// state.users.find()/state.projects.filter(). Any wrong-shaped field falls
// back to its default rather than the whole load falling back. Being an
// array isn't enough either — a tampered entry like users:[null] still
// crashes the very next state.users.find(x=>x.email===email), so each
// entry is checked (and proto-key-stripped) the same way the top-level
// object and the user object already are; non-object entries are simply
// dropped rather than crashing the whole array.
let cleanArr=a=>a.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)).map(stripProtoKeys);
// A stored user record with a missing/empty id would still be found by
// email at sign-in (the #login handler looks up state.users by email
// only), then written to state.user.id — the same shape loadState()
// already requires for state.user itself — leaving every project the
// customer creates afterwards with owner:undefined. email can't be
// sensibly defaulted, so a record without one is simply dropped (it was
// never reachable by the email-lookup sign-in flow anyway); a missing/
// invalid id is healed with a fresh one, same as project ids above.
let cleanUser=u=>{
if(typeof u.email!=='string'||!u.email)return null;
let id=typeof u.id==='string'&&u.id?u.id:crypto.randomUUID();
return {...u,id};
};
let users=Array.isArray(clean.users)?cleanArr(clean.users).map(cleanUser).filter(Boolean):defaultState.users;
// A project's id is trusted enough elsewhere in the app to be interpolated
// raw into onclick="route('project','${p.id}')" on the dashboard project
// list (dashboard() below) — unlike every *route*-driven id, this one is
// read straight out of stored project data, not the URL, so render()'s own
// UUID guard never sees it; a tampered id could break out of that
// attribute the same way the route id and door ids could before their
// equivalent fixes. p.name is passed
// through esc() everywhere it's *displayed* (esc() coerces safely via
// String(s??'')), but downloadReport()'s PDF filename does
// p.name.replace(/\W+/g,'-') directly with no such coercion — a
// non-string name throws there and aborts the download. Both are
// normalized here, healing rather than crashing.
let cleanProject=p=>{
let id=typeof p.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id)?p.id:crypto.randomUUID();
// Whole, non-negative numbers.
let clampDl=v=>Number.isFinite(v)?Math.max(0,Math.trunc(v)):0;
// Uploads are counted per stage per project (limit 2 each) and never decrease,
// so removing a file does not free a slot. Existing projects are seeded from the
// evidence already on record so the limit applies fairly to them too.
let u=p.uploads&&typeof p.uploads==='object'?p.uploads:{};
let ev=Array.isArray(p.evidence)?p.evidence:[];
let evKey=e=>{let t=e&&e.stage;return t==='Stage 1'?'s1':(typeof t==='string'&&/^Stage (1 complete|2)/.test(t))?'s2':null};
let uploads={s1:Math.max(clampDl(u.s1),ev.filter(e=>evKey(e)==='s1').length),s2:Math.max(clampDl(u.s2),ev.filter(e=>evKey(e)==='s2').length)};
let name=typeof p.name==='string'&&p.name?p.name:'Untitled project';
return {...p,id,name,uploads};
};
let projects=Array.isArray(clean.projects)?cleanArr(clean.projects).map(cleanProject):defaultState.projects;
// `typeof x==='object'` alone also admits arrays and objects missing the
// fields requireUser()/newProject() actually rely on — a truthy-but-
// malformed user would pass isLoggedIn checks and then write projects with
// owner:undefined. Require the exact shape a real signed-in user always
// has; anything else is treated as signed out rather than half-signed-in.
let cu=clean.user&&typeof clean.user==='object'&&!Array.isArray(clean.user)?stripProtoKeys(clean.user):null;
let user=cu&&typeof cu.id==='string'&&cu.id&&typeof cu.email==='string'&&cu.email?cu:defaultState.user;
// stage3ImpactRegister (Batch 5): same defensive shape-check style as
// users/projects above — a tampered/malformed value falls back to the
// empty default rather than crashing the internal ledger page that reads it.
let stage3ImpactRegister=Array.isArray(clean.stage3ImpactRegister)?cleanArr(clean.stage3ImpactRegister):defaultState.stage3ImpactRegister;
return {...defaultState,...clean,user,users,projects,stage3ImpactRegister};
}catch(e){return {...defaultState}}
}
let state=stage1ReviewRequested?{...defaultState}:loadState();
if(window.ProjectCheckPlatform?.enabled)state={...state,user:null,users:[],projects:[]};
// localStorage.setItem can throw (quota exceeded, private-browsing storage
// disabled) — a failed save must not crash the interaction the customer is
// mid-way through; the in-memory state still works for the rest of the session.
// Logged (not surfaced to the customer) so a real failure is diagnosable —
// this file has no other logging/telemetry path (see security-readiness.md).
const save=()=>{
  try {
    if(stage1ReviewRequested){
      if(state.user)sessionStorage.setItem(STAGE1_REVIEW_KEY,JSON.stringify(state));
    }else localStorage.setItem(KEY,JSON.stringify(state));
  } catch(e) {console.error('Project Check: could not save project state',e)}
  if(!stage1ReviewRequested&&window.ProjectCheckPlatform?.enabled)return window.ProjectCheckPlatform.captureState(state).catch(e=>{console.error('Project Check: platform sync failed',e);return {enabled:true,synced:false,reason:'error'}});
  return Promise.resolve({enabled:false});
};
// Planning Batch 2 — Controlled Stage 3 Impact Register Correction
// (2026-08-26): seeds exactly the four authorised Planning Batch 2 impact
// entries into the EXISTING, GLOBAL state.stage3ImpactRegister — see
// seedPlanningBatch2ImpactRegisterEntries()/PLANNING_BATCH2_IMPACT_ENTRIES
// in evidence.js. Safe to call on every load: the register's own
// dedupe_key mechanism means only the very first call ever appends
// anything; every later reload/revisit/rebuild appends nothing. Only
// saves when something actually changed, so a normal (already-seeded)
// reload never writes localStorage unnecessarily.
if(typeof seedPlanningBatch2ImpactRegisterEntries==='function'&&seedPlanningBatch2ImpactRegisterEntries(state))save();
// Planning Batch 3 (2026-08-26): reviews (never duplicates) the ONE
// existing Planning Batch 2 Impact Register entry this batch's own
// progression-advice work actually addresses — see
// reviewPlanningBatch3ImpactRegisterEntries() in evidence.js. Idempotent
// for the same reason as the seeding call above: a no-op after the first
// time it runs.
if(typeof reviewPlanningBatch3ImpactRegisterEntries==='function'&&reviewPlanningBatch3ImpactRegisterEntries(state))save();
// Planning Batch 4 (2026-08-26): reviews (never duplicates) the two further
// Planning Batch 2 Impact Register entries this batch now genuinely
// implements — see reviewPlanningBatch4ImpactRegisterEntries() in
// evidence.js. Idempotent, same as the two calls above.
if(typeof reviewPlanningBatch4ImpactRegisterEntries==='function'&&reviewPlanningBatch4ImpactRegisterEntries(state))save();
// Planning Batch 5 (2026-08-26): reviews (never duplicates) the final
// Planning Batch 2 Impact Register entry (portal evidence → future
// closure) — see reviewPlanningBatch5ImpactRegisterEntries() in
// evidence.js. Idempotent, same as the three calls above.
if(typeof reviewPlanningBatch5ImpactRegisterEntries==='function'&&reviewPlanningBatch5ImpactRegisterEntries(state))save();
const app=document.querySelector('#app');
// Static Stage 2 page (stage-2.html): no #app. The header, drawer and sign-in wiring run, but nothing is rendered into the page.
const STATIC_STAGE2=!app&&document.body.dataset.page==='stage-2';
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
const now=()=>new Date().toISOString();
// Prototype account credentials: salted SHA-256 client-side, so a customer's raw
// password never sits in plaintext in browser localStorage. This is still NOT a
// substitute for real server-side authentication (see security-readiness.md) —
// production must move authentication server-side (PRODUCTION SECURITY BLOCKER).
function randomSaltHex(){return [...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('')}
async function hashPassword(pass,saltHex){
let data=new TextEncoder().encode(saltHex+':'+pass);
let digest=await crypto.subtle.digest('SHA-256',data);
return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
// Loads the approved Project Check logo (assets/project-check-logo.png, unaltered)
// once as a data URI, so drawing.js can embed the real artwork in the drawing title
// block and downloadReport() can embed it in the PDF header. PC_LOGO_DATA_URL is
// declared in drawing.js (loaded before this file). Never falls back to a redrawn
// substitute — only to plain text — if the asset can't be loaded.
async function loadLogoDataUrl(){
try{
let res=await fetch('assets/project-check-logo.png');
let blob=await res.blob();
PC_LOGO_DATA_URL=await new Promise((resolve,reject)=>{let reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})
}catch(e){/* logo asset optional at runtime; title block/PDF fall back to text only */}
}
loadLogoDataUrl();
// Compact copies of the approved logo and the illustrative industrial-building reference image, used only inside the
// Stage 1/2 PDF. The full-size PNG files (2190 x 1574 and 1536 x 1024) were embedded uncompressed by jsPDF and made the
// Board Sign-Off PDF 17.8 MB; these JPEGs (assets/*-pdf.jpg) keep it well under 1 MB. The full-size logo stays for the drawing title block.
// Each falls back to no image (never a substitute) if the asset can't be loaded.
let PC_BUILDING_REPORT_DATA_URL=null,PC_LOGO_PDF_DATA_URL=null;
async function loadPdfImageDataUrl(path){
try{
let res=await fetch(path);
// fetch() only rejects on network failure, not on HTTP error status, so check ok: a 404/500 body must not be embedded as an image.
if(!res.ok)return null;
let blob=await res.blob();
return await new Promise((resolve,reject)=>{let reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})
}catch(e){return null}
}
async function loadBuildingReportDataUrl(){
PC_LOGO_PDF_DATA_URL=await loadPdfImageDataUrl('assets/project-check-logo-pdf.jpg');
PC_BUILDING_REPORT_DATA_URL=await loadPdfImageDataUrl('assets/project-check-building-reports-pdf.jpg');
}
loadBuildingReportDataUrl();
const SITE_SHELL_ROUTES=new Set(["home","signin","create","createProject","dashboard","project","projectSettings","projectDocuments","stage1Workspace","stage1","yourProject","stage1Summary","stage1Confirm","siteLayout","buildingLayout","stage2","stage2Summary","stage2Report","quotes","quotationSummary","pricing","profile","profileEdit","terms","privacy","contact"]);
let drawerReturnFocus=null;
// Stage 1 (12 Dec 2026): drawing the site boundary on the Site Layout map is mandatory. The Stage 1 pages after Site Layout
// cannot be reached (direct URL, menu or buttons) until one is drawn; render() sends the client back to Site Layout.
// Projects that already completed Stage 1 are never locked. Old "skipped" projects go back to drawing.
const STAGE1_BOUNDARY_GATED_ROUTES=['buildingLayout','stage1Confirm','stage1Summary'];
const STAGE1_BOUNDARY_REQUIRED_MESSAGE='Please finish your boundary all the way round and click your first point to close it.';
let siteLayoutGateMessage='';
function stage1SiteBoundaryDrawn(p){
  const f=(p&&p.facts)||{};
  return f.siteBoundaryStatus==='confirmed'&&Array.isArray(f.relevantBoundaries)&&f.relevantBoundaries.some(line=>Array.isArray(line)&&line.length>=2)
}
function stage1BoundaryGateBlocks(p){return !!p&&!p.stage1Complete&&!stage1SiteBoundaryDrawn(p)}
function route(name,id){const next=id?`${name}/${id}`:name;if(STATIC_STAGE2){location.assign(name==='home'?'/':name==='pricing'?'/pricing':'/#'+next);return}if(/^\/pricing\/?$/.test(location.pathname)&&next!=='pricing'){try{history.replaceState(null,'','/'+location.search)}catch(e){}}if(location.hash.slice(1)===next||(next==='pricing'&&!location.hash&&/^\/pricing\/?$/.test(location.pathname)))render();else location.hash=next}
function closeSiteDrawer(restoreFocus=true){
const drawer=document.querySelector("#siteDrawer"),backdrop=document.querySelector("#drawerBackdrop"),toggle=document.querySelector("#menuBtn");
if(!drawer||drawer.getAttribute("aria-hidden")==="true")return;
if(drawer.contains(document.activeElement))(drawerReturnFocus||toggle).focus();
drawer.inert=true;drawer.setAttribute("aria-hidden","true");backdrop.hidden=true;toggle.setAttribute("aria-expanded","false");document.body.classList.remove("drawer-open");
if(restoreFocus)(drawerReturnFocus||toggle).focus();drawerReturnFocus=null;
}
function openSiteDrawer(){
syncAuth();
const drawer=document.querySelector("#siteDrawer"),backdrop=document.querySelector("#drawerBackdrop"),toggle=document.querySelector("#menuBtn");
drawerReturnFocus=document.activeElement;drawer.inert=false;drawer.setAttribute("aria-hidden","false");backdrop.hidden=false;toggle.setAttribute("aria-expanded","true");document.body.classList.add("drawer-open");
drawer.querySelector(".drawer-project-journey button:not([hidden]),.drawer-nav :is(button,a[data-route]):not([hidden])")?.focus();
}
document.addEventListener('click',e=>{let r=e.target.closest('[data-route]');if(r){if(r.tagName==='A'){if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault()}closeSiteDrawer(false);route(r.dataset.route,r.dataset.id)}});
document.querySelector("#menuBtn").onclick=openSiteDrawer;
document.querySelector("#drawerClose").onclick=()=>closeSiteDrawer();
document.querySelector("#drawerBackdrop").onclick=()=>closeSiteDrawer();
document.querySelector("#drawerSignIn").onclick=()=>{closeSiteDrawer(false);authModal("signin")};
document.querySelector("#topbarSignIn").onclick=()=>authModal("signin");
document.querySelector("#topbarSignOut").onclick=()=>logout();
document.querySelector("#drawerCreateAccount").onclick=()=>{closeSiteDrawer(false);authModal("create")};
document.querySelector("#authBtn").onclick=()=>{closeSiteDrawer(false);logout()};
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeSiteDrawer()});

function drawerJourneyItem(label,status,tone,routeName,projectId,current=false,disabled=false,next=false,guest=false){
const routeAttributes=guest?' data-guest-step="1"':routeName&&!disabled?` data-route="${routeName}" data-id="${esc(projectId)}"`:"";
return `<button type="button" class="drawer-journey-item ${tone}${current?" current":""}${next&&!current?" next":""}"${routeAttributes}${current?' aria-current="page"':""}${disabled?" disabled":""}><span class="drawer-journey-dot" aria-hidden="true"></span><span class="drawer-journey-name">${esc(label)}</span><span class="drawer-journey-status">${esc(current?"Current":next?`Next · ${status}`:status)}</span></button>`
}
const DRAWER_STAGE1_STEPS=["Project Overview","Project Details","Your project","Site Layout","Building Design","Project Summary","Stage 1 Free Report"];
function drawerGuestStart(){closeSiteDrawer(false);if(state.user)newProject();else authModal("create")}
function drawerGuestStep(){closeSiteDrawer(false);if(state.user)newProject();else authModal("signin")}
function renderDrawerProjectJourney(p,currentRoute){
const drawer=document.querySelector("#siteDrawer"),context=document.querySelector("#drawerProjectContext"),journey=document.querySelector("#drawerProjectJourney"),card=document.querySelector("#drawerProjectCard"),guestIntro=document.querySelector("#drawerGuestIntro");
if(!context||!journey)return;
const visible=!!(state.user&&p);
drawer?.classList.toggle("has-project",visible);
drawer?.classList.toggle("has-guest-journey",!visible);
context.hidden=false;
if(card)card.hidden=!visible;
if(guestIntro)guestIntro.hidden=visible;
if(!visible){
journey.innerHTML=`
  <div class="drawer-stage-heading">Stage 1 · Initial Project Check</div>
  ${DRAWER_STAGE1_STEPS.map(label=>drawerJourneyItem(label,"To do","todo","","",false,false,false,true)).join("")}
  ${drawerJourneyItem("Stage 2","After your free report","locked","","",false,true)}
`;
journey.querySelectorAll("[data-guest-step]").forEach(button=>button.onclick=drawerGuestStep);
const startButton=document.querySelector("#drawerGuestStart");if(startButton)startButton.onclick=drawerGuestStart;
return;
}
const facts=projectFacts(p);
const stage1ProgressInfo=stage1Progress(p);
const detailsComplete=stage1ProgressInfo.detailsDone;
const yourProjectLeft=yourProjectMissing(p).length,yourProjectComplete=stage1ProgressInfo.questionsDone;
const siteLayoutComplete=stage1ProgressInfo.siteDone;
const buildingDesignComplete=stage1ProgressInfo.buildingDone;
const currentKey=currentRoute==="project"?"stage1Workspace":currentRoute;
const summaryComplete=Boolean(p.stage1SummaryConfirmed);
const reportComplete=Boolean(p.stage1Complete);
const steps=[
  {key:"projectSettings",label:"Project Details",done:detailsComplete,hint:"Details to add"},
  {key:"yourProject",label:"Your project",done:yourProjectComplete,hint:`${yourProjectLeft} to answer`},
  {key:"siteLayout",label:"Site Layout",done:siteLayoutComplete,hint:stage1SiteBoundaryDrawn(p)?"Confirm your Site Layout":"Site boundary not drawn yet"},
  {key:"buildingLayout",label:"Building Design",done:buildingDesignComplete,hint:facts.buildingDesignStatus==="confirmed"&&p.buildingDesign?.status==="confirmed"&&!p.buildingDesign.editing?"Confirm full design":"Building not designed yet"},
  {key:"stage1Confirm",label:"Project Summary",done:summaryComplete,hint:"Not confirmed yet"}
];
steps.push({key:"stage1Summary",label:"Stage 1 Free Report",done:reportComplete,hint:"Not generated yet"});
const doneCount=steps.filter(step=>step.done).length;
const readiness=stage1ProgressInfo.percent;
const nextKey=steps.find(step=>!step.done)?.key||"";
document.querySelector("#drawerProjectName").textContent=p.name||"Untitled project";
document.querySelector("#drawerProjectProgressLabel").textContent=`Stage 1 progress · ${readiness}% · ${stage1ProgressInfo.status}`;
document.querySelector("#drawerProjectProgressBar").style.width=`${readiness}%`;
if(card){
 let drawerRemaining=document.querySelector("#drawerProjectRemaining");
 if(!drawerRemaining){drawerRemaining=document.createElement("div");drawerRemaining.id="drawerProjectRemaining";card.appendChild(drawerRemaining)}
 drawerRemaining.innerHTML=stage1ProgressRemaining(p)
}
journey.innerHTML=`
  <div class="drawer-stage-heading">Stage 1 · Initial Project Check</div>
  ${drawerJourneyItem("Project Overview",readiness===100?"Complete":`${doneCount} of ${steps.length} steps done`,readiness===100?"complete":"pending","stage1Workspace",p.id,currentKey==="stage1Workspace")}
  ${steps.map(step=>drawerJourneyItem(step.label,step.done?(step.status||"Complete"):step.hint,step.done?(step.tone||"complete"):"todo",step.key,p.id,currentKey===step.key,false,step.key===nextKey)).join("")}
  ${reportComplete?(stage2ComingSoon(stage2AccessCached()&&stage2AccessCached().result)?drawerJourneyItem("Stage 2","Coming soon","locked","",p.id,false,true):drawerJourneyItem("Stage 2","Open","pending","stage2Summary",p.id,currentKey==="stage2Summary")):drawerJourneyItem("Stage 2","After your free report","locked","",p.id,false,true)}
`;
}

function syncAuth(){
const on=!!state.user;document.body.dataset.signedIn=on?"true":"false";const parts=(location.hash.slice(1)||"home").split("/"),r=parts[0],id=parts[1],authenticatedPage=["createProject","dashboard","project","projectSettings","projectDocuments","stage1Workspace","stage1Confirm","siteLayout","buildingLayout","profile","profileEdit"].includes(r);
const included=SITE_SHELL_ROUTES.has(r),quick=document.querySelector("#quickActionBtn"),projectsButton=document.querySelector("#projectsBtn"),profileButton=document.querySelector("#profileBtn");
document.querySelector("#siteNavActions").hidden=!included;
const drawerContact=document.querySelector("#drawerContact");if(drawerContact)drawerContact.hidden=!CONTACT_ENQUIRIES_ON;
if(!included)closeSiteDrawer(false);
projectsButton.hidden=!on;profileButton.hidden=!on;document.querySelector("#drawerSignIn").hidden=on;document.querySelector("#drawerCreateAccount").hidden=on;document.querySelector("#drawerSignoutSeparator").hidden=!on;document.querySelector("#authBtn").hidden=!on;document.querySelector("#topbarSignIn").hidden=on;document.querySelector("#topbarSignOut").hidden=!on;
const activeProjectId=id&&["project","projectSettings","projectDocuments","stage1Workspace","stage1","yourProject","stage1Summary","stage1Confirm","siteLayout","buildingLayout","stage2","stage2Summary","stage2Report","profile","profileEdit"].includes(r)?id:(firstProject()?.id||"");
const activeProject=activeProjectId?getP(activeProjectId):firstProject();
renderDrawerProjectJourney(activeProject,r);
if(activeProjectId)profileButton.dataset.id=activeProjectId;else delete profileButton.dataset.id;
let quickLabel="My Projects",quickAction=()=>route("dashboard");
if(r==="terms"||r==="privacy"||r==="pricing"){quickLabel="Home";quickAction=()=>route("home")}
else if(!on){quickLabel="Start free check";quickAction=()=>authModal("create")}
else if(r==="dashboard"){quickLabel="Profile & Settings";quickAction=()=>route("profile",activeProjectId||undefined)}
else if(r==="profileEdit"){quickLabel="Profile Overview";quickAction=()=>route("profile",activeProjectId||undefined)}
else if(r==="profile"){quickLabel="My Projects";quickAction=()=>route("dashboard")}
else if(["project","stage1Workspace","stage1Confirm","siteLayout","buildingLayout","projectSettings","projectDocuments"].includes(r)){quickLabel="My Projects";quickAction=()=>route("dashboard")}
quick.textContent=quickLabel;quick.onclick=quickAction;
const navCurrent=/^\/stage-2\/?$/.test(location.pathname)?"stage-2":(!location.hash&&/^\/pricing\/?$/.test(location.pathname))?"pricing":r;
document.querySelectorAll(".topbar-nav a").forEach(a=>{const key={"/":"home","/pricing":"pricing","/stage-2":"stage-2"}[a.getAttribute("href")];if(key===navCurrent)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
document.querySelectorAll("[data-drawer-route]").forEach(button=>{const activeRoute=navCurrent==="stage-2"||navCurrent==="pricing"?navCurrent:r==="profileEdit"?"profile":["project","projectSettings","projectDocuments","stage1Workspace","stage1Confirm","siteLayout","buildingLayout"].includes(r)?"dashboard":r;const active=button.dataset.drawerRoute===activeRoute;button.classList.toggle("active",active);if(active)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current")});
const accountPanel=document.querySelector("#drawerAccount");accountPanel.hidden=true;document.querySelector("#drawerAccountName").textContent="";
}
// A refresh must not decide "signed out" before the stored session is read: protected routes wait (neutral blank) until restore finishes,
// otherwise requireUser() sends the page to #signin and the route is lost.
// True while a stored session still needs its authenticator code: the app stays closed and sign-in shows the code step.
let mfaPending=false;
let sessionRestoring=Boolean(window.ProjectCheckPlatform?.enabled)&&!stage1ReviewRequested;
const PUBLIC_ROUTES_NO_WAIT=['home','signin','create','terms','privacy','contact','pricing'];
function routeWaitsForSession(r,restoring){return Boolean(restoring)&&!PUBLIC_ROUTES_NO_WAIT.includes(r)}
// Opens the "Choose a new password" panel. Used for the PASSWORD_RECOVERY event and for ?recovery=1 / type=recovery links.
function openPasswordReset(){
if(document.querySelector('.modal #authPanelReset'))return;
if(/type=recovery|access_token=/.test(location.hash))try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}
authModal('reset');
}
async function restorePlatformSession(){
if(!sessionRestoring)return;
const platform=window.ProjectCheckPlatform;
try{
// A recovery link signs the user in, but they must set a new password first, so the normal signed-in view stays closed.
if(platform.isRecovering?.()){state.user=null;state.users=[];state.projects=[];save();return}
let remote=await platform.hydrateState();
if(platform.isRecovering?.()){state.user=null;state.users=[];state.projects=[];save();return}
if(remote.mfaRequired){mfaPending=true;state.user=null;state.users=[];state.projects=[];save()}else if(remote.user){state.user=remote.user;state.users=remote.users;state.projects=remote.projects;save()}
}catch(e){console.error('Project Check: session restore failed',e)}
finally{
sessionRestoring=false;syncAuth();
if(platform.isRecovering?.()){render();openPasswordReset();return}
const current=(location.hash.slice(1)||'').split('/')[0];
// The sign-in and create-account pages are already on screen. Drawing them again here wiped what the visitor had typed
// and swallowed their first click on "Sign in". A visitor who is now signed in (e.g. after the confirmation link) goes to My Projects.
if(['signin','create'].includes(current)&&!state.user&&!mfaPending)return;
if(['signin','create'].includes(current)&&state.user)return route('dashboard');
render();
}
}
window.ProjectCheckPlatform?.onPasswordRecovery?.(()=>{if(!sessionRestoring)openPasswordReset()});
setTimeout(restorePlatformSession,0);
// Approved Four-Icon Set (2026-08-30): all four CHECK/UNDERSTAND/DECIDE/
// MOVE FORWARD icons now use the owner's approved reference image
// ("9. Images/Home page rev 2/Check-Understand-Decide-MoveForward/
// Check-Understand-Decide_MoveForward.png"), cropped into four separate
// asset files (assets/project-check-icon-*.png) — pixel-cropped only
// (exact boundaries found by scanning the source for each icon's own
// circle vs. the white background/gap before its text label), never
// redrawn/redesigned/approximated. Each crop already includes its own
// pale-green circular background at consistent relative scale, so it is
// rendered via .journey-icon img{width/height:100%} (styles.css) to fill
// the same circle slot previously used by hand-authored inline SVGs
// (2026-08-29 Homepage Locked Visual Conformance Correction) and, before
// that, the emoji (📋🔍📄🤝) used in the first Homepage Rebuild pass —
// both fully superseded now. Reused for both the hero-card mini-journey
// and the four detailed cards below, and by PRICING_ICONS further down
// (the Pricing page has been removed).
const HOMEPAGE_JOURNEY_ICONS={
check:'<img src="assets/project-check-icon-check.png" alt="Clipboard with checklist, representing Check">',
understand:'<img src="assets/project-check-icon-understand.png" alt="Magnifying glass over a bar chart, representing Understand">',
decide:'<img src="assets/project-check-icon-decide.png" alt="Document with a checkmark, representing Decide">',
moveforward:'<img src="assets/project-check-icon-moveforward.png" alt="Handshake, representing Move forward / Support">'
};
// The locked CHECK -> UNDERSTAND -> DECIDE -> MOVE FORWARD journey data —
// one source of truth reused for both the hero-card mini-journey and the
// four detailed "How Project Check works" cards below, so the two
// placements can never drift out of sync on label/badge/sequence. Every
// string here is unchanged, locked wording carried over verbatim from the
// 2026-08-29 Homepage Rebuild.
const HOMEPAGE_JOURNEY=[
{icon:'check',label:'Stage 1 · Free – shows the problems',detail:'Describe your project and site. Project Check shows the problems, the missing information and the items that need professional support.'},
{icon:'decide',label:'Stage 2 · Paid – shows the solutions',detail:'Bring planning, Building Regulations and drawing evidence together into clear solutions.'}
];
// Contact enquiries are not switched on yet. Set this to true to bring back the free consultation buttons, the contact form and its Send button.
const CONTACT_ENQUIRIES_ON=false;
const CONTACT_CLOSED_NOTE='Enquiries open soon. Please check back.';
function home(){
// Round 6 landing page (Figma "Landing page round 6"). Copy is word for word from Figma. Exactly one H1 (the hero headline).
const startAction=state.user?"route('dashboard')":"authModal('create')";
const consult=(cls)=>CONTACT_ENQUIRIES_ON?`<button type="button" class="r5-btn ${cls}" data-route="contact">Book a free 10-minute consultation</button>`:'';
const start=(cls)=>`<button type="button" class="r5-btn ${cls}" onclick="${startAction}">Start your free check</button>`;
const pitfalls=[["Your planning","planning"],["Your base","base"],["Your fire risks","fire-risks"],["Power, water and drains","services"],["Your design","design"],["Your duties as the client","safety-duties"]];
const ticks=["Prefabricated buildings can often go up in weeks rather than months","Bolted to the surface","Often no new groundworks, if the base suits"];
app.innerHTML=`<div class="r5-home">
<section class="r5-hero" aria-label="Project Check introduction"><div class="r5-wrap r6-hero-card"><span class="r6-hero-circle" aria-hidden="true"></span><span class="r6-hero-dots" aria-hidden="true"></span><span class="r6-hero-lines" aria-hidden="true"></span><div class="r5-hero-inner"><img class="r5-hero-logo" src="assets/project-check-logo.png" width="2190" height="1574" alt="Project Check — Know before you build."><span class="r6-rule" aria-hidden="true"></span><h1>Know the risks before you buy your prefabricated building</h1><p class="r5-lead">Understand the risks, requirements and missing information before you commit to your industrial building project.</p><div class="r5-cta-row">${start("r5-btn-primary")}${consult("r5-btn-secondary")}</div><p class="r5-trust">Free. About 5 minutes. No card, no sales calls from suppliers.</p></div></div></section>
<section class="r5-section r6-building" aria-labelledby="r6BuildH"><div class="r5-wrap r6-building-layout"><div class="r6-building-pic"><img src="assets/r6-building.png" alt="Prefabricated industrial building with loading doors" width="1000" height="562" loading="lazy"></div><div class="r6-building-text"><h2 id="r6BuildH" class="r5-h2">Need more space? A prefabricated building could be the answer</h2><p class="r5-body">Prefabricated steel and aluminium buildings give UK businesses warehouse, storage, workshop or production space sooner than a traditional build. They're made off site and bolted together at your premises. Some need little new foundation work, and an existing concrete yard may be suitable once an engineer has checked it.</p><div class="r6-callout"><p>Prefabricated buildings can often go up in weeks rather than months.</p><p>Getting the site ready is often what takes longer.</p></div><p class="r5-muted">Planning permission, building regulations approval, ground conditions, drainage, access and safety paperwork can all affect the work needed before installation.</p><p class="r6-closing">Project Check helps you understand what your project needs before you commit.</p></div></div></section>
<section class="r5-section r5-alt" aria-labelledby="r5YardH"><div class="r5-wrap r5-yard-layout"><div class="r5-yard-text"><h2 id="r5YardH" class="r5-h2">Can a prefabricated building go on my existing yard?</h2><p class="r5-body">Prefabricated steel and aluminium buildings, extensions and canopies bolt to the surface, so they can often sit on a suitable existing base, such as a yard, lorry park or loading bay. That only works if the base suits the building.</p><p class="r5-muted">Bolted, temporary and semi-permanent industrial buildings still almost always need planning permission — the 28-day rule is for marquees, not industrial buildings — and temporary buildings need a yearly maintenance check.</p></div><ul class="r5-ticks">${ticks.map(t=>`<li><img src="assets/r5-icon-tick.svg" alt="" aria-hidden="true" width="22" height="22"><span>${t}</span></li>`).join("")}</ul></div></section>
<section class="r5-section" aria-labelledby="r5CostsH"><div class="r5-wrap"><h2 id="r5CostsH" class="r5-h2 r5-h2-wide">The hidden costs of a prefabricated building</h2><p class="r5-body">You get a supplier quote and you're told to buy. Months later, the extra work turns up.</p><div class="r6-cost-cards">${pitfalls.map(p=>`<article class="r6-cost-card"><img src="assets/r6-icon-${p[1]}.svg" alt="" aria-hidden="true" width="72" height="72"><h3>${p[0]}</h3></article>`).join("")}</div><p class="r6-cost-shows">Project Check shows which of these apply to your site.</p><p class="r5-outcome">In our experience, these can add up to 30% to the combined cost of the building and its base, and hold a project up for six months.</p></div></section>
<section class="r5-section" aria-labelledby="pcHowH"><div class="r5-wrap"><h2 id="pcHowH" class="r5-h2">How it works</h2><ol class="pc-steps"><li class="pc-step"><span class="pc-step-n" aria-hidden="true">1</span><div><h3>Tell us about your project</h3><p>Answer a few plain questions about your building and your site.</p></div></li><li class="pc-step"><span class="pc-step-n" aria-hidden="true">2</span><div><h3>Get your free Stage 1 report</h3><p>See your risks by name and the information still missing.</p></div></li><li class="pc-step"><span class="pc-step-n" aria-hidden="true">3</span><div><h3>Unlock Stage 2 when you are ready</h3><p>Get full guidance on each risk for £150 a month ex VAT, with no contract.</p></div></li></ol><div class="pc-plans"><article class="pc-plan"><span class="pill">Stage 1 · Free</span><h3>Know your risks</h3><p>Risk names across planning, fire, building regulations, groundworks, wind and snow, and your duties as the client. Includes a rough budget estimate for the building and a Board Sign-Off summary PDF you can share.</p></article><article class="pc-plan pc-plan-paid"><span class="pill blue">Stage 2 · Paid</span><h3>Know what to do about them</h3><p>Full guidance, your local planning check, nearby council refusals, and like-for-like wind and snow quote and load checks that tie to your existing-yard base check. £150 a month ex VAT.</p></article></div><p class="pc-plans-note">Covers England, Wales, Scotland and Northern Ireland. <a href="/pricing" data-route="pricing">See pricing</a> · <a href="/stage-2">See what is in Stage 2</a></p><div class="r5-cta-row pc-mid-cta">${start("r5-btn-primary")}</div></div></section>
<section class="r5-band" aria-labelledby="r5TalkH"><div class="r5-wrap"><h2 id="r5TalkH">${CONTACT_ENQUIRIES_ON?'Free 10-minute consultation before you build':'Know before you build'}</h2><p>Built from more than 200 real industrial building projects. Project Check asks the questions an experienced project manager asks on every job.</p>${consult("r5-btn-white")}</div></section>
<footer class="home-footer r5-footer"><img src="assets/project-check-banner-logo.png" width="1000" height="280" alt="Project Check — Know before you build."><nav aria-label="Homepage footer"><button data-route="home">Home</button><button data-route="pricing">Pricing</button><a href="/stage-2">Stage 2</a><button onclick="${state.user?"logout()":"authModal()"}">${state.user?'Sign out':'Sign in'}</button></nav><span></span><div class="home-footer-legal"><div><a href="/privacy" data-route="privacy">Privacy Policy</a><a href="/terms" data-route="terms">Terms</a><button data-route="contact">Contact</button></div><small>© 2026 Project Check</small></div></footer>
<p class="r5-guidance">Guidance only, not professional advice.</p>
</div>`}
// Two-stage journey shared by the homepage and the sign-in sidebar.
// Green line-art shield/check icon for the new "confidence strip" (Rev 3)
// — same stroke family as the auth icons above.
const PRICING_SHIELD_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6z"></path><path d="M9 12l2 2 4-4"></path></svg>';
// Account / Sign-in Experience (2026-08-30, Approved Visual Reference task)
// — replaces the earlier single combined guess-the-intent form with two
// explicit, clearly separated views (EXISTING CUSTOMER sign in / NEW
// CUSTOMER create account), matching the approved reference. The
// underlying account mechanism is UNCHANGED — same state.users records,
// same salted-hash verification (including the one-time plaintext-password
// migration below), same save()/syncAuth()/route('dashboard') completion —
// only the presentation and which fields are shown/required per explicit
// user choice (rather than inferred after submission by an email lookup)
// have changed. New required fields on account creation (Full name,
// Company name) are genuinely captured and stored on the user record, not
// decorative — the reference's own "Required fields" list demands they
// are real inputs.
//
// Terms acceptance vs. the Privacy Policy vs. marketing consent remain
// three deliberately separate things, exactly as before:
//  - #caTerms is the only REQUIRED legal-acceptance control (Terms &
//    Conditions only — the Privacy Policy is not something a customer
//    "accepts" or "consents to" as a condition of creating an account).
//  - The Privacy Policy link sits alongside as plain informational text,
//    in the shared footer below both views, with no checkbox and no
//    validation.
//  - #caMarketing is a separate, unticked-by-default, OPTIONAL control —
//    account creation must succeed whether or not it's ticked.
//
// One deliberate departure from the reference's exact illustrative
// wording/elements, explained at point of use below: the footer's privacy
// line does not use the reference's "your data is... never shared"
// wording, since the approved Privacy Policy explicitly describes several
// lawful sharing scenarios (suppliers, payment providers, legal
// authorities) — an unqualified "never shared" claim would be inaccurate.
//
// "Forgot your password?" (2026-09-10, the owner's explicit instruction,
// account-panel review): inspected and confirmed dead — this is a static
// prototype with no email/backend of any kind, so no real recovery flow
// exists or could be "wired up" behind it. The earlier version kept it as
// a clickable control that revealed an inline disclaimer on click; that
// still visually promised a working action it didn't have. Replaced with
// plain, non-interactive text ("Password recovery coming soon") instead —
// same honest disclosure, no control that implies it does something.
//
// Mobile modal fix (2026-08-26): while this modal is open, the background
// page must not be the thing that scrolls in response to a touch/wheel
// gesture — only the modal card itself should (see the CSS fix on
// `.modal .card`, styles.css, for the actual reachability fix; this JS-side
// piece closes the remaining gap where a gesture starting on the backdrop,
// outside the card, would otherwise still scroll the hidden page behind a
// `position:fixed` modal). Scoped to authModal() only — the "New project"
// modal is untouched. Restored on every exit path (close and successful
// sign-in/account-creation) via closeAuthModal(), never left stuck hidden.
function closeAuthModal(d,previousBodyOverflow){document.body.style.overflow=previousBodyOverflow;d.remove()}
// Small, self-contained green line-art icons for this modal only (lock /
// building) — new supporting icons for new UI elements, distinct from the
// four APPROVED journey icons (Check/Understand/Decide/Move forward),
// which this modal reuses unmodified via HOMEPAGE_JOURNEY_ICONS.
const AUTH_LOCK_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
const AUTH_BUILDING_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="1"></rect><path d="M9 21v-3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"></path><line x1="8" y1="7" x2="8" y2="7.01"></line><line x1="12" y1="7" x2="12" y2="7.01"></line><line x1="16" y1="7" x2="16" y2="7.01"></line><line x1="8" y1="11" x2="8" y2="11.01"></line><line x1="12" y1="11" x2="12" y2="11.01"></line><line x1="16" y1="11" x2="16" y2="11.01"></line></svg>';
// Accessible show/hide password icons (2026-09-10, the owner's explicit
// instruction): replaces the earlier eye-emoji toggle. Same inline-SVG,
// same-stroke-family technique as AUTH_LOCK_ICON/AUTH_BUILDING_ICON above
// — no external icon asset/library added. AUTH_EYE_ICON is shown when the
// password is currently hidden (click reveals it); AUTH_EYE_OFF_ICON is
// shown when it is currently visible (click hides it again) — swapped by
// the .pw-toggle click handler below, together with the button's own
// aria-label ("Show password" / "Hide password").
const AUTH_EYE_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
const AUTH_EYE_OFF_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 5.1A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a13.1 13.1 0 0 1-3.05 3.94M6.5 6.53A13.1 13.1 0 0 0 1 12s4 7 11 7a10.9 10.9 0 0 0 5.47-1.47"></path><path d="M10.58 10.58a3 3 0 0 0 4.24 4.24"></path><path d="M3 3l18 18"></path></svg>';
// ---- Password rules (create account) ----
const PASSWORD_RULE_TEXT='Use at least 10 characters, with a mix of letters and numbers or symbols.';
function passwordProblem(pw){
 pw=String(pw||'');
 if(pw.length<10)return 'Your password needs at least 10 characters.';
 if(!/\p{L}/u.test(pw))return 'Add at least one letter.';
 if(!/[\d]|[^\p{L}\s]/u.test(pw))return 'Add at least one number or symbol.';
 return '';
}
// ---- Two-factor helpers ----
function mfaCodeFrom(value){return String(value||'').replace(/\s+/g,'')}
function mfaMessage(e){
 const m=String(e?.message||'');
 if(/invalid totp|invalid.*code|verification failed|expired/i.test(m))return 'That code is not right. Check your authenticator app and try again.';
 if(/rate|too many|limit/i.test(m))return 'Too many attempts. Please wait a minute and try again.';
 if(/fetch|network/i.test(m))return 'We could not reach the server. Check your connection and try again.';
 return m||'Something went wrong. Please try again.';
}
// ---- Optional Cloudflare Turnstile (only when a public site key is configured) ----
const TURNSTILE_SRC='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let turnstileLoading=null;
function turnstileKey(){return (window.ProjectCheckPlatform?.enabled&&window.ProjectCheckPlatform.turnstileSiteKey)||''}
function loadTurnstile(){
 if(window.turnstile)return Promise.resolve(window.turnstile);
 if(!turnstileLoading)turnstileLoading=new Promise((resolve,reject)=>{
  const sc=document.createElement('script');sc.src=TURNSTILE_SRC;sc.async=true;sc.defer=true;
  sc.onload=()=>window.turnstile?resolve(window.turnstile):reject(new Error('Security check unavailable'));
  sc.onerror=()=>{turnstileLoading=null;sc.remove();reject(new Error('Security check unavailable'))};
  document.head.appendChild(sc);
 });
 return turnstileLoading;
}
function turnstileWidgets(root){
 const widgets={};
 return {
  render(slotId){
   const key=turnstileKey(),slot=root.querySelector('#'+slotId);
   if(!key||!slot||widgets[slotId])return;
   widgets[slotId]={id:null,token:''};
   loadTurnstile().then(ts=>{
    if(!root.isConnected)return;
    widgets[slotId].id=ts.render(slot,{sitekey:key,callback:t=>{widgets[slotId].token=t},'expired-callback':()=>{widgets[slotId].token=''},'error-callback':()=>{widgets[slotId].token=''}});
   }).catch(e=>{delete widgets[slotId];console.error('Project Check: security check could not load',e)});
  },
  token(slotId){return turnstileKey()?(widgets[slotId]?.token||''):''},
  reset(slotId){const w=widgets[slotId];if(!w)return;w.token='';try{if(w.id!==null&&window.turnstile)window.turnstile.reset(w.id)}catch(e){}}
 };
}
// Email and message handed from the create-account page to the sign-in page (see goSignin inside authModal).
let authCarry=null;
// Company address can be typed on several lines. Store it as one line, with the
// lines joined by commas, so profile, metadata and summaries show it cleanly.
function normaliseCompanyAddress(value){
return String(value||'').replace(/\r\n?/g,'\n').split('\n').map(part=>part.trim().replace(/,+$/,'').trim()).filter(Boolean).join(', ').replace(/[ \t]+/g,' ').trim();
}
function authModal(initialPanel='signin',embedded=false){
if(['signin','create'].includes(initialPanel)&&!embedded){route(initialPanel);return;}
let previousBodyOverflow=document.body.style.overflow;if(!embedded)document.body.style.overflow='hidden';
let d=document.createElement('div');d.className=embedded?'signin-screen':'modal';
const journeyHtml=HOMEPAGE_JOURNEY.map(j=>`<div class="journey-step"><div class="journey-icon">${HOMEPAGE_JOURNEY_ICONS[j.icon]}</div><div><div class="eyebrow">${j.label}</div></div></div>`).join('');
d.innerHTML=`<div class="card auth-modal">
<div class="auth-main">
<aside class="signup-brand" id="signupBrand" hidden aria-label="About the free Stage 1 check">
<img class="signup-brand-logo" src="assets/project-check-banner-logo.png" width="1000" height="280" alt="Project Check — Know before you build.">
<p class="signup-strapline">Know before you build.</p>
<div class="signup-benefits"><p class="signup-benefits-label">Your free Stage 1 check</p>
<ul class="signup-points">
<li><span class="signup-point-icon"><svg viewBox="0 0 34 34" fill="none" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="#ffffff" stroke="#138025" stroke-width="2"/><path d="M10 17l5 5 9-10" stroke="#138025" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div><b>Spot risks early</b><span>Understand planning, building regulations and site risks before you commit.</span></div></li>
<li><span class="signup-point-icon"><svg viewBox="0 0 34 34" fill="none" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="#ffffff" stroke="#138025" stroke-width="2"/><path d="M10 17l5 5 9-10" stroke="#138025" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div><b>Get your free Stage 1 report</b><span>See your risks by name and the information still missing.</span></div></li>
<li><span class="signup-point-icon"><svg viewBox="0 0 34 34" fill="none" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="#ffffff" stroke="#138025" stroke-width="2"/><path d="M10 17l5 5 9-10" stroke="#138025" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div><b>Start free, with no card needed</b><span>Start your free check.</span></div></li>
</ul></div>
<div class="signup-b2b signup-b2b-side"><p class="signup-b2b-heading"><b>Project Check is for Commercial &amp; Business Projects Only</b></p><p class="signup-b2b-text">Project Check operates strictly on a business-to-business (B2B) basis. Please register using your official company details. Due to statutory consumer protection laws, our platform is not available for private, personal, or domestic projects.</p></div>
</aside>
<div class="auth-modal-header"><img class="auth-logo" src="assets/project-check-logo.png" alt="Project Check — Know before you build."><button type="button" class="auth-close" id="authClose" aria-label="Close">&times;</button></div>
<div class="auth-banner" id="authBanner"><p class="form-status" id="authStatus" role="status" hidden></p><p class="form-error" id="authError" role="alert" hidden></p><div class="auth-resend" id="authResendRow" hidden><button type="button" class="btn outline-green full" id="resendConfirmBtn">Resend confirmation email</button></div></div>
<div class="auth-panel" id="authPanelSignin">
<div class="auth-intro"><span class="auth-badge">Secure sign in</span><h2>Welcome back</h2><p class="meta auth-center">Sign in to continue your Project Check.</p></div>
<button class="btn green full" id="adminQuickBtn" hidden aria-hidden="true" tabindex="-1">Admin</button>
<div class="field"><label for="siEmail">Business email</label><input id="siEmail" type="email" autocomplete="email" placeholder="name@company.com"></div>
<div class="field"><label for="siPass">Password</label><div class="password-field"><input id="siPass" type="password" autocomplete="current-password" placeholder="Enter your password"><button type="button" class="pw-toggle" data-target="siPass" data-label="1" aria-label="Show password">${AUTH_EYE_ICON}<span class="pw-toggle-label" aria-hidden="true">Show</span></button></div></div>
<p class="field-note"><button type="button" class="linklike" id="showRecovery">Forgot your password?</button></p>
${turnstileKey()?'<div class="turnstile-slot" id="siTurnstile"></div>':''}
<button class="btn green full" id="signinBtn">Sign in</button>
<div class="auth-divider"><span>New to Project Check?</span></div>
<button class="btn outline-green full" id="showCreate">Create a free account</button>
</div>
<div class="auth-panel" id="authPanelRecovery" style="display:none">
<div class="auth-intro"><span class="auth-badge">Secure recovery</span><h2>Reset your password</h2><p class="meta auth-center">Enter your business email and we will send you a secure reset link.</p></div>
<div class="field"><label for="recoveryEmail">Business email</label><input id="recoveryEmail" type="email" autocomplete="email" placeholder="name@company.com"></div>
<button class="btn green full" id="requestRecoveryBtn">Send reset link</button>
<p class="auth-switch"><button type="button" class="linklike" id="cancelRecovery">Return to sign in</button></p>
</div>
<div class="auth-panel" id="authPanelReset" style="display:none">
<div class="auth-intro"><span class="auth-badge">Secure recovery</span><h2>Choose a new password</h2><p class="meta auth-center">${PASSWORD_RULE_TEXT} Your password is sent securely and is never stored by Project Check.</p></div>
<div class="field"><label>New password</label><div class="password-field"><input id="resetPass" type="password" autocomplete="new-password" placeholder="Enter a new password"><button type="button" class="pw-toggle" data-target="resetPass" aria-label="Show password">${AUTH_EYE_ICON}</button></div></div>
<div class="field"><label>Confirm new password</label><div class="password-field"><input id="resetPassConfirm" type="password" autocomplete="new-password" placeholder="Enter it again"><button type="button" class="pw-toggle" data-target="resetPassConfirm" aria-label="Show password">${AUTH_EYE_ICON}</button></div></div>
<button class="btn green full" id="resetPasswordBtn">Save new password</button>
</div>
<div class="auth-panel" id="authPanelMfa" style="display:none">
<div class="auth-intro"><span class="auth-badge">Two-factor sign-in</span><h2>Enter your code</h2><p class="meta auth-center">Open your authenticator app and enter the 6-digit code for Project Check.</p></div>
<div class="field"><label for="mfaCode">6-digit code</label><input id="mfaCode" class="mfa-code-input" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="7" autocomplete="one-time-code" placeholder="000000"></div>
<p class="form-error" id="mfaError" role="alert" hidden></p>
<button class="btn green full" id="mfaVerifyBtn">Verify</button>
<p class="auth-switch"><button type="button" class="linklike" id="mfaCancelBtn">Cancel sign-in</button></p>
</div>
<div class="auth-panel" id="authPanelCreate" style="display:none">
<div class="auth-intro"><h2>Create your Project Check account</h2><p class="meta auth-center">Your project information stays together as you move through each stage.</p></div>
<div class="signup-b2b signup-b2b-inline"><p class="signup-b2b-heading"><b>Project Check is for Commercial &amp; Business Projects Only</b></p><p class="signup-b2b-text">Project Check operates strictly on a business-to-business (B2B) basis. Please register using your official company details. Due to statutory consumer protection laws, our platform is not available for private, personal, or domestic projects.</p></div>
<div class="signup-fields">
<fieldset class="company-number-choice" id="caCompanyChoice"><legend>Do you have a company number?</legend>
<div class="company-number-options"><label class="company-number-option"><input type="radio" name="caHasCompanyNumber" id="caHasCompanyYes" value="yes" checked><span>Yes</span></label>
<label class="company-number-option"><input type="radio" name="caHasCompanyNumber" id="caHasCompanyNo" value="no"><span>No, I'm a sole trader or partnership</span></label></div></fieldset>
<div class="field company-number-field" id="caCompanyNumberBlock"><label for="caCompanyNumber">Company number</label>
<div class="company-number-row"><input id="caCompanyNumber" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="e.g. 12345678"><button type="button" class="btn outline-green" id="caCompanyCheckBtn">Check</button></div>
<p class="company-check-result" id="caCompanyCheckResult" role="status" aria-live="polite" hidden></p></div>
<div class="signup-pair"><div class="field"><label for="caName">Full name</label><input id="caName" type="text" autocomplete="name" placeholder="Enter your full name"></div>
<div class="field"><label for="caCompany">Company name</label><input id="caCompany" type="text" autocomplete="organization" placeholder="Enter your company name"></div></div>
<div class="field"><label for="caCompanyAddress">Company address</label><textarea id="caCompanyAddress" rows="4" autocomplete="street-address" placeholder="Building, street, town, postcode"></textarea></div>
<div class="signup-pair"><div class="field"><label for="caEmail">Business email</label><input id="caEmail" type="email" autocomplete="email" placeholder="name@company.com"></div>
<div class="field"><label for="caMobile">Mobile number</label><input id="caMobile" type="tel" inputmode="tel" autocomplete="tel" required placeholder="e.g. 07700 900000"></div></div>
<div class="field signup-password"><label for="caPass">Password</label><div class="password-field"><input id="caPass" type="password" autocomplete="new-password" placeholder="Create a password"><button type="button" class="pw-toggle" data-target="caPass" data-label="1" aria-label="Show password">${AUTH_EYE_ICON}<span class="pw-toggle-label" aria-hidden="true">Show</span></button></div></div>
<p class="field-note pw-rules" id="caPassRules">${PASSWORD_RULE_TEXT}</p><p class="pw-live" id="caPassLive" aria-live="polite"></p>
</div>
<div class="consent-row" id="caSoleTraderRow" hidden><input type="checkbox" id="caSoleTrader"><label for="caSoleTrader">I confirm I trade as a business, not as a private individual.</label></div>
<div class="consent-row"><input type="checkbox" id="caTerms"><label for="caTerms">I agree to the <a class="linklike" href="/terms" target="_blank" rel="noopener">Terms &amp; Conditions</a> and <a class="linklike" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a></label></div>
<p class="signup-legal-note">Opens in a new window. Your details stay filled in.</p>
<div class="consent-row"><input type="checkbox" id="caMarketing"><label for="caMarketing">I'm happy to receive occasional marketing updates about Project Check <span class="meta">(optional)</span></label></div>

${turnstileKey()?'<div class="turnstile-slot" id="caTurnstile"></div>':''}
<button class="btn green full" id="createBtn">Create account &amp; start free</button>
<p class="auth-switch">Already have an account? <button type="button" class="linklike" id="showSignin">Sign in</button></p>
</div>
<div class="auth-b2b-notice"><div class="auth-b2b-icon">${PRICING_SHIELD_ICON}</div><div><p><b>Project Check is for business projects only.</b></p><p class="meta">Please create your account using your company details. Project Check is not intended for private/domestic projects.</p></div></div>
</div>
<div class="auth-sidebar">
<h3>One account. All stages. Complete clarity.</h3>
<p class="meta">Your Project Record stays with you from start to finish.</p>
<div class="journey-steps auth-journey">${journeyHtml}</div>
</div>
<div class="auth-footer"></div>
</div>`;
if(embedded){
app.replaceChildren(d);
d.querySelector('.auth-modal-header').hidden=true;
d.querySelector('.auth-sidebar').hidden=true;
const footer=document.createElement('footer');footer.className='home-footer';
footer.innerHTML='<img src="assets/project-check-banner-logo.png" alt="Project Check — Know before you build."><nav aria-label="Account footer"><button data-route="home">Home</button><button data-route="signin">Sign in</button></nav><span></span><div class="home-footer-legal"><div></div><small>© 2026 Project Check</small></div>';
app.appendChild(footer);
}else document.body.appendChild(d);
// Customer registration stays visible on the secure test platform. The existing\n// Create a free account control opens the established registration panel.
d.querySelector('#authClose').onclick=()=>{
// Closing the reset form without a new password must not leave the recovery link's session signed in.
if(d.querySelector('#authPanelReset').style.display==='block'){const platform=window.ProjectCheckPlatform;if(platform?.enabled){platform.clearRecovery();platform.signOut().catch(e=>console.error('Project Check: sign out failed',e))}const clean=new URL(location.href);clean.searchParams.delete('recovery');try{history.replaceState({},'',clean.pathname+clean.search)}catch(e){}}
closeAuthModal(d,previousBodyOverflow)};
// Accessible show/hide password toggle (2026-09-10): a real <button>, so
// Enter/Space already activate it via this same click handler with no
// extra keydown wiring needed. Swaps the icon AND the aria-label together
// so assistive tech always announces the ACTION the next click performs
// ("Show password" while hidden, "Hide password" once revealed), not a
// static label that goes stale after the first toggle.
d.querySelectorAll('.pw-toggle').forEach(btn=>btn.onclick=()=>{
let inp=d.querySelector('#'+btn.dataset.target);
const reveal=inp.type==='password';
inp.type=reveal?'text':'password';
btn.setAttribute('aria-label',reveal?'Hide password':'Show password');
btn.innerHTML=(reveal?AUTH_EYE_OFF_ICON:AUTH_EYE_ICON)+(btn.dataset.label?'<span class="pw-toggle-label" aria-hidden="true">'+(reveal?'Hide':'Show')+'</span>':'');
});
const turnstile=turnstileWidgets(d);
let afterMfa=null;
// On-page messages (no pop-ups). status = role="status", error = role="alert"; both stay until the next action.
const statusEl=d.querySelector('#authStatus'),errorEl=d.querySelector('#authError'),resendRow=d.querySelector('#authResendRow'),resendBtn=d.querySelector('#resendConfirmBtn');
let resendEmail='';
const clearBanner=()=>{statusEl.hidden=true;errorEl.hidden=true;resendRow.hidden=true;statusEl.textContent='';errorEl.textContent=''};
const showBanner=(el,text,resend)=>{clearBanner();el.textContent=text;el.hidden=false;resendRow.hidden=!resend;try{el.scrollIntoView({block:'nearest'})}catch(e){}};
const say=(text,resend)=>showBanner(statusEl,text,resend);
const warn=(text,resend)=>showBanner(errorEl,text,resend);
// Reuse the same phone B2B notice on sign-in, recovery, reset and two-factor screens.
if(embedded){const notice=d.querySelector('#authPanelCreate .signup-b2b-inline');['Signin','Recovery','Reset','Mfa'].forEach(name=>{const intro=d.querySelector('#authPanel'+name+' .auth-intro');if(notice&&intro)intro.after(notice.cloneNode(true))})}
const showPanel=which=>{clearBanner();['Signin','Recovery','Reset','Create','Mfa'].forEach(name=>{d.querySelector('#authPanel'+name).style.display=which===name.toLowerCase()?'block':'none'});if(which==='signin')turnstile.render('siTurnstile');if(which==='create')turnstile.render('caTurnstile');if(which==='mfa'){const c=d.querySelector('#mfaCode');setTimeout(()=>c.focus(),0)}const useShared=embedded||which==='create';const brand=d.querySelector('#signupBrand');if(brand)brand.hidden=!useShared;d.classList.toggle('signup-layout',useShared)};
const finishSignIn=async()=>{const remote=await ProjectCheckPlatform.hydrateState();if(remote.mfaRequired){showMfaStep(null);return}if(!remote.user)throw new Error('Sign in failed.');mfaPending=false;state.user=remote.user;state.users=remote.users;state.projects=remote.projects;save();closeAuthModal(d,previousBodyOverflow);syncAuth();route('dashboard')};
const showMfaStep=(next,message)=>{afterMfa=next||finishSignIn;mfaPending=true;const c=d.querySelector('#mfaCode'),er=d.querySelector('#mfaError');c.value='';er.hidden=!message;er.textContent=message||'';showPanel('mfa')};
const mfaCancel=async()=>{try{await ProjectCheckPlatform.signOut()}catch(e){console.error('Project Check: sign out failed',e)}mfaPending=false;state.user=null;state.users=[];state.projects=[];save();syncAuth();d.querySelector('#mfaCode').value='';d.querySelector('#mfaError').hidden=true;showPanel('signin')};
d.querySelector('#mfaCancelBtn').onclick=mfaCancel;
d.querySelector('#mfaCode').addEventListener('keydown',ev=>{if(ev.key==='Enter')d.querySelector('#mfaVerifyBtn').click()});
d.querySelector('#mfaVerifyBtn').onclick=async()=>{
 const btn=d.querySelector('#mfaVerifyBtn'),er=d.querySelector('#mfaError'),code=mfaCodeFrom(d.querySelector('#mfaCode').value);
 er.hidden=true;
 if(!/^\d{6}$/.test(code)){er.textContent='Enter the 6-digit code from your authenticator app.';er.hidden=false;return}
 btn.disabled=true;
 try{await ProjectCheckPlatform.mfaChallengeVerify(code);await (afterMfa||finishSignIn)()}
 catch(e){er.textContent=mfaMessage(e);er.hidden=false;d.querySelector('#mfaCode').select()}
 finally{btn.disabled=false}
};
const passInput=d.querySelector('#caPass'),passLive=d.querySelector('#caPassLive');
passInput.addEventListener('input',()=>{const v=passInput.value;if(!v){passLive.textContent='';passLive.className='pw-live';return}const problem=passwordProblem(v);passLive.textContent=problem||'Looks good.';passLive.className='pw-live '+(problem?'pw-live-warn':'pw-live-ok')});
d.querySelector('#showCreate').onclick=()=>embedded?route('create'):showPanel('create');
// Moves to the sign-in form with the email filled in, and an optional on-page message. The embedded sign-in page is a separate
// screen, so the email and message are handed over through authCarry and picked up when it is drawn.
const goSignin=(email,message,resend)=>{
 if(embedded){authCarry={email,message,resend};route('signin');return}
 if(email)d.querySelector('#siEmail').value=email;
 showPanel('signin');
 if(message)say(message,resend);
 resendEmail=email||'';
};
d.querySelector('#showSignin').onclick=()=>goSignin(d.querySelector('#caEmail').value.trim().toLowerCase());
d.querySelector('#showRecovery').onclick=()=>{d.querySelector('#recoveryEmail').value=d.querySelector('#siEmail').value.trim().toLowerCase();showPanel('recovery')};
d.querySelector('#cancelRecovery').onclick=()=>goSignin(d.querySelector('#recoveryEmail').value.trim().toLowerCase());
d.querySelector('#requestRecoveryBtn').onclick=async()=>{
 const btn=d.querySelector('#requestRecoveryBtn'),email=d.querySelector('#recoveryEmail').value.trim().toLowerCase();
 if(!email)return warn('Enter your business email.');
 if(!window.ProjectCheckPlatform?.enabled)return warn('Secure password recovery is unavailable.');
 btn.disabled=true;
 try{await ProjectCheckPlatform.requestPasswordReset(email);goSignin(email,'If a Project Check account exists for '+email+', a secure reset link has been sent. Open it, choose a new password, then sign in.')}catch(e){warn(e.message||'Password recovery could not be started. Please try again.')}
 finally{btn.disabled=false}
};
d.querySelector('#resetPasswordBtn').onclick=async()=>{
 const btn=d.querySelector('#resetPasswordBtn'),password=d.querySelector('#resetPass').value,confirmation=d.querySelector('#resetPassConfirm').value;
 const problem=passwordProblem(password);
 if(problem)return warn(PASSWORD_RULE_TEXT+' '+problem);
 if(password!==confirmation)return warn('The passwords do not match.');
 if(!window.ProjectCheckPlatform?.enabled)return warn('Secure password recovery is unavailable.');
 btn.disabled=true;
 try{
  if(await ProjectCheckPlatform.mfaNeedsChallenge()){showMfaStep(()=>d.querySelector('#resetPasswordBtn').onclick());return}
  await ProjectCheckPlatform.updatePassword(password);
  const cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('recovery');cleanUrl.hash='';history.replaceState({},'',cleanUrl.pathname+cleanUrl.search);
  await finishSignIn();
 }catch(e){warn(e.message||'Your password could not be updated. Please request a new reset link.')}
 finally{btn.disabled=false}
};
resendBtn.onclick=async()=>{
 const email=(resendEmail||d.querySelector('#siEmail').value||d.querySelector('#caEmail').value).trim().toLowerCase();
 if(!email)return warn('Enter your business email first.',true);
 if(!window.ProjectCheckPlatform?.enabled)return warn('Secure account access is unavailable.');
 const captchaToken=turnstile.token('siTurnstile');
 if(turnstileKey()&&!captchaToken)return warn('Please complete the security check below, then press Resend again.',true);
 resendBtn.disabled=true;
 try{try{await ProjectCheckPlatform.resendConfirmation(email,captchaToken||undefined)}finally{turnstile.reset('siTurnstile')}say('We have sent another confirmation email to '+email+'. Check your inbox and spam folder.',true)}
 catch(e){warn(e.message||'The confirmation email could not be sent. Please try again.',true)}
 finally{resendBtn.disabled=false}
};
// Companies House check at sign-up (preview, 2 Jan 2027).
const PERSONAL_EMAIL_DOMAINS=['gmail.com','googlemail.com','outlook.com','outlook.co.uk','hotmail.com','hotmail.co.uk','live.com','live.co.uk','msn.com','yahoo.com','yahoo.co.uk','ymail.com','rocketmail.com','icloud.com','me.com','mac.com','aol.com','aol.co.uk','proton.me','protonmail.com','protonmail.ch','pm.me','gmx.com','gmx.co.uk','gmx.net','gmx.de','mail.com','btinternet.com','sky.com','virginmedia.com','talktalk.net','blueyonder.co.uk','ntlworld.com','yandex.com','yandex.ru','mail.ru','zohomail.com','zohomail.eu','tutanota.com','tuta.io','fastmail.com','hushmail.com'];
const isPersonalEmail=email=>{const parts=String(email||'').trim().toLowerCase().split('@'),domain=parts.length>1?parts[parts.length-1].replace(/\.+$/,''):'';return PERSONAL_EMAIL_DOMAINS.some(d=>domain===d||domain.endsWith('.'+d))};
const normaliseCompanyNumber=value=>{let v=String(value||'').toUpperCase().replace(/[\s-]+/g,'');if(/^\d{1,8}$/.test(v))v=v.padStart(8,'0');const m=v.match(/^([A-Z]{2})(\d{1,6})$/);if(m)v=m[1]+m[2].padStart(6,'0');return v};
const companyStatusLabel=st=>String(st||'').replace(/-/g,' ').replace(/^./,c=>c.toUpperCase());
const companyCheck={number:'',outcome:'',status:'',name:''};
const companyPathIsNo=()=>Boolean(d.querySelector('#caHasCompanyNo')?.checked);
const setCompanyResult=(kind,text)=>{const el=d.querySelector('#caCompanyCheckResult');if(!el)return;el.hidden=!text;el.textContent=text||'';el.className='company-check-result'+(kind?' is-'+kind:'')};
const applyCompanyPath=()=>{
 const no=companyPathIsNo();
 d.querySelector('#caCompanyNumberBlock').hidden=no;
 d.querySelector('#caSoleTraderRow').hidden=!no;
 const nameLabel=d.querySelector('label[for="caCompany"]'),addrLabel=d.querySelector('label[for="caCompanyAddress"]');
 if(nameLabel)nameLabel.textContent=no?'Business name':'Company name';
 if(addrLabel)addrLabel.textContent=no?'Trading address':'Company address';
 d.querySelector('#caCompany').placeholder=no?'Enter your business name':'Enter your company name';
};
let activeCompanyPath='yes',companyLookupSeq=0,companyPending=null;
const companyAuto={name:'',address:''};
const companyPathSaved={yes:null,no:null};
const readYesDetails=()=>activeCompanyPath==='no'?(companyPathSaved.yes||{name:'',address:''}):{name:d.querySelector('#caCompany').value,address:d.querySelector('#caCompanyAddress').value};
const writeYesDetails=values=>{if(activeCompanyPath==='no'){companyPathSaved.yes={...values}}else{d.querySelector('#caCompany').value=values.name;d.querySelector('#caCompanyAddress').value=values.address}};
const runCompanyCheck=(retry=false)=>{
 const input=d.querySelector('#caCompanyNumber'),number=normaliseCompanyNumber(input.value),btn=d.querySelector('#caCompanyCheckBtn');
 const resetPending=()=>{companyLookupSeq++;companyPending=null;btn.disabled=false};
 if(!number){resetPending();Object.assign(companyCheck,{number:'',outcome:'',status:'',name:''});setCompanyResult('','');return Promise.resolve({...companyCheck})}
 input.value=number;
 if(!/^[A-Z0-9]{8}$/.test(number)){resetPending();Object.assign(companyCheck,{number,outcome:'invalid',status:'',name:''});setCompanyResult('bad','Enter a valid company number, for example 12345678, SC123456 or NI123456.');return Promise.resolve({...companyCheck})}
 if(companyPending&&companyPending.number===number)return companyPending.promise;
 if(companyCheck.number===number&&['verified','blocked','not_found','unverified'].includes(companyCheck.outcome)&&!(retry===true&&companyCheck.outcome==='unverified'))return Promise.resolve({...companyCheck});
 const seq=++companyLookupSeq,startDetails=readYesDetails();
 const promise=(async()=>{
  setCompanyResult('pending','Checking Companies House\u2026');
  btn.disabled=true;
  let data=null;
  try{
   const res=await fetch('/api/company-lookup?number='+encodeURIComponent(number),{headers:{Accept:'application/json'},signal:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(12000):undefined});
   if(res.status===400)data={result:'invalid'};else if(res.ok)data=await res.json();
  }catch(e){data=null}
  if(seq!==companyLookupSeq)return {...companyCheck};
  companyPending=null;btn.disabled=false;
  if(normaliseCompanyNumber(input.value)!==number)return {...companyCheck};
  Object.assign(companyCheck,{number,outcome:'unverified',name:'',status:''});
  if(data&&data.result==='found'&&data.company_number&&data.company_number!==number)data=null;
  if(data&&data.result==='found'&&data.active&&data.company_status==='active'){
   companyCheck.outcome='verified';companyCheck.status='active';companyCheck.name=data.company_name||'';
   setCompanyResult('ok','\u2713 '+companyCheck.name+' \u2014 Active');
   const current=readYesDetails(),next={...current};
   // Fill empty fields and replace earlier automatic values; keep anything the user typed.
   if(current.name===startDetails.name&&(!current.name.trim()||current.name===companyAuto.name)){
    next.name=companyCheck.name;companyAuto.name=next.name;
   }
   if(current.address===startDetails.address&&(!current.address.trim()||current.address===companyAuto.address)){
    next.address=data.registered_office_address||'';companyAuto.address=next.address;
   }
   writeYesDetails(next);
   saveSignupDraft();
  }else if(data&&data.result==='found'){
   companyCheck.outcome='blocked';companyCheck.status=data.company_status||'';
   setCompanyResult('bad',(data.company_name||'This company')+' is listed as '+companyStatusLabel(companyCheck.status||'not active')+' at Companies House, so an account cannot be created with this company number.');
  }else if(data&&data.result==='not_found'){
   companyCheck.outcome='not_found';
   setCompanyResult('bad','We could not find that company number at Companies House. Please check it and try again.');
  }else if(data&&data.result==='invalid'){
   companyCheck.outcome='invalid';
   setCompanyResult('bad','Enter a valid company number, for example 12345678, SC123456 or NI123456.');
  }else{
   setCompanyResult('note','We could not check this company number just now. You can still create your account.');
  }
  if(companyCheck.outcome!=='verified'){
   // Remove details filled automatically for a different, previously checked company.
   const current=readYesDetails();
   if(companyAuto.number&&companyAuto.number!==number){
    if(companyAuto.name&&current.name===companyAuto.name){current.name='';companyAuto.name=''}
    if(companyAuto.address&&current.address===companyAuto.address){current.address='';companyAuto.address=''}
    writeYesDetails(current);
   }
  }
  if(companyCheck.outcome==='verified')companyAuto.number=number;
  return {...companyCheck};
 })();
 companyPending={number,promise};
 return promise;
};
d.querySelectorAll('input[name="caHasCompanyNumber"]').forEach(r=>r.addEventListener('change',()=>{
 const next=companyPathIsNo()?'no':'yes',n=d.querySelector('#caCompany'),a=d.querySelector('#caCompanyAddress');
 if(next!==activeCompanyPath){
  companyPathSaved[activeCompanyPath]={name:n.value,address:a.value};
  if(companyPathSaved[next]){n.value=companyPathSaved[next].name;a.value=companyPathSaved[next].address}
  else if(activeCompanyPath==='yes'){
   // Carry over only details the user typed, not details filled in from Companies House.
   if(companyAuto.name&&n.value===companyAuto.name)n.value='';
   if(companyAuto.address&&a.value===companyAuto.address)a.value='';
  }
  activeCompanyPath=next;
 }
 applyCompanyPath();saveSignupDraft();
}));
d.querySelector('#caCompanyNumber').addEventListener('input',()=>{
 const number=normaliseCompanyNumber(d.querySelector('#caCompanyNumber').value);
 if(companyPending?number!==companyPending.number:number!==companyCheck.number){
  companyLookupSeq++;companyPending=null;d.querySelector('#caCompanyCheckBtn').disabled=false;
  companyCheck.outcome='';setCompanyResult('','');
 }
});
// Wait until the click that moved focus has finished: showing a message sooner moves
// the button under the pointer and the first click is lost.
d.querySelector('#caCompanyNumber').addEventListener('blur',()=>{setTimeout(()=>{if(d.isConnected!==false&&!companyPathIsNo())runCompanyCheck()},150)});
d.querySelector('#caCompanyCheckBtn').onclick=()=>{runCompanyCheck(true)};
// Keep typed sign-up details (never the password) for this browser tab, so opening
// the Terms or Privacy Policy and coming back does not lose them.
const SIGNUP_DRAFT_KEY='pcSignupDraft';
const signupDraftFields=['caName','caCompany','caCompanyAddress','caEmail','caMobile','siEmail','caCompanyNumber'];
const signupDraftChecks=['caTerms','caMarketing','caSoleTrader'];
const saveSignupDraft=()=>{try{const data={};signupDraftFields.forEach(id=>{const el=d.querySelector('#'+id);if(el)data[id]=el.value});signupDraftChecks.forEach(id=>{const el=d.querySelector('#'+id);if(el)data[id]=el.checked});data.caHasCompanyNumber=d.querySelector('#caHasCompanyNo')?.checked?'no':'yes';data.companyAuto=companyAuto;data.companyPathSaved=companyPathSaved;sessionStorage.setItem(SIGNUP_DRAFT_KEY,JSON.stringify(data))}catch(e){}};
const restoreSignupDraft=()=>{try{const raw=sessionStorage.getItem(SIGNUP_DRAFT_KEY);if(!raw)return;const data=JSON.parse(raw)||{};signupDraftFields.forEach(id=>{const el=d.querySelector('#'+id);if(el&&!el.value&&typeof data[id]==='string')el.value=data[id]});signupDraftChecks.forEach(id=>{const el=d.querySelector('#'+id);if(el&&typeof data[id]==='boolean')el.checked=data[id]})}catch(e){}};
restoreSignupDraft();
try{const raw=sessionStorage.getItem(SIGNUP_DRAFT_KEY),data=raw?JSON.parse(raw):null;if(data){if(data.caHasCompanyNumber==='no')d.querySelector('#caHasCompanyNo').checked=true;if(data.companyAuto&&typeof data.companyAuto==='object')Object.assign(companyAuto,data.companyAuto);if(data.companyPathSaved&&typeof data.companyPathSaved==='object'){['yes','no'].forEach(k=>{const v=data.companyPathSaved[k];if(v&&typeof v.name==='string'&&typeof v.address==='string')companyPathSaved[k]={name:v.name,address:v.address}})}}}catch(e){}
activeCompanyPath=companyPathIsNo()?'no':'yes';
applyCompanyPath();
signupDraftFields.concat(signupDraftChecks).forEach(id=>{const el=d.querySelector('#'+id);if(el){el.addEventListener('input',saveSignupDraft);el.addEventListener('change',saveSignupDraft)}});
d.querySelectorAll('a[target="_blank"]').forEach(a=>a.addEventListener('click',saveSignupDraft));
showPanel(initialPanel==='reset'?'reset':(mfaPending&&window.ProjectCheckPlatform?.enabled&&initialPanel==='signin'?'mfa':initialPanel));
afterMfa=null;
if(authCarry){const c=authCarry;authCarry=null;if(c.email){d.querySelector('#siEmail').value=c.email;resendEmail=c.email}if(c.message)say(c.message,c.resend)}
d.querySelector('#adminQuickBtn').onclick=async()=>{
if(!window.ProjectCheckPlatform?.enabled)return warn('Secure platform access is unavailable.');
try{
let remote=await ProjectCheckPlatform.hydrateState();
if(remote.mfaRequired){showMfaStep(null);return}
if(!remote.user)return warn('Sign in normally once on this device to activate CEO Admin Access.');
if(!remote.user.isCeo)return warn('This account is not authorised for CEO Admin Access.');
state.user=remote.user;state.users=remote.users;state.projects=remote.projects;save();closeAuthModal(d,previousBodyOverflow);syncAuth();route('dashboard')
}catch(e){warn(e.message||'CEO Admin Access failed. Sign in normally once to renew this device session.')}
};
d.querySelector('#signinBtn').onclick=async()=>{
let email=d.querySelector('#siEmail').value.trim().toLowerCase(),pass=d.querySelector('#siPass').value;
if(!email||!pass)return warn('Enter your business email and password.');
if(window.ProjectCheckPlatform?.enabled){
 const captchaToken=turnstile.token('siTurnstile');
 if(turnstileKey()&&!captchaToken)return warn('Please complete the security check.');
 try{
  try{await ProjectCheckPlatform.signIn(email,pass,captchaToken||undefined)}finally{turnstile.reset('siTurnstile')}
  if(await ProjectCheckPlatform.mfaNeedsChallenge()){d.querySelector('#siPass').value='';showMfaStep(null);return}
  await finishSignIn();
 }catch(e){const msg=e.message||'Sign in failed.';if(/not confirmed/i.test(msg)){resendEmail=email;warn('Your email is not confirmed yet. Open the confirmation email we sent, or resend it below.',true)}else warn(msg)}
 return;
}
let u=state.users.find(x=>x.email===email);
if(!u)return warn('No Project Check account was found for that email. Use "Create a free account" below to get started.');
if(u.pass!==undefined){if(u.pass!==pass)return warn('Incorrect password.');let salt=randomSaltHex();u.salt=salt;u.passHash=await hashPassword(pass,salt);delete u.pass}
else if(await hashPassword(pass,u.salt)!==u.passHash)return warn('Incorrect password.');
state.user={id:u.id,email:u.email};save();closeAuthModal(d,previousBodyOverflow);syncAuth();route('dashboard')};
let createAccountBusy=false;
const submitCreateAccount=async()=>{
let name=d.querySelector('#caName').value.trim(),company=d.querySelector('#caCompany').value.trim(),companyAddress=normaliseCompanyAddress(d.querySelector('#caCompanyAddress').value),email=d.querySelector('#caEmail').value.trim().toLowerCase(),pass=d.querySelector('#caPass').value;
const canPrefillCompany=!companyPathIsNo()&&Boolean(d.querySelector('#caCompanyNumber').value.trim());
if(!name||((!company||!companyAddress)&&!canPrefillCompany))return warn(companyPathIsNo()?'Enter your full name, business name and trading address.':'Enter your full name, company name and company address.');
if(!email||!d.querySelector('#caEmail').checkValidity())return warn('Enter a valid business email.');
if(isPersonalEmail(email))return warn('Please use your business email address.');
{const problem=passwordProblem(pass);if(problem)return warn(PASSWORD_RULE_TEXT+' '+problem)}
const reusableTestEmail=["newcustomer@test.co.uk","testcustomer@test.co.uk"].includes(email);
if(!reusableTestEmail&&state.users.find(x=>x.email===email))return warn('An account already exists for that email. Use "Sign in" instead.');
// Mobile number changed back to REQUIRED (2026-09-10, the owner's explicit
// instruction) — supersedes the 2026-08-30 Account Gate Final Correction,
// which had made it optional. The <input required> attribute above gives
// native browser validation on submit-style interaction; this explicit
// check is the actual gate on the button's own click handler (a plain
// button, not a <form> submit, so `required` alone would not block it).
let mobile=d.querySelector('#caMobile').value.trim();
if(!mobile)return warn('Enter your mobile number.');
const soleTrader=companyPathIsNo();
let companyNumber=null,companyCheckState='',companyStatus=null;
if(soleTrader){
 if(!d.querySelector('#caSoleTrader').checked)return warn('Please confirm that you trade as a business, not as a private individual.');
 companyCheckState='sole_trader';
}else{
 const typed=d.querySelector('#caCompanyNumber').value.trim();
 if(!typed)return warn('Enter your company number, or choose "No, I\'m a sole trader or partnership".');
 const checked=await runCompanyCheck();
 if(checked.outcome==='invalid')return warn('Enter a valid company number, for example 12345678, SC123456 or NI123456.');
 if(checked.outcome==='not_found')return warn('We could not find that company number at Companies House. Please check it and try again.');
 if(checked.outcome==='blocked')return warn('This company is listed as '+companyStatusLabel(checked.status||'not active')+' at Companies House, so an account cannot be created with this company number.');
 if(companyPathIsNo()||checked.number!==normaliseCompanyNumber(d.querySelector('#caCompanyNumber').value)||!['verified','unverified'].includes(checked.outcome))return warn('Your company details changed while checking. Please check them and press Create account again.');
 company=d.querySelector('#caCompany').value.trim();
 companyAddress=normaliseCompanyAddress(d.querySelector('#caCompanyAddress').value);
 if(!company||!companyAddress)return warn('Enter your full name, company name and company address.');
 companyNumber=checked.number;
 companyCheckState=checked.outcome==='verified'?'verified':'unverified';
 companyStatus=checked.status||null;
}
if(!d.querySelector('#caTerms').checked)return warn('Please accept the Terms & Conditions to continue.');
let marketingConsent=d.querySelector('#caMarketing').checked;
if(window.ProjectCheckPlatform?.enabled){
 const captchaToken=turnstile.token('caTurnstile');
 if(turnstileKey()&&!captchaToken)return warn('Please complete the security check.');
 try{let result;try{result=await ProjectCheckPlatform.signUp({email,password:pass,name,company,companyAddress,mobile,marketingConsent,captchaToken:captchaToken||undefined,companyNumber,companyCheck:companyCheckState,companyStatus})}finally{turnstile.reset('caTurnstile')}try{sessionStorage.removeItem(SIGNUP_DRAFT_KEY)}catch(e){}
 if(!result.session){goSignin(email,'Account created. We have sent a confirmation email to '+email+'. Open it to confirm your account, then sign in.',true);return}await finishSignIn()}catch(e){warn(e.message||'Account creation failed.')}
 return;
}
let salt=randomSaltHex(),u={id:crypto.randomUUID(),email,name,company,companyAddress,mobile,salt,passHash:await hashPassword(pass,salt),termsAcceptedAt:now(),marketingConsent};
try{sessionStorage.removeItem(SIGNUP_DRAFT_KEY)}catch(e){}state.users.push(u);state.user={id:u.id,email:u.email};save();closeAuthModal(d,previousBodyOverflow);syncAuth();route('dashboard')};
d.querySelector('#createBtn').onclick=async()=>{if(createAccountBusy)return;createAccountBusy=true;try{await submitCreateAccount()}finally{createAccountBusy=false}};

}
// Business Terms & Conditions — 22-section live draft. This array and
// termsPage() below mirror the static /terms page (terms.html). Square-bracketed
// items are placeholders until the company is incorporated and a solicitor has
// signed the Terms off; do not fill them in or remove the DRAFT banner before then.
const li=(items)=>`<ul>${items.map(x=>`<li>${x}</li>`).join('')}</ul>`;
const ol=(items)=>`<ol>${items.map(x=>`<li>${x}</li>`).join('')}</ol>`;
const TERMS_SECTIONS=[
[1,"Who we are","<p>1.1 Project Check is operated by [COMPANY LEGAL NAME], a company registered in [COUNTRY OF REGISTRATION] with company number [COMPANY NUMBER], whose registered office is at [REGISTERED OFFICE] (\"Project Check\", \"we\", \"us\").</p><p>1.2 VAT number: [VAT NUMBER — IF APPLICABLE].</p><p>1.3 You can contact us at [CONTACT EMAIL] or by post at [REGISTERED OFFICE].</p>"],
[2,"Business users only","<p>2.1 Project Check is provided only to businesses. By creating an account or using Project Check, you confirm that you are acting wholly or mainly for your trade, business, craft or profession, and not as a consumer.</p><p>2.2 If you use Project Check for a company or other organisation, you confirm that you have authority to bind it to these Terms.</p><p>2.3 Because Project Check is for business use, consumer cancellation rights do not apply. Nothing in these Terms affects any right that cannot lawfully be excluded.</p>"],
[3,"What Project Check is","<p>3.1 Project Check is an independent information service for prefabricated and industrial building projects. It helps you see the risks of a project early, based on the information you give us, the documents you upload, and public data.</p><p>3.2 Project Check covers projects in England, Wales, Scotland and Northern Ireland. Rules differ between these nations. We tell you which nation's rules a point relates to where we can, but you should check current requirements with the relevant council, authority or a suitable professional.</p><p>3.3 <b>Guidance only, not professional advice.</b> Project Check gives guidance only. It is not professional architectural, structural, civil or geotechnical engineering, planning, building control, fire safety, construction health and safety (including CDM) or legal advice, and it is not a survey.</p><p>3.4 Project Check does not take on any role as a CDM dutyholder (for example client adviser, Principal Designer or Principal Contractor), designer, contract administrator or project manager. It does not provide site-specific health and safety documents or method statements.</p><p>3.5 Project Check does not approve, certify or guarantee anything. We do not guarantee that planning permission, building control approval or any other approval will be granted, or how long any decision will take.</p><p>3.6 If we do not flag a risk, that does not mean no risk exists.</p>"],
[4,"Scope of supply: the building envelope only","<p>4.1 Where Project Check helps you obtain budget building quotes, those quotes are for the building envelope only, unless a quote says otherwise in writing.</p><p>4.2 Changes you make after handover, such as adding toilets, services or heating, moving or blocking fire exits, or removing fitted fire protection, are outside the building supply. They may need fresh Building Control or planning approval. You are responsible for checking this.</p><p>4.3 Any contract for the building itself is between you and the supplier. The supplier's own quotation and contract terms apply to it.</p>"],
[5,"Stage 1 — Free Check","<p>5.1 Stage 1 is free (£0). It shows your likely risks by name and the information that is missing or does not match.</p><p>5.2 Stage 1 does not give solutions. Solutions and fuller guidance are part of Stage 2.</p><p>5.3 We may change or withdraw Stage 1 at any time.</p>"],
[6,"Stage 2 — Monthly Plan","<p>6.1 Stage 2 gives full guidance on each risk named in Stage 1, including the features listed on our pricing page at the time.</p><p>6.2 <b>Price.</b> Stage 2 costs £150 a month, excluding VAT. VAT is added where it applies.</p><p>6.3 <b>Rolling monthly, no contract.</b> The plan runs from month to month. There is no minimum term.</p><p>6.4 <b>Cancelling.</b> You can cancel any month. You can cancel from your account or by emailing [CONTACT EMAIL]. Cancellation takes effect at the end of the month you have paid for. You keep Stage 2 access until then. [CONFIRM: no part-month refunds — solicitor to confirm.]</p><p>6.5 <b>Renewal and payment.</b> The plan renews automatically each month and is charged through [PAYMENT PROVIDER] until you cancel. We do not store your full card details.</p><p>6.6 <b>Failed payments.</b> If a payment fails, we will tell you and give you [NUMBER] days to pay. If it is still unpaid, we may pause Stage 2 until payment is made. Your Stage 1 information is not affected.</p><p>6.7 <b>Free freeze.</b> Each project gets one free freeze. During a freeze, monthly charges stop and your project is read-only, for up to 6 months. After the freeze, the plan restarts at the monthly price then in force unless you cancel. [CONFIRM how a freeze is started and ended.]</p><p>6.8 <b>One project per account.</b> The plan covers one project. [CONFIRM whether a second project needs a second account or plan.]</p><p>6.9 <b>Price changes.</b> We will give you at least 30 days' notice by email before any price change. You can cancel before the new price applies.</p><p>6.10 <b>Refunds.</b> Monthly fees already paid are not refunded when you cancel, except where we fail to provide Stage 2 or where the law requires a refund. [SOLICITOR TO CONFIRM.]</p>"],
[7,"Other fees","<p>7.1 Project Check fees do not include fees charged by others. Councils and statutory bodies, surveyors, suppliers, engineers, planning consultants and other professionals charge their own fees, and you pay those directly to them.</p>"],
[8,"Independent suppliers","<p>8.1 Project Check is independent. Our findings do not depend on which supplier you choose.</p><p>8.2 Where Project Check helps you get quotes, or suggests a supplier or professional, you decide whether to go ahead. Any contract is made directly between you and that supplier or professional, on their terms.</p><p>8.3 We do not guarantee a supplier's price, availability, solvency, workmanship or performance. Carry out your own checks before appointing anyone.</p><p>8.4 Rough budget quotes are indicative only and may change once full project information is known.</p>"],
[9,"Your information and uploads","<p>9.1 You are responsible for the accuracy of the information you give us. Our outputs depend on it.</p><p>9.2 You confirm that you have the right or authority to upload any document you provide, including documents from suppliers, consultants or other third parties.</p><p>9.3 You keep ownership of what you upload. You give us permission to host, store, process and run automated checks on it only to provide Project Check to you for your project.</p><p>9.4 Uploaded files are read in your browser and, for Stage 2 drawing and document reading, processed securely on our server-side conversion and AI reading services solely to extract project details for your project. See the Privacy Policy for how uploads and project data are handled, who our providers are, and how long information is kept.</p><p>9.5 Do not upload unlawful material or material you are not allowed to share.</p>"],
[10,"Reports, PDFs and drawings","<p>10.1 Project Check reports, PDFs, plans, layouts and illustrations are preliminary guidance. Drawings and layouts are not construction drawings and are not surveys. Layouts are marked \"Approximate, not a survey\" where this applies.</p><p>10.2 Do not use Project Check outputs as a substitute for final design, survey or statutory information needed for design, manufacture, procurement or construction.</p><p>10.3 Check dimensions, levels, loads, ground conditions, boundaries, drainage and services before relying on them.</p>"],
[11,"Intellectual property and permitted use","<p>11.1 We own or license the Project Check software, methods, report structure, branding and content.</p><p>11.2 You may use your Stage 1 and Stage 2 reports and PDFs for the project they were made for, and share them with your staff, advisers, contractors and prospective or appointed suppliers.</p><p>11.3 You must not resell Project Check outputs, or copy, reverse engineer or reuse our methods or software to build a competing service, without our written permission.</p><p>11.4 Third-party data in our outputs stays subject to its own licence (see section 12).</p>"],
[12,"Third-party data and map credits","<p>12.1 Project Check uses public data and map services. We credit them here:</p><ul><li><b>Postcode lookup (postcodes.io):</b> Contains Ordnance Survey data © Crown copyright and database right [YEAR]. Contains Royal Mail data © Royal Mail copyright and database right [YEAR]. Contains National Statistics data © Crown copyright and database right [YEAR]. Contains NRS data © Crown copyright and database right [YEAR].</li><li><b>Maps and address search:</b> Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL). Address search uses OpenStreetMap Nominatim.</li><li><b>Satellite imagery:</b> Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community. [CONFIRM FULL ESRI ATTRIBUTION AND ESRI TERMS FOR THIS USE.]</li><li><b>Public planning, flood, heritage and site data:</b> official data published by UK government and national bodies for England, Wales, Scotland and Northern Ireland, used under the Open Government Licence v3.0 where it applies. [CONFIRM WHICH SOURCES ARE OGL.]</li><li><b>Public planning application records (PlanIt):</b> [CONFIRM PLANIT ATTRIBUTION — PLANIT TERMS PAGE RETURNED 404.]</li></ul><p>12.2 Third-party data and services may be incomplete, out of date or unavailable. We do not guarantee their accuracy. Check important points with the source or on site.</p>"],
[13,"Accounts and security","<p>13.1 Keep your sign-in details secure and tell us promptly at [CONTACT EMAIL] if you think someone else has used your account.</p><p>13.2 You are responsible for activity on your account unless it results from our failure to keep the service reasonably secure.</p>"],
[14,"Availability","<p>14.1 We aim to keep Project Check available, but we do not guarantee it will be uninterrupted or error-free. It may be unavailable for maintenance, faults or reasons outside our reasonable control.</p>"],
[15,"Liability","<p>15.1 Nothing in these Terms excludes or limits liability for death or personal injury caused by negligence, for fraud or fraudulent misrepresentation, or for any other liability that cannot lawfully be excluded or limited. This includes the controls in the Unfair Contract Terms Act 1977 (England, Wales and Northern Ireland) and the Unfair Contract Terms Act 1977 as it applies in Scotland.</p><p>15.2 Subject to 15.1, we are not liable for indirect or consequential loss, or for loss of profit, revenue, business, contracts or anticipated savings.</p><p>15.3 Subject to 15.1, we are not liable for construction costs, delay, abortive works, planning or building control refusals or conditions, or costs of putting right a building or site, arising from reliance on Project Check guidance, where those losses are of the kinds described in 15.2 or exceed the cap in 15.5. [SOLICITOR TO CONFIRM HOW THIS FITS WITH THE CAP.]</p><p>15.4 Subject to 15.1, we are not liable for loss caused by: information you gave us that was wrong or incomplete; third-party data being wrong or unavailable; your decision to go ahead without the professional checks we suggested; or the acts or omissions of any supplier or professional you appoint.</p><p>15.5 Subject to 15.1, our total liability to you arising out of or in connection with Project Check, whether in contract, tort (including negligence) or otherwise, is limited to [LIABILITY CAP — SOLICITOR TO CONFIRM]. [OPTION FOR SOLICITOR: for Stage 2, the fees you paid in the 12 months before the claim; for free Stage 1, a fixed sum.]</p><p>15.6 You agree that the limits in this section are reasonable given that Stage 1 is free and Stage 2 is a low-cost monthly guidance service.</p>"],
[16,"Suspension and ending your account","<p>16.1 We may suspend or close your account if you seriously or repeatedly break these Terms, use Project Check unlawfully, or put the service or other users at risk. Where reasonable, we will tell you first and give you a chance to put it right.</p><p>16.2 You can close your account at any time by contacting [CONTACT EMAIL]. Closing your account cancels any Stage 2 plan at the end of the paid month.</p><p>16.3 How we handle your information when an account ends is explained in the Privacy Policy.</p>"],
[17,"Privacy and data protection","<p>17.1 Our <button type=\"button\" class=\"linklike\" data-route=\"privacy\">Privacy Policy</button> explains how we use personal information. By using Project Check you acknowledge that we will use information as described there.</p>"],
[18,"Confidentiality","<p>18.1 We treat your project information as confidential and use it only to provide Project Check, except where we must share it by law or you ask us to share it (for example, to get supplier quotes).</p>"],
[19,"Changes to these Terms","<p>19.1 We may update these Terms. If a change materially affects paid users, we will give at least 30 days' notice by email. If you do not agree, you can cancel before the change takes effect.</p><p>19.2 The version that applies is the one in force when you use the service, subject to 19.1.</p>"],
[20,"General","<p>20.1 These Terms, together with the Privacy Policy and any plan details shown to you before purchase, are the whole agreement between you and us about Project Check.</p><p>20.2 If any part of these Terms is found invalid, the rest still applies.</p><p>20.3 If we do not enforce a term straight away, we can still enforce it later.</p><p>20.4 Nobody other than you and us has any right to enforce these Terms under the Contracts (Rights of Third Parties) Act 1999 or, in Scotland, any equivalent rule.</p><p>20.5 We are not liable for delay or failure caused by events outside our reasonable control.</p>"],
[21,"Governing law and jurisdiction","<p>21.1 These Terms are governed by the laws of [ENGLAND AND WALES — SOLICITOR TO CONFIRM FOR SCOTLAND / NI].</p><p>21.2 The courts of [ENGLAND AND WALES — SOLICITOR TO CONFIRM FOR SCOTLAND / NI] have exclusive jurisdiction, except that nothing prevents either party seeking urgent protective relief in any court.</p>"],
[22,"Our details","<p>[COMPANY LEGAL NAME] · Company number [COMPANY NUMBER] · Registered office [REGISTERED OFFICE] · VAT number [VAT NUMBER — IF APPLICABLE] · [CONTACT EMAIL]</p>"],
];
const TERMS_INTRO=["Version: [EFFECTIVE DATE] · Effective from: [EFFECTIVE DATE]", "These Terms apply to your use of Project Check. Please read them before you create an account."];
function termsPage(){
app.innerHTML=`<div class="container legal-page"><p class="legal-back-row"><a class="btn green legal-back" href="/create">← Back to create account</a></p><div class="pagehead"><div><div class="eyebrow">Legal</div><h1>Project Check — Business Terms &amp; Conditions</h1><p class="meta">${TERMS_INTRO[0]}</p></div></div>
<div class="banner"><b>DRAFT. Not legal advice.</b><div class="meta" style="margin-top:6px">These Terms need solicitor sign-off before paid plans launch. Items in square brackets are placeholders until the company is set up.</div></div>
<div class="card legal-doc"><p>${TERMS_INTRO[1]}</p></div>
<div class="card legal-doc legal-business-use"><h2>Business Use Only – No Consumer Contracts</h2><p>Project Check is exclusively for commercial and business-related projects. By creating an account with your registered company details, you confirm that you are acting in the course of a business and not as a private individual. Because different legal frameworks govern consumer rights, we cannot accept or support private or domestic projects.</p></div>
${TERMS_SECTIONS.map(([n,title,body])=>`<div class="card legal-doc"><h2>${n}. ${title}</h2>${body}</div>`).join('')}<p class="legal-back-row"><a class="btn green legal-back" href="/create">← Back to create account</a></p></div>`}
// Privacy Policy — UK GDPR & PECR live draft (15 sections). This array and
// privacyPage() below mirror the static /privacy page (privacy.html), the same
// way TERMS_SECTIONS/termsPage() mirror terms.html. Square-bracketed items are
// placeholders until the company is incorporated and a solicitor has signed the
// Privacy Policy off; do not fill them in or remove the DRAFT banner before then.
const PRIVACY_SECTIONS=[
[1,"Who we are","<p>1.1 The data controller for Project Check is [COMPANY LEGAL NAME], a company registered in [COUNTRY OF REGISTRATION] with company number [COMPANY NUMBER], whose registered office is at [REGISTERED OFFICE] (\"Project Check\", \"we\", \"us\").</p><p>1.2 ICO registration number: [ICO REGISTRATION NUMBER].</p><p>1.3 For any question about this Privacy Policy or your personal information, contact us at [CONTACT EMAIL] or by post at [REGISTERED OFFICE].</p>"],
[2,"Who this Privacy Policy applies to","<p>2.1 Project Check is a business-to-business service. It is not aimed at children or at individuals acting as consumers, and we do not knowingly collect information from anyone under 18.</p><p>2.2 This Privacy Policy covers:</p><ul><li>people who use Project Check for a business;</li><li>people who contact us with an enquiry or for support;</li><li>other people named in project documents you upload, such as suppliers, consultants, engineers, contractors or colleagues (see section 5).</li></ul>"],
[3,"Personal information we collect","<p>3.1 <b>Account and contact details.</b> Your name, business name, business address, work email, mobile number, and your sign-in details. Sign-in is handled by our authentication provider, Supabase. We do not store your password in readable form.</p><p>3.2 <b>Project information.</b> Your answers to the Stage 1 and Stage 2 questions, the site address or postcode, map selections and site layout, building sizes and other project details, and the Stage 1 and Stage 2 results produced for your project.</p><p>3.3 <b>Uploaded documents.</b> Files you upload, such as drawings, PDFs, DOCX files, DWG files, quotes and photos, and what Project Check reads from them (see section 5).</p><p>3.4 <b>Billing and payment information.</b> When you subscribe to the Stage 2 monthly plan, we receive information about your subscription, such as plan status, payment dates, amounts and invoices, and limited payment details such as the card type and last four digits or the Direct Debit mandate reference. Card and bank details are entered on Stripe's payment pages. We do not receive or store your full card number or bank account details.</p><p>3.5 <b>Technical and security information.</b> Our hosting and service providers keep standard server and security logs, which can include your IP address, browser and device type, the pages requested, and the date and time.</p><p>3.6 <b>Enquiries and support.</b> Messages you send us, and our replies.</p><p>3.7 <b>Marketing preference.</b> If you tick the optional marketing box at sign-up, we keep a record of that choice.</p><p>3.8 We do not ask for special category data (such as health information) or criminal offence data. Please do not include it in uploads or messages.</p>"],
[4,"How we use your information and our lawful bases","<p>4.1 Under UK GDPR we need a lawful basis for each use of personal information. The table below sets out ours. [SOLICITOR TO CONFIRM THE LAWFUL BASES.]</p><table><thead><tr><th scope=\"col\">Purpose</th><th scope=\"col\">Lawful basis (UK GDPR art 6)</th></tr></thead><tbody><tr><td>Creating and running your account, and confirming your email</td><td>Contract, art 6(1)(b)</td></tr><tr><td>Providing Stage 1 and Stage 2, storing your project and uploads, running checks on your documents and site, and producing your reports and PDFs</td><td>Contract, art 6(1)(b)</td></tr><tr><td>Taking Stage 2 payments and managing your subscription, freeze and cancellation</td><td>Contract, art 6(1)(b)</td></tr><tr><td>Sending service messages about your account, project, payments or changes to our terms</td><td>Contract, art 6(1)(b)</td></tr><tr><td>Answering your enquiries and support requests</td><td>Contract, art 6(1)(b), or legitimate interests, art 6(1)(f)</td></tr><tr><td>Keeping billing, VAT and accounting records</td><td>Legal obligation, art 6(1)(c)</td></tr><tr><td>Responding to lawful requests from regulators, courts or law enforcement</td><td>Legal obligation, art 6(1)(c)</td></tr><tr><td>Keeping the service secure, preventing fraud and misuse, and fixing faults</td><td>Legitimate interests, art 6(1)(f): running a secure business service</td></tr><tr><td>Keeping records to deal with complaints, disputes or legal claims</td><td>Legitimate interests, art 6(1)(f): establishing, exercising or defending legal claims</td></tr><tr><td>Sending occasional marketing emails about Project Check, only if you opt in</td><td>Consent, art 6(1)(a)</td></tr></tbody></table><p>4.2 Where we rely on legitimate interests, we have considered your rights and interests. You can object at any time (see section 12).</p><p>4.3 We do not use your personal information to make decisions about you based only on automated processing that have legal or similarly significant effects (UK GDPR art 22).</p><p>4.4 We do not sell personal information.</p>"],
[5,"Uploaded documents and automated checks","<p>5.1 <b>Storage.</b> Files you upload are stored with your project in private storage provided by Supabase. Only your account can access them, apart from our authorised staff where needed to run or support the service.</p><p>5.2 <b>How they are read.</b> Project Check reads uploaded files in your browser and, on Stage 2 accounts, uses secure server-side file conversion (for DWG files) and AI document reading to extract project details such as dimensions, drawing titles, revisions and missing information. Extracted details are shown next to each document; your own answers are kept separately and never overwritten.</p><p>5.3 <b>Server-side document reading.</b> For Stage 2 drawing and document reading, uploaded files are sent transiently to our server-side conversion and AI providers solely to read the document for your project, and are not used to train public AI models. [CONFIRM PAID API NO-TRAINING TERMS & REGION FOR GEMINI / VERCEL AI GATEWAY BEFORE LIVE PAID LAUNCH.]</p><p>5.4 <b>Automated checks are guidance.</b> Checks on your documents, answers and site are automated and rules-based. They produce guidance only, not professional advice, and do not decide anything about you.</p><p>5.5 <b>Other people's information in your files.</b> Business project files can contain names, contact details or other personal information on title blocks, in signatures or in emails, relating to suppliers, consultants, engineers, employees or other contacts. If you upload a file containing another person's information, you confirm that you have the right to share it with us for your project. We handle it in line with this Privacy Policy.</p><p>5.6 <b>Site lookups.</b> Your uploaded documents are not sent to the map, postcode or planning lookup services.</p>"],
[6,"Who we share information with","<p>6.1 We share personal information only where needed, with:</p><ul><li><b>Supabase</b> — account sign-in, the database holding your account and project information, and private storage for uploaded documents. Region: [CONFIRM SUPABASE REGION].</li><li><b>Vercel</b> — hosts the website and the server-side functions that run site checks and billing, and keeps security and server logs. Region: [CONFIRM VERCEL REGION].</li><li><b>Vercel Sandbox</b> — temporary server-side conversion of uploaded DWG drawings so they can be read for Stage 2 projects. Region: [CONFIRM VERCEL REGION].</li><li><b>Google (Gemini API) / Vercel AI Gateway</b> — automated reading of uploaded Stage 2 PDFs, images and converted drawings to extract project details for your project. Region: [CONFIRM PROCESSING REGION].</li><li><b>Stripe</b> — handles Stage 2 subscription payments by card or Bacs Direct Debit, invoices and payment fraud checks. Stripe processes your card or bank details directly. Direct Debit payments are protected by the Direct Debit Guarantee. Stripe may act as a processor for us and, for some purposes such as fraud prevention and meeting its own legal duties, as a separate controller under its own privacy notice.</li><li><b>Google Fonts</b> — supplies the typeface used on the website. When a page loads, your browser requests the font files from Google, which receives your IP address as part of that request.</li><li><b>Content delivery networks (unpkg, cdnjs and jsDelivr)</b> — supply map, PDF and sign-in code libraries that the website loads. They receive your IP address when those files are requested.</li><li><b>Map, postcode and planning lookup services</b> — see section 7.</li><li><b>Professional advisers, insurers, regulators, courts and law enforcement</b> — where needed for legal advice, insurance, or where the law requires it.</li><li><b>A buyer or successor</b> — if our business, or part of it, is sold, merged or reorganised, personal information may transfer to the new owner, who must use it in line with this Privacy Policy.</li></ul><p>6.2 <b>Suppliers and other businesses.</b> We do not pass your details or project information to any supplier or other business unless you choose to share them, for example when you ask us to help you get a quote. A supplier you deal with handles your information under its own privacy notice.</p><p>6.3 Where a provider handles personal information on our behalf, we use it under a contract that requires it to protect the information and use it only on our instructions (UK GDPR art 28).</p>"],
[7,"Map, postcode and planning lookups","<p>7.1 To place your site and run site checks, Project Check sends the site postcode, address or map location needed for the check to the relevant service:</p><ul><li><b>postcodes.io</b> — looks up the site postcode to find its location and UK nation;</li><li><b>OpenStreetMap and its Nominatim address search</b> — map tiles and finding a site from its address;</li><li><b>Esri</b> — satellite map imagery;</li><li><b>PlanIt and official UK government and national data services</b> — public planning, flood, heritage and site information.</li></ul><p>7.2 We do not send your name, email or uploaded documents to these services. Where your browser makes the request directly (for example, for map tiles, imagery or an address search), the service receives your IP address, as with any website request. Our server-side site checks are made from our servers.</p><p>7.3 Credits for these services:</p><ul><li><b>Postcode lookup (postcodes.io):</b> Contains Ordnance Survey data © Crown copyright and database right [YEAR]. Contains Royal Mail data © Royal Mail copyright and database right [YEAR]. Contains National Statistics data © Crown copyright and database right [YEAR]. Contains NRS data © Crown copyright and database right [YEAR].</li><li><b>Maps and address search:</b> Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL). Address search uses OpenStreetMap Nominatim.</li><li><b>Satellite imagery:</b> Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community. [CONFIRM FULL ESRI ATTRIBUTION AND ESRI TERMS FOR THIS USE.]</li><li><b>Public planning, flood, heritage and site data:</b> official data published by UK government and national bodies for England, Wales, Scotland and Northern Ireland, used under the Open Government Licence v3.0 where it applies. [CONFIRM WHICH SOURCES ARE OGL.]</li><li><b>Public planning application records (PlanIt):</b> [CONFIRM PLANIT ATTRIBUTION.]</li></ul>"],
[8,"International transfers","<p>8.1 Some of our providers may store or access personal information outside the UK. Where they do, we only allow this where UK law permits it, using one of these safeguards:</p><ul><li>a UK adequacy regulation, including the UK Extension to the EU-US Data Privacy Framework (the UK-US data bridge) for certified US organisations;</li><li>the UK International Data Transfer Agreement (IDTA), or the UK Addendum to the EU Standard Contractual Clauses.</li></ul><p>8.2 The app's server-side functions currently run in the United States (Vercel iad1). Our providers' processing locations: [CONFIRM EXACT PROCESSOR REGIONS FOR SUPABASE, VERCEL, STRIPE AND GOOGLE, AND THE SAFEGUARD USED FOR EACH.] [SOLICITOR TO CHECK.]</p>"],
[9,"How long we keep information","<p>9.1 We keep personal information only for as long as we need it for the purposes in this Privacy Policy.</p><table><thead><tr><th scope=\"col\">Information</th><th scope=\"col\">How long we keep it</th></tr></thead><tbody><tr><td>Active Stage 1 and Stage 2 accounts, projects and uploads</td><td>While your account is active, or until you delete the project or file</td></tr><tr><td>Projects on the free read-only freeze</td><td>Kept, read-only, during the freeze (up to 6 months)</td></tr><tr><td>Cancelled Stage 2 plans and closed accounts</td><td>Project files and uploads are kept for [30 / 90 DAYS] so you can export or restart, then permanently deleted</td></tr><tr><td>Backups</td><td>Removed within [CONFIRM BACKUP RETENTION] after deletion from the live service</td></tr><tr><td>Details waiting for email confirmation (projectcheck_pending_profile_v1)</td><td>Up to 7 days in your browser</td></tr><tr><td>Billing, VAT, invoice and Direct Debit records</td><td>6 years from the end of the financial year they relate to, as required for tax and company records</td></tr><tr><td>Records needed for a complaint, dispute or legal claim</td><td>Until the matter is closed and any limitation period has ended</td></tr></tbody></table><p>9.2 You can delete an uploaded file or a project yourself in your account. To delete your account, contact [CONTACT EMAIL]. We will act on deletion requests within [CONFIRM DELETION TIMELINE], and in any case within one month. [CONFIRM WHETHER USERS CAN DELETE THEIR OWN ACCOUNT IN THE APP.]</p><p>9.3 We may keep some records after deletion where the law requires it, or where needed for legal claims.</p>"],
[10,"Cookies and browser storage","<p>10.1 Project Check does not use advertising or analytics cookies, and does not use tracking scripts.</p><p>10.2 To provide the service you ask for, Project Check stores a small amount of information in your browser:</p><ul><li>your sign-in session, kept by Supabase in your browser's local storage so you stay signed in;</li><li>your project information (projectcheck_master_v1) in local storage, or, for a signed-in Stage 1 review, in session storage (projectcheck_stage1_review_v1);</li><li>details entered during registration that are waiting for email confirmation (projectcheck_pending_profile_v1), kept in local storage for up to 7 days;</li><li>your place in the Stage 1 and Stage 2 questions (s1q_ and s2q_), Stage 2 preview state (s2preview_), and the map rotation you chose for a project (pcMapBearing_), kept in session storage for the current browser session.</li></ul><p>10.3 This storage is strictly necessary for the service you ask for, so it does not need consent under the Privacy and Electronic Communications Regulations 2003 (PECR), regulation 6 and Schedule A1 paragraph 4. It is not used for advertising or analytics. Clearing your browser's storage signs you out and removes this information from that browser.</p><p>10.4 When you pay for Stage 2, Stripe's payment pages may set cookies that are strictly necessary for payment and fraud prevention, under Stripe's own cookie information.</p>"],
[11,"Security","<p>11.1 We use appropriate technical and organisational measures to protect personal information, including:</p><ul><li>encrypted connections (HTTPS/TLS) across the website;</li><li>security headers, including a Content Security Policy and HTTP Strict Transport Security;</li><li>account sign-in, and access controls that limit each account to its own projects and documents;</li><li>private storage for uploaded documents, reached through short-lived download links.</li></ul><p>11.2 No online service can be guaranteed completely secure. Please keep your sign-in details safe and tell us promptly at [CONTACT EMAIL] if you think someone else has used your account.</p>"],
[12,"Your rights","<p>12.1 Under UK GDPR you have the right to:</p><ul><li><b>be informed</b> about how we use your personal information;</li><li><b>access</b> a copy of the personal information we hold about you;</li><li><b>rectification</b> — have inaccurate information corrected;</li><li><b>erasure</b> — ask us to delete your personal information, where the right applies;</li><li><b>restriction</b> — ask us to limit how we use your information in certain cases;</li><li><b>portability</b> — receive information you gave us in a common, machine-readable format, where the right applies;</li><li><b>object</b> to processing based on legitimate interests, and to direct marketing at any time;</li><li><b>withdraw consent</b> at any time where we rely on consent, such as for marketing emails. This does not affect use before you withdraw.</li></ul><p>12.2 These rights are not absolute and may not apply in every case. If we cannot meet a request in full, we will explain why.</p><p>12.3 To use a right, contact [CONTACT EMAIL]. We may need to confirm your identity. We will respond within one month (UK GDPR art 12(3)). If a request is complex, we may extend this by up to two further months, and we will tell you if we do. There is normally no charge.</p><p>12.4 <b>Marketing.</b> You can opt out of marketing emails at any time by using the unsubscribe link or contacting [CONTACT EMAIL].</p>"],
[13,"Complaints","<p>13.1 If you are unhappy with how we have handled your personal information, please contact us first at [CONTACT EMAIL] so we can look into it.</p><p>13.2 You also have the right to complain to the Information Commissioner's Office (ICO), the UK regulator for data protection:</p><ul><li>Website: <a href=\"https://ico.org.uk\" rel=\"noopener\">https://ico.org.uk</a></li><li>Telephone: 0303 123 1113</li><li>Post: Information Commissioner's Office, Wycliffe House, Water Lane, Wilmslow, Cheshire SK9 5AF</li></ul>"],
[14,"Changes to this Privacy Policy","<p>14.1 We may update this Privacy Policy. We will post the new version here with a revised effective date.</p><p>14.2 If a change is significant, we will tell active users by email or by a notice in the service.</p>"],
[15,"Our details","<p>[COMPANY LEGAL NAME] · Company number [COMPANY NUMBER] · Registered office [REGISTERED OFFICE] · ICO registration number [ICO REGISTRATION NUMBER] · [CONTACT EMAIL]</p>"],
];
const PRIVACY_INTRO=["Version: [EFFECTIVE DATE] · Effective from: [EFFECTIVE DATE]","Status: DRAFT — requires legal review before public production launch.","This Privacy Policy needs solicitor sign-off before paid plans launch. Items in square brackets are placeholders until the company is set up.","<p>This Privacy Policy explains how Project Check collects, uses, stores and shares personal information. It should be read with our <button type=\"button\" class=\"linklike\" data-route=\"terms\">Business Terms &amp; Conditions</button>.</p>"];
function privacyPage(){
app.innerHTML=`<div class="container legal-page"><p class="legal-back-row"><a class="btn green legal-back" href="/create">← Back to create account</a></p><div class="pagehead"><div><div class="eyebrow">Legal</div><h1>Project Check — Privacy Policy</h1><p class="meta">${PRIVACY_INTRO[0]}</p></div></div>
<div class="banner"><b>${PRIVACY_INTRO[1]}</b><div class="meta" style="margin-top:6px">${PRIVACY_INTRO[2]}</div></div>
<div class="card legal-doc">${PRIVACY_INTRO[3]}</div>
${PRIVACY_SECTIONS.map(([n,title,body])=>`<div class="card legal-doc"><h2>${n}. ${title}</h2>${body}</div>`).join('')}<p class="legal-back-row"><a class="btn green legal-back" href="/create">← Back to create account</a></p></div>`}
function logout(){
  if(stage1ReviewRequested){
    sessionStorage.removeItem(STAGE1_REVIEW_KEY);
    const url=new URL(location.href);
    url.searchParams.delete('menu-preview');
    url.hash='';
    location.replace(url);
    return;
  }
  if(window.ProjectCheckPlatform?.enabled)ProjectCheckPlatform.signOut().catch(e=>console.error('Project Check: sign out failed',e));
  mfaPending=false;state.user=null;state.users=[];state.projects=[];save();syncAuth();route('home');
}
function requireUser(){if(!state.user){authModal();return false}return true}
function isAdminUser(){return state.user?.isCeo===true}
function myProjects(){return state.projects.filter(p=>p.owner===state.user?.id)}
function firstProject(){return myProjects()[0]||null}
function pct(p){if(p.stage2Complete)return 85;if(p.stage1Complete)return 50;return 20}
function stage1Status(p){return stage1Progress(p).status}
const PROJECT_ROOF_PITCH_MIN=5;
const PROJECT_ROOF_PITCH_MAX=22;
const PROJECT_ROOF_PITCH_DEFAULT=10;
const BUILDING_USE_OPTIONS=["Warehousing and general storage","Distribution and logistics","Manufacturing or factory use","Workshop or vehicle repair","Vehicle or plant wash facility","Timber or materials storage","Food production or chilled storage","Spray room or process enclosure","Indoor sports or leisure use","Other industrial or commercial use"];
const BUILDING_TYPE_OPTIONS=["Free-standing building","Extension to an existing building","Building linked to existing premises","Loading or dispatch canopy","Covered loading bay","Service-yard canopy","Enclosed workshop or process building","Temporary or demountable building","Other building type"];
function projectFacts(p){if(!p.facts||typeof p.facts!=="object")p.facts={};return p.facts}
function extractProjectPostcode(value){
 const match=String(value||"").toUpperCase().match(/\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/);
 return match?match[1].replace(/\s+/g," ").replace(/^(.*?)(\d[A-Z]{2})$/,(_,outward,inward)=>outward.trim()+" "+inward):""
}
function projectRoofPitch(p){let value=Number(projectFacts(p).roofPitch);return Number.isFinite(value)&&value>=PROJECT_ROOF_PITCH_MIN&&value<=PROJECT_ROOF_PITCH_MAX?value:PROJECT_ROOF_PITCH_DEFAULT}
function projectRidgeHeight(p,widthOverride,heightOverride,pitchOverride){
let facts=projectFacts(p),width=Number(widthOverride??facts.width),height=Number(heightOverride??facts.height),pitch=Number(pitchOverride??projectRoofPitch(p));
if(!Number.isFinite(width)||width<=0||!Number.isFinite(height)||height<=0||!Number.isFinite(pitch))return null;
return height+(width/2)*Math.tan(pitch*Math.PI/180)
}
function projectMeasure(value){let number=Number(value);return Number.isFinite(number)&&number>0?`${number} m`:"Not added"}
function projectOptionMarkup(options,current){
let values=current&&!options.includes(current)?[current,...options]:options;
return `<option value="">Select an option</option>${values.map(value=>`<option value="${esc(value)}" ${value===current?"selected":""}>${esc(value)}</option>`).join("")}`
}
function accountRecord(){return state.users.find(u=>u.id===state.user?.id)}
function customerBanner(buttons){return `<section class="customer-banner"><img src="assets/project-check-banner-logo.png" alt="Project Check — Know before you build."><div class="customer-banner-actions">${buttons}</div></section>`}
function dashboard(){
if(!requireUser())return;
const ps=myProjects(),u=accountRecord()||state.user,p=ps[0]||null;
const progress=item=>stage1WorkspaceReadiness(item);
const status=item=>item.stage2Complete?"Stage 2 complete":stage1Progress(item).status;
const lastSaved=item=>{const dates=(item.history||[]).map(h=>Date.parse(h.at)).filter(Number.isFinite);return dates.length?`Last updated ${new Date(Math.max(...dates)).toLocaleDateString("en-GB")}`:""};
app.innerHTML=`<div class="container customer-area workspace-dashboard" data-customer-workspace>
<section class="workspace-progress card">
<div class="workspace-title-row"><div><div class="eyebrow">Customer workspace</div><h1>My Projects</h1><p class="workspace-stage">${p?"Welcome back":"Welcome"}, ${esc((u.name||"").split(" ")[0]||"there")}</p></div></div>
${p?`<h2 class="dashboard-active-name">${esc(p.name)}</h2><div class="stage-progress" aria-label="Stage 1 progress: ${progress(p)} percent"><span style="width:${progress(p)}%"></span></div><div class="workspace-progress-label"><span>Stage 1 progress · ${progress(p)}%</span><strong>${status(p)}</strong></div>${stage1ProgressRemaining(p)}<ol class="dashboard-journey" aria-label="Your project journey">${["Check","Understand","Decide","Move forward"].map((name,i)=>`<li ${i===(p.stage2Complete?2:p.stage1Complete?1:0)?'aria-current="step"':""}><span>${i+1}</span>${name}</li>`).join("")}</ol>`:`<p class="meta">Your customer workspace is ready. Create your first project when you have its name, building use and site location.</p><button class="btn secondary" onclick="newProject()">Create project</button>`}</section>
${p?`<section class="card dashboard-next"><div class="eyebrow">Your next step</div><h2>Continue your project check</h2><p>Review your saved project details and edit anything that has changed. Then continue when you are ready.</p><button class="btn green" onclick="route('stage1Workspace','${p.id}')">Open project overview</button></section>`:""}
<section class="workspace-section"><div class="eyebrow">Your projects</div>${ps.length?(canCreateProject()?`<div class="actions dashboard-new-project"><button type="button" class="btn green" id="dashStartNew" onclick="newProject()">Start a new project</button></div>`:`<p class="meta" id="dashProjectLimit">${PROJECT_LIMIT_MESSAGE}</p>`):""}<div class="project-list">${ps.length?ps.map(function(item){return `<article class="project-summary card"><div><h2>${esc(item.name||"Untitled project")}</h2><p>${esc(item.address||"Site address not added")}</p><p class="meta">${lastSaved(item)}</p><p class="project-file-count">${(item.evidence||[]).length} project document(s)</p></div><div class="project-summary-actions"><strong>${status(item)} · Stage 1: ${progress(item)}%</strong><button type="button" class="btn secondary" onclick="route('stage1Workspace','${item.id}')">Open project</button></div></article>`}).join(""):`<article class="project-summary project-summary-empty card"><div><h2>No projects yet</h2><p>Your first project will appear here after you create it.</p></div><button class="btn green" onclick="newProject()">Create project</button></article>`}</div></section>
<details class="card dashboard-guide"><summary>Stage 1 guide <span>View guide</span></summary><ol><li><strong>Check your project details.</strong> Open your Project Overview and use Edit to update your building information.</li><li><strong>Design your building.</strong> Use Building Design to add your doors and confirm the design.</li><li><strong>Continue Stage 1.</strong> Answer the Your project questions, then use Site Layout to position the building and draw your site boundary.</li></ol></details></div><footer class="home-footer"><img src="assets/project-check-banner-logo.png" alt="Project Check — Know before you build."><nav aria-label="Account footer"><button data-route="home">Home</button><button data-route="pricing">Pricing</button><button data-route="signin">Sign in</button></nav><span></span><div class="home-footer-legal"><div></div><small>© 2026 Project Check</small></div></footer>`;
}
const PROJECT_LIMIT_EXEMPT_EMAILS=Object.freeze(['home@srathbone.co.uk','stuart@srathbone.co.uk']);
const PROJECT_LIMIT_MESSAGE='Your free plan covers one project. Open your existing project to carry on.';
function canCreateProject(){
if(!state.user||myProjects().length===0)return true;
const override=window.PROJECT_CHECK_PLATFORM_CONFIG?.projectLimitExemptEmails;
const exempt=Array.isArray(override)?override:PROJECT_LIMIT_EXEMPT_EMAILS;
const email=String((state.user.authEmail!==undefined?state.user.authEmail:state.user.email)||'').trim().toLowerCase();
return Boolean(email)&&exempt.some(e=>String(e).trim().toLowerCase()===email);
}
function showProjectLimit(embedded=true){
const d=document.createElement('div');d.className=embedded?'create-project-screen':'modal';
d.innerHTML='<div class="card project-flow-modal"><div class="project-flow-intro"><h2>Create project</h2><p role="alert">'+PROJECT_LIMIT_MESSAGE+'</p></div><div class="actions"><button type="button" class="btn green" id="projectLimitBack">Back to My Projects</button></div></div>';
if(embedded)app.replaceChildren(d);else document.body.appendChild(d);
d.querySelector('#projectLimitBack').onclick=()=>{if(!embedded)d.remove();route('dashboard')};
}
function projectBriefModal(existingId,openUpload,embedded=false){
if(!requireUser())return;if(existingId)return route('projectDocuments',existingId);if(!canCreateProject())return showProjectLimit(embedded);const account=accountRecord()||{};let d=document.createElement('div');d.className=embedded?'create-project-screen':'modal';
d.innerHTML=`<div class="card project-flow-modal"><div class="project-flow-head"><img src="assets/project-check-banner-logo.png" alt="Project Check — Know before you build."><button class="auth-close" id="npClose" aria-label="Close">&times;</button></div><div class="project-flow-intro"><div class="eyebrow">New project</div><h2>Start with the project</h2><p class="meta">Add the main facts first. You can change them later.</p></div>
<div id="briefFields"><div class="field"><label for="npName">Project name</label><input id="npName" placeholder="Enter your project name"></div><div class="field"><label for="npRole">Your role in this project</label><input id="npRole" placeholder="e.g. Managing Director, Facilities Manager or Project Manager"><p class="field-note">Use the role you have on this project. You can change it later.</p></div><div class="field"><label for="npUse">Building use</label><select id="npUse"><option value="">Select building use</option><option>Warehousing and general storage</option><option>Distribution and logistics</option><option>Manufacturing or factory use</option><option>Workshop or vehicle repair</option><option>Vehicle or plant wash facility</option><option>Timber or materials storage</option><option>Food production or chilled storage</option><option>Spray room or process enclosure</option><option>Indoor sports or leisure use</option><option>Other industrial or commercial use</option></select></div><div class="field"><label for="npType">Building type</label><select id="npType"><option value="">Select building type</option><option>Free-standing building</option><option>Extension to an existing building</option><option>Building linked to existing premises</option><option>Loading or dispatch canopy</option><option>Covered loading bay</option><option>Service-yard canopy</option><option>Enclosed workshop or process building</option><option>Temporary or demountable building</option><option>Other building type</option></select></div><fieldset class="field project-address-choice"><legend>Is the proposed building at your company address?</legend><label><input type="radio" name="npSiteSame" value="yes"> Yes — use company address</label><label><input type="radio" name="npSiteSame" value="no"> No — enter a different site address</label><p class="field-note">Company address: ${esc(account.companyAddress||"Not added")}</p></fieldset><div class="field" id="npAddressField" hidden><label for="npAddress">Proposed building site address</label><input id="npAddress" autocomplete="street-address" placeholder="Enter the full proposed site address including postcode"><p class="field-note">This address is saved to this project and used for Site Layout.</p></div><div class="dimensions-grid"><div class="field"><label for="npWidth">Width (m)</label><input id="npWidth" type="number" min="0"></div><div class="field"><label for="npLength">Length (m)</label><input id="npLength" type="number" min="0"></div><div class="field"><label for="npHeight">Eaves height (m)</label><input id="npHeight" type="number" min="0"></div><div class="field"><label for="npPitch">Roof pitch (degrees)</label><input id="npPitch" type="number" min="${PROJECT_ROOF_PITCH_MIN}" max="${PROJECT_ROOF_PITCH_MAX}" step="0.5" value="${PROJECT_ROOF_PITCH_DEFAULT}"><p class="field-note">Minimum 5° · standard 10° · maximum 22°.</p></div></div><p class="project-ridge-preview" aria-live="polite"><span>Calculated ridge height</span> <strong id="npRidge">Add width and eaves height</strong></p></div>
<div class="actions"><button class="btn secondary" id="npCancel">Cancel</button><button class="btn green" id="npCreate">Create project</button></div></div>`;if(embedded){app.replaceChildren(d);const footer=document.createElement('footer');footer.className='home-footer';footer.innerHTML="<img src=\"assets/project-check-banner-logo.png\" alt=\"Project Check — Know before you build.\"><nav aria-label=\"Account footer\"><button data-route=\"home\">Home</button><button data-route=\"signin\">Sign in</button></nav><span></span><div class=\"home-footer-legal\"><div></div><small>© 2026 Project Check</small></div>";app.appendChild(footer)}else document.body.appendChild(d);
const close=()=>{if(embedded)route('dashboard');else d.remove()};d.querySelector('#npClose').onclick=close;d.querySelector('#npCancel').onclick=close;
const updateSiteAddressChoice=()=>{const choice=d.querySelector('input[name="npSiteSame"]:checked')?.value;d.querySelector('#npAddressField').hidden=choice!=="no"};
d.querySelectorAll('input[name="npSiteSame"]').forEach(input=>input.onchange=updateSiteAddressChoice);
const updateNewRidge=()=>{const next=projectRidgeHeight({facts:{}},d.querySelector('#npWidth').value,d.querySelector('#npHeight').value,d.querySelector('#npPitch').value);d.querySelector('#npRidge').textContent=next===null?'Add width and eaves height':`${next.toFixed(2)} m`};
['#npWidth','#npHeight','#npPitch'].forEach(sel=>d.querySelector(sel).addEventListener('input',updateNewRidge));
d.querySelector('#npCreate').onclick=()=>{if(!canCreateProject())return alert(PROJECT_LIMIT_MESSAGE);let name=d.querySelector('#npName').value.trim(),role=d.querySelector('#npRole').value.trim(),use=d.querySelector('#npUse').value,type=d.querySelector('#npType').value,siteChoice=d.querySelector('input[name="npSiteSame"]:checked')?.value;if(!name||!role||!use||!type||!siteChoice)return alert('Enter the project name, your role in this project, building use, building type and whether the site is your company address.');let address=siteChoice==='yes'?String(account.companyAddress||'').trim():d.querySelector('#npAddress').value.trim();if(siteChoice==='yes'&&!address)return alert('Your company address is not yet added. Choose "No" and enter the proposed building site address, or update your Profile first.');if(!address)return alert('Enter the proposed building site address.');let postcode=extractProjectPostcode(address);if(['npLength','npWidth','npHeight'].some(id=>{const v=d.querySelector('#'+id).value;return v!==''&&(!Number.isFinite(Number(v))||Number(v)<=0)}))return alert('Enter positive building dimensions, or leave unknown dimensions blank.');let pitch=Number(d.querySelector('#npPitch').value);if(!Number.isFinite(pitch)||pitch<PROJECT_ROOF_PITCH_MIN||pitch>PROJECT_ROOF_PITCH_MAX)return alert(`Roof pitch must be between ${PROJECT_ROOF_PITCH_MIN}° and ${PROJECT_ROOF_PITCH_MAX}°.`);let p={id:crypto.randomUUID(),owner:state.user.id,name,address,postcode,status:'Active',stage:'Stage 1',created:now(),facts:{role,buildingUse:use,buildingType:type,length:d.querySelector('#npLength').value,width:d.querySelector('#npWidth').value,height:d.querySelector('#npHeight').value,roofPitch:String(pitch)},stage2:{},evidence:[],quotes:[],supplierRequest:null,risks1:[],actions1:[],risks2:[],actions2:[],history:[{at:now(),text:'Project created'}],stage1Complete:false,stage2Complete:false,plan:null};state.projects.push(p);save();close();route('stage1Workspace',p.id)};
}
function newProject(){if(state.user&&!canCreateProject())return showProjectLimit(true);route('createProject')}
function uploadDrawings(id){route('projectDocuments',id)}
function profile(projectId){
if(!requireUser())return;
const u=accountRecord()||{},p=projectId?getP(projectId):firstProject();
app.innerHTML=`<div class="container customer-area profile-page">
<div class="customer-heading"><div><div class="eyebrow">Customer profile</div><h1>Profile overview</h1><p class="meta">Registration details stay with your account. Project names remain separate project information.</p></div><div class="actions"><button class="btn secondary" onclick="route('dashboard')">My Projects</button></div></div>
<section class="profile-identity card"><span class="profile-avatar">${esc((u.name||u.email||"P")[0].toUpperCase())}</span><div><h2>${esc(u.name||"Your profile")}</h2><p>${esc(u.company||"Company not added")}</p></div></section>
<section class="profile-card card"><div class="eyebrow">Registration details</div><dl class="profile-details"><div><dt>Full name</dt><dd>${esc(u.name||"Not added")}</dd></div><div><dt>Company name</dt><dd>${esc(u.company||"Not added")}</dd></div><div><dt>Company address</dt><dd>${esc(u.companyAddress||"Not added")}</dd></div><div><dt>Business email</dt><dd>${esc(u.email||"Not added")} <span class="verified">Verified</span></dd></div><div><dt>Mobile number</dt><dd>${esc(u.mobile||"Not added")}</dd></div></dl><button class="btn green" onclick="route('profileEdit'${p?",'"+p.id+"'":""})">Edit profile</button></section>
<section class="profile-card card"><div class="eyebrow">Account &amp; security</div><div class="security-row"><div><h3>Email confirmed</h3><p>Your business email is used for secure sign-in.</p></div><span class="verified">Confirmed</span></div><div class="security-row"><div><h3>Password</h3><p>Send a secure password-change link to your verified business email.</p></div><button class="btn secondary" onclick="requestProfilePasswordReset()">Change password</button></div>${window.ProjectCheckPlatform?.enabled?'<div class="mfa-block" id="mfaBlock"><div class="security-row"><div><h3>Two-factor sign-in (authenticator app)</h3><p id="mfaSummary">Checking…</p></div><span class="mfa-state" id="mfaState" hidden></span></div><div class="mfa-actions" id="mfaActions"></div><div class="mfa-setup" id="mfaSetup" hidden></div></div>':''}</section>
<section class="profile-card card"><div class="eyebrow">Subscription</div><div class="security-row"><div><h3>Your plan</h3><p>Pause or cancel your plan from here.</p></div><button type="button" class="btn secondary" id="manageSubscription" onclick="manageSubscription()">Manage subscription (pause or cancel)</button></div><p id="subscriptionStatus" class="meta" role="status" aria-live="polite"></p></section>
<section class="profile-card card delete-account-card"><div class="eyebrow">Delete account</div><div class="security-row"><div><h3>Delete my account</h3><p>Permanently remove your account, projects and uploaded files. This cannot be undone.</p></div><button type="button" class="btn delete-account-trigger" id="deleteAccountBtn" onclick="openDeleteAccountDialog()">Delete my account</button></div></section>
</div>`;
if(window.ProjectCheckPlatform?.enabled)initMfaSecurity();
}
// Two-factor sign-in row on the profile page. Everything is built with DOM
// methods (never innerHTML) so the QR code is only ever an <img> with alt text.
function initMfaSecurity(){
 const block=document.querySelector('#mfaBlock');if(!block)return;
 const summary=block.querySelector('#mfaSummary'),stateEl=block.querySelector('#mfaState'),actions=block.querySelector('#mfaActions'),setup=block.querySelector('#mfaSetup');
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const button=(label,cls,fn)=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b};
 const gone=()=>!block.isConnected;
 const setError=(host,msg)=>{let er=host.querySelector('.form-error');if(!er){er=el('p','form-error');er.setAttribute('role','alert');host.appendChild(er)}er.textContent=msg;er.hidden=!msg};
 const clearSetup=()=>{setup.hidden=true;setup.replaceChildren()};
 async function refresh(){
  actions.replaceChildren();clearSetup();
  let status;
  try{status=await ProjectCheckPlatform.mfaStatus()}catch(e){if(gone())return;summary.textContent='We could not check your two-factor sign-in just now.';stateEl.hidden=true;actions.appendChild(button('Try again','btn secondary',refresh));return}
  if(gone())return;
  stateEl.hidden=false;stateEl.textContent=status.enabled?'On':'Off';stateEl.className='mfa-state '+(status.enabled?'on':'off');
  if(status.enabled){
   summary.textContent='On. You will be asked for a code from your authenticator app each time you sign in.';
   actions.appendChild(button('Turn off two-factor sign-in','btn secondary',()=>confirmOff(status.factorId)));
  }else{
   summary.textContent='Off. Add a second step to sign-in using an authenticator app on your phone.';
   actions.appendChild(button('Turn on two-factor sign-in','btn green',startEnrol));
  }
 }
 function confirmOff(factorId){
  actions.replaceChildren();
  const box=el('div','mfa-confirm');box.appendChild(el('p',null,'Turn off two-factor sign-in? Your account will be protected by your password only.'));
  const row=el('div','mfa-buttons');
  const yes=button('Yes, turn it off','btn green',async()=>{yes.disabled=true;try{await ProjectCheckPlatform.mfaUnenroll(factorId);if(!gone())refresh()}catch(e){yes.disabled=false;setError(box,mfaMessage(e))}});
  row.append(yes,button('Keep it on','btn secondary',refresh));box.appendChild(row);actions.appendChild(box);
 }
 async function startEnrol(){
  actions.replaceChildren();setup.hidden=false;setup.replaceChildren(el('p','meta','Getting your set-up code…'));
  let enrol;
  try{enrol=await ProjectCheckPlatform.mfaEnroll()}catch(e){if(gone())return;clearSetup();actions.appendChild(button('Turn on two-factor sign-in','btn green',startEnrol));setError(setup,mfaMessage(e));setup.hidden=false;return}
  if(gone()){ProjectCheckPlatform.mfaCancelEnrollment(enrol.factorId).catch(()=>{});return}
  setup.replaceChildren();
  setup.appendChild(el('p',null,'1. Open an authenticator app (such as Google Authenticator, Microsoft Authenticator or Authy) and scan this code.'));
  if(enrol.qrSrc){const img=el('img','mfa-qr');img.src=enrol.qrSrc;img.alt='QR code for setting up two-factor sign-in in your authenticator app';img.width=180;img.height=180;setup.appendChild(img)}
  setup.appendChild(el('p',null,'Cannot scan it? Enter this key in your app instead:'));
  const keyRow=el('div','mfa-key-row'),key=el('code','mfa-key',(enrol.secret||'').replace(/(.{4})/g,'$1 ').trim());
  const copy=button('Copy key','btn secondary',async()=>{try{await navigator.clipboard.writeText(enrol.secret);copy.textContent='Copied'}catch(e){const r=document.createRange();r.selectNodeContents(key);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);copy.textContent='Select and copy'}});
  keyRow.append(key,copy);setup.appendChild(keyRow);
  setup.appendChild(el('p',null,'2. Enter the 6-digit code shown in your app.'));
  const field=el('div','field mfa-confirm-field'),label=el('label',null,'6-digit code');label.htmlFor='mfaEnrolCode';
  const input=el('input','mfa-code-input');input.id='mfaEnrolCode';input.type='text';input.inputMode='numeric';input.pattern='[0-9]*';input.maxLength=7;input.autocomplete='one-time-code';input.placeholder='000000';
  field.append(label,input);setup.appendChild(field);
  const row=el('div','mfa-buttons');
  const confirm=button('Confirm','btn green',async()=>{
   const code=mfaCodeFrom(input.value);
   if(!/^\d{6}$/.test(code))return setError(setup,'Enter the 6-digit code from your authenticator app.');
   setError(setup,'');confirm.disabled=true;
   try{await ProjectCheckPlatform.mfaVerifyEnrollment(enrol.factorId,code);if(!gone())refresh()}
   catch(e){confirm.disabled=false;setError(setup,mfaMessage(e));input.select()}
  });
  const cancel=button('Cancel','btn secondary',async()=>{cancel.disabled=true;try{await ProjectCheckPlatform.mfaCancelEnrollment(enrol.factorId)}catch(e){console.error('Project Check: could not cancel enrolment',e)}if(!gone())refresh()});
  input.addEventListener('keydown',ev=>{if(ev.key==='Enter')confirm.click()});
  row.append(confirm,cancel);setup.appendChild(row);
 }
 refresh();
}
const SUBSCRIPTION_NOT_ON_NOTE='Online subscription management is not switched on yet. Your plan can be paused or cancelled at the end of the paid month; contact us if you need help.';
async function manageSubscription(){
const note=document.getElementById('subscriptionStatus'),button=document.getElementById('manageSubscription');
const say=m=>{if(note)note.textContent=m};
if(!window.ProjectCheckPlatform?.enabled||!ProjectCheckPlatform.client)return say('Sign in to manage your subscription.');
if(button)button.disabled=true;say('Opening subscription management…');
try{
 const {data:{session}}=await ProjectCheckPlatform.client.auth.getSession();
 if(!session?.access_token)return say('Please sign in again to manage your subscription.');
 const response=await fetch('/api/stripe-portal',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token},body:JSON.stringify({returnUrl:location.origin+'/#profile'}),credentials:'omit'});
 let data={};try{data=await response.json()}catch(e){}
 if(response.status===401)return say('Please sign in again to manage your subscription.');
 if(response.status===404)return say('We could not find a paid subscription on your account. If you think this is wrong, contact us.');
 if(data&&data.configured===false)return say(SUBSCRIPTION_NOT_ON_NOTE);
 if(response.ok&&data&&typeof data.url==='string'&&/^https:\/\//.test(data.url)){say('Taking you to subscription management…');location.assign(data.url);return}
 say(SUBSCRIPTION_NOT_ON_NOTE)
}catch(e){say('We could not open subscription management just now. Please try again in a moment.')}
finally{if(button)button.disabled=false}
}

function openDeleteAccountDialog(){
 if(!requireUser())return;
 const existing=document.querySelector('#deleteAccountOverlay');if(existing)existing.remove();
 const overlay=document.createElement('div');
 overlay.id='deleteAccountOverlay';overlay.className='modal';
 overlay.innerHTML=`<div class="card delete-project-dialog delete-account-dialog" role="dialog" aria-modal="true" aria-labelledby="deleteAccountTitle" aria-describedby="deleteAccountWarning">
  <div class="eyebrow">Delete account</div>
  <h2 id="deleteAccountTitle">Permanently delete your account?</h2>
  <p id="deleteAccountWarning">This permanently removes your Project Check account, all of your projects and all uploaded files. You will be signed out straight away and this cannot be undone.</p>
  <label class="field" for="deleteAccountConfirmInput"><span>Type <strong>DELETE</strong> to confirm</span><input id="deleteAccountConfirmInput" type="text" autocomplete="off" spellcheck="false" placeholder="DELETE"></label>
  <p id="deleteAccountError" class="form-error" role="alert" hidden></p>
  <div class="actions"><button type="button" class="btn secondary" id="cancelAccountDelete">Cancel</button><button type="button" class="btn delete-project-confirm" id="confirmAccountDelete" disabled>Permanently delete my account</button></div>
 </div>`;
 document.body.appendChild(overlay);
 const input=overlay.querySelector('#deleteAccountConfirmInput');
 const cancel=overlay.querySelector('#cancelAccountDelete');
 const confirmBtn=overlay.querySelector('#confirmAccountDelete');
 const errEl=overlay.querySelector('#deleteAccountError');
 const close=()=>overlay.remove();
 cancel.onclick=close;
 overlay.onclick=e=>{if(e.target===overlay&&!confirmBtn.disabled)close()};
 input.oninput=()=>{confirmBtn.disabled=input.value.trim()!=='DELETE'};
 confirmBtn.onclick=async()=>{
  if(input.value.trim()!=='DELETE')return;
  confirmBtn.disabled=true;cancel.disabled=true;input.disabled=true;
  confirmBtn.textContent='Deleting account…';
  errEl.hidden=true;errEl.textContent='';
  try{
   if(window.ProjectCheckPlatform?.enabled&&typeof ProjectCheckPlatform.deleteAccount==='function'){
    await ProjectCheckPlatform.deleteAccount();
   }else{
    const uid=state.user?.id,uemail=(state.user?.email||'').toLowerCase();
    state.projects=(state.projects||[]).filter(p=>p.owner!==uid&&p.ownerId!==uid);
    state.users=(state.users||[]).filter(u=>u.id!==uid&&(u.email||'').toLowerCase()!==uemail);
   }
   if(window.ProjectCheckPlatform?.enabled){state.users=[];state.projects=[];}
   state.user=null;
   stage2AccessCache=null;
   stage2PlanNoteFor='';
   try{
    for(let i=sessionStorage.length-1;i>=0;i--){
     const key=sessionStorage.key(i);
     if(key&&(key.startsWith('s2preview_')||key.startsWith('pcMapBearing_')))sessionStorage.removeItem(key);
    }
   }catch(e){}
   try{save()}catch(e){}
   close();
   // Render Home now: changing the hash later would wipe the confirmation banner.
   if(STATIC_STAGE2){location.assign('/');return}
   try{history.replaceState(null,'','/#home')}catch(e){route('home')}
   render();
   syncAuth();
   const banner=document.createElement('div');
   banner.className='banner green account-deleted-banner';banner.setAttribute('role','status');
   banner.textContent='Your account, projects and uploaded files have been permanently deleted.';
   if(typeof app!=='undefined'&&app)app.prepend(banner);
  }catch(e){
   confirmBtn.textContent='Permanently delete my account';
   confirmBtn.disabled=input.value.trim()!=='DELETE';
   cancel.disabled=false;input.disabled=false;
   errEl.textContent=(e&&e.message)||'Your account could not be deleted. Nothing else was changed. Please try again.';
   errEl.hidden=false;
  }
 };
 input.focus();
}

async function requestProfilePasswordReset(){
const u=accountRecord()||state.user;if(!u?.email)return alert('No verified business email is available.');
if(!window.ProjectCheckPlatform?.enabled)return alert('Secure password changes are unavailable.');
try{await ProjectCheckPlatform.requestPasswordReset(u.email);alert('A secure password-change link has been sent to your verified business email.')}catch(e){alert(e.message||'The password-change email could not be sent. Please try again.')}
}
function profileEdit(projectId){
if(!requireUser())return;
const u=accountRecord(),p=projectId?getP(projectId):firstProject();
if(!u)return route("profile",projectId);
const profileRoute=p?`route('profile','${p.id}')`:"route('profile')";
app.innerHTML=`<div class="container customer-area profile-page"><div class="customer-heading"><div><div class="eyebrow">Profile &amp; settings</div><h1>Edit profile</h1><p class="meta">Update your personal and company details.</p></div></div><section class="profile-card card"><div class="profile-form"><div class="field"><label for="pfName">Full name</label><input id="pfName" autocomplete="name" value="${esc(u.name||"")}"></div><div class="field"><label for="pfCompany">Company name</label><input id="pfCompany" autocomplete="organization" value="${esc(u.company||"")}"></div><div class="field"><label for="pfCompanyAddress">Company address</label><input id="pfCompanyAddress" autocomplete="street-address" value="${esc(u.companyAddress||"")}" placeholder="Enter your company address including postcode"></div><div class="field"><label for="pfEmail">Business email</label><input id="pfEmail" type="email" autocomplete="email" readonly aria-describedby="pfEmailHelp" value="${esc(u.email||"")}"><p class="field-note" id="pfEmailHelp">Your verified sign-in email is managed through account security.</p></div><div class="field"><label for="pfMobile">Mobile number</label><input id="pfMobile" type="tel" autocomplete="tel" value="${esc(u.mobile||"")}"></div></div><div class="actions"><button class="btn green" id="saveProfile">Save changes</button><button class="btn secondary" onclick="${profileRoute}">Cancel</button></div></section></div>`;
document.querySelector("#saveProfile").onclick=function(){
const name=pfName.value.trim(),company=pfCompany.value.trim(),companyAddress=pfCompanyAddress.value.trim(),mobile=pfMobile.value.trim();
if(!name||!company||!companyAddress||!mobile)return alert("Complete your full name, company name, company address and mobile number.");
Object.assign(u,{name,company,companyAddress,mobile});save();syncAuth();if(p)route("profile",p.id);else route("profile");
};
}
function getP(id){return state.projects.find(p=>p.id===id&&p.owner===state.user?.id)}
// Stage 1 free upload allowance is 2 files for the project, counted from
// evidence tagged with the stage it was actually uploaded during — so files
// added after Stage 1 completes (tagged with whatever stage was current then)
// don't count against it.
const STAGE1_UPLOAD_LIMIT=2;
function stage1EvidenceCount(p){return (p.evidence||[]).filter(e=>e.stage==='Stage 1').length}
// Per-stage upload allowance: 2 per stage per project, counted in p.uploads.{s1,s2}
// (lifetime count — removing/replacing a file never frees a slot). Stage 3 and later: no limit.
const UPLOAD_LIMIT=2;
const UPLOAD_LIMIT_MSG='The 2-upload limit for this stage has been reached. This does not block progression to the next stage.';
function uploadKey(stage){return stage==='Stage 1'?'s1':(typeof stage==='string'&&/^Stage (1 complete|2)/.test(stage))?'s2':null}
function uploadsUsed(p,stage){let k=uploadKey(stage);return k?((p.uploads&&p.uploads[k])||0):0}
function uploadsLabel(p,stage){return `Uploads (${Math.min(uploadsUsed(p,stage),UPLOAD_LIMIT)}/${UPLOAD_LIMIT})`}
// Single shared entry point for adding project evidence — used by the
// dashboard quick-upload, the project workspace "Project evidence" card and
// the Stage 1 site-evidence upload, so every upload location shares one
// store (p.evidence) and the same Stage 1 allowance rather than each
// building its own. Never removes/overwrites existing evidence.
//
// Evidence Intelligence Batch 1 + 1B (see EVIDENCE-INTELLIGENCE-SPEC.md and
// MASTER-SPEC.md § "Question, Evidence & Rule Development governance"):
// alongside the existing metadata-only record, every upload now has its
// real, extractable content read client-side (plain text directly; real PDF
// via pdf.js; real DOCX via a native unzip + DOMParser — see
// extractEvidenceText(), evidence.js, the single dispatcher for all three)
// and run through the stage-independent evidence ledger
// (buildProjectEvidenceLedger(), same file). This is purely additive and
// internal/dev-facing — upload limits, alerts, history text and every
// existing customer-visible behaviour of this function are unchanged.
// Nothing here pre-populates Stage 1, changes a customer answer, or creates
// a Stage 2/3 output; see the "evidenceLedger" internal review route in
// project() for how to inspect the result. async because file reading is
// asynchronous — every call site awaits this function (see
// dashboard()/project()/stage1's site-evidence panel/
// wireStage2EvidenceUpload()). extractEvidenceText() never throws (any
// failure becomes EXTRACTION_STATUS.EXTRACTION_FAILED), so a malformed
// upload can never abort this loop or crash the customer journey.
async function addEvidenceFiles(p,fileList,stage,historyPrefix,onNote,metas){
const tell=typeof onNote==='function'?onNote:m=>uploadNote(null,m);
let files=[...fileList];if(!files.length)return;
const uKey=uploadKey(stage);
if(uKey){
if(!p.uploads)p.uploads={s1:0,s2:0};
let room=UPLOAD_LIMIT-uploadsUsed(p,stage);
if(room<=0){tell(UPLOAD_LIMIT_MSG);return}
if(files.length>room){tell(UPLOAD_LIMIT_MSG+` Only the first ${room} file(s) were uploaded.`);files=files.slice(0,room)}
}
const metaFor=f=>(Array.isArray(metas)&&metas[[...fileList].indexOf(f)])||{};
for(const f of files){
const meta=metaFor(f);
let entry={name:meta.name||f.name,size:meta.size!=null?meta.size:f.size,type:meta.type||f.type,at:now(),stage,extractedText:null,extractionStatus:'UNSUPPORTED',extractionNote:''};
if(typeof extractEvidenceText==='function'){
let r=await extractEvidenceText(f);
entry.extractedText=r.text;entry.extractionStatus=r.status;entry.extractionNote=r.note||''
}
p.evidence.push(entry);if(uKey)p.uploads[uKey]=(p.uploads[uKey]||0)+1
}
p.history.push({at:now(),text:`${historyPrefix}: ${files.map(f=>metaFor(f).name||f.name).join(', ')}`});
// Rebuild the stage-independent evidence ledger from every currently
// text-readable document on the project (see route('evidenceLedger', id) in
// project() for the internal/dev-only full inspection view), then the Stage 2
// findings derived from it (Batch 3 — restrained customer-facing summaries
// only, see stage2Summary()), then the Stage 3 actions derived from THOSE
// findings (Batch 4 — detailed customer-facing view gated on the existing
// p.plan entitlement, see stage3Actions()). Stage 1 evidence-assist (Batch 2)
// reads p.evidenceRecords directly and needs no separate rebuild call here.
if(typeof buildProjectEvidenceLedger==='function')buildProjectEvidenceLedger(p);
if(typeof buildStage2Findings==='function')buildStage2Findings(p);
if(typeof buildStage3Actions==='function')buildStage3Actions(p);
save()
}
function project(id){return stage1Workspace(id)}
function legacyProjectWorkspace(id){
if(!requireUser())return;let p=getP(id);if(!p)return route("dashboard");
const facts=projectFacts(p),pitch=projectRoofPitch(p),ridge=projectRidgeHeight(p);
app.innerHTML=`<div class="container project-page"><div class="pagehead"><div class="workspace-identity"><div><div class="eyebrow">Project workspace</div><h1>${esc(p.name)}</h1><p class="meta">${esc(p.address||"Address not yet confirmed")}${p.postcode?` · ${esc(p.postcode)}`:""}</p></div></div><button class="btn secondary project-settings-trigger" onclick="route('projectSettings','${p.id}')">Project Settings</button></div>
<section class="card project-details-card" aria-labelledby="projectDetailsTitle"><div class="project-details-head"><div><div class="eyebrow">Saved project information</div><h2 id="projectDetailsTitle">Project details</h2><p>Review the information supplied for this building at any time.</p></div><button class="btn secondary" onclick="route('projectSettings','${p.id}')">Edit project details</button></div><dl class="project-detail-grid"><div><dt>Building use</dt><dd>${esc(facts.buildingUse||"Not added")}</dd></div><div><dt>Building type</dt><dd>${esc(facts.buildingType||"Not added")}</dd></div><div class="project-detail-location"><dt>Building location</dt><dd>${esc(p.address||"Not added")}</dd></div><div><dt>Postcode</dt><dd>${esc(p.postcode||"Not added")}</dd></div><div><dt>Width</dt><dd>${projectMeasure(facts.width)}</dd></div><div><dt>Length</dt><dd>${projectMeasure(facts.length)}</dd></div><div><dt>Eaves height</dt><dd>${projectMeasure(facts.height)}</dd></div><div><dt>Roof pitch</dt><dd>${pitch}°</dd></div><div class="project-detail-result"><dt>Calculated ridge height</dt><dd>${ridge===null?"Add width and eaves height":`${ridge.toFixed(2)} m`}</dd><small>Calculated from your eaves height and roof pitch</small></div><div><dt>Heating</dt><dd>${esc(projectHeatingSummary(facts))}</dd></div></dl></section>
<section class="project-position card"><div><div class="eyebrow">You are here</div><h2>${esc(stage1Status(p))}</h2><p>${p.stage1Complete?"Your first assessment is complete. Continue from the available project stages below.":"Your project has been created. Begin Stage 1 when you are ready."}</p></div><span class="pill">${esc(p.status||"Active")}</span></section>
<div class="grid4">
<div class="card stage1-entry-card" data-stage1-entry><span class="pill">Stage 1 ${p.stage1Complete?"complete":"ready"}</span><h3>Initial Project Check</h3><p>Building, site, use, access and early risk assessment.</p><button class="btn green" onclick="route('stage1Workspace','${p.id}')">${p.stage1Complete?"Review Stage 1":"Open Stage 1 workspace"}</button><p class="field-note">This control opens the Stage 1 workspace.</p></div>
${stage2ComingSoon(stage2AccessCached()&&stage2AccessCached().result)?`<div class="card stage2-coming-soon-card"><span class="pill blue">Stage 2 · Coming soon</span><h3>Deeper assessment</h3><p>${esc(STAGE2_COMING_SOON_MESSAGE)}</p></div>`:`<div class="card"><span class="pill blue">Stage 2 ${p.stage2Complete?"complete":p.stage1Complete?"available":"locked"}</span><h3>Deeper assessment</h3><p>Ground, slab, surveys, planning, building control, fire and operational evidence.</p><button class="btn ${p.stage1Complete?"green":"secondary"}" ${p.stage1Complete?"":"disabled"} onclick="startStage2('${p.id}')">${p.stage2Complete?"Review Stage 2":"Open Stage 2"}</button></div>`}
<div class="card"><span class="pill">Stage 2</span><h3>Doors & drawing</h3><p>Review the preliminary drawing and reposition, add or remove doors.</p><button class="btn ${p.stage1Complete?"green":"secondary"}" ${p.stage1Complete?"":"disabled"} onclick="route('doors','${p.id}')">Review doors & drawing</button></div>
<div class="card"><span class="pill warn">Suppliers</span><h3>Quotations</h3><p>${p.quotes.length} quotation(s) recorded. ${p.supplierRequest?"Three-supplier request recorded.":"Request three suitable quotations after Stage 2."}</p>${budgetQuoteNoteLine(p)}<button class="btn" ${p.stage2Complete?"":"disabled"} onclick="route('quotes','${p.id}')">Supplier quotations</button></div>
</div>
<div class="grid3" style="margin-top:18px">
<div class="card"><h3>Reports</h3><div class="actions"><button class="btn" ${p.stage1Complete?"":"disabled"} onclick="downloadReport('${p.id}','s1')">Stage 1 PDF</button><button class="btn" ${p.stage2Complete?"":"disabled"} onclick="downloadReport('${p.id}','s2')">Stage 2 PDF</button></div></div>
<div class="card"><h3>Project Documents</h3><p class="meta">${(p.evidence||[]).length} document(s) recorded. Upload drawings, check revisions and keep the project document register together.</p><button class="btn secondary" onclick="route('projectDocuments','${p.id}')">Open Project Documents</button></div>
</div>
<div class="card" style="margin-top:20px"><h3>Project activity</h3><table><thead><tr><th>Date</th><th>Activity</th></tr></thead><tbody>${[...p.history].reverse().map(h=>`<tr><td>${new Date(h.at).toLocaleString("en-GB")}</td><td>${esc(h.text)}</td></tr>`).join("")}</tbody></table></div></div>`;
}

function projectJourneyNav(p,current,returnRoute="stage1Workspace"){
const labels={overview:"Project overview",details:"Edit project details",documents:"Your documents",yourProject:"Your project",confirmation:"Project Summary",siteLayout:"Site Layout",buildingLayout:"Building Design"};
const label=labels[current]||"Project overview";
const backLabel=({stage1Confirm:"Back to Project Summary",siteLayout:"Back to Site Layout",yourProject:"Back to Your project",buildingLayout:"Back to Building Design"})[returnRoute]||"Back to project overview";
let backControl;
if(current==="overview")backControl='<span aria-current="page">Project overview</span>';
else if(current==="documents")backControl=`<button class="btn secondary" onclick="returnFromProjectDocuments('${p.id}')">${backLabel}</button>`;
else backControl=`<button class="btn secondary" onclick="route('${returnRoute}','${p.id}')">${backLabel}</button>`;
return `<nav class="project-journey-nav" aria-label="Project navigation"><strong>${esc(p.name)}</strong><span>Stage 1 · ${label}</span><div>${backControl}</div></nav>`
}
const DOCUMENT_DISCIPLINES=["Architectural","Civils","Structural","Fire","Other"];
let projectDocumentFilter='All disciplines';
let projectEditFocus=null,projectEditReturnRoute="stage1Workspace",projectDocumentsReturnRoute="stage1Workspace";
function editProjectField(id,field,returnRoute="stage1Workspace"){
if(!getP(id))return;
projectEditFocus={id,field};
projectEditReturnRoute=returnRoute;
route('projectSettings',id);
}
function openProjectDocuments(id,returnRoute="stage1Workspace"){
if(!getP(id))return;
projectDocumentsReturnRoute=returnRoute;
route('projectDocuments',id)
}
function returnFromProjectDocuments(id){
const target=projectDocumentsReturnRoute||"stage1Workspace";
projectDocumentsReturnRoute="stage1Workspace";
route(target,id)
}

const PROJECT_STEEL_TEMPERATURE_OPTIONS=[
'Ambient working temperature — heated',
'Ambient storage — unheated',
'Other temperature requirement',
'Not sure yet'
];
const PROJECT_STEEL_BASE_OPTIONS=[
'Concrete slab or concrete hardstanding',
'Newly designed concrete base suitable for structure',
'Tarmac or asphalt',
'Hardcore or stone',
'Soil or grass',
'Mixed surfaces',
'Not sure'
];
const PROJECT_STEEL_REUSE_OPTIONS=[
'Yes — assess it for reuse',
'No — a new base is planned',
'Not sure'
];
const PROJECT_STEEL_EVIDENCE_OPTIONS=[
'Yes — upload them now',
'Yes — I will upload them later',
'No',
'Not sure'
];
// Linked / adjacent existing building (2026-11-18, the owner). Optional, asked once
// in project details; a "Yes" answer adds the junction water-ingress card to
// the Stage 1 Free Report and PDF.
const PROJECT_ADJACENT_BUILDING_OPTIONS=[
'No — stands clear of other buildings',
'Yes — links or joins to an existing building',
'Yes — sits close to an existing building',
'Yes — not sure whether it links or sits close'
];
// Old saved answer (it carried a distance figure) loads as the same choice without the figure.
const PROJECT_ADJACENT_LEGACY={'Yes — sits close to an existing building (within about 1 m)':'Yes — sits close to an existing building'};
function projectAdjacentExistingBuilding(facts){const v=PROJECT_ADJACENT_LEGACY[facts?.adjacentExistingBuilding]||facts?.adjacentExistingBuilding;return PROJECT_ADJACENT_BUILDING_OPTIONS.includes(v)?v:''}
function projectAdjacentBuildingNeedsJunction(facts){return projectAdjacentExistingBuilding(facts).startsWith('Yes')}
function projectIsSteelFreeStanding(facts){
return facts?.buildingType==='Free-standing building'||(!facts?.buildingType&&facts?.structure==='Free-standing building')
}
// ---- Heating level (29 Dec 2026) ----------------------------------------------------------------------------------
// One required question on the Your project page ("How will the building be heated?") replaces "Will the building be heated?"
// (Yes / No / Not sure). Five stable values, no "Not sure". facts.heatingLevel holds the choice; facts.requiredTemperatureC holds the
// set temperature for Temperature-controlled only. facts.heated is kept in step (Yes / No) for any older reader.
const HEATING_LEVEL_QUESTION='How will the building be heated?';
const HEATING_TEMPERATURE_QUESTION='Set temperature (°C)';
const HEATING_LEVEL_PROMPT='Please choose: How will the building be heated?';
const HEATING_TEMPERATURE_PROMPT='Please enter the set temperature (°C)';
const HEATING_NOT_CHOSEN='Not chosen yet';
// [stable value, short label, explanation, facts.heated kept in step]
const HEATING_LEVELS=[
['not-heated','Not heated','storage only, nobody working inside for long','No'],
['frost-protection','Frost protection only','kept just above freezing to protect stock, pipes or the floor','No'],
['kept-warm','Kept warm','heaters take the chill off, doors often open (below the HSE 13–16°C level)','Yes'],
['fully-heated','Fully heated','held at 16°C or more for people working inside','Yes'],
['temperature-controlled','Temperature-controlled','held at a set temperature, hot or chilled','Yes']
];
const HEATING_LEVEL_OPTIONS=HEATING_LEVELS.map(([value,label,note])=>[value,`${label}: ${note}`]);
const HEATING_TEMPERATURE_LEVEL='temperature-controlled';
// Uses where people work inside, so the HSE workplace temperature guidance is a risk when the building is not properly heated.
const HEATING_PEOPLE_WORKING_USES=['Distribution and logistics','Manufacturing or factory use','Workshop or vehicle repair','Vehicle or plant wash facility','Food production or chilled storage','Spray room or process enclosure','Indoor sports or leisure use','Other industrial or commercial use'];
const HEATING_HSE_RISK_LINE='People working inside may need the building to reach at least 16°C (13°C for hard physical work) under HSE workplace guidance.';
function heatingLevelKnown(value){return HEATING_LEVELS.some(level=>level[0]===value)}
function heatingTemperatureNumber(value){
if(value===undefined||value===null||String(value).trim()==='')return null;
const n=Number(value);return Number.isFinite(n)?n:null
}
// The chosen level. Without a valid facts.heatingLevel, an older project maps ONLY from an explicitly stored temperature condition:
// "Ambient storage — unheated" = Not heated; "Other temperature requirement" with a saved number = Temperature-controlled (the °C stays).
// Every other old answer (heated Yes, heated No on its own, Not sure, "Ambient working temperature — heated") is unanswered, so the client chooses again.
function projectHeatingLevel(facts){
if(heatingLevelKnown(facts?.heatingLevel))return facts.heatingLevel;
if(facts?.temperatureCondition==='Ambient storage — unheated')return 'not-heated';
if(facts?.temperatureCondition==='Other temperature requirement'&&heatingTemperatureNumber(facts.requiredTemperatureC)!==null)return HEATING_TEMPERATURE_LEVEL;
return ''
}
// '' when complete, otherwise 'level' (nothing chosen) or 'temperature' (Temperature-controlled without a valid °C).
function projectHeatingGap(facts){
const level=projectHeatingLevel(facts);
if(!level)return 'level';
if(level===HEATING_TEMPERATURE_LEVEL&&heatingTemperatureNumber(facts?.requiredTemperatureC)===null)return 'temperature';
return ''
}
function projectHeatingShortLabel(level){const found=HEATING_LEVELS.find(item=>item[0]===level);return found?found[1]:''}
// What the client has told us, in one line ("" when nothing is chosen). Shared by every place that summarises the building.
function projectHeatingText(facts){
const level=projectHeatingLevel(facts);
if(!level)return '';
const label=projectHeatingShortLabel(level);
if(level!==HEATING_TEMPERATURE_LEVEL)return label;
const temperature=heatingTemperatureNumber(facts?.requiredTemperatureC);
return temperature===null?`${label} (set temperature not entered yet)`:`${label} (${temperature}°C)`
}
function projectHeatingSummary(facts){return projectHeatingText(facts)||HEATING_NOT_CHOSEN}
// Whether the saved level suggests the building is not warm enough for people working inside (Not heated, Frost protection only, Kept warm).
function projectHeatingBelowWorkingLevel(facts){return ['not-heated','frost-protection','kept-warm'].includes(projectHeatingLevel(facts))}
function projectHeatingNeedsHseRisk(facts){
const use=String(facts?.buildingUse||facts?.use||'').trim();
return projectHeatingBelowWorkingLevel(facts)&&HEATING_PEOPLE_WORKING_USES.includes(use)
}
// The old temperature condition each level stands for. The energy rules in regs-checker/checker.js read the same words.
function projectTemperatureCondition(facts){
const level=projectHeatingLevel(facts);
if(level==='not-heated'||level==='frost-protection')return 'Ambient storage — unheated';
if(level==='kept-warm'||level==='fully-heated')return 'Ambient working temperature — heated';
if(level===HEATING_TEMPERATURE_LEVEL)return 'Other temperature requirement';
return ''
}
function projectExistingBase(facts){
const value=facts?.base||'';
return ({'Concrete slab':'Concrete slab or concrete hardstanding','Tarmac / asphalt':'Tarmac or asphalt','Hardcore / stone':'Hardcore or stone','Soil / grass':'Soil or grass','Mixed':'Mixed surfaces','Existing foundations':'Not sure','Existing building':'Not sure','Existing building / structure':'Not sure'})[value]||value
}
function projectReuseIntention(facts){
return ({Yes:'Yes — assess it for reuse',No:'No — a new base is planned'})[facts?.intendsToReuseExistingBase]||facts?.intendsToReuseExistingBase||''
}
function projectSiteEvidenceAvailability(facts){return facts?.siteEvidenceAvailability||''}
function projectReuseNeedsEvidenceAnswer(facts){return projectReuseIntention(facts)!=='No — a new base is planned'}
function projectSteelRequirementsComplete(facts){
if(!projectIsSteelFreeStanding(facts))return true;
const condition=projectTemperatureCondition(facts),reuse=projectReuseIntention(facts);
if(!condition||!projectExistingBase(facts)||!reuse)return false;
if(condition==='Other temperature requirement'&&(facts.requiredTemperatureC===undefined||facts.requiredTemperatureC===null||String(facts.requiredTemperatureC).trim()===''||!Number.isFinite(Number(facts.requiredTemperatureC))))return false;
if(projectReuseNeedsEvidenceAnswer(facts)&&!projectSiteEvidenceAvailability(facts))return false;
return true
}
function projectTemperatureSummary(facts){
return projectHeatingText(facts)
}
function stage1SteelEnvelope(facts){
  const condition=projectTemperatureCondition(facts);
  const use=facts.buildingUse||facts.use;
  const useNote={
    'Food production or chilled storage':' Confirm process or product temperature requirements.',
    'Vehicle or plant wash facility':' Check moisture and condensation from the wash process.',
    'Spray room or process enclosure':' Check process and ventilation requirements.',
    'Warehousing and general storage':' Check the goods’ temperature and moisture limits.'
  }[use]||'';
  if(condition==='Other temperature requirement'&&stage1HasValue(facts.requiredTemperatureC)&&Number.isFinite(Number(facts.requiredTemperatureC))){
    if(Number(facts.requiredTemperatureC)<2)return {label:'Get professional support',text:'Below 2°C: specialist controlled-temperature and envelope review is needed.'+useNote};
    return {label:'Needs checking',text:'Check the envelope and temperature control against the specified internal temperature and building use.'+useNote};
  }
  const level=projectHeatingLevel(facts);
  if(level==='kept-warm')return {label:'Needs checking',text:'Low-level heating only, with doors often open. Check the heating and the envelope with your supplier for the intended use.'+useNote};
  if(level==='frost-protection')return {label:'Needs checking',text:'Frost protection only. Check stored goods, pipes and condensation needs before assuming an uninsulated envelope is suitable.'+useNote};
  if(condition==='Ambient working temperature — heated')return {label:'Needs checking',text:'Allow for an insulated envelope at concept stage. Check the heating and insulation requirements for the intended use.'+useNote};
  if(condition==='Ambient storage — unheated')return {label:'Needs checking',text:'Heating is not requested. Check stored goods and condensation needs before assuming an uninsulated envelope is suitable.'+useNote};
  return {label:'Needs checking',text:'Confirm the required internal conditions before selecting an envelope.'+useNote};
}
function stage1SteelSiteObservations(facts){
  const observations=[];
  const surface=projectExistingBase(facts),reuse=projectReuseIntention(facts);
  if(reuse==='No — a new base is planned'){
    observations.push('A new base is planned. Its design and any anchoring still depend on support reactions and site evidence.');
  }else if(surface==='Tarmac or asphalt'){
    observations.push('Tarmac or asphalt records the visible surface. Check the construction below it and any concentrated loads before considering reuse.');
  }else if(surface==='Concrete slab or concrete hardstanding'){
    observations.push('Check slab construction, subbase, support reactions and anchoring before assuming the concrete can be reused.');
  }else if(surface){
    observations.push('The recorded surface does not establish foundation or anchoring suitability. Check the construction below it and the proposed support reactions.');
  }else observations.push('Record the existing surface and whether reuse is intended.');
  if(reuse==='Yes — assess it for reuse')observations.push('Reuse is requested and remains unverified.');
  if(reuse==='Not sure')observations.push('The reuse decision is open. Retain any available site evidence for review.');
  if(facts.level==='No')observations.push('The reported fall may affect the building position, perimeter sealing and water movement.');
  else if(facts.level!=='Yes')observations.push('Site levels are unconfirmed. A visual check does not establish a surveyed level.');
  if(facts.services==='Yes')observations.push('Check the reported drains or services against the footprint and proposed support positions.');
  else if(facts.services!=='No')observations.push('Drain and service locations are unconfirmed.');
  return observations;
}
function stage1SteelSiteMarkup(p){
  const facts=projectFacts(p);
  if(!projectIsSteelFreeStanding(facts))return '';
  return `<section class="stage1-tech-card stage1-site-observations" aria-label="Site observations"><h2>Stage 1 site observations</h2><ul>${stage1SteelSiteObservations(facts).map(item=>`<li>${esc(item)}</li>`).join('')}</ul></section>`;
}
// Base and foundations advice (2026-11-18, the owner). Advice only: Project
// Check does not design the base and gives no costs. Shared by the on-screen
// Stage 1 Free Report and the Stage 1 PDF so the wording stays identical.
const STAGE1_BASE_FOUNDATIONS_HEADING='Base and foundations';
const STAGE1_BASE_FOUNDATIONS_NOTES=[
  'The base or foundations should be designed by a structural engineer or a suitable specialist, using the reaction (support load) documents supplied with the building design. Project Check gives advice only and does not design the base. No costs are given.',
  'Avoid starting groundworks before the building is ordered and its reaction documents are available. If the base is built first, the column loads may need to be spread differently, and the slab or base may have to be redesigned and altered.'
];
function stage1BaseFoundationsMarkup(p){
  if(!projectIsSteelFreeStanding(projectFacts(p)))return '';
  return `<section class="stage1-tech-card stage1-base-foundations" aria-label="Base and foundations"><h2>${esc(STAGE1_BASE_FOUNDATIONS_HEADING)}</h2><ul>${STAGE1_BASE_FOUNDATIONS_NOTES.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></section>`;
}
// Junction with existing building (2026-11-18, the owner). Shared by the on-screen
// Stage 1 Free Report and the Stage 1 PDF so the wording stays identical.
const STAGE1_ADJACENT_JUNCTION_HEADING='Junction with existing building';
const STAGE1_ADJACENT_JUNCTION_NOTES=[
  'Where the new building links to or sits close to an existing building, the junction needs designing to keep water out: flashings at roof and wall junctions, any gap or void between the buildings capped or given a route for water to drain away, and sealed service and cable entries.',
  'This should be agreed with the designer and installer before the building is ordered.'
];
function stage1AdjacentJunctionApplies(p){const facts=projectFacts(p);return projectIsSteelFreeStanding(facts)&&projectAdjacentBuildingNeedsJunction(facts)}
// Permitted development (England) wording, from the saved regs checker record. Never says "no planning needed".
function stage1PermittedDevelopment(p){
  const saved=p.backgroundChecks&&p.backgroundChecks.regsChecker;
  if(typeof describePermittedDevelopment==='function')return describePermittedDevelopment(saved);
  return {status:'unknown',text:"We need more information to confirm what planning your building needs. Get professional support."}
}
// What the regs checker found, for the Stage 1 report and PDF. Returns null when nothing has been run.
// Only approved rules are ever in the saved results. Customer-scope items read "get professional support",
// missing data is listed as need info, and "no potential issues" is only said when nothing is need info.
// Saved regs results from before 29 Dec 2026 can hold a heating need-info line of their own ("Whether the building will be heated or
// cooled"). The heating level prompt covers that gap, so at display time every heating need-info line is dropped from saved results.
// The result itself is untouched (unknown heating stays "need info", never ok) and other missing-info lines are kept.
const REGS_HEATING_LINE_RULES=['L_ENERGY','L_2027_HEATED'];
const REGS_HEATING_HALF_RULES=['L_ROOFLIGHT_U_QUOTE','F_CONDENSATION'];
function regsSavedResults(saved){
  return ((saved&&saved.results)||[]).map(item=>{
    if(!item||item.result!=='need info'||!item.needInfo)return item;
    if(REGS_HEATING_LINE_RULES.includes(item.ruleId))return Object.assign({},item,{needInfo:''});
    if(REGS_HEATING_HALF_RULES.includes(item.ruleId)){
      const text=String(item.needInfo).replace(/,?\s*and whether the building is heated/i,'').replace(/^whether the building is heated,\s*and w/i,'W');
      return Object.assign({},item,{needInfo:/^whether the building is heated$/i.test(text.trim())?'':text})
    }
    return item
  })
}
function stage1RegsFindings(p){
  const saved=p.backgroundChecks&&p.backgroundChecks.regsChecker;
  if(!saved)return null;
  const results=regsSavedResults(saved).filter(item=>item.ruleId!=='PLAN_PD');
  if(!results.length)return null;
  const withSupport=text=>/professional support/i.test(text)?text:text.replace(/[.\s]*$/,'')+' \u2013 get professional support.';
  const problems=results.filter(item=>item.result==='potential problem'&&item.scope!=='customer').map(item=>({ruleId:item.ruleId,text:item.stage1Problem,why:item.stage1WhyItMatters}));
  const support=[...new Set(results.filter(item=>item.scope==='customer'&&(item.result==='note'||item.result==='potential problem')).map(item=>withSupport(item.stage1Note||item.stage1Problem||'')).filter(Boolean))];
  const needInfo=[...new Set(results.filter(item=>item.result==='need info'&&item.needInfo).map(item=>item.needInfo))];
  if(!saved.nation)needInfo.unshift('The site country (set from the postcode in Site Layout)');
  // Rule ids alongside the text, for the Stage 1 report names (12 Dec 2026).
  const supportIds=[...new Set(results.filter(item=>item.scope==='customer'&&(item.result==='note'||item.result==='potential problem')).map(item=>item.ruleId))];
  const needInfoIds=[...new Set(results.filter(item=>item.result==='need info'&&item.needInfo).map(item=>item.ruleId))];
  if(!saved.nation)needInfoIds.unshift('NATION');
  return {problems,support,needInfo,allClear:!problems.length&&!support.length&&!needInfo.length,supportIds,needInfoIds}
}
function stage1RegsCheckerMarkup(p){
  const found=stage1RegsFindings(p);
  if(!found)return '';
  const head='<h2>Potential issues to review</h2>';
  const foot='<p class="meta">Guide only \u2013 confirm with Building Control.</p>';
  const parts=[];
  if(found.problems.length)parts.push(`<ul class="stage1-regs-list">${found.problems.map(item=>`<li><strong>${esc(item.text)}</strong><br>${esc(item.why)}</li>`).join('')}</ul>`);
  if(found.support.length)parts.push(`<h3>Get professional support</h3><ul class="stage1-regs-list stage1-regs-support">${found.support.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`);
  if(found.needInfo.length)parts.push(`<h3>Need info</h3><p>We can't check these yet. Missing:</p><ul class="stage1-regs-list stage1-regs-need">${found.needInfo.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`);
  if(found.allClear)parts.push('<p>No potential issues found from the information given.</p>');
  return `<section class="stage1-tech-card stage1-regs-checker" aria-label="Potential issues to review">${head}${parts.join('')}${foot}</section>`
}
// Regs and planning answers still missing, for the Project Summary. Read from the project facts only.
function stage1RegsMissingInfo(p){
  const facts=projectFacts(p),missing=[];
  if(!facts.regsNation)missing.push('The site country (set from the postcode in Site Layout)');
  if(!stage1SiteBoundaryDrawn(p))missing.push('Your site boundary drawn in Site Layout');
  // 12 Dec 2026: what will be stored, services and the existing building area/height are Stage 2 questions now.
  return missing
}
// Personnel doors come from Building Design (the saved drawing), not the retired Stage 1 question.
function stage1PersonnelDoorsText(p){
  const doors=Array.isArray(p.geometry&&p.geometry.doors)?p.geometry.doors.filter(Boolean):null;
  if(!doors)return 'Not yet set in Building Design';
  const single=doors.filter(door=>stage1SummaryDoorKind(door)==='personnel').length,double=doors.filter(door=>stage1SummaryDoorKind(door)==='double').length;
  return `${single} single${double?`, ${double} double`:''} (from Building Design)`
}
function stage1AdjacentJunctionMarkup(p){
  if(!stage1AdjacentJunctionApplies(p))return '';
  return `<section class="stage1-tech-card stage1-adjacent-junction" aria-label="Junction with existing building"><h2>${esc(STAGE1_ADJACENT_JUNCTION_HEADING)}</h2><ul>${STAGE1_ADJACENT_JUNCTION_NOTES.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></section>`;
}
function stage1SteelEnvelopeMarkup(p){
  const facts=projectFacts(p);
  if(!projectIsSteelFreeStanding(facts))return '';
  const envelope=stage1SteelEnvelope(facts);
  return `<section class="stage1-tech-card stage1-envelope-context" aria-label="Building envelope context"><h2>Building envelope context</h2><p>${esc(stage1KnownValue(p,"use")||"Building use not supplied")} · ${esc(projectTemperatureSummary(facts)||"Temperature conditions not supplied")}</p><p><strong>${esc(envelope.label)}</strong> · ${esc(envelope.text)}</p></section>`;
}
const ROLLER_ACCESS_OPTIONS=['HGV','Van','Forklift','Other'];
// True when the saved roller facts are only a copy of an earlier drawing (written by
// syncFactsFromGeometry via confirmDoors), not something the customer entered. Such a copy
// goes stale when Building Design saves later, so it is never treated as a requirement.
// A customer-entered list (any entry without geometry sources) or an empty list (including a
// genuine 0) is not a copy.
function stage1RollerFactsAreGeometryCopy(facts){
  const list=Array.isArray(facts&&facts.rollerDoors)?facts.rollerDoors.filter(Boolean):[];
  return list.length>0&&list.every(door=>door.widthSource==='geometry'&&door.heightSource==='geometry');
}
function stage1RollerOpeningComparison(p,drawing=p.geometry){
  const facts=projectFacts(p);
  const derived=stage1RollerFactsAreGeometryCopy(facts);
  const requested=!derived&&Array.isArray(facts.rollerDoors)?facts.rollerDoors.filter(Boolean):[];
  let count=!derived&&stage1HasValue(facts.rollerCount)?String(facts.rollerCount):'Not recorded';
  const drawn=Array.isArray(drawing?.doors)?drawing.doors.filter(door=>door?.type==='roller'):null;
  // A count recorded from the saved layout (or missing on a layout saved before that) follows the drawing, so it cannot go stale.
  // A customer-entered count (including an explicit 0) is never replaced.
  let layoutDerived=false;
  if(drawn&&p.buildingDesign&&((!derived&&p.buildingDesign.rollerCountFromLayout)||(count==='Not recorded'&&!derived&&p.buildingDesign.status))){count=String(drawn.length);layoutDerived=true}
  const needsReview=[];
  const comparable=door=>Number(door.width)>0&&Number(door.height)>0&&stage1HasValue(door.access);
  const key=door=>JSON.stringify([Number(door.width),Number(door.height),String(door.access).trim().toLowerCase()]);
  if(count==='Not recorded'&&!derived){
    needsReview.push('The customer vehicle-door count has not been recorded.');
  }else if(requested.length&&requested.some(door=>!comparable(door))){
    needsReview.push('Some saved roller-door requirements are missing a clear size or access type.');
  }
  if(requested.some(door=>door.widthSource==='geometry'||door.heightSource==='geometry')){
    needsReview.push('Some requirement values were previously copied from geometry. Confirm them with the customer.');
  }
  if(drawn&&count!=='Not recorded'&&drawn.length!==Number(count)){
    needsReview.push('The roller-door count differs between the requirements and the drawing.');
  }
  if(drawn?.some(door=>!comparable(door)))needsReview.push('Some drawing roller doors are missing a clear size or access type.');
  if(drawn&&requested.length&&drawn.length===requested.length&&drawn.every(comparable)&&requested.every(comparable)){
    const requestedKeys=requested.map(key).sort(),drawnKeys=drawn.map(key).sort();
    if(requestedKeys.some((value,index)=>value!==drawnKeys[index])){
      needsReview.push('The roller-door clear sizes or access types differ between the requirements and the drawing.');
    }
  }
  return {requested,count,drawn,needsReview,derived,layoutDerived};
}
function stage1RollerOpeningDetails(door){
  const width=Number(door.width)>0?`${door.width} m`:'width not recorded';
  const height=Number(door.height)>0?`${door.height} m`:'height not recorded';
  return `${width} wide × ${height} high · ${door.access||'Access not recorded'}`;
}
// Stage 1 Project Summary door sections: one dropdown per door type, labelled
// as on the Building Design elevations (door.ref: R1, P1, D1…). Selecting a door
// shows one line with its size and access type. Doors come from the saved
// drawing; roller doors fall back to the customer's requirements when no
// drawing has been saved.
function stage1SummaryDoorKind(door){
  if(!door)return null;
  if(door.type==='roller')return 'roller';
  if(door.type==='personnel')return door.subtype==='double'?'double':'personnel';
  if(door.type==='double')return 'double';
  return null;
}
function stage1SummaryDoorSize(door){
  const width=Number(door.width)>0?`${Number(door.width).toFixed(1)} m`:'width not recorded';
  const height=Number(door.height)>0?`${Number(door.height).toFixed(1)} m`:'height not recorded';
  return `${width} × ${height}`;
}
function stage1SummaryDoorLine(door,kind,label){
  const access=kind==='roller'?(door.access||'Access not recorded'):kind==='double'?'Double door':'Personnel door';
  return `${label} · ${stage1SummaryDoorSize(door)} (width × height) · ${access}`;
}
function stage1SummaryDoorSelect(sel){
  const line=sel?.closest('.stage1-door-section')?.querySelector('.stage1-door-line');
  if(line)line.textContent=sel.selectedOptions[0]?.dataset.line||'';
}
function stage1RollerOpeningMarkup(p,drawing=p.geometry){
  if(!projectIsSteelFreeStanding(projectFacts(p)))return '';
  const facts=projectFacts(p);
  const drawn=Array.isArray(drawing?.doors)?drawing.doors.filter(Boolean):null;
  const prefix={roller:'R',personnel:'P',double:'D'};
  const section=(kind,heading,doors)=>{
    const id=`stage1Doors-${kind}`;
    if(!doors.length)return `<section class="stage1-door-section" aria-label="${heading}" data-door-kind="${kind}"><h3>${heading}</h3><p class="meta">No ${heading.toLowerCase()} recorded.</p></section>`;
    const items=doors.map((door,index)=>{const label=String(door.ref||`${prefix[kind]}${index+1}`);return {label,size:stage1SummaryDoorSize(door),line:stage1SummaryDoorLine(door,kind,label)}});
    return `<section class="stage1-door-section" aria-label="${heading}" data-door-kind="${kind}" style="margin-top:12px"><h3><label for="${id}">${heading}</label></h3>
      <select id="${id}" class="stage1-door-select" onchange="stage1SummaryDoorSelect(this)" style="min-width:240px;max-width:100%;padding:8px 10px;border-radius:10px;border:1px solid #c9d6cf;background:#fff">${items.map((item,index)=>`<option value="${index}" data-line="${esc(item.line)}">${esc(item.label)} · ${esc(item.size)}</option>`).join('')}</select>
      <p class="stage1-door-line" aria-live="polite" style="margin:8px 0 0">${esc(items[0].line)}</p></section>`;
  };
  const rollers=drawn?drawn.filter(door=>stage1SummaryDoorKind(door)==='roller'):(Array.isArray(facts.rollerDoors)?facts.rollerDoors.filter(Boolean):[]);
  const personnel=drawn?drawn.filter(door=>stage1SummaryDoorKind(door)==='personnel'):[];
  const doubles=drawn?drawn.filter(door=>stage1SummaryDoorKind(door)==='double'):[];
  return `<div class="stage1-tech-card stage1-door-summary">
    ${section('roller','Roller doors',rollers)}
    ${drawn&&personnel.length?section('personnel','Personnel doors',personnel):''}
    ${drawn&&doubles.length?section('double','Double doors',doubles):''}</div>`;
}
// Free report page (stage1Summary) keeps its original roller-door lists.
function stage1RollerOpeningListMarkup(p,drawing=p.geometry,drawingLabel='Saved drawing'){
  if(!projectIsSteelFreeStanding(projectFacts(p)))return '';
  const {requested,count,drawn,needsReview}=stage1RollerOpeningComparison(p,drawing);
  const list=doors=>doors.length?`<ul>${doors.map((door,index)=>`<li><strong>${esc(door.ref||`Door ${index+1}`)}</strong> · ${esc(stage1RollerOpeningDetails(door))}</li>`).join('')}</ul>`:'';
  return `<section class="stage1-tech-card" aria-label="Roller doors"><h2>Roller doors</h2>
    <h3>Customer requirements · ${esc(count)}</h3>${list(requested)}
    <h3>${esc(drawingLabel)} · ${drawn?.length??'Not recorded'}</h3>${drawn?list(drawn):''}
    ${needsReview.length?`<p><strong>Needs checking</strong></p><ul>${needsReview.map(note=>`<li>${esc(note)}</li>`).join('')}</ul>`:''}</section>`;
}
// ==== Journey redesign (12 Dec 2026) ===========================================================================
// "Your project" (Stage 1, after Project Details and before Site Layout): one page of plain Yes / No / Not sure
// questions, follow-ups only after Yes, then "What do you already have?" and the upload prompts.
// Existing fact keys are reused: heated, base, services, adjacentExistingBuilding, mezzanine, hazardous.
// New keys: buildingDuration, peopleOver60, mezzanineUse, siteInUseDuringBuild, alreadyHave.
const YOUR_PROJECT_YES_NO=[['Yes','Yes'],['No','No'],['Not sure','Not sure']];
const YOUR_PROJECT_LINKS=PROJECT_ADJACENT_BUILDING_OPTIONS[1],YOUR_PROJECT_CLOSE=PROJECT_ADJACENT_BUILDING_OPTIONS[2],YOUR_PROJECT_KIND_UNSURE=PROJECT_ADJACENT_BUILDING_OPTIONS[3];
// Stored values match the existing base answers read by the regs checker (FOUNDATION_BASE).
const YOUR_PROJECT_BASE_OPTIONS=[['Concrete slab','Concrete slab'],['Tarmac / asphalt','Tarmac'],['Hardcore / stone','Hardcore'],['Soil / grass','Soil or grass'],['Existing building / structure','Existing building'],['Mixed','Mixed'],['Not sure','Not sure']];
// Surface answers saved by the old Project Details question load onto the same choices (nothing is lost).
const YOUR_PROJECT_BASE_LEGACY={'Concrete slab or concrete hardstanding':'Concrete slab','Tarmac or asphalt':'Tarmac / asphalt','Hardcore or stone':'Hardcore / stone','Soil or grass':'Soil / grass','Mixed surfaces':'Mixed','Existing building':'Existing building / structure'};
const YOUR_PROJECT_ITEMS=[
  {key:'buildingDuration',label:'How long do you need the building?',options:[['28 days or less','28 days or less (marquees and tents only)'],['Up to 1 year','Up to 1 year'],['Longer than 1 year','Longer than 1 year'],['Permanent','Permanent'],['Not sure','Not sure']]},
  {key:'hazardous',label:'Will anything flammable or hazardous be stored or used inside?'},
  {key:'peopleOver60',label:'Will a lot of people be inside at the busiest time?'},
  // Required choice with five levels and no "Not sure". Temperature-controlled asks for the set temperature (°C, negatives allowed).
  {key:'heatingLevel',label:HEATING_LEVEL_QUESTION,prompt:HEATING_LEVEL_PROMPT,options:HEATING_LEVEL_OPTIONS,followUp:{key:'requiredTemperatureC',label:HEATING_TEMPERATURE_QUESTION,prompt:HEATING_TEMPERATURE_PROMPT,type:'number',required:true,when:HEATING_TEMPERATURE_LEVEL}},
  {key:'mezzanine',label:'Is a mezzanine or upper floor planned?',followUp:{key:'mezzanineUse',label:'What will it be used for?',type:'text'}},
  {key:'adjacentExisting',label:'Will it link to, or sit close to, an existing building?',followUp:{key:'adjacentKind',label:'Does it link to it, or sit close to it?',options:[[YOUR_PROJECT_LINKS,'It links to it'],[YOUR_PROJECT_CLOSE,'It sits close to it'],[YOUR_PROJECT_KIND_UNSURE,'Not sure']]}},
  {key:'base',label:'What is on the area now?',options:YOUR_PROJECT_BASE_OPTIONS},
  {key:'services',label:'Are there any underground services or overhead power lines near where the building will go?'},
  {key:'siteInUseDuringBuild',label:'Will your business keep working on site during the build?'}
];
const YOUR_PROJECT_HAVE=[['planningDecision','Planning decision'],['planningDrawings','Planning drawings'],['civils','Civils quote or drawings'],['buildingQuote','Building quote or supplier drawings'],['buildingControl','Building Control approval'],['none','None yet']];
const YOUR_PROJECT_UPLOADS={planningDecisionNotice:'Planning decision notice',windSnowFigures:"Your supplier's wind and snow figures",planningDecision:'Your planning decision',planningDrawings:'Your planning drawings',civils:'Your civils quote or drawings',buildingQuote:'Your building quote or supplier drawings',buildingControl:'Your Building Control approval',sitePlan:'Site plan or existing drawings',sitePhotos:'Site photos',serviceDrawings:'Service drawings (underground services or power lines)'};
function yourProjectValue(p,key){
  const f=projectFacts(p),adjacent=String(PROJECT_ADJACENT_LEGACY[f.adjacentExistingBuilding]||f.adjacentExistingBuilding||'');
  if(key==='adjacentExisting')return adjacent.startsWith('Yes')?'Yes':adjacent.startsWith('No')?'No':adjacent==='Not sure'?'Not sure':'';
  if(key==='adjacentKind'){const kind=projectAdjacentExistingBuilding(f);return [YOUR_PROJECT_LINKS,YOUR_PROJECT_CLOSE,YOUR_PROJECT_KIND_UNSURE].includes(kind)?kind:''}
  if(key==='heatingLevel')return projectHeatingLevel(f);
  if(key==='base')return YOUR_PROJECT_BASE_LEGACY[f.base]||f.base||'';
  if(key==='mezzanine'||key==='hazardous')return f[key]||(p.stage2&&p.stage2[key])||'';
  return stage1HasValue(f[key])?String(f[key]):'';
}
function yourProjectHave(p){const have=projectFacts(p).alreadyHave;return Array.isArray(have)?have.filter(id=>YOUR_PROJECT_HAVE.some(([key])=>key===id)):[]}
// Labels of the questions still to answer (a follow-up counts only after Yes).
function yourProjectMissing(p){
  const missing=[];
  YOUR_PROJECT_ITEMS.forEach(item=>{
    const value=yourProjectValue(p,item.key);
    if(!value)missing.push(item.label);
    else if(value==='Yes'&&item.followUp&&!item.followUp.type&&!yourProjectValue(p,item.followUp.key))missing.push(item.followUp.label);
    // A required follow-up (the set temperature) must hold a valid number once its parent answer is chosen.
    else if(item.followUp&&item.followUp.required&&value===item.followUp.when&&heatingTemperatureNumber(yourProjectValue(p,item.followUp.key))===null)missing.push(item.followUp.label);
  });
  if(!yourProjectHave(p).length)missing.push('What do you already have?');
  return missing
}
// Clear wording for a missing answer, shown on the save prompt and in the Stage 1 gap lists.
function yourProjectPrompt(label){
  const items=YOUR_PROJECT_ITEMS,found=items.find(item=>item.label===label)||items.map(item=>item.followUp).find(follow=>follow&&follow.label===label);
  return found&&found.prompt||`Please answer: ${label}`
}
// Saves the page's answers into the project facts. answers: {key: value, ..., alreadyHave: [ids]}.
function yourProjectApply(p,answers){
  const f=projectFacts(p),set=(key,value)=>{if(stage1HasValue(value))f[key]=String(value).trim();else delete f[key]};
  ['buildingDuration','hazardous','peopleOver60','mezzanine','services','siteInUseDuringBuild','base'].forEach(key=>{if(key in answers)set(key,answers[key])});
  if('mezzanine' in answers){if(f.mezzanine==='Yes')set('mezzanineUse',answers.mezzanineUse);else delete f.mezzanineUse}
  if('heatingLevel' in answers){
    // The chosen level is the only heating answer. The old temperature condition is removed here, so a stale old value can never
    // override it (an old project maps from that value only while no level is saved). facts.heated follows the level for older readers.
    const level=heatingLevelKnown(answers.heatingLevel)?answers.heatingLevel:'';
    delete f.temperatureCondition;
    if(level){
      f.heatingLevel=level;f.heated=HEATING_LEVELS.find(item=>item[0]===level)[3];
      if(level===HEATING_TEMPERATURE_LEVEL)set('requiredTemperatureC',answers.requiredTemperatureC);else delete f.requiredTemperatureC;
    }else{delete f.heatingLevel;delete f.heated;delete f.requiredTemperatureC}
  }
  if('adjacentExisting' in answers){
    const value=answers.adjacentExisting;
    if(value==='Yes'){if([YOUR_PROJECT_LINKS,YOUR_PROJECT_CLOSE,YOUR_PROJECT_KIND_UNSURE].includes(answers.adjacentKind))f.adjacentExistingBuilding=answers.adjacentKind;else if(!String(f.adjacentExistingBuilding||'').startsWith('Yes'))f.adjacentExistingBuilding='Yes'}
    else if(value==='No')f.adjacentExistingBuilding=PROJECT_ADJACENT_BUILDING_OPTIONS[0];
    else if(value==='Not sure')f.adjacentExistingBuilding='Not sure';
    else delete f.adjacentExistingBuilding;
  }
  if(Array.isArray(answers.alreadyHave)){
    let have=answers.alreadyHave.filter(id=>YOUR_PROJECT_HAVE.some(([key])=>key===id));
    if(have.length>1)have=have.filter(id=>id!=='none');
    if(have.length)f.alreadyHave=have;else delete f.alreadyHave;
  }
}
function yourProjectOptionLabel(item,value){const options=item.options||YOUR_PROJECT_YES_NO,match=options.find(([v])=>v===value);return match?match[1]:value}
// [label, answer] rows for the Project Summary.
function yourProjectAnswerRows(p){
  const rows=[];
  YOUR_PROJECT_ITEMS.forEach(item=>{
    const value=yourProjectValue(p,item.key);
    if(item.key==='heatingLevel'){rows.push([item.label,projectHeatingGap(projectFacts(p))?'':projectHeatingText(projectFacts(p))]);return}
    rows.push([item.label,value?yourProjectOptionLabel(item,value):'']);
    if(value==='Yes'&&item.followUp){const follow=yourProjectValue(p,item.followUp.key);rows.push([item.followUp.label,item.followUp.options?yourProjectOptionLabel(item.followUp,follow):follow])}
  });
  rows.push(['What do you already have?',yourProjectHave(p).map(id=>YOUR_PROJECT_HAVE.find(([key])=>key===id)[1]).join(', ')]);
  return rows
}
function yourProjectSelect(id,options,value,extra=''){
  const known=options.some(([v])=>v===value),list=value&&!known?[[value,value],...options]:options;
  return `<select id="${id}"${extra}><option value="">Choose…</option>${list.map(([v,text])=>`<option value="${esc(v)}"${v===value?' selected':''}>${esc(text)}</option>`).join('')}</select>`
}
// 29 Dec 2026: uploads only happen in Stage 2, so the Stage 1 "Upload what you have" panel is replaced by one line.
function yourProjectUploadPanel(){
  return `<h2>Your documents</h2>${stage1UploadsNoteHTML()}`
}
function yourProjectMarkup(p){
  const field=item=>{
    const value=yourProjectValue(p,item.key),follow=item.followUp;
    let html=`<div class="field your-project-item" data-yp-item="${item.key}"><label for="yp_${item.key}">${esc(item.label)}</label>${yourProjectSelect('yp_'+item.key,item.options||YOUR_PROJECT_YES_NO,value,follow?` data-yp-follow="yp_${follow.key}_wrap" data-yp-when="${esc(follow.when||'Yes')}"`:'')}${item.note?`<p class="field-note">${esc(item.note)}</p>`:''}</div>`;
    if(follow){
      const followValue=yourProjectValue(p,follow.key);
      // Text and number follow-ups show only after the parent answer that asks for them (Yes, or Temperature-controlled).
      const input=follow.type==='text'?`<input id="yp_${follow.key}" type="text" value="${esc(followValue)}">`:follow.type==='number'?`<input id="yp_${follow.key}" type="number" step="any" value="${esc(followValue)}"${follow.required?' required':''}>`:yourProjectSelect('yp_'+follow.key,follow.options,followValue);
      html+=`<div class="field your-project-follow-up" id="yp_${follow.key}_wrap"${value===(follow.when||'Yes')?'':' hidden style="display:none"'}><label for="yp_${follow.key}">${esc(follow.label)}</label>${input}</div>`;
    }
    return html
  };
  const have=yourProjectHave(p);
  return `<main class="container stage1-workspace your-project-page">
${projectJourneyNav(p,"yourProject","stage1Workspace")}
<section class="stage1-technical-header"><div><div class="eyebrow">Stage 1 · Your project</div><h1>Your project</h1><p>A few plain questions about your building and site. Where a question offers Not sure, choose it if you do not know. The heating question needs a choice from its list.</p></div></section>
<section class="stage1-tech-card your-project-questions" aria-label="Your project questions"><div class="profile-form">${YOUR_PROJECT_ITEMS.map(field).join('')}</div></section>
<section class="stage1-tech-card your-project-have" aria-labelledby="ypHaveTitle"><h2 id="ypHaveTitle">What do you already have?</h2><p class="meta">Tick all that apply.</p><div class="your-project-have-list" style="display:grid;gap:4px">${YOUR_PROJECT_HAVE.map(([id,text])=>`<label class="your-project-tick" style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" name="yp_have" value="${id}"${have.includes(id)?' checked':''} style="width:20px;height:20px;flex:none"> ${esc(text)}</label>`).join('')}</div></section>
<section class="stage1-tech-card your-project-uploads" id="ypUploads" aria-label="Your documents">${yourProjectUploadPanel()}</section>
<section class="stage1-workspace-action"><div><div class="eyebrow">Next</div><h2>Site Layout</h2><p>Place your building and draw your site boundary on the map.</p></div><button type="button" class="btn green" id="ypSave">Save and continue to Site Layout</button></section>
</main>`
}
function yourProjectCollect(root){
  const answers={},value=id=>{const el=root.querySelector('#'+id);return el?String(el.value||'').trim():''};
  YOUR_PROJECT_ITEMS.forEach(item=>{answers[item.key]=value('yp_'+item.key);if(item.followUp)answers[item.followUp.key]=answers[item.key]===(item.followUp.when||'Yes')?value('yp_'+item.followUp.key):''});
  answers.alreadyHave=[...root.querySelectorAll('input[name="yp_have"]:checked')].map(box=>box.value);
  return answers
}
function yourProjectRerunChecks(p){if(p.backgroundChecks&&p.backgroundChecks.regsChecker&&typeof runRegsChecker==='function')runRegsChecker(p)}
function yourProject(id){
  if(!requireUser())return;const p=getP(id);if(!p)return route('dashboard');
  document.body.dataset.page='yourProject';
  app.innerHTML=yourProjectMarkup(p);
  const root=app;
  root.querySelectorAll('[data-yp-follow]').forEach(select=>select.addEventListener('change',()=>{const wrap=root.querySelector('#'+select.dataset.ypFollow);if(!wrap)return;const show=select.value===(select.dataset.ypWhen||'Yes');wrap.hidden=!show;wrap.style.display=show?'':'none';if(!show)wrap.querySelectorAll('select,input').forEach(el=>{el.value=''})}));
  const ticks=[...root.querySelectorAll('input[name="yp_have"]')];
  ticks.forEach(box=>box.addEventListener('change',()=>{
    if(box.checked&&box.value==='none')ticks.forEach(other=>{if(other!==box)other.checked=false});
    else if(box.checked)ticks.forEach(other=>{if(other.value==='none')other.checked=false});
  }));
  root.querySelector('#ypSave').onclick=()=>{
    yourProjectApply(p,yourProjectCollect(root));
    const missing=yourProjectMissing(p);
    if(missing.length){save();return alert(yourProjectPrompt(missing[0]))}
    p.history.push({at:now(),text:'Your project answers saved'});
    yourProjectRerunChecks(p);save();route('siteLayout',id)
  };
}

// ---- Stage 1 report: risk names only (12 Dec 2026) ----------------------------------------------------------------
// Built from the existing findings (runStage1Risks p.risks1, stage1RegsFindings, stage1PermittedDevelopment) plus the
// Your project answers. Names only: no figures, distances, sources, explanations or solutions. Stage 2 has the detail.
const STAGE1_REPORT_GROUPS=[['planning','Your planning risks'],['fire','Your fire risks'],['regs','Your building regulations risks'],['groundworks','Your groundworks risks'],['hs','Your health and safety duties'],['notMatching','Not matching'],['needInfo','Need info']];
const STAGE1_UNREAD_TEXT='Need info – your uploaded drawings could not be checked against your answers.';
const STAGE1_BOUNDARY_FAULT_LINE='Fire spread to the boundary';
const STAGE1_BOUNDARY_FIRE_RULES=['B_BOUNDARY','B_BOUNDARY_1M'];
const STAGE1_GET_SUPPORT='Get professional support';
// Findings that are not risks, so they are never listed on the Stage 1 report or PDF.
const STAGE1_NOT_RISKS=['BR_SCHED2_EXEMPT'];
// Energy rules are only a risk when the client said the building will be heated.
const STAGE1_ENERGY_RULES=['L_ENERGY','L_2027_HEATED','L_ROOFLIGHT_U_QUOTE'];
const STAGE1_WIND_SNOW_LINE='Wind and snow loads – suppliers may price to different wind, snow drift, roller-door rating or column-reaction assumptions';
// Stage 1 names risks only. Anything that looks like a Stage 2 figure, Part letter, acronym or exit position is dropped before it can reach the report or PDF.
const STAGE1_FORBIDDEN=/\bFE\d\b|\d\s*m\/s\b|kN\/m|snow zone|\bPart [A-Z]\b|\bADB\b|\bCDM\b|\bRAMS\b|\bEurocode\b|\b1991\b|\bNational Annex(?:es)?\b|\bUse Class\b|\b(?:8|13) weeks\b/i;
// Locked Stage 2 previews shown under each flagged group. Plain UK English, no solutions.
const STAGE1_LOCKS={
planning:'Stage 2 unlocks your local planning check and likely planning conditions. It runs once your Site Layout and Building Design are confirmed.',
fire:'Stage 2 unlocks which walls need fire protection near a boundary, and what the exit rules mean for your building. Items that sit with you or your professionals are marked "Get professional support".',
regs:'Stage 2 unlocks the Building Control start rules for your UK nation, fire-wall and roof checks, and energy, exit and mezzanine guidance.',
groundworks:'Stage 2 unlocks what each groundworks risk means for your base and drains, and what to do about it.',
hs:'Stage 2 unlocks your client duties checklist for your nation (Great Britain and Northern Ireland), the list of information to gather before work starts, guidance on overhead lines and buried services, who needs appointing when more than one trade is on site, the construction phase plan before work starts, and the health and safety file at handover.',
needInfo:'Stage 1 flags what is missing and anything that does not match, and never gives an all-clear on a file it has not read. Stage 2 unlocks full readings of your drawing, supplier quote and decision notice.',
notMatching:'Stage 1 flags what does not match and never gives an all-clear on a file it has not read. Stage 2 unlocks full readings of your drawing, supplier quote and decision notice.'
};
const STAGE1_ITEM_LOCKS={[STAGE1_WIND_SNOW_LINE]:'Stage 2 unlocks a Wind & Snow supplier tender checklist, side-by-side quote load check, and column-reactions handover check, to UK wind and snow standards.'};
const STAGE1_DECIDE_TEXT='Stage 2 shows what each risk means for your project, what to do about it and who can help.';
// ruleId -> [group, short name]. Customer-scope items add "Get professional support".
const STAGE1_RISK_NAMES={
  B_HEIGHT_10M:['fire','Building height and fire'],B_RIDGE_18M:['fire','Building height and external walls'],
  B_FIRE_ACCESS_11M:['fire','Fire engine access'],B_TRAVEL:['fire','Distance to fire exits'],B_EXITS:['fire','Number of fire exits'],
  B_ROOFLIGHTS:['fire','Rooflights near a boundary or fire wall'],A_FRAME_BOUNDARY:['regs','Frame and foundations near the boundary'],
  L_ENERGY:['regs','Energy rules'],L_2027_HEATED:['regs','Energy rules'],
  M_ACCESS:['regs','Accessible access'],F_CONDENSATION:['regs','Condensation'],H_DRAINAGE_QUOTE:['groundworks','Surface water drainage'],
  FOUNDATION_BASE:['groundworks','Base and foundations'],SITE_LEVELS:['groundworks','Site levels'],PROGRAMME:['planning','Programme'],
  REUSE_SURFACE:['groundworks','Reusing the existing surface'],LOW_TEMPERATURE:['regs','Low temperature building'],
  B_BOUNDARY:['needInfo','Site boundary on every side'],B_BOUNDARY_1M:['needInfo','Site boundary on every side'],B_BOUNDARY_FIRERATED_QUOTE:['needInfo','Site boundary on every side'],
  NATION:['regs','Site country']
};
function stage1RuleScope(ruleId){const rules=(typeof window!=='undefined'&&window.PC_REGS_RULES&&window.PC_REGS_RULES.rules)||[];const rule=rules.find(r=>r.id===ruleId);return rule?rule.scope||'':''}
// Major-size footprint (m², length x width) at which public consultation applies before applying. England never.
const PLANNING_MAJOR_FOOTPRINT_M2={'Wales':1000,'Scotland':10000,'Northern Ireland':5000};
// Major-size site area (m²): Wales 1 ha, Northern Ireland 1 ha, Scotland 2 ha. England has no pre-application consultation requirement.
const PLANNING_MAJOR_SITE_AREA_M2={'Wales':10000,'Scotland':20000,'Northern Ireland':10000};
// Site area from the closed site boundary (stored as facts.siteAreaM2, or worked out from facts.relevantBoundaries). Stage 2 only, never shown in Stage 1.
function projectSiteAreaM2(p){return typeof siteAreaM2FromFacts==='function'?siteAreaM2FromFacts(projectFacts(p)):0}
function planningProjectNation(p){
  if(projectIsNorthernIreland(p))return 'Northern Ireland';
  const saved=p.backgroundChecks&&p.backgroundChecks.regsChecker;
  return (saved&&saved.nation)||projectFacts(p).regsNation||''
}
function stage1PlanningConsultationLikely(p){
  const nation=planningProjectNation(p),limit=PLANNING_MAJOR_FOOTPRINT_M2[nation];if(!limit)return false;
  const f=projectFacts(p),length=Number(f.length),width=Number(f.width);
  if(stage1HasValue(f.length)&&stage1HasValue(f.width)&&Number.isFinite(length)&&Number.isFinite(width)&&length>0&&width>0&&length*width>=limit)return true;
  const areaLimit=PLANNING_MAJOR_SITE_AREA_M2[nation],area=projectSiteAreaM2(p);
  return Boolean(areaLimit)&&area>=areaLimit
}
const STAGE1_CONDITIONS_LINE='Confirmed planning conditions on your permission';
// Name only: true when an uploaded decision notice produced planning conditions. The conditions stay in Stage 2.
function stage1HasUploadedConditions(p){
  const names=new Set((p.evidence||[]).filter(e=>e&&(e.uploadFor==='planningDecisionNotice'||e.uploadFor==='planningDecision')).map(e=>e.name));
  return (Array.isArray(p.planningRequirements)?p.planningRequirements:[]).some(r=>r&&Array.isArray(r.types)&&r.types.includes('PLANNING_CONDITION')&&String(r.requirement_text||'').trim()&&names.has(r.source_file))
}
function stage1RiskGroups(p){
  const groups={};STAGE1_REPORT_GROUPS.forEach(([key])=>groups[key]=[]);
  const add=(group,name)=>{if(name&&!STAGE1_FORBIDDEN.test(name)&&!groups[group].includes(name))groups[group].push(name)};
  const named=(ruleId,customer)=>{const n=STAGE1_RISK_NAMES[ruleId];if(!n)return null;return [n[0],customer?`${n[1]} – ${STAGE1_GET_SUPPORT}`:n[1]]};
  const f=projectFacts(p),answer=key=>yourProjectValue(p,key);
  // Planning: Stage 1 never says no planning is needed, so every status reads the same.
  add('planning','Planning – probably needed');
  add('planning','Your planning timescale');
  add('planning','Planning conditions before you start');
  if(stage1PlanningConsultationLikely(p))add('planning','Extra public consultation may be needed before you apply');
  {const siteChecks=stage1SiteCheckNames(p);siteChecks.flagged.forEach(name=>add('planning',name));if(siteChecks.history)add('planning',SITE_CHECKS_HISTORY_LINE);if(siteChecks.refusals)add('planning','Nearby council refusals');if(siteChecks.needInfo)add('needInfo',SITE_CHECKS_NEED_INFO_LINE)}
  if(answer('buildingDuration')==='Not sure')add('needInfo','How long you need the building');
  // Answer checks and legacy Stage 1 risks (p.risks1).
  (p.risks1||[]).forEach(risk=>{if(!risk.ruleId||risk.ruleId==='NONE'||STAGE1_NOT_RISKS.includes(risk.ruleId))return;if(STAGE1_ENERGY_RULES.includes(risk.ruleId)&&!['kept-warm','fully-heated',HEATING_TEMPERATURE_LEVEL].includes(answer('heatingLevel')))return;const n=named(risk.ruleId,stage1RuleScope(risk.ruleId)==='customer'||risk.ruleId==='LOW_TEMPERATURE');if(n)add(n[0],n[1])});
  // Regs checker findings.
  const found=stage1RegsFindings(p);
  if(found){
    found.problems.forEach(item=>{
      if(STAGE1_NOT_RISKS.includes(item.ruleId))return;
      if(STAGE1_BOUNDARY_FIRE_RULES.includes(item.ruleId))return add('fire',STAGE1_BOUNDARY_FAULT_LINE);
      const n=named(item.ruleId,false);if(n)add(n[0]==='needInfo'?'fire':n[0],n[1]);else add('regs','Potential building issue');
    });
    (found.supportIds||[]).filter(ruleId=>!STAGE1_NOT_RISKS.includes(ruleId)).forEach(ruleId=>{const n=named(ruleId,true);if(n)add(n[0],n[1])});
    (found.needInfoIds||[]).filter(ruleId=>!STAGE1_NOT_RISKS.includes(ruleId)).forEach(ruleId=>{const n=STAGE1_RISK_NAMES[ruleId];add('needInfo',n?n[1]:'Building checks')});
  }
  // Your project answers.
  const yes=key=>answer(key)==='Yes',unsure=key=>answer(key)==='Not sure';
  if(yes('hazardous'))add('fire','Flammable or hazardous materials inside');else if(unsure('hazardous'))add('needInfo','Flammable or hazardous materials');
  if(yes('peopleOver60'))add('fire','A lot of people inside');else if(unsure('peopleOver60'))add('needInfo','How many people will be inside');
  {const heatingGap=projectHeatingGap(f);if(heatingGap==='level')add('needInfo','How the building will be heated');else if(heatingGap==='temperature')add('needInfo','The set temperature of the building')}
  // Wind and snow: the commercial risk is named only. No wind speed, snow zone or load figure is ever shown in Stage 1.
  add('regs',STAGE1_WIND_SNOW_LINE);
  if(yes('mezzanine'))add('regs',`Mezzanine or upper floor – ${STAGE1_GET_SUPPORT}`);else if(unsure('mezzanine'))add('needInfo','Mezzanine or upper floor');
  if(yes('adjacentExisting'))add('regs','Link to or close to an existing building');else if(unsure('adjacentExisting'))add('needInfo','Link to or close to an existing building');
  if(yes('services'))add('groundworks','Underground services or power lines');else if(unsure('services'))add('needInfo','Underground services or power lines');
  // Health and safety: every commercial client has duties.
  add('hs','Your health and safety duties as the client');
  // Risk only: people work inside a building that is not heated to a working level (no product or panel advice in Stage 1).
  if(projectHeatingNeedsHseRisk(f))add('hs',HEATING_HSE_RISK_LINE);
  if(yes('services'))add('hs','Site services and overhead lines');
  if(yes('siteInUseDuringBuild'))add('hs','Keeping your site safe while you keep working');else if(unsure('siteInUseDuringBuild'))add('needInfo','Whether your business keeps working on site');
  // 29 Dec 2026: uploads only happen in Stage 2, so the Stage 1 report no longer depends on uploaded files
  // (uploaded conditions, "Not matching" against documents, unreadable files). Those are shown in Stage 2.
  return groups
}
// "Stage 1 complete" only when nothing is still needed; otherwise "Stage 1 – still needed".
function stage1ReportStatus(p){const groups=stage1RiskGroups(p);return stage1Progress(p).percent<100||groups.needInfo.filter(name=>name!==SITE_CHECKS_NEED_INFO_LINE).length||groups.notMatching.length?'Stage 1 – still needed · Free report':'Stage 1 complete · Free report'}
// The Stage 1 report as lines, shared by the report page and the PDF so they say exactly the same.
function stage1ReportLines(p){
  const f=projectFacts(p),ridge=projectRidgeHeight(p),lines=[];
  const size=value=>stage1HasValue(value)?`${value} m`:'Not added';
  lines.push({kind:'heading',text:'Your building'});
  [['Width',size(f.width)],['Length',size(f.length)],['Eaves height',size(f.height)],['Roof pitch',`${projectRoofPitch(p)}°`],['Calculated ridge height',ridge===null?'Not calculated':`${ridge.toFixed(2)} m`],['Heating',projectHeatingSummary(f)]].forEach(([label,value])=>lines.push({kind:'fact',text:`${label}: ${value}`}));
  const groups=stage1RiskGroups(p);
  STAGE1_REPORT_GROUPS.forEach(([key,title])=>{
    lines.push({kind:'heading',text:title,key});
    if(groups[key].length)groups[key].forEach(name=>lines.push({kind:'risk',text:name,lock:STAGE1_ITEM_LOCKS[name]||''}));
    else lines.push({kind:'none',text:'None from your answers.'});
  });
  lines.push({kind:'heading',text:'What next'});
  lines.push({kind:'decide',text:STAGE1_DECIDE_TEXT});
  // PDF only (the report page stops at "What next"): the cost warning and a clean next-step note.
  lines.push({kind:'fact',text:'Hidden costs: In our experience, other costs can add up to 30% to the combined cost of the building and its base, and hold a project up for six months. Treat any budget figure as a starting point.'});
  lines.push({kind:'fact',text:'Next step: Stage 2 is £150 a month ex VAT, with no contract. It is guidance only, not professional advice. Professionals and councils charge their own fees.'});
  return lines
}
const STAGE1_LOCK_ICON='<svg class="s1-lock-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 1a3.5 3.5 0 0 0-3.5 3.5V6H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 5H6V4.5a2 2 0 1 1 4 0V6Z"/></svg>';
function stage1LockMarkup(text){return `<div class="s1-lock" role="note"><span class="s1-lock-badge">${STAGE1_LOCK_ICON}<span>Locked<span class="sr-only"> in Stage 1</span> · Stage 2</span></span><p>${esc(text)}</p></div>`}
// Report page groups (the "What next" lines are the DECIDE block on the page). A locked Stage 2 preview sits under every group with something flagged.
function stage1ReportMarkup(p){
  let html='',key='',flagged=false;
  const close=()=>{if(!html)return;html+='</ul>'+(flagged&&STAGE1_LOCKS[key]?stage1LockMarkup(STAGE1_LOCKS[key]):'')+'</section>'};
  for(const line of stage1ReportLines(p)){
    if(line.kind==='heading'&&line.text==='What next')break;
    if(line.kind==='heading'){close();key=line.key||'';flagged=false;html+=`<section class="card stage1-report-group" style="margin-top:18px"><h3>${esc(line.text)}</h3><ul class="stage1-report-list">`}
    else{if(line.kind==='risk')flagged=true;html+=`<li class="stage1-report-${line.kind}">${esc(line.text)}${line.lock?stage1LockMarkup(line.lock):''}</li>`}
  }
  close();
  return html
}
// What the free report gives you against what Stage 2 unlocks. Two columns on a laptop, stacked on a phone.
function stage1CompareMarkup(){
  const free=['A rough budget estimate for your building project','Risk names across planning, fire, building regulations, groundworks, wind and snow, and your health and safety duties as the client','What is missing, and anything that does not match','Optional rough budget building quotes (building only, subject to planning and Stage 2)','A clean PDF for your board'];
  const paid=['Full guidance for each risk named here','Site constraints and nearby council refusals','Your local planning check and likely planning conditions','Building Control start rules for your nation, and fire wall checks','A Wind & Snow supplier tender checklist and side-by-side quote load check','Drawing, supplier quote and decision-notice readings','Your client health and safety duties checklist'];
  const list=(items,cls)=>`<ul class="s1-compare-list ${cls}">${items.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`;
  return `<section class="card s1-compare" style="margin-top:18px" aria-labelledby="s1CompareH"><h2 id="s1CompareH">What you have now, and what Stage 2 unlocks</h2><div class="s1-compare-grid"><div class="s1-compare-col"><span class="pill">Stage 1 · Free</span><h3>What you have</h3>${list(free,'is-have')}</div><div class="s1-compare-col s1-compare-paid"><span class="pill blue">Stage 2 · £150 a month ex VAT</span><h3>What Stage 2 unlocks</h3>${list(paid,'is-locked')}</div></div></section>`
}
// End of Stage 1: three clear options. The call option only shows once enquiries are switched on, so there are no dead ends.
function stage1OptionsMarkup(p){
  const id=esc(p.id),groups=stage1RiskGroups(p);
  const flagged=['planning','fire','regs','groundworks','hs'].reduce((n,k)=>n+groups[k].length,0);
  const tied=flagged?`Stage 2 turns the ${flagged} risks named above into guidance for your project.`:'Stage 2 turns the risks named above into guidance for your project.';
  const consult=CONTACT_ENQUIRIES_ON?`<article class="s1-option"><h3>Talk it through</h3><p>Book a free 10-minute consultation.</p><div class="actions"><button type="button" class="btn secondary" data-route="contact">Book a free 10-minute consultation</button></div></article>`:'';
  return `<section class="card stage1-decide s1-options" style="margin-top:18px" aria-labelledby="s1NextH"><div class="eyebrow">Decide</div><h2 id="s1NextH">What next</h2><p>${esc(STAGE1_DECIDE_TEXT)}</p>${stage2PlanNoteHTML(p.id)}<div class="s1-option-grid"><article class="s1-option"><span class="pill">Option 1</span><h3>Board sign-off pack</h3><p>Download a clean Stage 1 summary to share with your finance director or board. It names your risks and the missing information. It does not give Stage 2 answers.</p><div class="actions"><button type="button" class="btn secondary" onclick="downloadReport('${id}','s1')">Download Stage 1 PDF</button></div></article>${!stage2ComingSoon(stage2AccessCached()&&stage2AccessCached().result)?`<article class="s1-option s1-option-primary"><span class="pill blue">Option 2</span><h3>Unlock Stage 2</h3><p>${esc(tied)}</p><p class="s1-price"><strong>£150 a month</strong> <span class="meta">ex VAT</span></p><ul class="s1-terms"><li>No contract. Cancel any month.</li><li>1 free freeze, up to 6 months (read-only)</li><li>One project per account</li><li>Guidance only, not professional advice. Professionals and councils charge their own fees.</li></ul><div class="actions"><button type="button" class="btn green" onclick="unlockStage2('${id}',this)">Unlock Stage 2 – £150 a month ex VAT</button></div></article>`:`<article class="s1-option s1-option-coming-soon"><span class="pill blue">Option 2 · Coming soon</span><h3>Stage 2</h3><p>${esc(STAGE2_COMING_SOON_MESSAGE)}</p></article>`}${consult}</div></section>`
}

// ---- Stage 1 free budget quotes (17 Dec 2026) --------------------------------------------------------------------------------
// Built only from saved project details. Postcode area only; no name, company, project name, address or colours.
function budgetQuoteDetails(p){
  const f=projectFacts(p),NA='Not added',has=stage1HasValue,size=v=>has(v)&&Number(v)>0?`${Number(v)} m`:NA;
  const pitchSaved=has(f.roofPitch)&&Number.isFinite(Number(f.roofPitch)),ridge=pitchSaved?projectRidgeHeight(p):null;
  const drawn=Array.isArray(p.geometry&&p.geometry.doors)?p.geometry.doors.filter(Boolean):null;
  let rollers=NA;
  const rollerList=drawn?drawn.filter(d=>stage1SummaryDoorKind(d)==='roller'):(Array.isArray(f.rollerDoors)?f.rollerDoors.filter(Boolean):[]);
  if(rollerList.length)rollers=`${rollerList.length}: ${rollerList.map(d=>`${Number(d.width)>0?d.width:'?'} m wide × ${Number(d.height)>0?d.height:'?'} m high`).join('; ')}`;
  else if(drawn||String(f.rollerCount)==='0')rollers='None';
  const personnel=drawn?String(drawn.filter(d=>['personnel','double'].includes(stage1SummaryDoorKind(d))).length):NA;
  const heating=projectHeatingGap(f)?'':projectHeatingText(f),mez=yourProjectValue(p,'mezzanine'),base=yourProjectValue(p,'base');
  const pc=String(p.postcode||extractProjectPostcode(p.address)||'').toUpperCase().replace(/\s+/g,'').match(/^([A-Z]{1,2}\d[A-Z\d]?)(\d)[A-Z]{2}$/);
  return {
    'Width':size(f.width),'Length':size(f.length),'Eaves height':size(f.height),
    'Roof pitch':pitchSaved?`${Number(f.roofPitch)}°`:NA,
    'Calculated ridge height':ridge===null?NA:`${ridge.toFixed(2)} m`,
    'Roller doors':rollers,'Personnel doors':personnel,
    'Heating':heating||NA,
    'On the area now':has(base)?base:NA,
    'Mezzanine':mez==='Yes'||mez==='No'?mez:NA,
    'Postcode area':pc?`${pc[1]} ${pc[2]}`:NA
  }
}
function budgetQuoteCardMarkup(p){
  const sent=p.budgetQuoteRequest,id=esc(p.id);
  const warn=`<ul class="budget-quote-warnings"><li>Budget quotes are for the building only (frame, cladding, doors and erection). They do not include the base, groundworks or civils.</li><li>In our experience other costs add around 30% on top of the building and groundworks.</li><li>Prices from suppliers are shown ex VAT.</li></ul>`;
  const head=`<div class="eyebrow">Optional · Free</div><h2>Rough budget quotes for your building</h2><p>We ask three suitable building suppliers to give you a rough budget quote for the building you designed. This is the building envelope only, subject to planning and Stage 2, and it is free to request.</p>`;
  const rows=obj=>`<dl class="budget-quote-list">${Object.entries(obj).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  if(sent)return `<section class="card budget-quote-card" style="margin-top:18px">${head}${warn}<div class="banner green" role="status"><b>We have your request — we will be in touch about your three budget quotes.</b><div class="meta">${esc(new Date(sent.at).toLocaleDateString('en-GB'))}</div></div><p id="budgetQuoteSyncNote" class="meta" role="status" aria-live="polite"></p></section>`;
  const details=budgetQuoteDetails(p),missing=Object.entries(details).filter(([,v])=>v==='Not added').map(([k])=>k);
  const projectKeys=['On the area now','Heating','Mezzanine','Postcode area'];
  const needProject=missing.some(k=>projectKeys.includes(k)&&k!=='Postcode area'),needDesign=missing.some(k=>!projectKeys.includes(k)),needDetails=missing.includes('Postcode area');
  const fix=missing.length?`<p class="budget-quote-missing"><b>Add the missing details in your project first</b></p><div class="actions">${needProject?`<button type="button" class="btn secondary" onclick="route('yourProject','${id}')">Open Your project</button>`:''}${needDesign?`<button type="button" class="btn secondary" onclick="route('buildingLayout','${id}')">Open Building Design</button>`:''}${needDetails?`<button type="button" class="btn secondary" onclick="route('projectSettings','${id}')">Open project details</button>`:''}</div>`:'';
  return `<section class="card budget-quote-card" style="margin-top:18px">${head}<h3>What we send</h3>${rows(details)}<p class="meta">Colours are not included. We do not send your name, company, project name or address.</p>${warn}${fix}<div class="actions"><button type="button" class="btn green" ${missing.length?'disabled':''} onclick="confirmBudgetQuotes('${id}')">Request 3 free budget quotes</button></div></section>`
}
const BUDGET_QUOTE_SYNC_NOTE='Your request is saved on this device, but we could not save it to your account yet. Please check your connection and sign in again if asked. It will be sent again the next time you save.';
// Shows exactly what will be shared and only sends the request once the customer confirms. Never lists a name, company or address.
function confirmBudgetQuotes(id){
  const p=getP(id);if(!p||p.budgetQuoteRequest||document.querySelector('#budgetQuoteConfirm'))return;
  const details=budgetQuoteDetails(p);if(Object.values(details).includes('Not added'))return;
  const opener=document.activeElement,overflow=document.body.style.overflow;
  const d=document.createElement('div');d.className='modal';d.id='budgetQuoteConfirm';
  d.innerHTML=`<div class="card" role="dialog" aria-modal="true" aria-labelledby="bqConfirmH" aria-describedby="bqConfirmP"><h2 id="bqConfirmH">Share these details with three suppliers?</h2><p id="bqConfirmP">We will send only the details below to three suitable building suppliers so they can give you a rough budget quote.</p><dl class="budget-quote-list">${Object.entries(details).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="meta"><b>Not shared:</b> your name, company, project name or address. Only the postcode area above is sent.</p><div class="actions"><button type="button" class="btn secondary" id="bqCancel">Cancel</button><button type="button" class="btn green" id="bqConfirm">Yes, request 3 quotes</button></div></div>`;
  const close=()=>{document.body.style.overflow=overflow;d.remove();document.removeEventListener('keydown',onKey);if(opener&&opener.isConnected)opener.focus()};
  const onKey=e=>{if(e.key==='Escape')close();else if(e.key==='Tab'){const items=[...d.querySelectorAll('button')];const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}};
  document.body.style.overflow='hidden';document.body.appendChild(d);document.addEventListener('keydown',onKey);
  d.addEventListener('click',e=>{if(e.target===d)close()});
  d.querySelector('#bqCancel').onclick=close;
  d.querySelector('#bqConfirm').onclick=async()=>{d.querySelector('#bqConfirm').disabled=true;close();await requestBudgetQuotes(id)};
  d.querySelector('#bqConfirm').focus();
}
async function requestBudgetQuotes(id){
  const p=getP(id);if(!p||p.budgetQuoteRequest)return;
  const details=budgetQuoteDetails(p);if(Object.values(details).includes('Not added'))return;
  p.budgetQuoteRequest={at:now(),count:3,stage:'Stage 1',status:'Requested',details};
  p.history.push({at:now(),text:'Requested three free budget quotes (Stage 1)'});
  const result=await save();stage1Summary(id);
  if(result&&result.enabled&&result.synced!==true){const note=document.getElementById('budgetQuoteSyncNote');if(note)note.textContent=BUDGET_QUOTE_SYNC_NOTE}
}
function budgetQuoteNoteLine(p){return p.budgetQuoteRequest?`<p class="meta budget-quote-recorded">Budget quote request from Stage 1 recorded ${esc(new Date(p.budgetQuoteRequest.at).toLocaleDateString('en-GB'))}.</p>`:''}

// ---- Stage 2 summary sections (12 Dec 2026) -------------------------------------------------------------------------
// Plain-words names for the sources (England only: the code holds no source names for the other nations).
function stage2SourceText(rule){
  // The plain-word label from rules.json (clientSourceLabel). England only: no source is shown for the other nations.
  const info=rule&&typeof rule==='object'?rule:{};
  return info.clientSourceLabel||''
}
function stage2RuleInfo(ruleId){const rules=(typeof window!=='undefined'&&window.PC_REGS_RULES&&window.PC_REGS_RULES.rules)||[];return rules.find(r=>r.id===ruleId)||{}}
// Stage 2 solution text per risk (stage2-content.js). Which sections apply comes from the saved regs results, the Stage 1 risks and the Stage 2 answers.
const STAGE2_SOLUTION_RULES={fireBoundary:['B_BOUNDARY','B_BOUNDARY_1M','B_HEIGHT_10M','A_FRAME_BOUNDARY','B_BOUNDARY_FIRERATED_QUOTE','B_ROOFLIGHTS'],fireExits:['B_EXITS','B_TRAVEL','B_DOORS_QUOTE'],energy:['L_ENERGY','L_2027_HEATED','L_ROOFLIGHT_U_QUOTE'],slabBase:['FOUNDATION_BASE'],drainage:['H_DRAINAGE_QUOTE']};
// Energy "what to do" follows the client's saved heated answer (Your project page); the stage2-content.js todo stays as the fallback.
function stage2EnergyTodo(p,fallback){
  let facts;try{facts=projectFacts(p)}catch(e){return fallback}
  if(!facts||typeof facts!=='object')return fallback;
  const level=projectHeatingLevel(facts);
  if(level==='fully-heated'||level===HEATING_TEMPERATURE_LEVEL){
    const set=level===HEATING_TEMPERATURE_LEVEL&&heatingTemperatureNumber(facts.requiredTemperatureC)!==null?` (${heatingTemperatureNumber(facts.requiredTemperatureC)}°C)`:'';
    return `You told us the building will be ${level==='fully-heated'?'fully heated':`temperature-controlled${set}`}, so ask your supplier to quote an insulated envelope (walls, roof, doors and rooflights) to the energy rules that apply on your Building Control application date.`
  }
  if(level==='kept-warm')return 'You told us the building will be kept warm with low-level heating and doors often open. Note this for your supplier, who decides the envelope. If fixed heating is added, the energy rules apply on your Building Control application date.';
  if(level==='frost-protection')return 'You told us the building has frost protection only (low-level heating). Non-insulated roller doors are normally fine, but tell your supplier about the frost protection. If fixed heating or cooling is added later, the energy rules will apply.';
  if(level==='not-heated')return 'You told us the building will not be heated, so the roller doors can be non-insulated. If fixed heating or cooling is added later, the energy rules will apply, so tell your supplier now if that might happen.';
  return 'Need info: tell us on the Your project page how the building will be heated, and we will show what applies.'
}
// Not heated buildings are exempt from the energy rules (Building Regulations 2010 reg 21(2)(b)), so no energy item is shown.
// Frost protection only is also exempt, but its short note about telling the supplier is still shown (see stage2SolutionSections).
function stage2EnergyUnheated(p){
  try{const facts=projectFacts(p);return !!facts&&typeof facts==='object'&&projectHeatingLevel(facts)==='not-heated'}catch(e){return false}
}
function stage2EnergyFrostNote(p){
  try{const facts=projectFacts(p);return !!facts&&typeof facts==='object'&&projectHeatingLevel(facts)==='frost-protection'}catch(e){return false}
}
function stage2SolutionSections(p,onlyKeys){
  if(typeof S2C_SOLUTIONS==='undefined')return [];
  const saved=p.backgroundChecks&&p.backgroundChecks.regsChecker,results=(saved&&saved.results)||[],nation=planningProjectNation(p);
  const ids=new Set([...results.filter(item=>item.result!=='ok').map(item=>item.ruleId),...(p.risks1||[]).map(item=>item&&item.ruleId)]);
  const hit=key=>STAGE2_SOLUTION_RULES[key].some(id=>ids.has(id));
  const s2=p.stage2||{},planned=!!(p.evidence||[]).find(entry=>entry.uploadFor==='planningDecisionNotice'),duration=yourProjectValue(p,'buildingDuration');
  const pick=[];
  if(stage1PermittedDevelopment(p).status==='unknown')pick.push('planningNeedInfo');
  if(['Approved','Submitted'].includes(s2.planning)||planned)pick.push('decisionNotice');
  if(['Temporary','Not sure'].includes(s2.planningPermissionType)||['28 days or less','Up to 1 year'].includes(duration))pick.push('temporaryOrFull');
  if(hit('fireBoundary'))pick.push('fireBoundary');
  if(hit('fireExits'))pick.push('fireExits');
  if(stage2EnergyFrostNote(p)||(hit('energy')&&!stage2EnergyUnheated(p)))pick.push('energy');
  if(['Yes','Not sure'].includes(yourProjectValue(p,'mezzanine')))pick.push('mezzanine');
  pick.push('buildingControlRoute');
  if(hit('slabBase'))pick.push('slabBase');
  if(hit('drainage')||(s2.drainInfo&&s2.drainInfo!=='Yes — drawings / survey'))pick.push('drainage');
  return pick.filter(key=>!onlyKeys||onlyKeys.includes(key)).map(key=>{const sol=key==='energy'?{...S2C_SOLUTIONS[key],todo:stage2EnergyTodo(p,S2C_SOLUTIONS[key].todo)}:S2C_SOLUTIONS[key];return {key,title:sol.title,lines:s2cSolutionLines(sol,nation)}})
}
function stage2SolutionsMarkup(p,onlyKeys){
  const sections=stage2SolutionSections(p,onlyKeys);
  return sections.length?`<h4>What to do about each risk</h4>${sections.map(sec=>`<section class="stage2-solution"><h5>${esc(sec.title)}</h5>${s2cLinesHtml(sec.lines,esc)}</section>`).join('')}`:''
}
// Guidance per risk: the full regs findings with why it matters, the source and what to do, and the permitted development detail.
// Split into pieces so the Stage 2 project pack can place each one in its own section card (stage2GuidanceMarkup joins them as before).
function stage2NationNoteMarkup(p){
  const nation=planningProjectNation(p);
  if(!nation||nation==='England')return '';
  const body=nation==='Scotland'?'Building Standards':'Building Control';
  return `<p class="meta s2-nation-note">Your site is in ${esc(nation)}. These checks follow the England guidance, so confirm the ${esc(nation)}-specific clause with ${body} before you rely on it.</p>`
}
function stage2PlanningStatusBlock(p){
  const pd=stage1PermittedDevelopment(p);
  return `<h4>Planning</h4>${pd.status==='unknown'?'<p><strong>Planning – Need info</strong></p>':''}<p class="stage1-pd-${esc(pd.status)}">${esc(pd.text)}</p>${pd.status==='likely-pd'&&pd.ldcNote?`<p class="meta">${esc(pd.ldcNote)}</p>`:''}`
}
function stage2RegsFindingsBlock(p){
  const saved=p.backgroundChecks&&p.backgroundChecks.regsChecker,results=regsSavedResults(saved);
  const england=(saved&&saved.nation)==='England';
  const detail=item=>{const rule=stage2RuleInfo(item.ruleId),todo=rule.stage2Solution&&!/to write$/i.test(rule.stage2Solution)?rule.stage2Solution:'',source=england?stage2SourceText(rule):'';
    return `${item.stage1WhyItMatters?`<br>${esc(item.stage1WhyItMatters)}`:''}${todo?`<br><b>What to do:</b> ${esc(todo)}`:''}${source?`<br><span class="meta">Source: ${esc(source)} (England)</span>`:''}${item.nationNote?`<br><span class="meta">${esc(item.nationNote)}</span>`:''}`};
  const problems=results.filter(item=>item.result==='potential problem').map(item=>`<li><strong>${esc(item.stage1Problem||item.stage1Note||'')}</strong>${detail(item)}</li>`);
  const notes=results.filter(item=>item.result==='note').map(item=>`<li><strong>${esc(item.stage1Note||'')}</strong>${detail(item)}</li>`);
  const needInfo=[...new Set(results.filter(item=>item.result==='need info'&&item.needInfo).map(item=>item.needInfo))];
  return `${problems.length?`<h4>Potential issues</h4><ul class="stage1-regs-list">${problems.join('')}</ul>`:''}
${notes.length?`<h4>${STAGE1_GET_SUPPORT}</h4><ul class="stage1-regs-list">${notes.join('')}</ul>`:''}
${needInfo.length?`<h4>Need info</h4><p>We can't check these yet. Missing:</p><ul class="stage1-regs-list">${needInfo.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`:''}
${!results.length?'<p class="meta">The building regulations checks run when your Building Design is confirmed.</p>':''}`
}
function stage2EnvelopeNotesMarkup(p){return stage1SteelEnvelopeMarkup(p)}
function stage2SiteNotesMarkup(p){return `${stage1BaseFoundationsMarkup(p)}${stage1AdjacentJunctionMarkup(p)}${stage1SteelSiteMarkup(p)}`}
function stage2GuidanceMarkup(p){
  return `<div class="card stage2-guidance" style="margin-top:18px"><h3>What your risks mean</h3>
${stage2PlanningStatusBlock(p)}
${stage2RegsFindingsBlock(p)}
${stage2SolutionsMarkup(p)}
${stage2NationNoteMarkup(p)}
<p class="meta">Guide only – confirm with Building Control.</p></div>
${stage2FireExitGuidanceMarkup(p)}
${stage2TallBoundaryFramesMarkup(p)}
${stage2PlanningChecksMarkup(p)}
<div class="stage1-confirmation stage2-guidance-notes" style="display:grid;gap:16px;margin-top:16px">${stage2EnvelopeNotesMarkup(p)}${stage2SiteNotesMarkup(p)}</div>
${stage2WindSnowMarkup(p)}`
}
// Fire exits and escape routes (Stage 2 only): UK-nation travel-distance guidance from stage2-content.js. Guide only.
function stage2FireExitGuidanceMarkup(p){
  if(typeof S2C_FIRE_EXIT_GUIDANCE==='undefined'||typeof s2cFireExitGuidanceLines!=='function')return '';
  return `<div class="card stage2-guidance stage2-fire-exit-guidance" id="stage2FireExitGuidance" style="margin-top:18px"><h3>${esc(S2C_FIRE_EXIT_GUIDANCE.heading)}</h3>${s2cLinesHtml(s2cFireExitGuidanceLines(planningProjectNation(p)),esc)}<p class="meta">Guide only – confirm with Building Control.</p></div>`
}
// Tall buildings and boundary-close steel frames (Stage 2 only): one plain guidance card from stage2-content.js.
function stage2TallBoundaryFramesMarkup(p){
  if(typeof S2C_TALL_BOUNDARY_FRAMES==='undefined')return '';
  return `<div class="card stage2-guidance stage2-tall-boundary-frames" id="stage2TallBoundaryFrames" style="margin-top:18px"><h3>${esc(S2C_TALL_BOUNDARY_FRAMES.heading)}</h3><p>${esc(S2C_TALL_BOUNDARY_FRAMES.text)}</p><p class="meta">Guide only – confirm with Building Control.</p></div>`
}
// Your planning checks (Stage 2 only): text from stage2-content.js, then the existing planning decision notice upload slot.
function stage2PlanningChecksMarkup(p){
  if(typeof S2C_PLANNING_CHECKS==='undefined'||typeof s2cPlanningChecksLines!=='function')return '';
  const c=S2C_PLANNING_CHECKS,lines=s2cPlanningChecksLines(planningProjectNation(p),stage1PlanningConsultationLikely(p),projectSiteAreaM2(p));
  return `<div class="card stage2-guidance stage2-planning-checks" style="margin-top:18px"><h3>${esc(c.heading)}</h3><p><strong>${esc(c.headline)}</strong></p>${s2cLinesHtml(lines,esc)}<div id="s2PlanningChecksSlot">${stage2UploadSlot(p,'planningDecisionNotice','Planning decision notice','PDF, DOCX, DOC, RTF, DWG, PNG or JPG')}</div></div>`
}
function wireStage2PlanningChecks(p){
  const host=document.querySelector('#s2PlanningChecksSlot');if(!host)return;
  const draw=()=>{host.innerHTML=stage2UploadSlot(p,'planningDecisionNotice','Planning decision notice','PDF, DOCX, DOC, RTF, DWG, PNG or JPG');wireStage2UploadSlots(p,host,draw)};
  wireStage2UploadSlots(p,host,draw)
}
// Wind and snow loads (Stage 2 only): the text from stage2-content.js, then one card per uploaded supplier document.
// No value is invented or filled in: until the supplier's figures are read, every field says so.
// Units are part of the card labels in stage2-content.js, so none are added here.
function stage2WindSnowDocs(p){return (p.evidence||[]).filter(entry=>entry&&entry.uploadFor==='windSnowFigures')}
function stage2WindSnowLines(p,onScreen){
  const c=S2C_WIND_SNOW,lines=[],docs=stage2WindSnowDocs(p);
  lines.push({kind:'text',label:'',text:c.intro});
  // The report page and PDF carry the highlight as lines; the project pack shows it as a callout instead (onScreen).
  if(!onScreen){lines.push({kind:'label',text:c.checklistHeading});lines.push({kind:'text',label:c.highlightHeading,text:c.highlight});lines.push({kind:'text',label:'',text:c.caveat})}
  lines.push({kind:'label',text:c.meaningHeading});c.meaning.forEach(text=>lines.push({kind:'bullet',text}));
  lines.push({kind:'label',text:c.askHeading});c.ask.forEach(text=>lines.push({kind:'bullet',text}));
  lines.push({kind:'label',text:c.uploadHeading});c.upload.forEach(text=>lines.push({kind:'bullet',text}));
  if(!docs.length){lines.push({kind:'text',label:'Status',text:c.emptyStatus});lines.push({kind:'text',label:'',text:c.emptyLine})}
  docs.forEach((d,i)=>{
    lines.push({kind:'label',text:`Supplier calculations – ${d.name||'document '+(i+1)}`});
    c.cardLabels.forEach((name,n)=>lines.push({kind:'bullet',text:`${name}: ${c.notRead}`}))
  });
  if(docs.length>1)lines.push({kind:'text',label:'',text:`Compare the loads in ${docs.map((d,i)=>'Quote '+(i+1)).join(', ')}: ask each supplier to confirm the peak velocity pressure qp and roof snow load s are the same.`});
  lines.push({kind:'text',label:'',text:c.footer});
  return lines
}
function stage2WindSnowMarkup(p){
  const c=S2C_WIND_SNOW,wind=typeof buildingDesignWindLoad==='function'?buildingDesignWindLoad(p):null;
  return `<div class="card stage2-wind-snow" style="margin-top:18px"><h3>${esc(c.heading)}</h3><h4>${esc(c.checklistHeading)}</h4>${!stage2WindSnowDocs(p).length?`<p><span class="pill">${esc(c.emptyStatus)}</span></p>`:''}<div class="s2-callout" role="note"><strong>${esc(c.highlightHeading)}</strong><p>${esc(c.highlight)}</p><p class="s2-caveat">${esc(c.caveat)}</p></div>${s2cLinesHtml(stage2WindSnowLines(p,true),esc)}<div id="s2WindSnowSlot">${stage2UploadSlot(p,'windSnowFigures',"Your supplier's wind and snow figures",'PDF, DOCX, DOC, RTF, DWG, PNG or JPG',c.emptyButton)}</div><p id="s2WindSnowStatus" role="status" aria-live="polite" class="meta"></p>${drawingReadingHost(p,'windSnowFigures')}${Number.isFinite(wind)&&wind>=.85?`<p class="meta">Steel grid spacing in the fire-exit check: ${esc(c.gridRuleLabel)}.</p>`:''}</div>`
}
function wireStage2WindSnow(p){
  const host=document.querySelector('#s2WindSnowSlot');if(!host)return;
  // After an upload, re-draw the whole card (status pill and per-document lines), keep the scroll position, then wire the new nodes once.
  const draw=()=>{
    const card=host.closest('.stage2-wind-snow');
    if(!card){host.innerHTML=stage2UploadSlot(p,'windSnowFigures',"Your supplier's wind and snow figures",'PDF, DOCX, DOC, RTF, DWG, PNG or JPG',S2C_WIND_SNOW.emptyButton);wireStage2UploadSlots(p,host,draw);return}
    const x=window.scrollX,y=window.scrollY;
    card.outerHTML=stage2WindSnowMarkup(p);
    wireStage2WindSnow(p);
    window.scrollTo(x,y)
  };
  wireStage2UploadSlots(p,host,draw)
}
// Site boundaries: the boundary lines drawn in Site Layout (no measurements are shown).
function stage2BoundaryRows(p){
  const f=projectFacts(p),bounds=Array.isArray(f.relevantBoundaries)?f.relevantBoundaries.filter(line=>Array.isArray(line)&&line.length>=2):[],types=Array.isArray(f.relevantBoundaryTypes)?f.relevantBoundaryTypes:[];
  return bounds.map((line,index)=>[`Boundary ${index+1}`,stage1HasValue(types[index])?String(types[index]):'Drawn on your site map'])
}
// Site plan for your planning agent (Stage 2 only): one canvas drawn from saved data (footprint, openings, boundary, entrance).
// Walls A-D follow the footprint corner order used everywhere else: A = corner 1 to 2, B = 2 to 3, C = 3 to 4, D = 4 to 1.
// Offsets run as in the Building Design plan: A from corner 1, B from corner 3, C from corner 3, D from corner 1.
const S2_PLAN_WALLS={front:{letter:'A',from:0,to:1},right:{letter:'B',from:2,to:1},back:{letter:'C',from:2,to:3},left:{letter:'D',from:0,to:3}};
function stage2SitePlanData(p){
  const f=projectFacts(p),fp=f.buildingFootprint||{},corners=Array.isArray(fp.corners)&&fp.corners.length===4?fp.corners.map(c=>({lat:Number(c.lat),lng:Number(c.lng)})):null;
  if(!corners||corners.some(c=>!Number.isFinite(c.lat)||!Number.isFinite(c.lng)))return null;
  const origin={lat:corners.reduce((t,c)=>t+c.lat,0)/4,lng:corners.reduce((t,c)=>t+c.lng,0)/4},mLat=111320,mLng=Math.max(1,111320*Math.cos(origin.lat*Math.PI/180));
  const local=c=>({x:(Number(c.lng)-origin.lng)*mLng,y:(Number(c.lat)-origin.lat)*mLat}),valid=c=>c&&Number.isFinite(Number(c.lat))&&Number.isFinite(Number(c.lng));
  let lines=(Array.isArray(f.relevantBoundaries)?f.relevantBoundaries:[]).filter(l=>Array.isArray(l)&&l.length>=2&&l.every(valid));
  if(typeof pcBgBoundaryLinesClosed==='function'){try{lines=pcBgBoundaryLinesClosed(lines,origin,{x:0,y:0})}catch(e){}}
  const g=p.geometry||{},lens={front:Number(g.width)||0,back:Number(g.width)||0,left:Number(g.length)||0,right:Number(g.length)||0};
  // The client's confirmed Building Design doors (roller, personnel, double) plus the confirmed design's indicative fire exits
  // (pcDrawingFireExits, the same source and FE labels as Building Design; none while unconfirmed or being edited).
  // Fire exits are only read for drawing here, never stored in geometry.doors.
  const fireExits=typeof pcDrawingFireExits==='function'?pcDrawingFireExits(p,{}).map(d=>({...d,kind:'fire'})):[];
  const openings=(Array.isArray(g.doors)?g.doors:[]).filter(d=>d&&(d.type==='roller'||d.type==='personnel'||d.type==='double'||d.subtype==='double')&&d.type!=='fireExit'&&!/^FE/i.test(String(d.ref||''))).map(d=>({...d,kind:'door'})).concat(fireExits).filter(d=>S2_PLAN_WALLS[d.wall]&&Number(d.width)>0).map(d=>{
    const w=S2_PLAN_WALLS[d.wall],a=local(corners[w.from]),b=local(corners[w.to]),len=Math.hypot(b.x-a.x,b.y-a.y)||1,at=m=>{const t=Math.min(1,Math.max(0,m/(lens[d.wall]||len)));return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}};
    return {ref:String(d.ref||''),kind:d.kind,type:d.type,wall:d.wall,p1:at(Number(d.offset)||0),p2:at((Number(d.offset)||0)+Number(d.width))}
  });
  return {fireNote:fireExits.length&&typeof PC_FIRE_EXIT_NOTE==='string'?PC_FIRE_EXIT_NOTE:'',corners:corners.map(local),walls:['front','right','back','left'].map(k=>({letter:S2_PLAN_WALLS[k].letter,a:local(corners[S2_PLAN_WALLS[k].from]),b:local(corners[S2_PLAN_WALLS[k].to])})).sort((x,y)=>x.letter<y.letter?-1:1),boundaries:lines.map(l=>l.map(local)),entrance:valid(f.siteEntrance)?local(f.siteEntrance):null,openings,origin}
}
function stage2SitePlanColoursText(p){
  const c=(p.buildingDesign&&p.buildingDesign.colours)||{},wall=String(c.wall||'').trim(),roof=String(c.roof||'').trim();
  return wall||roof?`Colours: wall ${wall||'not chosen yet'}, roof ${roof||'not chosen yet'}`:'Colours: not chosen yet'
}
function stage2SitePlanMarkup(p){
  const head='<h3>Site plan for your planning agent</h3>';
  if(!stage2SitePlanData(p))return `<div class="card s2-siteplan" style="margin-top:18px">${head}<p class="meta">Complete your Site Layout to see your site plan here.</p><div class="actions"><button class="btn secondary" onclick="route('siteLayout','${esc(p.id)}')">Open Site Layout</button></div></div>`;
  return `<div class="card s2-siteplan" style="margin-top:18px">${head}<p class="meta">This is an indicative briefing plan for your planning agent. It shows the existing site context and the doors in your confirmed Building Design. It is not a formal scaled OS submission plan.</p><p class="meta">${esc(stage2SitePlanColoursText(p))}</p><canvas id="s2SitePlanCanvas" width="1200" height="800" role="img" aria-label="Indicative site plan showing the existing site context, the building outline, walls A to D, the doors in your confirmed Building Design, boundary and site entrance"></canvas><p class="meta" id="s2SitePlanStatus"></p>${typeof pcDrawingFireNoteHtml==='function'?pcDrawingFireNoteHtml(p,{}):''}<div class="actions"><button class="btn green" onclick="stage2SitePlanDownload('png')">Download PNG</button><button class="btn secondary" onclick="stage2SitePlanDownload('pdf')">Download PDF</button></div><p style="margin-top:12px">Your planning agent uses this with your building design to prepare the elevations and planning statement.</p><p class="meta" style="font-size:12px">Satellite imagery is for reference only. Your planning agent should confirm the red line boundary on an OS-based location plan.</p></div>`
}
const S2_PLAN_NO_BACKGROUND='Background map unavailable — supply a measured/OS site plan.';
// Esri World Imagery tiles for a plan centred on lat0/lng0 at ppm pixels per metre, drawn into a W x H canvas (north up).
// If the grid would need more than 36 tiles the zoom steps down (lower resolution) instead of dropping the background. A tile that fails is left out.
// limit (optional) = {lat,lng,zoom}: only cover the area a saved map view showed, still placed in the plan's own coordinates.
function stage2SitePlanTilesAt(lat0,lng0,W,H,ppm,limit){
  const mLat=111320,mLng=Math.max(1,111320*Math.cos(lat0*Math.PI/180));
  let west=lng0-(W/2)/ppm/mLng,east=lng0+(W/2)/ppm/mLng,north=lat0+(H/2)/ppm/mLat,south=lat0-(H/2)/ppm/mLat;
  if(limit){
    const mpp=40075016.686*Math.cos(limit.lat*Math.PI/180)/(256*2**limit.zoom),hw=(limit.w||W)*mpp/2/mLng,hh=(limit.h||H)*mpp/2/mLat;
    west=Math.max(west,limit.lng-hw);east=Math.min(east,limit.lng+hw);south=Math.max(south,limit.lat-hh);north=Math.min(north,limit.lat+hh);
    if(west>=east||south>=north)return Promise.resolve([])
  }
  let z=1;while(z<19&&256*2**z/(40075016.686*Math.cos(lat0*Math.PI/180))<ppm)z++;
  let k,n,x0,x1,y0,y1;
  const tx=(lng,nn)=>(lng+180)/360*nn,ty=(lat,nn)=>(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*nn;
  const setZ=()=>{k=ppm/(256*2**z/(40075016.686*Math.cos(lat0*Math.PI/180)));n=2**z;x0=Math.floor(tx(west,n));x1=Math.floor(tx(east,n));y0=Math.floor(ty(north,n));y1=Math.floor(ty(south,n))};
  setZ();while(z>1&&(x1-x0+1)*(y1-y0+1)>36){z--;setZ()}
  if((x1-x0+1)*(y1-y0+1)>36)return Promise.resolve([]);
  const jobs=[];
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
    const lng=x/n*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI;
    jobs.push(new Promise(resolve=>{
      const img=new Image(),timer=setTimeout(()=>resolve(null),8000);img.crossOrigin='anonymous';
      img.onload=()=>{clearTimeout(timer);resolve({img,dx:W/2+(lng-lng0)*mLng*ppm,dy:H/2-(lat-lat0)*mLat*ppm,size:256*k})};
      img.onerror=()=>{clearTimeout(timer);resolve(null)};
      img.src=`https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
    }))
  }
  return Promise.all(jobs).then(list=>list.filter(Boolean))
}
function stage2SitePlanTiles(data,W,H,ppm,cx,cy){
  const mLat=111320,mLng=Math.max(1,111320*Math.cos(data.origin.lat*Math.PI/180));
  return stage2SitePlanTilesAt(data.origin.lat+cy/mLat,data.origin.lng+cx/mLng,W,H,ppm)
}
// Fallback: the saved Site Layout map view (centre and zoom). Tiles are always north up, so any saved bearing is fine; a rotated view covers the bounding box of the rotated W x H view.
function stage2SitePlanSavedViewTiles(p,data,W,H,ppm,cx,cy){
  const v=projectFacts(p).siteLayoutMapView,c=v&&v.center,zoom=Number(v&&v.zoom),bearing=Number(v&&v.bearing)||0,rad=bearing*Math.PI/180,ac=Math.abs(Math.cos(rad)),as=Math.abs(Math.sin(rad));
  if(!c||!Number.isFinite(Number(c.lat))||!Number.isFinite(Number(c.lng))||!Number.isFinite(zoom))return Promise.resolve([]);
  const mLat=111320,mLng=Math.max(1,111320*Math.cos(data.origin.lat*Math.PI/180));
  return stage2SitePlanTilesAt(data.origin.lat+cy/mLat,data.origin.lng+cx/mLng,W,H,ppm,{lat:Number(c.lat),lng:Number(c.lng),zoom:Math.max(1,Math.min(22,zoom)),w:W*ac+H*as,h:W*as+H*ac})
}
// A saved snapshot image (if one ever exists) is cover-fitted behind the overlay, centred. It has no georeferencing.
function stage2SitePlanSnapshotUrl(p){
  const f=projectFacts(p),a=f.confirmedSiteLayout,b=f.siteLayoutMapView;
  return (a&&typeof a.imageDataUrl==='string'&&a.imageDataUrl)||(b&&typeof b.imageDataUrl==='string'&&b.imageDataUrl)||''
}
function stage2SitePlanLoadImage(url){
  return new Promise(resolve=>{const img=new Image(),timer=setTimeout(()=>resolve(null),8000);img.onload=()=>{clearTimeout(timer);resolve(img)};img.onerror=()=>{clearTimeout(timer);resolve(null)};img.src=url})
}
function stage2SitePlanSnapshotTiles(img,W,H){
  const iw=Number(img.naturalWidth||img.width)||W,ih=Number(img.naturalHeight||img.height)||H,s=Math.max(W/iw,H/ih);
  return [{img,dx:(W-iw*s)/2,dy:(H-ih*s)/2,size:iw*s,w:iw*s,h:ih*s,snapshot:true}]
}
function stage2SitePlanDraw(canvas,data,tiles){
  const ctx=canvas.getContext('2d'),W=canvas.width,H=canvas.height,u=W/36;
  const pts=[...data.corners,...data.boundaries.flat(),...(data.entrance?[data.entrance]:[])],xs=pts.map(q=>q.x),ys=pts.map(q=>q.y);
  const spanX=Math.max(40,(Math.max(...xs)-Math.min(...xs))*1.3),spanY=Math.max(40,(Math.max(...ys)-Math.min(...ys))*1.3),cx=(Math.max(...xs)+Math.min(...xs))/2,cy=(Math.max(...ys)+Math.min(...ys))/2;
  const ppm=Math.min(W/spanX,H/spanY),X=q=>W/2+(q.x-cx)*ppm,Y=q=>H/2-(q.y-cy)*ppm;
  return {ppm,X,Y,cx,cy,paint(tileList){
    ctx.fillStyle='#eef2ef';ctx.fillRect(0,0,W,H);
    (tileList||[]).forEach(t=>t.snapshot?ctx.drawImage(t.img,t.dx,t.dy,t.w,t.h):ctx.drawImage(t.img,t.dx,t.dy,t.size+.6,t.size+.6));
    const text=(s,x,y,size,color,align)=>{ctx.font=`bold ${size}px Arial,sans-serif`;ctx.textAlign=align||'center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=size/4;ctx.strokeStyle='#fff';ctx.strokeText(s,x,y);ctx.fillStyle=color;ctx.fillText(s,x,y)};
    ctx.lineCap='round';ctx.lineJoin='round';
    data.boundaries.forEach(line=>{ctx.beginPath();line.forEach((q,i)=>i?ctx.lineTo(X(q),Y(q)):ctx.moveTo(X(q),Y(q)));ctx.strokeStyle='#d9480f';ctx.lineWidth=7;ctx.stroke()});
    ctx.beginPath();data.corners.forEach((q,i)=>i?ctx.lineTo(X(q),Y(q)):ctx.moveTo(X(q),Y(q)));ctx.closePath();ctx.fillStyle='rgba(7,134,50,.28)';ctx.fill();ctx.strokeStyle='#087532';ctx.lineWidth=7;ctx.stroke();
    const mid={x:data.corners.reduce((t,q)=>t+X(q),0)/4,y:data.corners.reduce((t,q)=>t+Y(q),0)/4};
    const outward=(a,b,dist)=>{const mx=(X(a)+X(b))/2,my=(Y(a)+Y(b))/2,dx=mx-mid.x,dy=my-mid.y,l=Math.hypot(dx,dy)||1;return [mx+dx/l*dist,my+dy/l*dist]};
    data.walls.forEach(w=>{const [x,y]=outward(w.a,w.b,u*1.1);ctx.beginPath();ctx.arc(x,y,u*.62,0,7);ctx.fillStyle='#0c263b';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();ctx.font=`bold ${u*.8}px Arial,sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(w.letter,x,y+1)});
    const lane={};
    data.openings.forEach(o=>{
      ctx.beginPath();ctx.moveTo(X(o.p1),Y(o.p1));ctx.lineTo(X(o.p2),Y(o.p2));ctx.lineCap='butt';ctx.lineWidth=14;ctx.strokeStyle=o.kind==='fire'?'#c0262d':o.type==='roller'?'#e07b00':'#1f5fbf';ctx.stroke();ctx.lineCap='round';
      const m={x:(o.p1.x+o.p2.x)/2,y:(o.p1.y+o.p2.y)/2},n=lane[o.wall]=(lane[o.wall]||0)+1,dx=X(m)-mid.x,dy=Y(m)-mid.y,l=Math.hypot(dx,dy)||1,d=u*(.55+(n%2)*.75);
      text(o.ref,X(m)+dx/l*d*1.6,Y(m)+dy/l*d*1.6,u*.62,o.kind==='fire'?'#c0262d':o.type==='roller'?'#a85a00':'#1f5fbf')
    });
    if(data.entrance){const x=X(data.entrance),y=Y(data.entrance);ctx.beginPath();ctx.arc(x,y,u*.4,0,7);ctx.fillStyle='#0c263b';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke();text('Site entrance',x,y-u*.85,u*.6,'#0c263b')}
    // north arrow (map is drawn north up)
    const nx=W-u*1.6,ny=u*2.4;ctx.fillStyle='rgba(255,255,255,.88)';ctx.fillRect(nx-u,ny-u*1.7,u*2,u*3.4);ctx.beginPath();ctx.moveTo(nx,ny-u*1.2);ctx.lineTo(nx+u*.5,ny+u*.4);ctx.lineTo(nx,ny+u*.1);ctx.lineTo(nx-u*.5,ny+u*.4);ctx.closePath();ctx.fillStyle='#0c263b';ctx.fill();text('N',nx,ny+u*1.1,u*.7,'#0c263b');
    // scale bar
    const steps=[1,2,5,10,20,50,100,200,500],m=steps.filter(s=>s*ppm<=W*.28).pop()||1,bw=m*ppm,bx=u*.8,by=H-u*1.3;
    ctx.fillStyle='rgba(255,255,255,.88)';ctx.fillRect(bx-u*.4,by-u*1.05,bw+u*.8,u*1.9);ctx.strokeStyle='#0c263b';ctx.lineWidth=5;ctx.lineCap='butt';ctx.beginPath();ctx.moveTo(bx,by-u*.3);ctx.lineTo(bx,by+u*.3);ctx.moveTo(bx,by);ctx.lineTo(bx+bw,by);ctx.moveTo(bx+bw,by-u*.3);ctx.lineTo(bx+bw,by+u*.3);ctx.stroke();
    ctx.font=`bold ${u*.6}px Arial,sans-serif`;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#0c263b';ctx.fillText(m+' m',bx,by-u*.65);
    if(tileList&&tileList.length){ctx.font=`${u*.42}px Arial,sans-serif`;ctx.textAlign='right';ctx.fillStyle='#fff';ctx.strokeStyle='rgba(0,0,0,.6)';ctx.lineWidth=3;ctx.strokeText('Imagery © Esri',W-u*.3,H-u*.4);ctx.fillText('Imagery © Esri',W-u*.3,H-u*.4)}
  }}
}
let stage2SitePlanState=null;
function wireStage2SitePlan(p){
  const canvas=document.querySelector('#s2SitePlanCanvas');if(!canvas)return;
  const data=stage2SitePlanData(p);if(!data)return;
  const pts=[...data.corners,...data.boundaries.flat(),...(data.entrance?[data.entrance]:[])],xs=pts.map(q=>q.x),ys=pts.map(q=>q.y);
  const aspect=(Math.max(40,(Math.max(...ys)-Math.min(...ys))*1.3))/(Math.max(40,(Math.max(...xs)-Math.min(...xs))*1.3));
  canvas.height=Math.round(canvas.width*Math.min(1,Math.max(.6,aspect)));
  const view=stage2SitePlanDraw(canvas,data),status=document.querySelector('#s2SitePlanStatus');
  stage2SitePlanState={canvas,view,tiles:[],fireNote:data.fireNote||''};view.paint([]);
  if(status)status.textContent='Loading satellite background…';
  const W=canvas.width,H=canvas.height,alive=()=>document.body.contains(canvas);
  const show=(tiles,note)=>{if(!alive())return true;stage2SitePlanState.tiles=tiles;view.paint(tiles);if(status)status.textContent=note||'';return true};
  const fallback=()=>{
    const url=stage2SitePlanSnapshotUrl(p),snap=url?stage2SitePlanLoadImage(url):Promise.resolve(null);
    return snap.then(img=>img?show(stage2SitePlanSnapshotTiles(img,W,H),''):stage2SitePlanSavedViewTiles(p,data,W,H,view.ppm,view.cx,view.cy).then(t=>t.length?show(t,'Background from your saved Site Layout map view.'):false))
  };
  stage2SitePlanTiles(data,W,H,view.ppm,view.cx,view.cy).catch(()=>[]).then(tiles=>{
    if(!alive())return;
    if(tiles.length)return show(tiles,'');
    return fallback().then(ok=>{if(!ok&&alive()&&status)status.textContent=S2_PLAN_NO_BACKGROUND})
  }).catch(()=>{if(alive()&&status)status.textContent=S2_PLAN_NO_BACKGROUND})
}
function stage2SitePlanSave(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
function stage2SitePlanPdf(jpegBytes,pxW,pxH){
  // Minimal one-page PDF: the JPEG as a DCTDecode image plus a short caption.
  const land=pxW>=pxH,pw=land?842:595,ph=land?595:842,m=28,capH=34,sc=Math.min((pw-2*m)/pxW,(ph-2*m-capH)/pxH),iw=pxW*sc,ih=pxH*sc,ix=(pw-iw)/2,iy=ph-m-ih;
  const enc=new TextEncoder(),chunks=[],offsets=[];let len=0;
  const put=x=>{const b=typeof x==='string'?enc.encode(x):x;chunks.push(b);len+=b.length};
  const obj=(n,body)=>{offsets[n]=len;put(`${n} 0 obj\n${body}\nendobj\n`)};
  put('%PDF-1.4\n');
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> /Font << /F1 6 0 R >> >> /Contents 5 0 R >>`);
  offsets[4]=len;put(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);put(jpegBytes);put('\nendstream\nendobj\n');
  const cap=['Site plan for your planning agent','Satellite imagery is for reference only. Your planning agent should confirm the red line boundary on an OS-based location plan.'];
  const esc2=s=>s.replace(/[\\()]/g,'\\$&'),content=`q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${ix.toFixed(2)} ${iy.toFixed(2)} cm /Im0 Do Q\nBT /F1 11 Tf ${m} ${iy-16} Td (${esc2(cap[0])}) Tj ET\nBT /F1 7 Tf ${m} ${iy-28} Td (${esc2(cap[1])}) Tj ET`;
  obj(5,`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);obj(6,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const xref=len;put(`xref\n0 7\n0000000000 65535 f \n${[1,2,3,4,5,6].map(i=>String(offsets[i]).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out=new Uint8Array(len);let at=0;chunks.forEach(c=>{out.set(c,at);at+=c.length});return new Blob([out],{type:'application/pdf'})
}
function stage2SitePlanDownload(kind){
  const st=stage2SitePlanState;if(!st||!document.body.contains(st.canvas))return;
  let c=st.canvas;
  // Exported image/PDF carry the same one-line note as the page whenever fire exits are drawn.
  if(st.fireNote&&document.createElement){
    const out=document.createElement('canvas');out.width=c.width;out.height=c.height;
    const x=out.getContext&&out.getContext('2d');
    if(x){const u=c.width/36;x.drawImage(c,0,0);x.font=`bold ${u*.5}px Arial,sans-serif`;x.textAlign='left';x.textBaseline='middle';x.lineWidth=u*.12;x.strokeStyle='#fff';x.fillStyle='#0c263b';x.strokeText(st.fireNote,u*.5,u*.5);x.fillText(st.fireNote,u*.5,u*.5);c=out}
  }
  if(kind==='png')return c.toBlob(b=>b&&stage2SitePlanSave(b,'site-plan.png'),'image/png');
  const bin=atob(c.toDataURL('image/jpeg',.92).split(',')[1]),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  stage2SitePlanSave(stage2SitePlanPdf(bytes,c.width,c.height),'site-plan.pdf')
}
function stage2BoundariesMarkup(p){
  const rows=stage2BoundaryRows(p);
  return `<div class="card stage2-site-boundaries" style="margin-top:18px"><h3>Site boundaries</h3><p class="meta">From the boundary you drew in Site Layout. Approximate, not a survey.</p>${rows.length?`<dl class="stage1-basis-grid">${rows.map(([label,value])=>`<div class="stage1-basis-item"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`:'<p class="meta">No boundary drawn yet.</p>'}</div>`
}
// Documents and evidence: every upload with what was read from it, the evidence notices and the not-matching detail.
// ---- Upload reading (feature flag, off by default) ---------------------------------------------------------------------------
// Reading itself lives in drawing-reading.js: every PDF, PNG, JPG or DWG upload is read once, after it is stored, and shown in the
// "From your drawings" panel beside the client's own answers. That panel and the "What we spotted" card are Stage 2 only; Stage 1
// shows only a generic "Need info" line. Pointers only: a reading never fills an answer. The Stage 2 site-feature pointers
// (drain cover, pylon, railway, trees) come from the same single call and are stored as entry.reading.
function uploadReadingOn(){return Boolean((window.PROJECT_CHECK_PLATFORM_CONFIG||{}).uploadReading===true)}
function drawingReadingHost(p,tag){return typeof drawingReadingHostHtml==='function'?drawingReadingHostHtml(p,tag):''}
const STAGE2_SPOTTED_ITEMS=[
  ['drainCoverOrManhole','Drain covers or manholes','Drain cover or manhole spotted - get professional support'],
  ['pylonOrOverheadLine','Pylons or overhead lines','Overhead line or pylon near your building - get professional support. HSE guidance GS6 says to manage the risk for any work within 10 m of an overhead line, measured at ground level from below the nearest wire. Ask the line owner about safe clearance.'],
  ['railwayLine','Railway lines','Railway near your site - get professional support'],
  ['trees','Trees','Trees spotted - get professional support']
];
function stage2SpottedMarkup(p){
  if(!uploadReadingOn())return '';
  const docs=(p.evidence||[]).filter(e=>e&&e.reading&&Array.isArray(e.reading.pages));
  const rows=STAGE2_SPOTTED_ITEMS.map(([key,label,advice])=>{
    const names=docs.filter(e=>e.reading.pages.some(pg=>pg&&pg[key]==='seen')).map(e=>e.name||'Upload');
    return `<li class="stage2-spotted-item"><b>${esc(label)}:</b> ${names.length?`Spotted in ${names.map(esc).join(', ')}. ${esc(advice)}`:'Need info'}</li>`
  }).join('');
  return `<div class="card stage2-spotted" style="margin-top:18px"><h3>What we spotted in your uploads</h3><p class="meta">These are pointers only. Your uploads cross-check your answers and never fill them in, and something not spotted does not mean it is not there.</p><ul class="stage2-spotted-list" style="margin:8px 0 0 18px;padding:0">${rows}</ul></div>`
}
// One plain line under an uploaded file once its drawing reading has finished (Stage 2 only). Never shows figures.
function drawingFileStatusLine(d){
  const dr=d&&d.drawingReading;
  if(!uploadReadingOn()||!window.drawingReading||!dr||!['done','nothing','failed'].includes(dr.status))return '';
  return `<p class="meta">${esc(drawingReading.plainFileStatus(d))}</p>`
}
function stage2DocumentsMarkup(p){
  const docs=(p.evidence||[]).filter(entry=>entry&&entry.stage!=='Quotation'),records=Array.isArray(p.evidenceRecords)?p.evidenceRecords:[],notices=stage1ConfirmationEvidenceNotices(p);
  const readings=doc=>records.filter(r=>r&&r.source_file===doc.name&&stage1HasValue(r.extracted_value)).slice(0,8);
  const doc=d=>`<article class="confirmation-document"><div><strong>${esc(d.name||'Project document')}</strong><p class="meta">${esc(d.uploadFor&&YOUR_PROJECT_UPLOADS[d.uploadFor]?YOUR_PROJECT_UPLOADS[d.uploadFor]+' · ':'')}${esc(String(d.documentType||d.discipline||'Project document').replace(/_/g,' '))} · ${esc(clientDocStatusText(d))}</p>${drawingFileStatusLine(d)}${readings(d).length?`<ul class="stage2-readings">${readings(d).map(r=>`<li>${esc(String(r.subject||'').replace(/_/g,' '))}: ${esc(r.extracted_value)}${r.source_page_or_section?` <span class="meta">(${esc(r.source_page_or_section)})</span>`:''}</li>`).join('')}</ul>`:''}</div><button class="btn secondary journey-edit" onclick="viewProjectDocument('${p.id}',${p.evidence.indexOf(d)})">Download</button></article>`;
  const notice=n=>`<article class="confirmation-evidence-notice"><strong>${esc(n.label)}</strong><p>${n.type==='conflict'?`Not matching: your documents say something different from your answer`:'Your documents suggest'}${n.value?`: <b>${esc(n.value)}</b>`:''}</p><p class="meta">Source: ${esc(n.source)}${n.where?` · ${esc(n.where)}`:''}</p></article>`;
  return `<div class="card stage1-confirmation stage2-documents" style="margin-top:18px"><h3>Documents and evidence</h3><p class="meta">${docs.length} document${docs.length===1?'':'s'} uploaded. What we read from them is shown under each one; your own answers are kept separately.</p>
<div class="confirmation-document-list">${docs.length?docs.map(doc).join(''):'<p class="meta">No documents uploaded yet.</p>'}</div>
${notices.length?`<div class="confirmation-evidence-notices"><h4>Evidence needing confirmation</h4>${notices.map(notice).join('')}</div>`:''}</div>`
}
// Your project team, in the order the work usually needs them, with the client's CDM duties alongside. Advice only.
// Northern Ireland: BT postcodes (the project's postcode, or the one in the site address).
function projectIsNorthernIreland(p){return /^BT\d/i.test(String(p.postcode||extractProjectPostcode(p.address)||'').trim())}
const STAGE2_SITE_TRADES=typeof S2C_SITE_TRADES!=='undefined'?S2C_SITE_TRADES:[];
const STAGE2_TRADE_EXCLUSIVE=['None yet','Not sure yet'];
function stage2BuildingControlTeamEntry(nation){
  if(nation==='Scotland')return ['Building standards (council)',"Checks the design against the Scottish building standards. Get a building warrant from the council's building standards service before work starts, and before you order the building."];
  if(nation==='Northern Ireland')return ['Building control (council)','Checks the design against the Building Regulations (Northern Ireland) 2012. Plans go to the council building control service. Get approval before you order the building.'];
  if(nation==='Wales')return ['Building control (local authority or registered approver)','Checks the design against the Building Regulations 2010 as applied in Wales and the Welsh Approved Documents. Get approval before you order the building.'];
  return ['Building inspector (Building Control)','Checks the design against the building regulations. Get Building Control approval before you order the building.']
}
function stage2ProjectTeam(p){
  const answer=key=>yourProjectValue(p,key),engineerLikely=answer('mezzanine')==='Yes'||answer('adjacentExisting')==='Yes'||(p.risks1||[]).some(r=>r.ruleId==='FOUNDATION_BASE');
  return {
    team:[
      ['Planning consultant','Confirms whether you need planning permission and, if you do, prepares and submits the application. Project Check can help you find a planning consultant.'],
      [engineerLikely?'Structural engineer':'Structural engineer (if needed)',`Designs the base and foundations from the building supplier's reaction loads${answer('mezzanine')==='Yes'?', and checks the mezzanine or upper floor':''}. Project Check can help you find a structural engineer.`],
      stage2BuildingControlTeamEntry(planningProjectNation(p)),
      ['Civils contractor','Builds the base, drainage and any service connections to the engineer\'s design. Project Check can help you find a civils contractor.'],
      ['Building supplier','Designs, supplies and erects the building once planning and Building Control are in place. Use Supplier quotations below to compare like for like.']
    ],
    cdmName:projectIsNorthernIreland(p)?'Construction (Design and Management) Regulations (Northern Ireland) 2016 – CDM (NI) 2016 (HSENI)':'Construction (Design and Management) Regulations 2015 – CDM 2015 (HSE)',
    cdmBody:projectIsNorthernIreland(p)?'the Health and Safety Executive for Northern Ireland (HSENI)':'the Health and Safety Executive (HSE)',
    cdm:[
      'Make sure the project is planned and managed so the work is done safely.',
      'If more than one contractor will work on site, appoint a principal designer and a principal contractor in writing.',
      'Give your designers and contractors the information you hold about the site, such as drawings and service records.',
      'Make sure the principal contractor (or the contractor, on a single-contractor job) draws up a construction phase plan before the construction phase starts, and that welfare facilities are provided.',
      'On jobs with more than one contractor, the principal designer prepares the health and safety file. You keep it and pass it on if the building is sold.',
      ...(answer('siteInUseDuringBuild')==='Yes'?['Your business keeps working during the build: agree how the work area is kept separate from your staff, visitors and vehicles.']:[]),
      ...(answer('siteInUseDuringBuild')==='Not sure'?['Not sure whether your business keeps working on site during the build: confirm whether staff or vehicles will stay on site during the build.']:[]),
      ...(answer('services')==='Yes'?['Underground services or power lines are near: share what you know before any digging or lifting starts.']:[]),
      ...(answer('services')==='Not sure'?['Not sure whether underground services or power lines are near: check the site and request the utility records before any digging or lifting starts.']:[])
    ]
  }
}
function stage2TradesMarkup(p){
  const chosen=Array.isArray(p.stage2&&p.stage2.siteTrades)?p.stage2.siteTrades:[];
  return `<fieldset class="stage2-trades"><legend>Apart from the building supplier, who else will work on site?</legend>${STAGE2_SITE_TRADES.map(name=>`<label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" name="s2trade" value="${esc(name)}"${chosen.includes(name)?' checked':''} style="width:20px;height:20px;flex:none"> ${esc(name)}</label>`).join('')}</fieldset>`
}
// The CDM block: the client's duties (stage2-content.js), then the text for each firm ticked, then the project's own extras.
function stage2CdmLines(p){
  const trades=Array.isArray(p.stage2&&p.stage2.siteTrades)?p.stage2.siteTrades:[],{cdm}=stage2ProjectTeam(p);
  const lines=s2cCdmLines(projectIsNorthernIreland(p),trades);
  const extras=cdm.filter(text=>/keeps working (?:during|on site during) the build|Underground services or power lines|underground services or power lines are near/i.test(text));
  if(extras.length){lines.push({kind:'label',text:'From your answers'});extras.forEach(text=>lines.push({kind:'bullet',text}))}
  return lines
}
function wireStage2Trades(p){
  const boxes=[...document.querySelectorAll('input[name="s2trade"]')];
  boxes.forEach(box=>box.addEventListener('change',()=>{
    if(box.checked&&STAGE2_TRADE_EXCLUSIVE.includes(box.value))boxes.forEach(other=>{if(other!==box)other.checked=false});
    else if(box.checked)boxes.forEach(other=>{if(STAGE2_TRADE_EXCLUSIVE.includes(other.value))other.checked=false});
    p.stage2=p.stage2||{};p.stage2.siteTrades=boxes.filter(item=>item.checked).map(item=>item.value);save();
    const host=document.querySelector('#s2CdmLines');if(host)host.innerHTML=s2cLinesHtml(stage2CdmLines(p),esc)
  }))
}
function stage2CdmBlockMarkup(p){
  const {cdmName,cdmBody}=stage2ProjectTeam(p),cdm=projectIsNorthernIreland(p)?S2C_CDM_NI:S2C_CDM_GB;
  return `<div class="s2-cdm"><h4>${esc(cdm.heading)}</h4><p class="meta">${esc(cdmName)}</p>${stage2TradesMarkup(p)}<div id="s2CdmLines">${s2cLinesHtml(stage2CdmLines(p),esc)}</div><p class="meta">More on these duties from ${esc(cdmBody)}.</p></div>`
}
function stage2TeamBlockMarkup(p){
  const {team}=stage2ProjectTeam(p);
  return `<h3>Your project team</h3><p class="meta">The people who usually help, in the order you are likely to need them.</p><ol class="stage2-team-list">${team.map(([who,what])=>`<li><strong>${esc(who)}</strong><br>${esc(what)}</li>`).join('')}</ol>`
}
function stage2ProjectTeamMarkup(p){
  return `<div class="card stage2-project-team" style="margin-top:18px">${stage2TeamBlockMarkup(p)}${stage2CdmBlockMarkup(p)}</div>`
}
// ==== End journey redesign block ====================================================================================
function projectSettings(id){
if(!requireUser())return;const p=getP(id);if(!p)return route("dashboard");const facts=projectFacts(p),pitch=projectRoofPitch(p),ridge=projectRidgeHeight(p),returnRoute=projectEditReturnRoute||"stage1Workspace";projectEditReturnRoute="stage1Workspace";
app.innerHTML=`<div class="container customer-area project-management-page ceo-project-settings">${projectJourneyNav(p,"details",returnRoute)}<div class="customer-heading"><div><div class="eyebrow">Project Settings</div><h1>Edit project details</h1><p class="meta">Change your building details below. Save to return to the project journey.</p></div></div>
<section class="card management-card"><div class="project-settings-section-head"><div><h2>Edit project details</h2><p class="meta">These are the details you entered when creating this project.</p></div><button class="btn secondary" id="cancelProjectSettingsTop">${returnRoute==="stage1Confirm"?"Back to Project Summary":"Back to project overview"}</button></div><div class="profile-form project-specification-form"><div class="field"><label for="psName">Project name</label><input id="psName" value="${esc(p.name||"")}"></div><div class="field"><label for="psRole">Your role in this project</label><input id="psRole" value="${esc(facts.role||"")}" placeholder="e.g. Managing Director, Facilities Manager or Project Manager"><p class="field-note">This belongs to this project, not your account profile.</p></div><div class="field"><label for="psStatus">Project status</label><select id="psStatus"><option ${p.status==="Active"||!p.status?"selected":""}>Active</option><option ${p.status==="On hold"?"selected":""}>On hold</option><option ${p.status==="Completed"?"selected":""}>Completed</option><option ${p.status==="Archived"?"selected":""}>Archived</option></select><p class="field-note">Put the project on hold, mark it completed or archive it here.</p></div><div class="field"><label for="psUse">Building use</label><select id="psUse">${projectOptionMarkup(BUILDING_USE_OPTIONS,facts.buildingUse||facts.use||"")}</select></div><div class="field"><label for="psType">Building type</label><select id="psType">${projectOptionMarkup(BUILDING_TYPE_OPTIONS,facts.buildingType||(projectIsSteelFreeStanding(facts)?"Free-standing building":""))}</select></div>
<div class="field"><label for="psAddress">Proposed building site address</label><input id="psAddress" autocomplete="street-address" value="${esc(p.address||"")}" placeholder="Enter the full proposed site address including postcode"><p class="field-note">This project address is used for Site Layout. Changing it requires the site layout to be confirmed again.</p></div><div class="field"><label for="psWidth">Width (m)</label><input id="psWidth" type="number" min="0.1" step="0.1" value="${esc(facts.width||"")}"></div><div class="field"><label for="psLength">Length (m)</label><input id="psLength" type="number" min="0.1" step="0.1" value="${esc(facts.length||"")}"></div><div class="field"><label for="psHeight">Eaves height (m)</label><input id="psHeight" type="number" min="0.1" step="0.1" value="${esc(facts.height||"")}"></div><div class="field"><label for="psPitch">Roof pitch (degrees)</label><input id="psPitch" type="number" min="${PROJECT_ROOF_PITCH_MIN}" max="${PROJECT_ROOF_PITCH_MAX}" step="0.5" value="${pitch}" aria-describedby="psPitchHelp"><p class="field-note" id="psPitchHelp">Minimum 5° · standard 10° · maximum 22°.</p></div><div class="project-ridge-preview" aria-live="polite"><span>Calculated ridge height</span><strong id="psRidgeHeight">${ridge===null?"Add width and eaves height":`${ridge.toFixed(2)} m`}</strong><p>Calculated from the customer dimensions and selected roof pitch.</p></div></div><div class="actions"><button class="btn green" id="saveProjectSettings">${returnRoute==="stage1Confirm"?"Save and return to Project Summary":"Save and return to overview"}</button><button class="btn secondary" id="cancelProjectSettings">Cancel</button></div></section>
<section class="card management-card"><h2>Project Documents</h2><p class="meta">${(p.evidence||[]).length} document(s) are currently recorded for this project.</p><button class="btn secondary" onclick="openProjectDocuments('${p.id}','${returnRoute}')">Open Project Documents</button></section>
<section class="card management-card project-settings-danger"><h2>Delete project</h2><p>Deletion is permanent and requires a separate warning and confirmation.</p><button type="button" class="project-settings-delete" onclick="confirmProjectDeletion('${p.id}')">Delete project</button></section></div>`;
if(projectEditFocus?.id===id){const field=projectEditFocus.field;projectEditFocus=null;setTimeout(()=>{const target=document.getElementById(field);if(target){target.focus({preventScroll:true});target.scrollIntoView({block:"center",behavior:"smooth"})}},0)}
const returnToProject=()=>route(returnRoute,p.id);
document.querySelector("#cancelProjectSettingsTop").onclick=returnToProject;
document.querySelector("#cancelProjectSettings").onclick=returnToProject;
const updateRidgePreview=()=>{const next=projectRidgeHeight(p,psWidth.value,psHeight.value,psPitch.value);document.querySelector("#psRidgeHeight").textContent=next===null?"Add width and eaves height":`${next.toFixed(2)} m`};
["psWidth","psHeight","psPitch"].forEach(fieldId=>document.querySelector(`#${fieldId}`).addEventListener("input",updateRidgePreview));
document.querySelector("#saveProjectSettings").onclick=()=>{
const name=psName.value.trim(),role=psRole.value.trim(),use=psUse.value,type=psType.value,address=psAddress.value.trim(),postcode=extractProjectPostcode(address),status=psStatus.value,length=psLength.value.trim(),width=psWidth.value.trim(),height=psHeight.value.trim(),roofPitch=Number(psPitch.value);
// 12 Dec 2026: temperature, reuse-the-surface and drawings questions removed from Project Details; heating, the surface and
// nearby buildings are asked on the Your project page. Saved values (temperatureCondition, requiredTemperatureC,
// intendsToReuseExistingBase, siteEvidenceAvailability) are kept as they are.
const steelFree=type==="Free-standing building";
if(!name||!role||!use||!type||!address)return alert("Enter the project name, your role in this project, building use, building type and proposed building site address.");
if([length,width,height].some(value=>value!==""&&(!Number.isFinite(Number(value))||Number(value)<=0)))return alert("Enter positive building dimensions, or leave an unknown dimension blank.");
if(!Number.isFinite(roofPitch)||roofPitch<PROJECT_ROOF_PITCH_MIN||roofPitch>PROJECT_ROOF_PITCH_MAX)return alert(`Roof pitch must be between ${PROJECT_ROOF_PITCH_MIN}° and ${PROJECT_ROOF_PITCH_MAX}°.`);
const siteAddressChanged=address!==p.address;
const nextFacts={...facts,role,buildingUse:use,buildingType:type,length,width,height,roofPitch:String(roofPitch)};
const nextAssessments={...(p.stage1Assessments&&typeof p.stage1Assessments==="object"?p.stage1Assessments:{})};
const steelSiteChanged=steelFree&&(siteAddressChanged||length!==String(facts.length||'')||width!==String(facts.width||''));
if((siteAddressChanged||steelSiteChanged)&&nextFacts.siteLayoutStatus){nextFacts.siteLayoutStatus="needs_reconfirmation";nextFacts.siteLayoutAddressChangedAt=now()}
if(steelFree&&(steelSiteChanged||height!==String(facts.height||'')||roofPitch!==projectRoofPitch(p))&&nextFacts.buildingDesignStatus){
  nextFacts.buildingDesignStatus="needs_reconfirmation";
}
const changed=name!==p.name||address!==p.address||postcode!==(p.postcode||"")||status!==(p.status||"Active")||JSON.stringify(nextFacts)!==JSON.stringify(facts)||JSON.stringify(nextAssessments)!==JSON.stringify(p.stage1Assessments||{});
Object.assign(p,{name,address,postcode,status,facts:nextFacts,stage1Assessments:nextAssessments});if(changed)p.history.push({at:now(),text:siteAddressChanged?"Project details updated — proposed building site address changed; Site Layout requires reconfirmation":"Project details updated"});if(typeof pcBuildingRegsRun==='function')pcBuildingRegsRun(p);if(steelFree&&p.backgroundChecks&&p.backgroundChecks.regsChecker&&typeof runRegsChecker==='function')runRegsChecker(p);save();route(returnRoute,p.id)
};
}
// Upload instructions and accepted formats (upload-guidance.js). Stage 1 boxes use only uploadTipsHTML();
// the Stage 2 missing-information panel is added only where Stage 2 is unlocked.
function uploadTipsHTML(options){return typeof UploadGuidance!=='undefined'?UploadGuidance.renderUploadTips(options):''}
function stage2GuidancePanelHTML(p){return typeof UploadGuidance!=='undefined'?UploadGuidance.renderStage2Panel(p):''}
// Stage 2 is unlocked once it is complete, opened in preview, or the cached billing check allows it. Unknown means not unlocked.
function stage2UploadsUnlocked(p){
  if(!p)return false;
  const hit=stage2AccessCached();
  if(stage2ComingSoon(hit&&hit.result))return false;
  if(p.stage2Complete||stage2PreviewActive(p.id))return true;
  return Boolean(p.stage1Complete&&hit&&hit.result&&hit.result.allowed===true)
}
// 29 Dec 2026: uploads only happen in Stage 2. Uploads open once Stage 1 is complete and Stage 2 is open for this project:
// Stage 2 completed, the Stage 2 preview opened, a Stage 2 page (already past the Stage 2 access check), or a paid plan confirmed by the access check.
// Before Stage 1 is complete, or while Stage 2 is coming soon, uploads stay closed (existing files stay visible).
const STAGE1_UPLOADS_IN_STAGE2='Got drawings or planning documents? You can upload them in Stage 2 for us to check.';
function stage2UploadsOpen(p){
  if(!p||!p.stage1Complete)return false;
  const hit=stage2AccessCached();
  if(stage2ComingSoon(hit&&hit.result))return false;
  if(p.stage2Complete||stage2PreviewActive(p.id))return true;
  // On a Stage 2 page the route itself has already passed the Stage 2 access check.
  if(['stage2','stage2Summary','stage2Report','quotes'].includes((location.hash.slice(1)||'').split('/')[0]))return true;
  return Boolean(hit&&hit.result&&hit.result.configured===true&&hit.result.allowed===true)
}
function stage1UploadsNoteHTML(){return `<p class="meta stage1-uploads-in-stage2">${STAGE1_UPLOADS_IN_STAGE2}</p>`}
// Writes a plain-text note into a status line that survives re-renders (looked up again by id). Never uses alert():
// if the page has no status line, an inline role="status" line is found or created next to the input (or at the top of the page).
function uploadNote(status,message,anchor){
 let live=status&&((status.id&&document.getElementById(status.id))||status);
 if(!live&&message){
  const host=anchor&&anchor.parentNode&&anchor.isConnected?anchor.parentNode:null;
  live=(host&&host.querySelector('[data-upload-note]'))||document.querySelector('[data-upload-note]');
  if(!live){
   live=document.createElement('p');live.className='meta';live.setAttribute('role','status');live.setAttribute('aria-live','polite');live.dataset.uploadNote='1';
   if(host)host.insertBefore(live,anchor.nextSibling);else if(typeof app!=='undefined'&&app)app.insertBefore(live,app.firstChild);else document.body.appendChild(live)
  }
 }
 if(live)live.textContent=message||''
}
async function uploadProjectFiles(p,input,refresh,status,opts){
 // Uploads only in Stage 2: nothing is stored or read while Stage 2 is not open.
 if(!stage2UploadsOpen(p)){input.value='';uploadNote(status,STAGE1_UPLOADS_IN_STAGE2,input);return}
 const stage=(opts&&opts.stage)||(p.stage1Complete?p.stage:'Stage 1');
 const files=[...input.files];if(!files.length)return;
 const guard=window.UploadGuard;
 const evidenceBefore=(p.evidence||[]).length;
 const notes=[],toRead=[];
 const room=uploadKey(stage)?Math.max(0,UPLOAD_LIMIT-uploadsUsed(p,stage)):Infinity;
 if(!room){uploadNote(status,UPLOAD_LIMIT_MSG,input);input.value='';return}
 input.disabled=true;uploadNote(status,'Uploading documents\u2026',input);
 let accepted=0;
 try{
  if(!guard)throw new Error('Upload checks did not load. Please refresh the page and try again.');
  for(const file of files){
   if(accepted>=room){notes.push(UPLOAD_LIMIT_MSG+' Only the first '+room+' file(s) will be uploaded.');break}
   const label=guard.sanitiseName(file.name);
   const prep=await guard.prepare(file);
   if(!prep.ok){notes.push(label+': '+prep.message);continue}
   let path=null;
   try{path=window.ProjectCheckPlatform?.enabled?await ProjectCheckPlatform.uploadProjectDocument(p.id,prep.file):null}
   catch(error){notes.push(label+': '+(error.message||'Document upload failed. Please try again.'));continue}
   const before=p.evidence.length;
   // The stored (possibly compressed) file is what gets uploaded; the untouched original is what is read.
   await addEvidenceFiles(p,[prep.original],stage,'Project document uploaded',m=>notes.push(m),[{name:prep.name,size:prep.file.size,type:prep.contentType}]);
   if(p.evidence.length>before){accepted++;if(path){p.evidence[before].storagePath=path;save()}toRead.push({entry:p.evidence[before],file:prep.original})}
  }
 }catch(error){notes.push(error.message||'Document upload failed. Please try again.')}
 finally{
  input.disabled=false;
  const unreadable=(p.evidence||[]).slice(evidenceBefore).some(entry=>/\.(doc|rtf)$/i.test(entry.name||'')&&entry.extractionStatus==='EXTRACTION_FAILED');
  if(unreadable)notes.push('This file is saved with your project, but its text could not be read automatically.');
  refresh();
  uploadNote(status,notes.join(' '),input);
  // Reading starts only now: each file is stored (a DWG is fetched by its storagePath) and any upload tag is set. Each file is read once.
  if(window.drawingReading)toRead.forEach(item=>drawingReading.start(p,item.entry,item.file))
 }
}
function projectDocuments(id){
if(!requireUser())return;const p=getP(id);if(!p)return route('dashboard');const docs=p.evidence||[],returnRoute=projectDocumentsReturnRoute||"stage1Workspace",uploadsOpen=stage2UploadsOpen(p);
app.innerHTML=`<div class="container customer-area project-management-page">${projectJourneyNav(p,"documents",returnRoute)}<div class="customer-heading"><div><div class="eyebrow">Project Documents</div><h1>${esc(p.name)}</h1><p class="meta">${uploadsOpen?'Upload and review':'Review'} the drawings and supporting evidence supplied for this project.</p></div></div>
${uploadsOpen?`<section class="card document-upload-card"><div><h2>Upload documents</h2><p class="meta">Upload anything you have for this project. You do not need to classify or interpret it. DWG files can be downloaded and opened in CAD software; online preview is not available.</p><p class="meta upload-ai-notice">Files you upload are read by AI to check them against your project. See our <a href="/privacy" data-route="privacy">Privacy Policy</a>.</p>${uploadTipsHTML()}<div id="projectStage2Guidance">${stage2UploadsUnlocked(p)?stage2GuidancePanelHTML(p):''}</div><p id="projectDocumentUploadStatus" role="status" aria-live="polite"></p></div><label class="btn green" for="projectDocumentFiles">Choose files</label><p class="meta">${uploadsLabel(p,p.stage1Complete?p.stage:'Stage 1')}</p><input id="projectDocumentFiles" type="file" multiple accept=".pdf,.docx,.doc,.rtf,.dwg,.png,.jpg,.jpeg" hidden></section>`:`<section class="card document-upload-card document-upload-closed"><div><h2>Documents</h2>${(p.stage1Complete&&stage2ComingSoon(stage2AccessCached()&&stage2AccessCached().result))?`<p class="meta stage2-coming-soon-note">${esc(STAGE2_COMING_SOON_MESSAGE)}</p>`:stage1UploadsNoteHTML()}<p id="projectDocumentUploadStatus" role="status" aria-live="polite"></p></div></section>`}
<section class="card management-card"><div class="document-register-heading"><div><h2>Your uploaded documents</h2><p class="meta">${docs.length} document(s) recorded</p></div><label class="field document-filter"><span>Document type</span><select id="documentDiscipline"><option>All disciplines</option><option>Architectural</option><option>Civils</option><option>Structural</option><option>Fire</option><option>Other</option></select></label></div>${docs.length?`<div class="document-table-wrap"><table class="document-register"><thead><tr><th>Document</th><th>Added</th><th>Discipline</th><th>Status</th><th>Actions</th></tr></thead><tbody>${docs.map((e,index)=>`<tr data-discipline="${esc(e.discipline||"Other")}"><td><strong>${esc(e.name)}</strong><small>Revision ${esc(e.revision||"1")}</small></td><td>${new Date(e.at).toLocaleDateString("en-GB")}</td><td><select class="document-discipline" id="documentDisciplineRow${index}" aria-label="Discipline for ${esc(e.name)}">${DOCUMENT_DISCIPLINES.map(d=>`<option ${(e.discipline||"Other")===d?"selected":""}>${d}</option>`).join("")}</select></td><td><span class="pill">${esc(e.documentStatus||"Current")}</span></td><td><div class="document-actions"><button class="btn secondary" type="button" onclick="viewProjectDocument('${p.id}',${index})">Download</button>${uploadsOpen?`<label class="btn secondary" for="replaceDocument${index}">Replace</label><input id="replaceDocument${index}" type="file" accept=".pdf,.docx,.doc,.rtf,.dwg,.png,.jpg,.jpeg" hidden>`:''}<button class="btn secondary document-delete" type="button" aria-label="Delete ${esc(e.name)}" onclick="deleteProjectDocumentEntry('${p.id}',${index})">Delete</button></div><small class="document-reading-status">${esc(documentReadingText(e))}</small></td></tr>`).join('')}</tbody></table><p class="meta document-filter-empty" id="documentFilterEmpty" hidden>No documents in this discipline. Change the filter or set a document's discipline in the list.</p></div>`:`<div class="document-empty"><h3>No documents uploaded yet</h3><p class="meta">${uploadsOpen?'Use Choose files above when drawings or supporting information are available.':'Documents you upload in Stage 2 will be listed here.'}</p></div>`}</section>
<div class="actions"><button class="btn secondary" onclick="returnFromProjectDocuments('${p.id}')">${returnRoute==="stage1Confirm"?"Back to Project Summary":"Back to project"}</button></div></div>`;
// Stage 2 guidance only for unlocked projects. If the billing check is not cached yet, ask once and fill the panel in.
if(p.stage1Complete&&!stage2UploadsUnlocked(p))stage2AccessCheck().then(()=>{const host=document.querySelector('#projectStage2Guidance');if(host&&!host.innerHTML&&stage2UploadsUnlocked(p))host.innerHTML=stage2GuidancePanelHTML(p)});
const filter=document.querySelector('#documentDiscipline');
// Documents saved without a discipline (every upload before the per-row selector
// existed) are treated as "Other" — same fallback the register row uses.
const applyDocumentFilter=()=>{
 const rows=[...document.querySelectorAll('.document-register tbody tr[data-discipline]')];
 rows.forEach(row=>{row.hidden=filter.value!=='All disciplines'&&row.dataset.discipline!==filter.value});
 const none=document.querySelector('#documentFilterEmpty');
 if(none)none.hidden=!rows.length||rows.some(row=>!row.hidden)
};
filter.value=projectDocumentFilter;
filter.onchange=()=>{projectDocumentFilter=filter.value;applyDocumentFilter()};
docs.forEach((entry,index)=>{
 const select=document.querySelector('#documentDisciplineRow'+index);
 if(select)select.onchange=()=>{
  entry.discipline=select.value;save();
  select.closest('tr').dataset.discipline=select.value;applyDocumentFilter()
 }
});
applyDocumentFilter();
const input=document.querySelector('#projectDocumentFiles');
if(input)input.onchange=()=>uploadProjectFiles(p,input,()=>projectDocuments(id),document.querySelector('#projectDocumentUploadStatus'));
// Stage 1 is complete but the Stage 2 access check is not cached yet: check once and re-draw if Stage 2 is open.
if(p.stage1Complete&&!uploadsOpen&&!stage2AccessCached())stage2AccessCheck().then(result=>{if((stage2UploadsOpen(p)||stage2ComingSoon(result))&&(location.hash||'').startsWith('#projectDocuments/'+id))projectDocuments(id)});
docs.forEach((entry,index)=>{
 const replaceInput=document.querySelector('#replaceDocument'+index);if(!replaceInput)return;
 replaceInput.onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  if(!stage2UploadsOpen(p)){event.target.value='';return}
  event.target.disabled=true;let failure='';
  try{
   if(!window.UploadGuard)throw new Error('Upload checks did not load. Please refresh the page and try again.');
   const prep=await UploadGuard.prepare(file);
   if(!prep.ok)throw new Error(UploadGuard.sanitiseName(file.name)+': '+prep.message);
   if(!window.ProjectCheckPlatform?.enabled)throw new Error('Sign in to keep a replacement file.');
   const result=typeof extractEvidenceText==='function'?await extractEvidenceText(prep.original):{text:null,status:'UNSUPPORTED',note:''};
   const path=await ProjectCheckPlatform.uploadProjectDocument(p.id,prep.file);
   const {versions=[],...previous}=entry;
   p.evidence[index]={...entry,name:prep.name,size:prep.file.size,type:prep.contentType,at:now(),storagePath:path,revision:String((Number(entry.revision)||1)+1),versions:[...versions,previous],extractedText:result.text,extractionStatus:result.status,extractionNote:result.note||'',drawingReading:undefined,reading:undefined};
   p.history.push({at:now(),text:'Document revision added: '+prep.name});
   if(typeof buildProjectEvidenceLedger==='function')buildProjectEvidenceLedger(p);
   if(typeof buildStage2Findings==='function')buildStage2Findings(p);
   if(typeof buildStage3Actions==='function')buildStage3Actions(p);
   save();
   if(window.drawingReading)drawingReading.start(p,p.evidence[index],prep.original);
  }catch(error){failure=error.message||'Document replacement failed. The existing record was retained.'}
  finally{projectDocuments(id);if(failure)uploadNote(document.querySelector('#projectDocumentUploadStatus'),failure,document.querySelector('#projectDocumentFiles'))}
 };
});
}
function showDeleteDocumentError(statusEl,id,index,entry,reason,opts){
 const host=statusEl||document.querySelector('#projectDocumentUploadStatus')||document.querySelector('#quoteStatus');
 if(!host)return;
 host.className='form-error upload-delete-error';
 host.setAttribute('role','alert');
 host.textContent='Could not delete "'+entry.name+'". The file was kept.'+(reason?' ('+reason+') ':' ');
 const retry=document.createElement('button');
 retry.type='button';retry.className='btn secondary upload-retry-btn';retry.textContent='Try again';
 retry.onclick=()=>deleteProjectDocumentEntry(id,index,{...(opts||{}),skipConfirm:true});
 host.appendChild(retry);
}
async function deleteProjectDocumentEntry(id,index,opts){
 const p=getP(id),entry=p?.evidence?.[index];if(!entry)return;
 if(!(opts&&opts.skipConfirm)&&!confirm('Delete "'+entry.name+'" from this project?'))return;
 const statusEl=document.querySelector('#projectDocumentUploadStatus')||document.querySelector('#quoteStatus');
 if(entry.storagePath&&window.ProjectCheckPlatform?.enabled&&typeof ProjectCheckPlatform.deleteProjectDocument==='function'){
  if(statusEl){statusEl.className='meta';statusEl.textContent='Deleting '+entry.name+'…'}
  let res=null;
  try{res=await ProjectCheckPlatform.deleteProjectDocument(p.id,entry)}
  catch(error){res={removed:false,error:(error&&error.message)||'Storage could not be reached.'}}
  if(!res||!res.removed){
   showDeleteDocumentError(statusEl,id,index,entry,res&&res.error,opts);
   return;
  }
 }
 const liveIndex=p.evidence.indexOf(entry);
 if(liveIndex>=0)p.evidence.splice(liveIndex,1);
 p.history=p.history||[];p.history.push({at:now(),text:'Project document deleted: '+entry.name});
 if(typeof buildProjectEvidenceLedger==='function')buildProjectEvidenceLedger(p);
 if(typeof buildStage2Findings==='function')buildStage2Findings(p);
 if(typeof buildStage3Actions==='function')buildStage3Actions(p);
 save();
 if(opts&&typeof opts.onDone==='function')return opts.onDone(entry);
 projectDocuments(p.id);
 uploadNote(document.querySelector('#projectDocumentUploadStatus'),'Deleted '+entry.name+'.')
}
async function viewProjectDocument(id,index){
 const p=getP(id),entry=p?.evidence?.[index];if(!entry)return;
 const say=m=>uploadNote(document.querySelector('#projectDocumentUploadStatus')||document.querySelector('#quoteStatus'),m);
 if(!window.ProjectCheckPlatform?.enabled)return say('Sign in to download the stored document.');
 const tab=window.open('about:blank','_blank');if(tab)tab.opener=null;
 try{
  const url=await ProjectCheckPlatform.projectDocumentUrl(id,entry);
  if(tab)tab.location.replace(url);else say('Allow pop-ups for Project Check, then select Download again.');
 }catch(error){if(tab)tab.close();say(error.message||'The stored document could not be opened.')}
}
function confirmProjectDeletion(id){
const p=getP(id);if(!p)return route('dashboard');
const previousBodyOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
const d=document.createElement('div');d.className='modal project-delete-modal';
d.innerHTML=`<div class="card delete-project-dialog" role="dialog" aria-modal="true" aria-labelledby="deleteProjectTitle" aria-describedby="deleteProjectWarning"><div class="eyebrow">Project settings</div><h2 id="deleteProjectTitle">Permanently delete ${esc(p.name||"this project")}?</h2><p id="deleteProjectWarning">This will permanently delete this project and its associated information. Once deleted, it cannot be retrieved.</p><div class="actions"><button type="button" class="btn secondary" id="cancelProjectDelete">Cancel</button><button type="button" class="btn delete-project-confirm" id="confirmProjectDelete">Delete permanently</button></div></div>`;
document.body.appendChild(d);
const close=()=>{d.remove();document.body.style.overflow=previousBodyOverflow};
const cancel=d.querySelector('#cancelProjectDelete'),confirm=d.querySelector('#confirmProjectDelete');
cancel.onclick=close;cancel.focus();
confirm.onclick=async()=>{
confirm.disabled=true;confirm.textContent='Deleting…';
try{
if(window.ProjectCheckPlatform?.enabled)await ProjectCheckPlatform.deleteProject(p.id);
state.projects=state.projects.filter(item=>!(item.id===p.id&&item.owner===state.user?.id));
save();close();route('dashboard')
}catch(e){confirm.disabled=false;confirm.textContent='Delete permanently';alert(e.message||'The project could not be deleted. Nothing else was changed.')}
};
}
// Evidence Intelligence Batch 1 — INTERNAL/DEV REVIEW SURFACE ONLY, not a
// customer-facing feature (see EVIDENCE-INTELLIGENCE-SPEC.md and
// MASTER-SPEC.md § "Question, Evidence & Rule Development governance").
// Rebuilds the ledger fresh on every visit (dev tool, not a persisted
// customer view) purely for inspection: which document produced which
// subject/value, its status/confidence, its page/section provenance, and
// whether it corroborates or conflicts with another document. This route
// reads p.evidenceRecords/p.evidence only — it never writes a Stage 1
// answer, Stage 2 finding, Stage 3 action or report.
function evidenceLedgerPage(id){
if(!requireUser())return;if(!isAdminUser()){route('dashboard');return}let p=getP(id);if(!p)return route('dashboard');
if(typeof buildProjectEvidenceLedger==='function')buildProjectEvidenceLedger(p);
if(typeof buildStage2Findings==='function')buildStage2Findings(p);
if(typeof buildStage3Actions==='function')buildStage3Actions(p);
let recs=p.evidenceRecords||[];
// Batch 3: one row per generated Stage 2 finding — internal/dev-only, full
// detail (never shown to customers; see stage2Summary() for the restrained
// customer-facing summary-only version).
// Batch 4 (2026-08-26): Package/scope, Discrepancy/Authority/Missing-
// evidence reference counts, and Apparent responsibility/Interface columns
// appended — internal/dev-only, same as every other Batch 1-4 addition to
// this page.
let findingRows=Object.values(p.stage2Findings||{}).map(f=>`<tr><td>${esc(f.finding_id)}</td><td>${esc(f.category)}</td><td><span class="pill">${esc(f.finding_status)}</span></td><td>${esc(f.customer_facing_summary)}</td><td class="meta">${esc(f.internal_detail)}</td><td>${f.supporting_evidence_ids.length}${f.conflicting_evidence_ids.length?` (conflict: ${f.conflicting_evidence_ids.length})`:''}</td><td>${esc(f.confidence)}</td><td class="meta">${f.information_still_required.map(esc).join('; ')||'—'}</td><td>${f.stage3_candidate?'Yes':'No'}</td><td class="meta">${f.resolved_at?'Resolved '+new Date(f.resolved_at).toLocaleString():'—'}</td><td class="meta">${(f.package||[]).join(', ')||'—'}${f.scope?' / '+esc(f.scope):''}</td><td class="meta">${(f.discrepancy_ids||[]).length}D / ${(f.authority_requirement_ids||[]).length}A / ${(f.missing_evidence_ids||[]).length}M</td><td class="meta">${esc(f.apparent_responsibility||'—')}${f.interface_summary?'<br>'+esc(f.interface_summary):''}</td><td class="meta">${esc(f.unresolved_reason||'—')}</td></tr>`).join('');
// Batch 4: one row per generated Stage 3 action — internal/dev-only, full
// detail (never shown to customers; see stage3Actions() for the restrained,
// entitlement-gated customer-facing version).
// Batch 4 (2026-08-26): Package/scope, Discrepancy/Authority/Missing-
// evidence reference counts, Interface, and Evidence required to close
// columns appended.
// Batch 5 (2026-08-26): Customer-facing status column appended, using the
// SAME stage3CustomerStatusLabel()/STAGE3_STATUS_LABEL mapping the real
// customer view uses — lets a reviewer directly compare internal vs.
// customer-facing status without opening the entitlement-gated page.
let actionRows=Object.values(p.stage3Actions||{}).map(a=>`<tr><td>${esc(a.action_id)}</td><td>${esc(a.source_finding_id)}</td><td>${esc(a.category)}</td><td><span class="pill">${esc(a.action_status)}</span></td><td class="meta">${esc(stage3CustomerStatusLabel(a,p))}</td><td>${esc(a.customer_facing_action)}</td><td class="meta">${(a.required_information||[]).map(esc).join('; ')||'—'}</td><td class="meta">${esc(a.likely_responsible_party||'—')}</td><td>${a.supporting_evidence_ids.length}</td><td class="meta">${esc(a.completion_criteria||'—')}</td><td>${a.completion_evidence_ids.length?a.completion_evidence_ids.join(', '):'—'}</td><td class="meta">${(a.history||[]).map(h=>new Date(h.at).toLocaleString()+': '+esc(h.text)).join('<br>')}</td><td class="meta">${(a.package||[]).join(', ')||'—'}${a.scope?' / '+esc(a.scope):''}</td><td class="meta">${(a.discrepancy_ids||[]).length}D / ${(a.authority_requirement_ids||[]).length}A / ${(a.missing_evidence_ids||[]).length}M</td><td class="meta">${esc(a.interface_summary||'—')}</td><td class="meta">${(a.evidence_required_to_close||[]).map(esc).join('; ')||'—'}</td><td class="meta">${esc(a.planning_gate||'—')}${a.approved_baseline_context&&a.approved_baseline_context.length?'<br>Baseline: '+a.approved_baseline_context.map(d=>esc(d.drawing_number+' Rev '+d.revision)).join(', '):''}</td></tr>`).join('');
// Evidence Meaning/Provenance/Maturity enhancement (2026-08-26): 3 extra
// internal-only columns — evidence function(s), evidence maturity (with a
// "(capped)" marker when a same-document integrity limitation held it back
// from its natural higher state — see deriveEvidenceMaturity(), evidence.js),
// and document integrity flags. Still the same internal/dev-only route as
// every other Batch 1-4 column on this page — no customer-facing surface.
// Batch 2A (2026-08-26): Package column appended to the Documents table
// (document-level, multi-label); Scope column appended to the extracted
// records table (fact-level, narrower than the document's package). Still
// the same internal/dev-only route as every other Batch 1/1B/2/2A column —
// no customer-facing surface.
// Planning Batch 1 (2026-08-26): Planning type/drawing-status column
// appended — internal/dev-only, same as every other addition to this page.
let docRows=(p.evidence||[]).map(e=>`<tr><td>${esc(e.name)}</td><td>${esc(e.documentType||'—')}</td><td>${esc(e.documentTypeConfidence||'—')}</td><td><span class="pill">${esc(e.extractionStatus||'UNSUPPORTED')}</span></td><td class="meta">${esc(e.extractionNote||'')}</td><td class="meta">${(e.evidenceFunctions||[]).length?e.evidenceFunctions.map(f=>esc(f.function)+' ('+esc(f.confidence)+(f.source==='filename'?', filename':'')+')').join('<br>'):'—'}</td><td class="meta">${(e.evidenceMaturity||[]).length?e.evidenceMaturity.map(m=>esc(m.function)+' → '+esc(m.maturity)+(m.capped?' (capped)':'')).join('<br>'):'—'}</td><td class="meta">${(e.documentIntegrityFlags||[]).length?e.documentIntegrityFlags.map(f=>esc(f.detail)).join('<br>'):'—'}</td><td class="meta">${(e.packages||[]).length?e.packages.map(pk=>esc(pk.package)+' ('+esc(pk.confidence)+', '+esc(pk.source)+')').join('<br>'):'—'}</td><td class="meta">${e.planningDocumentType?esc(e.planningDocumentType)+(e.planningDocumentTypeConfidence?' ('+esc(e.planningDocumentTypeConfidence)+')':''):'—'}${e.planningDrawingStatus?'<br>'+esc(e.planningDrawingStatus):''}</td></tr>`).join('');
let recRows=recs.map(r=>`<tr><td>${esc(r.source_file)}</td><td>${esc(r.subject)}</td><td>${esc(r.extracted_value)}${r.unit?' '+esc(r.unit):''}</td><td><span class="pill">${esc(r.evidence_status)}</span></td><td>${esc(r.confidence)}</td><td>${esc(r.source_page_or_section)}</td><td>${r.corroborates.length?`Corroborates: ${r.corroborates.length}`:''}${r.corroborates.length&&r.conflicts_with.length?'<br>':''}${r.conflicts_with.length?`<b>Conflicts: ${r.conflicts_with.length}</b>`:''}</td><td class="meta">${esc(r.scope||'—')}</td></tr>`).join('');
// Batch 2B (2026-08-26): internal/dev-only Parties & Relationships tables —
// same not-customer-facing route as every other Batch 1/2A/2B column. Party
// names are shown alongside their type; relationships show type, package(s),
// scope, party_to/party_from (resolved back to a readable name), explicit/
// inferred/unclear, confidence, source, exclusion/limit and any interface
// cross-references — never anything beyond what buildProjectResponsibilityModel()
// (evidence.js) actually produced.
let parties=p.parties||{};
let partyName=id=>parties[id]?`${esc(parties[id].party_name)} (${esc(parties[id].party_type)})`:esc(id||'—');
let partyRows=Object.values(parties).map(pt=>`<tr><td>${esc(pt.party_name)}</td><td>${esc(pt.party_type)}</td><td>${esc(pt.confidence)}</td><td class="meta">${esc(pt.notes||'—')}</td><td>${(pt.source_evidence_ids||[]).length}</td></tr>`).join('');
let relRows=(p.relationships||[]).map(r=>`<tr><td><span class="pill${r.relationship_type==='RESPONSIBILITY_UNCLEAR'?' warn':''}">${esc(r.relationship_type)}</span></td><td class="meta">${(r.package||[]).join(', ')||'—'}</td><td class="meta">${esc(r.scope||'—')}</td><td>${partyName(r.party_to)}</td><td>${r.party_from?partyName(r.party_from):'—'}</td><td>${esc(r.explicit_or_inferred)}</td><td>${esc(r.confidence)}</td><td class="meta">${(r.source_files||[]).join(', ')}</td><td class="meta">${esc(r.exclusions_or_limits||'—')}</td><td class="meta">${(r.interface_with||[]).length?r.interface_with.map(partyName).join('<br>'):'—'}</td><td class="meta">${esc(r.notes||'—')}</td></tr>`).join('');
// Batch 3 (2026-08-26): internal/dev-only Discrepancies, Authority
// requirements and Missing evidence tables — same not-customer-facing route
// as every other Batch 1/2A/2B/3 section on this page.
let discRows=(p.discrepancies||[]).map(d=>`<tr><td><span class="pill${d.discrepancy_type==='MATERIAL_CONFLICT'?' warn':''}">${esc(d.discrepancy_type)}</span></td><td class="meta">${esc(d.subject)}</td><td class="meta">${(d.package||[]).join(', ')||'—'}${d.scope?' / '+esc(d.scope):''}</td><td class="meta">${(d.source_files||[]).join(', ')}</td><td class="meta">${esc(d.earlier_value)} → ${esc(d.later_value)}</td><td class="meta">${esc(d.comparison_basis)}</td><td class="meta">${esc(d.consequence_if_unresolved)}</td><td>${d.requires_human_confirmation?'Yes':'No'}</td></tr>`).join('');
let reqRows=(p.authorityRequirements||[]).map(r=>`<tr><td>${esc(r.authority_name)}</td><td class="meta">${esc(r.requirement_text)}</td><td class="meta">${(r.package||[]).join(', ')||'—'}${r.scope?' / '+esc(r.scope):''}</td><td><span class="pill">${esc(r.status)}</span></td><td class="meta">${(r.response_evidence_ids||[]).join(', ')||'—'}</td><td class="meta">${(r.apparent_acceptance_evidence_ids||[]).concat(r.closure_evidence_ids||[]).join(', ')||'—'}</td></tr>`).join('');
let missRows=(p.missingEvidence||[]).map(m=>`<tr><td class="meta">${esc(m.subject)}</td><td class="meta">${esc(m.expected_evidence_type)}</td><td class="meta">${esc(m.why_expected)}</td><td><span class="pill${m.status==='MISSING'?' warn':''}">${esc(m.status)}</span></td><td class="meta">${(m.related_requirement_ids||[]).length||(m.related_relationship_ids||[]).length?`${(m.related_requirement_ids||[]).length} requirement(s), ${(m.related_relationship_ids||[]).length} relationship(s)`:'—'}</td></tr>`).join('');
// Batch 2: one row per EXISTING Stage 1 question, purely read-only inspection
// of assessStage1QuestionEvidence() (evidence.js) — never mutates anything.
let s1Rows=(typeof assessStage1QuestionEvidence==='function'?stage1Questions:[]).map(q=>{
let a=assessStage1QuestionEvidence(p,q[0]);
let mapped=a.mapping?a.mapping.subjects.join(', '):(a.contextRecords&&a.contextRecords.length?'(context only) '+STAGE1_CONTEXT_MAP.find(m=>m.question===q[0]).subjects.join(', '):'—');
let evidenceStatusCol=a.proposedRecord?a.proposedRecord.evidence_status:(a.conflictingRecord?a.conflictingRecord.evidence_status:(a.conflictRecords?a.conflictRecords.map(r=>r.evidence_status).join(', '):'—'));
let confCol=a.proposedRecord?a.proposedRecord.confidence:(a.conflictingRecord?a.conflictingRecord.confidence:'—');
let proposedCol=a.proposedValue!=null?a.proposedValue:(a.conflictProposedValue!=null?a.conflictProposedValue:(a.conflictRecords?a.conflictRecords.map(r=>r.extracted_value).join(' / '):'—'));
let confirmCol=a.assistState?`${esc(a.assistState.status)}${a.assistState.confirmedAt?' ('+new Date(a.assistState.confirmedAt).toLocaleString()+')':''}${a.assistState.correctedAt?' ('+new Date(a.assistState.correctedAt).toLocaleString()+')':''}`:'—';
let conflictCol=a.status==='CONFLICTING_EVIDENCE'?'<b>CONFLICT</b>':'—';
return `<tr><td>${esc(q[1])}</td><td>${esc(a.existingAnswer||'—')}</td><td class="meta">${esc(mapped)}</td><td>${esc(String(evidenceStatusCol))}</td><td>${esc(String(confCol))}</td><td>${esc(String(proposedCol))}</td><td><span class="pill">${esc(a.status)}</span></td><td class="meta">${confirmCol}</td><td>${conflictCol}</td></tr>`
}).join('');
app.innerHTML=`<div class="container"><div class="pagehead"><div><div class="eyebrow">Internal / development review only — not shown to customers</div><h1>Evidence ledger — ${esc(p.name)}</h1><p class="meta">Evidence Intelligence Batch 1/1B/2/3/4: extraction, provenance, cross-document checking, Stage 1 evidence assistance, Stage 2 evidence reasoning and Stage 3 action generation. Detailed Stage 3 actions only ever become customer-visible via the existing paid Stage 3 Solutions entitlement (route('stage3', id), gated on p.plan) — this page does not affect pricing, maps, drawings or reports outside the specific restrained cards authorised in Batch 3/4.</p></div><button class="btn secondary" onclick="route('project','${esc(id)}')">Back to project</button></div>
<div class="card"><h3>Documents</h3><p class="meta">Plain-text files, real PDFs and real DOCX files have their actual content read and classified. Image-only/scanned PDFs are marked OCR_REQUIRED (not OCR'd here). Any other/malformed file is marked UNSUPPORTED or EXTRACTION_FAILED — no content is ever fabricated.</p>${p.evidence&&p.evidence.length?`<div style="overflow-x:auto"><table><thead><tr><th>File</th><th>Document type</th><th>Confidence</th><th>Extraction status</th><th>Extraction note</th><th>Evidence function</th><th>Evidence maturity</th><th>Integrity limitations</th><th>Package(s)</th><th>Planning type/drawing status</th></tr></thead><tbody>${docRows}</tbody></table></div>`:'<p class="meta">No files uploaded yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Stage 1 evidence assistance</h3><p class="meta">Question → Customer answer → Mapped evidence → Evidence status → Confidence → Proposed answer → Confirmation state → Conflict state. Only ${STAGE1_EVIDENCE_MAP.length} of ${stage1Questions.length} Stage 1 questions currently have a governed evidence mapping (see the task report for every question individually evaluated and why the rest were not mapped) — the other rows correctly show "—".</p>${s1Rows?`<div style="overflow-x:auto"><table><thead><tr><th>Question</th><th>Customer answer</th><th>Mapped evidence subject(s)</th><th>Evidence status</th><th>Confidence</th><th>Proposed answer</th><th>Assist status</th><th>Confirmation state</th><th>Conflict</th></tr></thead><tbody>${s1Rows}</tbody></table></div>`:'<p class="meta">Not available.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Stage 2 findings (${Object.keys(p.stage2Findings||{}).length})</h3><p class="meta">Finding → Category → Status → Customer-facing summary → Internal detail → Supporting evidence → Confidence → Information still required → Stage 3 candidate → Resolved. The customer only ever sees the "Customer-facing summary" column (via the Stage 2 "Evidence-based observations" card) — nothing else on this page is shown to customers.</p>${findingRows?`<div style="overflow-x:auto"><table><thead><tr><th>Finding</th><th>Category</th><th>Status</th><th>Customer-facing summary</th><th>Internal detail</th><th>Supporting evidence</th><th>Confidence</th><th>Information still required</th><th>Stage 3 candidate</th><th>Resolved</th><th>Package/scope</th><th>Discrepancy/Authority/Missing</th><th>Apparent responsibility/Interface</th><th>Unresolved reason</th></tr></thead><tbody>${findingRows}</tbody></table></div>`:'<p class="meta">No Stage 2 findings yet — none of the evidence subjects with a governed finding rule have matching (non-low-confidence) evidence on this project.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Stage 3 actions (${Object.keys(p.stage3Actions||{}).length})</h3><p class="meta">Action → Source finding → Category → Status → Customer-facing action → Required information → Likely responsible party → Supporting evidence → Completion criteria → Completion evidence → History. Only ${ACTION_RULES.length} of the Stage 2 finding keys have a governed action rule (some findings — e.g. a well-corroborated confirmed slab spec, or a budget-estimate/structural-info/groundworks-scope note — deliberately never generate an action; see the task report). The customer only ever sees Customer-facing action / Required information / Likely responsible party / Status (via the entitlement-gated Stage 3 page) — nothing else here is shown to customers.</p>${actionRows?`<div style="overflow-x:auto"><table><thead><tr><th>Action</th><th>Source finding</th><th>Category</th><th>Status</th><th>Customer-facing status</th><th>Customer-facing action</th><th>Required information</th><th>Likely responsible party</th><th>Supporting evidence</th><th>Completion criteria</th><th>Completion evidence</th><th>History</th><th>Package/scope</th><th>Discrepancy/Authority/Missing</th><th>Interface</th><th>Evidence required to close</th><th>Planning gate/baseline</th></tr></thead><tbody>${actionRows}</tbody></table></div>`:'<p class="meta">No Stage 3 actions yet — no Stage 2 finding currently qualifies (stage3_candidate: true, not suppressed by a governed rule).</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Extracted evidence records (${recs.length})</h3><p class="meta">Document → Subject → Extracted value → Status → Confidence → Page/section → Corroboration/conflict</p>${recs.length?`<div style="overflow-x:auto"><table><thead><tr><th>Document</th><th>Subject</th><th>Extracted value</th><th>Status</th><th>Confidence</th><th>Page/section</th><th>Corrob. / conflict</th><th>Scope</th></tr></thead><tbody>${recRows}</tbody></table></div>`:'<p class="meta">No text-readable evidence documents on this project yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Parties (${Object.keys(parties).length})</h3><p class="meta">Party → Type → Confidence → Notes → Mentioned by (relationship count). Never invented independently of a relationship that actually mentions the party.</p>${partyRows?`<div style="overflow-x:auto"><table><thead><tr><th>Party</th><th>Type</th><th>Confidence</th><th>Notes</th><th>Mentioned by</th></tr></thead><tbody>${partyRows}</tbody></table></div>`:'<p class="meta">No parties identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Relationships (${(p.relationships||[]).length})</h3><p class="meta">Type → Package(s) → Scope → Party → Party (from) → Explicit/Inferred/Unclear → Confidence → Source file(s) → Exclusion/limit → Interface → Notes. RESPONSIBILITY_UNCLEAR rows record a genuine cross-document conflict — both original relationships are preserved elsewhere in this table, never silently resolved. Assistance/information-provision relationships (ASSISTED_BY/INFORMATION_PROVIDED_BY) are never promoted into a responsibility relationship by any code in this system.</p>${relRows?`<div style="overflow-x:auto"><table><thead><tr><th>Type</th><th>Package(s)</th><th>Scope</th><th>Party</th><th>Party (from)</th><th>Explicit/Inferred</th><th>Confidence</th><th>Source file(s)</th><th>Exclusion/limit</th><th>Interface</th><th>Notes</th></tr></thead><tbody>${relRows}</tbody></table></div>`:'<p class="meta">No responsibility relationships identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Discrepancies (${(p.discrepancies||[]).length})</h3><p class="meta">Type → Subject → Package/scope → Sources → Earlier → Later value → Basis → Consequence if unresolved → Requires confirmation. Interprets pairs Batch 1's own cross-document conflict detection already linked — both original evidence records remain intact and unaltered elsewhere on this page; never a chosen winner.</p>${discRows?`<div style="overflow-x:auto"><table><thead><tr><th>Type</th><th>Subject</th><th>Package/scope</th><th>Sources</th><th>Earlier → Later value</th><th>Basis</th><th>Consequence if unresolved</th><th>Requires confirmation</th></tr></thead><tbody>${discRows}</tbody></table></div>`:'<p class="meta">No discrepancies identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Authority requirements (${(p.authorityRequirements||[]).length})</h3><p class="meta">Authority → Requirement → Package/scope → Status → Response evidence → Acceptance/closure evidence. A response does not automatically mean satisfied; acceptance/closure require genuine authority-acceptance wording from a document with no integrity limitation.</p>${reqRows?`<div style="overflow-x:auto"><table><thead><tr><th>Authority</th><th>Requirement</th><th>Package/scope</th><th>Status</th><th>Response evidence</th><th>Acceptance/closure evidence</th></tr></thead><tbody>${reqRows}</tbody></table></div>`:'<p class="meta">No authority requirements identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Missing evidence (${(p.missingEvidence||[]).length})</h3><p class="meta">Subject → Expected evidence → Why expected → Status → Related requirements/relationships. A small, context-triggered rule table — never an uncontrolled checklist; a rule only appears here at all when its specific triggering context exists on this project.</p>${missRows?`<div style="overflow-x:auto"><table><thead><tr><th>Subject</th><th>Expected evidence</th><th>Why expected</th><th>Status</th><th>Related</th></tr></thead><tbody>${missRows}</tbody></table></div>`:'<p class="meta">No missing-evidence context triggered on this project.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Stage 3 Impact Register (${(state.stage3ImpactRegister||[]).length}) — GLOBAL, not project-specific</h3><p class="meta">Internal governance/development mechanism (Batch 5) for the still-outstanding manual Stage 1/Stage 2 question review — records how a future question change would ripple through evidence subject → package/scope → finding logic → action logic → Stage 3 consequence, so Stage 3 doesn't need to be redesigned again when that review happens. This list is GLOBAL (concerns the shared Stage 1/2 questions, not this one project). It started empty at Batch 5; the Planning Batch 2 Impact Register correction (2026-08-26) seeds exactly 4 authorised entries (future-consequence notes only — no logic they describe is implemented) via seedPlanningBatch2ImpactRegisterEntries(), deduplicated on reload/rebuild by each entry's own dedupe_key — see createStage3ImpactRegisterEntry()/addStage3ImpactRegisterEntry() in evidence.js.</p>${(state.stage3ImpactRegister||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Stage</th><th>Question</th><th>Change type</th><th>Affected subject</th><th>Affected package/scope</th><th>Affected finding logic</th><th>Affected action logic</th><th>Stage 3 consequence</th><th>Review status</th><th>Notes</th></tr></thead><tbody>${state.stage3ImpactRegister.map(e=>`<tr><td>${esc(e.stage||'—')}</td><td>${esc(e.question_id||'—')}</td><td>${esc(e.change_type||'—')}</td><td>${esc(e.affected_evidence_subject||'—')}</td><td class="meta">${(e.affected_package||[]).join(', ')||'—'}${e.affected_scope?' / '+esc(e.affected_scope):''}</td><td class="meta">${esc(e.affected_finding_logic||'—')}</td><td class="meta">${esc(e.affected_action_logic||'—')}</td><td class="meta">${esc(e.stage3_consequence||'—')}</td><td><span class="pill">${esc(e.review_status)}</span></td><td class="meta">${esc(e.notes||'—')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">No entries yet — none have been recorded, and none should be invented ahead of the actual manual question review.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Planning lifecycle (internal only)</h3><p class="meta">Planning Batch 1-2 (2026-08-26): signal only — now also surfaced, restrained, on the customer-facing Stage 2 page (see "Planning" card there) as of Planning Batch 2. APPROVED-family statuses require a genuine, integrity-checked authority decision — never inferred from a form/acknowledgement/consultee support/officer correspondence/statement/drawing title/filename/customer statement. FAVOURABLE_FORMAL_DECISION_PENDING requires every one of the governing brief's 7 conditions (Planning Batch 2 §5) — never a thin signal like "time has passed" or "one consultee said no objection".</p>${p.planningLifecycle?`<p><span class="pill">${esc(p.planningLifecycle.status)}</span></p><p class="meta">${esc(p.planningLifecycle.reason)}</p>${(p.planningLifecycle.evidence_files||[]).length?`<p class="meta">Evidence: ${p.planningLifecycle.evidence_files.map(esc).join(', ')}</p>`:''}`:'<p class="meta">Not computed.</p>'}${p.planningPortalReference?`<p class="meta">Application reference: ${esc(p.planningPortalReference.application_reference||'—')} · Authority: ${esc(p.planningPortalReference.authority_name||'—')}</p>`:''}</div>
<div class="card" style="margin-top:16px"><h3>Planning portal source (internal only)</h3><p class="meta">Planning Batch 5 (2026-08-26): provider-independent portal-source model — identity/reference fields update automatically and safely (no network activity); an actual retrieval attempt only ever happens when explicitly triggered below. The only adapter shipped in production honestly reports MANUAL_REVIEW_REQUIRED/RETRIEVAL_BLOCKED — this application cannot safely reach a real council portal from the browser without an insecure proxy, which it deliberately does not use. A blocked/failed check is never shown as "no documents".</p>${p.planningPortalSource?`<p><span class="pill">${esc(p.planningPortalSource.retrieval_status)}</span> <span class="meta">Identity: ${esc(p.planningPortalSource.identity_confidence)}</span></p><p class="meta">Authority: ${esc(p.planningPortalSource.authority_name||'—')} · Reference: ${esc(p.planningPortalSource.application_reference||'—')} · Provider: ${esc(p.planningPortalSource.provider_type||'—')}</p><p class="meta">${esc(p.planningPortalSource.notes||'')}</p>${p.planningPortalSource.last_checked_at?`<p class="meta">Last checked: ${new Date(p.planningPortalSource.last_checked_at).toLocaleString()}</p>`:''}${(p.planningPortalSource.retrieval_limitations||[]).length?`<p class="meta"><b>Retrieval limitations:</b> ${p.planningPortalSource.retrieval_limitations.map(esc).join(' ')}</p>`:''}${(p.planningPortalSource.documents_discovered||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Title</th><th>Category</th><th>Relevant</th><th>New</th><th>Ingested</th><th>Duplicate</th></tr></thead><tbody>${p.planningPortalSource.documents_discovered.map(d=>`<tr><td class="meta">${esc(d.title||d.source_document_id||'—')}</td><td class="meta">${esc(d.category||'—')}</td><td>${d.relevant?'Yes':'No'}</td><td>${d.is_new?'Yes':'No'}</td><td>${d.ingested?'Yes':'No'}</td><td>${d.duplicate_of_existing?'Yes':'No'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">No documents discovered yet.</p>'}<div class="actions" style="margin-top:8px"><button class="btn secondary" onclick="checkPlanningPortalSource('${esc(id)}')">Check planning source</button></div>`:'<p class="meta">Not yet computed.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Planning consultee responses (${(p.planningConsulteeResponses||[]).length})</h3><p class="meta">Source file → Consultee body → Meaning(s) → Note. "No observations"/"no objection" are never rendered as planning approval; a recommended condition is never rendered as a refusal risk.</p>${(p.planningConsulteeResponses||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Source file</th><th>Consultee body</th><th>Meaning(s)</th><th>Note</th></tr></thead><tbody>${p.planningConsulteeResponses.map(r=>`<tr><td>${esc(r.source_file)}</td><td>${esc(r.consultee_body||'—')}</td><td>${(r.meanings||[]).join(', ')}</td><td class="meta">${esc(r.note)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">None identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Public / community objections (${(p.planningObjections||[]).length})</h3><p class="meta">Recorded separately from technical/statutory consultee responses — never merged. Weight/reason (Planning Batch 2, 2026-08-26) assess planning relevance and corroboration only — never whether the objector is "right".</p>${(p.planningObjections||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Source file</th><th>Source type</th><th>Subject(s)</th><th>Weight</th><th>Weight reason</th></tr></thead><tbody>${p.planningObjections.map(o=>`<tr><td>${esc(o.source_file)}</td><td>${esc(o.source_type)}</td><td>${(o.subjects||[]).join(', ')}</td><td><span class="pill">${esc(o.weight||'—')}</span></td><td class="meta">${esc(o.weight_reason||'—')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">None identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Sensitive receptors (${(p.planningSensitiveReceptors||[]).length})</h3><p class="meta">Planning Batch 2 (2026-08-26): only ever recorded where the evidence itself mentions a receptor — never assumed for every industrial project. ${p.planningNoReceptorEvidenceNoted?'This project\'s own evidence explicitly notes an established industrial/commercial estate context with no residential/sensitive receptor identified.':'No explicit "established industrial estate, no receptor" wording has been noted on this project yet.'}</p>${(p.planningSensitiveReceptors||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Source file</th><th>Type</th><th>Relationship</th><th>Note</th></tr></thead><tbody>${p.planningSensitiveReceptors.map(r=>`<tr><td>${esc(r.source_file)}</td><td>${esc(r.type)}</td><td>${esc(r.relationship)}</td><td class="meta">${esc(r.note)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">None identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Planning conditions / informatives / requirements (${(p.planningRequirements||[]).length})</h3><p class="meta">Type(s) are read from the decision notice's own Condition/Informative structure — never guessed from an isolated keyword. A Building Control mention is flagged separately, never folded into planning approval.</p>${(p.planningRequirements||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Source file</th><th>Item</th><th>Type(s)</th><th>Text</th><th>Building Control separate note</th></tr></thead><tbody>${p.planningRequirements.map(r=>`<tr><td>${esc(r.source_file)}</td><td>${esc(r.item_number||'—')}</td><td>${(r.types||[]).join(', ')}</td><td class="meta">${esc(r.requirement_text)}</td><td>${r.building_control_separate_note?'Yes':'No'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">None identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Approved drawing baseline (${(p.planningDrawings||[]).length})</h3><p class="meta">The latest APPLICABLE authority-approved revision controls the baseline — never simply the newest file uploaded. Earlier revisions are retained here as historical evidence, never deleted.</p>${(p.planningDrawings||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Drawing number</th><th>Revision</th><th>Title</th><th>Decision source</th><th>Decision date</th><th>Status</th><th>Current baseline?</th></tr></thead><tbody>${p.planningDrawings.map(d=>`<tr><td>${esc(d.drawing_number)}</td><td>${esc(d.revision)}</td><td class="meta">${esc(d.drawing_title)}</td><td class="meta">${esc(d.decision_source_file)}</td><td>${esc(d.decision_date||'—')}</td><td><span class="pill">${esc(d.status)}</span></td><td>${d.is_current_baseline?'Yes':'No'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">None identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Activity progression (internal only)</h3><p class="meta">Planning Batch 3 (2026-08-26): COMMERCIAL/PROGRAMME-RISK guidance only — never a legal permission state. A favourable outlook alone never authorises physical commencement (governing safeguard, enforced structurally, not just documented).</p>${p.planningActivityProgression?`<div style="overflow-x:auto"><table><thead><tr><th>Activity</th><th>Status</th><th>Commercial exposure</th><th>Reason</th></tr></thead><tbody>${Object.keys(p.planningActivityProgression).map(k=>{const a=p.planningActivityProgression[k];return `<tr><td>${esc(k)}</td><td><span class="pill">${esc(a.status)}</span></td><td>${esc(a.commercial_exposure||'—')}</td><td class="meta">${esc(a.reason||'—')}</td></tr>`}).join('')}</tbody></table></div>`:'<p class="meta">Not computed.</p>'}${p.planningMostRestrictiveGate?`<p class="meta">Most restrictive current applicable gate: <span class="pill">${esc(p.planningMostRestrictiveGate.gate)}</span> — ${esc(p.planningMostRestrictiveGate.reason)}</p>`:'<p class="meta">Most restrictive current applicable gate: none identified.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Planning issue gates (${(p.planningIssueGates||[]).length})</h3><p class="meta">"What does this issue actually stop?" — issue-level gates, never collapsed into one generic project status. Every gate remains individually inspectable here regardless of the single most-restrictive headline above.</p>${(p.planningIssueGates||[]).length?`<div style="overflow-x:auto"><table><thead><tr><th>Source type</th><th>Source</th><th>Gate</th><th>Reason</th></tr></thead><tbody>${p.planningIssueGates.map(g=>`<tr><td>${esc(g.source_type)}</td><td class="meta">${esc(g.source_file||g.source_id||'—')}</td><td><span class="pill">${esc(g.gate)}</span></td><td class="meta">${esc(g.reason)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="meta">None identified yet.</p>'}</div>
<div class="card" style="margin-top:16px"><h3>Raw ledger (JSON, for full inspection)</h3><pre style="white-space:pre-wrap;font-size:12px;max-height:420px;overflow:auto;background:var(--soft);padding:12px;border-radius:8px">${esc(JSON.stringify(recs,null,2))}</pre></div>
</div>`
}
// Planning Batch 5 (2026-08-26): the ONE explicit, deliberately-triggered
// refresh boundary — never called automatically (no timers/background
// monitoring/server cron anywhere in this app). Internal/dev-only button,
// see evidenceLedgerPage() above. Uses the default (null) adapter, so in
// this production build it always honestly reports MANUAL_REVIEW_REQUIRED/
// RETRIEVAL_BLOCKED rather than fabricating a retrieval — see
// createNullPlanningPortalAdapter() in evidence.js.
function checkPlanningPortalSource(id){
if(!requireUser())return;if(!isAdminUser()){route('dashboard');return}let p=getP(id);if(!p)return;
if(typeof refreshPlanningPortalSource==='function')refreshPlanningPortalSource(p);
save();
evidenceLedgerPage(id);
}

// Stage 1 Question Reduction (2026-09-01, Architect + SPA authorised —
// see MASTER-SPEC.md § "Stage 1" and CHANGELOG.md § "2026-09-01 — Stage 1
// question reduction (17 -> 12)" for the full audit trail): the sequential
// customer-facing questionnaire dropped from 17 to 12 questions. FIVE
// questions were removed from THIS array — 'name', 'role', 'width',
// 'length', 'height' — but their fact keys, reasoning, evidence mappings
// (see STAGE1_EVIDENCE_MAP/FACT_RULES in evidence.js — width/length are
// UNCHANGED and still fact-key-addressable there) and every piece of
// downstream logic that reads p.facts.width/length/height/name/role
// (geometry.js's deriveGeometryFromFacts(), drawing.js, buildingDims()
// below, the report renderer, the buildingFootprint re-derivation
// safeguard in saveStage1()) are DELIBERATELY UNTOUCHED — nothing was
// deleted, renamed or rebuilt. Classification:
// RETIRED FROM SEQUENTIAL QUESTIONNAIRE — PLANNED FOR CONSOLIDATED
// CLIENT INPUT PAGE. A future, separate task will collect these five
// inputs together on one consolidated page and write them into these
// exact same p.facts keys, at which point every downstream mechanism
// listed above reconnects automatically — no rebuild required. Until
// that page exists, p.facts.width/length/height/name/role are simply
// not populated by the sequential flow; buildingDims() (below) already
// has a safe numeric fallback, and deriveGeometryFromFacts() already
// declines to fabricate a drawing when width/length/height are absent
// (see geometry.js's own comment) rather than inventing one — this is
// existing, intentional behaviour, not something newly introduced here.
//
// Revised 12-question Stage 1 workflow (was 17 — see above), evidence-led
// sequencing preserved exactly: Q1-Q7 -> Map 1 (building position) ->
// Q8-Q10 -> Map 2 (site boundary) -> Q11-Q12 -> Stage 1 report. (2026-11-14: the
// clearSpan question was later removed, so the live count is 11 and every position
// after 'heated' is one lower — all trigger points are fact-key based.) The
// Map 1/Map 2 trigger points in saveStage1() below were recomputed for
// the new question count (was idx===11/idx===14, now idx===6/idx===9) —
// they are hardcoded array positions, not fact-key lookups, so this was
// a required, deliberate part of this same change, not a separate one.
const stage1Questions=[
['address','Where is the proposed building site?','text','Full address or postcode'],
['structure','What type of structure are you considering?','select',['Free-standing building','Extension','Canopy','Link / tunnel']],
['use','What will the building be used for?','textarea','Describe the operation in plain English'],
// LEGACY (29 Dec 2026): never asked. stage1DetailsKeys removes 'heated' from every Stage 1 question list. The one live heating
// question is "How will the building be heated?" (facts.heatingLevel) on the Your project page. The row stays only so saved
// question positions and the evidence table keep their order; facts.heated follows the chosen level.
['heated','Will the building be heated?','select',['Yes','No','Not sure']],
// REMOVED 2026-11-14: the 'clearSpan' question ("completely clear inside, without
// internal columns?") was retired — its answer fed no risk trigger, calculation or
// geometry. Legacy p.facts.clearSpan values on saved projects are left untouched
// and still load; they are simply no longer asked, flagged or echoed.
// Reworded from "How many roller doors do you need?" — same fact key ('rollerCount').
// REMOVED 2026-11-14: the follow-on Stage 1 "Roller door sizes and access" page. This
// question is now just the count; door sizes/access are set in Building Design. Legacy
// p.facts.rollerDoors on saved projects still loads and still seeds the drawing.
// REMOVED 2026-11-14: the Stage 1 'rollerCount' (vehicle doors) question page. Vehicle
// doors are set in Building Design; legacy p.facts.rollerCount still loads and seeds the drawing.
// Wording corrected 2026-08-26 (Job B fire-strategy evidence — see
// EVIDENCE-INTELLIGENCE-SPEC.md § "Recorded project evidence" and MASTER-SPEC.md §
// "Personnel doors / means-of-escape responsibility split"): this captures ONLY the
// customer's requested normal-access personnel-door quantity. It is not, and must
// never be presented as, a means-of-escape/fire-exit calculation or count — that is a
// separate, currently-unimplemented assessment (see the same governance sections).
['personnelDoors','How many personnel doors do you expect to need?','number',''],
// --- MAP 1 (building position) is shown here by saveStage1()/buildingPositionMap()
// once Q7 (personnelDoors, index 6) is answered — see advanceStage1() above. ---
// Reworded from "What is currently on the proposed footprint?" and moved to
// after Map 1 — the customer answers with their own site's satellite image
// already on screen, not from memory. New options extend (not replace) the
// original civils-flag intent: 'Concrete slab' is the only no-flag answer,
// exactly like the original 'Concrete' — see runStage1Risks() below for the
// two new options' (Existing building/structure, Mixed) flag treatment.
['base','What is currently on the area where the building will sit?','select',['Concrete slab','Tarmac / asphalt','Hardcore / stone','Soil / grass','Existing building / structure','Mixed','Not sure']]
];

function controlFor(q,val){
if(q[2]==='select')return `<select id="answer"><option value="">Choose…</option>${q[3].map(x=>`<option ${val===x?'selected':''}>${x}</option>`).join('')}</select>`;
// 'select-other': a plain-English select with a free-text escape hatch. #answer
// stays the <select> itself (so saveStage1()'s existing #answer read still works
// for every ordinary option — the __other__ branch is the only special case, see
// saveStage1() below), plus a companion #answerOther text input shown only when
// "Other" is chosen or already answered with a value not in the option list
// (round-tripping correctly on Back/forward and on "Review Stage 1").
if(q[2]==='select-other'){
let isOther=val&&!q[3].includes(val);
return `<select id="answer" onchange="document.querySelector('#answerOtherWrap').style.display=this.value==='__other__'?'block':'none'"><option value="">Choose…</option>${q[3].map(x=>`<option ${val===x?'selected':''}>${esc(x)}</option>`).join('')}<option value="__other__" ${isOther?'selected':''}>Other</option></select><div id="answerOtherWrap" style="margin-top:8px;${isOther?'':'display:none'}"><input id="answerOther" type="text" placeholder="Please specify" value="${esc(isOther?val:'')}"></div>`
}
if(q[2]==='textarea')return `<textarea id="answer" placeholder="${q[3]}">${esc(val)}</textarea>`;
return `<input id="answer" type="${q[2]}" value="${esc(val)}" placeholder="${q[3]||''}">`
}
function progressBar(idx,total){return `<div class="progressbar" aria-hidden="true"><span style="width:${Math.round(((idx+1)/total)*100)}%"></span></div>`}
function stage1HasValue(value){return value!==undefined&&value!==null&&String(value).trim()!==""}
function stage1StructureFromProjectType(type){
if(type==="Free-standing building")return "Free-standing building";
if(type==="Extension to an existing building")return "Extension";
if(type==="Building linked to existing premises")return "Link / tunnel";
if(["Loading or dispatch canopy","Covered loading bay","Service-yard canopy"].includes(type))return "Canopy";
return ""
}
function stage1KnownValue(p,key){
const facts=projectFacts(p),direct=facts[key];
if(projectIsSteelFreeStanding(facts)){
  if(key==="use")return facts.buildingUse||direct||"";
  if(key==="structure")return "Free-standing building";
  if(key==="address")return p.address||direct||"";
}
if(stage1HasValue(direct))return direct;
if(key==="address"&&stage1HasValue(p.address))return p.address;
if(key==="use"&&stage1HasValue(facts.buildingUse))return facts.buildingUse;
if(key==="structure")return stage1StructureFromProjectType(facts.buildingType);
return ""
}
function stage1QuestionAnswered(p,question){return stage1HasValue(stage1KnownValue(p,question[0]))}
const stage1DetailsKeys=new Set(["address","structure","use","heated","base"]);
// REMOVED 2026-11-14: the personnel doors question page is no longer asked in the
// steel (free-standing) flow, leaving it with no question pages. Doors are set in
// Building Design; legacy p.facts.personnelDoors still loads.
const steelRemovedStage1Keys=new Set(["personnelDoors"]);
const steelStage1Questions=stage1Questions.filter(([key])=>!stage1DetailsKeys.has(key)&&!steelRemovedStage1Keys.has(key));
function stage1QuestionsFor(p){
  // One route for every building type: the details are collected in Project Details, Site Layout and Building Design.
  return steelStage1Questions;
}
function stage1QuestionIndex(p,key){
  return stage1QuestionsFor(p).findIndex(question=>question[0]===key);
}
function continueStage1From(id,startIdx=0){
const p=getP(id);if(!p)return;
const questions=stage1QuestionsFor(p);
for(let idx=Math.max(0,startIdx);idx<questions.length;idx++){
const question=questions[idx];
if(!stage1QuestionAnswered(p,question))return moveStage1(id,idx);
}
// 12 Dec 2026: no Your project are left; the journey continues on the Your project page.
return route("yourProject",id)
}
function continueStage1(id){
const p=getP(id);if(!p)return;
if(p.stage1Complete)return moveStage1(id,0);
return continueStage1From(id,0)
}

// AESTHETIC GROUPED PAGE EDIT — REV2. Illustration used to start at question 3
// (index 2) — the two questions before that ('name', 'role') were the ONLY
// ones ever excluded from illustration. Stage 1 Question Reduction
// (2026-09-01) removed exactly those two questions (along with width/
// length/height, which were already >=2/illustrated) from the sequential
// array — see stage1Questions[] above — so every surviving question keeps
// EXACTLY the illustrated/not-illustrated status it already had; none of
// the 12 survivors change category. The correct, position-independent way
// to preserve that is simply: every surviving question is illustrated.
function isIllustratedQuestion(i){return true}
// Alternation is computed from the ordinal among *illustrated* questions only (not the
// raw question index), so a run of non-illustrated questions can never desync the
// above/below pattern.
function illustratedOrdinal(idx){let n=0;for(let i=0;i<idx;i++)if(isIllustratedQuestion(i))n++;return n}
// UNRESOLVED — no approved canopy question-page illustration asset exists yet. Checked
// the OneDrive staging folder that holds the source files for the three approved
// standard-building photos already in assets/ (First Page/Building1.png,
// QuestionPages3to18/Building2.png, ReportsPage/Building3.png — byte-size-identical to
// the deployed assets) and found no canopy equivalent there or anywhere else supplied.
// Left null rather than fabricated: canopy customers see no illustration on these
// pages (never the wrong structure's photo) until an approved asset is supplied — see
// PR description. Dropping an asset in here is the only change needed once it exists.
const CANOPY_QUESTION_VISUAL=null; // e.g. {src:'assets/project-check-canopy-questions.png',alt:'Illustration of a canopy structure'}
// APPROVED/LOCKED: the existing standard-building question-page illustration, unchanged.
function questionVisualFor(p){
return stage1KnownValue(p,"structure")==="Canopy"?CANOPY_QUESTION_VISUAL:{src:'assets/project-check-building-questions.png',alt:'Illustration of a modern industrial building'}
}
// 29 Dec 2026: one Stage 1 progress calculation for My Projects, the overview, the side menu and the report.
// Project details 30%, Your Project questions 30%, Site Layout 20%, full Building Design 20%. Uploads count for nothing.
function stage1Progress(p){
const facts=projectFacts(p);
const present=value=>value!==undefined&&value!==null&&String(value).trim()!=="";
const basisValues=[facts.role,facts.buildingUse,facts.buildingType,p.address,facts.length,facts.width,facts.height,facts.roofPitch,projectRidgeHeight(p)];
const basis=basisValues.filter(present).length,detailsLeft=basisValues.length-basis;
// One point per Your Project question (a required follow-up makes its question incomplete), plus the required "What do you already have?" question.
const missingQuestions=yourProjectMissing(p);
const questionsTotal=YOUR_PROJECT_ITEMS.length+1;
const questionsLeft=Math.min(questionsTotal,missingQuestions.length);
const siteDone=facts.siteLayoutStatus==='confirmed'&&facts.buildingPositionStatus==='confirmed'&&Boolean(facts.buildingFootprint?.center)&&stage1SiteBoundaryDrawn(p);
const bd=p.buildingDesign||{};
const designDone=facts.buildingDesignStatus==='confirmed'&&bd.status==='confirmed'&&!bd.editing;
// Canopies and other buildings without automatic fire exits do not offer "Confirm full design".
const needsFullDesign=typeof pcFireExitIsIndustrial!=='function'||pcFireExitIsIndustrial(p);
const buildingDone=designDone&&(!needsFullDesign||bd.fullDesignConfirmed===true);
const remaining=[];
if(detailsLeft)remaining.push({route:'projectSettings',label:detailsLeft+' project detail'+(detailsLeft===1?'':'s')});
if(questionsLeft)remaining.push({route:'yourProject',label:questionsLeft+' question'+(questionsLeft===1?'':'s')+' on Your Project'});
if(!siteDone)remaining.push({route:'siteLayout',label:'confirm your Site Layout'});
if(!buildingDone)remaining.push({route:'buildingLayout',label:designDone?'confirm your full Building Design':'confirm your Building Design'});
const raw=basis/basisValues.length*30+(questionsTotal-questionsLeft)/questionsTotal*30+(siteDone?20:0)+(buildingDone?20:0);
const percent=remaining.length===0?100:Math.max(0,Math.min(99,Math.floor(raw+1e-9)));
const status=percent===100?"Stage 1 complete":percent>0?"Stage 1 in progress":"Stage 1 not started";
return {percent,status,remaining,detailsDone:!detailsLeft,questionsDone:!questionsLeft,siteDone,buildingDone}
}
function stage1WorkspaceReadiness(p){return stage1Progress(p).percent}
function stage1ProgressRemaining(p){
const info=stage1Progress(p);
if(!info.remaining.length)return '';
const id=encodeURIComponent(String(p.id||''));
const links=info.remaining.map(item=>'<a href="#'+item.route+'/'+esc(id)+'" data-stage1-progress-route="'+item.route+'" data-project-id="'+esc(p.id)+'">'+esc(item.label)+'</a>');
return '<p class="stage1-progress-remaining">Still to do: '+links.join(', ')+'</p>'
}
function stage1ChangedReportBanner(p){
if(!p.stage1Complete||stage1Progress(p).percent===100)return '';
return '<section class="stage1-changed-banner" role="status"><strong>Some answers have changed – finish these to update your report</strong>'+stage1ProgressRemaining(p)+'</section>'
}
let stage1PendingQuestion=null;
document.addEventListener('click',e=>{
 const link=e.target&&e.target.closest?e.target.closest('[data-stage1-progress-route]'):null;
 if(!link)return;
 if(e.defaultPrevented||(e.button&&e.button!==0)||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 e.preventDefault();
 closeSiteDrawer(false);
 const name=link.dataset.stage1ProgressRoute,id=link.dataset.projectId;
 stage1PendingQuestion=name==='yourProject'?id:null;
 if(STATIC_STAGE2&&stage1PendingQuestion){try{sessionStorage.setItem('stage1PendingQuestion',id)}catch(err){}}
 route(name,id)
});
function stage1FocusPendingQuestion(r,id){
 if(!stage1PendingQuestion){try{stage1PendingQuestion=sessionStorage.getItem('stage1PendingQuestion')}catch(err){}}
 if(!stage1PendingQuestion)return;
 const target=stage1PendingQuestion;
 stage1PendingQuestion=null;
 try{sessionStorage.removeItem('stage1PendingQuestion')}catch(err){}
 if(r!=='yourProject'||id!==target)return;
 const p=getP(id);if(!p)return;
 const first=yourProjectMissing(p)[0];if(!first)return;
 let field=null;
 YOUR_PROJECT_ITEMS.forEach(item=>{
   if(item.label===first)field=document.querySelector('#yp_'+item.key);
   else if(item.followUp&&item.followUp.label===first)field=document.querySelector('#yp_'+item.followUp.key)
 });
 if(!field&&first==='What do you already have?')field=document.querySelector('input[name="yp_have"]');
 if(!field)return;
 field.focus({preventScroll:true});
 if(field.scrollIntoView)field.scrollIntoView({block:'center'});
}
function stage1Workspace(id){
if(!requireUser())return;let p=getP(id);if(!p)return route("dashboard");
document.body.dataset.page="stage1Workspace";
const facts=projectFacts(p),pitch=projectRoofPitch(p),ridge=projectRidgeHeight(p),readiness=stage1WorkspaceReadiness(p);
const projectLocation=p.address||"";
const basisComplete=[facts.role,facts.buildingUse,facts.buildingType,p.address,facts.length,facts.width,facts.height].every(value=>value!==undefined&&value!==null&&String(value).trim()!=="");
const source=(label,type="customer")=>`<span class="stage1-source stage1-source--${type}"><span aria-hidden="true"></span>${label}</span>`;
const basisItem=(label,value,sourceLabel="Customer entered",type="customer",wide=false)=>`<div class="stage1-basis-item${wide?" stage1-basis-wide":""}"><dt>${label}</dt><dd>${value}</dd>${source(sourceLabel,type)}${label==="Project documents"?`<button class="btn secondary" onclick="route('projectDocuments','${p.id}')">View all documents</button>`:label==="Heating"?`<button class="btn secondary journey-edit" aria-label="Edit heating" onclick="route('yourProject','${p.id}')">Edit</button>`:`<button class="btn secondary journey-edit" aria-label="${type==="calculated"?"Edit dimensions":`Edit ${label.toLowerCase()}`}" onclick="editProjectField('${p.id}','${({"Role in project":"psRole","Building use":"psUse","Building type":"psType","Proposed building site address":"psAddress","Length":"psLength","Clear span / width":"psWidth","Eaves height":"psHeight","Roof pitch":"psPitch","Calculated ridge height":"psWidth"})[label]}')">Edit</button>`}</div>`;
app.innerHTML=`<main class="container stage1-workspace">
${projectJourneyNav(p,"overview")}
<section class="stage1-technical-header" aria-labelledby="stage1WorkspaceTitle"><div><div class="eyebrow">Stage 1 · Your project overview</div><h1 id="stage1WorkspaceTitle">${esc(p.name)}</h1><p>Check your details below. You can edit them, then continue to Your project.</p></div><span class="pill">${stage1Progress(p).status}</span></section>
<section class="stage1-readiness-card" aria-label="Stage 1 progress"><div class="stage1-readiness-row"><div><span>Stage 1 progress</span><strong>${readiness}%</strong></div><p>${stage1Progress(p).status}</p></div><div class="progressbar stage1-readiness-progress" aria-hidden="true"><span style="width:${readiness}%"></span></div>${stage1ProgressRemaining(p)}</section>
<section class="stage1-source-legend" aria-label="Information sources">${source("Customer entered")}${source("Drawing evidence","drawing")}${source("Calculated","calculated")}</section>
<section class="stage1-tech-card" aria-labelledby="projectBasisTitle"><div class="stage1-section-heading"><span>01</span><div><h2 id="projectBasisTitle">Your project details</h2><p>Use Edit beside a detail to change it. Your changes return here automatically.</p></div><button class="btn secondary" onclick="route('projectSettings','${p.id}')">Edit project details</button></div>
<dl class="stage1-basis-grid">
${basisItem("Role in project",esc(facts.role||"Not added"))}
${basisItem("Building use",esc(facts.buildingUse||"Not added"))}
${basisItem("Building type",esc(facts.buildingType||"Not added"))}
${basisItem("Proposed building site address",esc(projectLocation||"Not added"),"Customer entered","customer",true)}
${basisItem("Clear span / width",projectMeasure(facts.width))}
${basisItem("Length",projectMeasure(facts.length))}
${basisItem("Eaves height",projectMeasure(facts.height))}
${basisItem("Roof pitch",`${pitch}°`,"Customer selected")}
${basisItem("Calculated ridge height",ridge===null?"Add width and eaves height":`${ridge.toFixed(2)} m`,"Calculated","calculated")}
${basisItem("Heating",esc(projectHeatingSummary(facts)))}
</dl></section>
<section class="stage1-tech-card stage1-documents-note" aria-labelledby="evidenceReceivedTitle"><div class="stage1-section-heading"><span>02</span><div><h2 id="evidenceReceivedTitle">Your documents</h2>${stage1UploadsNoteHTML()}</div><button class="btn secondary" onclick="route('projectDocuments','${p.id}')">View all documents</button></div>
${(p.evidence||[]).length?`<div class="stage1-evidence-list">${(p.evidence||[]).filter(item=>item&&item.stage!=='Quotation').map((document,index)=>`<article class="stage1-evidence-row"><div><strong>${esc(document.name||`Project document ${index+1}`)}</strong>${source("Drawing evidence","drawing")}</div><button class="btn secondary" onclick="viewProjectDocument('${p.id}',${p.evidence.indexOf(document)})">Download</button></article>`).join("")}</div>`:''}</section>
<section class="stage1-tech-card" aria-labelledby="initialChecksTitle"><div class="stage1-section-heading"><span>03</span><div><h2 id="initialChecksTitle">Initial project checks</h2><p>Early checks based only on the information currently available.</p></div></div>
<div class="stage1-check-list">
<article class="stage1-check-row ${basisComplete?"is-ready":"needs-input"}"><span aria-hidden="true"></span><div><strong>Project details ${basisComplete?"ready":"need information"}</strong><p>${basisComplete?"Use, type, location and dimensions are carried forward without re-entry.":"Use the Edit buttons above to add your missing details."}</p></div></article>
<article class="stage1-check-row ${ridge===null?"needs-input":"is-ready"}"><span aria-hidden="true"></span><div><strong>Roof height estimate</strong><p>${ridge===null?"Add the width and eaves height to calculate the ridge height.":`Your ridge height is calculated from your width, eaves height and roof pitch.`}</p></div></article>
</div></section>
<section class="stage1-workspace-action"><div><div class="eyebrow">Ready for the next step?</div><h2>Next: Your project</h2><p>A few plain questions about your building and site.</p></div><button class="btn green" onclick="route('yourProject','${p.id}')">Continue to Your project</button></section>
</main>`;
}

function stage1ConfirmationOutstanding(p){
const facts=projectFacts(p),account=accountRecord()||state.user||{},missing=[];
const customerName=facts.name||p.customerName||account.name||"";
const projectStatus=p.status||"Active";
const structure=stage1KnownValue(p,"structure");
const requireValue=(value,label)=>{if(!stage1HasValue(value))missing.push(label)};
requireValue(p.name,"Project name");
requireValue(customerName,"Customer name");
requireValue(account.company,"Company");
requireValue(projectStatus,"Project status");
requireValue(facts.role,"Your role in this project");
requireValue(p.address,"Proposed building site address");
requireValue(facts.buildingUse,"Building use");
requireValue(facts.buildingType,"Building type");
requireValue(structure,"Stage 1 structure");
requireValue(facts.width,"Building clear span / width");
requireValue(facts.length,"Building length");
requireValue(facts.height,"Eaves height");
requireValue(facts.roofPitch,"Roof pitch");
return missing
}
function stage1SteelReportGaps(p){
  const gaps=stage1ConfirmationOutstanding(p);
  const facts=projectFacts(p);
  if(!facts.buildingPositionStatus||!facts.siteBoundaryStatus)gaps.push('Site Layout');
  // 12 Dec 2026: a drawn site boundary and a confirmed Building Design are needed before the report. Never blocks a completed Stage 1.
  if(!p.stage1Complete){
    // The Your project answers replace the old temperature / reuse / drawings questions.
    yourProjectMissing(p).forEach(label=>gaps.push(yourProjectPrompt(label)===`Please answer: ${label}`?`Your project: ${label}`:yourProjectPrompt(label)));
    if(facts.siteBoundaryStatus&&!stage1SiteBoundaryDrawn(p))gaps.push('Site Layout: draw your site boundary');
    if(facts.buildingDesignStatus!=='confirmed')gaps.push('Building Design');
  }
  return gaps;
}
function confirmSteelStage1Summary(id,next){
  const p=getP(id);
  if(!p)return;
  p.stage1SummaryConfirmed=true;
  save();
  route(next,id);
}
// Answers the uploaded documents are checked against (12 Dec 2026). Each is [fact key, area shown to the client].
// Only the sizes: the evidence check compares text exactly, so address and use wording would flag almost every document.
const STAGE1_EVIDENCE_CHECK_AREAS=[['width','Building size'],['length','Building size']];
function stage1ConfirmationEvidenceNotices(p){
if(typeof assessStage1QuestionEvidence!=="function")return [];
const notices=[],checked=p;
[...stage1QuestionsFor(p).map(q=>[q[0],q[1]]),...STAGE1_EVIDENCE_CHECK_AREAS].forEach(question=>{
try{
const assist=assessStage1QuestionEvidence(checked,question[0]);
if(!assist)return;
if(assist.status==="NEEDS_CUSTOMER_CONFIRMATION"&&assist.proposedRecord){
notices.push({type:"proposal",label:question[1],value:assist.proposedValue,source:assist.proposedRecord.source_file||"Uploaded document",where:assist.proposedRecord.source_page_or_section||""})
}else if(assist.status==="CONFLICTING_EVIDENCE"){
const record=assist.conflictingRecord||(Array.isArray(assist.conflictRecords)?assist.conflictRecords[0]:null);
notices.push({type:"conflict",label:question[1],value:assist.conflictProposedValue||(record?.extracted_value)||"",source:record?.source_file||"Uploaded documents",where:record?.source_page_or_section||""})
}
}catch(e){}
});
return notices
}
// Project Summary (12 Dec 2026): answers and sizes only. No document list, readings, evidence detail or boundary figures
// (those are on the Stage 2 summary). Documents that disagree with an answer show one line per area.
// Uploads that could not be read must never read as an all-clear (Stage 1 report "Not matching" group).
const STAGE1_UNREADABLE_PREFIX='Uploaded file could not be read: ';
const stage1UnreadableLine=name=>`${STAGE1_UNREADABLE_PREFIX}${name} – need info`;
const CLIENT_DOC_UNREADABLE_TEXT="We couldn't read this file. Please add a PDF with the dimensions on it.";
function projectUploadedDocs(p){return (p.evidence||[]).filter(entry=>entry&&entry.stage!=='Quotation'&&entry.stage!=='Planning Portal'&&entry.uploadFor!=='sitePhotos')}
function projectDocReadable(entry,p){return ['EXTRACTED','PARTIAL','PORTAL_RETRIEVED'].includes(entry.extractionStatus)||String(entry.extractedText||'').trim().length>0||(!!p&&(p.evidenceRecords||[]).some(r=>r&&r.source_file===entry.name))}
// Every unreadable upload is named on its own. One readable file never hides another that could not be read.
function stage1UnreadableFileNames(p){return [...new Set(projectUploadedDocs(p).filter(entry=>!projectDocReadable(entry,p)).map(entry=>String(entry.name||'').trim()||'Unnamed file'))]}
function stage1UploadsUnreadable(p){return stage1UnreadableFileNames(p).length>0}
// Plain words for a document's reading status on client pages (the raw codes stay on the admin ledger only).
function clientDocStatusText(d){
  if(!d)return 'Recorded';
  if(['OCR_REQUIRED','UNSUPPORTED','EXTRACTION_FAILED'].includes(d.extractionStatus)||!projectDocReadable(d))return CLIENT_DOC_UNREADABLE_TEXT;
  if(d.extractionStatus==='PARTIAL')return 'Partly read';
  if(d.extractionStatus==='EXTRACTED')return 'Read';
  return d.documentStatus||'Recorded'
}
function documentReadingText(d){if(d&&/\.dwg$/i.test(d.name||''))return 'Saved – DWG files are not read automatically';return clientDocStatusText(d)}
const STAGE1_NOT_MATCHING_LINE='Not matching – we will go through this in Stage 2.';
function stage1NotMatchingAreas(p){return [...new Set(stage1ConfirmationEvidenceNotices(p).filter(notice=>notice.type==="conflict").map(notice=>notice.area||notice.label))]}
function stage1ConfirmMarkup(p){
const facts=projectFacts(p),account=accountRecord()||state.user||{},ridge=projectRidgeHeight(p);
const notSure=yourProjectAnswerRows(p).filter(([,value])=>value==='Not sure').map(([label])=>`${label} – you answered Not sure`);
const outstanding=[...new Set([...stage1SteelReportGaps(p),...stage1RegsMissingInfo(p),...notSure])],notMatching=[];
const changeLink=(label,onclick)=>`<button type="button" class="btn secondary journey-edit" onclick="${onclick}" aria-label="Change ${esc(label)}">Change</button>`;
const tag=(label,type="customer")=>`<span class="stage1-source stage1-source--${type}"><span aria-hidden="true"></span>${esc(label)}</span>`;
const missing='<span class="confirmation-missing">Still required</span>';
const valueOr=value=>stage1HasValue(value)?esc(value):missing;
const metres=value=>stage1HasValue(value)?esc(value)+" m":missing;
const item=(label,value,sourceLabel="Customer entered",type="customer")=>`<div class="stage1-basis-item"><dt>${esc(label)}</dt><dd>${value}</dd>${tag(sourceLabel,type)}</div>`;
const section=(n,title,intro,body,change="")=>`<section class="stage1-tech-card confirmation-section"><div class="stage1-section-heading"><span>${n}</span><div><h2>${title}</h2><p>${intro}</p></div>${change}</div>${body}</section>`;
return `<main class="container stage1-workspace stage1-confirmation">
${projectJourneyNav(p,"confirmation","buildingLayout")}
<section class="stage1-technical-header confirmation-intro" aria-labelledby="stage1ConfirmTitle"><div><div class="eyebrow">Stage 1 · Project Summary</div><h1 id="stage1ConfirmTitle">Check your answers</h1><p>Your answers and building sizes for <strong>${esc(p.name)}</strong>. Use Change next to a section to go back to the page it came from.</p></div></section>
${section("01","Project","Account and project information.",`<dl class="stage1-basis-grid">
${item("Project name",valueOr(p.name),"Project record")}
${item("Customer name",valueOr(facts.name||p.customerName||account.name),"Account / project record")}
${item("Company",valueOr(account.company),"Account record")}
${item("Role in project",valueOr(facts.role))}
${item("Proposed building site address",valueOr(p.address),"Project record")}
</dl>`)}
${section("02","Building","From Project Details.",`<dl class="stage1-basis-grid">
${item("Building use",valueOr(facts.buildingUse),"Project record")}
${item("Building type",valueOr(facts.buildingType),"Project record")}
${item("Width",metres(facts.width),"Project record")}
${item("Length",metres(facts.length),"Project record")}
${item("Eaves height",metres(facts.height),"Project record")}
${item("Roof pitch",stage1HasValue(facts.roofPitch)?esc(facts.roofPitch)+"°":missing,"Customer selected")}
${item("Calculated ridge height",ridge===null?'<span class="confirmation-missing">Waiting for dimensions</span>':esc(ridge.toFixed(2))+" m","Calculated from your sizes and roof pitch","calculated")}
</dl>`,changeLink("project details",`editProjectField('${p.id}','psName','stage1Confirm')`))}
${section("03","Your project","Your answers on the Your project page.",`<dl class="stage1-basis-grid">${yourProjectAnswerRows(p).map(([label,value])=>item(label,valueOr(value),value?"Customer entered":"Still required",value?"customer":"pending")).join("")}</dl>`,changeLink("your project answers",`route('yourProject','${p.id}')`))}
${notMatching.length?section("04","Not matching","Your documents and your answers do not agree here.",`<ul class="stage1-not-matching">${notMatching.map(area=>`<li><strong>${esc(area)}</strong>: ${esc(STAGE1_NOT_MATCHING_LINE)}</li>`).join("")}</ul>`):""}
<section class="stage1-tech-card confirmation-section confirmation-outstanding"><div class="stage1-section-heading"><span>${notMatching.length?"05":"04"}</span><div><h2>Information still required</h2><p>Anything missing, or answered Not sure, is listed here.</p></div></div>
${outstanding.length?`<ul>${outstanding.map(text=>`<li>${esc(text)}</li>`).join("")}</ul>`:'<p class="confirmation-ready">No information is missing from the sections above.</p>'}</section>
<section class="stage1-workspace-action confirmation-actions"><div><div class="eyebrow">Ready?</div><h2>Open your Stage 1 Free Report</h2><p>Your report names the risks we found from your answers.</p></div><div class="confirmation-action-buttons"><button class="btn secondary" onclick="route('buildingLayout','${p.id}')">Back to Building Design</button><button class="btn green" onclick="confirmSteelStage1Summary('${p.id}','stage1Summary')">Open Stage 1 Free Report</button></div></section>
</main>`
}
function stage1Confirm(id){
if(!requireUser())return;const p=getP(id);if(!p)return route("dashboard");
document.body.dataset.page="stage1Confirm";
app.innerHTML=stage1ConfirmMarkup(p);
}

function stage1(id){
if(!requireUser())return;
const p=getP(id);if(!p)return route("dashboard");
// Apply Locked Application Shell to Remaining Pages (2026-09-02):
// explicit reset, not just reliance on render()'s original assignment —
// stage1ClientInput()/stage1Summary() (both reached by direct call, like
// this function) set data-page="stage1-shell" for their own different
// banner treatment; a customer clicking "Back" from the consolidated
// page returns here via moveStage1()->stage1(), a direct call that
// never goes through render(), so without this line the locked Q1-12
// compact header would incorrectly stay on the shell treatment.
document.body.dataset.page='stage1';
const questions=stage1QuestionsFor(p),savedQuestion=sessionStorage.getItem('s1q_'+id);
if(!questions.length)return continueStage1From(id,0);
const savedIndex=stage1QuestionIndex(p,savedQuestion);
const legacyKey=savedQuestion!==null&&/^\d+$/.test(savedQuestion)?stage1Questions[Number(savedQuestion)]?.[0]:null;
const firstUnanswered=questions.findIndex(question=>!stage1QuestionAnswered(p,question));
const idx=[savedIndex,stage1QuestionIndex(p,legacyKey),firstUnanswered,0].find(index=>index>=0);
const q=questions[idx],val=stage1KnownValue(p,q[0]);
let hint='';
// Evidence Intelligence Batch 2 — Stage 1 evidence assistance ONLY (see
// EVIDENCE-INTELLIGENCE-SPEC.md § "Evidence Intelligence Batch 2" and
// MASTER-SPEC.md). Never silently fills p.facts — a NEEDS_CUSTOMER_
// CONFIRMATION proposal always waits for an explicit Confirm/Correct click,
// and any conflict is shown, never auto-resolved. This question (`q[1]`)
// itself, its order, its wording and its technical reasoning are unchanged —
// this only adds an optional banner above the same existing input.
if(typeof assessStage1QuestionEvidence==='function'){
let assist=assessStage1QuestionEvidence(p,q[0]);
let dismissed=stage1EvidenceDismissed.has(id+':'+q[0]);
if(assist.status==='NEEDS_CUSTOMER_CONFIRMATION'&&!dismissed){
hint=`<div class="banner green evidence-assist"><b>We found this in your uploaded documents</b><div class="meta" style="margin-top:6px">Proposed answer: <b>${esc(assist.proposedValue)}</b></div><div class="meta">Source: ${esc(assist.proposedRecord.source_file)} — ${esc(assist.proposedRecord.source_page_or_section)}</div><div class="actions" style="margin-top:10px"><button type="button" class="btn green" onclick="confirmStage1Evidence('${esc(id)}',${idx})">Confirm</button><button type="button" class="btn secondary" onclick="correctStage1Evidence('${esc(id)}',${idx})">Correct</button></div></div>`
}else if(assist.status==='CONFLICTING_EVIDENCE'&&assist.existingAnswer){
hint=`<div class="banner warn evidence-assist"><b>New document evidence differs from your existing answer.</b><div class="meta" style="margin-top:6px">Your answer: <b>${esc(assist.existingAnswer)}</b></div><div class="meta">Found in ${esc(assist.conflictingRecord.source_file)} — ${esc(assist.conflictingRecord.source_page_or_section)}: <b>${esc(assist.conflictProposedValue)}</b></div><div class="meta">Please check and update your answer below if needed.</div></div>`
}else if(assist.status==='CONFLICTING_EVIDENCE'&&assist.conflictRecords){
hint=`<div class="banner warn evidence-assist"><b>Different information has been found in your uploaded documents.</b><div class="meta" style="margin-top:6px">Please confirm the correct information below.</div><div class="meta">${assist.conflictRecords.map(r=>`${esc(r.source_file)} (${esc(r.source_page_or_section)}): <b>${esc(r.extracted_value)}</b>`).join('<br>')}</div></div>`
}
if(!assist.existingAnswer&&assist.contextRecords&&assist.contextRecords.length){
const statusLabel={ASSUMED_IN_DOCUMENT:'stated as an assumption in a document',PROVISIONAL:'a provisional figure in a document',DOCUMENT_INTERNAL_INCONSISTENCY:'inconsistently stated within a document'};
hint+=`<div class="banner evidence-assist"><b>Context from your uploaded documents</b>${assist.contextRecords.map(r=>`<div class="meta" style="margin-top:6px">"${esc(r.extracted_value)}" — ${esc(statusLabel[r.evidence_status]||r.evidence_status)}. Source: ${esc(r.source_file)} — ${esc(r.source_page_or_section)}.</div>`).join('')}<div class="meta" style="margin-top:6px">This is not a confirmed answer — please answer based on what you actually know.</div></div>`
}
}
// REMOVED 2026-08-26 (Job B fire-strategy evidence — see EVIDENCE-INTELLIGENCE-SPEC.md
// § "Recorded project evidence" and MASTER-SPEC.md § "Personnel doors / means-of-escape
// responsibility split"): this question no longer shows a "preliminary personnel/fire
// door allowance" banner derived from building perimeter ÷ 32 m. That calculation
// blurred customer-requested personnel doors, means-of-escape exit provision and
// fire-resisting doors into one invented number, which the Job B evidence shows is
// not how a real means-of-escape assessment works (travel distance/occupancy/exit
// direction, not perimeter ÷ 32). The customer's answer to this question is now stored
// exactly as given, with no suggested/calculated value offered or substituted. The old
// perimeter ÷ 32 m rule (`suggestedPersonnelDoorAllowance()`, geometry.js) is preserved
// unaltered for provenance/history but is no longer wired into any live customer-facing
// Stage 1 or Stage 2 output — see geometry.js for its retirement from validateGeometry().
let visual=isIllustratedQuestion(idx)?questionVisualFor(p):null;
let showBuilding=!!visual;
let imageAbove=showBuilding&&illustratedOrdinal(idx)%2===1;
// q[4] (Q14/Q16's helper text, 2026-08-27 revised workflow) — plain-English
// reassurance/Stage-2-boundary text shown under the question, separate from
// the evidence-assist `hint` banner above (which is data-driven, not static).
const steelHints={};
const questionHint=projectIsSteelFreeStanding(projectFacts(p))?(steelHints[q[0]]||q[4]):q[4];
let helperText=questionHint?`<p class="meta" style="margin-top:6px">${esc(questionHint)}</p>`:'';
const rollerQuestionIndex=stage1QuestionIndex(p,'rollerCount');
const editRollerRequirements=projectIsSteelFreeStanding(projectFacts(p))&&rollerQuestionIndex>=0&&idx!==rollerQuestionIndex&&stage1HasValue(projectFacts(p).rollerCount)
  ?`<button type="button" class="btn secondary" onclick="moveStage1('${esc(id)}',${rollerQuestionIndex})">Edit vehicle door requirements</button>`:'';
let questionContent=`<div class="q-content"><h2>${esc(q[1])}</h2>${helperText}${hint}<div class="field">${controlFor(q,val)}</div><div class="actions"><button class="btn secondary" ${idx===0?'disabled':''} onclick="moveStage1('${esc(id)}',${idx-1})">Back</button><button class="btn green" onclick="saveStage1('${esc(id)}',${idx})">Save & continue</button></div></div>`;
let illustration=showBuilding?`<div class="q-illustration"><img src="${esc(visual.src)}" alt="${esc(visual.alt)}"></div>`:'';
let questionCard=imageAbove?illustration+questionContent:questionContent+illustration;
app.innerHTML=`<div class="container"><div class="pagehead"><div><div class="eyebrow">Stage 1 · Question ${idx+1} of ${questions.length}</div><h1>${esc(p.name)}</h1></div><button class="btn secondary" onclick="route('project','${esc(id)}')">Save & exit</button></div>${progressBar(idx,questions.length)}<div class="stage-layout"><div class="steps" tabindex="0" role="list" aria-label="Stage 1 questions">${questions.map((x,i)=>`<div class="step ${i===idx?'active':stage1QuestionAnswered(p,x)?'done':''}" role="listitem">${i+1}. ${esc(x[1].replace(/\?.*/,''))}</div>`).join('')}</div><div class="card${showBuilding?' q-card':''}">${questionCard}</div></div>${editRollerRequirements?`<div class="actions">${editRollerRequirements}</div>`:''}</div>`
// Question height varies (REV2 illustration alternates above/below, some
// questions carry an extra hint banner), and this is a full innerHTML
// replacement, not a navigation, so the browser never resets scroll on its
// own. Without this, advancing from a taller question to a shorter one
// leaves the view scrolled to wherever the previous (taller) question put
// it, which can push the question-navigation sidebar/header off-screen
// above the fold — confirmed via the Stage 1 Q4(tall)->Q5(short) case.
window.scrollTo(0,0);
}
function moveStage1(id,idx){
const p=getP(id),question=p&&stage1QuestionsFor(p)[idx];
if(question){sessionStorage.setItem('s1q_'+id,question[0]);stage1(id)}
}
// Batch 2: "Correct" on an evidence-assist banner never has its own save
// path — it only hides the banner (session-local, not persisted; a reload
// safely re-proposes the same evidence) so the customer types into the
// exact same #answer input and clicks the exact same "Save & continue"
// below, reusing every bit of existing validation/navigation. saveStage1()
// itself detects whether a live proposal existed for this question and
// records the divergence for provenance — it never blocks or alters the
// save.
let stage1EvidenceDismissed=new Set();
function correctStage1Evidence(id,idx){
const p=getP(id),question=p&&stage1QuestionsFor(p)[idx];
if(question){stage1EvidenceDismissed.add(id+':'+question[0]);stage1(id)}
}
// Confirm applies the SAME facts/history/navigation path as saveStage1()
// below (including the rollerCount/last-question special cases), so an
// evidence-confirmed answer behaves identically to a typed one from every
// other part of the app — the only difference is provenance is recorded via
// applyStage1EvidenceConfirm() (evidence.js) rather than the answer being
// bare. Re-derives the proposal itself rather than trusting stale UI state,
// so a stray/duplicate click can never confirm something no longer valid.
function confirmStage1Evidence(id,idx){
let p=getP(id),q=p&&stage1QuestionsFor(p)[idx];
if(!q)return;
if(typeof assessStage1QuestionEvidence!=='function')return;
let assist=assessStage1QuestionEvidence(p,q[0]);
if(!assist||assist.status!=='NEEDS_CUSTOMER_CONFIRMATION'||!assist.proposedRecord)return;
applyStage1EvidenceConfirm(p,q[0],assist.proposedRecord,assist.proposedValue);
if(q[0]==='address')p.address=assist.proposedValue;if(q[0]==='name')p.customerName=assist.proposedValue;
p.history.push({at:now(),text:`Stage 1 answer confirmed from uploaded evidence: ${q[1]}`});
save();
advanceStage1(id,idx,p)
}
// Shared block-transition logic for both saveStage1() and confirmStage1Evidence()
// (2026-08-27, revised 17-question workflow; indices recomputed 2026-09-01
// for the Stage 1 Question Reduction, 17 -> 12 — see stage1Questions[]
// above) — after an answer is saved/confirmed, decide what comes next: the
// vehicle-door sub-screen, Map 1 (after Q7/personnelDoors), Map 2 (after
// Q10/services), Stage 1 finalisation + report (after Q12/programme), or
// simply the next question. Kept in one place so the two save paths can
// never drift apart on where the maps sit in the sequence. These two
// indices are hardcoded ARRAY POSITIONS, not fact-key lookups, so removing
// five questions from stage1Questions[] required recomputing them here —
// this is the one genuinely position-dependent piece of downstream logic
// the question-reduction change had to touch (everything else in this
// file reads stage1Questions[idx][0] by fact key or stage1Questions.length
// generically, so it already adapts automatically).
function advanceStage1(id,idx,p){
return continueStage1From(id,idx+1)
}
// Geometry/data-continuity fix (2026-08-27, Customer Journey Completion —
// Stage 1 completion repair), extracted into its own function 2026-09-02
// (Consolidated Client Input Page) so it has exactly ONE implementation
// shared by saveStage1() (still dormant via the sequential flow — width/
// length can no longer be q[0] there) and saveStage1ClientInput() below —
// never two separate re-derivation code paths. A customer's width/length
// value reaching p.facts must never leave a silently stale
// buildingFootprint (old/default dimensions baked into its corners)
// sitting in the Project Record — recompute it from the SAME confirmed
// centre/rotation (metresToFootprintCorners(), the existing common-
// geometry helper — no second geometry model) with the CURRENT
// buildingDims(p), so the customer never has to redo their map placement
// merely because a dimension changed.
// WIDENED 2026-09-02: the original version only fired when an OLD value
// already existed and differed from the new one (old&&old!==v) — correct
// for the previous architecture, where width/length were answered BEFORE
// Map 1, so a genuine "edit" always had a real old value to compare
// against. In the new architecture, Map 1 is reached (and may be
// confirmed) BEFORE width/length are known at all — buildingDims()'s own
// safe ||10 fallback sizes that footprint provisionally, and the
// consolidated page's FIRST-ever save of the real width/length (where
// p.facts.width was previously undefined, not merely different) is
// exactly the case that most needs this safeguard to fire. Dropping the
// old&&old!==v gate and comparing the footprint's OWN stored dimensions
// against the current buildingDims(p) (the inner check already did this)
// covers both the original "genuine edit" case and this new "first real
// value arrives after a provisional placement" case identically, and
// still correctly no-ops whenever the footprint already matches (no
// spurious history entries) or is unconfirmed/absent (matches the
// existing "a SKIPPED building position is never affected" guarantee).
function reconcileFootprintWithCurrentDimensions(p){
if(p.facts.buildingPositionStatus==='confirmed'&&p.facts.buildingFootprint?.center){
let fp=p.facts.buildingFootprint,d=buildingDims(p);
if(String(fp.width)!==String(d.width)||String(fp.length)!==String(d.length)){
let corners=metresToFootprintCorners(fp.center,d.width,d.length,fp.angle).map(x=>({lat:x[0],lng:x[1]}));
p.facts.buildingFootprint={center:fp.center,width:d.width,length:d.length,angle:fp.angle,corners};
p.history.push({at:now(),text:`Building footprint re-derived on Map 1 after a dimension change (now ${d.width} m × ${d.length} m) — position and rotation retained.`})
}
}
// Building-regs calculation (and any saved regs-checker results) re-run after any building size change.
if(typeof pcBuildingRegsRun==='function')pcBuildingRegsRun(p);
if(p.backgroundChecks&&p.backgroundChecks.regsChecker&&typeof runRegsChecker==='function')runRegsChecker(p);
}
function saveStage1(id,idx){
let p=getP(id),q=p&&stage1QuestionsFor(p)[idx],v;
if(!q)return;
// 'select-other': #answer is the <select> itself; only when "Other" is
// chosen do we read the companion free-text #answerOther instead — every
// ordinary option still resolves from #answer exactly like a plain select.
// (Was Q2/role, the only question using this control type — 'role' was
// removed from the sequential array in the Stage 1 Question Reduction,
// 2026-09-01, so this branch is currently unreachable via the live flow;
// left fully intact, unrebuilt, in case a future question reuses this
// control type.)
if(q[2]==='select-other'){
let sel=document.querySelector('#answer').value;
v=sel==='__other__'?(document.querySelector('#answerOther')?.value||'').trim():sel
}else{
v=document.querySelector('#answer').value.trim()
}
if(!v)return alert('Please answer this question before continuing.');
if(q[0]==='rollerCount'&&projectIsSteelFreeStanding(projectFacts(p))){
  const count=Number(v);
  if(!Number.isInteger(count)||count<0||count>20)return alert('Enter a whole number from 0 to 20.');
  // The Stage 1 roller-door sizes/access page was removed (2026-11-14): only the
  // count is asked here. Door sizes are set in Building Design. Any previously
  // saved facts.rollerDoors entries are kept, trimmed only if beyond the new count.
  if(Array.isArray(p.facts.rollerDoors)&&p.facts.rollerDoors.length>count)p.facts.rollerDoors=p.facts.rollerDoors.slice(0,count);
}
let old=p.facts[q[0]];
// Batch 2: record (not block) when the customer's own typed/selected answer
// diverges from a live evidence proposal for this question — "Correct" or
// simply typing over an unconfirmed banner both land here. The original
// evidence record is untouched; only this small provenance note is added.
if(!old&&typeof assessStage1QuestionEvidence==='function'){
let assist=assessStage1QuestionEvidence(p,q[0]);
if(assist&&assist.status==='NEEDS_CUSTOMER_CONFIRMATION'&&assist.proposedRecord)recordStage1EvidenceCorrection(p,q[0],assist.proposedRecord,assist.proposedValue,v)
}
p.facts[q[0]]=v;if(q[0]==='address')p.address=v;if(q[0]==='name')p.customerName=v;
if(old&&old!==v)p.history.push({at:now(),text:`Stage 1 answer changed: ${q[1]}`});else if(!old)p.history.push({at:now(),text:`Stage 1 information added: ${q[1]}`});
// Geometry/data-continuity fix (2026-08-27, Customer Journey Completion —
// Stage 1 completion repair): a customer changing width/length AFTER already
// confirming the building footprint on Map 1 must never leave a silently
// stale buildingFootprint (old dimensions baked into its corners) sitting
// in the Project Record. Re-derive the footprint from the SAME confirmed
// centre/rotation (metresToFootprintCorners(), the existing common-geometry
// helper — no second geometry model) with the NEW dimensions, so the
// customer does not have to redo their map placement merely because they
// corrected a size — but this is never silent: it is recorded in history
// exactly like any other Stage 1 change, and only ever fires when a
// confirmed footprint with genuinely different dimensions already exists.
// DORMANT since the Stage 1 Question Reduction (2026-09-01): this block is
// gated on q[0]==='width'||q[0]==='length', and both were removed from
// stage1Questions[] — see above — so saveStage1() can no longer be called
// with either as q[0] via the live sequential flow. Left fully intact,
// unrebuilt, exactly per the retirement classification: a future
// consolidated client-input page writing into p.facts.width/length will
// Consolidated Client Input Page (2026-09-02 — see MASTER-SPEC.md/
// CHANGELOG.md): this reconnected the day this comment was written. Now
// calls the shared reconcileFootprintWithCurrentDimensions(p) helper
// (defined just above saveStage1ClientInput() below) instead of its own
// inline copy of this logic — same exact behaviour for this (still
// dormant via the sequential flow, since width/length can't be q[0]
// here), and the SAME helper the new consolidated page's save handler
// calls, so there is exactly one re-derivation code path, not two.
if(q[0]==='width'||q[0]==='length')reconcileFootprintWithCurrentDimensions(p);
// Regs checker reads Stage 1 answers (heated, use, base): re-run saved results so they never go stale.
if(p.backgroundChecks&&p.backgroundChecks.regsChecker&&typeof runRegsChecker==='function')runRegsChecker(p);
save();
advanceStage1(id,idx,p)
}
// Default roller door size for an access type. The size table lives in
// building-layout.js (pcDoorSizeDefault), next to the Building Design door code.
function doorRuleFor(access){
return typeof pcDoorSizeDefault==='function'?pcDoorSizeDefault(access):null
}
let activeBuildingMap=null,activeBuildingMarker=null,activeFootprintAngle=0;
// One shared measurement implementation, reused on whichever map screen is currently
// open (building-position or site-boundary) — see activeMeasureMap below. Not a second,
// incompatible measurement system. activeMeasureMap doubles as "whichever map is
// currently on screen" for the shared map-VIEW-bearing controls added in the Stage 1
// Map Architecture task (rotateMapView()/resetMapNorth() below) — there is only ever
// one live map at a time, so a second "current map" reference is not needed.
let measureMode=null,measurePoints=[],activeMeasureMap=null;
let activeBoundaryMap=null,activeBoundaryPoints=[],activeBoundaryFootprintAngle=0;
// --- Map renderer: MapLibre GL JS (2026-08-27, Stage 1 Map Architecture task) ---
// Replaces Leaflet. Leaflet's core has no map-bearing/rotation concept; MapLibre is
// rotation-native (true bearing, built-in two-finger touch rotate) while still using
// plain raster XYZ tile sources — the same Esri satellite / OSM street tiles as
// before, unchanged, no vector-tile migration. See CODE-MAP.md/CHANGELOG.md.
//
// GOVERNING SEPARATION for this whole section:
//   MAP BEARING (camera/view rotation, transient display state)
//     != BUILDING ROTATION (activeFootprintAngle — engineering/project geometry)
//     != stored geographic lat/lng of the building footprint or site boundary.
// Rotating the map view calls ONLY map.rotateTo()/map.getBearing() — it never reads
// or writes p.facts, activeFootprintAngle, activeBoundaryFootprintAngle, or any
// corner/coordinate array. Every function that touches those stays exactly as
// geography-only as it was under Leaflet.
function mapStyleSpec(){
return {
version:8,
sources:{
'osm-street':{type:'raster',tiles:['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png','https://b.tile.openstreetmap.org/{z}/{x}/{y}.png','https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'&copy; OpenStreetMap contributors'},
'esri-satellite':{type:'raster',tiles:['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:19,attribution:'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community'}
},
layers:[
{id:'esri-satellite-layer',type:'raster',source:'esri-satellite',layout:{visibility:'visible'}},
{id:'osm-street-layer',type:'raster',source:'osm-street',layout:{visibility:'none'}}
]
}}
function setBaseLayer(map,which){
if(!map||!map.getLayer('esri-satellite-layer'))return;
map.setLayoutProperty('esri-satellite-layer','visibility',which==='satellite'?'visible':'none');
map.setLayoutProperty('osm-street-layer','visibility',which==='street'?'visible':'none')
}
// Map-view bearing is explicitly VIEW/display state, not project geometry — stored
// separately in sessionStorage (same idiom as the existing 's1q_'+id question-index
// state), never in p.facts, and never read back into activeFootprintAngle or any
// engineering calculation. Shared by both map screens so Map 1's chosen bearing
// carries into Map 2, and a "Save & exit" -> "Review Stage 1" round trip (this
// session only) preserves the last useful view rather than resetting to north.
function getSavedMapBearing(id){return Number(sessionStorage.getItem('pcMapBearing_'+id))||0}
function saveMapBearing(id,bearing){sessionStorage.setItem('pcMapBearing_'+id,String(((bearing%360)+360)%360))}
function updateBearingReadout(map){
let el=document.querySelector('#mapBearingReadout');if(!el||!map)return;
let b=Math.round(((map.getBearing()%360)+360)%360);
el.textContent=b===0?'Map view: facing North':`Map view: facing ${b}°`
}
// Shared MapLibre map factory for both Stage 1 map screens. pitch is hard-locked to 0
// three separate ways (maxPitch/minPitch/pitchWithRotate) — this task is map BEARING,
// not 3D/tilt. touchZoomRotate (pinch-zoom + two-finger rotate together) is left at
// its MapLibre default of enabled; touchPitch (two-finger vertical-drag tilt) is
// explicitly disabled so a rotate gesture can never also tilt the map.
// Mouse wheel over a map scrolls the page. The wheel zooms the map only after the map is clicked (or touched), or while Ctrl/Cmd is held.
function pcMapWheelGuard(map){
if(!map||!map.scrollZoom||typeof map.getContainer!=='function')return;
let active=false,timer=null;
const apply=()=>{if(active)map.scrollZoom.enable();else map.scrollZoom.disable()};
apply();
const box=map.getContainer();
['mousedown','touchstart'].forEach(type=>box.addEventListener(type,()=>{active=true;apply()},{passive:true}));
box.addEventListener('mouseleave',()=>{active=false;apply()});
box.addEventListener('wheel',event=>{
if(active||!(event.ctrlKey||event.metaKey))return;
map.scrollZoom.enable();clearTimeout(timer);timer=setTimeout(apply,300)
},{capture:true,passive:true})
}
function createProjectCheckMap(containerId,center,zoom,bearing){
let map=new maplibregl.Map({
container:containerId,style:mapStyleSpec(),
center:[center.lng,center.lat],zoom,bearing:bearing||0,
pitch:0,maxPitch:0,minPitch:0,pitchWithRotate:false,touchPitch:false,
attributionControl:true
});
map.addControl(new maplibregl.NavigationControl({showCompass:true,showZoom:true,visualizePitch:false}),'top-right');
pcMapWheelGuard(map);
map.on('rotate',()=>updateBearingReadout(map));
updateBearingReadout(map);
return map
}
function metresToFootprintCorners(center,widthM,lengthM,angleDeg){
const lat=center.lat,lng=center.lng,latRad=lat*Math.PI/180,mPerDegLat=111320,mPerDegLng=Math.max(1,111320*Math.cos(latRad)),halfW=(Number(widthM)||0)/2,halfL=(Number(lengthM)||0)/2,theta=(Number(angleDeg)||0)*Math.PI/180;
return [[-halfW,-halfL],[halfW,-halfL],[halfW,halfL],[-halfW,halfL]].map(([x,y])=>{const xr=x*Math.cos(theta)-y*Math.sin(theta),yr=x*Math.sin(theta)+y*Math.cos(theta);return [lat+(yr/mPerDegLat),lng+(xr/mPerDegLng)]})
}
function buildingDims(p){return {width:Math.max(1,Number(p.facts.width)||10),length:Math.max(1,Number(p.facts.length)||10)}}
// Draws/updates the building-footprint polygon as a GeoJSON source+layer pair
// (MapLibre has no L.polygon-style imperative shape API). metresToFootprintCorners()
// itself is completely unchanged — this only converts its [lat,lng] output into the
// [lng,lat] GeoJSON ring MapLibre expects, at the narrowest possible point, so no
// geometry math anywhere else in the app needs to know MapLibre exists. Guarded by
// isStyleLoaded() because addSource/addLayer (unlike Leaflet's addTo()) require the
// style to have finished its first load — see createProjectCheckMap() comment.
function updateBuildingLayer(p,map,center,angle,mode){
const d=buildingDims(p),corners=metresToFootprintCorners(center,d.width,d.length,angle);
const ring=corners.map(([lat,lng])=>[lng,lat]);ring.push(ring[0]);
const geojson={type:'Feature',geometry:{type:'Polygon',coordinates:[ring]},properties:{}};
const srcId=mode==='building'?'building-footprint':'boundary-footprint',color=mode==='building'?'#1f6f5c':'#2f5ea8';
const apply=()=>{
const src=map.getSource(srcId);
if(src)src.setData(geojson);
else{
map.addSource(srcId,{type:'geojson',data:geojson});
map.addLayer({id:srcId+'-fill',type:'fill',source:srcId,paint:{'fill-color':color,'fill-opacity':mode==='building'?.22:.18}});
map.addLayer({id:srcId+'-line',type:'line',source:srcId,paint:{'line-color':color,'line-width':3}})
}
};
if(map.isStyleLoaded())apply();else map.once('load',apply);
return corners
}
async function geocode(q){let res=await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&q=${encodeURIComponent(q)}`,{headers:{Accept:'application/json'}});if(!res.ok)throw new Error('search unavailable');let x=await res.json();return x[0]||null}

function runStage1Risks(p){
let f=p.facts,risks=[];
// `discipline` (2026-08-27, Stage 1 report restructuring — see MASTER-SPEC.md/
// CHANGELOG.md) is a PRESENTATION-ONLY grouping added alongside the existing
// `category` (issue/cost/programme, unchanged, still used by the internal
// review table). It does not change, remove, or add any trigger condition
// below — every existing rule fires on exactly the same facts as before.
// 'civils' = ground/base/level/services/drainage-adjacent; 'planning' =
// boundary/neighbour/approvals-adjacent; 'engineering' = building
// specification/compliance-adjacent; 'site' = the two site/map confirmation
// flags; 'general' = programme/commercial, not discipline-specific.
const add=(text,category,discipline,ruleId)=>risks.push({text,category,discipline:discipline||'general',ruleId:ruleId||''});
// Stage 1 answer checks (foundation/base, site levels, programme) come from the regs checker:
// rules FOUNDATION_BASE, SITE_LEVELS and PROGRAMME in regs-checker/rules.json, run by
// stage1AnswerChecks() in regs-checker/checker.js. Boundary, heating and services/drainage flags
// are covered by the regs-checker rules (B_BOUNDARY*, A_FRAME_BOUNDARY, L_ENERGY, L_2027_HEATED,
// H_DRAINAGE_QUOTE) and are not repeated here.
const answerChecks=typeof stage1AnswerChecks==='function'?stage1AnswerChecks(p):{risks:[],needInfo:[]};
answerChecks.risks.forEach(item=>add(item.text,item.category,item.discipline,item.ruleId));
if(projectReuseIntention(f)==='Yes — assess it for reuse')add('The customer would like to reuse the existing surface if it proves suitable; levels, drainage, services, structural capacity and anchoring suitability remain unverified.','cost','civils','REUSE_SURFACE');
if(projectReuseIntention(f)==='Not sure')add('Reuse of the existing surface is undecided; evidence is needed before any saving or replacement cost can be assumed.','cost','civils','REUSE_SURFACE');
const steel=projectIsSteelFreeStanding(f);
let specialistLowTemperatureFlag=steel?stage1SteelEnvelope(f).label==='Get professional support':Boolean(p.stage1Assessments?.specialistLowTemperatureFlag);
if(specialistLowTemperatureFlag)add('The stated internal temperature is below 2°C and requires specialist low-temperature envelope and temperature-control review.','cost','engineering','LOW_TEMPERATURE');
if(!risks.length)add(steel?'No immediate high-level issue was triggered by the information supplied. The project still needs competent verification before firm commitments.':'No immediate high-level issue was triggered by the information supplied, but Stage 2 evidence is still required before major commitments.','issue','general','NONE');
let actions=[steel?'Resolve the evidence gaps and obtain competent checks before making a firm supplier commitment.':'Complete Stage 2 before relying on the project as ready for firm supplier commitment.'];
if(projectReuseNeedsEvidenceAnswer(f)&&!p.evidence.length)actions.push('Upload any available topographical, utility, drainage, slab/foundation, ground-investigation or existing-site information for review.');
if(f.buildingPositionStatus==='skipped'||f.siteBoundaryStatus!=='confirmed')actions.push('Confirm the building position and site boundary on a map as soon as possible.');
if(projectReuseIntention(f)==='Yes — assess it for reuse')actions.push('Verify the existing surface against the proposed support reactions, anchoring requirements, levels, drainage and services before reuse is assumed.');
if(specialistLowTemperatureFlag)actions.push('Obtain specialist review of the envelope, floor, doors, vapour control and temperature-control requirements.');
p.risks1=risks;p.actions1=actions
}
function stage1MissingInfo(p){
let f=p.facts,missing=[];
// 'Unknown' retained here for legacy projects saved before the 2026-08-27
// wording revision (base's 'Unknown' option became 'Not sure') — still a
// valid stored value on any pre-existing project, must keep being recognised.
const uncertain=v=>['Not sure','Unknown'].includes(v);
const check=(key,label)=>{if(f[key]&&uncertain(f[key]))missing.push(`${label}: recorded as "${f[key]}" — treat as unconfirmed.`)};
check('level','Site level/gradient');check('services','Services/drains');check('closeBoundary','Boundaries/nearby buildings');check('base','Existing surface/base');
// level's plain 'No' (not level / gradient present) is a level-specific
// uncertain signal — added separately rather than to the shared `uncertain()`
// list above, since a bare 'No' is a legitimate, CONFIDENT answer for other
// keys (services='No', closeBoundary='No' both mean "no issue", not
// "unconfirmed") and must not be flagged there.
// Level "No", building position and site boundary need-info lines come from the regs checker
// (rules SITE_LEVELS and MAP_NOT_CONFIRMED in regs-checker/rules.json).
(typeof stage1AnswerChecks==='function'?stage1AnswerChecks(p).needInfo:[]).forEach(item=>missing.push(item.text));
if(projectReuseIntention(f)==='Not sure')missing.push('Existing-surface reuse intention: not yet decided.');
if(projectReuseIntention(f)==='Yes — assess it for reuse')missing.push('Existing-surface suitability, levels, drainage, services and anchoring capacity: not yet verified.');
if(projectReuseNeedsEvidenceAnswer(f)&&projectSiteEvidenceAvailability(f)==='No')missing.push('No drawings, surveys or other site information are currently available for the proposed building area.');
if(projectReuseNeedsEvidenceAnswer(f)&&projectSiteEvidenceAvailability(f)==='Not sure')missing.push('Availability of drawings, surveys or other site information: not yet known.');
if(projectReuseNeedsEvidenceAnswer(f)&&projectSiteEvidenceAvailability(f)==='Yes — I will upload them later')missing.push('Drawings, surveys or other site information have been declared but are still awaiting upload.');
if(!p.evidence.length)missing.push('No supporting site evidence (photos/documents) has been attached yet.');
return missing
}
// Stage 1 report restructuring (2026-08-27 — see MASTER-SPEC.md/CHANGELOG.md):
// groups the SAME p.risks1 entries by the `discipline` field added in
// runStage1Risks() above, purely for clearer presentation. No risk-trigger
// condition changes — this only changes how already-computed findings are
// labelled and ordered on the page/PDF.
function stage1DisciplineBlock(p,discipline,title,emptyNote){
let items=(p.risks1||[]).filter(r=>r.discipline===discipline);
if(!items.length)return emptyNote?`<div class="subhead">${esc(title)}</div><p class="meta">${esc(emptyNote)}</p>`:'';
return `<div class="subhead">${esc(title)}</div><div class="risk-list">${items.map(r=>`<div class="risk">${esc(r.text)}</div>`).join('')}</div>`
}
// Apply Locked Application Shell to Remaining Pages (2026-09-02): this
// report page (on-screen only — see below) now uses the locked Project
// Workspace shell. Reached by direct call from finalizeStage1() (never
// a hash change) so data-page is explicitly set here, same reasoning as
// stage1ClientInput() above. The complete logo moves from the standalone
// <img class="report-logo"> (kept, unchanged, for Stage 2's report —
// out of scope for this task) into .workspace-identity beside the
// heading, matching the locked example exactly. downloadReport() (PDF
// generation) does not read this DOM element at all — it builds the PDF
// independently via jsPDF text calls from p.facts/p.risks1 directly —
// so this is purely an on-screen layout change; the report's own
// content/data/PDF output is completely unaffected.
function stage1Summary(id){
if(!requireUser())return;
if(window.PROJECT_CHECK_PLATFORM_CONFIG&&window.PROJECT_CHECK_PLATFORM_CONFIG.stage2Mode&&!stage2AccessCached()){stage2AccessCheck().then(()=>{if((location.hash||'').startsWith('#stage1Summary/'+id))stage1Summary(id)})}
let p=getP(id);if(!p)return route('dashboard');
{
  const gaps=stage1SteelReportGaps(p);
  if(!p.stage1Complete&&(gaps.length||!p.stage1SummaryConfirmed)){
    app.innerHTML=`<main class="container stage1-workspace"><section class="stage1-tech-card"><h1>Stage 1 Free Report</h1><p>Complete the outstanding information and review the Project Summary first.</p><ul>${gaps.map(gap=>`<li>${esc(gap)}</li>`).join('')}</ul><button class="btn green" data-route="stage1Confirm" data-id="${esc(id)}">Open Project Summary</button></section></main>`;
    return;
  }
  if(!p.stage1Complete){
    p.stage1Complete=true;
    p.stage='Stage 1 complete';
    p.history.push({at:now(),text:'Stage 1 assessment completed'});
    save();
  }
  runStage1Risks(p);
  syncAuth();
}
document.body.dataset.page='stage1-shell';
ensureSiteChecks(p);
// 12 Dec 2026: risk names only, grouped (stage1ReportMarkup), then the preliminary illustration and the DECIDE block.
// No figures, distances, sources, explanations, solutions, envelope/site observations, foundation advice or door comparisons.
// 29 Dec 2026: the illustration matches the Building Design page (doors, and the confirmed design's indicative fire exits
// with their one neutral note). designProject is the real project, so fire exits, bays and gable posts are its own.
const stage1DrawingOpts={stage1:true,designProject:p};
const drawing=buildingDrawingForScreen({...p,facts:{...p.facts,structure:stage1KnownValue(p,"structure"),use:stage1KnownValue(p,"use")}},stage1DrawingOpts);
const drawingNote=drawing&&typeof pcDrawingFireNoteHtml==='function'?pcDrawingFireNoteHtml(p,stage1DrawingOpts):'';
app.innerHTML=`<div class="container stage1-report">${stage1ChangedReportBanner(p)}<div class="pagehead"><div class="workspace-identity"><img class="workspace-logo" src="assets/project-check-logo.png" alt="Project Check — Know before you build."><div><div class="eyebrow">${stage1ReportStatus(p)}</div><h1>Project Check — Stage 1 Free Report</h1><p class="meta">${esc(p.name)} · ${esc(p.address)}</p></div></div><button class="btn secondary" onclick="route('project','${esc(id)}')">Project workspace</button></div>
<p class="meta">The risks we found from your answers. Each one is a name only.</p>
<p class="meta stage1-guidance-only">Guidance only, not professional advice.</p>
${stage1ReportMarkup(p)}
${drawing?`<div class="card" style="margin-top:18px"><h3>Preliminary building illustration</h3><p class="meta">Preliminary Stage 1 illustration only, based on the sizes you gave — not a construction or fabrication drawing.</p><div class="svg-wrap">${drawing}</div>${drawingNote}</div>`:''}
${stage1CompareMarkup()}
${stage1OptionsMarkup(p)}${budgetQuoteCardMarkup(p)}</div>`
}

const stage2Questions=[
['beneathSurface','What is known to be beneath the visible surface?','select',['Existing concrete slab','Hardcore / stone build-up','Made ground / fill','Natural ground','Mixed / uncertain','Unknown','New Base Design']],
['slabThickness','Is the existing slab thickness known?','select',['Yes','No','Not applicable','Not sure']],
['slabThicknessDetail','If known, what slab thickness information do you have?','text','e.g. 200 mm, variable, drawing reference'],
['reinforcement','Is the slab reinforcement known?','select',['Yes','No','Not applicable','Not sure']],
['groundTesting','Has any ground or slab investigation been completed?','select',['Yes — ground investigation','Yes — trial pits','Yes — core samples / slab testing','Yes — more than one of these','No','In progress','Not sure']],
['surfaceCondition','What is known about the condition of the footprint?','select',['No obvious issues reported','Cracking / settlement','Potholes / damaged surface','Standing water / drainage issue','Heavy vehicle damage','Multiple issues','Not assessed',"I don't know"]],
['topo','Is a topographical/level survey available?','select',['Yes','No','In progress','Not sure']],
['drainInfo','Is reliable drainage information available?','select',['Yes — drawings / survey','Partly','No','Not sure']],
['serviceInfo','Is reliable underground-service information available?','select',['Yes — survey / verified drawings','Partly','No','Not sure']],
['planning','What is the planning position?','select',['Not started','Pre-application / advice stage','Application being prepared','Submitted','Approved','Permission believed not required','Not sure']],
['planningPermissionType','Is your permission temporary or full?','select',['Temporary','Full','Not applied yet','Not sure']],
['planningConstraints','Are any planning constraints or previous conditions known?','select',['Yes','No','Not sure']],
['planningDetail','Planning constraints / previous history details','textarea','Add anything known about conditions, neighbours, highways, height, appearance or previous applications'],
['buildingControl','What is the Building Regulations / Building Control position?','select',['Not started','Building Control route selected','Design information being prepared','Application / plans submitted','Approved / accepted stage reached','Not sure']],
['fireStrategy','Is a project fire strategy or fire-design review available?','select',['Yes','No','In progress','Not sure']],
['sprinklers','Are sprinklers required, proposed or expected?','select',['Yes','No','Not sure']],
['occupancy','Approximate maximum number of people expected in the building?','number',''],
['racking','Will the building contain significant racking?','select',['Yes','No','Not sure']],
['mezzanine','Is a mezzanine or internal upper floor proposed?','select',['Yes','No','Not sure']],
['crane','Is an overhead crane or other significant suspended load proposed?','select',['Yes','No','Not sure']],
['hazardous','Will hazardous, flammable or unusual materials/processes be present?','select',['Yes','No','Not sure']],
// 'wetProcess' ("Will there be washdown, valeting or another wet process?")
// removed 2026-08-24 per governance decision (MASTER-SPEC.md / CHANGELOG.md) —
// do not reinstate and do not add a replacement question merely to keep the
// question count the same. The label() mapping below is kept so that any
// project with a value already saved under the old key still renders
// correctly in the Stage 2 report instead of falling back to the raw key.
['ev','Is EV charging planned inside or immediately around the building?','select',['Yes','No','Not sure']],
['supplierQuotes','Do you already have supplier quotations for this project?','select',['Yes — one','Yes — two','Yes — three or more','No','Not yet','Not sure']],
// 12 Dec 2026: moved from the Stage 1 Building Design "Building Regulations and planning" block. Saved to the project facts
// (the regs checker reads them there). The existing building questions only show when the Stage 1 link/close answer is Yes.
['regsStored','What will be stored?','select',['General storage','Flammable liquids, gases or spirits','Not sure']],
['regsServices','Will there be offices, toilets or a canteen inside?','select',['Yes','No','Not sure']],
['regsExistingArea','What is the floor area of the existing building (m²)? Leave blank if you do not know.','number',''],
['regsExistingHeight','How tall is the existing building (m)? Leave blank if you do not know.','number','']
];
const STAGE2_FACT_KEYS={regsStored:{'General storage':'general','Flammable liquids, gases or spirits':'flammable'},regsServices:null,regsExistingArea:null,regsExistingHeight:null};
// "If known" questions: a blank answer is allowed (no blocking pop-up), and the client can tick "I don't know".
const STAGE2_OPTIONAL_KEYS=['regsExistingArea','regsExistingHeight','slabThicknessDetail','planningDetail','occupancy'];
const STAGE2_UNKNOWN="I don't know";
// Answered in Stage 1 (Your project): shown pre-filled in Stage 2.
const STAGE2_FROM_STAGE1_KEYS=['mezzanine','hazardous','buildingControl','supplierQuotes','slabThickness','reinforcement'];
// What Stage 1 already told us, in the words of the Stage 2 answer ('' = nothing to fill in).
function stage2PrefillValue(p,key){
  const have=yourProjectHave(p),base=yourProjectValue(p,'base');
  if(key==='mezzanine'||key==='hazardous')return yourProjectValue(p,key);
  if(key==='buildingControl')return have.includes('buildingControl')?'Approved / accepted stage reached':'';
  if(key==='supplierQuotes')return have.includes('buildingQuote')?'Yes — one':'';
  if(key==='slabThickness'||key==='reinforcement')return base==='Soil / grass'?'Not applicable':'';
  return ''
}
function stage2QuestionsFor(p){
  const f=projectFacts(p),nearExisting=projectAdjacentBuildingNeedsJunction(f),services=yourProjectValue(p,'services'),hazardous=yourProjectValue(p,'hazardous');
  return stage2Questions.filter(q=>{
    if(['regsExistingArea','regsExistingHeight'].includes(q[0]))return nearExisting;
    // The services question is answered in Stage 1 (Your project), so it is never asked again here; only Not sure or blank is asked.
    if(q[0]==='serviceInfo')return services==='Not sure'||!services;
    // What will be stored comes from the Stage 1 flammable / hazardous answer; asked only when that was Not sure (or unanswered).
    if(q[0]==='regsStored')return !(hazardous==='Yes'||hazardous==='No');
    return true
  })
}
function stage2Value(p,key){
  const f=projectFacts(p);
  if(key in STAGE2_FACT_KEYS){const map=STAGE2_FACT_KEYS[key],v=f[key];if(v===undefined||v===null){if(key==='regsStored'){const h=yourProjectValue(p,'hazardous');if(h==='Yes')return 'Flammable liquids, gases or spirits';if(h==='No')return 'General storage'}return (p.stage2&&p.stage2[key]===STAGE2_UNKNOWN)?STAGE2_UNKNOWN:''};return map?(Object.keys(map).find(k=>map[k]===v)||String(v)):String(v)}
  return (p.stage2&&p.stage2[key])||(STAGE2_FROM_STAGE1_KEYS.includes(key)?stage2PrefillValue(p,key):'')
}
// Shared "evidence can be added at any time" panel rendered on every Stage 2
// question — this is the one place that panel is templated, so adding the
// upload control here covers all Stage 2 questions uniformly, not just the
// evidence-flavoured ones (topo/drainage/services etc.).
//
// Rendered separately from stage2()'s own full-page re-render, and re-wired
// in place after each upload, specifically so uploading never touches the
// #answer control — a full stage2(id) re-render would reset it back to the
// last SAVED answer (p.stage2[q[0]]), discarding a selection the customer
// made but hadn't clicked "Save & continue" on yet.
//
// Stage 2 uploads are tagged with p.stage (here always 'Stage 2', since
// startStage2() sets that before this screen is reachable), so they add to
// the same project.evidence array as every other upload location but are
// correctly excluded from the Stage 1 two-file allowance (stage1EvidenceCount
// only counts stage==='Stage 1'). There is no separate Stage 2 upload limit
// in the existing product — none is introduced here, per instruction.
// Sends the signed-in user's Supabase token so the billing endpoints can verify who is asking.
async function billingAuthHeaders(){
  const headers={'Content-Type':'application/json'};
  try{
    const client=window.ProjectCheckPlatform&&window.ProjectCheckPlatform.client;
    if(client){const {data}=await client.auth.getSession();const token=data&&data.session&&data.session.access_token;if(token)headers.Authorization='Bearer '+token}
  }catch(e){}
  return headers;
}
// Billing check for Stage 2, cached in memory for about a minute. result is null when the check could not be made.
const STAGE2_ACCESS_TTL=60000;
let stage2AccessCache=null,stage2AccessPending=null,stage2PlanNoteFor='';
const STAGE2_NEEDS_PLAN_NOTE='Stage 2 needs an active plan. Choose Unlock Stage 2 to continue.';
const STAGE2_COMING_SOON_MESSAGE="Stage 2 is coming soon. Your Stage 1 report is ready now, and we'll let you know when Stage 2 opens.";
function stage2ComingSoon(result){
  if(result&&typeof result==='object'){
    if(result.allowed===true)return false;
    if(result.mode==='coming-soon')return true;
  }
  const cfg=window.PROJECT_CHECK_PLATFORM_CONFIG;
  return Boolean(!result&&cfg&&cfg.stage2Mode==='coming-soon');
}
function stage2PlanNoteHTML(id){
  if(stage2PlanNoteFor!==id)return '';
  const hit=stage2AccessCached();
  const msg=stage2ComingSoon(hit&&hit.result)?STAGE2_COMING_SOON_MESSAGE:STAGE2_NEEDS_PLAN_NOTE;
  return `<div class="banner stage2-coming-soon-banner" role="status"><b>${esc(msg)}</b></div>`;
}
function stage2AccessCached(){
  const uid=(state.user&&state.user.id)||'';
  if(stage2AccessCache&&stage2AccessCache.uid===uid&&Date.now()-stage2AccessCache.at<STAGE2_ACCESS_TTL)return stage2AccessCache;
  return null;
}
function stage2AccessSet(result){stage2AccessCache={uid:(state.user&&state.user.id)||'',at:Date.now(),result}}
function stage2AccessCheck(){
  const hit=stage2AccessCached();
  if(hit)return Promise.resolve(hit.result);
  if(stage2AccessPending)return stage2AccessPending;
  stage2AccessPending=(async()=>{
    let result=null;
    try{
      const response=await fetch('/api/stage2-access',{method:'GET',headers:await billingAuthHeaders(),credentials:'omit'});
      if(response.status===401)result={configured:true,allowed:false,status:'inactive'};
      else if(response.ok){const data=await response.json();if(data&&typeof data.configured==='boolean')result=data}
    }catch(e){result=null}
    stage2AccessSet(result);
    return result;
  })().finally(()=>{stage2AccessPending=null});
  return stage2AccessPending;
}
function stage2Blocked(result){return Boolean(stage2ComingSoon(result)||(result&&result.configured===true&&result.allowed!==true))}
function sendToUnlock(id){stage2PlanNoteFor=id;route('stage1Summary',id)}
// 12 Dec 2026: Stage 2 opens once Stage 1 is complete.
// Unlock Stage 2: checks live Stripe checkout first. While billing is not enabled the Stage 2 preview opens as before, with a calm note that no payment was taken.
const STAGE2_PREVIEW_NOTE='Preview mode — no payment taken yet';
function stage2PreviewActive(id){try{return sessionStorage.getItem('s2preview_'+id)==='1'}catch(e){return false}}
function stage2PreviewBanner(id){return stage2PreviewActive(id)?`<div class="banner s2-preview-note" role="status"><b>${STAGE2_PREVIEW_NOTE}</b><div class="meta">You are looking at the Stage 2 preview. You have not been charged.</div></div>`:''}
async function unlockStage2(id,button){
  const p=getP(id);if(!p)return;
  if(button){if(button.dataset.busy)return;button.dataset.busy='1';button.disabled=true}
  const done=()=>{if(button){delete button.dataset.busy;button.disabled=false}};
  let result=null;
  try{
    const response=await fetch('/api/stripe-checkout',{method:'POST',headers:await billingAuthHeaders(),credentials:'omit',body:JSON.stringify({projectId:id,returnUrl:location.origin+'/#stage2Summary/'+id})});
    if(response.status===401){done();alert('Please sign in to unlock Stage 2.');return}
    try{result=await response.json()}catch(e){result=null}
  }catch(e){result=null}
  if(result&&result.mode==='coming-soon'&&result.allowed!==true){
    stage2AccessSet({configured:true,allowed:false,mode:'coming-soon',message:result.message||STAGE2_COMING_SOON_MESSAGE});
    done();return sendToUnlock(id);
  }
  if(stage2ComingSoon(stage2AccessCached()&&stage2AccessCached().result)&&!(result&&result.allowed===true)){
    done();return sendToUnlock(id);
  }
  if(result&&result.configured===true&&typeof result.url==='string'&&/^https:\/\//.test(result.url)){location.assign(result.url);return}
  if(result&&result.configured===false)stage2AccessSet({configured:false,allowed:true,mode:result.mode||'preview'});
  try{sessionStorage.setItem('s2preview_'+id,'1')}catch(e){}
  stage2PlanNoteFor='';
  done();route('stage2Summary',id)
}
async function startStage2(id){
  const p=getP(id);
  if(!(p&&p.stage1Complete))return route('stage1Workspace',id);
  const access=await stage2AccessCheck();
  if(stage2Blocked(access))return sendToUnlock(id);
  stage2PlanNoteFor='';
  route('stage2Summary',id)
}
function stage2EvidencePanelHTML(p){
return `<div class="actions"><label class="btn secondary" for="s2files" style="display:inline-block">Upload files</label></div><input type="file" id="s2files" multiple accept=".pdf,.docx,.doc,.rtf,.dwg,.png,.jpg,.jpeg" style="display:none"><p class="meta">${uploadsLabel(p,p.stage)}</p><p class="meta upload-ai-notice">Files you upload are read by AI to check them against your project. See our <a href="/privacy" data-route="privacy">Privacy Policy</a>.</p><p class="meta" id="s2UploadNote" role="status" aria-live="polite"></p>${uploadTipsHTML()}${stage2GuidancePanelHTML(p)}<p class="meta">${p.evidence.length?`${p.evidence.length} file(s) recorded for this project: ${p.evidence.map(e=>esc(e.name)).join(', ')}`:'No files uploaded yet for this project.'}</p>${drawingReadingHost(p)}`
}
function wireStage2EvidenceUpload(p){
let inp=document.querySelector('#s2files');if(!inp)return;
inp.onchange=()=>uploadProjectFiles(p,inp,()=>{
let st=document.querySelector('#s2evidenceStatus');if(st)st.innerHTML=stage2EvidencePanelHTML(p);
wireStage2EvidenceUpload(p)
},document.querySelector('#s2UploadNote'),{stage:p.stage})
}
// Occupancy is still asked; the Stage 1 answer is shown beside it, and "Not matching" when the two disagree.
function stage2OccupancyNote(p){
  const stage1=yourProjectValue(p,'peopleOver60');if(!stage1)return '';
  const typed=Number(p.stage2&&p.stage2.occupancy),many=Number.isFinite(typed)&&String(p.stage2.occupancy).trim()!==''?typed>60:null;
  const clash=many!==null&&((stage1==='Yes'&&!many)||(stage1==='No'&&many));
  return `<p class="banner stage2-from-stage1"><b>In Stage 1 you said:</b> ${esc(stage1)} – a lot of people inside at the busiest time.${clash?' <b>Not matching</b> – we will go through this with you.':''}</p>`
}
// Questions the client already answered in Stage 1 are filled in here: confirm or change.
function stage2FromStage1Note(p,q){
  if(q[0]==='occupancy')return stage2OccupancyNote(p);
  if(!STAGE2_FROM_STAGE1_KEYS.includes(q[0])||(p.stage2&&p.stage2[q[0]])||!stage2PrefillValue(p,q[0]))return '';
  return `<p class="banner green stage2-from-stage1"><b>From Stage 1 – confirm or change</b></p>`
}
// Text and number questions: an "I don't know" tick, so the client can carry on.
function stage2Control(q,val){
  if(q[2]==='select'||q[2]==='select-other')return controlFor(q,val);
  const unknown=val===STAGE2_UNKNOWN;
  return `${controlFor(q,unknown?'':val)}<label class="stage2-unknown" style="display:flex;gap:10px;align-items:center;min-height:44px;margin-top:8px"><input type="checkbox" id="answerUnknown"${unknown?' checked':''} style="width:20px;height:20px;flex:none"> ${STAGE2_UNKNOWN}</label>`
}
function wireStage2Unknown(){
  const box=document.querySelector('#answerUnknown'),input=document.querySelector('#answer');
  if(!box||!input)return;
  const sync=()=>{input.disabled=box.checked;if(box.checked)input.value=''};
  box.addEventListener('change',sync);sync()
}
// Extra upload slots on the planning questions and the wind and snow section.
const STAGE2_PLANNING_KEYS=['planning','planningPermissionType'];
function stage2UploadSlot(p,tag,title,note,buttonText){
  const files=(p.evidence||[]).filter(entry=>entry.uploadFor===tag);
  return `<div class="stage1-evidence-row your-project-upload-row stage2-upload-slot" data-s2-slot="${tag}"><div><strong>${esc(title)}</strong>${note?`<p class="meta">${esc(note)}</p>`:''}<p class="meta">${files.length?`${files.length} file${files.length===1?'':'s'} added`:'Nothing added yet'}. ${uploadsLabel(p,p.stage)}</p><p class="meta stage2-upload-note">${esc(S2C_UPLOAD_NOTE)}</p></div><button type="button" class="btn secondary" data-s2-upload="${tag}">${esc(buttonText||'Upload')}</button></div><input type="file" accept=".pdf,.docx,.doc,.rtf,.dwg,.png,.jpg,.jpeg" hidden data-s2-input="${tag}">`
}
function stage2ExtraPanel(p,q){
  if(!STAGE2_PLANNING_KEYS.includes(q[0]))return '';
  return `<div class="banner stage2-planning-notice"><div id="s2PlanningSlot">${stage2UploadSlot(p,'planningDecisionNotice','Planning decision notice','PDF, DOCX, DOC, RTF, DWG, PNG or JPG')}</div><p id="s2PlanningStatus" role="status" aria-live="polite" class="meta"></p></div>`
}
// Wires every upload slot inside root: tags the new files and re-draws the slot.
function wireStage2UploadSlots(p,root,redraw){
  root.querySelectorAll('[data-s2-upload]').forEach(button=>{
    const tag=button.dataset.s2Upload,input=root.querySelector(`[data-s2-input="${tag}"]`);
    if(!input)return;
    button.onclick=()=>{input.value='';input.click()};
    input.onchange=()=>{const before=(p.evidence||[]).length;uploadProjectFiles(p,input,()=>{(p.evidence||[]).slice(before).forEach(entry=>{entry.uploadFor=tag});save();redraw()},document.querySelector('#s2PlanningStatus')||document.querySelector('#s2WindSnowStatus'))}
  })
}
function wireStage2ExtraPanel(p,id){
  const host=document.querySelector('#s2PlanningSlot');if(!host)return;
  const draw=()=>{host.innerHTML=stage2UploadSlot(p,'planningDecisionNotice','Planning decision notice','PDF, DOCX, DOC, RTF, DWG, PNG or JPG');wireStage2UploadSlots(p,host,draw)};
  wireStage2UploadSlots(p,host,draw)
}
function stage2(id){
if(!requireUser())return;let p=getP(id);if(!p)return;
const stage2Questions=stage2QuestionsFor(p);
let idx=Number(sessionStorage.getItem('s2q_'+id)||0);idx=Math.max(0,Math.min(stage2Questions.length-1,idx));let q=stage2Questions[idx],val=stage2Value(p,q[0]);
app.innerHTML=`<div class="container"><div class="pagehead"><div><div class="eyebrow">Stage 2 · Question ${idx+1} of ${stage2Questions.length}</div><h1>${esc(p.name)}</h1><p class="meta">Deeper evidence and risk assessment</p></div><button class="btn secondary" onclick="route('stage2Summary','${esc(id)}')">Save & exit</button></div>${progressBar(idx,stage2Questions.length)}<div class="stage-layout"><div class="steps" tabindex="0" role="list" aria-label="Stage 2 questions">${stage2Questions.map((x,i)=>`<div class="step ${i===idx?'active':i<idx?'done':''}" role="listitem">${i+1}. ${esc(x[1].replace(/\?.*/,''))}</div>`).join('')}</div><div class="card"><h2>${esc(q[1])}</h2>${stage2FromStage1Note(p,q)}<div class="field">${stage2Control(q,val)}</div>${stage2ExtraPanel(p,q)}<div class="banner"><b>Evidence can be added at any time.</b><div class="meta">${esc(S2C_UPLOAD_PROMPTS[q[0]]||'Upload quotations, drawings, planning information, surveys, specifications and photographs in the project workspace.')}</div><div id="s2evidenceStatus" style="margin-top:10px">${stage2EvidencePanelHTML(p)}</div></div><div class="actions"><button class="btn secondary" ${idx===0?'disabled':''} onclick="moveStage2('${esc(id)}',${idx-1})">Back</button><button class="btn green" onclick="saveStage2('${esc(id)}',${idx})">${idx===stage2Questions.length-1?'Complete Stage 2':'Save & continue'}</button></div></div></div></div>`;
wireStage2EvidenceUpload(p);wireStage2ExtraPanel(p,id);wireStage2Unknown()
// Same scroll-reset as stage1() (see the comment there) — question/evidence
// content height varies here too (uploaded-file list length), and this is a
// full innerHTML replacement with no navigation for the browser to reset
// scroll on its own.
window.scrollTo(0,0)
}
function moveStage2(id,idx){sessionStorage.setItem('s2q_'+id,idx);stage2(id)}
function saveStage2(id,idx){
let p=getP(id),stage2Questions=stage2QuestionsFor(p),q=stage2Questions[idx],v=document.querySelector('#answer').value.trim();
const unknown=Boolean(document.querySelector('#answerUnknown')?.checked);
if(unknown)v=STAGE2_UNKNOWN;
if(!v&&!STAGE2_OPTIONAL_KEYS.includes(q[0]))return alert('Please answer this question before continuing.');
if(q[0] in STAGE2_FACT_KEYS){
  const f=projectFacts(p),map=STAGE2_FACT_KEYS[q[0]];
  if(v===STAGE2_UNKNOWN){delete f[q[0]];p.stage2[q[0]]=STAGE2_UNKNOWN}
  else if(!v)delete f[q[0]];
  else if(q[2]==='number'){const n=Number(v);if(!Number.isFinite(n)||n<0)return alert('Enter a number, or leave it blank.');f[q[0]]=n;if(p.stage2[q[0]]===STAGE2_UNKNOWN)delete p.stage2[q[0]]}
  else f[q[0]]=map?(map[v]||v):v;
  if(typeof runRegsChecker==='function')runRegsChecker(p);
}else p.stage2[q[0]]=v;
p.history.push({at:now(),text:`Stage 2 information added: ${q[1]}`});save();
if(idx===stage2Questions.length-1){sessionStorage.removeItem('s2q_'+id);p.stage2Complete=true;p.stage='Stage 2 complete';runStage2Risks(p);p.history.push({at:now(),text:'Stage 2 assessment completed'});save();stage2Summary(id)}else moveStage2(id,idx+1)
}
function runStage2Risks(p){
let s={...p.stage2},f=p.facts,risks=[],actions=[];
STAGE2_FROM_STAGE1_KEYS.forEach(key=>{const v=stage2PrefillValue(p,key);if(!s[key]&&v)s[key]=v});
if(['Unknown','Mixed / uncertain'].includes(s.beneathSurface)||s.groundTesting==='No'||s.groundTesting==='Not sure')risks.push('Ground/slab evidence is insufficient to confirm the correct foundation or base solution.');
if(['No','Not sure'].includes(s.slabThickness)&&f.base==='Concrete')risks.push('An existing concrete surface is present but its structural build-up/thickness is not confirmed.');
if(['No','Not sure'].includes(s.reinforcement)&&f.base==='Concrete')risks.push('Existing slab reinforcement is not confirmed, so load/foundation assumptions remain uncertain.');
if(s.surfaceCondition!=='No obvious issues reported'&&s.surfaceCondition!=='Not assessed'&&s.surfaceCondition!==STAGE2_UNKNOWN)risks.push(`Footprint condition requires review: ${s.surfaceCondition}.`);
if(s.topo!=='Yes')risks.push('Reliable level/topographical evidence is not yet confirmed.');
if(s.drainInfo!=='Yes — drawings / survey')risks.push('Drainage information is incomplete or unverified.');
if(yourProjectValue(p,'services')!=='No'&&s.serviceInfo!=='Yes — survey / verified drawings')risks.push('Underground-service information is incomplete or unverified.');
if(['Not started','Not sure'].includes(s.planning))risks.push('Planning position is not yet sufficiently established for firm programme assumptions.');
if(['Not started','Not sure'].includes(s.buildingControl))risks.push('Building Regulations / Building Control position is not yet sufficiently established.');
if(s.fireStrategy!=='Yes')risks.push('Project-specific fire design information is not yet confirmed.');
if(s.racking==='Yes')risks.push('Significant racking can affect slab flatness/loading, layout, fire strategy and building coordination.');
if(s.mezzanine==='Yes')risks.push('A mezzanine/internal upper floor changes structural, fire, access and Building Regulations requirements.');
if(s.crane==='Yes')risks.push('Crane/suspended loads require specific structural coordination and must not be treated as a standard building load case.');
if(s.hazardous==='Yes')risks.push('Hazardous/unusual processes may materially affect fire, ventilation, separation and compliance requirements.');
if(s.ev==='Yes')risks.push('EV charging should be coordinated with electrical capacity, layout and fire-risk considerations.');
if(!risks.length)risks.push('No major Stage 2 issue was triggered by the answers supplied, but supplier quotations and final design information still require comparison and verification.');
actions.push('Compare supplier quotations on a like-for-like basis before selecting a provider.');
if(s.groundTesting==='No'||s.groundTesting==='Not sure')actions.push('Obtain appropriate ground/slab evidence before final foundation design.');
if(s.topo!=='Yes')actions.push('Obtain reliable level/topographical information.');
if(yourProjectValue(p,'services')!=='No'&&s.serviceInfo!=='Yes — survey / verified drawings')actions.push('Verify underground services before excavation/foundation work.');
if(s.drainInfo!=='Yes — drawings / survey')actions.push('Verify drainage routes and any conflicts with the proposed footprint.');
if(['Not started','Not sure'].includes(s.planning))actions.push('Establish the planning route and programme before treating supplier lead times as the whole project programme.');
if(['Not started','Not sure'].includes(s.buildingControl))actions.push('Establish the Building Control route and required design submissions.');
p.risks2=risks;p.actions2=actions
}
// Planning Batch 2 (2026-08-26): short, plain-English "pill" label for the
// Stage 2 Planning card's status — mirrors STAGE3_STATUS_LABEL's placement
// (short customer-wording map lives in app.js; the longer restrained
// paragraph per status is computed in evidence.js's
// PLANNING_LIFECYCLE_POSITION_TEXT/buildPlanningStage2Summary()). Never a
// raw enum string is shown to the customer.
const PLANNING_LIFECYCLE_CUSTOMER_LABEL={PREPARATION:'Planning preparation',SUBMITTED:'Planning application submitted',VALIDATED:'Planning application validated',CONSULTATION_IN_PROGRESS:'Planning consultation underway',CONSULTATION_REVIEW:'Planning consultation being assessed',FAVOURABLE_FORMAL_DECISION_PENDING:'Planning progressing positively — formal decision pending',UNCERTAIN_MATERIAL_ISSUE_OUTSTANDING:'Planning issue requires attention',APPROVED_WITH_CONDITIONS:'Planning approved with conditions',APPROVED_PRE_START_ACTIONS_OUTSTANDING:'Planning approved — actions required before work starts',APPROVED_BASELINE_VARIED_OR_AMENDED:'Planning approval updated'};

// ==== Stage 2 project pack (19 Dec 2026): header strip, status pills and six section cards. =====================================
// Pure layout over the existing builders: no check, rule or wording changes here. Nation shown as a badge; the pills count what the saved checks found.
const STAGE2_PACK_KEYS={planning:['planningNeedInfo','decisionNotice','temporaryOrFull'],regs:['fireBoundary','fireExits','energy','mezzanine','buildingControlRoute'],site:['slabBase','drainage']};
function stage2SpecSummary(p){
  const f=projectFacts(p),m=v=>stage1HasValue(v)&&Number(v)>0?`${Number(v)}`:'',ridge=projectRidgeHeight(p);
  const size=m(f.length)&&m(f.width)?`${m(f.width)} m wide × ${m(f.length)} m long`:'Size not added';
  const bits=[m(f.height)?`Eaves ${m(f.height)} m`:'',ridge!==null&&Number.isFinite(ridge)?`Ridge ${ridge.toFixed(1)} m`:''].filter(Boolean);
  const frame=[f.frame,f.frameType,f.cladding,f.claddingType,f.buildingType,f.buildingUse||f.use].filter(v=>stage1HasValue(v)).map(String);
  return {size,heating:projectHeatingSummary(f),eavesRidge:bits.join(' · '),detail:[...new Set(frame)].join(' · '),postcode:siteChecksPostcode(p)||String(p.postcode||extractProjectPostcode(p.address)||'')}
}
// The building facts suppliers price from: width before length, eaves, and how it will be heated. Used on the Quotations page and the Stage 2 design summary.
function quotationBuildingMarkup(p){
  const spec=stage2SpecSummary(p);
  return `<div class="card quotation-building" style="margin-top:18px"><h3>Your building</h3><dl class="budget-quote-list"><div><dt>Size</dt><dd>${esc(spec.size)}</dd></div>${spec.eavesRidge?`<div><dt>Heights</dt><dd>${esc(spec.eavesRidge)}</dd></div>`:''}<div><dt>Heating</dt><dd>${esc(spec.heating)}</dd></div></dl></div>`
}
function stage2StatusCounts(p){
  const saved=p.backgroundChecks&&p.backgroundChecks.regsChecker,results=regsSavedResults(saved).filter(item=>item.ruleId!=='PLAN_PD');
  const quote=item=>/QUOTE/.test(item.ruleId);
  const needInfo=new Set(results.filter(item=>item.result==='need info'&&item.needInfo).map(item=>item.needInfo));
  const checks=typeof stage1SiteCheckNames==='function'?stage1SiteCheckNames(p):{needInfo:false};
  // The energy checks add no need-info line of their own while the heating level is missing, so the gap is counted here, once.
  let need=needInfo.size+(projectHeatingGap(projectFacts(p))==='level'?1:0)+stage1UnreadableFileNames(p).length+(checks.needInfo?1:0)+(stage1PermittedDevelopment(p).status==='unknown'?1:0);
  return {
    action:results.filter(item=>item.result==='potential problem'&&item.scope!=='customer'&&!quote(item)).length,
    supplier:results.filter(item=>quote(item)&&item.result!=='ok'&&item.result!=='need info').length+(stage2WindSnowDocs(p).length?0:1),
    support:results.filter(item=>item.scope==='customer'&&(item.result==='note'||item.result==='potential problem')).length,
    need
  }
}
// opts.sizeShownBelow: the Stage 2 report page already shows size and heating in its own "Your building" section, so the strip leaves them out (one place only).
function stage2HeaderStripMarkup(p,id,opts){
  const below=!!(opts&&opts.sizeShownBelow),spec=stage2SpecSummary(p),nation=planningProjectNation(p),counts=stage2StatusCounts(p);
  const pill=(cls,n,label)=>`<li class="s2-pill s2-pill--${cls}"><b>${n}</b><span>${label}</span></li>`;
  return `<section class="card s2-strip" aria-label="Project summary">
<div class="s2-strip-main"><div class="s2-strip-spec"><span class="s2-label">${below?'Heights and site':'Your building'}</span>${below?'':`<strong class="s2-spec-size">${esc(spec.size)}</strong>`}${spec.eavesRidge?`<span class="s2-spec-line">${esc(spec.eavesRidge)}</span>`:''}${spec.detail?`<span class="s2-spec-line">${esc(spec.detail)}</span>`:''}${below?'':`<span class="s2-spec-line">Heating: ${esc(spec.heating)}</span>`}<span class="s2-spec-line">${spec.postcode?`Postcode ${esc(spec.postcode)}`:'Postcode not added'}</span></div>
<div class="s2-strip-nation"><span class="s2-label">UK nation</span><span class="s2-nation s2-nation--${nation?esc(nation.toLowerCase().replace(/\s+/g,'-')):'unset'}">${esc(nation||'Not set yet')}</span></div></div>
<ul class="s2-pills" aria-label="Status counts">${pill('action',counts.action,'Action needed')}${pill('supplier',counts.supplier,'Check with supplier')}${pill('support',counts.support,'Get professional support')}${pill('info',counts.need,'Need info')}</ul>
<div class="s2-strip-actions actions"><button type="button" class="btn secondary" onclick="window.print()">Print</button><button type="button" class="btn green" onclick="downloadReport('${esc(id)}','s2')">Download Stage 2 PDF</button></div></section>`
}
function stage2PackSection(n,key,title,intro,body){
  return `<section class="card s2-section s2-section--${key}" aria-labelledby="s2h-${key}"><header class="s2-section-head"><span class="s2-section-tag">${n}</span><div><h2 id="s2h-${key}">${esc(title)}</h2>${intro?`<p class="meta">${esc(intro)}</p>`:''}</div></header><div class="s2-section-body">${body}</div></section>`
}
function stage2PackAnswers(p,keys){
  const lines=[];keys.forEach(key=>(STAGE2_REPORT_ANSWERS[key]||[]).forEach(k=>lines.push(k)));
  const out=stage2ReportAnswerLines(p,[...new Set(lines)]);
  return out.length?`<div class="s2-sub"><h4>Your Stage 2 answers</h4><ul>${out.map(line=>`<li>${esc(line.text)}</li>`).join('')}</ul></div>`:''
}
function stage2PackSections(p,parts){
  const sub=html=>html&&html.trim()?`<div class="s2-sub">${html}</div>`:'';
  const planning=stage2PackSection('01','planning','Planning','Constraints, nearby industrial approvals, nearby council refusals and likely planning conditions.',
    `${sub(stage2PlanningStatusBlock(p))}${sub(stage2SolutionsMarkup(p,STAGE2_PACK_KEYS.planning))}${parts.planningCard||''}${stage2PlanningChecksMarkup(p)}${stage2SiteChecksAllMarkup(p)}`);
  const regs=stage2PackSection('02','regs','Building Regulations & Fire','Start rules for your nation, boundary fire walls and roofs, fire exits, energy and insulation, and any mezzanine.',
    `<div class="s2-sub stage2-guidance"><h3>What your risks mean</h3>${stage2RegsFindingsBlock(p)}${stage2SolutionsMarkup(p,STAGE2_PACK_KEYS.regs)}${stage2NationNoteMarkup(p)}<p class="meta">Guide only – confirm with Building Control.</p></div>${sub(stage2EnvelopeNotesMarkup(p))}<!--s2-bg-->`);
  const wind=stage2PackSection('03','wind','Wind & Snow','A supplier tender checklist and a side-by-side quote load check.',stage2WindSnowMarkup(p));
  const site=stage2PackSection('04','site','Groundworks & Site','Your existing base or yard, drains, levels and site layout boundaries.',
    `${sub(stage2SolutionsMarkup(p,STAGE2_PACK_KEYS.site))}${stage2PackAnswers(p,['slabBase','drainage'])}${stage2BoundariesMarkup(p)}${stage2SitePlanMarkup(p)}<div class="stage1-confirmation stage2-guidance-notes">${stage2SiteNotesMarkup(p)}</div>`);
  const cdm=stage2PackSection('05','cdm','Client Health & Safety Duties','Your duties as the client, who to appoint, buried services and overhead lines.',
    `<div class="card stage2-project-team">${stage2CdmBlockMarkup(p)}</div><div class="s2-sub s2-team">${stage2TeamBlockMarkup(p)}</div>`);
    const uploads=stage2PackSection('06','uploads','Uploads & Quote Checks','Uploaded drawings, supplier quotes, decision notices and what we read from them.',
    `${stage2DocumentsMarkup(p)}${drawingReadingHost(p)}${stage2SpottedMarkup(p)}${parts.observations||''}${parts.next||''}`);
  // Background checks clear the saved regs results when the design is not confirmed, so they render last (after every section above has read them).
  const bg=typeof pcBackgroundChecksRender==='function'?pcBackgroundChecksRender(p):'';
  return [planning,regs.replace('<!--s2-bg-->',()=>bg+stage2FireExitGuidanceMarkup(p)+stage2TallBoundaryFramesMarkup(p)),wind,site,cdm,uploads].join('\n')
}
function stage2Summary(id){
if(!requireUser())return;let p=getP(id);if(!p)return route('dashboard');
if(typeof buildStage2Findings==='function')buildStage2Findings(p);
// Evidence Intelligence Batch 3 — deliberately restrained, additive-only:
// this card shows ONLY each finding's customer_facing_summary (never
// internal_detail/evidence IDs/source files/why_it_matters, and never a
// final engineering solution, supplier instruction, commercial remedy or
// pass/fail conclusion). It sits entirely separately from, and never
// modifies, the existing "Deeper risks"/"Recommended actions" cards above
// (still driven only by the existing, unchanged runStage2Risks()). Shows
// nothing at all when no evidence-derived findings exist yet, so a project
// with no uploaded evidence sees no change at all.
if(planningPackReady(p))ensureSiteChecks(p);
let stage2Findings=(p.stage2Findings?Object.values(p.stage2Findings):[]);
// 12 Dec 2026: read the saved regs results before the background checks below (they clear them when the design is not confirmed).
let evidenceObservationsCard=stage2Findings.length?`<div class="card" style="margin-top:18px"><h3>Evidence-based observations</h3><p class="meta">Based on the documents you have uploaded so far. This is separate from, and does not replace, the deeper risks above or a full technical review.</p><div class="risk-list">${stage2Findings.map(f=>`<div class="risk">${esc(f.customer_facing_summary)}</div>`).join('')}</div></div>`:'';
// Planning Batch 2 (2026-08-26): restrained, additive-only Stage 2
// "Planning" card — renders only when buildPlanningStage2Summary() returns
// something (i.e. genuine planning evidence exists; NOT_ASSESSED renders
// nothing at all, unchanged from before this batch). Shows only the short
// customer label, the one restrained position paragraph, and a small
// number of plain-English observation/attention bullets — never a raw
// enum, evidence ID, confidence value or consultee-by-consultee table.
let planningSummary=(typeof buildPlanningStage2Summary==='function')?buildPlanningStage2Summary(p):null;
// Planning Batch 3 (2026-08-26): "What can you do now?" — a DISTINCT
// sub-section of the same Planning card, deliberately kept visually/
// structurally separate from the planning status pill/paragraph above it
// (governing brief §16: status and progression advice are never merged).
// Plain-English activity labels only — the raw PROJECT_ACTIVITY codes
// computed in evidence.js are never shown to the customer. Rendered only
// when buildPlanningStage2Summary() actually returned a `progression`
// object (never invented when evidence is insufficient).
const PROJECT_ACTIVITY_CUSTOMER_LABEL={DESIGN_DEVELOPMENT:'Design development',QUOTATIONS:'Quotations',SURVEYS_AND_INVESTIGATIONS:'Surveys and investigations',BUILDING_CONTROL_PREPARATION:'Building Control preparation',SUPPLIER_COORDINATION:'Supplier coordination',PROCUREMENT_OR_ORDER:'Ordering / non-refundable commitments',MANUFACTURE:'Manufacture',SITE_ENABLING_WORKS:'Site enabling works',PHYSICAL_CONSTRUCTION_COMMENCEMENT:'Physical construction',OCCUPATION_OR_USE:'Occupation / use'};
function planningProgressionSectionHtml(progression){
if(!progression)return'';
const list=(keys,label)=>keys.length?`<div class="meta" style="margin-top:6px"><b>${esc(label)}:</b></div><ul style="margin:4px 0 0 18px;padding:0">${keys.map(k=>`<li>${esc(PROJECT_ACTIVITY_CUSTOMER_LABEL[k]||k)}</li>`).join('')}</ul>`:'';
return `<div class="meta" style="margin-top:12px"><b>What can you do now?</b></div>${list(progression.can,'Can continue')}${list(progression.careful,'Proceed carefully')}${list(progression.wait,'Wait')}`;
}
// Planning Batch 5 (2026-08-26): a single restrained source/update line —
// never a scraper error, HTTP code, adapter name, raw URL or raw evidence
// ID (governing brief §26). Absent entirely once genuinely NOT_IDENTIFIED
// (no line is better than a confusing one for a project with no planning
// reference at all).
function planningSourceCustomerLine(src){
if(!src||src.retrieval_status==='NOT_IDENTIFIED')return null;
if((src.documents_ingested_evidence_names||[]).length)return'Planning application evidence reviewed.';
return'Planning application reference identified — public documents require review.';
}
let planningSourceLine=planningSourceCustomerLine(p.planningPortalSource);
let planningCard=planningSummary?`<div class="card" style="margin-top:18px"><h3>Planning</h3><p><span class="pill">${esc(PLANNING_LIFECYCLE_CUSTOMER_LABEL[planningSummary.status]||'Planning under review')}</span></p><p>${esc(planningSummary.position_text)}</p>${planningSourceLine?`<p class="meta">${esc(planningSourceLine)}</p>`:''}${planningSummary.observations.length?`<div class="meta" style="margin-top:8px"><b>What Project Check found:</b></div><div class="risk-list">${planningSummary.observations.map(x=>`<div class="risk">${esc(x)}</div>`).join('')}</div>`:''}${planningSummary.attention.length?`<div class="meta" style="margin-top:8px"><b>What needs attention:</b></div><div class="action-list">${planningSummary.attention.map(x=>`<div class="action-item">${esc(x)}</div>`).join('')}</div>`:''}${planningProgressionSectionHtml(planningSummary.progression)}</div>`:'';
// 12 Dec 2026: guidance per risk, site boundaries, documents and evidence and the project team (Stage 2 only).
const questionsCard=p.stage2Complete
  ?`<div class="grid2"><div class="card"><h3>Deeper risks</h3><div class="risk-list">${p.risks2.map(x=>`<div class="risk">${esc(x)}</div>`).join('')}</div></div><div class="card"><h3>Recommended actions</h3><div class="action-list">${p.actions2.map(x=>`<div class="action-item">${esc(x)}</div>`).join('')}</div></div></div><div class="actions"><button class="btn green" onclick="route('stage2Report','${esc(id)}')">Open your Stage 2 report</button><button class="btn secondary" onclick="downloadReport('${esc(id)}','s2')">Download Stage 2 PDF</button><button class="btn secondary" onclick="moveStage2('${esc(id)}',0)">Review your Stage 2 answers</button></div>`
  :`<div class="card"><h3>Your Stage 2 questions</h3><p>A few deeper questions about the ground, surveys, planning, Building Control, fire and the existing building. Your answers add to the guidance below.</p><div class="actions"><button class="btn green" onclick="route('stage2','${esc(id)}')">Answer the Stage 2 questions</button></div></div>`;
const packNext=`<div class="card" style="margin-top:18px"><span class="pill blue">Drawing review</span><h2>Review & position doors</h2><p>Check the preliminary plan and elevations, then reposition, add or remove roller and personnel doors before finalising this stage.</p><div class="actions"><button class="btn green" onclick="route('buildingLayout','${esc(id)}')">Review doors & drawing</button></div></div><div class="s2-next"><span class="pill warn">Next step</span><h2>Compare suppliers before you commit</h2><p>If you already have quotations, add them to this project and compare inclusions, exclusions, lead time and price. If you do not, Project Check can record a request for <b>three quotations from three suitable suppliers</b>.</p><p class="meta quote-building-only">${QUOTE_BUILDING_ONLY_NOTE}</p><div class="actions"><button class="btn" onclick="route('stage2Report','${esc(id)}')">Stage 2 report</button><button class="btn" onclick="downloadReport('${esc(id)}','s2')">Download Stage 2 PDF</button><button class="btn green" onclick="route('quotes','${esc(id)}')">Supplier quotations</button></div></div></div>`;
app.innerHTML=`<div class="container stage2-pack"><img class="report-logo" src="assets/project-check-logo.png" alt="Project Check — Know before you build."><div class="pagehead"><div><div class="eyebrow">${p.stage2Complete?'Stage 2 complete':'Stage 2 · Move forward'}</div><h1>Deeper Project Check</h1><p class="meta">${esc(p.name)} · ${esc(p.address)}</p></div><button class="btn secondary" onclick="route('project','${esc(id)}')">Project workspace</button></div>
${stage2PreviewBanner(id)}
${stage2HeaderStripMarkup(p,id)}
${questionsCard}
${stage2PackSections(p,{planningCard,observations:evidenceObservationsCard,next:packNext})}
<div class="card"><h3>Example image – not your building</h3><p class="meta">An example of a modern industrial building, shown for general context only. It is not a picture of your building. Your own preliminary plan and elevations are in the doors &amp; drawing step above.</p><img class="report-building" src="assets/project-check-building-reports.png" alt="Illustrative modern industrial building, shown for general reference only"></div></div>`;
wireStage2WindSnow(p);wireStage2PlanningChecks(p);wireStage2Trades(p);wireStage2SitePlan(p)
}

// ---- Official public data checks (17 Dec 2026) ----------------------------------------------------------------------
// /api/site-constraints and /api/nearby-planning run server-side against free official feeds. Results are stored on the
// project (p.siteConstraints, p.nearbyPlanning) with the postcode they were run for. Stage 1 shows risk NAMES only
// (stage1SiteCheckNames); Stage 2 shows the detail (stage2SiteChecksMarkup, stage2NearbyPlanningMarkup, stage2ConditionsMarkup).
const SITE_CHECKS_NEED_INFO_LINE='Site constraints – need info';
const SITE_CHECKS_HISTORY_LINE='Nearby planning history';
// Fixed plain names per finding id, so no feed text ever reaches Stage 1.
const SITE_CHECKS_STAGE1_NAMES={conservation_area:'Conservation area',listed_building:'Listed buildings nearby',scheduled_monument:'Scheduled monument nearby',flood_zone:'Flood zone',green_belt:'Green Belt',article_4:'Article 4 direction',aonb:'Area of Outstanding Natural Beauty',tree_preservation:'Tree Preservation Order area',brownfield:'Brownfield land'};
const SITE_CHECKS_RETRY_MS=10*60*1000,SITE_CHECKS_MAX_AGE_MS=7*24*60*60*1000;
const siteChecksInFlight={},siteChecksMessage={};
function siteChecksPostcode(p){
  const fromLayout=typeof siteLayoutPostcode==='function'?siteLayoutPostcode(p):'';
  return fromLayout||extractProjectPostcode(p.address)||String(p.postcode||'').trim().toUpperCase()
}
function siteChecksOutOfDate(entry,postcode){
  if(!entry||entry.postcode!==postcode)return true;
  const age=Date.now()-Number(entry.fetchedAt||0);
  return entry.failed?age>SITE_CHECKS_RETRY_MS:age>SITE_CHECKS_MAX_AGE_MS
}
// Results saved before the check links and refusals were added: findings without checkLabel, or nearby data without a refusals array.
function siteChecksSavedIsOld(p){
  const sc=p.siteConstraints,np=p.nearbyPlanning;
  if(sc&&!sc.failed&&sc.data&&Array.isArray(sc.data.findings)&&sc.data.findings.some(f=>f&&!Object.prototype.hasOwnProperty.call(f,'checkLabel')))return true;
  if(np&&!np.failed&&np.data&&!Array.isArray(np.data.refusals))return true;
  return false
}
async function siteChecksFetch(url){
  const response=await fetch(url,{headers:{Accept:'application/json'}});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const data=await response.json();
  if(!data||typeof data!=='object'||data.error)throw new Error('Unreadable response');
  return data
}
// Starts the checks when they are missing, the postcode changed, or force is set. Never blocks the page and never loops:
// one request pair per project at a time, and the page is redrawn once when it finishes.
function ensureSiteChecks(p,opts){
  if(!p||typeof fetch!=='function')return;
  const force=!!(opts&&opts.force),postcode=siteChecksPostcode(p);
  if(!postcode||siteChecksInFlight[p.id])return;
  const f=projectFacts(p),pt=[f.buildingPosition,f.buildingFootprint&&f.buildingFootprint.center].find(c=>c&&Number.isFinite(Number(c.lat))&&Number.isFinite(Number(c.lng)));
  const pos=pt?Number(pt.lat).toFixed(5)+','+Number(pt.lng).toFixed(5):'';
  if(!force&&!siteChecksOutOfDate(p.siteConstraints,postcode)&&!siteChecksOutOfDate(p.nearbyPlanning,postcode)&&!siteChecksSavedIsOld(p)&&(p.siteConstraints.pos||'')===pos&&(p.nearbyPlanning.pos||'')===pos)return;
  siteChecksInFlight[p.id]=true;delete siteChecksMessage[p.id];
  const query='postcode='+encodeURIComponent(postcode)+(pos?'&lat='+pos.split(',')[0]+'&lng='+pos.split(',')[1]:'');
  const keep=(field,result)=>{
    const old=p[field];
    if(result.status==='fulfilled'){p[field]={postcode,pos,fetchedAt:Date.now(),failed:false,data:result.value};return true}
    if(old&&old.postcode===postcode&&old.data&&!old.failed){old.pos=pos;return false}
    p[field]={postcode,pos,fetchedAt:Date.now(),failed:true,data:null};return false
  };
  Promise.allSettled([siteChecksFetch('/api/site-constraints?'+query),siteChecksFetch('/api/nearby-planning?'+query)]).then(([sc,np])=>{
    const okA=keep('siteConstraints',sc),okB=keep('nearbyPlanning',np);
    if(!okA||!okB)siteChecksMessage[p.id]='Some checks could not be refreshed just now. The last saved results are shown where we have them.';
    save()
  }).catch(()=>{}).finally(()=>{
    delete siteChecksInFlight[p.id];
    const [route0,id0]=(location.hash.slice(1)||'').split('/');
    if(id0===p.id&&['stage1Summary','stage2Summary','stage2Report'].includes(route0)){const y=window.scrollY;render();window.scrollTo(0,y)}
  })
}
function refreshSiteChecks(id){const p=getP(id);if(p)ensureSiteChecks(p,{force:true});if(p&&siteChecksInFlight[p.id]){const [r0]=(location.hash.slice(1)||'').split('/');if(r0==='stage2Summary'||r0==='stage2Report'){const y=window.scrollY;render();window.scrollTo(0,y)}}}
// Stage 1: names only. No figures, distances, counts, places, sources, descriptions or solutions.
function stage1SiteCheckNames(p){
  const out={flagged:[],needInfo:false,history:false,refusals:false},postcode=siteChecksPostcode(p);
  if(!postcode)return out;
  const sc=p.siteConstraints,np=p.nearbyPlanning;
  if(sc&&sc.postcode===postcode){
    if(sc.failed||!sc.data||!Array.isArray(sc.data.findings))out.needInfo=true;
    else sc.data.findings.forEach(f=>{
      if(f.status==='flagged'&&SITE_CHECKS_STAGE1_NAMES[f.id]){if(!out.flagged.includes(SITE_CHECKS_STAGE1_NAMES[f.id]))out.flagged.push(SITE_CHECKS_STAGE1_NAMES[f.id])}
      else if(f.status==='need_info'&&f.id!=='coal_mining')out.needInfo=true
    })
  }
  if(np&&np.postcode===postcode){
    if(np.failed||!np.data||np.data.coverageStatus==='need_info')out.needInfo=true;
    else{if((Array.isArray(np.data.items)&&np.data.items.length)||(Array.isArray(np.data.refusals)&&np.data.refusals.length))out.history=true;if(Array.isArray(np.data.refusals)&&np.data.refusals.some(Boolean))out.refusals=true}
  }
  return out
}
function siteChecksSafeHref(url){return /^https?:\/\//i.test(String(url||''))?String(url):''}
function siteChecksLink(url,label){const href=siteChecksSafeHref(url);return href?`<a class="site-check-link" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`:''}
function siteChecksDay(value){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));return m?siteChecksDate(`${m[1]}-${m[2]}-${m[3]}T12:00:00`):String(value||'')}
function siteChecksDate(value){
  const d=new Date(value);
  return Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})
}
function siteChecksNeedInfoBox(text){return `<div class="site-check-notice"><span class="pill blue">Need info</span><p>${esc(text)}</p></div>`}
function siteChecksRefreshRow(p){
  const busy=!!siteChecksInFlight[p.id];
  return `<div class="actions site-check-actions"><button class="btn secondary" onclick="refreshSiteChecks('${esc(p.id)}')" ${busy?'disabled':''}>${busy?'Checking…':'Refresh checks'}</button></div>`
}
// Stage 2 planning pack gate (18 Dec 2026): Site Layout AND Building Design both confirmed.
const PLANNING_PACK_WAIT='Finish Site Layout and Building Design to see your planning pack.';
function planningPackReady(p){const f=projectFacts(p);return !!f&&f.siteLayoutStatus==='confirmed'&&f.buildingDesignStatus==='confirmed'}
function planningPackWaitMarkup(){return `<div class="card site-checks-card" style="margin-top:18px"><h3>Your planning pack</h3><p>${esc(PLANNING_PACK_WAIT)}</p></div>`}
const SITE_REGISTER_LINKS={'England':'https://www.gov.uk/search-register-planning-decisions','Wales':'https://www.gov.wales/find-your-local-planning-authority','Scotland':'https://www.eplanning.scot/','Northern Ireland':'https://planningregister.planningsystemni.gov.uk/simple-search'};
function siteChecksNation(p){
  const find=e=>e&&e.data&&typeof e.data.nation==='string'&&SITE_REGISTER_LINKS[e.data.nation]?e.data.nation:'';
  // Only the API answer or a BT postcode identifies a nation. Other prefixes cross borders, so we never guess England.
  return find(p.nearbyPlanning)||find(p.siteConstraints)||(/^\s*BT/i.test(siteChecksPostcode(p))?'Northern Ireland':'')
}
// One link when the nation is known; otherwise one link per nation.
function siteRegisterLinks(p){
  const n=siteChecksNation(p);
  return n?[{label:'Find your council planning register',openLabel:'Open the council planning register',url:SITE_REGISTER_LINKS[n]}]:Object.keys(SITE_REGISTER_LINKS).map(k=>({label:k+' planning register',openLabel:'Open the '+k+' planning register',url:SITE_REGISTER_LINKS[k]}))
}
const SITE_MAP_LINKS={'England':[['planning.data.gov.uk map','https://www.planning.data.gov.uk/map/']],'Wales':[['DataMapWales','https://datamap.gov.wales/']],'Scotland':[['Historic Environment Scotland portal','https://portal.historicenvironment.scot/'],['SEPA flood map','https://map.sepa.org.uk/floodmap/map.htm']],'Northern Ireland':[['Flood Maps NI','https://www.infrastructure-ni.gov.uk/topics/flood-maps-ni'],['Historic Environment Map Viewer','https://www.communities-ni.gov.uk/services/historic-environment-map-viewer']]};
function siteMapLinks(p){const n=siteChecksNation(p);return (n?[n]:Object.keys(SITE_MAP_LINKS)).flatMap(k=>SITE_MAP_LINKS[k].map(([l,u])=>({label:'Check on '+(n?'':k+': ')+l,url:u})))}
function siteChecksButton(url,label){const href=siteChecksSafeHref(url);return href?`<a class="btn secondary site-check-button" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`:''}
// Need info wording for one finding: the same plain sentence every time, plus a check button only when we hold a verified link.
function siteCheckNeedInfo(f){
  const detail=String(f.detail||'').replace(/\s*Check with the council\.?\s*$/i,'').trim();
  const lead='Need info: we could not check this automatically.';
  const text=/^need info:/i.test(detail)?detail:(detail&&detail!==lead&&!/^we could not check this automatically\.?$/i.test(detail)?lead+' '+detail:lead);
  const hasNew=Object.prototype.hasOwnProperty.call(f,'checkLabel');
  const url=hasNew?f.checkUrl:f.sourceUrl,label=hasNew?f.checkLabel:(f.source?String(f.source):'the official map');
  return {text,url:siteChecksSafeHref(url)?url:'',label:label?`Check on ${label}`:''}
}
function stage2SiteChecksModel(p,pdf){
  const postcode=siteChecksPostcode(p),entry=p.siteConstraints,busy=!pdf&&!!siteChecksInFlight[p.id],parts=[];
  if(!postcode)parts.push({t:'notice',text:'Add the site postcode to your project so we can check the official public data.'});
  else if(!entry||entry.postcode!==postcode){if(busy)parts.push({t:'loading'});else parts.push({t:'notice',text:'These checks have not run yet. Press Refresh checks.'})}
  else if(entry.failed||!entry.data||!Array.isArray(entry.data.findings))parts.push({t:'needinfo1',text:'Need info: we could not check this automatically.',links:siteMapLinks(p)});
  else{
    const rank={flagged:0,need_info:1,clear:2};
    if(busy)parts.push({t:'loading'});
    parts.push({t:'findings',list:entry.data.findings.slice().sort((a,b)=>(rank[a.status]??3)-(rank[b.status]??3))})
  }
  const checked=entry&&entry.data&&entry.data.checkedAt?siteChecksDate(entry.data.checkedAt):'';
  return {title:'Site constraints from official public data',meta:`Public data — verify on site.${checked?' Checked on '+checked+'.':''}`,parts}
}
function stage2SiteChecksMarkup(p){
  const m=stage2SiteChecksModel(p),postcode=siteChecksPostcode(p);
  const chip=s=>s==='flagged'?'<span class="pill warn">Flagged</span>':s==='need_info'?'<span class="pill blue">Need info</span>':'<span class="pill">Clear</span>';
  const finding=f=>{
    if(f.status==='need_info'){const n=siteCheckNeedInfo(f);return `<article class="site-check-item site-check-need_info"><div class="site-check-head"><h4>${esc(f.name)}</h4>${chip(f.status)}</div><p>${esc(n.text)}</p>${n.url&&n.label?`<div class="actions site-check-fallback">${siteChecksButton(n.url,n.label)}</div>`:''}</article>`}
    return `<article class="site-check-item site-check-${esc(f.status)}"><div class="site-check-head"><h4>${esc(f.name)}</h4>${chip(f.status)}</div><p>${esc(f.detail)}</p><p class="meta">Source: ${esc(f.source||'Official public data')}${siteChecksSafeHref(f.sourceUrl)?' · '+siteChecksLink(f.sourceUrl,'View source'):''}</p></article>`
  };
  const body=m.parts.map(part=>part.t==='loading'?'<p class="meta site-check-loading" role="status">Checking official public data…</p>':part.t==='notice'?siteChecksNeedInfoBox(part.text):part.t==='needinfo1'?`${siteChecksNeedInfoBox(part.text)}<div class="actions site-check-fallback">${part.links.map(l=>siteChecksButton(l.url,l.label)).join('')}</div>`:`<div class="site-check-list">${part.list.map(finding).join('')}</div>`).join('');
  return `<div class="card site-checks-card" style="margin-top:18px"><h3>${esc(m.title)}</h3><p class="meta">${esc(m.meta)}</p>${body}${siteChecksMessage[p.id]?`<p class="meta">${esc(siteChecksMessage[p.id])}</p>`:''}${postcode?siteChecksRefreshRow(p):''}</div>`
}
function siteIsRefusedDecision(d){return /refus|reject/i.test(String(d||''))}
function stage2NearbyPlanningModel(p,pdf){
  const postcode=siteChecksPostcode(p),entry=p.nearbyPlanning,busy=!pdf&&!!siteChecksInFlight[p.id];
  const register=siteRegisterLinks(p),parts=[];
  if(!postcode)parts.push({t:'notice',text:'Add the site postcode to your project so we can look for nearby planning applications.'});
  else if(!entry||entry.postcode!==postcode){if(busy)parts.push({t:'loading'});else parts.push({t:'notice',text:'This check has not run yet. Press Refresh checks.'})}
  else if(entry.failed||!entry.data)parts.push({t:'notice',text:'The public planning data could not be reached, so nearby planning history could not be checked. Check your council planning register directly.'},{t:'register',links:register});
  else{
    // Refused applications live in Part 3; older saved results may still hold them in items, so drop them here.
    const d=entry.data,items=(Array.isArray(d.items)?d.items:[]).filter(i=>i&&!siteIsRefusedDecision(i.decision)),km=Number(d.searchedKm)||3;
    const list={t:'nearby',header:`Search radius: ${d.radiusKm} km${d.authority?' · '+d.authority:''}. Nearest first.`,items};
    if(d.coverageStatus==='need_info'){parts.push({t:'notice',text:d.coverageNote||'Nearby planning history could not be checked. Check your council planning register directly.'},{t:'register',links:register});if(items.length)parts.push(list)}
    else if(!items.length)parts.push({t:'text',text:`No industrial approvals were found in the public data within ${km} km. This is not proof that none exist. Check your council planning register to be sure.`},{t:'register',links:register});
    else parts.push(list);
    if(items.length&&Array.isArray(d.sources)&&d.sources.length)parts.push({t:'sources',text:`Sources: ${d.sources.join('; ')}.`})
  }
  return {title:'Nearby industrial approvals',meta:'Public data — verify on site. Approved, pending or withdrawn applications for industrial buildings close to your site, from public council records.',parts}
}
function siteNearbyRows(items){
  return `<p class="meta">${esc(items.header)}</p><div class="site-check-list">${items.items.map(i=>`<article class="site-check-item"><div class="site-check-head"><h4 class="site-check-ref">${esc(i.reference)}</h4><span class="pill neutral">${esc(i.distanceKm)} km away</span></div><p>${esc(i.description)}</p><p class="meta">Decision: ${esc(i.decision||'Not known')}${i.decisionDate?' · '+esc(siteChecksDay(i.decisionDate)):''}${i.authority?' · '+esc(i.authority):''}${i.receivedDate?' · Received '+esc(siteChecksDay(i.receivedDate)):''}</p>${siteChecksSafeHref(i.url)?`<p class="meta">${siteChecksLink(i.url,'View on the council portal')}</p>`:''}</article>`).join('')}</div>`
}
function stage2NearbyPlanningMarkup(p){
  const m=stage2NearbyPlanningModel(p);
  const body=m.parts.map(part=>part.t==='loading'?'<p class="meta site-check-loading" role="status">Checking official public data…</p>':part.t==='notice'?siteChecksNeedInfoBox(part.text):part.t==='register'?`<p class="meta">${part.links.map(l=>siteChecksLink(l.url,l.label)).join(' · ')}</p>`:part.t==='text'?`<p>${esc(part.text)}</p>`:part.t==='sources'?`<p class="meta">${esc(part.text)}</p>`:siteNearbyRows({header:part.header,items:part.items})).join('');
  return `<div class="card site-checks-card" style="margin-top:18px"><h3>${esc(m.title)}</h3><p class="meta">${esc(m.meta)}</p>${body}</div>`
}
// ---- Part 3: nearby council refusals ----
const SITE_REFUSAL_NOT_READ='Reason: not yet read. Open the council portal to see the decision notice.';
// Reads a plain refusal reason only from a decision notice the client uploaded that contains the refusal's reference.
function siteRefusalReason(p,r){
  if(r&&String(r.reason||'').trim())return {text:String(r.reason).trim(),from:String(r.reasonSource||'').trim()};
  const ref=String(r&&r.reference||'').trim().toLowerCase();
  if(ref.length<5)return null;
  const evidence=(Array.isArray(p.evidence)?p.evidence:[]).filter(e=>e&&(e.uploadFor==='planningDecisionNotice'||e.uploadFor==='planningDecision')&&e.extractedText);
  for(const e of evidence){
    const text=String(e.extractedText).replace(/\s+/g,' ');
    if(!text.toLowerCase().includes(ref))continue;
    const m=/reasons?\s+for\s+(?:the\s+)?refusal\s*:?\s*(.{20,400})/i.exec(text);
    if(!m)continue;
    const cut=m[1].split(/(?<=[.;])\s/)[0].trim();
    if(cut.length>=20)return {text:cut.slice(0,260),from:'Your uploaded decision notice'}
  }
  return null
}
function stage2NearbyRefusalsModel(p,pdf){
  const postcode=siteChecksPostcode(p),entry=p.nearbyPlanning,busy=!pdf&&!!siteChecksInFlight[p.id];
  const register=siteRegisterLinks(p),parts=[];
  if(!postcode)parts.push({t:'notice',text:'Add the site postcode to your project so we can look for nearby council refusals.'});
  else if(!entry||entry.postcode!==postcode){if(busy)parts.push({t:'loading'});else parts.push({t:'notice',text:'This check has not run yet. Press Refresh checks.'})}
  else if(entry.failed||!entry.data)parts.push({t:'notice',text:'The public planning data could not be reached, so nearby refusals could not be checked. Check your council planning register directly.'},{t:'register',links:register});
  else{
    const d=entry.data,refusals=Array.isArray(d.refusals)?d.refusals.filter(Boolean):[],km=Number(d.searchedKm)||3;
    const rows=refusals.map(r=>{const why=siteRefusalReason(p,r);return {...r,reasonText:why?why.text:'',reasonFrom:why?why.from:''}});
    if(d.coverageStatus==='need_info'){parts.push({t:'notice',text:d.coverageNote||'Nearby planning history could not be checked. Check your council planning register directly.'},{t:'register',links:register});if(rows.length)parts.push({t:'refusals',rows})}
    else if(!rows.length)parts.push({t:'text',text:`No industrial refusals were found in the public data within ${km} km. This is not proof that none exist.`},{t:'register',links:register});
    else parts.push({t:'refusals',rows});
    if(d.refusalsNote)parts.push({t:'text',text:String(d.refusalsNote)})
  }
  return {title:'Nearby council refusals',meta:'Industrial and yard applications the council refused near your site, and why where we could read the notice.',parts}
}
function stage2NearbyRefusalsMarkup(p){
  const m=stage2NearbyRefusalsModel(p);
  const body=m.parts.map(part=>part.t==='loading'?'<p class="meta site-check-loading" role="status">Checking official public data…</p>':part.t==='notice'?siteChecksNeedInfoBox(part.text):part.t==='register'?`<p class="meta">${part.links.map(l=>siteChecksLink(l.url,l.label)).join(' · ')}</p>`:part.t==='text'?`<p>${esc(part.text)}</p>`:`<div class="site-check-list">${part.rows.map(r=>`<article class="site-check-item site-refusal-card"><div class="site-check-head"><h4 class="site-check-ref">${esc(r.reference)}</h4><span class="pill neutral">${esc(r.distanceKm)} km away</span></div><p>${esc(r.description)}</p><p class="meta">Decision: ${esc(r.decision||'Refused')}${r.decisionDate?' · Decision date: '+esc(siteChecksDay(r.decisionDate)):''}${r.authority?' · '+esc(r.authority):''}</p><p class="site-refusal-reason">${r.reasonText?'Reason: '+esc(r.reasonText)+(r.reasonFrom?' ('+esc(r.reasonFrom)+')':''):esc(SITE_REFUSAL_NOT_READ)}</p>${siteChecksSafeHref(r.url)?`<p class="meta">${siteChecksLink(r.url,'View on the council portal')}</p>`:''}</article>`).join('')}</div>`).join('');
  return `<div class="card site-checks-card" style="margin-top:18px"><h3>${esc(m.title)}</h3><p class="meta">${esc(m.meta)}</p>${body}</div>`
}
// ---- Part 4: likely planning conditions ----
// Only from data that exists: conditions read from an uploaded decision notice (p.planningRequirements), decision notices read by
// the team (p.teamReadNotices, only if present), and published conditions of nearby applications (London only). Nothing is invented.
const SITE_COND_GROUPS=['Materials or colour','Drainage','Noise or working hours','Lighting','Parking or access','Time limit','Ground or coal mining','Landscaping or nature','Other'];
const SITE_COND_AFFECTS=[[/colour|material|sample|cladding|external (finish|surfaces)|finish/i,'Materials or colour'],[/drain|surface water|flood(?!\s*-?light)|sewer/i,'Drainage'],[/noise|hours of (work|operation|use)|working hours|dust|odour/i,'Noise or working hours'],[/light(ing|s)?\b|floodlight|illuminat|light spill/i,'Lighting'],[/access|park|turning|footway|sight ?line|highway|vehicle/i,'Parking or access'],[/time limit|within (three|five|\d+) years|begun before|temporary|shall be removed/i,'Time limit'],[/coal|mine|mining|ground investigation|contamina|borehole|ground gas/i,'Ground or coal mining'],[/tree|landscap|ecolog|bat|bird/i,'Landscaping or nature'],[/approved (plans|drawings)|accordance with the (plans|drawings)|height|size|elevation|waste|refuse|recycl/i,'Other']];
function siteCondGroup(text){const hit=SITE_COND_AFFECTS.filter(([re])=>re.test(text)).map(([,label])=>label);return SITE_COND_GROUPS.find(g=>hit.includes(g))||'Other'}
function siteCondAffects(text){return siteCondGroup(text)}
function siteCondWho(text){
  if(/mining remediation|coal authority/i.test(text))return 'Mining Remediation Authority';
  if(/highway|roads authority|roads department/i.test(text))return 'Roads';
  if(/environment agency/i.test(text))return 'Environment Agency';
  if(/network rail/i.test(text))return 'Network Rail';
  return 'Not named on the notice'
}
function siteCondWhen(types){
  const list=Array.isArray(types)?types:[];
  return list.includes('PRE_COMMENCEMENT_REQUIREMENT')?'Before work starts':list.includes('PRE_OCCUPATION_REQUIREMENT')?'Before the building is used':''
}
const SITE_COND_NEARBY_NOTE='These show what the council has asked for nearby. They do not automatically apply to your site.';
function stage2ConditionCard(row){
  return `<article class="site-check-item site-cond-card"><p>${esc(row.text)}</p><p class="meta">${row.when?'When: '+esc(row.when)+' · ':''}Affects: ${esc(row.affects)} · Who asked: ${esc(row.who)} · Status: ${esc(row.status)}</p><p class="meta">Source: ${esc(row.sourceLabel)}</p>${row.note?`<p class="meta">${esc(row.note)}</p>`:''}</article>`
}
function stage2ConditionsModel(p){
  const evidence=Array.isArray(p.evidence)?p.evidence:[];
  const notices=evidence.filter(e=>e&&(e.uploadFor==='planningDecisionNotice'||e.uploadFor==='planningDecision'));
  const reqs=(Array.isArray(p.planningRequirements)?p.planningRequirements:[]).filter(r=>r&&Array.isArray(r.types)&&r.types.includes('PLANNING_CONDITION')&&String(r.requirement_text||'').trim());
  const files=[...new Set(reqs.map(r=>r.source_file))];
  const rows=[];
  // 1. The client's own uploaded decision notice.
  files.forEach((file,fileIndex)=>{
    const list=reqs.filter(r=>r.source_file===file),doc=evidence.find(e=>e&&e.name===file),text=String(doc&&doc.extractedText||'');
    const ref=/(?:application|planning)\s+(?:ref(?:erence)?|no\.?)\s*(?:number)?\s*:?\s*([A-Z0-9][A-Z0-9\/.\-]{4,24})/i.exec(text),dec=/date of decision\s*:?\s*(\d{1,2}\s+[a-z]+\s+\d{4})/i.exec(text);
    const label=`your uploaded decision notice${files.length>1?' '+(fileIndex+1):''} (reference ${ref?ref[1]:'Need info'}, decision date ${dec?dec[1]:'Need info'})`;
    list.forEach(r=>rows.push({text:String(r.requirement_text).trim(),when:siteCondWhen(r.types),affects:siteCondAffects(r.requirement_text),who:siteCondWho(r.requirement_text),status:'Need info',sourceLabel:label,note:'Wording is taken from your notice. Status is Need info because we have no council record of whether each condition was met.'}))
  });
  // 2. Notices read by the team. Only used when such data exists.
  (Array.isArray(p.teamReadNotices)?p.teamReadNotices:[]).forEach(n=>{
    (Array.isArray(n&&n.conditions)?n.conditions:[]).filter(t=>String(t||'').trim()).forEach(t=>rows.push({text:String(t).trim(),when:'',affects:siteCondAffects(t),who:siteCondWho(t),status:'Need info',sourceLabel:`decision notice read by our team${n.reference?' (reference '+n.reference+')':''}`,note:SITE_COND_NEARBY_NOTE}))
  });
  // 3. London Datahub published conditions of nearby applications.
  const np=p.nearbyPlanning&&p.nearbyPlanning.postcode===siteChecksPostcode(p)&&p.nearbyPlanning.data?p.nearbyPlanning.data:null;
  const nearby=np&&Array.isArray(np.items)?np.items.filter(i=>i&&i.conditionsText).slice(0,5):[];
  nearby.forEach(i=>String(i.conditionsText).split('; ').filter(Boolean).forEach(t=>rows.push({text:t,when:'',affects:siteCondAffects(t),who:'Not named',status:'Need info',sourceLabel:`Planning London Datahub, nearby application ${i.reference}, ${i.distanceKm} km away`,note:SITE_COND_NEARBY_NOTE})));
  const groups=SITE_COND_GROUPS.map(g=>({label:g,rows:rows.filter(r=>r.affects===g)})).filter(g=>g.rows.length);
  const parts=[];
  if(groups.length)parts.push({t:'condgroups',groups});
  if(!rows.length&&notices.length)parts.push({t:'text',text:'We have your decision notice, but could not read the conditions from it.'});
  const nearbyNeedInfo=np&&np.coverageStatus==='need_info';
  const noEntry=!np;
  // Uploaded conditions are always shown above. The Need info box appears only with no readable conditions, or when nearby coverage is need_info.
  if(!rows.some(r=>r.sourceLabel.startsWith('your uploaded')||r.sourceLabel.startsWith('decision notice read'))||nearbyNeedInfo)
    parts.push({t:'needinfo4',text:groups.length&&nearbyNeedInfo?"Need info: we could not open your council's decision notices, so there may be more conditions than the ones above. Upload any other decision notice you have, or open the council register.":"Need info: we could not open your council's decision notices. Upload any decision notice you have, or open the council register.",links:siteRegisterLinks(p)});
  return {title:'Likely planning conditions',meta:'General planning guidance based on your documents and public council records. Not planning or legal advice. Check current requirements with your council or a planning consultant.',parts}
}
function stage2ConditionsMarkup(p){
  const m=stage2ConditionsModel(p);
  const body=m.parts.map(part=>part.t==='condgroups'?part.groups.map(g=>`<h4 class="site-cond-group">${esc(g.label)}</h4><div class="site-check-list">${g.rows.map(stage2ConditionCard).join('')}</div>`).join(''):part.t==='needinfo4'?`${siteChecksNeedInfoBox(part.text)}<div class="actions site-check-fallback"><button class="btn secondary" onclick="route('projectDocuments','${esc(p.id)}')">Upload decision notice</button>${part.links.map(l=>siteChecksButton(l.url,l.openLabel)).join('')}</div>`:`<p>${esc(part.text)}</p>`).join('');
  return `<div class="card site-checks-card" style="margin-top:18px"><h3>${esc(m.title)}</h3><p class="meta">${esc(m.meta)}</p>${body}</div>`
}
function stage2SiteChecksAllMarkup(p){
  if(!planningPackReady(p))return planningPackWaitMarkup();
  return stage2SiteChecksMarkup(p)+stage2NearbyPlanningMarkup(p)+stage2NearbyRefusalsMarkup(p)+stage2ConditionsMarkup(p)
}
// Plain-text lines for the Stage 2 PDF: same models, same wording and order as the four screen cards. No buttons, no network calls.
function stage2SiteChecksPdfLines(p){
  const out=[],statusWord={flagged:'Flagged',need_info:'Need info',clear:'Clear'};
  const url=(label,u)=>{const href=siteChecksSafeHref(u);if(href)out.push({kind:'text',text:`${label}:`},{kind:'url',text:href})};
  if(!planningPackReady(p)){out.push({kind:'heading',text:'Your planning pack'},{kind:'text',text:PLANNING_PACK_WAIT});return out}
  [stage2SiteChecksModel(p,true),stage2NearbyPlanningModel(p,true),stage2NearbyRefusalsModel(p,true),stage2ConditionsModel(p)].forEach(m=>{
    out.push({kind:'heading',text:m.title},{kind:'text',text:m.meta});
    m.parts.forEach(part=>{
      if(part.t==='notice')out.push({kind:'note',text:`Need info: ${part.text}`});
      else if(part.t==='needinfo1'){out.push({kind:'note',text:part.text});part.links.forEach(l=>url(l.label,l.url))}
      else if(part.t==='text')out.push({kind:'text',text:part.text});
      else if(part.t==='sources')out.push({kind:'text',text:part.text});
      else if(part.t==='register')part.links.forEach(l=>url(l.label,l.url));
      else if(part.t==='findings')part.list.forEach(f=>{
        if(f.status==='need_info'){
          const n=siteCheckNeedInfo(f);
          out.push({kind:'label',text:`${f.name} — Need info`},{kind:'text',text:n.text});
          if(n.url&&n.label)url(n.label,n.url);
          return
        }
        out.push({kind:'label',text:`${f.name} — ${statusWord[f.status]||'Need info'}`},{kind:'text',text:f.detail},{kind:'text',text:`Source: ${f.source||'Official public data'}`});
        url('View source',f.sourceUrl)
      });
      else if(part.t==='nearby'){
        out.push({kind:'text',text:part.header});
        part.items.forEach(i=>{
          out.push({kind:'label',text:`${i.reference} — ${i.distanceKm} km away`},{kind:'text',text:i.description},{kind:'text',text:`Decision: ${i.decision||'Not known'}${i.decisionDate?' · '+siteChecksDay(i.decisionDate):''}${i.authority?' · '+i.authority:''}${i.receivedDate?' · Received '+siteChecksDay(i.receivedDate):''}`});
          url('View on the council portal',i.url)
        })
      }
      else if(part.t==='refusals')part.rows.forEach(r=>{
        out.push({kind:'label',text:`${r.reference} — ${r.distanceKm} km away`},{kind:'text',text:r.description},{kind:'text',text:`Decision: ${r.decision||'Refused'}${r.decisionDate?' · Decision date: '+siteChecksDay(r.decisionDate):''}${r.authority?' · '+r.authority:''}`},{kind:'text',text:r.reasonText?'Reason: '+r.reasonText+(r.reasonFrom?' ('+r.reasonFrom+')':''):SITE_REFUSAL_NOT_READ});
        url('View on the council portal',r.url)
      });
      else if(part.t==='condgroups')part.groups.forEach(g=>{
        out.push({kind:'label',text:g.label});
        g.rows.forEach((r,n)=>{
          out.push({kind:'bullet',text:`${n+1}. ${r.text}`},{kind:'text',text:`${r.when?'When: '+r.when+' · ':''}Affects: ${r.affects} · Who asked: ${r.who} · Status: ${r.status}`},{kind:'text',text:`Source: ${r.sourceLabel}`});
          if(r.note)out.push({kind:'text',text:r.note})
        })
      })
      else if(part.t==='needinfo4'){out.push({kind:'note',text:part.text});part.links.forEach(l=>url(l.openLabel,l.url))}
    })
  });
  return out
}

// ---- Stage 2 report (12 Dec 2026): screen route stage2Report and the Stage 2 PDF share these lines -----------------------------
// For each risk: its name, the Stage 2 solution text, the client's Stage 2 answers and the documents uploaded by name; then the
// project team in order with the CDM duties alongside. No fees, prices or names.
const STAGE2_REPORT_ANSWERS={
  planningNeedInfo:['planning','planningPermissionType','planningConstraints','planningDetail'],decisionNotice:['planning','planningPermissionType','planningConstraints','planningDetail'],temporaryOrFull:['planning','planningPermissionType'],
  fireBoundary:['fireStrategy','sprinklers','regsExistingArea','regsExistingHeight'],fireExits:['occupancy','racking','mezzanine','regsServices','hazardous','regsStored'],energy:[],
  buildingControlRoute:['buildingControl','supplierQuotes'],slabBase:['beneathSurface','slabThickness','slabThicknessDetail','reinforcement','groundTesting','surfaceCondition','topo'],drainage:['drainInfo','serviceInfo']
};
const STAGE2_REPORT_DOCS={
  planningNeedInfo:['planningDecisionNotice','planningDecision','planningDrawings','sitePlan'],decisionNotice:['planningDecisionNotice','planningDecision','planningDrawings','sitePlan'],temporaryOrFull:['planningDecisionNotice','planningDecision'],
  fireBoundary:['buildingQuote','sitePlan','sitePhotos'],fireExits:['buildingQuote'],energy:['buildingQuote'],buildingControlRoute:['buildingControl'],slabBase:['civils','sitePhotos'],drainage:['serviceDrawings'],windSnow:['windSnowFigures'],cdm:['serviceDrawings']
};
function stage2ReportAnswerLines(p,keys){
  const asked=stage2QuestionsFor(p),out=[];
  keys.forEach(key=>{
    const q=asked.find(item=>item[0]===key);if(!q)return;
    const value=String(stage2Value(p,key)||'').trim();
    out.push({kind:'bullet',text:`${q[1]} ${value||'Not answered yet'}`})
  });
  return out
}
function stage2ReportDocLines(p,tags){
  const names=(p.evidence||[]).filter(entry=>entry&&entry.stage!=='Quotation'&&tags.includes(entry.uploadFor)).map(entry=>entry.name||'Project document');
  return names.length?[{kind:'label',text:'Documents you uploaded'},...names.map(name=>({kind:'bullet',text:name}))]:[{kind:'text',label:'Documents you uploaded',text:'None added yet.'}]
}
function stage2ReportLines(p){
  const lines=[],tagged=new Set();
  const section=(title,body)=>{lines.push({kind:'heading',text:title});body.forEach(line=>lines.push(line))};
  const save=tags=>tags.forEach(tag=>tagged.add(tag));
  // Your building: width before length, and the heating level, so a supplier reading the PDF sees the same facts as the design summary.
  {const spec=stage2SpecSummary(p);section('Your building',[{kind:'text',label:'Size',text:spec.size},{kind:'text',label:'Heating',text:spec.heating}])}
  stage2SolutionSections(p).forEach(sec=>{
    const key=Object.keys(S2C_SOLUTIONS).find(k=>S2C_SOLUTIONS[k].title===sec.title),answers=stage2ReportAnswerLines(p,STAGE2_REPORT_ANSWERS[key]||[]),tags=STAGE2_REPORT_DOCS[key]||[];
    save(tags);
    section(sec.title,[...sec.lines,...(answers.length?[{kind:'label',text:'Your Stage 2 answers'},...answers]:[]),...stage2ReportDocLines(p,tags)])
  });
  save(STAGE2_REPORT_DOCS.windSnow);
  section(S2C_WIND_SNOW.heading,[...stage2WindSnowLines(p),...stage2ReportDocLines(p,STAGE2_REPORT_DOCS.windSnow)]);
  const {team}=stage2ProjectTeam(p),cdm=projectIsNorthernIreland(p)?S2C_CDM_NI:S2C_CDM_GB,trades=Array.isArray(p.stage2&&p.stage2.siteTrades)?p.stage2.siteTrades:[];
  save(STAGE2_REPORT_DOCS.cdm);
  section(cdm.heading,[...stage2CdmLines(p),{kind:'text',label:'Who else will work on site',text:trades.length?trades.join(', '):'Not answered yet.'},...stage2ReportDocLines(p,STAGE2_REPORT_DOCS.cdm)]);
  const others=(p.evidence||[]).filter(entry=>entry&&entry.stage!=='Quotation'&&!tagged.has(entry.uploadFor)).map(entry=>entry.name||'Project document');
  section('Other documents you uploaded',others.length?others.map(name=>({kind:'bullet',text:name})):[{kind:'text',label:'',text:'None.'}]);
  if(p.stage2Complete&&Array.isArray(p.risks2)&&p.risks2.length)section('What your answers show',p.risks2.map(text=>({kind:'bullet',text})));
  section('Your project team, in order',[...team.map(([who,what])=>({kind:'bullet',text:`${who}: ${what}`})),{kind:'text',label:'Alongside',text:`${cdm.heading}, shown above, applies throughout.`}]);
  lines.push({kind:'note',text:'Guidance only, not professional advice.'});
  return lines
}
// Which of the six pack sections a report heading belongs to (colour accent and tag only; the lines are unchanged).
function stage2ReportGroupTag(title){
  if(/^your building$/i.test(title))return ['building','Your building'];
  if(/wind and snow/i.test(title))return ['wind','Wind & Snow'];
  if(/health and safety|CDM/i.test(title))return ['cdm','Client duties'];
  if(/fire|energy|building control|regulation/i.test(title))return ['regs','Building Regs & Fire'];
  if(/planning|decision notice|temporary or full/i.test(title))return ['planning','Planning'];
  if(/slab|base|drain/i.test(title))return ['site','Groundworks & Site'];
  return ['uploads','Uploads & Quotes']
}
function stage2ReportMarkup(p){
  let html='',body=[];
  const flush=()=>{if(body.length){html+=s2cLinesHtml(body,esc);body=[]}};
  stage2ReportLines(p).forEach(line=>{
    if(line.kind==='heading'){flush();const tag=stage2ReportGroupTag(line.text);html+=`${html?'</section>':''}<section class="card stage2-report-group s2-report-group s2-section--${tag[0]}" style="margin-top:18px"><header class="s2-section-head"><span class="s2-section-tag">${esc(tag[1])}</span><h3>${esc(line.text)}</h3></header>`}
    else if(line.kind==='note'){flush();html+=`</section><p class="meta stage2-guidance-only">${esc(line.text)}</p>`}
    else body.push(line)
  });
  return html
}
function stage2Report(id){
if(!requireUser())return;let p=getP(id);if(!p)return route('dashboard');
document.body.dataset.page='stage2Report';
if(planningPackReady(p))ensureSiteChecks(p);
app.innerHTML=`<div class="container stage2-report"><div class="pagehead"><div class="workspace-identity"><img class="workspace-logo" src="assets/project-check-logo.png" alt="Project Check — Know before you build."><div><div class="eyebrow">${p.stage2Complete?'Stage 2 complete':'Stage 2 · so far'}</div><h1>Project Check — Stage 2 Report</h1><p class="meta">${esc(p.name)} · ${esc(p.address||'')}</p></div></div><button class="btn secondary" onclick="route('stage2Summary','${esc(id)}')">Back to Stage 2</button></div>
<p class="meta stage2-guidance-only">Guidance only, not professional advice.</p>
${stage2PreviewBanner(id)}
${stage2HeaderStripMarkup(p,id,{sizeShownBelow:true})}
${stage2ReportMarkup(p)}
${stage2SiteChecksAllMarkup(p)}
<div class="actions" style="margin-top:18px"><button class="btn green" onclick="downloadReport('${esc(id)}','s2')">Download Stage 2 PDF</button><button class="btn secondary" onclick="route('stage2Summary','${esc(id)}')">Back to Stage 2</button></div></div>`
}

const QUOTE_BUILDING_ONLY_NOTE='Quotes are for the building only (the frame, cladding, doors and erection). They do not include the base, groundworks or civils, or the other costs that in our experience add around 30% on top. Requesting quotes is free.';
function quotes(id){
if(!requireUser())return;let p=getP(id);if(!p)return;
// Stage 2 background checks (boundary distance, indicative fire exits, other
// flags) for a confirmed Building Design. See background-checks.js.
const fireExitCard=typeof pcBackgroundChecksRender==='function'?pcBackgroundChecksRender(p):'';
app.innerHTML=`<div class="container"><div class="pagehead"><div><div class="eyebrow">Supplier comparison</div><h1>Supplier quotations</h1><p class="meta">${esc(p.name)}</p></div><div class="actions"><button class="btn secondary" onclick="route('stage2Summary','${esc(id)}')">Back to Stage 2</button><button class="btn secondary" onclick="route('project','${esc(id)}')">Project workspace</button></div></div>
<div class="grid2"><div class="card"><h3>Add a quotation you already have</h3><div class="field"><label>Supplier</label><input id="qsupplier" placeholder="Supplier name"></div><div class="grid2"><div class="field"><label>Quoted price (£)</label><input id="qprice" type="number" step="1"></div><div class="field"><label>Lead time</label><input id="qlead" placeholder="e.g. 12 weeks"></div></div><div class="field"><label>What is included / excluded?</label><textarea id="qscope" placeholder="Main scope, exclusions, assumptions, optional items"></textarea></div><div class="field"><label>Quotation file</label><input id="qfile" type="file" accept=".pdf,.docx,.doc,.rtf">${uploadTipsHTML({quotation:true})}</div><button class="btn green" id="addQuoteBtn" onclick="addQuote('${esc(id)}')">Add quotation</button><p id="quoteStatus" role="status" aria-live="polite"></p></div>
<div class="card"><span class="pill">Three suppliers</span><h3>Request three suitable quotations</h3><p>Ask for three quotations from three different suitable building suppliers.</p><p class="meta quote-building-only">${QUOTE_BUILDING_ONLY_NOTE}</p>${budgetQuoteNoteLine(p)}${p.supplierRequest?`<div class="banner green"><b>We have your request</b><div class="meta">Your quotation request is saved in your project workspace. ${new Date(p.supplierRequest.at).toLocaleString("en-GB")}</div></div>`:`<button class="btn green" onclick="requestThreeSuppliers('${esc(id)}')">Request 3 quotations</button>`}</div></div>
${quotationBuildingMarkup(p)}${fireExitCard}
<div class="card" style="margin-top:18px"><h3>Quotation comparison</h3>${p.quotes.length?`<table><thead><tr><th>Supplier</th><th>Price</th><th>Lead time</th><th>Scope / exclusions</th><th>File</th></tr></thead><tbody>${p.quotes.map(q=>`<tr><td>${esc(q.supplier)}</td><td>${q.price?`£${Number(q.price).toLocaleString()}`:'—'}</td><td>${esc(q.lead||'—')}</td><td>${esc(q.scope||'—')}</td><td class="quote-file-cell">${quoteFileCell(p,q,id)}</td></tr>`).join('')}</tbody></table>`:`<p class="meta">No quotations recorded yet.</p>`}</div></div>`
}
// Stage 2 design summary for quotation (#quotationSummary/<project id>). Shows the
// confirmed Building Design with the Stage 2 background checks (background-
// checks.js): distance to boundary, indicative fire exits (industrial only) and
// other flags. Read-only; not part of Stage 1, the free report, Site Layout or
// Building Design, and reachable for free-standing (steel) projects, which the
// legacy Stage 2 routes redirect away from.
function quotationSummary(id){
if(!requireUser())return;let p=getP(id);if(!p)return route('dashboard');
document.body.dataset.page='quotationSummary';
const confirmed=typeof pcFireExitDesignConfirmed==='function'&&pcFireExitDesignConfirmed(p);
const card=typeof pcBackgroundChecksRender==='function'?pcBackgroundChecksRender(p,{drawingOpen:true}):'';
const body=!confirmed
  ?`<div class="card"><h3>Building Design not confirmed</h3><p>The Stage 2 design summary is available once the Building Design has been confirmed.</p><button class="btn green" onclick="route('buildingLayout','${esc(id)}')">Open Building Design</button></div>`
  :quotationBuildingMarkup(p)+card;
app.innerHTML=`<div class="container quotation-summary"><div class="pagehead"><div><div class="eyebrow">Stage 2 · Quotation design summary</div><h1>Stage 2 design summary</h1><p class="meta">${esc(p.name)} · ${esc(p.address||'')}</p></div><button class="btn secondary" onclick="route('stage1Workspace','${esc(id)}')">Project overview</button></div><p class="meta quote-building-only">${QUOTE_BUILDING_ONLY_NOTE}</p>${body}</div>`;
}
function quoteEvidenceIndex(p,q){return q&&q.evidenceId?(p.evidence||[]).findIndex(e=>e&&e.id===q.evidenceId):-1}
function quoteFileCell(p,q,id){
const index=quoteEvidenceIndex(p,q);if(!q.file)return '—';
if(index<0)return esc(q.file);
const e=p.evidence[index];
return `${esc(q.file)}<small>${esc(documentReadingText(e))}</small>${e.storagePath?`<button class="btn secondary" type="button" onclick="viewProjectDocument('${esc(id)}',${index})">Download</button>`:''}`
}
async function addQuote(id){
const p=getP(id),field=sel=>document.querySelector(sel),status=field('#quoteStatus'),button=field('#addQuoteBtn');
const say=m=>{const live=document.querySelector('#quoteStatus');if(live)live.textContent=m};
const supplier=field('#qsupplier').value.trim(),price=field('#qprice').value.trim(),lead=field('#qlead').value.trim(),scope=field('#qscope').value.trim(),file=field('#qfile').files[0];
if(!supplier)return say('Enter the supplier name.');
let prep=null;
if(file){
 if(!stage2UploadsOpen(p))return say(stage2ComingSoon(stage2AccessCached()&&stage2AccessCached().result)?STAGE2_COMING_SOON_MESSAGE:STAGE1_UPLOADS_IN_STAGE2);
 if(!window.UploadGuard)return say('Upload checks did not load. Please refresh the page and try again.');
 prep=await UploadGuard.prepare(file,{allowed:UploadGuard.QUOTE_ALLOWED});
 if(!prep.ok)return say(prep.message)
}
const quote={id:crypto.randomUUID(),supplier,price,lead,scope,file:prep?prep.name:'',at:now()};
let entry=null;
if(button)button.disabled=true;
if(status)status.textContent=file?'Uploading quotation…':'';
if(file){
 try{
  const path=window.ProjectCheckPlatform?.enabled?await ProjectCheckPlatform.uploadProjectDocument(p.id,prep.file):null;
  entry={id:crypto.randomUUID(),name:prep.name,size:prep.file.size,type:prep.contentType,at:now(),stage:'Quotation',extractedText:null,extractionStatus:'UNSUPPORTED',extractionNote:''};
  if(path)entry.storagePath=path;
  if(typeof extractEvidenceText==='function'){const r=await extractEvidenceText(prep.original);entry.extractedText=r.text;entry.extractionStatus=r.status;entry.extractionNote=r.note||''}
 }catch(error){
  if(button)button.disabled=false;
  return say(error.message||'The quotation file could not be uploaded. Please try again.')
 }
}
if(entry){p.evidence.push(entry);quote.evidenceId=entry.id;quote.evidenceAt=entry.at;quote.evidenceName=entry.name}
p.quotes.push(quote);
p.history.push({at:now(),text:`Supplier quotation added: ${supplier}`});
save();quotes(id)
}
function requestThreeSuppliers(id){let p=getP(id);p.supplierRequest={at:now(),count:3,status:'Requested'};p.history.push({at:now(),text:'Requested three quotations from three suitable suppliers'});save();quotes(id)}

// Evidence Intelligence Batch 4 — customer-facing Stage 3 action detail. This
// AUGMENTS the existing Stage 3 architecture (pricing() § £99/£249,
// selectPlan()'s existing p.plan entitlement flag) rather than replacing or
// duplicating it: no new price, no new entitlement mechanism, no change to
// selectPlan() or the £99/£249 amounts. Gated on the exact same p.plan flag
// selectPlan() already sets — if it isn't set, this route shows nothing and
// silently returns to the project workspace, so detailed actions are never
// visible before the existing Stage 3 Solutions entitlement/access condition
// is met (never reachable from Stage 1 or Stage 2, and not linked from
// either). Customer view exposes ONLY: action title/what's needed, why,
// information required, status and likely responsible party — never raw
// evidence IDs, internal_detail, source files/pages or confidence (see
// evidenceLedgerPage() for the full internal detail, dev-only as before).
// Batch 4 (2026-08-26): 5 new statuses added for evidence-gated closure of
// Batch-3-derived actions — APPARENTLY_RESOLVED deliberately stays out of
// the "resolved" bucket below (see open/resolved split) since an apparent
// acceptance is explicitly NOT yet confirmed closure.
// Batch 5 (2026-08-26): customer-facing status wording consolidated so the
// legacy 'RESOLVED' status (still used, unrenamed, by every existing
// ACTION_RULES-derived action — see evidence.js) and the newer 'CLOSED'
// status (Batch-3-derived actions) read as the SAME concept to a customer
// ("Closed"), even though the two remain genuinely distinct, unrenamed
// values internally (preserving every existing stored project's data and
// the accepted Batch 4 test suite, which asserts the literal enum values).
// 'SUPERSEDED' is grouped the same way — no longer actionable, from the
// customer's point of view. This is the ONLY change in this map versus the
// Batch 4 version; every other key's wording is unchanged.
const STAGE3_STATUS_LABEL={OPEN:'Open',INFORMATION_REQUIRED:'Information required',AWAITING_SPECIALIST:'Awaiting specialist input',AWAITING_SUPPLIER:'Awaiting supplier',AWAITING_CUSTOMER:'Awaiting your input',AWAITING_DESIGN:'Awaiting design',AWAITING_CONFIRMATION:'Awaiting confirmation',RESOLVED:'Closed',SUPERSEDED:'Closed',EVIDENCE_REQUESTED:'Waiting for information',EVIDENCE_RECEIVED:'Evidence received — under review',UNDER_REVIEW:'Under review',APPARENTLY_RESOLVED:'Apparently resolved — pending confirmation',CLOSED:'Closed'};
// Batch 5: the ONE case where "evidence received but not yet accepted" (the
// brief's EVIDENCE_RECEIVED concept) can be shown SAFELY and RELIABLY,
// without inventing a general-purpose relevant-but-insufficient detector —
// an authority-requirement-sourced action whose linked Batch 3 requirement
// has already reached RESPONSE_SUPPLIED. This is a PRESENTATION-layer
// override only: the stored `action_status` stays exactly 'OPEN' (so the
// accepted Batch 4 regression suite's own assertion — RESPONSE_SUPPLIED
// alone does not advance the stored status — is completely unaffected);
// only the customer-facing LABEL differs. A general EVIDENCE_RECEIVED/
// UNDER_REVIEW detector for discrepancy- or missing-evidence-sourced
// actions was deliberately NOT attempted — there is no existing, reliable
// signal to distinguish "an uploaded document is relevant but insufficient"
// from "irrelevant" for those two categories without risking false
// positives (see the task report, § M).
function stage3CustomerStatusLabel(a,p){
if(a.action_status==='OPEN'&&a.category==='authority_requirement'){
let req=(p.authorityRequirements||[]).find(r=>(a.authority_requirement_ids||[]).includes(r.requirement_id));
if(req&&req.status==='RESPONSE_SUPPLIED')return'Evidence received — under review'
}
return STAGE3_STATUS_LABEL[a.action_status]||a.action_status
}
function stage3StatusIsClosedLike(a){return a.action_status==='RESOLVED'||a.action_status==='CLOSED'||a.action_status==='SUPERSEDED'}

// buildingDrawingSVG() and svgToPngDataUrl() now live in drawing.js, driven by
// buildGeometry()/ensureGeometry() in geometry.js — the single project-geometry
// source of truth (Sprint 2). Loaded before this file; see index.html.

// --- Stage 2 door review: Generate -> Review -> Adjust -> Confirm -> Regenerate ---
let doorReviewSelected=null;
function wallName(w){return ({front:'Front (gable)',back:'Back (gable)',left:'Left (side)',right:'Right (side)'})[w]||w}
function renderGeomIssues(issues){return issues.length?`<div class="risk-list">${issues.map(i=>`<div class="risk">${esc(i.message)}</div>`).join('')}</div>`:'<p class="meta">No obvious geometry conflicts (overlaps, off-wall or over-wide openings) detected in the basic check.</p>'}
function doorReview(id){
if(!requireUser())return;let p=getP(id);if(!p)return;
if(!p.stage1Complete)return alert('Complete Stage 1 first so Project Check has dimensions to draw from.');
ensureGeometry(p);
if((doorReviewSelected===null||!p.geometry.doors.some(d=>d.id===doorReviewSelected))&&p.geometry.doors.length)doorReviewSelected=p.geometry.doors[0].id;
renderDoorReview(id)
}
function renderDoorReview(id,justConfirmed){
let p=getP(id);if(!p)return;
const geom=p.geometry,issues=validateGeometry(geom),sel=geom.doors.find(d=>d.id===doorReviewSelected)||null,svg=buildingDrawingForScreen(p);
app.innerHTML=`<div class="container"><div class="pagehead"><div><div class="eyebrow">Stage 2 · Doors & drawing review</div><h1>${esc(p.name)}</h1><p class="meta">Generate → review → adjust → confirm → regenerate.</p></div><button class="btn secondary" onclick="route('project','${esc(id)}')">Save & exit</button></div>
${justConfirmed?'<div class="banner green"><b>Confirmed.</b><div class="meta">Door positions are saved. Every plan and elevation view now reflects this project geometry.</div></div>':''}
<div class="card"><div class="svg-wrap">${svg||'<p class="meta">Add width, length and eaves height in Stage 1 to generate a drawing.</p>'}</div>${svg&&typeof pcDrawingFireNoteHtml==='function'?pcDrawingFireNoteHtml(p,{}):''}</div>
<div class="card" style="margin-top:16px"><h3>Basic geometry check</h3><p class="meta">Basic geometric check only — not a structural, fire or Building Regulations check.</p><div id="geomIssues">${renderGeomIssues(issues)}</div></div>
<div class="card" style="margin-top:16px"><h3>Doors</h3><div class="actions" style="margin-bottom:12px"><button class="btn secondary" onclick="addDoor('${esc(id)}','roller')">+ Add roller door</button><button class="btn secondary" onclick="addDoor('${esc(id)}','personnel')">+ Add personnel door</button></div>
<div class="door-list">${geom.doors.map(d=>`<div class="door-list-row ${d.id===doorReviewSelected?'selected':''}" onclick="selectDoor('${esc(id)}','${d.id}')"><div><strong>${esc(doorLabel(d))}</strong><div class="meta" id="doorMeta-${d.id}">${esc(wallName(d.wall))} wall · ${d.offset} m from left-hand corner · ${d.width} m wide${d.type==='roller'?` × ${d.height} m high (${esc(d.access||'access not set')})`:''}</div></div><button class="btn secondary small" onclick="event.stopPropagation();removeDoor('${esc(id)}','${d.id}')">Remove</button></div>`).join('')||'<p class="meta">No doors recorded yet.</p>'}</div></div>
${sel?`<div class="card" style="margin-top:16px"><h3>Position ${esc(doorLabel(sel))}</h3>
<div class="field"><label>Wall</label><select id="doorWall" onchange="changeDoorWall('${esc(id)}','${sel.id}')"><option value="front" ${sel.wall==='front'?'selected':''}>Front (gable)</option><option value="back" ${sel.wall==='back'?'selected':''}>Back (gable)</option><option value="left" ${sel.wall==='left'?'selected':''}>Left (side)</option><option value="right" ${sel.wall==='right'?'selected':''}>Right (side)</option></select></div>
<div class="field"><label>Position along the ${esc(wallName(sel.wall))} wall — visual</label><input id="doorSlider" type="range" min="0" max="${Math.max(0,wallLengthFor(geom,sel.wall)-sel.width).toFixed(2)}" step="0.1" value="${sel.offset}" oninput="moveDoor('${esc(id)}','${sel.id}',this.value)"></div>
<div class="field"><label>Position along the ${esc(wallName(sel.wall))} wall — numeric (metres from left-hand corner)</label><input id="doorNumeric" type="number" step="0.1" min="0" max="${Math.max(0,wallLengthFor(geom,sel.wall)-sel.width).toFixed(2)}" value="${sel.offset}" oninput="moveDoor('${esc(id)}','${sel.id}',this.value)"></div>
<p class="map-status" id="doorStatus">${esc(doorLabel(sel))}: approximately ${sel.offset} m from the left-hand corner of the ${esc(wallName(sel.wall))} wall.</p>
</div>`:''}
<div class="card" style="margin-top:16px"><div class="actions"><button class="btn green" onclick="confirmDoors('${esc(id)}')">Confirm & regenerate drawing</button></div><p class="meta">Confirming saves door positions to the project and regenerates the plan and elevations from the same project geometry used everywhere else in Project Check.</p></div>
</div>`
}
function selectDoor(id,doorId){doorReviewSelected=doorId;renderDoorReview(id)}
function moveDoor(id,doorId,val){
let p=getP(id),geom=p.geometry,d=geom&&geom.doors.find(x=>x.id===doorId);if(!d)return;
let max=Math.max(0,wallLengthFor(geom,d.wall)-Number(d.width));
d.offset=Math.max(0,Math.min(max,Math.round(Number(val)*10)/10));
d.source='customer';
let slider=document.querySelector('#doorSlider'),numeric=document.querySelector('#doorNumeric');
if(slider)slider.value=d.offset;if(numeric)numeric.value=d.offset;
let wrap=document.querySelector('.svg-wrap');if(wrap)wrap.innerHTML=buildingDrawingForScreen(p);
let status=document.querySelector('#doorStatus');if(status)status.textContent=`${doorLabel(d)}: approximately ${d.offset} m from the left-hand corner of the ${wallName(d.wall)} wall.`;
let meta=document.querySelector('#doorMeta-'+d.id);if(meta)meta.textContent=`${wallName(d.wall)} wall · ${d.offset} m from left-hand corner · ${d.width} m wide${d.type==='roller'?` × ${d.height} m high (${d.access||'access not set'})`:''}`;
let issuesBox=document.querySelector('#geomIssues');if(issuesBox)issuesBox.innerHTML=renderGeomIssues(validateGeometry(geom))
}
function changeDoorWall(id,doorId){
let p=getP(id),geom=p.geometry,d=geom&&geom.doors.find(x=>x.id===doorId);if(!d)return;
d.wall=document.querySelector('#doorWall').value;d.offset=0;d.source='customer';
renderDoorReview(id)
}
function addDoor(id,type){
let p=getP(id);ensureGeometry(p);let geom=p.geometry,n=geom.doors.filter(x=>x.type===type).length+1;
let d=type==='roller'
?{id:'rd'+Date.now(),ref:'RD'+n,type:'roller',wall:'front',offset:0,width:4.6,height:4.0,access:'Van',source:'customer'}
:{id:'pd'+Date.now(),ref:'PD'+n,type:'personnel',wall:'left',offset:0,width:1.0,height:2.1,source:'customer'};
geom.doors.push(d);doorReviewSelected=d.id;
p.history.push({at:now(),text:`${type==='roller'?'Roller':'Personnel'} door added in drawing review`});
renderDoorReview(id)
}
function removeDoor(id,doorId){
let p=getP(id),geom=p.geometry,d=geom.doors.find(x=>x.id===doorId);
geom.doors=geom.doors.filter(x=>x.id!==doorId);
if(doorReviewSelected===doorId)doorReviewSelected=geom.doors.length?geom.doors[0].id:null;
if(d)p.history.push({at:now(),text:`${d.type==='roller'?'Roller':'Personnel'} door removed in drawing review`});
renderDoorReview(id)
}
function confirmDoors(id){
let p=getP(id),geom=p.geometry,issues=validateGeometry(geom);
syncFactsFromGeometry(p);
p.history.push({at:now(),text:`Door positions confirmed and drawing regenerated${issues.length?` (${issues.length} basic geometry note(s) still flagged)`:''}`});
save();
renderDoorReview(id,true)
}

async function downloadReport(id,stage){
let p=getP(id),k=stage==='s1'?'s1':'s2';
if(!p)return;
{
  if(stage==='s1'){if(!p.stage1Complete||!p.stage1SummaryConfirmed||stage1SteelReportGaps(p).length)return;runStage1Risks(p)}
  else if(!p.stage1Complete)return;
}

if(!window.jspdf||!window.jspdf.jsPDF)return alert('PDF generator did not load. Check the internet connection and try again.');
const {jsPDF}=window.jspdf,doc=new jsPDF({unit:'mm',format:'a4'});let y=18;const left=18,width=174;
const add=(text,size=10,bold=false,gap=5.4)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);let lines=doc.splitTextToSize(String(text??''),width);if(y+lines.length*gap>280){doc.addPage();y=18}doc.text(lines,left,y);y+=lines.length*gap};
const heading=t=>{y+=2;add(t,12,true,7)};
const subhead=t=>add(t,10,true,5.6);
doc.setDrawColor(168,216,170);doc.setLineWidth(1);doc.rect(10,10,190,277);
// Approved Project Check logo (assets/project-check-logo.png, unaltered, 1:1) in the
// PDF header. Falls back to plain text only — never a redrawn substitute — if the
// asset has not finished loading when the customer clicks download.
if(PC_LOGO_PDF_DATA_URL){doc.addImage(PC_LOGO_PDF_DATA_URL,'JPEG',left,y,22,22,'pc-logo','FAST');y+=26}
else{add('PROJECT CHECK',20,true,8);add('Know before you build',11,true,7)}
doc.setDrawColor(210);doc.line(left,y,192,y);y+=8;
add(`Project: ${p.name}`,12,true,7);
if(stage==='s1')add(`Customer: ${p.facts.name||p.customerName||(accountRecord()||state.user||{}).name||'Not supplied'}${p.facts.role?(' — '+p.facts.role):''}`,10,false,6);
add(`Site: ${p.address||'Not confirmed'}`,10,false,6);
add(`Report: ${stage==='s1'?'Stage 1 Free Report':'Stage 2 Deeper Project Check'}`,10,false,6);
if(stage==='s1')add(`Status: ${stage1ReportStatus(p).replace(' · Free report','')}`,10,false,6);
add('Guidance only, not professional advice.',9,false,6);
add(`Generated: ${new Date().toLocaleString("en-GB")}`,9,false,8);
// Illustrative industrial-building reference image — general context only, never a
// depiction of the customer's actual proposed building. Omitted (never substituted)
// if the asset hasn't finished loading.
if(PC_BUILDING_REPORT_DATA_URL){
try{
add('Illustrative reference image of a modern industrial/warehouse-style building — shown for general context only, not a depiction of your specific proposed building.',8,false,4.6);
let refW=80,refH=refW*1024/1536;
if(y+refH>270){doc.addPage();y=18}
doc.addImage(PC_BUILDING_REPORT_DATA_URL,'JPEG',left,y,refW,refH,'pc-reference','FAST');y+=refH+8
}catch(e){/* optional reference image only — a malformed data URI must not abort the whole report */}
}
const RETIRED_ANSWER_KEYS=['regsFireAccessElevations','regsFireAccessWidth'];
const excludeKeys=['buildingPosition','buildingFootprint','siteBoundary','rollerDoors','buildingPositionStatus','siteBoundaryStatus','addressConfirmedOnly',...RETIRED_ANSWER_KEYS];
if(stage==='s1'){
// 12 Dec 2026: the same lines as the report page (stage1ReportLines): sizes, risk names by group, then the DECIDE text.
const reportLines=stage1ReportLines(p),decideAt=reportLines.findIndex(line=>line.kind==='heading'&&line.text==='What next');
const printLine=line=>{if(line.kind==='heading')heading(line.text.toUpperCase());else add(line.kind==='risk'?`• ${line.text}`:line.text,9,line.kind==='decide',5.6)};
reportLines.slice(0,decideAt).forEach(printLine);
let pdfProject={...p,facts:{...p.facts,structure:stage1KnownValue(p,"structure"),use:stage1KnownValue(p,"use")}};
// Same drawing code and source as the report page and Building Design: one wide sheet (plan + elevations A–D with the
// doors and the confirmed design's indicative fire exits). There is no separate 3D view anywhere in the app.
const pdfDrawingOpts={stage1:true,designProject:p};
let svg=buildingDrawingSVG(pdfProject,pdfDrawingOpts);
if(svg){
try{
let img=await svgToPngDataUrl(svg,1000,533);
heading('PRELIMINARY BUILDING ILLUSTRATION');
add('Preliminary Stage 1 illustration only. Not a construction or fabrication drawing.',8,false,5);
let imgW=174,imgH=imgW*533/1000;
if(y+imgH>270){doc.addPage();y=18}
doc.addImage(img,'PNG',left,y,imgW,imgH,'pc-illustration','FAST');y+=imgH+6
if(typeof pcDrawingFireExits==='function'&&pcDrawingFireExits(p,pdfDrawingOpts).length&&typeof PC_FIRE_EXIT_NOTE==='string')add(PC_FIRE_EXIT_NOTE,8,false,5)
}catch(e){}
}
reportLines.slice(decideAt).forEach(printLine);
}else{
// 12 Dec 2026: the same lines as the Stage 2 report page (stage2ReportLines).
stage2ReportLines(p).forEach(line=>{
  if(line.kind==='heading')heading(line.text.toUpperCase());
  else if(line.kind==='label')subhead(line.text);
  else if(line.kind==='bullet')add(`• ${line.text}`,9,false,5);
  else if(line.kind==='note')add(line.text,9,true,6);
  else add(line.label?`${line.label}: ${line.text}`:line.text,9,false,5)
});
// Same four parts as the Stage 2 screen report: site risks, nearby industrial approvals, nearby council refusals, likely planning conditions.
stage2SiteChecksPdfLines(p).forEach(line=>{
  if(line.kind==='heading')heading(line.text.toUpperCase());
  else if(line.kind==='label')subhead(line.text);
  else if(line.kind==='bullet')add(`• ${line.text}`,9,false,5);
  else if(line.kind==='note')add(line.text,9,true,6);
  else if(line.kind==='url'){doc.setFont('helvetica','normal');doc.setFontSize(9);let chunk='';const parts=[];for(const ch of String(line.text)){if(doc.getTextWidth(chunk+ch)>width-2){parts.push(chunk);chunk=ch}else chunk+=ch}if(chunk)parts.push(chunk);add(parts.join('\n'),9,false,5)}
  else add(line.text,9,false,5)
})
}
heading('IMPORTANT');add('This is a preliminary Project Check assessment based on the information supplied. It is not structural design, statutory approval, a survey or a substitute for project-specific professional design. Figures and illustrations are indicative and subject to verification.',8,false,5);
p.history.push({at:now(),text:`${stage==='s1'?'Stage 1':'Stage 2'} PDF report downloaded`});save();
doc.save(`Project-Check-${p.name.replace(/\W+/g,'-')}-${stage==='s1'?'Stage-1':'Stage-2'}.pdf`)
}
// wetProcess: no longer an active question (removed 2026-08-24, see
// stage2Questions above) but kept mapped here so a Stage 2 report for a
// project that saved an answer under the old key still renders a readable
// label instead of the raw key — legacy-display only, not a live question.
// hgvRoute: same pattern, no longer an active question (removed 2026-08-26,
// see stage1Questions above) — kept mapped here purely so a legacy project's
// PDF facts dump still renders "Site access width" instead of the raw key.
function label(k){return ({name:'Your name',role:'Role',structure:'Structure type',address:'Site',use:'Intended use',buildingUse:'Building use',buildingType:'Building type',heated:'Heated (older answer)',heatingLevel:'Heating',temperatureCondition:'Temperature conditions',requiredTemperatureC:'Set temperature (°C)',ambientProtectionNeeded:'Frost/condensation/temperature-change protection (legacy)',intendsToReuseExistingBase:'Intention to reuse existing surface',adjacentExistingBuilding:'Link to or near an existing building',siteEvidenceAvailability:'Drawings, surveys or site information',width:'Width',length:'Length',height:'Eaves height',clearSpan:'Clear span',base:'Existing surface',level:'Level',services:'Services/drains',closeBoundary:'Boundaries/nearby buildings',hgvRoute:'Site access width',rollerCount:'Roller doors',personnelDoors:'Personnel doors',programme:'Programme',beneathSurface:'Below visible surface',slabThickness:'Slab thickness known',slabThicknessDetail:'Slab thickness detail',reinforcement:'Slab reinforcement known',groundTesting:'Ground/slab investigation',surfaceCondition:'Footprint condition',topo:'Topographical survey',drainInfo:'Drainage information',serviceInfo:'Underground services',planning:'Planning position',planningConstraints:'Planning constraints',planningDetail:'Planning details',buildingControl:'Building Regulations / Building Control',fireStrategy:'Fire strategy',sprinklers:'Sprinklers',occupancy:'Expected occupancy',racking:'Racking',mezzanine:'Mezzanine',crane:'Crane/suspended loads',hazardous:'Hazardous/unusual processes',wetProcess:'Wet process',ev:'EV charging',supplierQuotes:'Existing quotations',buildingDuration:'How long the building is needed',peopleOver60:'More than 60 people inside',mezzanineUse:'Mezzanine use',siteInUseDuringBuild:'Business working on site during the build',alreadyHave:'Already have',regsStored:'What will be stored',regsServices:'Heating, toilets, offices or services',regsExistingArea:'Existing building floor area (m²)',regsExistingHeight:'Existing building height (m)'})[k]||k}

// esc() (HTML-entity encoding) protects the HTML-parsing context that every
// route-render function inserts `id` into via onclick="...('${esc(id)}')" —
// but browsers decode HTML entities in an attribute BEFORE compiling that
// attribute's content as the JS event-handler body, so an apostrophe in a
// malicious id could still break out of the intended JS string literal
// there, independent of the HTML-level escaping. Real project ids are
// always crypto.randomUUID() — a fixed 36-character 8-4-4-4-12 hex shape —
// so reject anything else at this single dispatch point, before any route
// handler (or the getP()-based guards most of them already have) ever sees
// it. Matching the exact UUID shape (not just "hex digits and hyphens",
// which admits arbitrary-length strings) also closes a trivial client-side
// DoS: an attacker-length hex/hyphen fragment could otherwise still reach
// dozens of onclick attributes on the rendered page.
//
// The route name `r` is equally attacker-controlled (the segment of
// location.hash before '/'). It was previously used as a computed lookup
// key into a dispatch-table object. That had a real problem: a plain
// object literal inherits from Object.prototype, so a crafted hash like
// #__proto__ resolves to an inherited property instead of undefined —
// Object.prototype itself, which isn't callable, so calling it threw an
// uncaught TypeError and crashed render() (and therefore navigation) on
// every subsequent hash change, a real "crash the whole journey" bug. That
// was closed with `__proto__:null` on the table — but CodeQL's
// js/unvalidated-dynamic-method-call query correctly flags the *pattern*
// itself (any `obj[userControlledName](...)`) independent of how the
// object is built, since nothing about the shape of an object literal
// proves every value on it is safe to invoke, today or after a future
// edit. A `switch` on `r` removes that pattern entirely: every call target
// below is a literal identifier at a fixed call site, `r` is only ever
// compared with `===`, and it is never used to look up or invoke anything
// — unrecognised routes fall through to `default` exactly like the old
// `||home` fallback did.
function contactPage(){
const form=`<form class="contact-form profile-form" id="contactForm" novalidate>
<div class="field"><label for="contactName">Name</label><input id="contactName" name="name" autocomplete="name" required></div>
<div class="field"><label for="contactEmail">Email</label><input id="contactEmail" name="email" type="email" autocomplete="email" required></div>
<div class="field"><label for="contactPhone">Phone</label><input id="contactPhone" name="phone" type="tel" autocomplete="tel"></div>
<div class="field"><label for="contactPostcode">Postcode</label><input id="contactPostcode" name="postcode" autocomplete="postal-code"></div>
<div class="field"><label for="contactMessage">Message</label><textarea id="contactMessage" name="message" rows="5"></textarea></div>
<button type="submit" class="btn green">Send</button>
<p class="contact-status" id="contactStatus" role="status" aria-live="polite"></p>
</form>`;
app.innerHTML=`<div class="container"><div class="pagehead"><div><div class="eyebrow">Contact</div><h1>${CONTACT_ENQUIRIES_ON?'Free 10 minute consultation':'Contact'}</h1></div></div><div class="card"><p class="contact-notice" role="note">${CONTACT_ENQUIRIES_ON?'':CONTACT_CLOSED_NOTE}</p>${CONTACT_ENQUIRIES_ON?form:''}</div></div>`;
const contactForm=document.querySelector('#contactForm');
if(contactForm)contactForm.addEventListener('submit',e=>{
 e.preventDefault();
 const status=document.querySelector('#contactStatus');
 if(!contactName.value.trim()||!contactEmail.value.trim()){status.textContent='Enter your name and email.';return}
 status.textContent=CONTACT_CLOSED_NOTE
})}
// Pricing (12 Dec 2026): two items only. The monthly price is not decided, so no figure is shown. Prices exclude VAT.
function pricingPage(){
// Same design as the static pricing.html (SEO file, 19 Dec 2026). Start buttons are real links: to the dashboard when signed in, else the create-account route.
const startAttrs=state.user?'href="/dashboard" data-route="dashboard"':'href="/create" data-route="create"';
app.innerHTML=`<div class="seo-page" id="seoPage">
<section class="seo-hero"><div class="seo-wrap seo-center"><p class="seo-pill">Independent UK industrial building guidance</p><h1>Pricing: free Stage 1 check, then £150 a month ex VAT</h1><p class="seo-lead">Get a rough budget estimate and see what could hold your industrial building project up — free, before you spend money on it. Only pay when you're ready to move forward. Covers England, Wales, Scotland and Northern Ireland.</p><div class="seo-actions"><a class="seo-btn seo-btn-green" ${startAttrs}>Start your free check</a><a class="seo-btn seo-btn-outline" href="/stage-2">See what's in Stage 2 →</a></div></div></section>
<section class="seo-section seo-grey" aria-labelledby="seoChooseH"><div class="seo-wrap"><h2 id="seoChooseH">Choose how you start</h2><p class="seo-sub">Every project begins with the free Stage 1 check. Move to Stage 2 only when you want step-by-step solutions.</p>
<div class="seo-plans"><article class="seo-plan"><div class="seo-plan-top"><span class="seo-eyebrow">STAGE 1</span><span class="seo-badge">Start here</span></div><h3>Free Check</h3><p class="seo-price"><strong>£0</strong> <span>free · no card needed</span></p><p class="seo-plan-desc">Spot your project risks and get a budget building indication before you speak to suppliers.</p><ul class="seo-ticks"><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Rough budget estimate &amp; optional free anonymous budget quotes from three suppliers (building envelope only — frame, cladding, doors and erection; excludes base, groundworks and civils; subject to planning and Stage 2; supplier prices shown ex VAT)</span></li><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Names your site risks (planning, fire, Building Regulations, groundworks, wind &amp; snow, client duties) and flags missing info</span></li><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Clean Board Sign-Off summary PDF to share before spending money</span></li></ul><p class="seo-micro seo-budget-reassure">Optional rough budget building quotes — anonymous, only if you ask, and never shared without your say-so.</p><a class="seo-btn seo-btn-outline seo-btn-block" ${startAttrs}>Start your free check</a><p class="seo-micro">No card needed</p></article>
<article class="seo-plan seo-plan-paid"><div class="seo-plan-top"><span class="seo-eyebrow seo-green-text">STAGE 2</span><span class="seo-badge">Most popular · No contract</span></div><h3>Monthly Plan</h3><p class="seo-price"><strong>£150</strong> <span>/ month ex VAT</span></p><p class="seo-freeze">No contract. Cancel any month, or pause free for up to 6 months (read-only) while you wait on board sign-off or council planning.</p><p class="seo-plan-desc">Turns every Stage 1 risk into clear, step-by-step solutions through to actual costs.</p><ul class="seo-ticks"><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Turns every Stage 1 risk into clear, step-by-step solutions</span></li><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>4-part planning pack ready for your planning agent without a site visit</span></li><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Building Regulations, fire boundary &amp; client health and safety duties guidance</span></li><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Site investigation checklist (existing yard checks, surveys, drainage, base reactions)</span></li><li><svg class="seo-tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.3l2.9 2.9 5.5-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Like-for-like supplier quote comparison through to actual costs</span></li></ul><a class="seo-btn seo-btn-green seo-btn-block" ${startAttrs}>Start free, then unlock Stage 2</a><p class="seo-micro"><a class="seo-textlink" href="/stage-2">See what's inside Stage 2</a></p></article></div></div></section>
<section class="seo-section" aria-labelledby="seoWhyH"><div class="seo-wrap"><h2 id="seoWhyH">Why independent guidance pays for itself</h2><div class="seo-claim"><p class="seo-claim-big">In our experience, these can add up to 30% to the combined cost of the building and its base, and hold a project up for six months.</p><p>Built from more than 200 real industrial building projects. Project Check asks the questions an experienced project manager asks on every job.</p></div><div class="seo-trio"><div class="seo-mini"><h3>No contract — cancel any month</h3><p>Pay £150 a month ex VAT only for the months you use Stage 2. No tie-in or exit fees.</p></div><div class="seo-mini"><h3>1 free freeze, up to 6 months</h3><p>Pauses billing (read-only) while you wait on board sign-off or council planning.</p></div><div class="seo-mini"><h3>UK-wide coverage</h3><p>Built for industrial building projects across England, Wales, Scotland and Northern Ireland.</p></div></div></div></section>
<section class="seo-section seo-grey" aria-labelledby="seoFaqH"><div class="seo-wrap"><h2 id="seoFaqH">Pricing questions</h2><div class="seo-faq"><div class="seo-faq-item"><h3>What do I get in the free Stage 1 check?</h3><p>You get a budget building price indication (building only, ex VAT) plus a clear list of the planning, base, fire boundary, services, design and client safety risks for your site, along with missing information and items that need professional support.</p></div><div class="seo-faq-item"><h3>When do I start paying £150 a month ex VAT?</h3><p>Only when you choose to unlock Stage 2 after completing your free Stage 1 check. There is no card required for Stage 1 and no automatic charge.</p></div><div class="seo-faq-item"><h3>Is there a minimum contract or tie-in?</h3><p>No. Stage 2 is £150 a month ex VAT with no minimum contract. You can cancel any month, or pause free for up to 6 months (read-only) while you wait on board sign-off or council planning.</p></div><div class="seo-faq-item"><h3>Does the Stage 1 budget price include groundworks and civils?</h3><p>No. The Stage 1 budget indication covers the building only — frame, cladding, doors and erection, ex VAT. Groundworks, foundations, drainage and civils are excluded because they depend on your site conditions, which Stage 2 helps you investigate and price.</p></div><div class="seo-faq-item"><h3>Does Project Check cover Scotland, Wales and Northern Ireland?</h3><p>Yes. Project Check covers industrial and prefabricated building projects across England, Wales, Scotland and Northern Ireland, reflecting the planning and Building Regulations rules in each UK nation.</p></div></div></div></section>
<section class="seo-band" aria-labelledby="seoReadyH"><div class="seo-wrap seo-center"><h2 id="seoReadyH">Ready to check your building project?</h2><p>Start with the free Stage 1 check. Unlock Stage 2 at £150 a month ex VAT only when you are ready.</p><a class="seo-btn seo-btn-white" ${startAttrs}>Start your free check</a></div></section>
<p class="seo-strip">All prices exclude VAT · One project per account · 1 free freeze up to 6 months (read-only) · Project Check is an information service. Guidance only, not professional advice. Councils and any professionals you appoint charge their own fees.</p><footer class="seo-footer"><div class="seo-footer-in"><a class="seo-logo" href="/" data-route="home" aria-label="Project Check home"><img src="assets/project-check-banner-logo.png" width="1000" height="280" alt="Project Check — Know before you build."></a><nav class="seo-footer-nav" aria-label="Footer navigation"><a href="/" data-route="home">Home</a><a href="/pricing" data-route="pricing">Pricing</a><a href="/stage-2">Stage 2</a><a href="/contact" data-route="contact">Contact</a></nav><span class="seo-footer-copy">&copy; 2026 Project Check</span><span class="seo-footer-guid">Guidance only, not professional advice.</span></div></footer>
</div>`}
// Unknown routes: plain Page not found view with a link home (and no index signal for search engines, see setRobotsMeta).
function notFoundPage(){
app.innerHTML=`<div class="container"><div class="card notfound-view"><h1>Page not found</h1><p>We could not find that page.</p><button type="button" class="btn green" data-route="home">Go to the home page</button></div></div>`}
// Search engines: only the public pages may be indexed. Every other route (questions, reports, quotes, sign-in, drafts, unknown) gets noindex.
// The app uses hash routes, so robots.txt cannot block them; this meta is set each time a route shows.
const INDEXABLE_ROUTES=new Set(['home','pricing']);
// Per-route title and meta description (SEO file, 12 Dec 2026). Set each time a route shows; only home and pricing are indexed.
const SITE_TITLE_SUFFIX=' | Project Check';
const ROUTE_META={
home:['Prefabricated and industrial building risks','Independent guidance on the risks of your prefabricated or industrial building. Spot planning, hidden costs and site problems before you pick a quote.'],
pricing:['Pricing: free check, then £150/month ex VAT','Free Stage 1 check of your UK industrial building project, then Stage 2 at £150/month ex VAT. No contract. England, Wales, Scotland and Northern Ireland.'],
contact:['Contact','Contact Project Check about your prefabricated or industrial building project and the risks to check first.'],
signin:['Sign in','Sign in to Project Check to open your projects and carry on your prefabricated or industrial building risk check.'],
create:['Create account','Create a Project Check account to start your free Stage 1 check of your prefabricated or industrial building project.'],
dashboard:['My Projects','Your Project Check projects: open a saved project, check its progress and carry on your building risk check.'],
createProject:['Create project','Start a new Project Check project by adding your building use, building type and proposed site address.'],
stage1Workspace:['Project overview','Your Project Check project overview: review your saved building details, add drawings and carry on your Stage 1 check.'],
project:['Project workspace','Your Project Check project workspace: saved project details, documents and progress through your building risk check.'],
projectSettings:['Edit project details','Edit the saved details of your Project Check project, including building use, type, size and site address.'],
projectDocuments:['Project documents','Upload drawings and supporting documents for your Project Check project and keep them together in one place.'],
yourProject:['Your project','Answer a few plain questions about your building and site for your free Stage 1 Project Check. Choose Not sure if you do not know.'],
siteLayout:['Site Layout','Position your building on your site and draw your site boundary for your Stage 1 Project Check.'],
buildingLayout:['Building Design','Building Design for your Project Check project: check the building layout and doors for your site.'],
stage1Confirm:['Project Summary','Check your answers and building sizes before your free Stage 1 Project Check report is prepared.'],
stage1:['Stage 1 questions','Stage 1 of your Project Check: answer questions about your building and site so the risks can be named.'],
stage1Summary:['Stage 1 Free Report','Your free Stage 1 Project Check report, naming the risks, missing information and items that need professional support for your building project.'],
stage2:['Stage 2 guidance','Stage 2 of your Project Check: guidance on your building project, available once Stage 1 is complete.'],
stage2Summary:['Stage 2 summary','Your Stage 2 Project Check summary, bringing your project guidance together once Stage 1 is complete.'],
stage2Report:['Stage 2 report','Your Stage 2 Project Check report: each risk with what to do about it, your answers, your documents and your project team.'],
quotationSummary:['Stage 2 design summary','Your Stage 2 design summary for your Project Check project, used when comparing quotations.'],
doors:['Doors and drawing review','Review the preliminary drawing for your Project Check project and reposition, add or remove doors.'],
quotes:['Quotations','Add supplier quotations to your Project Check project and compare price, lead time and what is included.'],
profile:['Profile overview','Your Project Check profile: view your registration and company details.'],
profileEdit:['Edit profile','Update your Project Check profile and company details.'],
terms:['Business Terms & Conditions (draft)','The draft business terms and conditions for using Project Check.'],
privacy:['Privacy Policy','How Project Check handles your personal information.']
};
const NOT_FOUND_META=['Page not found','Page not found.'];
const SITE_ORIGIN='https://www.projectcheck.co.uk';
// The static pricing.html names this address as its canonical; keep the app in step with it.
const PRICING_CANONICAL='https://www.projectcheck.co.uk/pricing';
const HOME_FAQ=[
["Can a prefabricated building go on my existing yard?","Prefabricated steel and aluminium buildings, extensions and canopies bolt to the surface, so they can often sit on a suitable existing base, such as a yard, lorry park or loading bay. That only works if the base suits the building."],
["What are the hidden costs of a prefabricated building?","You get a supplier quote and you're told to buy. Months later, the extra work turns up. Hidden costs can include your planning, your base, your fire risks, power, water and drains, your design and your duties as the client. Project Check shows which of these apply to your site."],
["How much can hidden costs add to a prefabricated building project?","In our experience, these can add up to 30% to the combined cost of the building and its base, and hold a project up for six months."],
["How quickly can a prefabricated building go up?","Prefabricated buildings can often go up in weeks rather than months. Getting the site ready is often what takes longer."],
["Do temporary or prefabricated buildings need planning permission?","Temporary and semi-permanent buildings still usually need planning permission and a yearly maintenance check."],
["What does the free Stage 1 check show?","Describe your project and site. Project Check shows the problems, the missing information and the items that need professional support."]
];
function faqJsonLd(){return JSON.stringify({"@context":"https://schema.org","@type":"FAQPage",mainEntity:HOME_FAQ.map(([q,a])=>({"@type":"Question",name:q,acceptedAnswer:{"@type":"Answer",text:a}}))})}
function setRouteMeta(route,known){
const m=known?(ROUTE_META[route]||NOT_FOUND_META):NOT_FOUND_META;
const title=m[0]+SITE_TITLE_SUFFIX;
document.title=title;
const put=(selector,make,value)=>{let tag=document.querySelector(selector);if(!tag){tag=document.createElement('meta');make(tag);document.head.appendChild(tag)}tag.content=value};
put('meta[name="description"]',t=>{t.name='description'},m[1]);
put('meta[property="og:title"]',t=>{t.setAttribute('property','og:title')},title);
put('meta[property="og:description"]',t=>{t.setAttribute('property','og:description')},m[1]);
put('meta[name="twitter:title"]',t=>{t.name='twitter:title'},title);
put('meta[name="twitter:description"]',t=>{t.name='twitter:description'},m[1]);
if(known&&INDEXABLE_ROUTES.has(route)){put('meta[property="og:url"]',t=>{t.setAttribute('property','og:url')},route==='pricing'?PRICING_CANONICAL:SITE_ORIGIN+'/');put('meta[property="og:image"]',t=>{t.setAttribute('property','og:image')},SITE_ORIGIN+'/assets/project-check-logo.png')}
const canonical=document.querySelector('link[rel="canonical"]');
if(canonical&&known&&INDEXABLE_ROUTES.has(route))canonical.href=route==='pricing'?PRICING_CANONICAL:SITE_ORIGIN+'/';
let faq=document.querySelector('#faqJsonLd');
if(route==='home'&&known){if(!faq){faq=document.createElement('script');faq.type='application/ld+json';faq.id='faqJsonLd';document.head.appendChild(faq)}faq.textContent=faqJsonLd()}
else if(faq)faq.remove()}
function setRobotsMeta(route,known){
let tag=document.querySelector('meta[name="robots"]');
if(INDEXABLE_ROUTES.has(route)&&known){if(tag)tag.remove();return}
if(!tag){tag=document.createElement('meta');tag.name='robots';document.head.appendChild(tag)}
tag.content='noindex, nofollow'}
function render(){
if(STATIC_STAGE2){document.body.dataset.reviewShell='true';syncAuth();return}
// A deep link such as /pricing or /stage2Summary/<id> opens the same page as the hash route (the host serves the app for these paths).
if(!location.hash&&location.pathname&&location.pathname!=='/'&&!/^\/pricing\/?$/.test(location.pathname)){const deep=location.pathname.replace(/^\/+|\/+$/g,'');if(deep&&/^[A-Za-z0-9]+(\/[0-9a-f-]{36})?$/.test(deep)){try{history.replaceState(null,'','/#'+deep)}catch(e){}location.hash='#'+deep}}
syncAuth();let [r,id]=(location.hash.slice(1)||(/^\/pricing\/?$/.test(location.pathname)?'pricing':'home')).split('/');if(routeWaitsForSession(r,sessionRestoring)){app.replaceChildren();return}if(id&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))id=undefined;
// Pricing Back/Home Navigation Fix (2026-08-30) continued: exposes the
// current route on <body> so the mobile Home-nav-button exemption below
// (styles.css) can be scoped to ONLY the public pages that share this
// header without a signed-in state (pricing/terms/privacy) — NOT to
// dashboard/project/stage/etc. Those protected workflows must not be
// altered by this rule, and a first regression-suite run proved why:
// once signed in, #projectsBtn also becomes visible on mobile (inline
// style in syncAuth()), and Home + My Projects + Sign out together
// overflowed the 390-428px viewport. Scoping by data-page keeps Home
// visible only where it was actually requested.
document.body.dataset.page=r;
if(SITE_SHELL_ROUTES.has(r))document.body.dataset.reviewShell='true';else delete document.body.dataset.reviewShell;
if(r==='quotationSummary'&&id&&getP(id)&&window.PROJECT_CHECK_PLATFORM_CONFIG&&window.PROJECT_CHECK_PLATFORM_CONFIG.stage2Mode!=='open'){
  const cached=stage2AccessCached();
  if(!cached){
    const hashNow=location.hash;
    app.replaceChildren();
    stage2AccessCheck().then(()=>{if(location.hash===hashNow)render()});
    return;
  }
  if(!cached.result||stage2Blocked(cached.result)||cached.result.allowed!==true)return sendToUnlock(id);
}
if(['stage2','stage2Summary','stage2Report','quotes','doors'].includes(r)){
  const p=id&&getP(id);
  // 12 Dec 2026: the Stage 2 summary, questions and quotations open once Stage 1 is complete. Doors stay in Building Design.
  if(p&&!(p.stage1Complete&&r!=='doors'))return route('stage1Workspace',id);
  // Billing gate: when billing is on, a typed or bookmarked Stage 2 link cannot skip the plan check.
  if(p&&r!=='doors'){
    const cached=stage2AccessCached();
    if(!cached){
      const hashNow=location.hash;
      app.replaceChildren();
      stage2AccessCheck().then(()=>{if(location.hash===hashNow)render()});
      return;
    }
    if(stage2Blocked(cached.result))return sendToUnlock(id);
  }
}
if(r!=='stage1Summary')stage2PlanNoteFor='';
if(STAGE1_BOUNDARY_GATED_ROUTES.includes(r)&&id&&state.user){
  const p=getP(id);
  if(stage1BoundaryGateBlocks(p)){siteLayoutGateMessage=STAGE1_BOUNDARY_REQUIRED_MESSAGE;return route('siteLayout',id)}
}
let notFound=false;
switch(r){
case 'signin':authModal('signin',true);break;
case 'create':authModal('create',true);break;
case 'dashboard':dashboard(id);break;
case 'createProject':if(state.user&&!canCreateProject()){showProjectLimit(true);break;}projectBriefModal(undefined,false,true);break;
case 'profile':profile(id);break;
case 'profileEdit':profileEdit(id);break;
case 'project':project(id);break;
case 'projectSettings':projectSettings(id);break;
case 'projectDocuments':projectDocuments(id);break;
case 'stage1Workspace':stage1Workspace(id);break;
case 'stage1Confirm':stage1Confirm(id);break;
case 'siteLayout':siteLayout(id);break;
case 'buildingLayout':buildingLayout(id);break;
case 'stage1':stage1(id);break;
case 'yourProject':yourProject(id);break;
case 'stage1Summary':stage1Summary(id);break;
case 'stage2':stage2(id);break;
case 'stage2Summary':stage2Summary(id);break;
case 'stage2Report':stage2Report(id);break;
case 'quotes':quotes(id);break;
case 'quotationSummary':quotationSummary(id);break;
case 'doors':doorReview(id);break;
case 'evidenceLedger':if(state.user&&state.user.isCeo)evidenceLedgerPage(id);else{notFound=true;notFoundPage()}break;
case 'terms':termsPage();break;
case 'privacy':privacyPage();break;
case 'contact':contactPage();break;
case 'pricing':pricingPage();break;
case 'home':home(id);break;
default:notFound=true;notFoundPage()
}
setRobotsMeta(r,!notFound);setRouteMeta(r,!notFound);
const sharedFooter=document.querySelector('.sitefooter');
if(sharedFooter)sharedFooter.hidden=!!app.querySelector('.home-footer,.seo-footer');
document.querySelectorAll(':is(.home-footer nav,.sitefooter-primary) button:is([data-route="signin"],[data-route="dashboard"])').forEach(button=>{button.dataset.route=state.user?'dashboard':'signin';button.textContent=state.user?'My Projects':'Sign in'});
// Pricing/Navigation Model Fix (2026-08-30): render() previously left the
// scroll position exactly where it was on the PREVIOUS page/route. A
// customer scrolled down on Pricing (or Terms/Privacy, which share this
// same persistent header) who then navigated Home landed on the correct
// new page content, but the viewport stayed scrolled to the same pixel
// offset — often showing a lower section of the new page, or nothing
// recognisable at all, which looked exactly like "clicking Home did
// nothing" even though the route/DOM had genuinely changed (confirmed by
// reproducing: scrollY stayed at 2000 across a Pricing -> Home
// navigation). render() is the single place every route lands (in-app
// nav clicks via route(), browser back/forward and manual hash edits via
// the hashchange listener, and first load) — scrolling to top here once
// fixes it everywhere without touching the Stage 1 in-page
// question-to-question flow, which calls stage1(id) directly and never
// goes through render() for its own internal steps.
window.scrollTo(0,0);
stage1FocusPendingQuestion(r,id)}
window.route=route;window.refreshSiteChecks=refreshSiteChecks;window.startStage2=startStage2;window.unlockStage2=unlockStage2;window.stage1SummaryDoorSelect=stage1SummaryDoorSelect;window.quotationSummary=quotationSummary;window.authModal=authModal;window.newProject=newProject;window.uploadDrawings=uploadDrawings;window.moveStage1=moveStage1;window.saveStage1=saveStage1;window.confirmStage1Evidence=confirmStage1Evidence;window.correctStage1Evidence=correctStage1Evidence;window.moveStage2=moveStage2;window.saveStage2=saveStage2;window.addQuote=addQuote;window.requestThreeSuppliers=requestThreeSuppliers;window.downloadReport=downloadReport;window.confirmBudgetQuotes=confirmBudgetQuotes;
window.doorReview=doorReview;window.selectDoor=selectDoor;window.moveDoor=moveDoor;window.changeDoorWall=changeDoorWall;window.addDoor=addDoor;window.removeDoor=removeDoor;window.confirmDoors=confirmDoors;
async function initializeStage1Review(){
  try {
    const response=await fetch('/api/stage1-review',{cache:'no-store',credentials:'omit'});
    if(!response.ok)throw new Error('Review is unavailable on this deployment.');
    const {user,project}=await response.json();
    if(!user?.id||!project?.id||project.owner!==user.id)throw new Error('Review fixture is unavailable.');
    let saved;
    try {saved=JSON.parse(sessionStorage.getItem(STAGE1_REVIEW_KEY));} catch {}
    const savedProjects=saved?.user?.id===user.id&&Array.isArray(saved.projects)
      ?saved.projects.filter(entry=>entry.owner===user.id):[];
    state={...defaultState,user,users:[user],projects:savedProjects.length?savedProjects:[project]};
    if(!location.hash)history.replaceState(null,'','#stage1Workspace/'+state.projects[0].id);
    render();
    if(location.hash==='#stage1Workspace/'+project.id)openSiteDrawer();
  } catch(error) {
    app.textContent=error.message;
  }
}
window.addEventListener('hashchange',()=>{if(!stage1ReviewRequested||state.user)render()});
// The Stage 1 answer checks read regs-checker/rules.json; if the report was drawn before it loaded, draw it again.
if(typeof loadRegsRules==='function')loadRegsRules().then(rules=>{if(rules&&/^stage1Summary\//.test(location.hash.slice(1)))render()});
if(stage1ReviewRequested)initializeStage1Review();
else {
  render();
  // A recovery link (?recovery=1 or type=recovery in the hash) always opens the "Choose a new password" form.
  if(window.ProjectCheckPlatform?.enabled?window.ProjectCheckPlatform.isRecovering?.():new URLSearchParams(location.search).get('recovery')==='1')setTimeout(openPasswordReset,0);
}

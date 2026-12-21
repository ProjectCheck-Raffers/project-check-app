/* Project Check – upload instructions, accepted formats and the Stage 2 "Useful uploads for your missing information" panel.
   Works in the browser (window.UploadGuidance) and in Node tests (module.exports).
   Pure functions only: nothing here reads the page, the network or storage.
   Stage 1 uses renderUploadTips() only. Stage 2 adds renderStage2Panel(). */
(function(root,factory){
 const api=factory(root);
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.UploadGuidance=api;
})(typeof window!=='undefined'?window:(typeof globalThis!=='undefined'?globalThis:this),function(){
'use strict';

const SAVE_AS_PDF='<strong>Save as PDF</strong>, not <strong>Print to PDF</strong>';
const TIPS={
 general:{
  accepted:'PDF, Word (<code>.docx</code>, <code>.doc</code>, <code>.rtf</code>), DWG, JPG and PNG — up to 25 MB per file (photos auto-compress under 2 MB).',
  best:'The <strong>original digital PDF</strong> from your supplier, surveyor or council (if saving from Word or Excel, use '+SAVE_AS_PDF+'). For Excel, DXF, iPhone HEIC photos or ZIP folders, export as PDF/JPG or unzip first.',
  scans:"Upload them anyway — they're saved to your project, and anything that can't be read automatically stays marked <strong>Need info</strong> so nothing gets guessed."
 },
 quotation:{
  accepted:'PDF or Word (<code>.docx</code>, <code>.doc</code>, <code>.rtf</code>) — up to 25 MB per file.',
  best:'The <strong>original digital PDF</strong> from your supplier (if saving from Word or Excel, use '+SAVE_AS_PDF+'). For Excel or ZIP folders, export as PDF or unzip first.',
  scans:"If you only have a scanned PDF, upload it anyway — it's saved to your project, and anything that can't be read automatically stays marked <strong>Need info</strong> so nothing gets guessed."
 }
};

function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])}
function plain(html){return String(html).replace(/<[^>]+>/g,'')}

// options: {quotation:boolean, className:string}
function renderUploadTips(options){
 const o=options||{},t=o.quotation?TIPS.quotation:TIPS.general;
 return '<div class="upload-guide'+(o.quotation?' upload-guide-quote':'')+(o.className?' '+esc(o.className):'')+'">'
  +'<p class="upload-guide-row"><span class="upload-guide-label">Accepted</span><span class="upload-guide-text">'+t.accepted+'</span></p>'
  +'<p class="upload-guide-row"><span class="upload-guide-label">Best file to upload</span><span class="upload-guide-text">'+t.best+'</span></p>'
  +'<p class="upload-guide-row"><span class="upload-guide-label">Scans &amp; photos</span><span class="upload-guide-text">'+t.scans+'</span></p>'
  +'</div>';
}
function uploadTipsText(options){
 const t=options&&options.quotation?TIPS.quotation:TIPS.general;
 return {accepted:plain(t.accepted),best:plain(t.best),scans:plain(t.scans)};
}

/* ---------- Reading the project ---------- */
function obj(v){return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}
// First non-empty answer for a key from the places the app keeps answers.
function pick(project,keys){
 const p=obj(project),places=[obj(p.facts),obj(p.yourProject),obj(p.stage2),p];
 for(const key of keys)for(const place of places){
  const v=place[key];
  if(v!==undefined&&v!==null&&String(v).trim()!==''&&typeof v!=='object')return String(v).trim();
 }
 return '';
}
const lc=v=>String(v||'').toLowerCase();
const yes=v=>/^yes\b/i.test(String(v||'').trim());
const no=v=>/^no\b/i.test(String(v||'').trim());

function evidenceList(project){
 const e=obj(project).evidence;
 return Array.isArray(e)?e.filter(x=>x&&typeof x==='object'):[];
}
function evidenceText(e){return lc([e.name,e.documentType,e.uploadFor,e.discipline,e.planningDocumentType].filter(Boolean).join(' '))}
function alreadyHave(project){
 const p=obj(project),a=obj(p.facts).alreadyHave||obj(p.yourProject).alreadyHave||p.alreadyHave;
 return Array.isArray(a)?a.map(String):[];
}
function hasEvidence(project,slots,re){
 const have=alreadyHave(project);
 if(slots&&slots.some(s=>have.includes(s)))return true;
 return evidenceList(project).some(e=>(slots&&slots.includes(e.uploadFor))||(re&&re.test(evidenceText(e))));
}

function detectNation(project,options){
 const p=obj(project),o=obj(options);
 const rc=obj(obj(p.backgroundChecks).regsChecker);
 const raw=o.nation||p.nation||p.country||pick(p,['nation','country','regsNation'])||rc.nation||'';
 const n=lc(raw);
 if(/scot/.test(n))return 'Scotland';
 if(/northern|\bni\b/.test(n))return 'Northern Ireland';
 if(/wales|welsh/.test(n))return 'Wales';
 if(/england/.test(n))return 'England';
 const post=String(p.postcode||'').trim().toUpperCase();
 if(/^BT\d/.test(post))return 'Northern Ireland';
 if(/^(AB|DD|DG|EH|FK|G|HS|IV|KA|KW|KY|ML|PA|PH|TD|ZE)\d/.test(post))return 'Scotland';
 return '';
}

function baseState(project){
 const base=lc(pick(project,['base','siteSurface','surface'])),below=lc(pick(project,['beneathSurface']));
 const newBase=/new base/.test(below);
 const unconfirmed=!base&&!below||/not sure|unknown|mixed|uncertain/.test(base)||/unknown|mixed|uncertain/.test(below)||/soil|grass|made ground|natural ground/.test(base);
 const existing=!newBase&&(/slab|tarmac|asphalt|hardcore|stone|hardstanding|yard|lorry|concrete|existing building|mixed/.test(base)||/existing concrete slab|hardcore/.test(below));
 return {existing,newBase:newBase||unconfirmed||/soil|grass/.test(base)};
}
function existingPre2000(project){
 const p=obj(project),eb=p.existingBuilding,o=obj(eb);
 const flag=v=>v===true||/^(yes|true)$/i.test(String(v||'').trim())||/pre-?2000|before 2000/i.test(String(v||''));
 if(flag(o.pre2000)||flag(o.preYear2000)||flag(o.age)||flag(pick(p,['existingBuildingPre2000','existingBuildingAge','asbestosRisk'])))return true;
 const year=Number(o.builtYear||o.yearBuilt||o.year||pick(p,['existingBuildingYear','existingBuildingBuilt','yearBuilt']));
 if(Number.isFinite(year)&&year>1000&&year<2000)return true;
 if(typeof eb==='string'&&flag(eb))return true;
 return false;
}

/* ---------- Stage 2 guidance ---------- */
function item(id,title,detail,professional){return {id,title,detail,professional:!!professional}}

// Returns {nation, groups:[{id,title,intro,items:[{id,title,detail,professional}]}], covered:[title], missingCount}.
function buildStage2Guidance(project,options){
 const p=obj(project),nation=detectNation(p,options),base=baseState(p),groups=[],covered=[];
 const add=(id,title,intro,candidates)=>{
  const items=[];
  for(const [it,isCovered] of candidates){if(isCovered)covered.push(it.title);else items.push(it)}
  if(items.length)groups.push({id,title,intro:intro||'',items});
 };
 const topoDone=yes(pick(p,['topo']))||hasEvidence(p,null,/topo|level survey|laser|lidar|measured survey/);
 const baseDrawings=hasEvidence(p,['civils'],/slab|foundation|civil|hardstanding|base drawing|yard drawing/);
 const ground=lc(pick(p,['groundTesting']));
 const coreDone=/core|slab test|more than one/.test(ground)||hasEvidence(p,null,/\bcore\b|core sample|slab (check|test|investigation)/);
 const soilDone=/ground investigation|trial pit|more than one/.test(ground)||hasEvidence(p,null,/ground investigation|soil|geotech|trial pit|borehole/);
 const foundationDone=hasEvidence(p,null,/foundation design|foundation drawing|pad foundation|base design/);

 if(base.existing&&!baseDrawings){
  add('existing-base','Existing base with no drawings','Your yard, slab or hardstanding is being reused and its drawings are not uploaded yet.',[
   [item('topo-existing','Topo or laser survey','Yard levels, falls to drains and steel column lengths.',true),topoDone],
   [item('slab-check','Slab check / core samples','Shows what the existing slab or surface is made of and how thick it is.',true),coreDone]
  ]);
 }
 if(base.newBase){
  add('new-base','New base / foundations',"The base type isn't confirmed or a new base is needed.",[
   [item('soil-samples','Soil samples / ground investigation','Tells the designer what the ground can carry.',true),soilDone],
   [item('topo-new','Topo or laser survey','Site levels and falls for the new base and drainage.',true),topoDone],
   [item('foundation-design','Foundation design','A designed base for the building loads.',true),foundationDone]
  ]);
 }

 const servicesDone=yes(pick(p,['serviceInfo']))||hasEvidence(p,['serviceDrawings'],/utilit|underground service|service drawing|service survey|statutory|power line/);
 const photosDone=hasEvidence(p,['sitePhotos'],/site photo|\.(jpe?g|png)$/);
 const pdpcDone=hasEvidence(p,null,/construction phase|principal designer|principal contractor|appointment/);
 add('site-services','Site & services','',[
  [item('utility-drawings','Underground services / utility drawings','Shows pipes and cables under the building area.',false),servicesDone],
  [item('site-photos','Site photos','Boundaries, access and overhead power lines.',false),photosDone],
  [item('asbestos','Asbestos survey','For the existing building, which is flagged as built before 2000.',false),!existingPre2000(p)||hasEvidence(p,null,/asbestos/)],
  [item('pd-pc','Principal designer and principal contractor appointments, plus construction phase plan','Upload these once they are in place.',false),pdpcDone]
 ].filter(c=>c[0].id!=='asbestos'||existingPre2000(p)));

 const decisionDone=hasEvidence(p,['planningDecisionNotice','planningDecision'],/decision notice|planning (permission|decision)|refusal|discharge/);
 const planDrawingsDone=hasEvidence(p,['planningDrawings'],/elevation|site plan|approved (site|drawing)|planning drawing/);
 const preAppDone=hasEvidence(p,null,/pre-?app|lawful development|\bldc\b/);
 add('planning','Planning','',[
  [item('decision-notice','Full council decision notice','All pages and conditions, plus any refusal or conditions discharge letter.',false),decisionDone],
  [item('approved-drawings','Approved site/elevation drawings','The drawings the decision refers to.',false),planDrawingsDone],
  [item('pre-app-ldc','Pre-application advice letter or Lawful Development Certificate','If you have one.',false),preAppDone]
 ]);

 const bcName=nation==='Scotland'?'Scottish building warrant':'Building Control approval';
 const bcDone=hasEvidence(p,['buildingControl'],/building control|building warrant|commencement|building standards/);
 const fireDone=yes(pick(p,['fireStrategy']))||hasEvidence(p,null,/fire strateg|fire design|fire safety/);
 const mezz=no(pick(p,['mezzanine']))?'Internal layout drawing':'Internal layout / mezzanine drawing';
 const layoutDone=hasEvidence(p,null,/layout|mezzanine|floor plan/);
 const supplierDone=hasEvidence(p,['buildingQuote'],/supplier drawing|dimensioned|door position|cladding/);
 const regions={
  '':'England and Wales: Building Control approval. Scotland: building warrant. Northern Ireland: Building Control approval from the council.',
  'England':'England: Building Control approval, from the council or a registered approver.',
  'Wales':'Wales: Building Control approval, from the council or a registered approver.',
  'Scotland':'Scotland: a building warrant from the council building standards service, plus the commencement notice.',
  'Northern Ireland':'Northern Ireland: Building Control approval from the council, before work starts.'
 };
 add('building-control',nation==='Scotland'?'Building Standards & specs':'Building Control & specs',regions[nation]||regions[''],[
  [item('bc-approval',bcName+(nation==='Scotland'?' (plus commencement notice)':' (plus commencement notice where it applies)'),'Your approval, warrant or application, with any conditions.',true),bcDone],
  [item('fire-strategy','Fire strategy','Escape routes, compartment walls and fire separation.',false),fireDone],
  [item('layout',mezz,'Where walls, rooms and any upper floor sit.',false),layoutDone],
  [item('supplier-drawings','Dimensioned supplier drawings/quotes','Door positions and cladding fire ratings.',false),supplierDone]
 ]);

 const missingCount=groups.reduce((n,g)=>n+g.items.length,0);
 return {nation,groups,covered,missingCount};
}

function renderStage2Panel(project,options){
 const g=buildStage2Guidance(project,options);
 let html='<section class="stage2-uploads-panel" aria-labelledby="s2UsefulUploadsH"><h3 id="s2UsefulUploadsH">Useful uploads for your missing information</h3>';
 if(!g.groups.length){
  html+='<p class="meta">Nothing more to add right now. Your uploads cover the items we look for.</p>';
 }else{
  html+='<p class="meta">Based on your answers and what is uploaded so far. Items marked <span class="s2up-badge">Get professional support</span> are usually produced by a suitable professional.</p>';
  for(const grp of g.groups){
   html+='<div class="s2up-group"><h4>'+esc(grp.title)+'</h4>'+(grp.intro?'<p class="meta s2up-intro">'+esc(grp.intro)+'</p>':'')+'<ul class="s2up-list">';
   for(const it of grp.items){
    html+='<li class="s2up-item"><div class="s2up-name"><strong>'+esc(it.title)+'</strong>'+(it.professional?' <span class="s2up-badge">Get professional support</span>':'')+'</div>'+(it.detail?'<p class="meta">'+esc(it.detail)+'</p>':'')+'</li>';
   }
   html+='</ul></div>';
  }
 }
 if(g.covered.length)html+='<p class="meta s2up-covered">Already covered: '+g.covered.map(esc).join(', ')+'.</p>';
 return html+'</section>';
}

return {TIPS,uploadTipsText,renderUploadTips,buildStage2Guidance,renderStage2Panel,detectNation};
});

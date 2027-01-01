/*
 * Drawing reading. Reading may run at upload time in Stage 1 or Stage 2, but the figures panel is shown on Stage 2 pages only. Only runs when the platform config says uploadReading is true.
 *
 * Every uploaded PDF, PNG, JPG or DWG is read once. The result is stored on the upload as entry.drawingReading and
 * shown in a "From your drawings" panel next to the client's own saved answers. A reading only cross-checks: it never
 * writes into, fills in or changes any answer.
 *
 * Pure functions (merge, compare, markup) are at the top so they can be tested without a browser;
 * the browser part (rendering pages, calling /api/upload-reading and /api/drawing-dwg) follows.
 */
(function(root){
'use strict';
const MAX_PAGES=8,LONG_SIDE=2000,MAX_DATA_URL=3.5*1024*1024,PARALLEL=3;
const FACT_ORDER=['buildingWidth','buildingLength','eavesHeight','ridgeHeight','roofPitch'];
const LABELS={buildingWidth:'Building width',buildingLength:'Building length',eavesHeight:'Eaves height',ridgeHeight:'Ridge height',roofPitch:'Roof pitch',doors:'Doors'};
const RANK={high:3,medium:2,low:1};
const DOOR_NAMES={'roller shutter':'Roller shutter','personnel':'Personnel door','fire exit':'Fire exit','sectional':'Sectional door','other':'Door'};
const MSG_READING='Reading your drawing…';
const MSG_FAILED='Drawing could not be read — need info. Please upload a PDF with dimensions.';
const MSG_FAILED_DWG='It can be downloaded and opened in CAD software.';
const MSG_NOTHING='We didn’t find building sizes on this file — need info. Please upload a PDF with dimensions.';
const MSG_TEXT_UNREAD='This file is saved with your project, but its text could not be read automatically.';
const MSG_INTRO='We read these figures from your drawings. Your answers are not changed.';

const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
const isNum=v=>typeof v==='number'&&Number.isFinite(v);
const pos=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:null};

// ---- tolerances --------------------------------------------------------------------------------------------------------------
function lengthsMatch(a,b){return Math.abs(a-b)<=0.1||Math.abs(a-b)<=0.01*Math.max(Math.abs(a),Math.abs(b))}
function pitchMatches(a,b){return Math.abs(a-b)<=1}
function sizesMatch(a,b){return Math.abs(a-b)<=0.1}

// ---- merge the per-page results of one file into one record --------------------------------------------------------------------
// pageResults: [{page:number|'DWG'|null, result:{facts,doors,titleBlock,revision,elevationsShown,isDrawing,...}}]
function sameFactValue(key,a,b){return key==='roofPitch'?pitchMatches(a,b):lengthsMatch(a,b)}
function mergePages(file,pageResults){
  const facts=[],byKey={};
  FACT_ORDER.forEach(k=>{byKey[k]=[]});
  pageResults.forEach(pr=>{
    const f=pr&&pr.result&&pr.result.facts||{};
    FACT_ORDER.forEach(k=>{
      const x=f[k];
      if(x&&x.status==='shown'&&isNum(x.value)){byKey[k].push({key:k,label:LABELS[k],value:x.value,unit:x.unit||(k==='roofPitch'?'deg':'m'),text:x.text||'',confidence:RANK[x.confidence]?x.confidence:'low',source:{file,page:pr.page==null?null:pr.page}})}
    });
  });
  FACT_ORDER.forEach(k=>{
    const rows=byKey[k];if(!rows.length)return;
    let best=rows[0];rows.forEach(r=>{if(RANK[r.confidence]>RANK[best.confidence])best=r});
    const kept=[best];
    // Two pages that disagree with high confidence: keep both rows so the client sees the conflict.
    if(best.confidence==='high')rows.forEach(r=>{if(r!==best&&r.confidence==='high'&&!kept.some(o=>sameFactValue(k,o.value,r.value)))kept.push(r)});
    facts.push(...kept);
  });
  const doors=[],seen=new Set();
  pageResults.forEach(pr=>{
    ((pr&&pr.result&&pr.result.doors)||[]).forEach(d=>{
      const id=JSON.stringify([d.type,d.width,d.height,d.elevation]);
      if(seen.has(id))return;seen.add(id);
      doors.push({type:d.type,width:d.width,height:d.height,elevation:d.elevation||'',position:d.position||'',confidence:RANK[d.confidence]?d.confidence:'low',source:{file,page:pr.page==null?null:pr.page}});
    });
  });
  const titleBlock={drawingNumber:'',title:'',scale:''};let revision='';const elevations=[];
  pageResults.forEach(pr=>{
    const r=pr&&pr.result||{},tb=r.titleBlock||{};
    Object.keys(titleBlock).forEach(k=>{if(!titleBlock[k]&&tb[k])titleBlock[k]=tb[k]});
    if(!revision&&r.revision)revision=r.revision;
    (r.elevationsShown||[]).forEach(e=>{if(e&&!elevations.includes(e))elevations.push(e)});
  });
  return {facts,doors,titleBlock,revision,elevationsShown:elevations};
}
function buildRecord(file,pageResults,opts){
  const dwg=Boolean(opts&&opts.dwg);
  const good=pageResults.filter(Boolean);
  if(!good.length)return {status:'failed',kind:dwg?'dwg':'drawing',facts:[],doors:[]};
  const rec=mergePages(file,good);
  return {status:(rec.facts.length||rec.doors.length)?'done':'nothing',kind:dwg?'dwg':'drawing',...rec};
}

// ---- the client's own saved answers (read only) ---------------------------------------------------------------------------------
// Width, length and eaves height live in project.facts (width = clear span / width, height = eaves height); roof pitch in
// project.facts.roofPitch; ridge height is worked out from those three the same way the app does; doors are the saved
// Building Design doors (project.geometry.doors) plus any confirmed fire exits.
function clientAnswers(p){
  const f=(p&&p.facts)||{};
  const width=pos(f.width),length=pos(f.length),eaves=pos(f.height),pitch=Number(f.roofPitch);
  const pitchOk=Number.isFinite(pitch)&&pitch>0?pitch:null;
  const ridge=width&&eaves&&pitchOk!==null?eaves+(width/2)*Math.tan(pitchOk*Math.PI/180):null;
  let doors=null;
  const g=p&&p.geometry&&Array.isArray(p.geometry.doors)?p.geometry.doors.filter(d=>d&&d.type!=='window'):null;
  if(g&&g.length){
    doors=g.map(d=>({width:pos(d.width),height:pos(d.height)}));
    let checks=p.backgroundChecks;
    // Recalculate stale results on a copy: this panel only reads the client's saved answers.
    if(typeof pcBackgroundChecksFor==='function'&&typeof pcFireExitDesignConfirmed==='function'&&pcFireExitDesignConfirmed(p))checks=pcBackgroundChecksFor(JSON.parse(JSON.stringify(p)));
    const fires=p.buildingDesign&&p.buildingDesign.status==='confirmed'&&checks&&checks.fireExits&&Array.isArray(checks.fireExits.doors)?checks.fireExits.doors:[];
    fires.forEach(d=>{if(d)doors.push({width:pos(d.width),height:pos(d.height)})});
  }
  return {buildingWidth:width,buildingLength:length,eavesHeight:eaves,ridgeHeight:ridge,roofPitch:pitchOk,doors};
}
// 'matches' | 'check'. No answer saved: "check" (the client has no figure of their own to match yet).
function compareFact(key,read,answer){
  if(!isNum(read)||!isNum(answer))return 'check';
  return (key==='roofPitch'?pitchMatches(read,answer):lengthsMatch(read,answer))?'matches':'check';
}
function compareDoors(readDoors,answerDoors){
  if(!Array.isArray(answerDoors)||!answerDoors.length||!Array.isArray(readDoors)||readDoors.length!==answerDoors.length)return 'check';
  const key=d=>[d.width,d.height];
  if(readDoors.some(d=>!isNum(d.width)||!isNum(d.height))||answerDoors.some(d=>!isNum(d.width)||!isNum(d.height)))return 'check';
  const a=[...readDoors].map(key).sort((x,y)=>x[0]-y[0]||x[1]-y[1]),b=[...answerDoors].map(key).sort((x,y)=>x[0]-y[0]||x[1]-y[1]);
  return a.every((d,i)=>sizesMatch(d[0],b[i][0])&&sizesMatch(d[1],b[i][1]))?'matches':'check';
}


// ---- plain words for a stored file (never internal codes) ---------------------------------------------------------------------
const isDwgName=n=>/\.dwg$/i.test(n||'');
function plainTypeName(t){
  const w=String(t||'').replace(/_/g,' ').trim().toLowerCase();
  if(!w||w==='other project evidence')return 'Project document';
  return w.charAt(0).toUpperCase()+w.slice(1);
}
// The one line shown under an uploaded file on the Stage 2 summary.
function plainFileStatus(entry){
  const e=entry||{},dr=e.drawingReading,ex=e.extractionStatus,name=e.name||'';
  if(dr&&dr.status==='done')return isDwgName(name)?'Drawing read — the figures are in “From your drawings”.':'Drawing read.';
  if(dr&&dr.status==='nothing')return MSG_NOTHING;
  if(isDwgName(name))return MSG_FAILED+' '+MSG_FAILED_DWG;
  if(dr&&dr.status==='failed')return MSG_FAILED;
  if(ex==='EXTRACTED'||ex==='PARTIAL'||ex==='READ')return plainTypeName(e.documentType)+' — read.';
  if(/\.(doc|docx|rtf)$/i.test(name))return MSG_TEXT_UNREAD;
  if(/\.pdf$/i.test(name)&&(ex==='OCR_REQUIRED'||ex==='EXTRACTION_FAILED'))return MSG_FAILED;
  return MSG_TEXT_UNREAD;
}
// True when an uploaded drawing could not be read, so it was never compared with the client's answers.
function hasUnreadDrawings(p){
  return ((p&&p.evidence)||[]).some(e=>{
    if(!e||e.stage==='Quotation')return false;
    const dr=e.drawingReading,name=e.name||'';
    if(dr)return dr.status==='failed'||dr.status==='nothing';
    if(isDwgName(name))return true;
    return /\.pdf$/i.test(name)&&(e.extractionStatus==='OCR_REQUIRED'||e.extractionStatus==='EXTRACTION_FAILED');
  });
}

// ---- markup -------------------------------------------------------------------------------------------------------------------
const fmtValue=(v,unit)=>(Math.round(v*100)/100)+(unit==='deg'?'°':' m');
const sourceText=s=>s.file+(s.page==null?'':s.page==='DWG'?', DWG':', page '+s.page);
function doorLine(d){
  const size=isNum(d.width)&&isNum(d.height)?`${d.width} × ${d.height} m`:isNum(d.width)?`${d.width} m wide`:isNum(d.height)?`${d.height} m high`:'size not shown';
  return [DOOR_NAMES[d.type]||'Door',size,d.elevation,d.position].filter(Boolean).join(' · ');
}
function resultCell(result,hard){
  const text=result==='matches'?'Matches':'Check this'+(hard?' (hard to read)':'');
  return `<span class="pill${result==='matches'&&!hard?'':' warn'}">${esc(text)}</span>`;
}
function row(label,drawing,answer,result,hard,source){
  return `<tr><td data-label="Figure"><strong>${esc(label)}</strong></td><td data-label="From your drawing">${drawing}</td><td data-label="Your answer">${answer}</td><td data-label="Result">${resultCell(result,hard)}</td><td data-label="Source">${source}</td></tr>`;
}
function fileMarkup(entry,answers,active){
  const rec=entry.drawingReading,name=esc(entry.name||'Upload');
  let body='',ids='';
  if(rec.status==='reading'&&active)body=`<p class="drawing-reading-status" role="status">${MSG_READING}</p>`;
  else if(rec.status==='reading'||rec.status==='failed')body=`<p class="drawing-reading-status">${MSG_FAILED}${rec.kind==='dwg'||/\.dwg$/i.test(entry.name||'')?' '+MSG_FAILED_DWG:''}</p>`;
  else if(rec.status==='nothing')body=`<p class="drawing-reading-status">${MSG_NOTHING}</p>`;
  else{
    const tb=rec.titleBlock||{},bits=[tb.drawingNumber&&'Drawing '+tb.drawingNumber,tb.title,tb.scale&&'Scale '+tb.scale,rec.revision&&'Revision '+rec.revision].filter(Boolean);
    if(bits.length)ids=`<p class="meta drawing-reading-ids">${bits.map(esc).join(' · ')}</p>`;
    const rows=[];
    (rec.facts||[]).slice().sort((a,b)=>FACT_ORDER.indexOf(a.key)-FACT_ORDER.indexOf(b.key)).forEach(r=>{
      const ans=answers[r.key],res=compareFact(r.key,r.value,ans),hard=r.confidence==='low';
      rows.push(row(r.label||LABELS[r.key],esc(fmtValue(r.value,r.unit)),ans===null||ans===undefined?'Not given yet':esc(fmtValue(ans,r.key==='roofPitch'?'deg':'m')),hard?'check':res,hard,esc(sourceText(r.source))));
    });
    if((rec.doors||[]).length){
      const hard=rec.doors.some(d=>d.confidence==='low'),res=compareDoors(rec.doors,answers.doors);
      const sources=[...new Set(rec.doors.map(d=>sourceText(d.source)))].join('; ');
      rows.push(row('Doors',`<ul class="drawing-reading-doors">${rec.doors.map(d=>`<li>${esc(doorLine(d))}</li>`).join('')}</ul>`,answers.doors&&answers.doors.length?`${answers.doors.length} door${answers.doors.length===1?'':'s'}`:'Not given yet',hard?'check':res,hard,esc(sources)));
    }
    body=`<table class="drawing-reading-table"><thead><tr><th scope="col">Figure</th><th scope="col">From your drawing</th><th scope="col">Your answer</th><th scope="col">Result</th><th scope="col">Source</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }
  return `<article class="drawing-reading-file"><p class="drawing-reading-name"><strong>${name}</strong></p>${ids}${body}</article>`;
}
// entries: project evidence entries; tag (optional) limits to uploads made from one upload slot.
function panelInner(p,tag,active){
  const entries=((p&&p.evidence)||[]).filter(e=>e&&e.drawingReading&&(!tag||e.uploadFor===tag));
  if(!entries.length)return '';
  const answers=clientAnswers(p);
  return `<div class="drawing-reading"><h3>From your drawings</h3><p class="meta">${MSG_INTRO}</p>${entries.map(e=>fileMarkup(e,answers,active?active.has(e):false)).join('')}</div>`;
}

const api={plainFileStatus,hasUnreadDrawings,mergePages,buildRecord,clientAnswers,compareFact,compareDoors,panelInner,fileMarkup,lengthsMatch,pitchMatches,MSG:{MSG_READING,MSG_FAILED,MSG_FAILED_DWG,MSG_NOTHING,MSG_INTRO,MSG_TEXT_UNREAD}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window==='undefined')return;

// ---- browser: reading ---------------------------------------------------------------------------------------------------------
const active=new Set();
const on=()=>Boolean((window.PROJECT_CHECK_PLATFORM_CONFIG||{}).uploadReading===true);
const readable=name=>/\.(pdf|png|jpe?g|dwg)$/i.test(name||'');

function encodeCanvas(source){
  let w=source.width,h=source.height,quality=0.85,c=source;
  for(let i=0;i<8;i++){
    const url=c.toDataURL('image/jpeg',quality);
    if(url.length<=MAX_DATA_URL)return url;
    w=Math.max(200,Math.round(w*0.8));h=Math.max(200,Math.round(h*0.8));quality=0.8;
    const next=document.createElement('canvas');next.width=w;next.height=h;
    const x=next.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(source,0,0,w,h);c=next;
  }
  return c.toDataURL('image/jpeg',0.7);
}
function drawn(source,w,h){
  const scale=Math.min(1,LONG_SIDE/Math.max(w,h)),c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(source,0,0,c.width,c.height);
  return encodeCanvas(c);
}
async function sendPage(token,name,page,dataUrl){
  try{
    const res=await fetch('/api/upload-reading',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({name,page,dataUrl}),signal:AbortSignal.timeout(65000)});
    if(!res.ok)return null;
    const json=await res.json();
    return json&&json.result?{page,result:json.result}:null;
  }catch(e){return null}
}
// Runs tasks (functions returning promises) with at most PARALLEL at a time, keeping their order.
async function pool(tasks){
  const out=new Array(tasks.length);let next=0;
  const worker=async()=>{while(next<tasks.length){const i=next++;try{out[i]=await tasks[i]()}catch(e){out[i]=null}}};
  await Promise.all(Array.from({length:Math.min(PARALLEL,tasks.length)},worker));
  return out;
}
async function readImagesAndPdfs(file,token){
  if(/\.pdf$/i.test(file.name||'')){
    if(!window.pdfjsLib)return [];
    const doc=await window.pdfjsLib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;
    const count=Math.min(doc.numPages,MAX_PAGES),tasks=[];
    for(let i=1;i<=count;i++)tasks.push(async()=>{
      const page=await doc.getPage(i),base=page.getViewport({scale:1}),scale=Math.min(4,LONG_SIDE/Math.max(base.width,base.height));
      const vp=page.getViewport({scale}),c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);
      const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
      await page.render({canvasContext:x,viewport:vp}).promise;
      return sendPage(token,file.name,i,encodeCanvas(c));
    });
    return pool(tasks);
  }
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
    return [await sendPage(token,file.name,null,drawn(img,img.naturalWidth,img.naturalHeight))];
  }finally{URL.revokeObjectURL(url)}
}
async function readDwg(entry,token){
  if(!entry.storagePath||!window.ProjectCheckPlatform||!ProjectCheckPlatform.storedFileSignedUrl)return [];
  const signedUrl=await ProjectCheckPlatform.storedFileSignedUrl(entry.storagePath,120);
  const res=await fetch('/api/drawing-dwg',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({name:entry.name,signedUrl}),signal:AbortSignal.timeout(130000)});
  if(!res.ok)return [];
  const json=await res.json();
  return json&&json.status==='done'&&json.result?[{page:'DWG',result:json.result}]:[];
}
function liveEntry(projectId,entry){
  const p=typeof getP==='function'?getP(projectId):null;
  if(!p||!Array.isArray(p.evidence))return null;
  return p.evidence.find(e=>e===entry)||p.evidence.find(e=>e&&e.name===entry.name&&e.at===entry.at)||null;
}
function refresh(projectId){
  if(typeof getP!=='function')return;
  const p=getP(projectId);if(!p)return;
  document.querySelectorAll('[data-drawing-panel]').forEach(host=>{if(host.dataset.drawingPanel===projectId)host.innerHTML=panelInner(p,host.dataset.drawingTag||'',active)});
}
// Reads one upload, once. Never touches the client's answers; stores the result on the upload and saves the project.
async function start(p,entry,file){
  if(!on()||!entry||!readable(entry.name)||entry.drawingReading||active.has(entry))return;
  active.add(entry);entry.drawingReading={status:'reading',readAt:new Date().toISOString(),facts:[],doors:[]};
  refresh(p.id);
  const dwg=/\.dwg$/i.test(entry.name);
  let record,sitePages=[];
  try{
    const token=window.ProjectCheckPlatform&&ProjectCheckPlatform.accessToken?await ProjectCheckPlatform.accessToken():'';
    if(!token)throw new Error('not signed in');
    const pages=dwg?await readDwg(entry,token):await readImagesAndPdfs(file,token);
    record=buildRecord(entry.name,pages,{dwg});
    sitePages=pages.filter(Boolean).map(x=>({name:x.page==null?entry.name:entry.name+(x.page==='DWG'?'':' (page '+x.page+')'),drainCoverOrManhole:x.result.drainCoverOrManhole,pylonOrOverheadLine:x.result.pylonOrOverheadLine,railwayLine:x.result.railwayLine,trees:x.result.trees}));
  }catch(e){record={status:'failed',kind:dwg?'dwg':'drawing',facts:[],doors:[]}}
  active.delete(entry);
  const live=liveEntry(p.id,entry)||entry;
  live.drawingReading={...record,readAt:new Date().toISOString()};
  // Site-feature pointers (Stage 2 display only), from the same call.
  if(/^Stage (1 complete|2)/.test(String(live.stage||''))&&!dwg&&sitePages.length)live.reading={at:live.drawingReading.readAt,pages:sitePages};
  if(typeof save==='function')save();
  refresh(p.id);
}
function startMany(p,entries,files){
  entries.forEach((entry,i)=>{if(entry)start(p,entry,files[i])});
}
function hostHtml(p,tag){
  if(!on()||!p)return '';
  return `<div class="drawing-reading-host" data-drawing-panel="${esc(p.id)}"${tag?` data-drawing-tag="${esc(tag)}"`:''} aria-live="polite">${panelInner(p,tag||'',active)}</div>`;
}
root.drawingReading={...api,on,start,startMany,refresh,hostHtml,readable};
root.drawingReadingHostHtml=hostHtml;
})(typeof window!=='undefined'?window:globalThis);

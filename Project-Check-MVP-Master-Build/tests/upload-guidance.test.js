'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const U=require('../upload-guidance.js');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const text=h=>String(h).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&');
const BANNED=[/text-searchable/i,/\bRAMS\b/,/first-time buyers/i,/Stuart/i,/OCR_REQUIRED|UNSUPPORTED|EXTRACTION_FAILED/];
const titles=g=>g.groups.flatMap(x=>x.items.map(i=>i.title));
const group=(g,id)=>g.groups.find(x=>x.id===id);
const prof=(g,t)=>g.groups.flatMap(x=>x.items).find(i=>i.title.startsWith(t));

test('general upload tips carry the agreed copy',()=>{
 const t=text(U.renderUploadTips());
 assert.match(t,/Accepted\s*PDF, Word \(\.docx, \.doc, \.rtf\), DWG, JPG and PNG — up to 25 MB per file \(photos auto-compress under 2 MB\)\./);
 assert.match(t,/original digital PDF from your supplier, surveyor or council/);
 assert.match(t,/use Save as PDF, not Print to PDF/);
 assert.match(t,/For Excel, DXF, iPhone HEIC photos or ZIP folders, export as PDF\/JPG or unzip first\./);
 assert.match(t,/stays marked Need info so nothing gets guessed/);
 assert.doesNotMatch(U.uploadTipsText().accepted,/DXF|Excel|HEIC|ZIP/);
 for(const re of BANNED)assert.doesNotMatch(t,re);
 assert.doesNotMatch(t,/\bCDM\b|topo|laser|core sample|ground investigation|slab check/i);
});

test('quotation upload tips carry the agreed copy',()=>{
 const t=text(U.renderUploadTips({quotation:true}));
 assert.match(t,/Accepted\s*PDF or Word \(\.docx, \.doc, \.rtf\) — up to 25 MB per file\./);
 assert.doesNotMatch(U.uploadTipsText({quotation:true}).accepted,/DWG|JPG|PNG/);
 assert.match(t,/use Save as PDF, not Print to PDF/);
 assert.match(t,/For Excel or ZIP folders, export as PDF or unzip first\./);
 assert.match(t,/If you only have a scanned PDF, upload it anyway/);
 assert.match(t,/Need info/);
 for(const re of BANNED)assert.doesNotMatch(t,re);
});

test('existing base with no drawings asks for topo/laser survey and slab check, with professional support',()=>{
 const g=U.buildStage2Guidance({facts:{base:'Concrete slab'}});
 const grp=group(g,'existing-base');
 assert.ok(grp);
 assert.ok(prof(g,'Topo or laser survey'));assert.ok(prof(g,'Slab check / core samples'));
 for(const i of grp.items)assert.equal(i.professional,true);
 assert.match(U.renderStage2Panel({facts:{base:'Tarmac / asphalt'}}),/Get professional support/);
 assert.equal(group(U.buildStage2Guidance({facts:{base:'Concrete slab'},evidence:[{name:'slab.pdf',uploadFor:'civils'}]}),'existing-base'),undefined);
});

test('new or unconfirmed base asks for soil samples, topo survey and foundation design',()=>{
 for(const p of [{facts:{base:'Soil / grass'}},{facts:{base:'Not sure'}},{},{stage2:{beneathSurface:'New Base Design'}}]){
  const g=U.buildStage2Guidance(p),grp=group(g,'new-base');
  assert.ok(grp,JSON.stringify(p));
  assert.deepEqual(grp.items.map(i=>i.title),['Soil samples / ground investigation','Topo or laser survey','Foundation design']);
  assert.ok(grp.items.every(i=>i.professional));
 }
 assert.equal(group(U.buildStage2Guidance({facts:{base:'Concrete slab'}}),'new-base'),undefined);
});

test('asbestos survey only for an existing pre-2000 building',()=>{
 const has=p=>titles(U.buildStage2Guidance(p)).includes('Asbestos survey');
 assert.equal(has({}),false);
 assert.equal(has({facts:{base:'Soil / grass',adjacentExistingBuilding:'No — stands clear of other buildings'}}),false);
 assert.equal(has({facts:{adjacentExistingBuilding:'Yes — sits close to an existing building'}}),false);
 assert.equal(has({existingBuilding:{pre2000:true}}),true);
 assert.equal(has({existingBuilding:{builtYear:1985}}),true);
 assert.equal(has({existingBuilding:{builtYear:2008}}),false);
 assert.equal(has({existingBuilding:{pre2000:true},evidence:[{name:'asbestos-survey.pdf'}]}),false);
});

test('site and services items, never RAMS',()=>{
 const g=U.buildStage2Guidance({}),t=titles(g);
 assert.ok(t.includes('Underground services / utility drawings'));
 assert.ok(t.includes('Site photos'));
 assert.ok(t.some(x=>/Principal designer and principal contractor appointments, plus construction phase plan/.test(x)));
 const html=U.renderStage2Panel({});
 assert.doesNotMatch(html,/\bRAMS\b/i);assert.doesNotMatch(html,/risk assessment and method/i);
});

test('planning items',()=>{
 const t=titles(U.buildStage2Guidance({}));
 assert.ok(t.includes('Full council decision notice'));
 assert.ok(t.includes('Approved site/elevation drawings'));
 assert.ok(t.includes('Pre-application advice letter or Lawful Development Certificate'));
 const g=U.buildStage2Guidance({facts:{alreadyHave:['planningDecision','planningDrawings']}});
 assert.ok(!titles(g).includes('Full council decision notice'));
 assert.ok(!titles(g).includes('Approved site/elevation drawings'));
 assert.ok(g.covered.includes('Full council decision notice'));
});

test('Building Control and specs cover all four UK nations',()=>{
 const intro=n=>group(U.buildStage2Guidance({},{nation:n}),'building-control').intro;
 const generic=intro('');
 for(const n of ['England','Wales','Scotland','Northern Ireland'])assert.match(generic,new RegExp(n));
 assert.match(intro('Scotland'),/building warrant/);assert.match(intro('Scotland'),/commencement notice/);
 assert.match(intro('Northern Ireland'),/Northern Ireland/);
 const sc=U.buildStage2Guidance({backgroundChecks:{regsChecker:{nation:'Scotland'}}});
 assert.equal(sc.nation,'Scotland');
 assert.match(titles(sc).join('|'),/Scottish building warrant/);
 assert.equal(U.buildStage2Guidance({postcode:'BT1 1AA'}).nation,'Northern Ireland');
 assert.equal(U.buildStage2Guidance({postcode:'EH1 1AA'}).nation,'Scotland');
 assert.match(titles(U.buildStage2Guidance({nation:'Wales'})).join('|'),/Building Control approval/);
 const g=U.buildStage2Guidance({});
 const bc=prof(g,'Building Control approval');
 assert.equal(bc.professional,true);
 for(const t of ['Fire strategy','Internal layout / mezzanine drawing','Dimensioned supplier drawings/quotes'])assert.ok(titles(g).includes(t),t);
});

test('uploaded evidence and answers filter missing items',()=>{
 const p={facts:{base:'Concrete slab',topo:'Yes',fireStrategy:'Yes',serviceInfo:'Yes — survey / verified drawings',mezzanine:'No'},
  evidence:[{name:'photo.jpg',uploadFor:'sitePhotos'},{name:'building-warrant.pdf',uploadFor:'buildingControl'},{name:'supplier.pdf',uploadFor:'buildingQuote'}]};
 const g=U.buildStage2Guidance(p),t=titles(g);
 for(const x of ['Topo or laser survey','Fire strategy','Site photos','Underground services / utility drawings','Dimensioned supplier drawings/quotes'])assert.ok(!t.includes(x),x);
 assert.ok(!t.some(x=>/Building Control approval/.test(x)));
 assert.ok(t.includes('Internal layout drawing'));
 assert.ok(g.covered.includes('Site photos'));
 assert.match(U.renderStage2Panel(p),/Already covered:/);
});

test('empty, partial and odd project objects do not throw',()=>{
 for(const p of [undefined,null,{},[],'x',{facts:null,evidence:'no'},{evidence:[null,3,{}]},{facts:{alreadyHave:'x'}}]){
  assert.doesNotThrow(()=>U.buildStage2Guidance(p));
  assert.match(U.renderStage2Panel(p),/Useful uploads for your missing information/);
 }
 const all=U.renderStage2Panel({postcode:'<script>'});
 assert.doesNotMatch(all,/<script>/);
 for(const re of BANNED)assert.doesNotMatch(all,re);
 assert.doesNotMatch(all,/\.dxf|Excel/i);
});

test('app.js keeps Stage 1 to upload tips and Stage 2 to tips plus the missing-info panel',()=>{
 const app=read('app.js');
 const slice=(start,len)=>{const i=app.indexOf(start);assert.ok(i>=0,start);return app.slice(i,i+len)};
 // Stage 1: Your Project, workspace upload card
 const yp=slice('function yourProjectUploadPanel',1400);
 assert.match(yp,/uploadTipsHTML\(\)/);assert.doesNotMatch(yp,/stage2GuidancePanelHTML/);
 const ws=app.slice(app.indexOf('id="workspaceDocumentFiles"')-200,app.indexOf('id="workspaceDocumentFiles"')+900);
 assert.match(ws,/uploadTipsHTML\(\)/);assert.doesNotMatch(ws,/stage2GuidancePanelHTML/);
 // Documents page: panel only when unlocked
 assert.match(app,/<div id="projectStage2Guidance">\$\{stage2UploadsUnlocked\(p\)\?stage2GuidancePanelHTML\(p\):''\}<\/div>/);
 assert.match(app,/function stage2UploadsUnlocked\(p\)/);
 assert.match(app,/if\(p\.stage1Complete&&!stage2UploadsUnlocked\(p\)\)stage2AccessCheck/);
 // Stage 2 evidence upload
 const s2=slice('function stage2EvidencePanelHTML',900);
 assert.match(s2,/uploadTipsHTML\(\)\}\$\{stage2GuidancePanelHTML\(p\)\}/);
 // Quotation
 assert.match(app,/id="qfile"[^>]*>\$\{uploadTipsHTML\(\{quotation:true\}\)\}/);
 // Stage 1 copy: the upload areas never carry survey advice, CDM or RAMS; old hints are gone
 assert.doesNotMatch(app,/UPLOAD_READABLE_HINT/);
 assert.doesNotMatch(yp,/CDM|RAMS|topo|core sample/i);
 const docs=slice('function projectDocuments',1600);
 assert.doesNotMatch(docs,/topographical|ground investigations|CDM|RAMS/);
 const guid=read('upload-guidance.js');
 assert.doesNotMatch(guid,/\bRAMS\b|CDM|text-searchable|first-time buyers|Stuart/i);
});

test('index.html loads upload-guidance.js between upload-guard.js and app.js',()=>{
 const html=read('index.html');
 const g=html.indexOf('upload-guard.js?'),u=html.indexOf('upload-guidance.js?'),a=html.indexOf('app.js?');
 assert.ok(g>0&&g<u&&u<a);
 assert.match(html,/<script src="upload-guidance\.js\?v=merge-20261219e"><\/script>/);
 assert.match(html,/<script src="upload-guard\.js\?v=merge-20261219e"><\/script>/);
});

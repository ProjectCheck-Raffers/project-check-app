// Made-up values only. Run: node --test Project-Check-MVP-Master-Build/tests/*.test.js
'use strict';
const test=require('node:test');
const assert=require('node:assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');

const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const src=read('site-layout.js');

function load(){
 const p={id:'p1',address:'Example site',history:[],facts:{width:20,length:30},stage1Complete:false};
 const nodes=new Map();
 const ctx={console,Math,Date,JSON,setTimeout:fn=>{fn();return 0},window:{scrollX:0,scrollY:0,scrollTo(){}}};
 ctx.document={querySelector:s=>nodes.get(s)||null,querySelectorAll:()=>[]};
 vm.createContext(ctx);
 vm.runInContext(src,ctx);
 ctx.p=p;
 ctx.getP=()=>p;
 ctx.projectFacts=q=>q.facts;
 ctx.save=()=>{};
 ctx.now=()=> '2026-12-29T16:00:00Z';
 ctx.alert=m=>{throw new Error(m)};
 ctx.configureSiteLayoutMapInteractions=()=>{};
 ctx.redrawSiteLayoutBoundaries=()=>{};
 ctx.siteLayoutMapViewSnapshot=()=>({});
 ctx.updateSiteLayoutReadouts=()=>{};
 for(const id of ['siteLayoutHelper','siteLayoutMainBtn','siteLayoutBoundaryStatus','siteLayoutBoundaryStep','siteLayoutBuildingConfirmedState']){
   nodes.set('#'+id,{innerHTML:'',textContent:'',dataset:{},hidden:false});
 }
 vm.runInContext("activeSiteLayoutProjectId='p1'",ctx);
 return {ctx,p,nodes,run:s=>vm.runInContext(s,ctx),helper:()=>nodes.get('#siteLayoutHelper')};
}
const first="Zoom in on your site using the + and − buttons, or scroll with your mouse or pinch on a phone. Drag the green handle to move your building into place, and drag ↻ to turn it. When it's in the right spot, press <strong>Confirm building position</strong>.";
const second="Now draw your full site boundary. Click each corner of your site in turn, all the way round, then click your first point again to close the line. Zoom in for accuracy, and use <strong>Undo</strong> if you misplace a point. Your whole boundary is needed to check planning rules and fire distances. When it's closed, press <strong>Confirm site layout</strong>.";
const third="Your site layout is saved. Press <strong>Continue to Building Design</strong> to add your doors. You can still change the building or boundary with <strong>Edit</strong>.";

function confirmBuilding(h){
 const c={lat:51.15,lng:-1.15};
 h.p.facts.buildingPositionStatus='confirmed';
 h.p.facts.buildingFootprint={center:c,width:20,length:30,angle:90};
 h.p.facts.siteLayoutStatus='in_progress';
 h.run("activeSiteLayoutBuildingConfirmed=true;activeSiteLayoutMarker={getLngLat:()=>({lat:51.15,lng:-1.15})}");
 h.ctx.refreshSiteLayoutBoundaryUI();
}

test('Site Layout help: missing and unfinished boundaries remain blocked with the new message',()=>{
 for(const count of [0,1,2]){
   const h=load();
   h.ctx.refreshSiteLayoutBoundaryUI();
   assert.strictEqual(h.helper().innerHTML,first);
   confirmBuilding(h);
   assert.strictEqual(h.helper().innerHTML,second);
   h.run('activeSiteLayoutBoundaryDraft='+JSON.stringify([{lat:51.14,lng:-1.16},{lat:51.14,lng:-1.14}].slice(0,count)));
   h.ctx.confirmSiteLayout('p1');
   assert.strictEqual(h.nodes.get('#siteLayoutBoundaryStatus').textContent,'Please finish your boundary all the way round and click your first point to close it.');
   assert.notStrictEqual(h.p.facts.siteLayoutStatus,'confirmed');
   assert.strictEqual(h.helper().innerHTML,second);
 }
});

test('Site Layout help: follows confirmation, Undo back to the boundary and Edit back to the building',()=>{
 const h=load();
 confirmBuilding(h);
 const line=[{lat:51.14,lng:-1.16},{lat:51.16,lng:-1.16},{lat:51.16,lng:-1.14},{lat:51.14,lng:-1.16}];
 h.run('activeSiteLayoutBoundaries='+JSON.stringify([line]));
 h.ctx.confirmSiteLayout('p1');
 assert.strictEqual(h.nodes.get('#siteLayoutMainBtn').textContent,'Continue to Building Design');
 assert.strictEqual(h.helper().innerHTML,third);
 h.ctx.undoSiteLayoutBoundaryPoint();
 assert.strictEqual(h.nodes.get('#siteLayoutMainBtn').textContent,'Confirm site layout');
 assert.strictEqual(h.helper().innerHTML,second);
 h.run('activeSiteLayoutBoundaries='+JSON.stringify([line]));
 h.ctx.confirmSiteLayout('p1');
 assert.strictEqual(h.helper().innerHTML,third);
 h.ctx.editSiteLayoutBuilding();
 assert.strictEqual(h.nodes.get('#siteLayoutMainBtn').textContent,'Confirm building position');
 assert.strictEqual(h.helper().innerHTML,first);
});

test('Site Layout help: initial render, including restored projects, places the help directly under the status line',()=>{
 const h=load();
 Object.assign(h.ctx,{requireUser:()=>true,route(){},document:h.ctx.document,app:{innerHTML:''},projectJourneyNav:()=>'',esc:s=>String(s==null?'':s),
   createProjectCheckMap(){throw new Error('No map in unit test')},renderConfirmedSitePlan(){}});
 h.ctx.document.body={dataset:{}};
 h.ctx.document.querySelector=()=>({dataset:{},setAttribute(){},classList:{remove(){},add(){}},textContent:''});
 h.ctx.siteLayout('p1');
 assert(h.ctx.app.innerHTML.includes(first));
 confirmBuilding(h);
 h.p.facts.siteLayoutSiteAddress=h.p.address;
 h.ctx.siteLayout('p1');
 assert(h.ctx.app.innerHTML.includes(second));
 h.p.facts.siteLayoutStatus='confirmed';
 h.p.facts.siteBoundaryStatus='confirmed';
 h.p.facts.relevantBoundaries=[[{lat:51.14,lng:-1.16},{lat:51.16,lng:-1.16},{lat:51.16,lng:-1.14},{lat:51.14,lng:-1.16}]];
 h.ctx.siteLayout('p1');
 assert(h.ctx.app.innerHTML.includes(third));
 assert.match(h.ctx.app.innerHTML,/<p id="siteLayoutBoundaryStatus" class="map-status"><\/p>/);
 assert.match(h.ctx.app.innerHTML,/<p id="siteLayoutStatus"[^\n]*<\/p>\n <p id="siteLayoutHelper"/);
 assert.match(h.ctx.app.innerHTML,/Mark site entrance \(optional\)<\/button>[\s\S]*?<p id="siteLayoutEntranceHelp"[^>]*>Optional: click where vehicles enter the site\.<\/p>/);
 for(const t of [first,second,third])assert.doesNotMatch(t,/32\s*m|m²|\bha\b/);
});

test('Site Layout help: updated assets use the same cache version on every page',()=>{
 for(const f of ['index.html','stage-2.html','pricing.html','privacy.html','terms.html']){
   for(const a of ['site-layout.js','site-layout-presentation.css'])assert(read(f).includes(a+(a==='site-layout.js'?'?v=stage1-20270101':'?v=progress-20261229a')),f+' '+a);
   assert(read(f).includes('app.js?v=fire-exits-20270101a'),f+' app.js');
 }
});

test('Site Layout boundary card: no duplicate default instruction, dynamic status remains',()=>{
 const h=load();
 confirmBuilding(h);
 const status=h.nodes.get('#siteLayoutBoundaryStatus');
 h.run('activeSiteLayoutBoundaryDraft=[{lat:51.14,lng:-1.16},{lat:51.16,lng:-1.16},{lat:51.16,lng:-1.14}]');
 h.ctx.finishSiteLayoutBoundary();
 assert.strictEqual(status.textContent,'Boundary drawn. Confirm site layout when you are happy with it.');
 h.ctx.siteLayoutBoundaryStatus('Tap or click the map where vehicles and people enter the site.');
 h.run('activeSiteLayoutPlacingEntrance=true');
 h.ctx.toggleSiteLayoutEntranceMode();
 assert.strictEqual(status.textContent,'');
});

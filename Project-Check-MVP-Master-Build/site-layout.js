let activeSiteLayoutMap=null,activeSiteLayoutMarker=null,activeSiteLayoutAngle=0,activeSiteLayoutOrigin=null;
let activeSiteLayoutBoundaries=[],activeSiteLayoutBoundaryDraft=[],activeSiteLayoutBuildingConfirmed=false,activeSiteLayoutRotateHandle=null;
let activeSiteLayoutBaseLayer='satellite',activeSiteLayoutProjectId=null;
let activeSiteLayoutEntrance=null,activeSiteLayoutEntranceMarker=null,activeSiteLayoutPlacingEntrance=false;
// A new building is placed with its length running east-west (wider than tall), as in the plan drawing. Width is the span.
const SITE_LAYOUT_DEFAULT_ANGLE=90;
const SITE_LAYOUT_CLOSE_PIXELS=16;
const SITE_LAYOUT_NOTE_MOUSE='The page scrolls as normal over the map. Click the map, or hold Ctrl (Cmd on a Mac), to zoom with the mouse wheel.';
const SITE_LAYOUT_NOTE_TOUCH='The page scrolls as normal over the map. Pinch to zoom, drag with two fingers to move the map.';
function siteLayoutIsTouchDevice(){
 try{return Boolean(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches)}catch(e){return false}
}
// Fit the map to the building, its rotate handle, the boundary (saved or being drawn) and the entrance, so all of it is on screen (phone and laptop).
function fitSiteLayoutMapToContent(){
 const p=getP(activeSiteLayoutProjectId),map=activeSiteLayoutMap;
 if(!p||!map||!activeSiteLayoutMarker)return;
 const host=document.querySelector('#siteLayoutMap');
 if(!host||!host.clientWidth||!host.clientHeight)return;
 const c=activeSiteLayoutMarker.getLngLat(),dims=siteLayoutDims(p);
 if(!dims.ready)return;
 const bounds=new maplibregl.LngLatBounds();
 metresToFootprintCorners({lat:c.lat,lng:c.lng},dims.width,dims.length,activeSiteLayoutAngle).forEach(([lat,lng])=>bounds.extend([lng,lat]));
 const handle=siteLayoutRotateHandleLngLat();if(handle)bounds.extend(handle);
 const lines=[...activeSiteLayoutBoundaries,activeSiteLayoutBoundaryDraft];
 const hasBoundary=lines.some(line=>line.length>=2);
 lines.forEach(line=>line.forEach(point=>bounds.extend([point.lng,point.lat])));
 if(activeSiteLayoutEntrance)bounds.extend([activeSiteLayoutEntrance.lng,activeSiteLayoutEntrance.lat]);
 if(!hasBoundary){
  // No boundary yet: generous room around the building.
  const room=Math.max(dims.width,dims.length)*0.9+10,dLat=room/111320,dLng=room/Math.max(1,111320*Math.cos(c.lat*Math.PI/180));
  bounds.extend([c.lng-dLng,c.lat-dLat]);bounds.extend([c.lng+dLng,c.lat+dLat])
 }
 // Extra room at the top for the map controls and north badge.
 const phone=host.clientWidth<=600,side=phone?36:48;
 try{map.fitBounds(bounds,{padding:{top:phone?64:56,bottom:phone?56:48,left:side,right:side},maxZoom:19,duration:0,bearing:map.getBearing(),pitch:0})}catch(e){}
}
function updateSiteLayoutNorth(){
 const el=document.querySelector('#siteLayoutNorth');
 if(el&&activeSiteLayoutMap)el.style.setProperty('--north-turn',(-activeSiteLayoutMap.getBearing())+'deg')
}
// Optional site entrance: one draggable marker labelled "Entrance", saved as facts.siteEntrance={lat,lng}.
function setSiteLayoutEntrance(ll,quiet){
 if(!activeSiteLayoutMap||!ll)return;
 activeSiteLayoutEntrance={lat:Number(ll.lat),lng:Number(ll.lng)};
 if(activeSiteLayoutEntranceMarker)activeSiteLayoutEntranceMarker.setLngLat([ll.lng,ll.lat]);
 else{
  const element=document.createElement('div');
  element.className='site-layout-entrance-marker';element.innerHTML='<span>Entrance</span><i aria-hidden="true"></i>';
  activeSiteLayoutEntranceMarker=new maplibregl.Marker({element,anchor:'bottom',draggable:true}).setLngLat([ll.lng,ll.lat]).addTo(activeSiteLayoutMap);
  activeSiteLayoutEntranceMarker.on('dragend',()=>{
   const at=activeSiteLayoutEntranceMarker.getLngLat();
   activeSiteLayoutEntrance={lat:at.lat,lng:at.lng};
   if(siteLayoutStep()==='done')invalidateSiteLayoutHandoff();
   siteLayoutBoundaryStatus('Entrance moved. Confirm site layout when you are happy with it.')
  })
 }
 if(!quiet)refreshSiteLayoutBoundaryUI()
}
function toggleSiteLayoutEntranceMode(){
 activeSiteLayoutPlacingEntrance=!activeSiteLayoutPlacingEntrance;
 document.querySelector('#siteLayoutMap')?.classList.toggle('is-placing-entrance',activeSiteLayoutPlacingEntrance);
 siteLayoutBoundaryStatus(activeSiteLayoutPlacingEntrance?'Tap or click the map where vehicles and people enter the site.':'');
 refreshSiteLayoutBoundaryUI()
}
function removeSiteLayoutEntrance(){
 if(siteLayoutStep()==='done')invalidateSiteLayoutHandoff();
 activeSiteLayoutEntrance=null;activeSiteLayoutPlacingEntrance=false;
 document.querySelector('#siteLayoutMap')?.classList.remove('is-placing-entrance');
 if(activeSiteLayoutEntranceMarker){activeSiteLayoutEntranceMarker.remove();activeSiteLayoutEntranceMarker=null}
 siteLayoutBoundaryStatus('Entrance removed.');
 refreshSiteLayoutBoundaryUI()
}

function siteLayoutDims(p){
const width=Number(projectFacts(p).width),length=Number(projectFacts(p).length);
return {width,length,ready:Number.isFinite(width)&&width>0&&Number.isFinite(length)&&length>0}
}
function normaliseSiteAddress(value){return String(value||"").trim().replace(/\s+/g," ").toLowerCase()}
function siteLayoutPostcode(p){
 const fromAddress=typeof extractProjectPostcode==="function"?extractProjectPostcode(p.address):"";
 return fromAddress||String(p.postcode||"").trim().toUpperCase()
}
async function geocodeSitePostcode(postcode){
 if(!postcode)return null;
 const response=await fetch("https://api.postcodes.io/postcodes/"+encodeURIComponent(postcode.replace(/\s+/g,"")),{headers:{Accept:"application/json"}});
 if(!response.ok)return null;
 const payload=await response.json();
 const result=payload?.result;
 if(!result||!Number.isFinite(Number(result.latitude))||!Number.isFinite(Number(result.longitude)))return null;
 return {lat:Number(result.latitude),lng:Number(result.longitude),label:result.postcode||postcode,source:"postcode",country:String(result.country||"")}
}
// Nation comes from the postcodes.io country for the site postcode (no question is asked).
// England, Scotland, Wales and Northern Ireland are stored (a BT postcode reads as Northern Ireland, as in planningProjectNation); anything else clears the value and shows as unknown.
function recordSiteNation(p,country){
 if(!p||!country)return;
 const facts=projectFacts(p),nation=["England","Scotland","Wales","Northern Ireland"].includes(country)?country:"";
 const rerun=()=>{if(p.backgroundChecks&&p.backgroundChecks.regsChecker&&typeof runRegsChecker==='function')runRegsChecker(p);};
 if(nation){if(facts.regsNation!==nation){facts.regsNation=nation;rerun();save()}}
 else if(facts.regsNation){delete facts.regsNation;rerun();save()}
}
async function resolveProposedSite(p){
 const address=String(p.address||"").trim();
 if(!address)return null;
 const postcode=siteLayoutPostcode(p);
 let country="";
 if(postcode){try{const byPostcode=await geocodeSitePostcode(postcode);if(byPostcode)country=byPostcode.country}catch(e){}}
 try{
  const full=await geocode(address);
  if(full)return {lat:parseFloat(full.lat),lng:parseFloat(full.lon),label:full.display_name||address,source:"address",country}
 }catch(e){}
 if(postcode){
  try{const byPostcode=await geocodeSitePostcode(postcode);if(byPostcode)return byPostcode}catch(e){}
  try{
   const fallback=await geocode(postcode);
   if(fallback)return {lat:parseFloat(fallback.lat),lng:parseFloat(fallback.lon),label:fallback.display_name||postcode,source:"postcode",country}
  }catch(e){}
 }
 return null
}
function siteLayoutBoundaryGeoJSON(){
const features=[];
activeSiteLayoutBoundaries.forEach((line,index)=>{
 if(Array.isArray(line)&&line.length>=2)features.push({type:'Feature',geometry:{type:'LineString',coordinates:line.map(point=>[point.lng,point.lat])},properties:{kind:'saved',index}})
});
if(activeSiteLayoutBoundaryDraft.length){
 if(activeSiteLayoutBoundaryDraft.length===1){
  const p=activeSiteLayoutBoundaryDraft[0];
  features.push({type:'Feature',geometry:{type:'Point',coordinates:[p.lng,p.lat]},properties:{kind:'draft'}})
 }else{
  features.push({type:'Feature',geometry:{type:'LineString',coordinates:activeSiteLayoutBoundaryDraft.map(point=>[point.lng,point.lat])},properties:{kind:'draft'}})
 }
}
return {type:'FeatureCollection',features}
}
function redrawSiteLayoutBoundaries(){
if(!activeSiteLayoutMap)return;
const srcId='site-layout-boundaries',data=siteLayoutBoundaryGeoJSON();
const apply=()=>{
 let src=activeSiteLayoutMap.getSource(srcId);
 if(src){src.setData(data);return}
 activeSiteLayoutMap.addSource(srcId,{type:'geojson',data});
 activeSiteLayoutMap.addLayer({id:srcId+'-line',type:'line',source:srcId,filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#a15c00','line-width':4}});
 activeSiteLayoutMap.addLayer({id:srcId+'-point',type:'circle',source:srcId,filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':7,'circle-color':'#a15c00','circle-stroke-color':'#ffffff','circle-stroke-width':2}})
};
if(activeSiteLayoutMap.isStyleLoaded())apply();else activeSiteLayoutMap.once('load',apply)
}
function siteLayoutStatus(message){
const el=document.querySelector('#siteLayoutStatus');if(el)el.textContent=message
}
function siteLayoutBoundaryStatus(message){
const el=document.querySelector('#siteLayoutBoundaryStatus');if(el)el.textContent=message
}
function invalidateSiteLayoutHandoff(){
const p=getP(activeSiteLayoutProjectId);
if(p&&p.facts&&p.facts.siteLayoutStatus==='confirmed'){
 p.facts.siteLayoutStatus='in_progress';
 p.facts.siteBoundaryStatus='in_progress';
 save()
}
refreshSiteLayoutBoundaryUI()
}
function siteLayoutStep(){
const project=getP(activeSiteLayoutProjectId);
// 12 Dec 2026: a confirmed layout without a drawn boundary (older "skipped" projects) goes back to the boundary step, unless Stage 1 is already complete.
if(project?.facts?.siteLayoutStatus==='confirmed'&&!(typeof stage1BoundaryGateBlocks==='function'&&stage1BoundaryGateBlocks(project)))return 'done';
return activeSiteLayoutBuildingConfirmed?'boundaries':'building'
}
// 29 Dec 2026: plain-English next step for a first-time client. Follows the same step as the main button.
const SITE_LAYOUT_HELPER={
 building:"Zoom in on your site using the + and − buttons, or scroll with your mouse or pinch on a phone. Drag the green handle to move your building into place, and drag ↻ to turn it. When it's in the right spot, press <strong>Confirm building position</strong>.",
 boundaries:"Now draw your full site boundary. Click each corner of your site in turn, all the way round, then click your first point again to close the line. Zoom in for accuracy, and use <strong>Undo</strong> if you misplace a point. Your whole boundary is needed to check planning rules and fire distances. When it's closed, press <strong>Confirm site layout</strong>.",
 done:"Your site layout is saved. Press <strong>Continue to Building Design</strong> to add your doors. You can still change the building or boundary with <strong>Edit</strong>."
};
function refreshSiteLayoutBoundaryUI(){
const panel=document.querySelector('#siteLayoutBoundaryStep'),main=document.querySelector('#siteLayoutMainBtn');
const confirmedState=document.querySelector('#siteLayoutBuildingConfirmedState');
const step=siteLayoutStep();
if(confirmedState)confirmedState.hidden=!activeSiteLayoutBuildingConfirmed;
if(panel)panel.hidden=!activeSiteLayoutBuildingConfirmed;
const helper=document.querySelector('#siteLayoutHelper');
if(helper&&helper.innerHTML!==SITE_LAYOUT_HELPER[step])helper.innerHTML=SITE_LAYOUT_HELPER[step];
if(main){
 main.dataset.step=step;
 main.textContent=step==='building'?'Confirm building position':step==='boundaries'?'Confirm site layout':'Continue to Building Design'
}
const count=document.querySelector('#siteLayoutBoundaryCount');
if(count)count.textContent=activeSiteLayoutBoundaries.length?activeSiteLayoutBoundaries.length+' boundar'+(activeSiteLayoutBoundaries.length===1?'y':'ies')+' marked.':'No boundary drawn yet.';
const finish=document.querySelector('#finishSiteLayoutBoundaryBtn');
if(finish)finish.disabled=activeSiteLayoutBoundaryDraft.length<3;
const entranceBtn=document.querySelector('#siteLayoutEntranceBtn'),entranceRemove=document.querySelector('#siteLayoutEntranceRemoveBtn');
if(entranceBtn){entranceBtn.textContent=activeSiteLayoutPlacingEntrance?'Cancel placing entrance':activeSiteLayoutEntrance?'Move site entrance':'Mark site entrance (optional)';entranceBtn.setAttribute('aria-pressed',String(activeSiteLayoutPlacingEntrance))}
if(entranceRemove)entranceRemove.hidden=!activeSiteLayoutEntrance;
const undo=document.querySelector('#undoSiteLayoutBoundaryBtn');
if(undo)undo.disabled=!activeSiteLayoutBoundaryDraft.length&&!activeSiteLayoutBoundaries.length;
updateSiteLayoutReadouts()
}
function siteLayoutPointInPolygon(point,polygon){
let inside=false;
for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
 const xi=polygon[i].x,yi=polygon[i].y,xj=polygon[j].x,yj=polygon[j].y;
 const crosses=((yi>point.y)!==(yj>point.y))&&(point.x<(xj-xi)*(point.y-yi)/((yj-yi)||1e-9)+xi);
 if(crosses)inside=!inside
}
return inside
}
function siteLayoutBuildingScreenPolygon(p){
if(!activeSiteLayoutMap||!activeSiteLayoutMarker)return [];
const c=activeSiteLayoutMarker.getLngLat(),dims=siteLayoutDims(p);
if(!dims.ready)return [];
return metresToFootprintCorners({lat:c.lat,lng:c.lng},dims.width,dims.length,activeSiteLayoutAngle).map(([lat,lng])=>{
 const point=activeSiteLayoutMap.project([lng,lat]);return {x:point.x,y:point.y}
})
}
function normaliseSiteLayoutAngle(value){
 const number=Number(value)||0;
 return ((number%360)+360)%360
}
function siteLayoutMapViewSnapshot(){
 if(!activeSiteLayoutMap)return null;
 const center=activeSiteLayoutMap.getCenter();
 return {
  center:{lat:Number(center.lat),lng:Number(center.lng)},
  zoom:Number(activeSiteLayoutMap.getZoom()),
  bearing:normaliseSiteLayoutAngle(activeSiteLayoutMap.getBearing()),
  baseLayer:activeSiteLayoutBaseLayer
 }
}
function updateSiteLayoutBuildingGeometry(){
 const p=getP(activeSiteLayoutProjectId);
 if(!p||!activeSiteLayoutMap||!activeSiteLayoutMarker)return;
 const center=activeSiteLayoutMarker.getLngLat();
 updateBuildingLayer(p,activeSiteLayoutMap,{lat:center.lat,lng:center.lng},activeSiteLayoutAngle,'building');
 updateSiteLayoutReadouts()
}
function siteLayoutStepHint(){
 const step=siteLayoutStep();
 return step==='building'?'Drag the green handle to move. Drag ↻ to rotate.':step==='boundaries'?'Draw your site boundary.':'Saved.'
}
function updateSiteLayoutReadouts(){
 const building=normaliseSiteLayoutAngle(activeSiteLayoutAngle);
 const zoom=activeSiteLayoutMap?activeSiteLayoutMap.getZoom():0;
 const buildingText=document.querySelector('#siteLayoutBuildingAngle');
 if(buildingText)buildingText.textContent=Math.round(building)+'°';
 const zoomText=document.querySelector('#siteLayoutMapZoom');
 if(zoomText)zoomText.textContent=zoom.toFixed(1);
 const summary=document.querySelector('#siteLayoutActionSummary');
 if(summary)summary.textContent=siteLayoutStepHint()
}
function configureSiteLayoutMapInteractions(){
 if(!activeSiteLayoutMap)return;
 // Standard map gestures: drag to pan, pinch/scroll to zoom, two-finger twist (touch) or right-click/Ctrl-drag (desktop) to rotate the map view.
 // Map bearing is view state only; the building angle is real-world and is never changed by it. Pitch stays locked flat (see createProjectCheckMap).
 if(activeSiteLayoutMap.dragPan)activeSiteLayoutMap.dragPan.enable();
 if(activeSiteLayoutMap.dragRotate)activeSiteLayoutMap.dragRotate.enable();
 if(activeSiteLayoutMap.boxZoom)activeSiteLayoutMap.boxZoom.disable();
  if(activeSiteLayoutMap.doubleClickZoom)activeSiteLayoutMap.doubleClickZoom.enable();
 if(activeSiteLayoutMap.keyboard)activeSiteLayoutMap.keyboard.enable();
 if(activeSiteLayoutMap.touchZoomRotate){
  activeSiteLayoutMap.touchZoomRotate.enable();
  activeSiteLayoutMap.touchZoomRotate.enableRotation()
 }
 // Once confirmed the handle must not swallow taps meant for boundary drawing.
 if(activeSiteLayoutMarker)activeSiteLayoutMarker.getElement().style.pointerEvents=activeSiteLayoutBuildingConfirmed?'none':'';
 const handleEl=activeSiteLayoutRotateHandle?.getElement();
 if(handleEl)handleEl.hidden=activeSiteLayoutBuildingConfirmed
}
function setSiteLayoutBaseLayer(layer){
 if(!['satellite','street'].includes(layer))return;
 activeSiteLayoutBaseLayer=layer;
 if(activeSiteLayoutMap){
  const apply=()=>setBaseLayer(activeSiteLayoutMap,layer);
  if(activeSiteLayoutMap.getLayer('esri-satellite-layer')&&activeSiteLayoutMap.getLayer('osm-street-layer'))apply();
  else activeSiteLayoutMap.once('load',apply)
 }
 document.querySelectorAll('input[name="siteLayoutMapLayer"]').forEach(input=>{input.checked=input.value===layer});
 updateSiteLayoutReadouts()
}
function setSiteLayoutBuildingVisibility(visible){
 if(!activeSiteLayoutMap)return;
 ['building-footprint-fill','building-footprint-line'].forEach(id=>{
  if(activeSiteLayoutMap.getLayer(id))activeSiteLayoutMap.setLayoutProperty(id,'visibility',visible?'visible':'none')
 });
 if(activeSiteLayoutMarker)activeSiteLayoutMarker.getElement().style.display=visible?'':'none'
}
function setSiteLayoutBoundaryVisibility(visible){
 if(!activeSiteLayoutMap)return;
 ['site-layout-boundaries-line','site-layout-boundaries-point'].forEach(id=>{
  if(activeSiteLayoutMap.getLayer(id))activeSiteLayoutMap.setLayoutProperty(id,'visibility',visible?'visible':'none')
 })
}
function siteLayoutRotateHandleLngLat(){
 const p=getP(activeSiteLayoutProjectId);
 if(!p||!activeSiteLayoutMarker)return null;
 const c=activeSiteLayoutMarker.getLngLat(),dims=siteLayoutDims(p);
 const reach=dims.length/2+Math.max(3,dims.length*0.15),theta=activeSiteLayoutAngle*Math.PI/180;
 // Same axes as metresToFootprintCorners: local +y (length axis) rotated by the building angle.
 const east=-reach*Math.sin(theta),north=reach*Math.cos(theta);
 return [c.lng+east/Math.max(1,111320*Math.cos(c.lat*Math.PI/180)),c.lat+north/111320]
}
function syncSiteLayoutRotateHandle(){
 const at=siteLayoutRotateHandleLngLat();
 if(at&&activeSiteLayoutRotateHandle)activeSiteLayoutRotateHandle.setLngLat(at)
}
function setSiteLayoutMapGesturesLocked(map,locked){
 // While a handle is dragged the map must not pan or rotate under the pointer.
 const act=locked?'disable':'enable';
 if(map.dragPan)map.dragPan[act]();
 if(map.dragRotate)map.dragRotate[act]();
 if(map.touchZoomRotate){map.touchZoomRotate[act]();if(!locked)map.touchZoomRotate.enableRotation()}
}
function bindSiteLayoutHandleDrag(marker,onMove,onEnd){
 // Pointer Events (mouse, touch, pen). MapLibre's own Marker drag uses mouse/touch events and its touchstart also reaches the map's pan handler.
 const el=marker.getElement();
 el.style.touchAction='none';
 ['mousedown','touchstart'].forEach(type=>el.addEventListener(type,event=>event.stopPropagation(),{passive:true}));
 el.addEventListener('pointerdown',down=>{
  const map=activeSiteLayoutMap;
  if(activeSiteLayoutBuildingConfirmed||!map||(down.pointerType==='mouse'&&down.button!==0))return;
  down.preventDefault();down.stopPropagation();
  const id=down.pointerId,box=map.getCanvasContainer().getBoundingClientRect(),start=map.project(marker.getLngLat());
  const grab={x:down.clientX-box.left-start.x,y:down.clientY-box.top-start.y};
  try{el.setPointerCapture(id)}catch(e){}
  setSiteLayoutMapGesturesLocked(map,true);
  const move=event=>{
   if(event.pointerId!==id)return;
   const rect=map.getCanvasContainer().getBoundingClientRect();
   onMove(map.unproject([event.clientX-rect.left-grab.x,event.clientY-rect.top-grab.y]))
  };
  const end=event=>{
   if(event.pointerId!==id)return;
   el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',end);
   try{el.releasePointerCapture(id)}catch(e){}
   if(activeSiteLayoutMap===map)setSiteLayoutMapGesturesLocked(map,false);
   onEnd(event.type==='pointercancel')
  };
  el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end)
 })
}
function createSiteLayoutRotateHandle(id){
 const element=document.createElement('button');
 element.type='button';element.className='site-layout-rotate-handle';element.setAttribute('aria-label','Building rotation handle');element.title='Drag to rotate';
 element.innerHTML='<span aria-hidden="true">↻</span>';
 activeSiteLayoutRotateHandle=new maplibregl.Marker({element}).setLngLat(siteLayoutRotateHandleLngLat()).addTo(activeSiteLayoutMap);
 bindSiteLayoutHandleDrag(activeSiteLayoutRotateHandle,ll=>{
  if(!activeSiteLayoutMarker)return;
  const c=activeSiteLayoutMarker.getLngLat();
  const east=(ll.lng-c.lng)*Math.max(1,111320*Math.cos(c.lat*Math.PI/180)),north=(ll.lat-c.lat)*111320;
  if(!east&&!north)return;
  activeSiteLayoutAngle=normaliseSiteLayoutAngle(Math.atan2(-east,north)*180/Math.PI);
  activeSiteLayoutRotateHandle.setLngLat([ll.lng,ll.lat]);
  updateSiteLayoutBuildingGeometry()
 },()=>{syncSiteLayoutRotateHandle();siteLayoutStatus('Rotation '+Math.round(activeSiteLayoutAngle)+'°.')})
}
function placeSiteLayoutBuilding(p,ll){
 if(activeSiteLayoutMarker)activeSiteLayoutMarker.setLngLat([ll.lng,ll.lat]);
 else{
  const element=document.createElement('button');
  element.type='button';element.className='site-layout-building-handle';element.setAttribute('aria-label','Building handle');
  element.innerHTML='<span aria-hidden="true"></span>';
  activeSiteLayoutMarker=new maplibregl.Marker({element}).setLngLat([ll.lng,ll.lat]).addTo(activeSiteLayoutMap);
  bindSiteLayoutHandleDrag(activeSiteLayoutMarker,at=>{
   activeSiteLayoutMarker.setLngLat([at.lng,at.lat]);
   updateBuildingLayer(p,activeSiteLayoutMap,{lat:at.lat,lng:at.lng},activeSiteLayoutAngle,'building');
   syncSiteLayoutRotateHandle();
   updateSiteLayoutReadouts()
  },()=>{if(!activeSiteLayoutBuildingConfirmed)siteLayoutStatus('Building placed. Rotation '+Math.round(activeSiteLayoutAngle)+'°.')})
 }
 if(!activeSiteLayoutRotateHandle)createSiteLayoutRotateHandle(p.id);
 else syncSiteLayoutRotateHandle();
 updateBuildingLayer(p,activeSiteLayoutMap,ll,activeSiteLayoutAngle,'building');
 configureSiteLayoutMapInteractions();
 updateSiteLayoutReadouts()
}
async function locateSiteLayoutAddress(id,placeInitial){
const p=getP(id),status=document.querySelector('#siteLayoutAddressStatus'),mapEl=document.querySelector('#siteLayoutMap');
if(!p)return;
const address=String(p.address||'').trim();
if(!address){if(status)status.textContent='No site address saved. Add it in Project Overview.';mapEl?.classList.remove('is-locating');return}
if(status)status.textContent='Locating site…';
try{
 const best=await resolveProposedSite(p);
 if(!best){if(status)status.textContent='Site not found. Tap the map to place the building.';mapEl?.classList.remove('is-locating');return}
 activeSiteLayoutOrigin={lat:best.lat,lng:best.lng};
 recordSiteNation(p,best.country);
 if(status)status.textContent=best.source==='address'?'Site located.':'Site located from postcode.';
 if(placeInitial){
  activeSiteLayoutMap.jumpTo({center:[activeSiteLayoutOrigin.lng,activeSiteLayoutOrigin.lat],zoom:19});
  if(!activeSiteLayoutMarker)placeSiteLayoutBuilding(p,activeSiteLayoutOrigin);
  siteLayoutStatus('Drag the green handle to move. Drag ↻ to rotate.');
  fitSiteLayoutMapToContent()
 }
 mapEl?.classList.remove('is-locating');
 updateSiteLayoutReadouts()
}catch(e){
 if(status)status.textContent='Site not found. Tap the map to place the building.';
 mapEl?.classList.remove('is-locating')
}
}

// Existing buildings: Site Layout stores no existing-building outlines, and the base maps are raster tiles.
// Building shapes come from OpenStreetMap through /api/existing-buildings (same origin; CSP blocks Overpass directly).
const SITE_LAYOUT_OVERLAP_WARNING='The building overlaps an existing building. This will show on your report as not matching.';
function siteLayoutPointXY(point,origin){
  const latRad=origin.lat*Math.PI/180;
  return {x:(point.lng-origin.lng)*111320*Math.cos(latRad), y:(point.lat-origin.lat)*111320};
}
function siteLayoutOrient(a,b,c){return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)}
function siteLayoutSegmentsCross(a,b,c,d){
  const o1=siteLayoutOrient(a,b,c),o2=siteLayoutOrient(a,b,d),o3=siteLayoutOrient(c,d,a),o4=siteLayoutOrient(c,d,b);
  return o1*o2<0&&o3*o4<0;
}
function siteLayoutPointInRing(pt,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const yi=ring[i].y,yj=ring[j].y,xi=ring[i].x,xj=ring[j].x;
    if(((yi>pt.y)!==(yj>pt.y))&&(pt.x<(xj-xi)*(pt.y-yi)/((yj-yi)||1e-12)+xi))inside=!inside;
  }
  return inside;
}
function siteLayoutPolygonsOverlap(footprint,building){
  if(!Array.isArray(footprint)||!Array.isArray(building)||footprint.length<3||building.length<3)return false;
  const origin=footprint[0];
  const a=footprint.map(pt=>siteLayoutPointXY(pt,origin));
  const b=building.map(pt=>siteLayoutPointXY(pt,origin));
  for(let i=0;i<a.length;i++){
    const a1=a[i],a2=a[(i+1)%a.length];
    for(let j=0;j<b.length;j++){
      if(siteLayoutSegmentsCross(a1,a2,b[j],b[(j+1)%b.length]))return true;
    }
  }
  if(siteLayoutPointInRing(a[0],b))return true;
  if(siteLayoutPointInRing(b[0],a))return true;
  return false;
}
function siteLayoutFootprintPoints(footprint){
  if(!footprint||!Array.isArray(footprint.corners))return [];
  return footprint.corners.map(pt=>({lat:Number(pt.lat),lng:Number(pt.lng)})).filter(pt=>Number.isFinite(pt.lat)&&Number.isFinite(pt.lng));
}
function siteLayoutShowOverlapWarning(show){
  let el=document.querySelector('#siteLayoutOverlapWarning');
  if(!el){
    const status=document.querySelector('#siteLayoutStatus');
    if(!status)return;
    el=document.createElement('p');
    el.id='siteLayoutOverlapWarning';
    el.className='site-layout-overlap-warning';
    el.setAttribute('role','alert');
    status.insertAdjacentElement('afterend',el);
  }
  el.hidden=!show;
  el.textContent=show?SITE_LAYOUT_OVERLAP_WARNING:'';
}
async function siteLayoutCheckExistingBuildingOverlap(p){
  const footprint=p&&p.facts&&p.facts.buildingFootprint;
  const points=siteLayoutFootprintPoints(footprint);
  if(!p||points.length<3||!footprint.center)return;
  const width=Number(footprint.width)||20,length=Number(footprint.length)||20;
  const radius=Math.min(180,Math.max(40,Math.ceil(Math.hypot(width,length)/2)+25));
  const key=[footprint.center.lat,footprint.center.lng,width,length,footprint.angle].join('|');
  if(p.facts.existingBuildingOverlapKey===key&&(p.facts.existingBuildingOverlap==='yes'||p.facts.existingBuildingOverlap==='no')){siteLayoutShowOverlapWarning(p.facts.existingBuildingOverlap==='yes');return}
  if(p.facts.existingBuildingOverlapKey&&p.facts.existingBuildingOverlapKey!==key){delete p.facts.existingBuildingOverlap;delete p.facts.existingBuildingOverlapKey;siteLayoutShowOverlapWarning(false)}
  try{
    const res=await fetch('/api/existing-buildings?lat='+encodeURIComponent(footprint.center.lat)+'&lng='+encodeURIComponent(footprint.center.lng)+'&radiusM='+radius);
    let data=await res.json();
    if(!data||data.status!=='ok'){const again=await fetch('/api/existing-buildings?lat='+encodeURIComponent(footprint.center.lat)+'&lng='+encodeURIComponent(footprint.center.lng)+'&radiusM='+radius);data=await again.json()}
    if(!data||data.status!=='ok')return;
    const overlap=(data.buildings||[]).some(item=>siteLayoutPolygonsOverlap(points,item.ring||[]));
    p.facts.existingBuildingOverlap=overlap?'yes':'no';
    p.facts.existingBuildingOverlapKey=key;
    p.facts.existingBuildingSource='OpenStreetMap';
    save();
    siteLayoutShowOverlapWarning(overlap);
  }catch(err){
    // Leave any earlier result as it was. A failed lookup is not an all-clear.
  }
}
function confirmSiteLayoutBuilding(id){
const p=getP(id),dims=siteLayoutDims(p);
if(!p||!dims.ready)return alert('Add building width and length first.');
if(!activeSiteLayoutMarker)return alert('Wait for the site to load, or tap the map to place the building.');
const c=activeSiteLayoutMarker.getLngLat(),center={lat:c.lat,lng:c.lng};
const corners=metresToFootprintCorners(center,dims.width,dims.length,activeSiteLayoutAngle).map(point=>({lat:point[0],lng:point[1]}));
p.facts.buildingPosition=center;
p.facts.buildingFootprint={center,width:dims.width,length:dims.length,angle:normaliseSiteLayoutAngle(activeSiteLayoutAngle),corners};
p.facts.siteLayoutMapView=siteLayoutMapViewSnapshot();
p.facts.siteLayoutUiVersion='figma-site-layout-redesign-2026-11-02';
p.facts.buildingPositionStatus='confirmed';
p.facts.addressConfirmedOnly=false;
p.facts.siteLayoutStatus='in_progress';
p.facts.siteLayoutSiteAddress=String(p.address||'').trim();
p.history.push({at:now(),text:'Proposed building position confirmed in Site Layout ('+dims.width+' m × '+dims.length+' m, '+Math.round(activeSiteLayoutAngle)+'°)'});
if(typeof pcBuildingRegsRun==='function')pcBuildingRegsRun(p);
// Re-run any saved regs-checker results so boundary findings follow the new layout.
if(p.backgroundChecks&&p.backgroundChecks.regsChecker&&typeof runRegsChecker==='function')runRegsChecker(p);
save();
activeSiteLayoutBuildingConfirmed=true;
configureSiteLayoutMapInteractions();
siteLayoutStatus('Building confirmed.');
siteLayoutShowOverlapWarning(p.facts.existingBuildingOverlap==='yes');
siteLayoutCheckExistingBuildingOverlap(p);
siteLayoutBoundaryStatus('');
refreshSiteLayoutBoundaryUI();
document.querySelector('#siteLayoutBoundaryStep')?.scrollIntoView({behavior:'smooth',block:'nearest'})
}
function editSiteLayoutBuilding(){
if(!activeSiteLayoutMarker)return;
activeSiteLayoutBuildingConfirmed=false;
const p=getP(activeSiteLayoutProjectId);
if(p){p.facts=p.facts||{};p.facts.siteLayoutStatus='in_progress';save()}
configureSiteLayoutMapInteractions();
siteLayoutStatus('Move or rotate, then confirm.');
refreshSiteLayoutBoundaryUI()
}
function undoSiteLayoutBoundaryPoint(){
if(activeSiteLayoutBoundaryDraft.length){
 activeSiteLayoutBoundaryDraft.pop();
 siteLayoutBoundaryStatus(activeSiteLayoutBoundaryDraft.length?'Point removed.':'Nothing drawn.')
}else if(activeSiteLayoutBoundaries.length){
 invalidateSiteLayoutHandoff();
 activeSiteLayoutBoundaries.pop();
 siteLayoutBoundaryStatus('Boundary removed.')
}
redrawSiteLayoutBoundaries();
refreshSiteLayoutBoundaryUI()
}
function finishSiteLayoutBoundary(){
if(activeSiteLayoutBoundaryDraft.length<3){siteLayoutBoundaryStatus('Add at least 3 points to make a closed site boundary.');return}
// The boundary is a closed shape: the last point joins the first.
const first=activeSiteLayoutBoundaryDraft[0],last=activeSiteLayoutBoundaryDraft[activeSiteLayoutBoundaryDraft.length-1];
if(first.lat!==last.lat||first.lng!==last.lng)activeSiteLayoutBoundaryDraft.push({lat:first.lat,lng:first.lng});
// Keep the page where it is: disabling the focused Done button and changing the status text must not scroll the page.
const keepX=window.scrollX,keepY=window.scrollY;
setTimeout(()=>window.scrollTo(keepX,keepY),0);
activeSiteLayoutBoundaries.push(activeSiteLayoutBoundaryDraft.map(point=>({lat:point.lat,lng:point.lng})));
activeSiteLayoutBoundaryDraft=[];
redrawSiteLayoutBoundaries();
siteLayoutBoundaryStatus('Boundary drawn. Confirm site layout when you are happy with it.');
refreshSiteLayoutBoundaryUI();
window.scrollTo(keepX,keepY)
}
// 12 Dec 2026: drawing the site boundary is mandatory. The Skip button is removed; confirming with no boundary is blocked.
const SITE_LAYOUT_BOUNDARY_REQUIRED='Please finish your boundary all the way round and click your first point to close it.';
function confirmSiteLayout(id){
const p=getP(id),dims=siteLayoutDims(p);
if(!p||!dims.ready)return alert('Building width and length are required.');
if(!activeSiteLayoutBuildingConfirmed||!p.facts.buildingFootprint?.center)return alert('Confirm the building position first.');
// A finished-enough draft is kept, a stray single point is dropped. Unmarked sides stay need info.
if(activeSiteLayoutBoundaryDraft.length>=3)finishSiteLayoutBoundary();
else if(activeSiteLayoutBoundaryDraft.length){activeSiteLayoutBoundaryDraft=[];redrawSiteLayoutBoundaries()}
const count=activeSiteLayoutBoundaries.length;
if(!count){siteLayoutBoundaryStatus(SITE_LAYOUT_BOUNDARY_REQUIRED);refreshSiteLayoutBoundaryUI();return}
// Saved with the project for Stage 2: the drawn lines, their types (same order; blank = not answered) and, via pcBuildingRegsRun
// below, the per-wall distances at backgroundChecks.buildingRegs.boundaryDistances / facingBoundaryDistances.
const savedTypes=Array.isArray(p.facts.relevantBoundaryTypes)?p.facts.relevantBoundaryTypes:[];
p.facts.relevantBoundaries=activeSiteLayoutBoundaries.map(line=>line.map(point=>({lat:point.lat,lng:point.lng})));
p.facts.relevantBoundaryTypes=activeSiteLayoutBoundaries.map((line,index)=>typeof savedTypes[index]==='string'?savedTypes[index]:'');
// Site area (m²) from the closed boundary, worked out in the background and kept for Stage 2 only. The optional entrance is saved alongside.
const areaM2=typeof siteAreaM2FromFacts==='function'?siteAreaM2FromFacts({relevantBoundaries:p.facts.relevantBoundaries}):0;
if(areaM2>0)p.facts.siteAreaM2=Math.round(areaM2);else delete p.facts.siteAreaM2;
if(activeSiteLayoutEntrance)p.facts.siteEntrance={lat:activeSiteLayoutEntrance.lat,lng:activeSiteLayoutEntrance.lng};else delete p.facts.siteEntrance;
p.facts.siteBoundaryStatus='confirmed';
p.facts.siteLayoutStatus='confirmed';
p.facts.siteLayoutSiteAddress=String(p.address||'').trim();
p.facts.siteLayoutMapView=siteLayoutMapViewSnapshot();
p.facts.siteLayoutUiVersion='figma-site-layout-redesign-2026-11-02';
p.facts.siteLayoutConfirmedAt=now();
p.history.push({at:now(),text:'Site Layout confirmed with '+count+' boundar'+(count===1?'y':'ies')});
if(typeof pcBuildingRegsRun==='function')pcBuildingRegsRun(p);
// Re-run any saved regs-checker results so boundary findings follow the new layout.
if(p.backgroundChecks&&p.backgroundChecks.regsChecker&&typeof runRegsChecker==='function')runRegsChecker(p);
save();
siteLayoutBoundaryStatus('Saved.');
refreshSiteLayoutBoundaryUI()
}
function siteLayoutMainAction(id){
const step=siteLayoutStep();
if(step==='building')return confirmSiteLayoutBuilding(id);
if(step==='boundaries')return confirmSiteLayout(id);
route('buildingLayout',id)
}
function siteLayout(id){
if(!requireUser())return;const p=getP(id);if(!p)return route('dashboard');
document.body.dataset.page='siteLayout';
const facts=projectFacts(p),dims=siteLayoutDims(p),saved=facts.buildingFootprint,savedView=facts.siteLayoutMapView;
if(activeSiteLayoutMap){try{activeSiteLayoutMap.remove()}catch(e){}}
activeSiteLayoutMap=null;activeSiteLayoutMarker=null;activeSiteLayoutOrigin=null;activeSiteLayoutBoundaryDraft=[];activeSiteLayoutRotateHandle=null;activeSiteLayoutEntrance=null;activeSiteLayoutEntranceMarker=null;activeSiteLayoutPlacingEntrance=false;
activeSiteLayoutProjectId=id;
measureMode=null;measurePoints=[];
const currentSiteAddress=normaliseSiteAddress(p.address),savedSiteAddress=normaliseSiteAddress(facts.siteLayoutSiteAddress);
const restoreSavedBuilding=['in_progress','confirmed'].includes(facts.siteLayoutStatus)&&facts.buildingPositionStatus==='confirmed'&&Boolean(saved?.center)&&Boolean(savedSiteAddress)&&savedSiteAddress===currentSiteAddress;
const restoreConfirmedLayout=facts.siteLayoutStatus==='confirmed'&&restoreSavedBuilding;
activeSiteLayoutAngle=restoreSavedBuilding?(Number(saved?.angle)||0):SITE_LAYOUT_DEFAULT_ANGLE;
activeSiteLayoutBaseLayer=['satellite','street'].includes(savedView?.baseLayer)?savedView.baseLayer:'satellite';
activeSiteLayoutBoundaries=restoreConfirmedLayout&&Array.isArray(facts.relevantBoundaries)?facts.relevantBoundaries.filter(line=>Array.isArray(line)&&line.length>=2).map(line=>line.map(point=>({lat:Number(point.lat),lng:Number(point.lng)}))):[];
const savedMatches=restoreSavedBuilding&&dims.ready&&Number(saved.width)===dims.width&&Number(saved.length)===dims.length;
activeSiteLayoutBuildingConfirmed=Boolean(savedMatches);
if(!dims.ready){
 app.innerHTML=`<main class="container stage1-workspace site-layout-page">${projectJourneyNav(p,"siteLayout","yourProject")}<section class="stage1-technical-header site-layout-intro"><div><div class="eyebrow">Stage 1 · Site Layout</div><h1>Position your proposed building</h1><p>This page uses the building width and length already saved in your project. Add the missing dimensions before using the site map.</p></div></section><section class="stage1-tech-card"><h2>Building dimensions required</h2><p>${!Number.isFinite(dims.length)||dims.length<=0?'Building length is missing. ':''}${!Number.isFinite(dims.width)||dims.width<=0?'Building width / clear span is missing.':''}</p><button class="btn green" onclick="route('stage1Workspace','${p.id}')">Back to Project Overview</button></section></main>`;
 return
}
const addressText=String(p.address||'').trim();
const changedDimensions=restoreSavedBuilding&&!savedMatches;
// Set by render() when a later Stage 1 page was blocked because no site boundary is drawn.
const gateMessage=typeof siteLayoutGateMessage==='string'?siteLayoutGateMessage:'';
if(gateMessage)siteLayoutGateMessage='';
app.innerHTML=`<main class="container stage1-workspace site-layout-page site-layout-workspace site-layout-redesign">
${projectJourneyNav(p,"siteLayout","yourProject")}
<section class="stage1-technical-header site-layout-intro site-layout-redesign-hero" aria-labelledby="siteLayoutTitle">
 <div><div class="eyebrow">Stage 1 · Site Layout</div><h1 id="siteLayoutTitle">Position your building</h1><p>Place the footprint, then draw your site boundary.</p></div>
 <dl class="site-layout-project-summary"><div><dt>Site</dt><dd>${esc(addressText||'No address')}</dd></div><div><dt>Building</dt><dd class="site-layout-dimensions"><strong>${esc(String(dims.width))} m wide × ${esc(String(dims.length))} m long</strong></dd></div></dl>
</section>
<section class="stage1-tech-card site-layout-map-card">
 ${gateMessage?'<div class="site-layout-warning" role="alert">'+esc(gateMessage)+'</div>':''}
 ${changedDimensions?'<div class="site-layout-warning">Dimensions changed. Confirm the position again.</div>':''}
 <p id="siteLayoutAddressStatus" class="site-layout-note" role="status" aria-live="polite">Locating site…</p>
 <p class="site-layout-note" id="siteLayoutMapNote">${siteLayoutIsTouchDevice()?SITE_LAYOUT_NOTE_TOUCH:SITE_LAYOUT_NOTE_MOUSE}</p>
 <details class="site-layout-map-config">
  <summary>Map options</summary>
  <div class="site-layout-config-grid">
   <fieldset><legend>Base map</legend><label><input type="radio" name="siteLayoutMapLayer" value="satellite" ${activeSiteLayoutBaseLayer==='satellite'?'checked':''} onclick="setSiteLayoutBaseLayer('satellite')"> Satellite</label><label><input type="radio" name="siteLayoutMapLayer" value="street" ${activeSiteLayoutBaseLayer==='street'?'checked':''} onclick="setSiteLayoutBaseLayer('street')"> Street</label></fieldset>
   <fieldset><legend>Layers</legend><label><input type="checkbox" checked onchange="setSiteLayoutBuildingVisibility(this.checked)"> Building</label><label><input type="checkbox" checked onchange="setSiteLayoutBoundaryVisibility(this.checked)"> Boundaries</label></fieldset>
   <dl><div><dt>Rotation</dt><dd id="siteLayoutBuildingAngle">${Math.round(activeSiteLayoutAngle)}°</dd></div><div><dt>Zoom</dt><dd id="siteLayoutMapZoom">—</dd></div></dl>
  </div>
 </details>
 <div class="site-layout-map-frame">
  <div id="siteLayoutMap" class="mapbox site-layout-map${restoreConfirmedLayout?'':' is-locating'}" aria-label="Site map"></div>
  <div id="siteLayoutNorth" class="site-layout-north" role="img" aria-label="North arrow: points to true north"><svg viewBox="0 0 24 30" width="22" height="26" aria-hidden="true"><path d="M12 1 20 20 12 16 4 20Z" fill="#c0392b" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg><b>N</b></div>
  <div class="site-layout-map-key" aria-hidden="true"><span><i class="is-building"></i> Building</span><span><i class="is-boundary"></i> Boundary</span></div>
 </div>
 <p id="siteLayoutStatus" class="map-status">${savedMatches?'Saved position loaded.':'Drag the green handle to move. Drag ↻ to rotate.'}</p>
 <p id="siteLayoutHelper" class="site-layout-helper-note" role="note" aria-live="polite">${SITE_LAYOUT_HELPER[siteLayoutStep()]}</p>
 <p id="siteLayoutOverlapWarning" class="site-layout-overlap-warning" role="alert" ${facts.existingBuildingOverlap==='yes'?'':'hidden'}>${facts.existingBuildingOverlap==='yes'?SITE_LAYOUT_OVERLAP_WARNING:''}</p>
 <div id="siteLayoutBuildingConfirmedState" class="site-layout-building-confirmed" ${activeSiteLayoutBuildingConfirmed?'':'hidden'}><strong>✓ Building confirmed</strong><button class="btn secondary" onclick="editSiteLayoutBuilding()">Edit</button></div>
 <p class="site-layout-disclaimer">Approximate layout only, not surveyed or approved.</p>
</section>
<section id="siteLayoutBoundaryStep" class="stage1-tech-card site-layout-boundary-card" ${activeSiteLayoutBuildingConfirmed?'':'hidden'}>
 <h2>Mark your site boundary</h2>
 <p id="siteLayoutBoundaryCount" class="map-status"></p>
 <p id="siteLayoutBoundaryStatus" class="map-status"></p>
 <div class="site-layout-boundary-controls"><button id="undoSiteLayoutBoundaryBtn" type="button" class="btn secondary" onclick="undoSiteLayoutBoundaryPoint()">Undo</button><button id="finishSiteLayoutBoundaryBtn" type="button" class="btn secondary" onclick="finishSiteLayoutBoundary()">Done</button></div>
 <div class="site-layout-boundary-controls site-layout-entrance-controls"><button id="siteLayoutEntranceBtn" aria-describedby="siteLayoutEntranceHelp" type="button" class="btn secondary" aria-pressed="false" onclick="toggleSiteLayoutEntranceMode()">Mark site entrance (optional)</button><button id="siteLayoutEntranceRemoveBtn" type="button" class="btn secondary" onclick="removeSiteLayoutEntrance()" hidden>Remove</button></div>
 <p id="siteLayoutEntranceHelp" class="site-layout-entrance-help">Optional: click where vehicles enter the site.</p>
</section>
<div class="site-layout-sticky-actions">
 <span id="siteLayoutActionSummary"></span>
 <button id="siteLayoutMainBtn" type="button" class="btn green" onclick="siteLayoutMainAction('${esc(id)}')">Confirm building position</button>
</div>
</main>`;
if(restoreSavedBuilding)siteLayoutCheckExistingBuildingOverlap(p);
const restoredCenter=restoreSavedBuilding?{lat:Number(saved.center.lat),lng:Number(saved.center.lng)}:null;
const mapCenter=savedView?.center&&restoreSavedBuilding?{lat:Number(savedView.center.lat),lng:Number(savedView.center.lng)}:(restoredCenter||{lat:54.5,lng:-3});
const mapZoom=Number.isFinite(Number(savedView?.zoom))&&restoreSavedBuilding?Number(savedView.zoom):(restoreSavedBuilding?19:6);
// Map bearing is view state: restore the saved view's bearing alongside the saved building. The building angle is stored separately (real-world).
const mapBearing=restoreSavedBuilding&&Number.isFinite(Number(savedView?.bearing))?Number(savedView.bearing):0;
try{
 activeSiteLayoutMap=createProjectCheckMap('siteLayoutMap',mapCenter,mapZoom,mapBearing);
}catch(error){
 const host=document.querySelector('#siteLayoutMap');
 host.textContent='';
 if(restoreConfirmedLayout&&savedView?.center&&saved.corners?.length===4){
  host.setAttribute('role','img');
  renderConfirmedSitePlan(host,savedView,savedView.center,saved.corners,activeSiteLayoutBoundaries,false,facts.siteEntrance);
 }
 document.querySelector('#siteLayoutAddressStatus').textContent='Map unavailable. '+(restoreConfirmedLayout?'Your saved layout is kept.':'A working map is needed to edit.');
  document.querySelector('.site-layout-map-config').inert=true;
 document.querySelector('.site-layout-sticky-actions').hidden=true;
 document.querySelectorAll('.site-layout-boundary-controls').forEach(el=>{el.inert=true});
 document.querySelector('#siteLayoutBuildingConfirmedState button').disabled=true;
 if(!restoreConfirmedLayout)document.querySelector('#siteLayoutBoundaryStep').hidden=true;
 return
}
activeMeasureMap=activeSiteLayoutMap;
activeSiteLayoutMap.on('load',()=>{setSiteLayoutBaseLayer(activeSiteLayoutBaseLayer);redrawSiteLayoutBoundaries();updateSiteLayoutReadouts()});
activeSiteLayoutMap.on('moveend',updateSiteLayoutReadouts);
activeSiteLayoutMap.on('rotate',updateSiteLayoutNorth);updateSiteLayoutNorth();
activeSiteLayoutMap.on('zoomend',updateSiteLayoutReadouts);
if(restoredCenter){
 placeSiteLayoutBuilding(p,restoredCenter);
 // Restored layouts: fit the map to the building, handle, boundary and entrance (also once the map has loaded and has its final size).
 if(restoreConfirmedLayout&&facts.siteEntrance&&Number.isFinite(Number(facts.siteEntrance.lat))&&Number.isFinite(Number(facts.siteEntrance.lng)))setSiteLayoutEntrance({lat:Number(facts.siteEntrance.lat),lng:Number(facts.siteEntrance.lng)},true);
 fitSiteLayoutMapToContent();
 activeSiteLayoutMap.once('load',fitSiteLayoutMapToContent)
}
activeSiteLayoutMap.on('click',event=>{
 const point={lat:event.lngLat.lat,lng:event.lngLat.lng};
 if(activeSiteLayoutBuildingConfirmed){
  if(activeSiteLayoutPlacingEntrance){
   if(siteLayoutStep()==='done')invalidateSiteLayoutHandoff();
   setSiteLayoutEntrance(point);activeSiteLayoutPlacingEntrance=false;
   document.querySelector('#siteLayoutMap')?.classList.remove('is-placing-entrance');
   siteLayoutBoundaryStatus('Entrance marked. Drag it to move it. Confirm site layout when you are happy with it.');refreshSiteLayoutBoundaryUI();return
  }
  if(siteLayoutStep()==='done')invalidateSiteLayoutHandoff();
  // Clicking the first point (three or more points drawn) closes the outline: the first point is repeated as the last.
  const first=activeSiteLayoutBoundaryDraft[0];
  if(first&&activeSiteLayoutBoundaryDraft.length>=3){
   const a=activeSiteLayoutMap.project([first.lng,first.lat]),b=event.point;
   if(Math.hypot(a.x-b.x,a.y-b.y)<=SITE_LAYOUT_CLOSE_PIXELS){activeSiteLayoutBoundaryDraft.push({lat:first.lat,lng:first.lng});finishSiteLayoutBoundary();siteLayoutBoundaryStatus('Boundary closed. Confirm site layout when you are happy with it.');return}
  }
  activeSiteLayoutBoundaryDraft.push(point);redrawSiteLayoutBoundaries();
  siteLayoutBoundaryStatus(activeSiteLayoutBoundaryDraft.length<3?'Click each corner of your site boundary.':'Keep clicking each corner, then click the first point to close it.');refreshSiteLayoutBoundaryUI();return
 }
 if(!activeSiteLayoutMarker){placeSiteLayoutBuilding(p,point);siteLayoutStatus('Building placed. Drag to adjust.')}
});
redrawSiteLayoutBoundaries();
configureSiteLayoutMapInteractions();
refreshSiteLayoutBoundaryUI();
locateSiteLayoutAddress(id,!restoreSavedBuilding)
}

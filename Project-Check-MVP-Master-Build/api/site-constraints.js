// Site constraints from free official public data feeds, all four UK nations.
// GET /api/site-constraints?postcode=XX1 1XX[&lat=..&lng=..&nation=England|Wales|Scotland|Northern Ireland]
// Every feed runs in parallel with its own timeout. A feed that fails, times out or cannot be read is
// reported as need_info, NEVER as clear.
const UA='ProjectCheck/1.0 (site constraints check)';
const FEED_TIMEOUT_MS=7000;

async function getJson(url,opts){
  const response=await fetch(url,{headers:{'User-Agent':UA,'Accept':'application/json',...(opts&&opts.headers||{})},method:(opts&&opts.method)||'GET',body:opts&&opts.body,signal:AbortSignal.timeout(FEED_TIMEOUT_MS)});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const text=await response.text();
  let data;
  try{data=JSON.parse(text)}catch(e){throw new Error('Unreadable response')}
  if(data&&data.error)throw new Error('Service error');
  return data;
}
function qs(params){
  const out=[];
  Object.keys(params).forEach(key=>{
    const value=params[key];
    (Array.isArray(value)?value:[value]).forEach(v=>{if(v!==undefined&&v!==null)out.push(encodeURIComponent(key)+'='+encodeURIComponent(v))});
  });
  return out.join('&');
}
function haversineM(lat1,lng1,lat2,lng2){
  const R=6371000,rad=Math.PI/180,dLat=(lat2-lat1)*rad,dLng=(lng2-lng1)*rad;
  const a=Math.sin(dLat/2)**2+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(a));
}
function boxDeg(lat,lng,metres){
  const dLat=metres/111320,dLng=metres/(111320*Math.cos(lat*Math.PI/180));
  return {w:lng-dLng,s:lat-dLat,e:lng+dLng,n:lat+dLat};
}
function wktSquare(lat,lng,metres){
  const b=boxDeg(lat,lng,metres),f=n=>n.toFixed(6);
  return `POLYGON((${f(b.w)} ${f(b.s)},${f(b.e)} ${f(b.s)},${f(b.e)} ${f(b.n)},${f(b.w)} ${f(b.n)},${f(b.w)} ${f(b.s)}))`;
}
function parsePointWkt(text){
  const m=/POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i.exec(String(text||''));
  return m?{lng:Number(m[1]),lat:Number(m[2])}:null;
}
function titleCase(s){return String(s||'').toLowerCase().replace(/(^|[\s(\-/])([a-z])/g,(m,a,b)=>a+b.toUpperCase())}
function cleanText(s,max){const t=String(s==null?'':s).replace(/\s+/g,' ').trim();return t.length>(max||160)?t.slice(0,(max||160)-1)+'…':t}
function plural(n,one,many){return n===1?one:(many||one+'s')}
function round10(m){return m<25?'under 25 m':'about '+(Math.round(m/10)*10)+' m'}

const NEED_INFO_DETAIL='The official data service did not respond, so this could not be checked.';
function needInfo(id,name,detail,source,sourceUrl,checkLabel,checkUrl){return {id,name,status:'need_info',detail:detail||NEED_INFO_DETAIL,source,sourceUrl,checkLabel:checkLabel||'',checkUrl:checkUrl===undefined?sourceUrl:checkUrl}}
function flagged(id,name,detail,source,sourceUrl){return {id,name,status:'flagged',detail,source,sourceUrl}}
function clear(id,name,detail,source,sourceUrl){return {id,name,status:'clear',detail,source,sourceUrl}}
// Verified official map for each check, used for the "Check on ..." fallback button.
const PD_MAP={label:'planning.data.gov.uk map',url:'https://www.planning.data.gov.uk/map/'};
const CHECKS={
  England:{_default:PD_MAP,flood_zone:{label:'Flood Map for Planning',url:'https://flood-map-for-planning.service.gov.uk/location'},coal_mining:{label:'Mining Remediation Authority Map Viewer',url:'https://datamine-cauk.hub.arcgis.com/'}},
  Wales:{conservation_area:{label:'DataMapWales',url:'https://datamap.gov.wales/'},listed_building:{label:'Cadw Cof Cymru',url:'https://cadw.gov.wales/advice-support/cof-cymru'},scheduled_monument:{label:'Cadw Cof Cymru',url:'https://cadw.gov.wales/advice-support/cof-cymru'},flood_zone:{label:'Natural Resources Wales Flood Map for Planning',url:'https://flood-map-for-planning.naturalresources.wales/'},coal_mining:{label:'Mining Remediation Authority Map Viewer',url:'https://datamine-cauk.hub.arcgis.com/'}},
  Scotland:{_default:{label:'Historic Environment Scotland portal',url:'https://portal.historicenvironment.scot/'},flood_zone:{label:'SEPA flood map',url:'https://map.sepa.org.uk/floodmap/map.htm'},coal_mining:{label:'Mining Remediation Authority Map Viewer',url:'https://datamine-cauk.hub.arcgis.com/'}},
  'Northern Ireland':{listed_building:{label:'Historic Environment Map Viewer',url:'https://www.communities-ni.gov.uk/services/historic-environment-map-viewer'},scheduled_monument:{label:'Historic Environment Map Viewer',url:'https://www.communities-ni.gov.uk/services/historic-environment-map-viewer'},flood_zone:{label:'Flood Maps NI',url:'https://www.infrastructure-ni.gov.uk/topics/flood-maps-ni'}}
};
function checkFor(nation,id){const n=CHECKS[nation]||{};return n[id]||n._default||null}
// Adds checkLabel/checkUrl to every finding (used by the Stage 2 "Check on ..." button for need_info).
function withCheck(nation,finding){
  const c=checkFor(nation,finding.id);
  if(finding.status==='need_info'){
    if(finding.checkLabel===''&&finding.checkUrl===null)return finding;
    return {...finding,checkLabel:c?c.label:'',checkUrl:c?c.url:''};
  }
  return {...finding,checkLabel:c?c.label:'',checkUrl:c?c.url:''};
}

// ---------- England ----------
const PD_BASE='https://www.planning.data.gov.uk/entity.json';
const PD_AREAS=[
  {dataset:'conservation-area',id:'conservation_area',name:'Conservation area',verb:'inside a',art:'inside a',noun:'conservation area',patchy:true},
  {dataset:'green-belt',id:'green_belt',name:'Green Belt',verb:'in the',art:'in the',noun:'Green Belt',patchy:false},
  {dataset:'article-4-direction-area',id:'article_4',name:'Article 4 direction',verb:'inside an',art:'inside an',noun:'Article 4 direction area',patchy:true},
  {dataset:'area-of-outstanding-natural-beauty',id:'aonb',name:'Area of Outstanding Natural Beauty',verb:'inside an',art:'inside an',noun:'Area of Outstanding Natural Beauty (National Landscape)',patchy:false},
  {dataset:'tree-preservation-zone',id:'tree_preservation',name:'Tree Preservation Order area',verb:'inside a',art:'inside a',noun:'tree preservation zone',patchy:true},
  {dataset:'brownfield-land',id:'brownfield',name:'Brownfield land',verb:'on or next to',art:'on',noun:'site on the council brownfield land register',patchy:true}
];
const PD_SOURCE='planning.data.gov.uk (Ministry of Housing, Communities and Local Government)';
function pdUrl(dataset){return 'https://www.planning.data.gov.uk/dataset/'+dataset}
const PATCHY_CLEAR=' Some councils have not published this data yet, so check with the council.';

async function englandAreaFindings(lat,lng){
  const url=PD_BASE+'?'+qs({geometry:wktSquare(lat,lng,50),geometry_relation:'intersects',dataset:PD_AREAS.map(d=>d.dataset),limit:100,field:['name','dataset','reference','documentation-url']});
  const data=await getJson(url);
  if(!data||!Array.isArray(data.entities))throw new Error('Unreadable response');
  return PD_AREAS.map(def=>{
    const hits=data.entities.filter(e=>e.dataset===def.dataset);
    if(hits.length){
      const names=[...new Set(hits.map(h=>cleanText(h.name,80)).filter(Boolean))].slice(0,3);
      const label=def.dataset==='brownfield-land'?'The site is on or very close to land on the council brownfield land register.':`The site falls ${def.verb} ${def.noun}${names.length&&def.dataset==='conservation-area'?' ('+names.join(', ')+')':''}.`;
      return flagged(def.id,def.name,label,PD_SOURCE,pdUrl(def.dataset));
    }
    return clear(def.id,def.name,(def.dataset==='brownfield-land'?'The site is not on or next to land on the council brownfield land register in the national public data.':`The site is not ${def.art} ${def.noun} in the national public data.`)+(def.patchy?PATCHY_CLEAR:''),PD_SOURCE,pdUrl(def.dataset));
  });
}
async function englandHeritageFindings(lat,lng){
  const url=PD_BASE+'?'+qs({geometry:wktSquare(lat,lng,250),geometry_relation:'intersects',dataset:['listed-building','scheduled-monument'],limit:100,field:['name','dataset','point','reference','documentation-url','listed-building-grade']});
  const data=await getJson(url);
  if(!data||!Array.isArray(data.entities))throw new Error('Unreadable response');
  const near=data.entities.map(e=>{const p=parsePointWkt(e.point);return {e,d:p?haversineM(lat,lng,p.lat,p.lng):null}}).filter(x=>x.d===null||x.d<=250).sort((a,b)=>(a.d??1e9)-(b.d??1e9));
  const out=[];
  [['listed-building','listed_building','Listed buildings nearby','listed building','Listed buildings'],['scheduled-monument','scheduled_monument','Scheduled monument nearby','scheduled monument','Scheduled monuments']].forEach(([ds,id,name,noun])=>{
    const list=near.filter(x=>x.e.dataset===ds);
    if(list.length){
      const first=list[0],more=data.count_is_capped?'at least ':'';
      out.push(flagged(id,name,`${more}${list.length} ${plural(list.length,noun)} within about 250 m; nearest: ${titleCase(cleanText(first.e.name,90))}${first.e['listed-building-grade']?' (grade '+cleanText(first.e['listed-building-grade'],6)+')':''}${first.d!==null?', '+round10(first.d)+' away':''}.`,PD_SOURCE,first.e['documentation-url']||pdUrl(ds)));
    }else out.push(clear(id,name,`No ${noun}s found within about 250 m in the national public data.`,PD_SOURCE,pdUrl(ds)));
  });
  return out;
}
const EA_WFS='https://environment.data.gov.uk/spatialdata/flood-map-for-planning-flood-zones/wfs';
const EA_LAYER='dataset-04532375-a198-476e-985e-0579a0a11b47:Flood_Zones_2_3_Rivers_and_Sea';
async function englandFloodFindings(lat,lng){
  const b=boxDeg(lat,lng,6);
  const url=EA_WFS+'?'+qs({service:'WFS',version:'2.0.0',request:'GetFeature',typeNames:EA_LAYER,outputFormat:'application/json',count:10,propertyName:'flood_zone,flood_source',bbox:`${b.s},${b.w},${b.n},${b.e},urn:ogc:def:crs:EPSG::4326`});
  const data=await getJson(url);
  if(!data||!Array.isArray(data.features))throw new Error('Unreadable response');
  const zones=data.features.map(f=>String(f.properties&&f.properties.flood_zone||'').toUpperCase());
  const src='Environment Agency Flood Map for Planning',link='https://flood-map-for-planning.service.gov.uk/location';
  if(zones.includes('FZ3'))return [flagged('flood_zone','Flood zone','The site is in Flood Zone 3 (high probability of flooding from rivers or the sea).',src,link)];
  if(zones.includes('FZ2'))return [flagged('flood_zone','Flood zone','The site is in Flood Zone 2 (medium probability of flooding from rivers or the sea).',src,link)];
  return [clear('flood_zone','Flood zone','The site is in Flood Zone 1 (low probability of river or sea flooding). Surface water and groundwater flooding are not covered by this map.',src,link)];
}

// ---------- Wales ----------
const DMW='https://datamap.gov.wales/geoserver/ows';
const DMW_SOURCE='DataMapWales (Welsh Government, Cadw, Natural Resources Wales)',DMW_URL='https://datamap.gov.wales/';
async function walesWfs(layer,b,extra){
  const url=DMW+'?'+qs({service:'WFS',version:'2.0.0',request:'GetFeature',typeNames:layer,outputFormat:'application/json',count:100,srsName:'EPSG:4326',bbox:`${b.w},${b.s},${b.e},${b.n},EPSG:4326`,...(extra||{})});
  const data=await getJson(url);
  if(!data||!Array.isArray(data.features))throw new Error('Unreadable response');
  return data;
}
function firstPoint(geom){
  let c=geom&&geom.coordinates;
  while(Array.isArray(c)&&Array.isArray(c[0]))c=c[0];
  return Array.isArray(c)&&c.length>=2&&typeof c[0]==='number'?{lng:c[0],lat:c[1]}:null;
}
async function walesConservation(lat,lng){
  const data=await walesWfs('geonode:conservation_areas_wales',boxDeg(lat,lng,10));
  if(data.features.length){
    const names=[...new Set(data.features.map(f=>cleanText(f.properties&&f.properties.sitename,80)).filter(Boolean))].slice(0,3);
    return [flagged('conservation_area','Conservation area',`The site falls inside a conservation area${names.length?': '+names.join(', '):''}.`,DMW_SOURCE,DMW_URL)];
  }
  return [clear('conservation_area','Conservation area','The site is not inside a conservation area in the Welsh public data.',DMW_SOURCE,DMW_URL)];
}
async function walesPointLayer(layer,lat,lng,id,name,noun,nameField){
  const data=await walesWfs(layer,boxDeg(lat,lng,250));
  const list=data.features.map(f=>{const p=firstPoint(f.geometry);return {f,d:p?haversineM(lat,lng,p.lat,p.lng):null}}).filter(x=>x.d===null||x.d<=250).sort((a,b)=>(a.d??1e9)-(b.d??1e9));
  if(list.length){
    const first=list[0],props=first.f.properties||{};
    return [flagged(id,name,`${list.length>=100?'At least ':''}${list.length} ${plural(list.length,noun)} within about 250 m; nearest: ${cleanText(props[nameField],90)}${props.Grade?' (grade '+cleanText(props.Grade,6)+')':''}${first.d!==null?', '+round10(first.d)+' away':''}.`,DMW_SOURCE,props.Report||DMW_URL)];
  }
  return [clear(id,name,`No ${noun}s found within about 250 m in the Welsh public data.`,DMW_SOURCE,DMW_URL)];
}
async function walesFlood(lat,lng){
  const b=boxDeg(lat,lng,6);
  const parts=await Promise.allSettled([
    walesWfs('inspire-nrw:NRW_FLOOD_RISK_FROM_RIVERS',b,{propertyName:'risk'}),
    walesWfs('inspire-nrw:NRW_FLOOD_RISK_FROM_SEA',b,{propertyName:'risk'})
  ]);
  const labels=['rivers','the sea'],src='Natural Resources Wales flood risk maps',link='https://flood-map-for-planning.naturalresources.wales/';
  const rank={'high':3,'medium':2,'low':1,'very low':0};
  let worst=-1,worstLabel='',failed=false;
  parts.forEach((p,i)=>{
    if(p.status!=='fulfilled'){failed=true;return}
    p.value.features.forEach(f=>{const r=rank[String(f.properties&&f.properties.risk||'').toLowerCase()];if(r!==undefined&&r>worst){worst=r;worstLabel=String(f.properties.risk).toLowerCase()+' risk of flooding from '+labels[i]}});
    // a worst of 3/2 from either source is enough to flag; keep scanning the other source for a higher one
  });
  if(worst>=2)return [flagged('flood_zone','Flood risk',`The site is in an area at ${worstLabel}.`+(failed?' One of the two flood maps did not respond, so the other source could not be checked.':''),src,link)];
  if(failed)return [needInfo('flood_zone','Flood risk',NEED_INFO_DETAIL,src,link)];
  return [clear('flood_zone','Flood risk',worst===1?'The site is in an area at low risk of flooding from rivers or the sea.':'The site is not in a mapped river or sea flood risk area. Surface water flooding is not covered by this check.',src,link)];
}

// ---------- Scotland ----------
const HES='https://inspire.hes.scot/arcgis/rest/services/HES';
const HES_SOURCE='Historic Environment Scotland',HES_URL='https://portal.historicenvironment.scot/';
async function arcQuery(base,lat,lng,metres,params){
  const url=base+'/query?'+qs({geometry:`${lng},${lat}`,geometryType:'esriGeometryPoint',inSR:4326,outSR:4326,spatialRel:'esriSpatialRelIntersects',distance:metres,units:'esriSRUnit_Meter',f:'json',...(params||{})});
  const data=await getJson(url);
  if(!data||(!Array.isArray(data.features)&&typeof data.count!=='number'))throw new Error('Unreadable response');
  return data;
}
function arcNearest(features,lat,lng){
  return (features||[]).map(f=>{const g=f.geometry,p=g&&typeof g.x==='number'?{lng:g.x,lat:g.y}:(g&&g.rings?firstPoint({coordinates:g.rings}):null);return {f,d:p?haversineM(lat,lng,p.lat,p.lng):null}}).sort((a,b)=>(a.d??1e9)-(b.d??1e9));
}
async function scotlandListed(lat,lng){
  const data=await arcQuery(HES+'/Listed_Buildings/MapServer/0',lat,lng,250,{outFields:'DES_TITLE,CATEGORY,LINK',returnGeometry:'true',});
  const list=arcNearest(data.features,lat,lng);
  if(list.length){
    const a=list[0].f.attributes||{};
    return [flagged('listed_building','Listed buildings nearby',`${data.exceededTransferLimit?'At least ':''}${list.length} listed ${plural(list.length,'building')} within about 250 m; nearest: ${titleCase(cleanText(a.DES_TITLE,90))}${a.CATEGORY?' (category '+cleanText(a.CATEGORY,4)+')':''}${list[0].d!==null?', '+round10(list[0].d)+' away':''}.`,HES_SOURCE,a.LINK||HES_URL)];
  }
  return [clear('listed_building','Listed buildings nearby','No listed buildings found within about 250 m in the Historic Environment Scotland data.',HES_SOURCE,HES_URL)];
}
async function scotlandConservation(lat,lng){
  const data=await arcQuery(HES+'/Conservation_Areas/MapServer/0',lat,lng,0,{outFields:'DES_TITLE,LINK',returnGeometry:'false'});
  if(data.features.length){
    const names=[...new Set(data.features.map(f=>cleanText(f.attributes&&f.attributes.DES_TITLE,80)).filter(Boolean))].slice(0,3);
    return [flagged('conservation_area','Conservation area',`The site falls inside a conservation area${names.length?': '+names.join(', '):''}.`,HES_SOURCE,HES_URL)];
  }
  return [clear('conservation_area','Conservation area','The site is not inside a conservation area in the Historic Environment Scotland data.',HES_SOURCE,HES_URL)];
}
async function scotlandMonuments(lat,lng){
  const data=await arcQuery(HES+'/Scheduled_Monuments/MapServer/0',lat,lng,250,{outFields:'DES_TITLE,LINK',returnGeometry:'false'});
  if(data.features.length){
    const a=data.features[0].attributes||{};
    return [flagged('scheduled_monument','Scheduled monument nearby',`${data.features.length} scheduled ${plural(data.features.length,'monument')} within about 250 m, including ${cleanText(a.DES_TITLE,90)}.`,HES_SOURCE,a.LINK||HES_URL)];
  }
  return [clear('scheduled_monument','Scheduled monument nearby','No scheduled monuments found within about 250 m in the Historic Environment Scotland data.',HES_SOURCE,HES_URL)];
}
const SEPA='https://map.sepa.org.uk/server/rest/services/Open';
const SEPA_SOURCE='Scottish Environment Protection Agency (SEPA) flood maps',SEPA_URL='https://map.sepa.org.uk/floodmap/map.htm';
const SEPA_LAYERS=[
  {label:'rivers',path:'River_Flooding_Medium_Likelihood/MapServer/1'},
  {label:'the sea',path:'Coastal_Flooding_Medium_Likelihood/MapServer/7'},
  {label:'surface water and small watercourses',path:'Surface_Water_and_Small_Watercourses_Flooding_Medium_Likelihood/MapServer/4'}
];
async function scotlandFlood(lat,lng){
  const parts=await Promise.allSettled(SEPA_LAYERS.map(l=>arcQuery(SEPA+'/'+l.path,lat,lng,10,{returnCountOnly:'true'})));
  const hit=[],failed=[];
  parts.forEach((p,i)=>{if(p.status!=='fulfilled')failed.push(SEPA_LAYERS[i].label);else if(p.value.count>0)hit.push(SEPA_LAYERS[i].label)});
  if(hit.length)return [flagged('flood_zone','Flood risk',`The site is in an area with a medium or higher likelihood of flooding from ${hit.join(' and ')} (SEPA flood maps).`+(failed.length?' Some flood maps did not respond.':''),SEPA_SOURCE,SEPA_URL)];
  if(failed.length)return [needInfo('flood_zone','Flood risk',NEED_INFO_DETAIL,SEPA_SOURCE,SEPA_URL)];
  return [clear('flood_zone','Flood risk','The site is not in a mapped medium or high likelihood flood area for rivers, the sea or surface water in the SEPA open flood maps.',SEPA_SOURCE,SEPA_URL)];
}

// ---------- Northern Ireland ----------
const HED='https://services2.arcgis.com/BdBkthNLO9mzGAMO/arcgis/rest/services/Historic_Environment_Division_GIS_Data/FeatureServer';
const HED_SOURCE='Department for Communities Historic Environment Division',HED_URL='https://www.communities-ni.gov.uk/services/historic-environment-map-viewer';
async function niBuildings(lat,lng){
  const data=await arcQuery(HED+'/1',lat,lng,250,{outFields:'HB_ref,CurrentGra,Address',returnGeometry:'true',resultRecordCount:200});
  const graded=data.features.filter(f=>/^\s*(A|B\+?|B1|B2|B)\b/i.test(String(f.attributes&&f.attributes.CurrentGra||'')));
  const list=arcNearest(graded,lat,lng);
  if(list.length){
    const a=list[0].f.attributes||{};
    return [flagged('listed_building','Listed buildings nearby',`${data.exceededTransferLimit?'At least ':''}${list.length} listed ${plural(list.length,'building')} within about 250 m; nearest: ${cleanText(a.Address,90)}${a.CurrentGra?' (grade '+cleanText(a.CurrentGra,6)+')':''}${list[0].d!==null?', '+round10(list[0].d)+' away':''}.`,HED_SOURCE,HED_URL)];
  }
  return [clear('listed_building','Listed buildings nearby','No listed buildings found within about 250 m in the Historic Buildings Record.',HED_SOURCE,HED_URL)];
}
async function niZones(lat,lng){
  const data=await arcQuery(HED+'/10',lat,lng,250,{outFields:'SMNO,TOWNLAND',returnGeometry:'false',resultRecordCount:20});
  if(data.features.length)return [flagged('scheduled_monument','Scheduled monument nearby',`${data.features.length} scheduled ${plural(data.features.length,'zone')} within about 250 m.`,HED_SOURCE,HED_URL)];
  return [clear('scheduled_monument','Scheduled monument nearby','No scheduled zones found within about 250 m in the Historic Environment Division data.',HED_SOURCE,HED_URL)];
}
function niFixedNeedInfo(){
  return [
    {id:'conservation_area',name:'Conservation area (Northern Ireland)',status:'need_info',detail:'Need info: ask your council planning office',source:'Northern Ireland councils',sourceUrl:'',checkLabel:'',checkUrl:''},
    needInfo('flood_zone','Flood risk (Northern Ireland)','There is no open official data feed for flood risk in Northern Ireland, so this could not be checked.','DfI Rivers flood maps','https://www.infrastructure-ni.gov.uk/topics/flood-maps-ni','Flood Maps NI','https://www.infrastructure-ni.gov.uk/topics/flood-maps-ni')
  ];
}
// Coal mining (England, Wales and Scotland; not Northern Ireland) is not checked by any open feed here. Always need_info, never clear.
function englandCoalNeedInfo(){
  return needInfo('coal_mining','Coal mining','Coal mining is not covered by an open data feed we can read.','Mining Remediation Authority','https://datamine-cauk.hub.arcgis.com/','Mining Remediation Authority Map Viewer','https://datamine-cauk.hub.arcgis.com/');
}

// ---------- shared ----------
async function lookupPostcode(postcode){
  const data=await getJson('https://api.postcodes.io/postcodes/'+encodeURIComponent(String(postcode).replace(/\s+/g,'')));
  const r=data&&data.result;
  if(!r||typeof r.latitude!=='number'||typeof r.longitude!=='number')throw new Error('Postcode not found');
  return {lat:r.latitude,lng:r.longitude,nation:normaliseNation(r.country)};
}
function normaliseNation(value){
  const v=String(value||'').toLowerCase();
  if(v.includes('northern'))return 'Northern Ireland';
  if(v.includes('wales'))return 'Wales';
  if(v.includes('scotland'))return 'Scotland';
  if(v.includes('england'))return 'England';
  return '';
}
function validLatLng(lat,lng){return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=49&&lat<=61&&lng>=-9&&lng<=2.5}
function sendJson(res,status,body,cache){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control',cache||'no-store');
  res.status(status).send(JSON.stringify(body));
}

// feeds: each {ids:[{id,name}], run:()=>Promise<finding[]>, source, sourceUrl}
function feedsFor(nation,lat,lng){
  const f=(ids,run,source,sourceUrl)=>({ids,run,source,sourceUrl});
  if(nation==='England')return [
    f([['conservation_area','Conservation area'],['green_belt','Green Belt'],['article_4','Article 4 direction'],['aonb','Area of Outstanding Natural Beauty'],['tree_preservation','Tree Preservation Order area'],['brownfield','Brownfield land']],()=>englandAreaFindings(lat,lng),PD_SOURCE,'https://www.planning.data.gov.uk/'),
    f([['listed_building','Listed buildings nearby'],['scheduled_monument','Scheduled monument nearby']],()=>englandHeritageFindings(lat,lng),PD_SOURCE,'https://www.planning.data.gov.uk/'),
    f([['flood_zone','Flood zone']],()=>englandFloodFindings(lat,lng),'Environment Agency Flood Map for Planning','https://flood-map-for-planning.service.gov.uk/location')
  ];
  if(nation==='Wales')return [
    f([['conservation_area','Conservation area']],()=>walesConservation(lat,lng),DMW_SOURCE,DMW_URL),
    f([['listed_building','Listed buildings nearby']],()=>walesPointLayer('inspire-wg:Cadw_ListedBuildings',lat,lng,'listed_building','Listed buildings nearby','listed building','Name'),DMW_SOURCE,DMW_URL),
    f([['scheduled_monument','Scheduled monument nearby']],()=>walesPointLayer('inspire-wg:Cadw_SAM',lat,lng,'scheduled_monument','Scheduled monument nearby','scheduled monument','Name'),DMW_SOURCE,DMW_URL),
    f([['flood_zone','Flood risk']],()=>walesFlood(lat,lng),'Natural Resources Wales flood risk maps','https://flood-map-for-planning.naturalresources.wales/')
  ];
  if(nation==='Scotland')return [
    f([['listed_building','Listed buildings nearby']],()=>scotlandListed(lat,lng),HES_SOURCE,HES_URL),
    f([['conservation_area','Conservation area']],()=>scotlandConservation(lat,lng),HES_SOURCE,HES_URL),
    f([['scheduled_monument','Scheduled monument nearby']],()=>scotlandMonuments(lat,lng),HES_SOURCE,HES_URL),
    f([['flood_zone','Flood risk']],()=>scotlandFlood(lat,lng),SEPA_SOURCE,SEPA_URL)
  ];
  return [
    f([['listed_building','Listed buildings nearby']],()=>niBuildings(lat,lng),HED_SOURCE,HED_URL),
    f([['scheduled_monument','Scheduled monument nearby']],()=>niZones(lat,lng),HED_SOURCE,HED_URL)
  ];
}

// Request guard: GET only, per-IP rate limit (per serverless instance), strict query validation.
const RATE_LIMIT=30,RATE_WINDOW_MS=60000,RATE_MAX_KEYS=5000,MAX_QUERY_VALUE_LEN=64;
const rateHits=new Map();
function clientIp(req){
  const h=(req.headers||{}),xff=h['x-forwarded-for'];
  const first=String(Array.isArray(xff)?xff[0]:xff||'').split(',')[0].trim();
  if(first)return first;
  const real=String(Array.isArray(h['x-real-ip'])?h['x-real-ip'][0]:h['x-real-ip']||'').trim();
  if(real)return real;
  return String((req.socket&&req.socket.remoteAddress)||(req.connection&&req.connection.remoteAddress)||'unknown');
}
function rateCheck(req,now){
  if(rateHits.size>=RATE_MAX_KEYS){
    for(const [k,v] of rateHits)if(v.reset<=now)rateHits.delete(k);
    while(rateHits.size>=RATE_MAX_KEYS)rateHits.delete(rateHits.keys().next().value);
  }
  const ip=clientIp(req).slice(0,64);
  let e=rateHits.get(ip);
  if(!e||e.reset<=now){e={count:0,reset:now+RATE_WINDOW_MS};rateHits.set(ip,e)}
  e.count++;
  return e.count>RATE_LIMIT?Math.max(1,Math.ceil((e.reset-now)/1000)):0;
}
function guardError(res,status,message,extra){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  Object.keys(extra||{}).forEach(k=>res.setHeader(k,extra[k]));
  res.status(status).send(JSON.stringify({error:message}));
}
// Returns true when the request was rejected (response already sent).
function rejectRequest(req,res){
  if(req.method!=='GET'){guardError(res,405,'Method not allowed. Use GET.',{Allow:'GET'});return true}
  const wait=rateCheck(req,Date.now());
  if(wait){guardError(res,429,'Too many requests. Please try again shortly.',{'Retry-After':String(wait)});return true}
  return false;
}
function badQuery(query){
  const bad=(m)=>m;
  for(const key of Object.keys(query)){
    const v=query[key];
    if(Array.isArray(v)||(v!==null&&typeof v==='object'))return bad('Invalid query.');
    if(String(v).length>MAX_QUERY_VALUE_LEN)return bad('Query value too long.');
  }
  const present=k=>query[k]!==undefined&&query[k]!=='';
  if(present('lat')&&!Number.isFinite(Number(query.lat)))return bad('Latitude must be a number.');
  if(present('lng')&&!Number.isFinite(Number(query.lng)))return bad('Longitude must be a number.');
  if(present('nation')&&!NATIONS.includes(String(query.nation).trim().toLowerCase()))return bad('Nation must be England, Wales, Scotland or Northern Ireland.');
  return '';
}
const NATIONS=['england','wales','scotland','northern ireland'];

module.exports=async function siteConstraints(req,res){
  try{
    if(rejectRequest(req,res))return;
    const query=req.query||{};
    const queryProblem=badQuery(query);
    if(queryProblem)return sendJson(res,400,{error:queryProblem});
    const postcode=String(query.postcode||'').trim().toUpperCase().slice(0,12);
    let lat=query.lat===undefined||query.lat===''?NaN:Number(query.lat),lng=query.lng===undefined||query.lng===''?NaN:Number(query.lng);
    let nation=normaliseNation(query.nation);
    if(!validLatLng(lat,lng)||!nation){
      if(!/^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/.test(postcode))return sendJson(res,400,{error:'Send a valid UK postcode, or latitude, longitude and nation.'});
      let found;
      try{found=await lookupPostcode(postcode)}catch(e){return sendJson(res,400,{error:'That postcode could not be found. Check it and try again.'})}
      if(!validLatLng(lat,lng)){lat=found.lat;lng=found.lng}
      if(!nation)nation=found.nation;
    }
    if(!validLatLng(lat,lng)||!nation)return sendJson(res,400,{error:'The location is not in a UK nation this check covers.'});
    const feeds=feedsFor(nation,lat,lng);
    const settled=await Promise.allSettled(feeds.map(feed=>feed.run()));
    const findings=[];
    let anyFailed=false;
    settled.forEach((result,i)=>{
      if(result.status==='fulfilled'&&Array.isArray(result.value))findings.push(...result.value);
      else{anyFailed=true;feeds[i].ids.forEach(([id,name])=>findings.push(needInfo(id,name,NEED_INFO_DETAIL,feeds[i].source,feeds[i].sourceUrl)))}
    });
    if(nation==='Northern Ireland')findings.push(...niFixedNeedInfo());
    if(nation==='England'||nation==='Wales'||nation==='Scotland')findings.push(englandCoalNeedInfo());
    const needInfoList=findings.filter(x=>x.status==='need_info').map(x=>x.id);
    const body={nation,postcode,lat:Number(lat.toFixed(6)),lng:Number(lng.toFixed(6)),checkedAt:new Date().toISOString(),findings:findings.map(x=>withCheck(nation,x)),needInfo:needInfoList};
    // A transient feed failure is cached only briefly so the next check can recover.
    sendJson(res,200,body,anyFailed?'public, s-maxage=300, stale-while-revalidate=600':'public, s-maxage=86400, stale-while-revalidate=604800');
  }catch(error){
    sendJson(res,500,{error:'Site constraints could not be checked right now.'});
  }
};

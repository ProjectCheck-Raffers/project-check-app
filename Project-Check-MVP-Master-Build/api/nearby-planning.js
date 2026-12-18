// Nearby industrial planning applications from free public sources.
// GET /api/nearby-planning?postcode=XX1 1XX[&lat=..&lng=..][&radiusKm=1]
// One PlanIt request at the widest radius (3 km); the 1 -> 2 -> 3 km widening is done locally.
// PlanIt is a free aggregator, not an official source, and asks for about one request a minute.
// If PlanIt fails, is stale for the council, or returns nothing, coverageStatus is need_info (never an all-clear).
const UA='ProjectCheck/1.0 (nearby planning history check)';
const PLANIT_TIMEOUT_MS=22000,SMALL_TIMEOUT_MS=8000;
const MAX_RADIUS_KM=3,MAX_ITEMS=15,MAX_REFUSALS=10,ENOUGH_MATCHES=3;
const STALE_TTL_MS=6*60*60*1000;
let staleCache={at:0,list:null};

async function getJson(url,timeoutMs,opts){
  const response=await fetch(url,{method:(opts&&opts.method)||'GET',body:opts&&opts.body,headers:{'User-Agent':UA,'Accept':'application/json',...(opts&&opts.headers||{})},signal:AbortSignal.timeout(timeoutMs)});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const text=await response.text();
  let data;
  try{data=JSON.parse(text)}catch(e){throw new Error('Unreadable response')}
  if(data&&data.error&&!Array.isArray(data.records))throw new Error('Service error');
  return data;
}
function qs(params){
  const out=[];
  Object.keys(params).forEach(key=>{const v=params[key];if(v!==undefined&&v!==null)out.push(encodeURIComponent(key)+'='+encodeURIComponent(v))});
  return out.join('&');
}
function haversineKm(lat1,lng1,lat2,lng2){
  const R=6371,rad=Math.PI/180,dLat=(lat2-lat1)*rad,dLng=(lng2-lng1)*rad;
  const a=Math.sin(dLat/2)**2+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(a));
}
function validLatLng(lat,lng){return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=49&&lat<=61&&lng>=-9&&lng<=2.5}
function normaliseNation(value){
  const v=String(value||'').toLowerCase();
  if(v.includes('northern'))return 'Northern Ireland';
  if(v.includes('wales'))return 'Wales';
  if(v.includes('scotland'))return 'Scotland';
  if(v.includes('england'))return 'England';
  return '';
}
function clean(s,max){const t=String(s==null?'':s).replace(/\s+/g,' ').trim();return t.length>(max||300)?t.slice(0,(max||300)-1)+'…':t}
function noneToEmpty(v){return v===null||v===undefined||String(v)==='None'?'':String(v)}
function sendJson(res,status,body,cache){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control',cache||'no-store');
  res.status(status).send(JSON.stringify(body));
}

// ---- which applications count as industrial ----
const INDUSTRIAL=/\b(industrial|warehous\w*|factory|factories|workshops?|logistics|distribution\s+(centre|center|depot|hub|unit|warehouse)|storage\s+(unit|units|building|buildings|shed|sheds|depot|yard|facility|warehouse|and distribution)|depot|manufactur\w*|portal[\s-]frame|steel[\s-]frame\w*|commercial\s+(unit|units|building|buildings)|B8|B2|B1\s*\(?c\)?|E\s*\(?g\)?\s*\(?iii\)?|trade\s+counter|business\s+units?)\b/i;
const NOISE_DESC=/\b(householder|advertisement|signage|\bsigns?\b|tree\s+(works|preservation)|\btpo\b|listed building consent|discharge of conditions?|approval of details|non[\s-]material|certificate of lawful|prior notification|cycle\s+(store|storage|shelter)|bin\s+store|refuse\s+store)\b/i;
const NOT_INDUSTRIAL_USE=/\b(apartments?|studio|dwellings?|flats?|residential|student|hotel|hostel|church|chapel|restaurant|cafe|nursery|school|care home|gym|bar|showroom)\b/i;
const STRONG_INDUSTRIAL=/\b(B8|B2|industrial (unit|units|building|buildings|estate|use)|factory|logistics|distribution (centre|center|depot|hub)|manufactur\w*|storage (unit|units|building|shed))\b/i;
const NOISE_TYPE=/^(heritage|trees|advertising|conditions|amendment)$/i;
function isIndustrial(rec){
  const desc=String(rec.description||''),type=String(rec.app_type||'');
  if(NOISE_TYPE.test(type.trim()))return false;
  if(NOISE_DESC.test(desc)&&!/\b(industrial|warehouse|factory)\b/i.test(desc))return false;
  if(/^\s*(discharge|approval of details|non[\s-]material)/i.test(desc))return false;
  if(NOT_INDUSTRIAL_USE.test(desc)&&!STRONG_INDUSTRIAL.test(desc))return false;
  return INDUSTRIAL.test(desc);
}
// ---- refusals (built only from records already fetched) ----
function isRefused(item){
  const d=String(item&&item.decision||'');
  return /refus|reject/i.test(d)||/appeal[^.]*dismiss|dismiss[^.]*appeal/i.test(d);
}
const YARD_WORDS=/\b(yard|fencing|fence|boundary treatment|container|hardstanding|storage|workshop|unit)\b/i;
// homes / householder / domestic garden works: never shown as refusals, even if the text also says "unit" or "industrial"
const DOMESTIC_REFUSAL=/\b(maisonettes?|dwelling\s*houses?|dwellings?|houses?|bungalows?|\d+\s*-?\s*bed(room)?s?|(one|two|three|four|five|1|2|3|4|5)\s+bed(room)?s?|(rear|front|back|side)\s+(of\s+(the\s+)?)?gardens?|gardens?(?!\s+(centre|center))|domestic|loft|dormers?|conservator(y|ies)|householder|annex(e)?|granny|(single|two)[\s-]storey\s+(rear|side|front)\s+extension|extension\s+to\s+(a\s+|the\s+)?(house|dwelling|property|flat))\b/i;
function isIndustrialRefusal(rec){
  if(DOMESTIC_REFUSAL.test(String(rec.description||'')))return false;
  if(isIndustrial(rec))return true;
  const desc=String(rec.description||''),type=String(rec.app_type||'');
  if(NOISE_TYPE.test(type.trim()))return false;
  if(NOISE_DESC.test(desc))return false;
  if(/^\s*(discharge|approval of details|non[\s-]material)/i.test(desc))return false;
  if(NOT_INDUSTRIAL_USE.test(desc)&&!STRONG_INDUSTRIAL.test(desc))return false;
  return YARD_WORDS.test(desc);
}
const REGISTER_LINKS={
  'England':'https://www.gov.uk/search-register-planning-decisions',
  'Wales':'https://www.gov.wales/find-your-local-planning-authority',
  'Scotland':'https://www.eplanning.scot/',
  'Northern Ireland':'https://planningregister.planningsystemni.gov.uk/simple-search'
};
const PLANIT_SEARCH='industrial or warehouse or factory or workshop or logistics or "storage unit" or "storage building" or "storage shed" or depot or B8 or B2 or "portal frame" or "steel frame" or "commercial unit" or "commercial building" or "distribution centre" or manufacturing';

// ---- PlanIt ----
function mapDecision(rec,other){
  const state=String(rec.app_state||'');
  const d=clean(noneToEmpty(other.decision),80);
  if(d)return d;
  if(/undecided|pending|unresolved/i.test(state))return 'Pending';
  if(/permitted/i.test(state))return 'Approved';
  if(/rejected/i.test(state))return 'Refused';
  if(/withdrawn/i.test(state))return 'Withdrawn';
  if(/conditions/i.test(state))return 'Conditions';
  return state?clean(state,60):'Not known';
}
function planitItem(rec,lat,lng){
  const other=rec.other_fields&&typeof rec.other_fields==='object'?rec.other_fields:{};
  const rl=Number(rec.location_y),rg=Number(rec.location_x);
  const km=Number.isFinite(rl)&&Number.isFinite(rg)?haversineKm(lat,lng,rl,rg):Number(rec.distance);
  if(!Number.isFinite(km))return null;
  const reference=clean(noneToEmpty(rec.reference)||noneToEmpty(rec.uid)||noneToEmpty(rec.name),80);
  if(!reference)return null;
  const url=String(rec.url||'');
  return {
    reference,
    description:clean(rec.description,300),
    decision:mapDecision(rec,other),
    decisionDate:noneToEmpty(rec.decided_date)||'',
    receivedDate:noneToEmpty(other.date_received)||noneToEmpty(rec.start_date)||'',
    distanceKm:Math.round(km*10)/10,
    _km:km,
    authority:clean(rec.area_name,80),
    url:/^https?:\/\//i.test(url)?url:(rec.link||''),
    source:'PlanIt (planit.org.uk)'
  };
}
async function fetchPlanit(lat,lng,maxKm){
  const pageSize=maxKm<MAX_RADIUS_KM?60:200;
  const url='https://www.planit.org.uk/api/applics/json?'+qs({lat,lng,krad:maxKm,pg_sz:pageSize,search:PLANIT_SEARCH,compress:'on'});
  const data=await getJson(url,PLANIT_TIMEOUT_MS);
  if(!data||!Array.isArray(data.records))throw new Error('Unreadable response');
  return {records:data.records,total:Number(data.total)||data.records.length};
}
async function planitAnyActivity(lat,lng,maxKm){
  // Used only when the industrial search is empty: is there ANY recorded activity nearby?
  const data=await getJson('https://www.planit.org.uk/api/applics/json?'+qs({lat,lng,krad:maxKm,pg_sz:1,select:'name',compress:'on'}),SMALL_TIMEOUT_MS);
  return Boolean(data&&Array.isArray(data.records)&&data.records.length);
}

// ---- stale areas ----
async function getStaleAreas(){
  if(staleCache.list&&Date.now()-staleCache.at<STALE_TTL_MS)return staleCache.list;
  const data=await getJson('https://www.planit.org.uk/api/areas/json?'+qs({area_type:'stale',select:'area_name,area_id,long_name,url',pg_sz:300,compress:'on'}),SMALL_TIMEOUT_MS);
  if(!data||!Array.isArray(data.records))throw new Error('Unreadable response');
  staleCache={at:Date.now(),list:data.records};
  return staleCache.list;
}
function councilKey(name){
  return String(name||'').toLowerCase().replace(/\b(royal borough of|london borough of|borough of|city of|county of|metropolitan|borough|district|county|city|council|unitary authority|the)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
}
function isStale(stale,names){
  const keys=names.map(councilKey).filter(Boolean);
  if(!keys.length)return false;
  return stale.some(a=>{const k1=councilKey(a.area_name),k2=councilKey(a.long_name);return keys.some(k=>k&&(k===k1||k===k2))});
}

// ---- Planning London Datahub ----
function parseUkDate(text){
  const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text||''));
  return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:noneToEmpty(text);
}
async function fetchLondon(lat,lng,maxKm){
  const body={
    size:100,
    query:{bool:{filter:[{geo_distance:{distance:maxKm+'km',centroid:{lat,lon:lng}}}],must:[{query_string:{query:'industrial OR warehouse OR factory OR workshop OR logistics OR "storage unit" OR "storage building" OR depot OR B8 OR B2 OR manufacturing OR "portal frame" OR "steel frame" OR "commercial unit"',default_field:'description'}}]}},
    sort:[{_geo_distance:{centroid:{lat,lon:lng},order:'asc',unit:'km'}}],
    _source:['lpa_app_no','description','decision','decision_date','valid_date','application_type','lpa_name','centroid','url_planning_app','decision_conditions','site_number','street_name']
  };
  const data=await getJson('https://planningdata.london.gov.uk/api-guest/applications/_search',SMALL_TIMEOUT_MS,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!data||!data.hits||!Array.isArray(data.hits.hits))throw new Error('Unreadable response');
  return data.hits.hits.map(h=>{
    const s=h._source||{},c=s.centroid||{};
    const rl=Number(c.lat),rg=Number(c.lon);
    const km=Number.isFinite(rl)&&Number.isFinite(rg)?haversineKm(lat,lng,rl,rg):(Array.isArray(h.sort)?Number(h.sort[0]):NaN);
    if(!Number.isFinite(km)||!s.lpa_app_no)return null;
    const conds=[...new Set((Array.isArray(s.decision_conditions)?s.decision_conditions:[]).map(x=>clean(x,160)).filter(Boolean))];
    return {
      rec:{description:s.description,app_type:'',},
      item:{
        reference:clean(s.lpa_app_no,80),
        description:clean(s.description,300),
        decision:clean(s.decision,80)||'Not known',
        decisionDate:parseUkDate(s.decision_date),
        receivedDate:parseUkDate(s.valid_date),
        distanceKm:Math.round(km*10)/10,
        _km:km,
        authority:clean(s.lpa_name,80),
        url:/^https?:\/\//i.test(String(s.url_planning_app||''))?s.url_planning_app:'',
        source:'Planning London Datahub (GLA)',
        conditionsText:conds.join('; ')
      }
    };
  }).filter(Boolean);
}

// ---- Spatial Hub Scotland (needs a free key in SPATIAL_HUB_SCOTLAND_KEY; layer name not verified) ----
async function fetchSpatialHub(lat,lng,key){
  const d=MAX_RADIUS_KM/111.32,dg=d/Math.cos(lat*Math.PI/180);
  const layer=process.env.SPATIAL_HUB_SCOTLAND_LAYER||'sh_plnapp:pub_plnapp';
  const url='https://geo.spatialhub.scot/geoserver/sh_plnapp/wfs?'+qs({service:'WFS',version:'2.0.0',request:'GetFeature',typeNames:layer,outputFormat:'application/json',count:200,srsName:'EPSG:4326',bbox:`${lng-dg},${lat-d},${lng+dg},${lat+d},EPSG:4326`,authkey:key});
  const data=await getJson(url,SMALL_TIMEOUT_MS);
  if(!data||!Array.isArray(data.features))throw new Error('Unreadable response');
  const pick=(p,names)=>{for(const n of names){const k=Object.keys(p).find(x=>x.toLowerCase()===n);if(k&&p[k]!==null&&p[k]!=='')return p[k]}return ''};
  return data.features.map(f=>{
    const p=f.properties||{},g=f.geometry;
    let c=g&&g.coordinates;while(Array.isArray(c)&&Array.isArray(c[0]))c=c[0];
    if(!Array.isArray(c)||c.length<2)return null;
    const km=haversineKm(lat,lng,c[1],c[0]);
    const reference=clean(pick(p,['reference','app_ref','application_reference','ref','case_ref','appref']),80),description=clean(pick(p,['description','proposal','app_description','development_description']),300);
    if(!reference||!description)return null;
    return {rec:{description,app_type:''},item:{reference,description,decision:clean(pick(p,['decision','decision_type','status']),80)||'Not known',decisionDate:String(pick(p,['decision_date','decided_date','decisiondate'])).slice(0,10),receivedDate:String(pick(p,['received_date','date_received','valid_date'])).slice(0,10),distanceKm:Math.round(km*10)/10,_km:km,authority:clean(pick(p,['authority','planning_authority','council','lpa']),80),url:/^https?:\/\//i.test(String(pick(p,['url','link','portal_url'])))?String(pick(p,['url','link','portal_url'])):'',source:'Spatial Hub Scotland (official open data)'}};
  }).filter(Boolean);
}

function refKey(ref){return String(ref||'').toLowerCase().replace(/[^a-z0-9]+/g,'')}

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
  if(present('radiusKm')&&!Number.isFinite(Number(query.radiusKm)))return bad('radiusKm must be a number.');
  return '';
}
const NATIONS=['england','wales','scotland','northern ireland'];

module.exports=async function nearbyPlanning(req,res){
  try{
    if(rejectRequest(req,res))return;
    const query=req.query||{};
    const queryProblem=badQuery(query);
    if(queryProblem)return sendJson(res,400,{error:queryProblem});
    const postcode=String(query.postcode||'').trim().toUpperCase().slice(0,12);
    let lat=query.lat===undefined||query.lat===''?NaN:Number(query.lat),lng=query.lng===undefined||query.lng===''?NaN:Number(query.lng);
    let startKm=Number(query.radiusKm);
    if(!Number.isFinite(startKm)||startKm<1)startKm=1;
    if(startKm>MAX_RADIUS_KM)startKm=MAX_RADIUS_KM;
    let nation=normaliseNation(query.nation),adminDistrict='',region='';
    const postcodeOk=/^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/.test(postcode);
    if(postcodeOk){
      try{
        const data=await getJson('https://api.postcodes.io/postcodes/'+encodeURIComponent(postcode.replace(/\s+/g,'')),SMALL_TIMEOUT_MS);
        const r=data&&data.result;
        if(r){
          if(!validLatLng(lat,lng)&&typeof r.latitude==='number'){lat=r.latitude;lng=r.longitude}
          if(!nation)nation=normaliseNation(r.country);
          adminDistrict=r.admin_district||'';region=r.region||'';
        }
      }catch(e){/* handled below if there is still no usable location */}
    }
    if(!validLatLng(lat,lng))return sendJson(res,400,{error:'Send a valid UK postcode, or latitude and longitude.'});
    const key=process.env.SPATIAL_HUB_SCOTLAND_KEY;
    const isLondon=region==='London';
    // PlanIt cannot answer a 3 km search in central London in time, so London searches stop at 1 km.
    const maxKm=isLondon?1:MAX_RADIUS_KM;
    const [planitR,staleR,londonR,hubR]=await Promise.allSettled([
      fetchPlanit(lat,lng,maxKm),
      getStaleAreas(),
      isLondon?fetchLondon(lat,lng,maxKm):Promise.resolve(null),
      nation==='Scotland'&&key?fetchSpatialHub(lat,lng,key):Promise.resolve(null)
    ]);
    const sources=[],candidates=[],refusalPool=[];
    let planitFailed=false,planitTotal=0;
    if(planitR.status==='fulfilled'){
      planitTotal=planitR.value.total;
      sources.push('PlanIt (planit.org.uk), a free aggregator of council planning registers, not an official source');
      planitR.value.records.forEach(rec=>{
        const industrial=isIndustrial(rec),loose=industrial||isIndustrialRefusal(rec);
        if(!loose)return;
        const item=planitItem(rec,lat,lng);
        if(!item)return;
        if(industrial)candidates.push(item);
        if(isRefused(item)&&isIndustrialRefusal(rec))refusalPool.push(item);
      });
    }else{planitFailed=true;sources.push('PlanIt did not respond')}
    if(isLondon){
      if(londonR.status==='fulfilled'&&Array.isArray(londonR.value)){
        sources.push('Planning London Datahub (GLA)');
        londonR.value.forEach(({rec,item})=>{
          const industrial=isIndustrial({description:rec.description,app_type:''});
          if(!industrial&&!isIndustrialRefusal({description:rec.description,app_type:''}))return;
          if(isRefused(item)&&isIndustrialRefusal({description:rec.description,app_type:''})){
            const pooled=refusalPool.find(c=>refKey(c.reference)===refKey(item.reference));
            if(pooled){if(!pooled.url&&item.url)pooled.url=item.url;pooled.source='Planning London Datahub (GLA) and PlanIt'}
            else refusalPool.push({...item});
          }
          if(!industrial)return;
          const existing=candidates.find(c=>refKey(c.reference)===refKey(item.reference));
          if(existing){if(item.conditionsText)existing.conditionsText=item.conditionsText;existing.source='Planning London Datahub (GLA)'+' and PlanIt';if(!existing.url&&item.url)existing.url=item.url}
          else candidates.push(item);
        });
      }else sources.push('Planning London Datahub did not respond, so PlanIt only');
    }
    if(nation==='Scotland'){
      if(!key)sources.push('Spatial Hub Scotland not used (no access key set); PlanIt only');
      else if(hubR.status==='fulfilled'&&Array.isArray(hubR.value)){
        sources.push('Spatial Hub Scotland (official open data)');
        hubR.value.forEach(({rec,item})=>{
          const industrial=isIndustrial({description:rec.description,app_type:''});
          if(!industrial&&!isIndustrialRefusal({description:rec.description,app_type:''}))return;
          if(isRefused(item)&&item._km<=maxKm&&isIndustrialRefusal({description:rec.description,app_type:''})){
            const pooled=refusalPool.find(c=>refKey(c.reference)===refKey(item.reference));
            if(pooled){if(!pooled.url&&item.url)pooled.url=item.url;pooled.source='Spatial Hub Scotland and PlanIt'}
            else refusalPool.push({...item});
          }
          if(!industrial)return;
          const existing=candidates.find(c=>refKey(c.reference)===refKey(item.reference));
          if(existing){existing.source='Spatial Hub Scotland and PlanIt';if(!existing.url&&item.url)existing.url=item.url}
          else candidates.push(item);
        });
      }else sources.push('Spatial Hub Scotland did not respond, so PlanIt only');
    }
    candidates.sort((a,b)=>a._km-b._km);
    // Approvals (and pending or withdrawn) only. Refused ones go to refusals.
    const approvals=candidates.filter(c=>!isRefused(c));
    // 1 -> 2 -> 3 km widening, done locally (approvals only).
    let radiusKm=Math.min(startKm,maxKm);
    while(radiusKm<maxKm&&approvals.filter(c=>c._km<=radiusKm).length<ENOUGH_MATCHES)radiusKm=Math.min(radiusKm+1,maxKm);
    const items=approvals.filter(c=>c._km<=radiusKm).slice(0,MAX_ITEMS).map(({_km,...rest})=>rest);
    // Refusals: full searched radius, nearest first, no widening.
    const nationLink=REGISTER_LINKS[nation]||(/^BT/.test(postcode)?REGISTER_LINKS['Northern Ireland']:'');
    const refusals=refusalPool.filter(c=>c._km<=maxKm).sort((a,b)=>a._km-b._km).slice(0,MAX_REFUSALS).map(({_km,conditionsText,receivedDate,...rest})=>({...rest,url:rest.url||nationLink,reason:'',reasonSource:''}));
    const returnedCount=planitR.status==='fulfilled'?planitR.value.records.length:0;
    const refusalsNote=planitR.status==='fulfilled'&&planitTotal>returnedCount?'Some older or further records were not returned by the public data. Check the council register for the full list.':'';
    // Which council, and is PlanIt stale for it?
    const authority=adminDistrict||(candidates[0]&&candidates[0].authority)||(planitR.status==='fulfilled'&&planitR.value.records[0]&&planitR.value.records[0].area_name)||'';
    const names=[adminDistrict,...(planitR.status==='fulfilled'?planitR.value.records.slice(0,5).map(r=>r.area_name):[])].filter(Boolean);
    const staleKnown=staleR.status==='fulfilled';
    const stale=staleKnown&&isStale(staleR.value,names);
    let coverageStatus='ok',coverageNote='',noActivity=false;
    const who=authority?authority+' Council':'your council';
    if(planitFailed){
      coverageStatus='need_info';
      coverageNote=`The public planning data service did not respond, so nearby planning history could not be checked. Check the ${who} planning register directly.`;
    }else if(stale){
      coverageStatus='need_info';
      coverageNote=`The public planning data for ${authority||'this council'} is out of date, so nearby planning history could not be checked reliably. Check the ${who} planning register directly.`;
    }else if(!items.length&&!candidates.length&&!refusalPool.length){
      try{noActivity=!(await planitAnyActivity(lat,lng,maxKm))}catch(e){noActivity=true}
      if(noActivity){
        coverageStatus='need_info';
        coverageNote=`The public planning data returned nothing for this area, so nearby planning history could not be checked. Check the ${who} planning register directly.`;
      }
    }
    if(coverageStatus==='ok'&&!staleKnown)sources.push('PlanIt stale-area list could not be checked');
    const failedHard=planitFailed||noActivity;
    const body={postcode,nation:nation||(/^BT/.test(postcode)?'Northern Ireland':''),authority,radiusKm,searchedKm:maxKm,checkedAt:new Date().toISOString(),coverageStatus,coverageNote,sources,items,refusals,refusalsNote};
    sendJson(res,200,body,failedHard?'public, s-maxage=300, stale-while-revalidate=600':'public, s-maxage=86400, stale-while-revalidate=604800');
  }catch(error){
    sendJson(res,500,{error:'Nearby planning applications could not be checked right now.'});
  }
};

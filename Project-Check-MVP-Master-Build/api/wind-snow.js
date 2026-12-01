// Wind and snow card: the calculation runs here, on the server, so the NA.1 wind contour and snow-zone
// map data is never sent to the browser. That map data is held privately (Supabase, pc_private schema)
// and is read only by this function, using WIND_SNOW_DATA_KEY from the Vercel environment.
// POST /api/wind-snow  {lat, lon, altitude_m, town_km, building}  ->  result of ProjectCheckWindSnow.compute()
const WS=require('../wind-snow/wind-snow.js');
const PUBLIC_DATA={
  ce:require('../wind-snow/data/ce-na7.json'),
  ceT:require('../wind-snow/data/cet-na8.json'),
  coast:require('../wind-snow/data/coast-gb.json')
};
const PRIVATE_FILES={vbmap:'vbmap-na1.json',snowZones:'snow-zones-na1.json'};

let dataPromise=null;
/** Load the public tables and the private map data once per server instance. */
function loadData(){
  if(dataPromise)return dataPromise;
  dataPromise=(async()=>{
    const url=process.env.SUPABASE_URL,apikey=process.env.SUPABASE_PUBLISHABLE_KEY,key=process.env.WIND_SNOW_DATA_KEY;
    if(!url||!apikey||!key)throw new Error('wind/snow data store not configured');
    const r=await fetch(url.replace(/\/$/,'')+'/rest/v1/rpc/wind_snow_private_data',{
      method:'POST',headers:{apikey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_key:key})
    });
    if(!r.ok)throw new Error('wind/snow data store HTTP '+r.status);
    const d=await r.json(),out=Object.assign({},PUBLIC_DATA);
    for(const [k,name] of Object.entries(PRIVATE_FILES)){
      if(!d||!d[name]||typeof d[name].body!=='string')throw new Error('wind/snow data missing: '+name);
      out[k]=JSON.parse(d[name].body);
    }
    return out;
  })().catch(e=>{dataPromise=null;throw e});
  return dataPromise;
}

const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;

async function windSnow(request,response){
  response.setHeader('Cache-Control','no-store');
  if(request.method!=='POST')return response.status(405).json({error:'POST only'});
  let b=request.body;
  if(typeof b==='string'){try{b=JSON.parse(b)}catch(e){b=null}}
  if(!b||typeof b!=='object')return response.status(400).json({error:'JSON body required'});
  const lat=num(b.lat),lon=num(b.lon);
  const inp={lat:lat===null?NaN:lat,lon:lon===null?NaN:lon,altitude_m:num(b.altitude_m),
    town_km:b.town_km==='NI'?'NI':num(b.town_km),building:b.building&&typeof b.building==='object'?b.building:{}};
  let data;
  try{data=await loadData()}
  catch(e){return response.status(503).json({error:'Wind and snow data could not be loaded just now'})}
  return response.status(200).json(WS.compute(inp,data));
}
windSnow.loadData=loadData;
module.exports=windSnow;

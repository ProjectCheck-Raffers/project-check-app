// Site height (m above sea level) for a UK point. Server-side because OpenTopoData sends no CORS headers.
// GET /api/site-height?lat=53.08874&lon=-1.38259  ->  {value_m, source}
// Order: OpenTopoData EU-DEM 25 m, then Open-Meteo elevation (Copernicus DEM 90 m). Never guesses.
const UA = 'ProjectCheck-site-height/1.0 (guidance tool; light use)';

function num(v){
  if(typeof v!=='string'||!/^-?\d{1,3}(\.\d{1,8})?$/.test(v.trim()))return null;
  const n=Number(v);return Number.isFinite(n)?n:null;
}
async function getJson(url){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),8000);
  try{
    const r=await fetch(url,{headers:{'User-Agent':UA,Accept:'application/json'},signal:ctl.signal});
    if(!r.ok)throw new Error('HTTP '+r.status);
    return await r.json();
  }finally{clearTimeout(timer)}
}
const SOURCES={
  eudem:'EU-DEM v1.1 25 m, produced using Copernicus data and information funded by the European Union (via OpenTopoData)',
  openmeteo:'Open-Meteo elevation API (Copernicus DEM 90 m, CC BY 4.0)'
};

module.exports=async function siteHeight(request,response){
  response.setHeader('Cache-Control','public, s-maxage=86400, stale-while-revalidate=604800');
  if(request.method!=='GET')return response.status(405).json({error:'GET only'});
  const lat=num(String((request.query||{}).lat??'')),lon=num(String((request.query||{}).lon??''));
  if(lat===null||lon===null||lat<49||lat>61.5||lon<-9||lon>2.5){
    response.setHeader('Cache-Control','no-store');
    return response.status(400).json({error:'lat and lon must be numbers inside the UK (lat 49 to 61.5, lon -9 to 2.5)'});
  }
  const p=lat.toFixed(5)+','+lon.toFixed(5);
  let z=null,source=null;
  try{
    const d=await getJson('https://api.opentopodata.org/v1/eudem25m?locations='+p);
    const v=d&&d.results&&d.results[0]&&d.results[0].elevation;
    if(typeof v==='number'&&Number.isFinite(v)){z=v;source=SOURCES.eudem}
  }catch(e){/* fall back */}
  if(z===null){
    try{
      const d=await getJson('https://api.open-meteo.com/v1/elevation?latitude='+lat.toFixed(5)+'&longitude='+lon.toFixed(5));
      const v=d&&Array.isArray(d.elevation)?d.elevation[0]:null;
      if(typeof v==='number'&&Number.isFinite(v)){z=v;source=SOURCES.openmeteo}
    }catch(e){/* both failed */}
  }
  if(z===null){
    response.setHeader('Cache-Control','no-store');
    return response.status(502).json({error:'Site height could not be looked up'});
  }
  return response.status(200).json({value_m:Math.round(Math.max(z,0)*10)/10,source});
};

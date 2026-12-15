/*
 * Stage 2 upload reading (photos and drawing pages). OFF by default.
 *
 * Env vars needed (Vercel project settings):
 *   PROJECT_CHECK_UPLOAD_READING=on          turns the feature on (anything else: this route returns 404)
 *   AI_GATEWAY_API_KEY                       Vercel AI Gateway key (never sent to the browser or logged)
 *   PROJECT_CHECK_UPLOAD_READING_MODEL       optional; defaults to 'openai/gpt-4o-mini' (any vision-capable gateway model)
 *
 * Limit: 50 images (one per photo or drawing page) per call; more than 50 is rejected with 400.
 * Request:  POST JSON { images:[{name, dataUrl}], context:{...} }
 * Response: { results:[{name, drainCoverOrManhole, pylonOrOverheadLine, railwayLine, trees, notes}] }
 * Each value is 'seen' | 'not_seen' | 'unclear'. Results are pointers only, never an all-clear.
 */
const MAX_IMAGES=50;
const MAX_BODY_CHARS=40*1024*1024;
const GATEWAY_URL='https://ai-gateway.vercel.sh/v1/chat/completions';
const DEFAULT_MODEL='openai/gpt-4o-mini';
const KEYS=['drainCoverOrManhole','pylonOrOverheadLine','railwayLine','trees'];
const VALUES=['seen','not_seen','unclear'];
const PROMPT='You look at one site photo or one drawing page. Reply with strict JSON only, no other text: {"drainCoverOrManhole":"seen|not_seen|unclear","pylonOrOverheadLine":"seen|not_seen|unclear","railwayLine":"seen|not_seen|unclear","trees":"seen|not_seen|unclear","notes":"one short plain sentence"}. Use "seen" only when clearly visible, "not_seen" when you can see the image and it is not there, "unclear" otherwise.';

function clean(raw){
  let data={};
  try{const m=String(raw||'').match(/\{[\s\S]*\}/);data=m?JSON.parse(m[0]):{}}catch(e){data={}}
  const out={};
  KEYS.forEach(k=>{out[k]=VALUES.includes(data[k])?data[k]:'unclear'});
  out.notes=typeof data.notes==='string'?data.notes.slice(0,200):'';
  return out;
}
async function readOne(image,model,key){
  const res=await fetch(GATEWAY_URL,{
    method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    body:JSON.stringify({model,temperature:0,messages:[{role:'user',content:[{type:'text',text:PROMPT},{type:'image_url',image_url:{url:image.dataUrl}}]}]})
  });
  if(!res.ok)throw new Error('gateway '+res.status);
  const json=await res.json();
  return clean(json&&json.choices&&json.choices[0]&&json.choices[0].message&&json.choices[0].message.content);
}

module.exports=async function uploadReading(request,response){
  response.setHeader('Cache-Control','private, no-store');
  const key=process.env.AI_GATEWAY_API_KEY;
  if(process.env.PROJECT_CHECK_UPLOAD_READING!=='on'||!key)return response.status(404).end();
  if(request.method!=='POST')return response.status(405).end();
  let body=request.body;
  if(typeof body==='string'){try{body=JSON.parse(body)}catch(e){body=null}}
  const images=body&&Array.isArray(body.images)?body.images:null;
  if(!images||!images.length)return response.status(400).json({error:'No images'});
  if(images.length>MAX_IMAGES)return response.status(400).json({error:'Too many images (max '+MAX_IMAGES+')'});
  let size=0;
  for(const im of images){
    if(!im||typeof im.dataUrl!=='string'||!/^data:image\/(png|jpe?g|webp);base64,/i.test(im.dataUrl))return response.status(400).json({error:'Each image needs a PNG, JPG or WebP dataUrl'});
    size+=im.dataUrl.length;
  }
  if(size>MAX_BODY_CHARS)return response.status(413).json({error:'Images too large'});
  const model=process.env.PROJECT_CHECK_UPLOAD_READING_MODEL||DEFAULT_MODEL;
  const results=[];
  for(const im of images){
    const name=String(im.name||'').slice(0,120);
    try{results.push({name,...await readOne(im,model,key)})}
    catch(e){results.push({name,drainCoverOrManhole:'unclear',pylonOrOverheadLine:'unclear',railwayLine:'unclear',trees:'unclear',notes:'',failed:true})}
  }
  return response.status(200).json({results});
};

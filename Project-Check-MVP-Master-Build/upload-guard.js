/* Project Check – shared upload validator and browser photo compressor.
   Works in the browser (window.UploadGuard) and in Node tests (module.exports).
   Never trusts file.type or the extension alone: the first bytes are checked.
   ZIP (docx) entry names are read from the directory only – nothing is
   decompressed or executed. Only .jpg/.jpeg/.png photos are ever re-encoded. */
(function(root,factory){
 const api=factory(root);
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.UploadGuard=api;
})(typeof window!=='undefined'?window:(typeof globalThis!=='undefined'?globalThis:this),function(root){
'use strict';
const MAX_BYTES=26214400;
const MAX_PHOTO_BYTES=2097152;
const MAX_EDGE=2048;
const MAX_PIXELS=100000000;
const DEFAULT_ALLOWED=['pdf','docx','doc','rtf','dwg','png','jpg','jpeg'];
const QUOTE_ALLOWED=['pdf','docx','doc','rtf'];
const STORED_EXTS=['pdf','docx','doc','rtf','dwg','png','jpg'];
const DOCX_MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MESSAGES={
 empty:'This file is empty — please choose another file.',
 tooLarge:'This file is larger than 25 MB — please upload a smaller file.',
 heic:"iPhone HEIC photos aren't supported yet — please upload as JPG, PNG or PDF.",
 archive:'Please unzip the folder first and upload the PDFs, Word docs or photos inside.',
 dxf:"DXF files aren't supported yet — please upload a DWG or a PDF with dimensions.",
 macro:"Macro-enabled Office files aren't accepted — please save as PDF or standard .docx without macros.",
 spreadsheet:"Spreadsheets aren't supported yet — please save as a PDF and upload that.",
 blocked:"This file type isn't accepted — please upload a PDF, Word doc (.docx, .doc, .rtf), DWG, JPG or PNG.",
 quoteType:"This file type isn't accepted for quotations — please upload a PDF or Word doc (.docx, .doc, .rtf).",
 photoTooBig:'This photo is too large to process — please upload a smaller photo.',
 photoUnreadable:'This photo could not be read — please upload it as JPG or PNG.',
 photoFailed:'This photo could not be prepared for upload — please upload a smaller JPG or PNG.'
};
const CONTENT_TYPES={pdf:'application/pdf',docx:DOCX_MIME,doc:DOCX_MIME,rtf:DOCX_MIME,dwg:'image/vnd.dwg',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png'};
const prepared=typeof WeakSet==='function'?new WeakSet():null;

function extensionOf(name){
 const base=String(name==null?'':name).split(/[\\/]/).pop();
 const i=base.lastIndexOf('.');
 return i<0?'':base.slice(i+1).toLowerCase();
}
function sanitiseName(name){
 let base=String(name==null?'':name).split(/[\\/]/).pop();
 base=base.replace(/[\u0000-\u001f\u007f-\u009f]/g,'').replace(/['"`]/g,'').replace(/\s+/g,' ').replace(/^[.\s]+/,'').trim();
 if(base.length>120){
  const i=base.lastIndexOf('.');
  const ext=i>0&&base.length-i<=12?base.slice(i):'';
  base=base.slice(0,120-ext.length)+ext;
 }
 return base||'document';
}
function alignExtension(name,ext){
 const clean=sanitiseName(name),i=clean.lastIndexOf('.');
 const stem=i>0?clean.slice(0,i):clean;
 return sanitiseName(stem+'.'+ext);
}
function uuid(){
 const c=root&&root.crypto?root.crypto:(typeof require==='function'?require('node:crypto'):null);
 if(c&&typeof c.randomUUID==='function')return c.randomUUID();
 throw new Error('Secure random IDs are unavailable.');
}
function storagePath(userId,projectId,storedExt,id){
 if(!STORED_EXTS.includes(storedExt))throw new Error('Unsupported file type.');
 return userId+'/'+projectId+'/'+(id||uuid())+'.'+storedExt;
}
async function head(file,n){return new Uint8Array(await file.slice(0,n).arrayBuffer())}
function startsWith(b,sig){return sig.every((v,i)=>b[i]===v)}
const SIG={pdf:[0x25,0x50,0x44,0x46,0x2D],jpg:[0xFF,0xD8,0xFF],png:[0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A],dwg:[0x41,0x43,0x31,0x30],zip:[0x50,0x4B,0x03,0x04],ole:[0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1],rtf:[0x7B,0x5C,0x72,0x74,0x66]};

function nameOf(bytes,start,len){let s='';for(let i=0;i<len;i++)s+=String.fromCharCode(bytes[start+i]);return s}
// Lists ZIP entry names without decompressing anything.
async function zipEntryNames(file){
 const size=file.size,tailLen=Math.min(size,66000),tail=new Uint8Array(await file.slice(size-tailLen,size).arrayBuffer());
 const dv=new DataView(tail.buffer,tail.byteOffset,tail.byteLength);
 for(let i=tail.length-22;i>=0;i--){
  if(dv.getUint32(i,true)!==0x06054b50)continue;
  const cdSize=dv.getUint32(i+12,true),cdOffset=dv.getUint32(i+16,true);
  if(cdSize===0xFFFFFFFF||cdOffset===0xFFFFFFFF||cdOffset+cdSize>size)break;
  const cd=new Uint8Array(await file.slice(cdOffset,cdOffset+cdSize).arrayBuffer()),cv=new DataView(cd.buffer,cd.byteOffset,cd.byteLength);
  const names=[];let p=0;
  while(p+46<=cd.length&&cv.getUint32(p,true)===0x02014b50){
   const nl=cv.getUint16(p+28,true),el=cv.getUint16(p+30,true),cl=cv.getUint16(p+32,true);
   if(p+46+nl>cd.length)break;
   names.push(nameOf(cd,p+46,nl));p+=46+nl+el+cl;
  }
  if(names.length)return names;
  break;
 }
 // Fallback: scan local file headers.
 const all=new Uint8Array(await file.arrayBuffer()),names=[];
 for(let p=0;p+30<all.length;p++){
  if(all[p]===0x50&&all[p+1]===0x4B&&all[p+2]===3&&all[p+3]===4){
   const nl=all[p+26]|(all[p+27]<<8);
   if(p+30+nl<=all.length)names.push(nameOf(all,p+30,nl));
  }
 }
 return names;
}
function isVba(n){return /vbaProject\.bin$/i.test(n)}

async function validate(file,options){
 const allowed=(options&&options.allowed)||DEFAULT_ALLOWED,quote=!allowed.includes('png');
 const fail=message=>({ok:false,message});
 if(!file||typeof file.size!=='number')return fail(MESSAGES.blocked);
 const ext=extensionOf(file.name);
 if(file.size===0)return fail(MESSAGES.empty);
 if(file.size>MAX_BYTES)return fail(MESSAGES.tooLarge);
 if(ext==='heic'||ext==='heif')return fail(MESSAGES.heic);
 if(ext==='zip'||ext==='rar')return fail(MESSAGES.archive);
 if(ext==='dxf')return fail(MESSAGES.dxf);
 if(ext==='docm'||ext==='xlsm'||ext==='pptm')return fail(MESSAGES.macro);
 if(ext==='xls'||ext==='xlsx')return fail(MESSAGES.spreadsheet);
 if(!allowed.includes(ext))return fail(quote&&DEFAULT_ALLOWED.includes(ext)?MESSAGES.quoteType:MESSAGES.blocked);
 let b;
 try{b=await head(file,16)}catch(e){return fail(MESSAGES.blocked)}
 let storedExt=ext==='jpeg'?'jpg':ext,kind;
 if(ext==='pdf'){if(!startsWith(b,SIG.pdf))return fail(MESSAGES.blocked);kind='pdf'}
 else if(ext==='jpg'||ext==='jpeg'){if(!startsWith(b,SIG.jpg))return fail(MESSAGES.blocked);kind='photo'}
 else if(ext==='png'){if(!startsWith(b,SIG.png))return fail(MESSAGES.blocked);kind='photo'}
 else if(ext==='dwg'){if(!startsWith(b,SIG.dwg))return fail(MESSAGES.blocked);kind='dwg'}
 else if(ext==='rtf'){if(!startsWith(b,SIG.rtf))return fail(MESSAGES.blocked);kind='word'}
 else if(ext==='doc'){if(!startsWith(b,SIG.ole)&&!startsWith(b,SIG.rtf))return fail(MESSAGES.blocked);kind='word'}
 else if(ext==='docx'){
  if(!startsWith(b,SIG.zip))return fail(MESSAGES.blocked);
  let names;try{names=await zipEntryNames(file)}catch(e){return fail(MESSAGES.blocked)}
  if(names.some(isVba))return fail(MESSAGES.macro);
  if(!names.includes('word/document.xml'))return fail(MESSAGES.blocked);
  kind='word';
 }else return fail(MESSAGES.blocked);
 return {ok:true,ext,kind,contentType:CONTENT_TYPES[ext],storedExt};
}

// ---- Photo compression -------------------------------------------------
function defaultEnv(){
 return {
  async decode(file){
   if(typeof createImageBitmap==='function'){
    const bmp=await createImageBitmap(file,{imageOrientation:'from-image'});
    return {width:bmp.width,height:bmp.height,source:bmp,close(){if(bmp.close)bmp.close()}};
   }
   const url=URL.createObjectURL(file);
   try{
    const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(new Error('decode'));i.src=url});
    return {width:img.naturalWidth,height:img.naturalHeight,source:img,close(){}};
   }finally{URL.revokeObjectURL(url)}
  },
  createCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
 };
}
function toBlob(canvas,type,quality){
 return new Promise((res,rej)=>{try{canvas.toBlob(b=>b?res(b):rej(new Error('encode')),type,quality)}catch(e){rej(e)}});
}
async function encode(env,decoded,w,h,type,quality){
 const canvas=env.createCanvas(w,h),ctx=canvas.getContext('2d');
 if(type==='image/jpeg'){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h)}
 ctx.drawImage(decoded.source,0,0,w,h);
 return toBlob(canvas,type,quality);
}
async function isJpegBlob(blob){const b=new Uint8Array(await blob.slice(0,3).arrayBuffer());return startsWith(b,SIG.jpg)}
async function toJpeg(env,decoded,startScale){
 const QUALITIES=[0.85,0.78,0.70,0.60,0.50];
 const longest=Math.max(decoded.width,decoded.height);
 let scale=Math.min(1,MAX_EDGE/longest)*(startScale||1);
 for(let round=0;round<12;round++){
  const w=Math.max(1,Math.round(decoded.width*scale)),h=Math.max(1,Math.round(decoded.height*scale));
  if(w<16||h<16)break;
  for(const q of(round===0?QUALITIES:[0.5])){
   const blob=await encode(env,decoded,w,h,'image/jpeg',q);
   if(blob.size<=MAX_PHOTO_BYTES){
    if(!(await isJpegBlob(blob)))return null;
    return blob;
   }
  }
  scale*=0.8;
 }
 return null;
}
async function compressPhoto(file,options){
 const env=(options&&options.env)||defaultEnv();
 const ext=extensionOf(file.name),isPng=ext==='png';
 let decoded;
 try{decoded=await env.decode(file)}catch(e){return {ok:false,message:MESSAGES.photoUnreadable}}
 try{
  if(!decoded||!(decoded.width>0)||!(decoded.height>0))return {ok:false,message:MESSAGES.photoUnreadable};
  if(decoded.width*decoded.height>MAX_PIXELS)return {ok:false,message:MESSAGES.photoTooBig};
  const longest=Math.max(decoded.width,decoded.height);
  let blob=null,type,storedExt;
  try{
   if(isPng&&file.size<=MAX_PHOTO_BYTES&&longest<=MAX_EDGE){
    const png=await encode(env,decoded,decoded.width,decoded.height,'image/png');
    if(png.size<=MAX_PHOTO_BYTES&&startsWith(new Uint8Array(await png.slice(0,8).arrayBuffer()),SIG.png)){blob=png;type='image/png';storedExt='png'}
   }
   if(!blob){blob=await toJpeg(env,decoded);type='image/jpeg';storedExt='jpg'}
  }catch(e){return {ok:false,message:MESSAGES.photoFailed}}
  if(!blob)return {ok:false,message:MESSAGES.photoFailed};
  const name=alignExtension(file.name,storedExt);
  const out=new File([blob],name,{type,lastModified:Date.now()});
  return {ok:true,file:out,name,contentType:type,storedExt};
 }finally{if(decoded&&decoded.close)try{decoded.close()}catch(e){}}
}

async function prepare(file,options){
 const v=await validate(file,options);
 if(!v.ok)return v;
 if(v.kind!=='photo'){
  return {ok:true,file,original:file,name:sanitiseName(file.name),contentType:v.contentType,storedExt:v.storedExt,compressed:false};
 }
 const c=await compressPhoto(file,options);
 if(!c.ok)return c;
 if(prepared)prepared.add(c.file);
 return {ok:true,file:c.file,original:file,name:c.name,contentType:c.contentType,storedExt:c.storedExt,compressed:true};
}
function isPrepared(file){return !!(prepared&&prepared.has(file))}

return {MESSAGES,MAX_BYTES,MAX_PHOTO_BYTES,DEFAULT_ALLOWED,QUOTE_ALLOWED,extensionOf,sanitiseName,alignExtension,storagePath,validate,prepare,compressPhoto,isPrepared,zipEntryNames};
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const G=require('../upload-guard.js');
const M=G.MESSAGES;
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');

const mk=(bytes,name,extra)=>new File([Buffer.concat([Buffer.from(bytes),Buffer.from(extra||'')])],name);
const JPG=[0xFF,0xD8,0xFF,0xE0,0,0x10,0x4A,0x46,0x49,0x46,0];
const PNG=[0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0,0,0,0];

// Minimal real ZIP (stored entries, central directory, EOCD).
function zip(names){
 const parts=[],cd=[];let off=0;
 for(const n of names){
  const nb=Buffer.from(n),data=Buffer.from('x');
  const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt32LE(data.length,18);lh.writeUInt32LE(data.length,22);lh.writeUInt16LE(nb.length,26);
  parts.push(lh,nb,data);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt32LE(data.length,20);ch.writeUInt32LE(data.length,24);ch.writeUInt16LE(nb.length,28);ch.writeUInt32LE(off,42);
  cd.push(ch,nb);off+=30+nb.length+data.length;
 }
 const cdBuf=Buffer.concat(cd),eocd=Buffer.alloc(22);
 eocd.writeUInt32LE(0x06054b50,0);eocd.writeUInt16LE(names.length,8);eocd.writeUInt16LE(names.length,10);eocd.writeUInt32LE(cdBuf.length,12);eocd.writeUInt32LE(off,16);
 return Buffer.concat([...parts,cdBuf,eocd]);
}
const docx=(names,name)=>new File([zip(names)],name||'a.docx');

test('valid files are accepted with the right content types',async()=>{
 const cases=[
  [mk(JPG,'a.JPG'),'image/jpeg','jpg'],[mk(JPG,'a.jpeg'),'image/jpeg','jpg'],[mk(PNG,'a.png'),'image/png','png'],
  [mk('%PDF-1.7\n','a.pdf'),'application/pdf','pdf'],
  [docx(['[Content_Types].xml','word/document.xml']),'application/vnd.openxmlformats-officedocument.wordprocessingml.document','docx'],
  [mk([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1,0],'a.doc'),'application/vnd.openxmlformats-officedocument.wordprocessingml.document','doc'],
  [mk('{\\rtf1\\ansi hello}','notice.doc'),'application/vnd.openxmlformats-officedocument.wordprocessingml.document','doc'],
  [mk('{\\rtf1\\ansi hello}','a.rtf'),'application/vnd.openxmlformats-officedocument.wordprocessingml.document','rtf'],
  [mk('AC1032xxxxxxxx','a.dwg'),'image/vnd.dwg','dwg']
 ];
 for(const [f,ct,ext] of cases){const v=await G.validate(f);assert.equal(v.ok,true,f.name);assert.equal(v.contentType,ct,f.name);assert.equal(v.storedExt,ext,f.name)}
});

test('disguised and blocked files are rejected with the exact messages',async()=>{
 const bad=async(f,msg,opt)=>{const v=await G.validate(f,opt);assert.equal(v.ok,false,f.name);assert.equal(v.message,msg,f.name)};
 await bad(mk('<svg xmlns="x"></svg>','a.jpg'),M.blocked);
 await bad(mk('<html></html>','a.pdf'),M.blocked);
 await bad(mk('MZ\x90\x00','a.png'),M.blocked);
 await bad(new File([zip(['hello.txt'])],'a.docx'),M.blocked);
 await bad(new File([zip(['word/document.xml'])],'a.docm'),M.macro);
 await bad(docx(['word/document.xml','word/vbaProject.bin']),M.macro);
 await bad(mk('x','a.heic'),"iPhone HEIC photos aren't supported yet \u2014 please upload as JPG, PNG or PDF.");
 await bad(mk('x','a.HEIF'),M.heic);
 await bad(mk('x','a.zip'),'Please unzip the folder first and upload the PDFs, Word docs or photos inside.');
 await bad(mk('x','a.rar'),M.archive);
 await bad(mk('x','a.dxf'),"DXF files aren't supported yet \u2014 please upload a DWG or a PDF with dimensions.");
 await bad(mk('x','a.xlsx'),"Spreadsheets aren't supported yet \u2014 please save as a PDF and upload that.");
 await bad(mk('x','a.xls'),M.spreadsheet);
 await bad(mk('x','a.xlsm'),M.macro);
 for(const n of['a.svg','a.html','a.htm','a.exe','a.bat','a.sh','a.js','noext'])await bad(mk('x',n),M.blocked);
 assert.equal(M.macro,"Macro-enabled Office files aren't accepted \u2014 please save as PDF or standard .docx without macros.");
 assert.equal(M.blocked,"This file type isn't accepted \u2014 please upload a PDF, Word doc (.docx, .doc, .rtf), DWG, JPG or PNG.");
 await bad(new File([],'a.pdf'),M.empty);
 const big={name:'a.pdf',size:26214401,slice(){throw new Error('content must not be read')}};
 await bad(big,M.tooLarge);
 assert.equal((await G.validate({name:'a.pdf',size:26214400,slice:()=>new Blob(['%PDF-'])})).ok,true);
});

test('quote allow-list rejects photos and DWG',async()=>{
 const opt={allowed:G.QUOTE_ALLOWED};
 for(const f of[mk(JPG,'a.jpg'),mk(PNG,'a.png'),mk('AC1032','a.dwg')])assert.equal((await G.validate(f,opt)).ok,false,f.name);
 assert.equal((await G.validate(mk('%PDF-1','a.pdf'),opt)).ok,true);
 assert.equal((await G.validate(docx(['word/document.xml']),opt)).ok,true);
 assert.equal((await G.validate(mk('{\\rtf1}','a.rtf'),opt)).ok,true);
});

test('filename sanitising and uuid-only storage paths',()=>{
 assert.equal(G.sanitiseName('../../etc/passwd'),'passwd');
 assert.equal(G.sanitiseName('C:\\x\\y\\plan.pdf'),'plan.pdf');
 assert.equal(G.sanitiseName('a\u0000b\u0007c.pdf'),'abc.pdf');
 assert.equal(G.sanitiseName('it\'s "a" `b`.pdf'),'its a b.pdf');
 assert.equal(G.sanitiseName('...  .hidden.pdf'),'hidden.pdf');
 assert.equal(G.sanitiseName(''),'document');
 const long=G.sanitiseName('a'.repeat(300)+'.pdf');
 assert.equal(long.length,120);assert.ok(long.endsWith('.pdf'));
 const p=G.storagePath('uid','pid','pdf');
 assert.match(p,/^uid\/pid\/[0-9a-f-]{36}\.(pdf|docx|doc|rtf|dwg|png|jpg)$/);
 assert.throws(()=>G.storagePath('uid','pid','exe'));
 assert.equal(G.storagePath('u','p','jpg','abc'),'u/p/abc.jpg');
});

test('platform.js: signed urls always download with a safe name; path never uses file.name',()=>{
 const src=read('platform.js');
 const calls=src.match(/createSignedUrl\([^\n]*/g)||[];
 assert.ok(calls.length>=1);
 for(const c of calls)assert.match(c,/\{download:\s*\w+\}/,c);
 assert.doesNotMatch(src,/isDwg/);
 const up=src.slice(src.indexOf('async function uploadProjectDocument'),src.indexOf('async function projectDocumentUrl'));
 assert.match(up,/guard\.storagePath\(user\.id,projectId,storedExt\)/);
 assert.doesNotMatch(up,/path=`[^`]*file\.name/);
 assert.match(up,/UploadGuard/);
});

// ---- photo compression with a mocked canvas / decoder ----
function mockEnv(w,h,sizeFor){
 const calls=[];
 return {calls,
  async decode(){return {width:w,height:h,source:{}}},
  createCanvas(cw,ch){return {getContext:()=>({fillRect(){},drawImage(){}}),toBlob(cb,type,q){
   calls.push({w:cw,h:ch,type,q});
   const head=type==='image/png'?PNG:JPG;
   const n=sizeFor({w:cw,h:ch,type,q});
   cb(new Blob([Buffer.concat([Buffer.from(head),Buffer.alloc(Math.max(0,n-head.length))])],{type}))}}}
 };
}
const MB=1048576;
test('jpeg is always re-encoded, quality steps down, output <= 2 MB and a real JPEG',async()=>{
 const env=mockEnv(4000,3000,({q,w})=>q>=0.7?3*MB:q>=0.6?1.5*MB:MB);
 const r=await G.prepare(mk(JPG,'Site Photo.JPG','x'),{env});
 assert.equal(r.ok,true);assert.equal(r.compressed,true);assert.equal(r.contentType,'image/jpeg');assert.equal(r.storedExt,'jpg');
 assert.equal(r.name,'Site Photo.jpg');
 assert.ok(r.file.size<=2097152);
 assert.deepEqual([...new Uint8Array(await r.file.slice(0,3).arrayBuffer())],[0xFF,0xD8,0xFF]);
 assert.deepEqual(env.calls.map(c=>c.q),[0.85,0.78,0.70,0.60]);
 assert.equal(Math.max(env.calls[0].w,env.calls[0].h),2048);
 assert.equal(env.calls[0].h,1536);
 assert.notEqual(r.file,r.original);assert.equal(r.original.name,'Site Photo.JPG');
 assert.equal(G.isPrepared(r.file),true);
});
test('small jpeg is re-encoded (metadata stripped) and never upscaled',async()=>{
 const env=mockEnv(800,600,()=>50000);
 const r=await G.prepare(mk(JPG,'a.jpeg'),{env});
 assert.equal(r.ok,true);assert.equal(r.name,'a.jpg'.replace('a.jpg','a.jpg'));assert.deepEqual([env.calls[0].w,env.calls[0].h],[800,600]);
});
test('jpeg that stays too big is scaled down until it fits',async()=>{
 const env=mockEnv(4000,3000,({w})=>w>1500?3*MB:MB);
 const r=await G.prepare(mk(JPG,'a.jpg'),{env});
 assert.equal(r.ok,true);assert.ok(r.file.size<=2097152);
});
test('hopeless jpeg is rejected plainly',async()=>{
 const r=await G.prepare(mk(JPG,'a.jpg'),{env:mockEnv(4000,3000,()=>5*MB)});
 assert.equal(r.ok,false);assert.equal(r.message,M.photoFailed);
});
test('over 100 megapixels is rejected; undecodable photo is rejected',async()=>{
 const r=await G.prepare(mk(JPG,'a.jpg'),{env:mockEnv(10001,10000,()=>1)});
 assert.equal(r.ok,false);assert.equal(r.message,M.photoTooBig);
 const bad=await G.prepare(mk(PNG,'a.png'),{env:{decode:async()=>{throw new Error('x')},createCanvas(){}}});
 assert.equal(bad.message,'This photo could not be read \u2014 please upload it as JPG or PNG.');
});
test('small png stays png; large or oversized png becomes jpg',async()=>{
 const env=mockEnv(1000,800,()=>100000);
 const r=await G.prepare(mk(PNG,'plan.png'),{env});
 assert.equal(r.ok,true);assert.equal(r.contentType,'image/png');assert.equal(r.storedExt,'png');assert.equal(r.name,'plan.png');
 assert.equal(env.calls[0].type,'image/png');
 // > 2048 px
 const env2=mockEnv(3000,2000,()=>200000);
 const r2=await G.prepare(mk(PNG,'plan.png'),{env:env2});
 assert.equal(r2.contentType,'image/jpeg');assert.equal(r2.storedExt,'jpg');assert.equal(r2.name,'plan.jpg');assert.equal(env2.calls[0].type,'image/jpeg');
 // > 2 MB source
 const big=new File([Buffer.concat([Buffer.from(PNG),Buffer.alloc(3*MB)])],'big.png');
 const r3=await G.prepare(big,{env:mockEnv(1000,800,()=>200000)});
 assert.equal(r3.name,'big.jpg');assert.equal(r3.contentType,'image/jpeg');
 // png re-encode itself exceeds 2 MB
 const r4=await G.prepare(mk(PNG,'x.png'),{env:mockEnv(1000,800,({type})=>type==='image/png'?3*MB:100000)});
 assert.equal(r4.name,'x.jpg');
});
test('pdf, word and dwg files are returned untouched',async()=>{
 const files=[mk('%PDF-1.4','a.pdf'),docx(['word/document.xml']),mk('{\\rtf1}','a.doc'),mk('AC1027','a.dwg')];
 for(const f of files){
  const r=await G.prepare(f,{env:{decode(){throw new Error('must not decode')}}});
  assert.equal(r.ok,true);assert.equal(r.file,f);assert.equal(r.original,f);assert.equal(r.compressed,false);
 }
});

test('wiring: every upload input goes through the shared guard',()=>{
 const app=read('app.js'),html=read('index.html');
 assert.doesNotMatch(app,/\.test\(file\.name\)/);
 const s2=app.slice(app.indexOf('function wireStage2EvidenceUpload'),app.indexOf('function wireStage2EvidenceUpload')+600);
 assert.match(s2,/uploadProjectFiles\(/);
 assert.match(app,/id="s2files" multiple accept="\.pdf,\.docx,\.doc,\.rtf,\.dwg,\.png,\.jpg,\.jpeg"/);
 const up=app.slice(app.indexOf('async function uploadProjectFiles'),app.indexOf('function projectDocuments('));
 assert.match(up,/guard\.prepare\(file\)/);assert.match(up,/prep\.original/);assert.match(up,/prep\.file/);
 const rep=app.slice(app.indexOf("'#replaceDocument'+index"),app.indexOf('async function viewProjectDocument'));
 assert.match(rep,/UploadGuard\.prepare/);assert.match(rep,/extractEvidenceText\(prep\.original\)/);assert.match(rep,/\.\.\.entry/);
 const q=app.slice(app.indexOf('async function addQuote'),app.indexOf('function requestThreeSuppliers'));
 assert.match(q,/UploadGuard\.prepare\(file,\{allowed:UploadGuard\.QUOTE_ALLOWED\}\)/);assert.match(q,/extractEvidenceText\(prep\.original\)/);
 // 29 Dec 2026: the Stage 1 upload inputs (ypUploadInput, workspaceDocumentFiles) are removed; uploads only happen in Stage 2.
 for(const id of['ypUploadInput','workspaceDocumentFiles'])assert.doesNotMatch(app,new RegExp(id));
 for(const id of['projectDocumentFiles','s2files'])assert.match(app,new RegExp(id));
 assert.match(app,/uploadProjectFiles\(p,input,/);assert.match(app,/data-s2-input/);
 // no alerts for upload errors
 const note=app.slice(app.indexOf('function uploadNote'),app.indexOf('async function uploadProjectFiles'));
 assert.doesNotMatch(note,/alert\(/);assert.doesNotMatch(up,/alert\(/);
 assert.doesNotMatch(app.slice(app.indexOf('async function addEvidenceFiles'),app.indexOf('async function addEvidenceFiles')+200),/:alert/);
 assert.doesNotMatch(up+note,/innerHTML\s*=\s*[^;]*file/);
 // wording
 assert.doesNotMatch(app,/Download DWG/);assert.doesNotMatch(app,/>View<\/button>|'View'/);
 assert.match(app,/select Download again/);assert.match(app,/Sign in to download the stored document/);
 // script order
 const g=html.indexOf('upload-guard.js'),p=html.indexOf('platform.js?'),a=html.indexOf('app.js?');
 assert.ok(g>0&&g<p&&p<a);
 assert.match(html,/<script src="upload-guard\.js\?v=merge-20261219e"><\/script>/);
});

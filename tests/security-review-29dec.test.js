
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const APP=path.resolve(__dirname,'../Project-Check-MVP-Master-Build');
const read=f=>fs.readFileSync(path.join(APP,f),'utf8');

function uploadFixture({access,ok=true,project={stage1Complete:true}}){
 const src=read('platform.js');
 const code=src.slice(src.indexOf('async function uploadProjectDocument'),src.indexOf('async function deleteProjectDocument'));
 const calls=[];
 const user={id:'user-1'};
 const guard={isPrepared:()=>true,validate:async()=>({ok:true,contentType:'application/pdf',storedExt:'pdf'}),sanitiseName:n=>n,storagePath:(u,p,e)=>u+'/'+p+'/file.'+e};
 const client={
  auth:{getSession:async()=>({data:{session:{access_token:'verified-token'}}}),getUser:async()=>({data:{user}})},
  storage:{from:()=>({upload:async()=>{calls.push('storage');return {error:null}}})},
  from:table=>({
   select(){return this},eq(){return this},
   async maybeSingle(){return {data:{project_data:project},error:null}},
   async insert(){calls.push(table);return {error:null}}
  })
 };
 const ctx={enabled:true,client,window:{UploadGuard:guard},assert:e=>{if(e)throw e},captureState:async()=>{},
  fetch:async(url,opts)=>{calls.push({url,authorization:opts.headers.Authorization});if(!access&&!ok)throw new Error('offline');return {ok,json:async()=>access}}};
 vm.createContext(ctx);
 vm.runInContext(code+';this.upload=uploadProjectDocument;',ctx);
 return {ctx,calls};
}
const file=name=>({name});

test('Shared upload asks the server and stores a file only for an allowed Stage 2 project',async()=>{
 const f=uploadFixture({access:{allowed:true,mode:'open'}});
 const result=await f.ctx.upload('project-1',file('plan.pdf'));
 assert.equal(result,'user-1/project-1/file.pdf');
 assert.equal(f.calls[0].url,'/api/stage2-access');
 assert.equal(f.calls[0].authorization,'Bearer verified-token');
 assert.ok(f.calls.includes('storage'));
});

test('Shared upload stores nothing when Stage 2 is closed, unpaid or unreachable',async()=>{
 const message="Stage 2 is coming soon. Your Stage 1 report is ready now, and we'll let you know when Stage 2 opens.";
 for(const opts of [
  {access:{allowed:false,mode:'coming-soon',message}},
  {access:{allowed:false,mode:'paid'}},
  {access:null,ok:false}
 ]){
  const f=uploadFixture(opts);
  await assert.rejects(f.ctx.upload('project-1',file('plan.pdf')));
  assert.equal(f.calls.includes('storage'),false);
 }
});

test('Shared upload and database insert policies reject projects still in Stage 1 and preserve existing files',async()=>{
 const f=uploadFixture({access:{allowed:true,mode:'open'},project:{stage1Complete:false}});
 await assert.rejects(f.ctx.upload('project-1',file('plan.pdf')),/Complete Stage 1/);
 assert.equal(f.calls.includes('storage'),false);
 const sql=fs.readFileSync(path.resolve(__dirname,'../supabase/migrations/20261229_003_storage_upload_hardening.sql'),'utf8');
 const policies=sql.split('CREATE POLICY').slice(1);
 for(const name of ['"private project document upload"','"own documents insert"']){
  const p=policies.find(x=>x.trim().startsWith(name));
  assert.ok(p&&p.includes("p.project_data -> 'stage1Complete' = 'true'::jsonb"),name);
 }
 for(const name of ['"private project document read"','"private project document delete"']){
  const p=policies.find(x=>x.trim().startsWith(name));
  assert.ok(p&&!p.includes('stage1Complete'),name);
 }
});

test('Server checks the allowlist using the email returned by Supabase',async()=>{
 const S={...process.env},oldFetch=global.fetch;
 try{
  Object.assign(process.env,{STAGE2_MODE:'coming-soon',STAGE2_ALLOW_EMAILS:'tester@example.com',SUPABASE_URL:'https://db.example',SUPABASE_PUBLISHABLE_KEY:'public-key'});
  const handler=require(path.join(APP,'api/stage2-access.js'));
  const run=async(email,queryEmail)=>{
   global.fetch=async()=>({status:200,ok:true,json:async()=>({id:'u1',email})});
   const res={headers:{},setHeader(k,v){this.headers[k]=v},status(c){this.code=c;return this},json(b){this.body=b;return this}};
   await handler({method:'GET',headers:{authorization:'Bearer abcdefghijklmnop'},query:{email:queryEmail},url:'/api/stage2-access?email='+queryEmail},res);
   return res.body;
  };
  assert.equal((await run('client@example.com','tester@example.com')).allowed,false);
  assert.equal((await run('tester@example.com','client@example.com')).allowed,true);
 }finally{
  global.fetch=oldFetch;
  for(const k of Object.keys(process.env))if(!(k in S))delete process.env[k];
  Object.assign(process.env,S);
 }
});

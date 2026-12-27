#!/usr/bin/env node
/*
 * Dependency-free DXF summary. Runs inside the Vercel Sandbox (written there by api/drawing-dwg.js) and prints one compact
 * JSON object on stdout: layers, title-block attributes, DIMENSION entities (measurement + override text + layer),
 * TEXT / MTEXT / ATTRIB text, and entity counts. Text inside BLOCK definitions is kept only when that block is actually
 * INSERTed (directly or through another used block); unused block text is dropped.
 *
 * Usage: node dxf-summary.js file.dxf          (also: require('./dxf-summary').summarise(text))
 */
'use strict';
const MAX_BYTES=80*1024;

// \U+XXXX escapes, MTEXT formatting codes and %% symbols -> plain text.
function plain(s){
  return String(s||'')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))
    .replace(/%%[dD]/g,'°').replace(/%%[pP]/g,'±').replace(/%%[cC]/g,'Ø').replace(/%%%/g,'%')
    .replace(/\\\\/g,'\u0001').replace(/\\\{/g,'\u0002').replace(/\\\}/g,'\u0003')
    .replace(/\\P/gi,' ').replace(/\\~/g,' ')
    .replace(/\\S([^;^]*)[\^\/#]([^;]*);/g,'$1/$2')
    .replace(/\\[fF][^;]*;/g,'').replace(/\\[CcHhQqWwTtAa][^;]*;/g,'').replace(/\\[LlOoKk]/g,'')
    .replace(/[{}]/g,'')
    .replace(/\u0001/g,'\\').replace(/\u0002/g,'{').replace(/\u0003/g,'}')
    .replace(/\s+/g,' ').trim();
}
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null};
const pos=n=>n===null?null:Math.abs(n)<1000?Math.round(n*100)/100:Math.round(n);

function summarise(text){
  const counts={},layers=[],used=new Map(); // used: container (null = drawing) -> Set of inserted block names
  const items=[]; // {kind,block,...}
  let section=null,cur=null,curBlock=null,lastInsert=null,lastPair=null,pairs=0;
  const flush=()=>{
    if(!cur)return;
    const e=cur;cur=null;
    if(section==='TABLES'){if(e.t==='LAYER'&&e.v2&&layers.length<400)layers.push(e.v2);return}
    if(section==='BLOCKS'){if(e.t==='BLOCK'){curBlock=e.v2||null;return}if(e.t==='ENDBLK'){curBlock=null;return}}
    if(section!=='ENTITIES'&&section!=='BLOCKS')return;
    if(e.t==='SEQEND'){lastInsert=null;return}
    counts[e.t]=(counts[e.t]||0)+1;
    const container=section==='BLOCKS'?curBlock:null;
    if(e.t==='INSERT'){
      lastInsert={name:e.v2||'',container};
      if(e.v2){if(!used.has(container))used.set(container,new Set());used.get(container).add(e.v2)}
    }else if(e.t==='ATTRIB'&&lastInsert){
      const v=plain(e.v1);
      if(v)items.push({kind:'attrib',block:lastInsert.name,container:lastInsert.container,tag:e.v2||'',text:v,layer:e.layer});
    }else if(e.t==='TEXT'){
      const v=plain(e.v1);if(v)items.push({kind:'text',container,text:v,layer:e.layer,x:pos(e.x),y:pos(e.y),paper:e.paper});
    }else if(e.t==='MTEXT'){
      const v=plain(e.v3.join('')+(e.v1||''));if(v)items.push({kind:'text',container,text:v,layer:e.layer,x:pos(e.x),y:pos(e.y),paper:e.paper});
    }else if(e.t==='DIMENSION'){
      items.push({kind:'dim',container,m:e.m,text:plain(e.v1),layer:e.layer,x:pos(e.x11),y:pos(e.y11),type:e.f70===null?null:(e.f70&7)});
    }
  };
  // Pair scanner without building one giant array of lines.
  let i=0;const n=text.length;
  const line=()=>{if(i>=n)return null;let j=text.indexOf('\n',i);if(j<0)j=n;let s=text.slice(i,j);i=j+1;return s.charCodeAt(s.length-1)===13?s.slice(0,-1):s};
  for(;;){
    const c=line();if(c===null)break;const v=line();if(v===null)break;
    const code=parseInt(c,10);if(!Number.isFinite(code))continue;
    pairs++;lastPair=[code,v.trim()];
    if(code===0){
      flush();
      const t=v.trim();
      if(t==='SECTION'||t==='ENDSEC'||t==='EOF'){if(t!=='SECTION')section=null;cur=null;if(t==='SECTION')cur={t:'SECTION',v1:null,v2:null,v3:[],layer:'',x:null,y:null,x11:null,y11:null,m:null,f70:null,paper:false}}
      else cur={t,v1:null,v2:null,v3:[],layer:'',x:null,y:null,x11:null,y11:null,m:null,f70:null,paper:false};
      continue;
    }
    if(!cur)continue;
    if(cur.t==='SECTION'){if(code===2){section=v.trim();cur=null}continue}
    switch(code){
      case 1:cur.v1=v;break;
      case 2:cur.v2=v.trim();break;
      case 3:cur.v3.push(v);break;
      case 8:cur.layer=v.trim();break;
      case 10:cur.x=num(v);break;
      case 20:cur.y=num(v);break;
      case 11:cur.x11=num(v);break;
      case 21:cur.y11=num(v);break;
      case 42:if(cur.t==='DIMENSION')cur.m=num(v);break;
      case 67:cur.paper=v.trim()==='1';break;
      case 70:if(cur.f70===null)cur.f70=parseInt(v,10);break;
    }
  }
  flush();
  const eof=Boolean(lastPair&&lastPair[0]===0&&lastPair[1]==='EOF');

  // Blocks actually used: reachable from the drawing itself through INSERTs.
  const reach=new Set(),queue=[...(used.get(null)||[])];
  while(queue.length){const b=queue.pop();if(reach.has(b))continue;reach.add(b);(used.get(b)||new Set()).forEach(x=>queue.push(x))}
  const keep=it=>it.container===null||reach.has(it.container);
  const droppedBlockItems=items.filter(it=>!keep(it)).length;
  const live=items.filter(keep);

  const seen=new Map(),dedupe=(list,keyOf)=>{const out=[];list.forEach(it=>{const k=keyOf(it),prev=seen.get(k);if(prev){prev.n=(prev.n||1)+1}else{seen.set(k,it);out.push(it)}});return out};
  const dims=dedupe(live.filter(it=>it.kind==='dim'),it=>'d|'+it.m+'|'+it.text+'|'+it.layer+'|'+it.x+'|'+it.y);
  const attribs=dedupe(live.filter(it=>it.kind==='attrib'),it=>'a|'+it.block+'|'+it.tag+'|'+it.text);
  const modelText=dedupe(live.filter(it=>it.kind==='text'&&it.container===null),it=>'t|'+it.text+'|'+it.layer+'|'+it.x+'|'+it.y);
  const blockText=dedupe(live.filter(it=>it.kind==='text'&&it.container!==null),it=>'b|'+it.container+'|'+it.text);

  const shape={
    layers,
    titleBlock:attribs.map(a=>({block:a.block,tag:a.tag,value:a.text})),
    dimensions:dims.map(d=>({m:d.m===null?null:Math.round(d.m*1000)/1000,text:d.text,layer:d.layer,x:d.x,y:d.y})),
    text:modelText.map(t=>t.paper?[t.text,t.layer,t.x,t.y,'paper']:[t.text,t.layer,t.x,t.y]),
    blockText:blockText.map(t=>[t.container,t.text]),
    counts
  };
  const stats={eof,pairs,textCount:modelText.length+blockText.length+attribs.length,dimensionCount:dims.length,droppedUnusedBlockText:droppedBlockItems,truncated:false};
  // Cap at ~80 KB: block text first, then plain text, then layers; dimensions and title block last.
  const build=()=>JSON.stringify({...shape,stats});
  let out=build();
  const trim=(arr,factor)=>{arr.length=Math.floor(arr.length*factor)};
  for(let guard=0;out.length>MAX_BYTES&&guard<60;guard++){
    stats.truncated=true;
    if(shape.blockText.length>20)trim(shape.blockText,.6);
    else if(shape.text.length>40)trim(shape.text,.8);
    else if(shape.layers.length>30)trim(shape.layers,.5);
    else if(shape.dimensions.length>40)trim(shape.dimensions,.8);
    else if(shape.titleBlock.length>40)trim(shape.titleBlock,.8);
    else break;
    out=build();
  }
  return JSON.parse(out);
}

module.exports={summarise,plain};
if(require.main===module){
  const file=process.argv[2];
  if(!file){process.stderr.write('usage: node dxf-summary.js file.dxf\n');process.exit(2)}
  const text=require('fs').readFileSync(file,'utf8');
  process.stdout.write(JSON.stringify(summarise(text)));
}

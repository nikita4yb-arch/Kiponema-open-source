const model=require('./model.cjs')
const {createHash}=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const path=require('node:path')
let instance,index,cache,warming,retryAt=0
const signature=s=>createHash('sha256').update('mini1:'+s).digest('hex')
function segment(n){
 const prefix=[n.title,n.area,...(n.tags||[])].filter(Boolean).join(' · ').slice(0,160)
 const text=[n.text,n.details,n.coreIdea].filter(Boolean).join(' ').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g,'$2').replace(/\s+/g,' ').trim()
 const parts=[]
 for(let start=0;start<text.length;start+=285)parts.push(prefix+' '+text.slice(start,start+340))
 return parts.length?parts:[prefix]
}
async function engine(){
 const ort=require('onnxruntime-node')
 const {Tokenizer}=require('@huggingface/tokenizers')
 const tok=new Tokenizer(JSON.parse(model.read('tokenizer.json')),{bos_token:'<s>',eos_token:'</s>',cls_token:'<s>',sep_token:'</s>',pad_token:'<pad>',unk_token:'<unk>'})
 const session=await ort.InferenceSession.create(model.read('onnx/model_quantized.onnx'),{intraOpNumThreads:3,interOpNumThreads:1,executionProviders:['cpu']})
 return async texts=>{
  const rows=texts.map(t=>{
   const ids=tok.encode(t).ids
   return ids.length>128?[...ids.slice(0,127),2]:ids
  })
  const size=Math.max(...rows.map(r=>r.length)),shape=[rows.length,size]
  const input=new BigInt64Array(size*rows.length).fill(1n),mask=new BigInt64Array(input.length)
  rows.forEach((r,i)=>{input.set(r.map(BigInt),i*size);mask.fill(1n,i*size,i*size+r.length)})
  const tensor=v=>new ort.Tensor('int64',v,shape)
  const output=await session.run({input_ids:tensor(input),attention_mask:tensor(mask),token_type_ids:tensor(new BigInt64Array(input.length))})
  const {data,dims}=output.last_hidden_state,dim=dims[2]
  return rows.map((row,i)=>{
   const v=new Float32Array(dim)
   for(let j=0;j<row.length;j++)for(let k=0;k<dim;k++)v[k]+=data[(i*size+j)*dim+k]
   const norm=Math.hypot(...v)||1
   for(let k=0;k<dim;k++)v[k]/=norm
   return v
  })
 }
}
function store(){
 const sql=new DatabaseSync(path.join(require('./owner.cjs').root,'vectors-v1.sqlite'))
 sql.exec('PRAGMA busy_timeout=4000;CREATE TABLE IF NOT EXISTS vectors(hash TEXT PRIMARY KEY,v BLOB)')
 const get=sql.prepare('SELECT v FROM vectors WHERE hash=?'),put=sql.prepare('INSERT OR IGNORE INTO vectors VALUES(?,?)')
 return {get(key){const buf=get.get(key)?.v;return buf?.length===1536?new Float32Array(buf.slice().buffer):null},
  save(pairs){
   sql.exec('BEGIN IMMEDIATE')
   try{for(const [key,v] of pairs)put.run(key,Buffer.from(v.buffer));sql.exec('COMMIT')}
   catch(e){sql.exec('ROLLBACK');throw e}
  }}
}
async function build(db){
 const encode=await(instance??=engine()),sql=cache??=store()
 const lists=new Map(),vectors=new Map(),todo=new Map()
 for(const n of [...db.nodes,...db.areaInfo]){
  lists.set(n.id,segment(n).map(text=>{
   const hash=signature(text)
   if(!vectors.has(hash)&&!todo.has(hash)){
    const v=sql.get(hash)
    if(v)vectors.set(hash,v)
    else todo.set(hash,text)
   }
   return hash
  }))
 }
 const pending=[...todo]
 for(let i=0;i<pending.length;i+=8){
  const part=pending.slice(i,i+8),result=await encode(part.map(x=>x[1]))
  sql.save(part.map(([k],j)=>[k,result[j]]))
  part.forEach(([k],j)=>vectors.set(k,result[j]))
  await new Promise(resolve=>setImmediate(resolve))
 }
 index={version:db.version,lists,vectors,encode}
}
function prepare(db){
 if(!model.ready()||Date.now()<retryAt)return null
 if(index?.version===db.version)return Promise.resolve()
 if(!warming)warming=build(db).catch(e=>{retryAt=Date.now()+30000;instance=null;throw e}).finally(()=>{warming=null})
 return warming
}
async function search(db,query,wait=true,allowed=null){
 if(!query?.trim()||!model.ready())return {mode:'text',hits:[]}
 try{
  if(index?.version!==db.version){
   const job=prepare(db)
   if(!job)return {mode:'text',hits:[]}
   if(!wait){job.catch(()=>{});return {mode:'indexing',hits:[]}}
   await job
  }
  const current=index
  if(current?.version!==db.version)return {mode:'text',hits:[]}
  const [q]=await current.encode([query.trim().slice(0,500)])
  const hits=[]
  for(const [id,keys] of current.lists){
   if(allowed&&!allowed.has(id))continue
   let best=-1
   for(const key of keys){
    const v=current.vectors.get(key)
    let cos=0
    for(let j=0;j<v.length;j++)cos+=v[j]*q[j]
    best=Math.max(best,cos)
   }
   if(best>=.35)hits.push({id,score:Math.round(best*1000)/1000})
  }
  hits.sort((a,b)=>b.score-a.score)
  return {mode:'hybrid',hits:hits.filter(h=>h.score>=hits[0].score-.18)}
 }catch{return {mode:'unavailable',hits:[]}}
}
function centroid(parts){
 const v=new Float32Array(384)
 for(const part of parts)for(let j=0;j<v.length;j++)v[j]+=part[j]
 const norm=Math.hypot(...v)||1
 for(let j=0;j<v.length;j++)v[j]/=norm
 return v
}
async function vectorsFor(db,draft,wait){
 if(!model.ready())return {mode:'text'}
 try{
  if(index?.version!==db.version){
   const job=prepare(db)
   if(!job)return {mode:'text',hits:[]}
   if(!wait){job.catch(()=>{});return {mode:'indexing'}}
   await job
  }
  const current=index
  if(current?.version!==db.version)return {mode:'text'}
  if(!current.means)current.means=new Map([...current.lists].map(([id,keys])=>[id,centroid(keys.map(key=>current.vectors.get(key)))]))
  return {mode:'hybrid',means:current.means,draft:draft?centroid(await current.encode(segment(draft).slice(0,6))):null}
 }catch{return {mode:'text'}}
}
module.exports={search,prepare,segment,vectorsFor}

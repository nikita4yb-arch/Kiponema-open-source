const semantic=require('./semantic.cjs')
const normalized=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim()
const tokens=s=>new Set(normalized(s).match(/[\p{L}\p{N}+#]+/gu)||[])
const active=n=>!n.archived&&n.decisionState==='current'
function similarity(a,b){
 if(!a||!b)return 0
 let v=0
 for(let i=0;i<a.length;i++)v+=a[i]*b[i]
 return Math.min(1,v)
}
function describe(n,v){
 const title=normalized(n.title),body=normalized([n.text,n.details].filter(Boolean).join(' '))
 return {id:n.id,title,body,v,numbers:(title.match(/\d+/g)||[]).join(','),head:tokens(title),words:tokens(title+' '+body.slice(0,7000))}
}
function compare(a,b){
 const sameTitle=!!a.title&&a.title===b.title
 const sameText=a.body.length>=24&&a.body===b.body
 if(sameTitle&&a.body===b.body)return {reason:'identical',score:1}
 if(sameText)return {reason:'body',score:.99}
 if(sameTitle)return {reason:'title',score:.98}
 if(a.numbers!==b.numbers)return null
 const cosine=similarity(a.v,b.v)
 if(cosine<.76&&a.v&&b.v)return null
 const [small,big]=a.words.size<b.words.size?[a.words,b.words]:[b.words,a.words]
 let common=0
 if(small.size>=4&&small.size>=big.size*.45)for(const w of small)if(big.has(w))common++
 const overlap=2*common/(small.size+big.size||1)
 const headOverlap=2*[...a.head].filter(w=>b.head.has(w)).length/(a.head.size+b.head.size||1)
 if(overlap>=.86&&common>=6)return {reason:'words',score:Math.min(.97,overlap)}
 if(cosine>=.95&&headOverlap>=.45||cosine>=.92&&overlap>=.66)return {reason:'meaning',score:Math.min(.97,cosine)}
 return null
}
const scans=new WeakMap()
async function duplicates(db,{draft,itemId,clusterId,includeArchive=false,wait=true,limit=10,offset=0}={}){
 if(itemId&&draft)throw Error('Выбери запись или черновик.')
 const target=itemId&&db.nodes.find(n=>n.id===itemId)
 if(itemId&&(!target||!includeArchive&&!active(target)))throw Error('Знание не найдено.')
 if(clusterId&&!db.areaInfo.some(c=>c.id===clusterId))throw Error('Область не найдена.')
 const pool=db.nodes.filter(n=>(active(n)||includeArchive&&n.archived)&&(!clusterId||n.areaIds.includes(clusterId)))
 const cached=!draft&&!target&&!clusterId&&!includeArchive&&scans.get(db)
 let batch=cached
 if(!batch){
  const vec=await semantic.vectorsFor(db,draft,wait)
  if(vec.mode==='indexing')return {etag:db.version,mode:'indexing',entries:[]}
  const records=pool.map(n=>describe(n,vec.means?.get(n.id)))
  // Frequent template words are weaker evidence than distinctive terms.
  const freq=new Map()
  for(const r of records)for(const token of r.words)freq.set(token,(freq.get(token)||0)+1)
  const one=draft?describe(draft,vec.draft):target?describe(target,vec.means?.get(target.id)):null
  if(records.length>=30)for(const r of one?[...records,one]:records){
   for(const w of r.words)if(freq.get(w)>Math.max(6,records.length*.045))r.words.delete(w)
  }
  let matches=[]
  for(let i=0;i<records.length;i++){
   const a=records[i]
   if(one&&a.id===one.id)continue
   for(let j=one?-1:0;j<(one?0:i);j++){
    const b=one||records[j],hit=compare(a,b)
    if(hit)matches.push({first:a.id,second:b.id||null,reason:hit.reason,score:+hit.score.toFixed(3)})
   }
   if(!one&&i%50===49)await new Promise(resolve=>setImmediate(resolve))
  }
  matches.sort((a,b)=>b.score-a.score||a.first.localeCompare(b.first))
  if(!one){
   const best=new Map()
   for(const pair of matches)for(const id of [pair.first,pair.second])if(!best.has(id))best.set(id,pair)
   matches=matches.filter(p=>p.score>=.98||best.get(p.first)===p&&best.get(p.second)===p)
  }
  batch={mode:vec.mode,matches}
  if(!one&&!clusterId&&!includeArchive)scans.set(db,batch)
 }
 const {matches,mode}=batch
 return {etag:db.version,mode,totalMatched:matches.length,entries:matches.slice(offset,offset+limit),nextOffset:offset+limit<matches.length?offset+limit:null}
}
async function context(db,{query='',clusterId,limit=8}){
 if(clusterId&&!db.areaInfo.some(c=>c.id===clusterId))throw Error('Область не найдена.')
 const pool=db.nodes.filter(n=>active(n)&&(!clusterId||n.areaIds.includes(clusterId)))
 const words=normalized(query).split(' ').filter(Boolean)
 const {mode,hits}=words.length?await semantic.search(db,query,true,new Set(pool.map(n=>n.id))):{mode:'recent',hits:[]}
 const scores=new Map(hits.map(h=>[h.id,h.score]))
 const recent=(a,b)=>(b.updated||0)-(a.updated||0)||a.id.localeCompare(b.id)
 const seeds=pool.map(n=>{
  const hay=normalized([n.title,n.area,n.text,n.details,...n.tags].join(' '))
  const exact=words.length&&words.every(w=>hay.includes(w))
  return {n,score:(exact?1:0)+(scores.get(n.id)||0)}
 }).filter(r=>!words.length||r.score>0).sort((a,b)=>b.score-a.score||recent(a.n,b.n))
 const entries=[],seen=new Set()
 function add(n,why,via){
  if(entries.length>=limit||seen.has(n.id))return
  entries.push({n,why,via});seen.add(n.id)
 }
 for(const {n} of seeds.slice(0,Math.ceil(limit*.6)))add(n,words.length?'match':'recent')
 for(const {n} of seeds.slice(0,2)){
  const near=pool.filter(m=>!seen.has(m.id)&&(n.links.includes(m.id)||m.links.includes(n.id)))
  for(const m of near.sort(recent).slice(0,2))add(m,'linked',n.id)
 }
 for(const {n} of seeds)add(n,words.length?'match':'recent')
 return {entries,mode}
}
module.exports={duplicates,context,compare,describe,active}

const {DatabaseSync}=require('node:sqlite')
const {randomUUID,createHash}=require('node:crypto')
const media=require('./materials.cjs')
const icons=require('./icons.cjs')
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
function requireTrue(v,msg='Проверь данные.'){if(!v)throw Error(msg)}
const list=v=>{requireTrue(Array.isArray(v)&&v.every(x=>typeof x==='string'));return [...new Set(v.filter(Boolean))]}
const titleOf=s=>{requireTrue(typeof s==='string'&&s.trim()&&s.length<=500,'Проверь название.');return s.trim()}
const keyOk=id=>typeof id==='string'&&/^[\w.:-]{1,128}$/.test(id)
const same=(a,b)=>a.trim().toLowerCase()===b.trim().toLowerCase()
function refs(text,items){
 const ids=[]
 for(const m of text.matchAll(/\[\[([^\]\n|#]+)(?:[^\]\n]*)\]\]/g)){
  const key=m[1].trim().replace(/\.md$/i,'')
  if(items.has(key)){ids.push(key);continue}
  const matches=[...items.values()].filter(n=>same(n.title,key))
  if(matches.length===1)ids.push(matches[0].id)
 }
 return list(ids)
}
function state(base,delta){
 const areas=new Map(),items=new Map()
 base.areaInfo.forEach((c,i)=>areas.set(c.id,{...c,title:base.areas[i]}))
 const ids=new Map(base.areas.map((a,i)=>[a,base.areaInfo[i].id]))
 for(const n of base.nodes)items.set(n.id,{...n,areaIds:[n.area,...n.extraAreas].filter(Boolean).map(a=>ids.get(a))})
 for(const c of delta.areas)areas.set(c.id,c)
 for(const item of delta.nodes)if(item.deleted)items.delete(item.id);else items.set(item.id,item)
 // Older snapshots could store a separate archive flag or a deferred decision.
 for(const [id,n] of items){
  const decisionState=n.decisionState==='replaced'?'replaced':n.archived||n.decisionState==='deferred'||n.decisionState==='cancelled'?'cancelled':'current'
  items.set(id,{...n,decisionState,archived:decisionState!=='current'})
 }
 return {areas,items}
}
function materialize(base,delta){
 const {areas,items}=state(base,delta)
 const cs=[...areas.values()].map(c=>({...c,icon:c.icon||icons.suggest(c.title),iconMode:c.iconMode||'auto',memberIds:[]}))
 const by=new Map(cs.map(c=>[c.id,c]))
 const nodes=[...items.values()].map(n=>{
  const [area='',...extraAreas]=n.areaIds.map(id=>{const c=by.get(id);c.memberIds.push(n.id);return c.title})
  return {...n,archived:!!n.archived||n.decisionState!=='current',area,extraAreas,localPaths:media.paths(n)}
 })
 return {nodes,areas:cs.map(c=>c.title),areaInfo:cs,history:delta.history}
}
function change(base,delta,ops,actor,result){
 const {areas,items}=state(base,delta)
 const touched=new Set(),newIds=[]
 const put=(key,v)=>{const i=delta[key].findIndex(x=>x.id===v.id);if(i===-1)delta[key].push(v);else delta[key][i]=v}
 const now=Date.now()
 function remember(old){
  if(old)delta.history.unshift({before:old,at:now,action:'Изменён'})
 }
 function storeNode(old,n){
  remember(old)
  n.revision=(old?.revision||0)+1;n.updated=now;n.dateOnly=false
  if(!old)n.created=now
  items.set(n.id,n);put('nodes',n)
 }
 for(const op of ops){
  requireTrue(op&&typeof op==='object')
  if(op.kind==='merge'||op.kind==='undoMerge'){
   requireTrue(ops.length===1,'Объединение и отмена выполняются отдельным пакетом.')
   const fn=op.kind==='merge'?require('./merge.cjs').merge:require('./merge.cjs').undo
   Object.assign(result,fn(items,delta.history,op,storeNode));continue
  }
  const isArea=op.kind==='area'
  requireTrue(isArea||op.kind==='item')
  const id=op.id||(isArea?'cluster:':'')+randomUUID()
  requireTrue(keyOk(id)&&!touched.has(id),'Недопустимый или повторный ID.')
  touched.add(id)
  const old=(isArea?areas:items).get(id)
  if(actor==='ai'){
   if(op.create&&old)throw Error('ID_EXISTS '+id+': check duplicates or use a new id.')
   if(!op.create&&!old)throw Error('NOT_FOUND '+id+': check kind and id.')
   if(!op.create&&op.revision!==old.revision)throw Error('REVISION_CONFLICT '+id+': read full again and reconcile changes.')
  }
  requireTrue(op.create?!old&&![...delta.nodes].some(n=>n.id===id):old&&op.revision===old.revision,'Запись изменилась. Обнови карту.')
  if(op.create)newIds.push(id)
  if(isArea){
   const title=titleOf(op.title??old?.title)
   requireTrue(![...areas.values()].some(c=>c.id!==id&&same(c.title,title)),'Такая область уже есть.')
   const c={...old,id,title,coreIdea:op.coreIdea??old?.coreIdea??'',parentIds:list(op.parentIds??old?.parentIds??[]),
    relatedClusterIds:list(op.relatedClusterIds??old?.relatedClusterIds??[]),revision:(old?.revision||0)+1,updatedAt:new Date(now).toISOString()}
   requireTrue(typeof c.coreIdea==='string')
   if(op.icon!==undefined){
    requireTrue(actor!=='ai'||old?.iconMode!=='manual'||old.icon===op.icon,'Эта иконка закреплена вручную.')
    requireTrue(op.icon===''||icons.valid(op.icon),'Иконка не найдена.')
    if(actor!=='ai'||old?.iconMode!=='manual'){c.icon=op.icon;c.iconMode=op.icon?actor:'auto'}
   }
   delete c.memberIds
   areas.set(id,c);put('areas',c)
   continue
  }
  requireTrue(!old?.mergedInto,'Это исходная запись объединения. Открой актуальное знание или отмени объединение.')
  if(op.remove){
   requireTrue(old&&actor==='manual')
   requireTrue(![...items.values()].some(n=>n.supersededBy?.includes(id)),'На знание ссылается история решения.')
   delta.history.unshift({before:old,at:now,action:'Удалён'})
   items.delete(id);put('nodes',{id,deleted:true})
   for(const n of items.values())if(n.links.includes(id)){
    const clean=s=>s.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g,(full,key,alias)=>key===id||same(key,old.title)?alias||old.title:full)
    storeNode(n,{...n,links:n.links.filter(x=>x!==id),autoLinks:(n.autoLinks||[]).filter(x=>x!==id),text:clean(n.text),details:clean(n.details)})
   }
   continue
  }
  const n={id,key:id+'.md',text:'',details:'',tags:[],sourceLabel:'',sourcePath:'',confidence:'high',decisionState:'current',supersededBy:[],...old}
  n.title=titleOf(op.title??old?.title)
  for(const k of ['text','details','sourceLabel','sourcePath','confidence','type','space']){
   if(op[k]!==undefined){requireTrue(typeof op[k]==='string');n[k]=op[k]}
  }
  if(op.archived!==undefined){
   requireTrue(typeof op.archived==='boolean')
   n.archived=op.archived
  }
  if(op.decisionState!==undefined||op.supersededBy!==undefined||op.decisionReason!==undefined||op.archived!==undefined){
   let next=op.decisionState??(op.archived===false?'current':n.decisionState)
   if(op.archived===true&&next==='current')next='cancelled'
   requireTrue(['current','replaced','cancelled'].includes(next),'Неизвестный статус.')
   const changed=next!==n.decisionState
   const reason=op.decisionReason??(changed?'':n.decisionReason??'')
   requireTrue(typeof reason==='string'&&reason.length<=600,'Причина должна быть короче 600 символов.')
   const targets=list(op.supersededBy??(next==='replaced'?n.supersededBy:[]))
   requireTrue(next==='replaced'||!targets.length,'Укажи статус «Заменено» для ссылки на новое решение.')
   if(next==='replaced'&&(changed||JSON.stringify(targets)!==JSON.stringify(n.supersededBy))){
    requireTrue(targets.length&&targets.every(k=>k!==id),'Укажи новое решение.')
    n.validateReplacement=true
   }
   n.archived=next!=='current'
   n.decisionState=next;n.supersededBy=targets;n.decisionReason=reason.trim()
  }
  if(actor==='manual'){
   if(op.folders!==undefined)n.folders=list(op.folders).map(media.folderPath)
   if(op.pictures!==undefined)n.pictures=op.pictures
  }
  n.tags=list(op.tags??n.tags)
  n.areaIds=list(op.areaIds??old?.areaIds??[])
  if(actor==='ai'&&op.create)requireTrue(n.areaIds.length,'У нового знания должна быть область.')
  // Keep the request byte-for-byte stable for retries, including filtered archived links.
  let requested=op.links
  if(actor==='ai'&&op.addRelated){
   requireTrue(requested===undefined,'Выбери один способ изменения связей.')
   requested=list([...(old?.links||[]),...list(op.addRelated)])
  }
  if(actor==='ai'&&old&&!old.archived&&requested!==undefined){
   const hidden=old.links.filter(k=>items.get(k)?.archived)
   if(hidden.length)requested=list([...list(requested),...hidden])
  }
  // Link-only edits cannot change which wiki references were resolved in the text.
  if(old&&n.text===old.text&&n.details===old.details){
   if(requested!==undefined)n.links=list([...list(requested),...(old.autoLinks||[])])
   storeNode(old,n);continue
  }
  const direct=list(requested??old?.links??[]).filter(x=>!old?.autoLinks?.includes(x))
  const auto=refs(n.text+'\n'+n.details,items).filter(x=>x!==id&&!direct.includes(x))
  n.autoLinks=auto;n.links=list([...direct,...auto])
  storeNode(old,n)
 }
 for(const n of items.values()){
  if(n.validateReplacement){
   requireTrue(n.supersededBy.every(k=>items.get(k)?.decisionState==='current'&&!items.get(k)?.archived),'Новое решение должно быть актуальным.')
   delete n.validateReplacement
  }
  requireTrue(n.areaIds.every(a=>areas.has(a)),'Область не найдена в памяти.')
  requireTrue(n.links.every(k=>k!==n.id&&items.has(k)),'Проверь ссылки на знания в памяти.')
 }
 const seen=new Set(),visiting=new Set()
 function checkArea(id){
  if(seen.has(id))return
  const c=areas.get(id)
  requireTrue(c&&!visiting.has(id),'Проверь вложенность областей. Циклы недопустимы.')
  visiting.add(id)
  for(const p of c.parentIds)checkArea(p)
  requireTrue(c.relatedClusterIds.every(k=>k!==id&&areas.has(k)),'Проверь связи областей.')
  visiting.delete(id);seen.add(id)
 }
 for(const id of areas.keys())checkArea(id)
 return newIds
}
function createWorkspace(file,baseRead){
 const sql=new DatabaseSync(file)
 sql.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=4000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS boxes(id TEXT PRIMARY KEY,name TEXT,rev INTEGER,base TEXT,delta TEXT,counts TEXT); CREATE TABLE IF NOT EXISTS receipts(box TEXT,request TEXT,hash TEXT,result TEXT,PRIMARY KEY(box,request))')
 const cache=new Map()
 function load(id){
  const main=baseRead(null)
  id=id??main.boxId
  requireTrue(id===main.boxId,'Неверный идентификатор памяти.')
  const meta=sql.prepare('SELECT id,name,rev,base,counts FROM boxes WHERE id=?').get(id)
  const base=main
  requireTrue(!base.locked&&(!meta||meta.base===base.version),'Изменился исходный снимок. Локальные правки сохранены.')
  const boxes=[{...main.boxes.find(b=>b.id===id),...JSON.parse(meta?.counts||'{}')}]
  const version=digest([id,base.version,meta?.rev||0])
  const viewVersion=base.version==='kiponema/1'?digest([version,base.boxName]):version
  if(cache.get(id)?.db.viewVersion===viewVersion)return cache.get(id)
  const delta=meta?JSON.parse(sql.prepare('SELECT delta FROM boxes WHERE id=?').get(id).delta):{nodes:[],areas:[],history:[]}
  const db={...materialize(base,delta),version,viewVersion,boxes,boxId:id,boxName:base.boxName||meta?.name,readOnly:false,local:true,captured:base.captured}
  const value={base,delta,db,rev:meta?.rev||0}
  cache.set(id,value)
  return value
 }
 function transaction(write,fn){
  sql.exec(write?'BEGIN IMMEDIATE':'BEGIN')
  try{const value=fn();sql.exec('COMMIT');return value}
  catch(e){sql.exec('ROLLBACK');cache.clear();throw e}
 }
 function apply(id,input,actor='manual'){
  requireTrue(id&&typeof input?.version==='string','Нужны идентификатор памяти и версия.')
  return transaction(true,()=>{
   const {db,base,delta:previous,rev}=load(id)
   const request=input.requestId
   if(request){
    requireTrue(typeof request==='string'&&request.length<=180)
    const old=sql.prepare('SELECT hash,result FROM receipts WHERE box=? AND request=?').get(id,request)
    if(old){requireTrue(old.hash===digest(input),'Этот requestId уже использован.');return JSON.parse(old.result)}
   }
   requireTrue(input.version===db.version,actor==='ai'?'VERSION_CONFLICT Read full again, reconcile changes, use new etag and requestId.':'Данные изменились. Обнови карту перед сохранением.')
   requireTrue(input.createBox===undefined,'Доступна только единая память.')
   const delta=structuredClone(previous)
   let ops=input.operations
   if(actor==='manual'){
    if(input.review){
     requireTrue(['merge','undoMerge'].includes(input.review.kind))
     ops=[input.review]
    }else if(input.areaEdit){
     const a=input.areaEdit,c=db.areaInfo[a.index]
     requireTrue(Number.isInteger(a.index)&&a.index>=0&&a.index<=db.areas.length)
     ops=[{...a,kind:'area',id:c?.id,revision:c?.revision,create:!c}]
    }else{
     const n=input.node
     requireTrue(n&&typeof n==='object')
     const areaIds=list([n.area||'',...(n.extraAreas||[])]).map(a=>{
      const c=db.areaInfo[db.areas.indexOf(a)]
      requireTrue(c,'Область не найдена.');return c.id
     })
     if(n.pictures!==undefined&&!input.remove)n.pictures=media.saveImages(sql,n.pictures)
     ops=[{...n,kind:'item',areaIds,create:!n.id,remove:input.remove===true}]
    }
   }
   requireTrue(Array.isArray(ops)&&ops.length>0&&ops.length<=500)
   const result={}
   const created=change(base,delta,ops,actor,result)
   const view=materialize(base,delta)
   const counts={count:view.nodes.length,areas:view.areas.length,links:view.nodes.reduce((s,n)=>s+n.links.length,0)}
   sql.prepare('INSERT INTO boxes VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,delta=excluded.delta,counts=excluded.counts')
    .run(id,db.boxName,rev+1,base.version,JSON.stringify(delta),JSON.stringify(counts))
   const next=load(id).db
   if(actor==='manual')return {...next,created,...result}
   const receipt={status:'applied',boxId:id,requestId:request,etag:next.version,created,...result,changes:result.affected||ops.length}
   sql.prepare('INSERT INTO receipts VALUES(?,?,?,?)').run(id,request,digest(input),JSON.stringify(receipt))
   return receipt
  })
 }
 function pictureSizes(){
  if(!sql.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pictures'").get())return {}
  return Object.fromEntries(sql.prepare('SELECT hash,length(bytes) AS size FROM pictures').all().map(p=>[p.hash,p.size]))
 }
 // SQLite coordinates the old store, the portable file and the local access
 // policy in a single rollback-journal transaction. No note content leaves it.
 function migratePrimary({id,expectedEtag,target,permissions,identity,format}){
  sql.prepare('ATTACH DATABASE ? AS portable').run(target)
  try{
   sql.prepare('ATTACH DATABASE ? AS policy').run(permissions)
   try{
    for(const schema of ['main','portable','policy']){
     requireTrue(['delete','persist','truncate'].includes(sql.prepare('PRAGMA '+schema+'.journal_mode').get().journal_mode))
    }
    return transaction(true,()=>{
     const {db,delta,base,rev}=load(id)
     requireTrue(db.version===expectedEtag,'VERSION_CONFLICT')
     requireTrue(!sql.prepare('SELECT 1 FROM portable.boxes').get())
     const {areas,items}=state(base,delta)
     const payload={areas:[...areas.values()],nodes:[...items.values(),...delta.nodes.filter(n=>n.deleted)],history:delta.history}
     const counts={count:db.nodes.length,areas:db.areas.length,links:db.nodes.reduce((s,n)=>s+n.links.length,0)}
     sql.exec('PRAGMA portable.application_id=1263095373')
     sql.prepare('INSERT INTO portable.boxes VALUES(?,?,?,?,?,?)').run(id,db.boxName,rev,format,JSON.stringify(payload),JSON.stringify(counts))
     sql.prepare('INSERT INTO portable.receipts SELECT * FROM main.receipts WHERE box=?').run(id)
     if(sql.prepare("SELECT 1 FROM main.sqlite_master WHERE type='table' AND name='pictures'").get()){
      sql.exec('CREATE TABLE portable.pictures(hash TEXT PRIMARY KEY,mime TEXT,bytes BLOB); INSERT INTO portable.pictures SELECT hash,mime,bytes FROM main.pictures')
      requireTrue(!sql.prepare('SELECT * FROM main.pictures EXCEPT SELECT * FROM portable.pictures').get())
     }
     const restored=materialize({nodes:[],areaInfo:[],areas:[]},JSON.parse(sql.prepare('SELECT delta FROM portable.boxes').get().delta))
     const before={nodes:db.nodes,areas:db.areas,areaInfo:db.areaInfo,history:db.history}
     requireTrue(require('node:util').isDeepStrictEqual(JSON.parse(JSON.stringify(before)),JSON.parse(JSON.stringify(restored))),'Не совпали записи, области или история.')
     requireTrue(sql.prepare('PRAGMA portable.integrity_check').get().integrity_check==='ok')
     sql.prepare('INSERT OR REPLACE INTO policy.mainBox VALUES(1,?)').run(id)
     sql.prepare('INSERT OR REPLACE INTO policy.permissions VALUES(?,1)').run(identity)
     // Preserve the original delta and history. Even previously started clients
     // check this base before using their cache or accepting a write.
     sql.prepare("INSERT INTO main.boxes VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET base=excluded.base")
       .run(id,db.boxName,rev,'migrated:'+base.version,JSON.stringify(delta),JSON.stringify(counts))
     cache.clear()
     return {...counts,history:db.history.length,active:db.nodes.filter(n=>!n.archived).length,verified:true}
    })
   }finally{sql.exec('DETACH DATABASE policy')}
  }finally{sql.exec('DETACH DATABASE portable')}
 }
 return {migratePrimary,pictureSizes,picture:hash=>media.picture(sql,hash),read:id=>transaction(false,()=>load(id).db),apply,close:()=>sql.close()}
}
module.exports={createWorkspace}


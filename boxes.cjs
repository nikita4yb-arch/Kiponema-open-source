const fs=require('node:fs'),path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {randomBytes,createHash}=require('node:crypto')
const {z}=require('zod')
const {createWorkspace}=require('./workspace.cjs')
const media=require('./materials.cjs')
const format='kiponema/1'
const str=z.string(),id=str.min(1),refs=z.array(id)
const common={id,title:str.trim().min(1),revision:z.number().int().positive()}
const area=z.object({...common,parentIds:refs,relatedClusterIds:refs,coreIdea:str.optional(),icon:str.optional()}).passthrough()
const node=z.object({...common,text:str,details:str,tags:z.array(str),areaIds:refs,links:refs,folders:refs.optional(),pictures:z.array(z.object({hash:str,name:str})).optional(),supersededBy:refs.optional()}).passthrough()
const schema=z.object({format:z.literal(format),name:str.trim().min(1).max(255),areas:z.array(area),nodes:z.array(node),history:z.array(z.object({before:z.object({id}).passthrough()}).passthrough()),pictures:z.record(str,str)})
function check(ok){if(!ok)throw Error('Неверный формат ящика или повреждённые связи.')}
function validate(data){
 const parsed=schema.safeParse(data)
 check(parsed.success)
 const d=parsed.data
 const areas=new Map(d.areas.map(a=>[a.id,a])),nodes=new Set(d.nodes.map(n=>n.id))
 check(areas.size===d.areas.length&&nodes.size===d.nodes.length&&new Set(d.areas.map(a=>a.title)).size===areas.size)
 const seen=new Set(),stack=new Set()
 function visit(key){
  if(seen.has(key))return
  const a=areas.get(key)
  check(a&&!stack.has(key)&&a.relatedClusterIds.every(k=>areas.has(k)))
  stack.add(key);a.parentIds.forEach(visit);stack.delete(key);seen.add(key)
 }
 areas.forEach(a=>visit(a.id))
 for(const n of d.nodes){
  check(!n.deleted&&n.areaIds.every(k=>areas.has(k))&&n.links.every(k=>nodes.has(k))&&(n.pictures||[]).every(p=>Object.hasOwn(d.pictures,p.hash)))
 }
 return d
}
function serialize(db,pictures){
 const areas=db.areaInfo.map(({memberIds,...a})=>({...a,relatedClusterIds:a.relatedClusterIds||[],parentIds:a.parentIds||[]}))
 const nodes=db.nodes.map(({area,extraAreas,localPaths,...n})=>n)
 return {format,name:db.boxName,areas,nodes,history:db.history,pictures}
}
function cleanName(value){
 let name=value.trim()
 while(/\.kip[oa]nema$/i.test(name))name=name.slice(0,-9).trim()
 if(!name||/^\.+$/.test(name))throw Error('Укажи имя ящика без расширения.')
 return name
}
function catalog(root,legacy){
 const dir=path.join(root,'memory')
 fs.mkdirSync(dir,{recursive:true})
 const access=new DatabaseSync(path.join(root,'permissions.sqlite'))
 access.exec('PRAGMA busy_timeout=4000; CREATE TABLE IF NOT EXISTS permissions(identity TEXT PRIMARY KEY,allowed INTEGER)')
 access.exec('CREATE TABLE IF NOT EXISTS mainBox(slot INTEGER PRIMARY KEY,id TEXT)')
 let metadata=new Map()
 function migrated(){
  return legacy&&access.prepare('SELECT id FROM mainBox WHERE slot=1').get()?.id===legacy.id
 }
 function identity(id,stat){return [id,stat.dev,stat.ino,stat.birthtimeNs].join(':')}
 function inspectBox(file,stat){
  let sql
  try{
    sql=new DatabaseSync(file,{readOnly:true})
    sql.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500')
    check(sql.prepare('PRAGMA application_id').get().application_id===1263095373)
    check(!sql.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('trigger','view')").get())
    const [r,...rest]=sql.prepare('SELECT id,name,base,counts FROM boxes LIMIT 2').all()
    check(r&&!rest.length&&/^memory-[a-f0-9]{64}$/.test(r.id)&&r.base===format&&typeof r.name==='string')
    const {count,areas,links}=JSON.parse(r.counts)
    check([count,areas,links].every(Number.isSafeInteger))
    const f={name:path.basename(file)}
    return {id:r.id,name:path.parse(f.name).name,count,areas,links,file,filename:f.name,bytes:Number(stat.size),identity:identity(r.id,stat)}
  }finally{sql?.close()}
 }
 function list(){
  const entries=legacy&&!migrated()?[{...legacy,legacy:true,identity:'legacy:'+legacy.id}]:[]
  const invalid=[],next=new Map()
  // Only cache file metadata. Re-read permissions on every request across processes.
  const permissions=new Map(access.prepare('SELECT identity,allowed FROM permissions').all().map(row=>[row.identity,row.allowed]))
  for(const f of fs.readdirSync(dir,{withFileTypes:true})){
   if(!f.isFile()||!f.name.toLowerCase().endsWith('.kiponema'))continue
   const file=path.join(dir,f.name)
   try{
    const stat=fs.statSync(file,{bigint:true})
    const stamp=[stat.dev,stat.ino,stat.birthtimeNs,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')
    const cached=metadata.get(file)
    if(cached?.stamp===stamp){
     next.set(file,cached);entries.push({...cached.entry});continue
    }
    const entry=inspectBox(file,stat)
    next.set(file,{stamp,entry});entries.push({...entry})
   }catch{invalid.push(f.name)}
  }
  metadata=next
  const frequencies=new Map()
  for(const e of entries)frequencies.set(e.id,(frequencies.get(e.id)||0)+1)
  const unique=entries.filter(e=>{
   if(!e.legacy&&frequencies.get(e.id)>1){invalid.push(e.filename);return false}
   e.mcp=!!(permissions.get(e.identity)??e.legacy);return true
  })
  const primary=legacy?.id??access.prepare('SELECT id FROM mainBox WHERE slot=1').get()?.id
  unique.sort((a,b)=>Number(b.id===primary)-Number(a.id===primary))
  return {entries:unique,invalid}
 }
 function find(id,ai=false){
  const {entries}=list()
  const e=id==null?entries.find(x=>!ai||x.mcp):entries.find(x=>x.id===id)
  if(!e||ai&&!e.mcp)throw Error('Ящик недоступен.')
  return e
 }
 function use(e,fn){
  const base={version:format,boxId:e.id,boxName:e.name,nodes:[],areaInfo:[],areas:[],boxes:[{id:e.id,name:e.name,ready:true}]}
  const ws=createWorkspace(e.file,()=>base)
  try{return fn(ws)}finally{ws.close()}
 }
 function create(input){
  const d=validate(input)
  const id='memory-'+randomBytes(32).toString('hex')
  let stem=cleanName(d.name.replace(/[. ]+$/,'')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/,'')||'Ящик'
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])([.]|$)/i.test(stem))stem='_'+stem
  stem=cleanName(stem.slice(0,220).replace(/[. ]+$/,''))
  d.name=stem
  const tmp=path.join(dir,id+'.tmp')
  let sql
  try{
   use({id,name:d.name,file:tmp},()=>{})
   sql=new DatabaseSync(tmp)
   sql.exec('PRAGMA application_id=1263095373; BEGIN IMMEDIATE')
   for(const [key,data] of Object.entries(d.pictures)){
    const [p]=media.saveImages(sql,[{data}])
    check(p.hash===key)
   }
   const counts={count:d.nodes.length,areas:d.areas.length,links:d.nodes.reduce((s,n)=>s+n.links.length,0)}
   const delta={nodes:d.nodes,areas:d.areas,history:d.history}
   sql.prepare('INSERT INTO boxes VALUES(?,?,?,?,?,?)').run(id,d.name,0,format,JSON.stringify(delta),JSON.stringify(counts))
   sql.exec('COMMIT');sql.close();sql=null
   for(let i=1;;i++){
    try{fs.linkSync(tmp,path.join(dir,stem+(i===1?'':' ('+i+')')+'.kiponema'));break}
    catch(err){if(err.code!=='EEXIST')throw err}
   }
   return {id}
  }finally{sql?.close();fs.rmSync(tmp,{force:true})}
 }
 const empty=(name="Новый ящик")=>create({format,name,nodes:[],areas:[],history:[],pictures:{}})
 if(!legacy){
  access.exec('BEGIN IMMEDIATE')
  try{
   const first=list().entries[0]??empty('Основная память')
   access.prepare('INSERT OR IGNORE INTO mainBox VALUES(1,?)').run(first.id)
   access.exec('COMMIT')
  }catch(err){access.exec('ROLLBACK');throw err}
 }
 function rename(id,filename,value){
  if(typeof id!=='string'||typeof value!=='string')throw Error('Укажи имя ящика.')
  const name=cleanName(value)
  if(!name||name.length>246||/[<>:"/\\|?*\x00-\x1f]|\.$/.test(name)||/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name))
   throw Error('Выбери допустимое имя файла без пути и специальных символов.')
  const e=find(id)
  if(!e.file||filename!==e.filename)throw Error('Ящик изменился. Обнови список и повтори.')
  const next=name+path.extname(filename)
  if(next===filename)return {name}
  const target=path.join(dir,next)
  const occupied='Ящик с таким именем уже существует.'
  if(fs.existsSync(target)&&fs.realpathSync.native(e.file)!==fs.realpathSync.native(target))throw Error(occupied)
  if(['-wal','-shm','-journal'].some(s=>fs.existsSync(e.file+s)||fs.existsSync(target+s)))
   throw Error('Файл занят. Повтори после завершения записи.')
  const exe=path.join(__dirname,'runtime','Kiponema.exe')
  const packaged=fs.existsSync(exe)
  const command=packaged?exe:'dotnet'
  const args=packaged?[]:[require('./host-path.cjs')]
  const result=require('node:child_process').spawnSync(command,[...args,'--rename-box',e.file,target],{windowsHide:true})
  if(result.status===3)throw Error(occupied)
  if(result.status!==0)throw Error('Не удалось переименовать ящик. Проверь, не занят ли файл.')
  return {name}
 }
 // Tickets belong to the local UI server only. Never trust a duration from the browser.
 const holds=new Map()
 function fingerprint(e){
  const stat=fs.lstatSync(e.file,{bigint:true})
  check(stat.isFile())
  return [identity(e.id,stat),stat.size,stat.mtimeNs,stat.ctimeNs,e.filename].join(':')
 }
 function beginDelete(id,filename,version){
  const e=find(id)
  if(!e.file||e.filename!==filename||id!==e.id||use(e,w=>w.read(id).version)!==version)
   throw Error('Ящик изменился. Обнови список и проверь его снова.')
  const now=performance.now()
  for(const [key,h] of holds)if(now-h.start>15000||h.id===id)holds.delete(key)
  const token=randomBytes(24).toString('hex')
  holds.set(token,{id,start:now,stamp:fingerprint(e)})
  return {token}
 }
 function finishDelete(id,token){
  const h=holds.get(token)
  holds.delete(token)
  const elapsed=h&&performance.now()-h.start
  if(!h||id!==h.id||elapsed<5000||elapsed>15000)throw Error('Удерживай кнопку 5 секунд.')
  const e=find(id)
  if(!e.file||fingerprint(e)!==h.stamp)throw Error('Ящик изменился. Удаление отменено.')
  if(['-wal','-shm','-journal'].some(s=>fs.existsSync(e.file+s)))throw Error('Файл занят. Повтори после завершения записи.')
  const trash=path.join(dir,'Корзина')
  fs.mkdirSync(trash,{recursive:true})
  check(!fs.lstatSync(trash).isSymbolicLink())
  const folder=fs.mkdtempSync(path.join(trash,new Date().toISOString().slice(0,10)+'-'))
  access.exec('BEGIN IMMEDIATE')
  try{
   access.prepare('INSERT OR REPLACE INTO permissions VALUES(?,0)').run(e.identity)
   if(fingerprint(e)!==h.stamp)throw Error()
   fs.renameSync(e.file,path.join(folder,e.filename))
   access.exec('COMMIT')
  }catch(err){
   access.exec('ROLLBACK')
   throw Error('Не удалось переместить ящик в корзину. Проверь, не занят ли файл.')
  }
  const next=list().entries[0]??empty('Новый ящик')
  return {id:next.id}
 }
 function deletedBoxes(){
  const trash=path.join(dir,'Корзина')
  const items=[],invalid=[]
  if(!fs.existsSync(trash))return {items,invalid}
  check(!fs.lstatSync(trash).isSymbolicLink())
  for(const folder of fs.readdirSync(trash,{withFileTypes:true})){
   if(!folder.isDirectory()||!/^\d{4}-\d\d-\d\d-[a-zA-Z0-9]{6}$/.test(folder.name))continue
   const parent=path.join(trash,folder.name)
   const deletedAt=fs.statSync(parent).birthtimeMs
   for(const f of fs.readdirSync(parent,{withFileTypes:true})){
    if(!f.isFile()||!f.name.toLowerCase().endsWith('.kiponema'))continue
    try{
     const file=path.join(parent,f.name),stat=fs.lstatSync(file,{bigint:true})
     check(stat.isFile())
     const e=inspectBox(file,stat)
     const key=createHash('sha256').update(folder.name+':'+fingerprint(e)).digest('hex')
     items.push({...e,deletedAt,key})
    }catch{invalid.push(f.name)}
   }
  }
  return {items:items.sort((a,b)=>b.deletedAt-a.deletedAt),invalid}
 }
 function trashList(){
  const {items,invalid}=deletedBoxes()
  return {items:items.map(({key,name,count,bytes,deletedAt})=>({key,name,count,bytes,deletedAt})),invalid}
 }
 function restore(key){
  access.exec('BEGIN IMMEDIATE')
  try{
   const e=deletedBoxes().items.find(item=>item.key===key)
   if(!e)throw Error('Список изменился. Открой корзину заново.')
   const active=list().entries
   if(active.some(b=>b.id===e.id)||[...metadata.values()].some(m=>m.entry.id===e.id))
    throw Error('Этот ящик уже есть в памяти.')
   if(['-wal','-shm','-journal'].some(s=>fs.existsSync(e.file+s)))throw Error('Файл занят. Повтори позже.')
   access.prepare('INSERT OR REPLACE INTO permissions VALUES(?,0)').run(e.identity)
   // Publish without replacing any existing file, including a concurrently created one.
   let filename
   for(let n=1;;n++){
    filename=n===1?e.filename:e.name.slice(0,225)+' ('+n+').kiponema'
    const target=path.join(dir,filename)
    if(['-wal','-shm','-journal'].some(s=>fs.existsSync(target+s)))continue
    try{fs.linkSync(e.file,target);break}
    catch(err){if(err.code!=='EEXIST')throw err}
   }
   try{fs.unlinkSync(e.file)}
   catch(err){fs.unlinkSync(path.join(dir,filename));throw err}
   access.exec('COMMIT')
   try{fs.rmdirSync(path.dirname(e.file))}catch{} // Never remove other files.
   return {id:e.id,name:path.parse(filename).name}
  }catch(err){access.exec('ROLLBACK');throw err}
 }
 function permit(id,enabled){
  const entry=find(id)
  check(typeof enabled==='boolean')
  access.prepare('INSERT OR REPLACE INTO permissions VALUES(?,?)').run(entry.identity,+enabled)
  return {ok:true}
 }
 function migratePrimary(ws,id,expectedEtag){
  check(legacy?.id===id&&find(id,true).legacy)
  const name=legacy.name.replace(/[<>:"/\\|?*]/g,'-')
  const target=path.join(dir,name+'.kiponema')
  fs.closeSync(fs.openSync(target,'wx'))
  try{
   use({id,name,file:target},()=>{})
   const stat=fs.statSync(target,{bigint:true})
   const result=ws.migratePrimary({id,expectedEtag,target,permissions:path.join(root,'permissions.sqlite'),identity:identity(id,stat),format})
   check(find(id,true).file===target)
   return {...result,target}
  }catch(err){
   if(!migrated())fs.rmSync(target,{force:true})
   throw err
  }
 }
 return {dir,list,find,use,create,empty,permit,rename,beginDelete,finishDelete,trashList,restore,migratePrimary}
}
module.exports={catalog,serialize}

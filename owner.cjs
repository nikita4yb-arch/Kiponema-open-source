// Immutable Gateway exports with local edits held separately in SQLite.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os')
const {createHash}=require('node:crypto')
const root=path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'KiponemaCommunity')
const manifest=path.join(root,'owner-index.json')
const digest=raw=>createHash('sha256').update(raw).digest('hex')
const valid=id=>/^memory-[0-9a-f]{64}$/.test(id)
function check(ok){if(!ok)throw Error('Снимок Kiponema не прошёл проверку целостности.')}
function timestamp(value){
 const date=typeof value==='string'&&value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
 const time=date?new Date(+date[3],+date[2]-1,+date[1]).getTime():Date.parse(value)
 return Number.isFinite(time)?time:null
}
function project(data){
 const {items,clusters,box,etag}=data
 check(valid(box.id)&&etag&&!box.locked&&box.available)
 const members=new Map(items.map(n=>[n.id,[]]))
 const ids=new Map(clusters.map((c,i)=>[c.id,i]))
 check(ids.size===clusters.length&&members.size===items.length)
 const names=new Set()
 const areas=clusters.map(c=>{
  let title=c.title, i=1
  while(names.has(title))title=c.title+' · '+(++i)
  names.add(title)
  check(!c.contextPartial)
  if(c.members){
   const detailed=new Set(c.members.map(m=>m.itemId))
   check(detailed.size===c.memberIds.length&&c.memberIds.every(id=>detailed.has(id)))
  }
  if(c.clusterLinks)check(c.clusterLinks.every(edge=>ids.has(edge.clusterId)))
  for(const id of c.memberIds){check(members.has(id));members.get(id).push(title)}
  for(const id of [...c.parentIds,...c.relatedClusterIds])check(ids.has(id))
  return title
 })
 const nodes=items.map(n=>{
  check(!n.contextPartial&&n.related.every(id=>members.has(id))&&(n.supersededBy||[]).every(id=>members.has(id)))
  const [area='',...extraAreas]=members.get(n.id)
  return {id:n.id,title:n.title,area,extraAreas,text:n.summary,details:n.details.join('\n\n'),
   tags:n.tags,links:n.related,revision:n.revision,created:timestamp(n.createdAt),createdDateOnly:/^(\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2})$/.test(n.createdAt),
   updated:timestamp(n.updatedAt),dateOnly:/^(\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2})$/.test(n.updatedAt),sourceLabel:n.sourceLabel,
   decisionState:n.decisionState||'current',supersededBy:n.supersededBy||[],
   sourcePath:n.sourcePath,confidence:n.confidence,space:n.space,type:n.type,key:n.id+'.md'}
 })
 return {version:etag,boxId:box.id,boxName:box.name,readOnly:true,nodes,areas,areaInfo:clusters,history:[]}
}
function inspect(dir=root){
 const files=fs.readdirSync(dir).filter(f=>f.endsWith('.snapshot')&&valid(f.slice(0,-9)))
 const boxes=new Map()
 let defaultId
 for(const file of files){
  const raw=fs.readFileSync(path.join(dir,file)), data=JSON.parse(raw)
  check(data.box.id+'.snapshot'===file)
  const db=project(data)
  if(defaultId)check(data.defaultBoxId===defaultId)
  defaultId=data.defaultBoxId
  for(const b of data.boxes){
   check(valid(b.id))
   if(!boxes.has(b.id))boxes.set(b.id,{id:b.id,name:b.name})
  }
  const b=boxes.get(db.boxId)
  check(b&&b.name===db.boxName)
  Object.assign(b,{hash:digest(raw),count:db.nodes.length,areas:db.areas.length,
   links:db.nodes.reduce((s,n)=>s+n.links.length,0),captured:fs.statSync(path.join(dir,file)).mtimeMs})
 }
 check(boxes.has(defaultId))
 return {defaultId,boxes:[...boxes.values()]}
}
function publish(){
 const index=inspect()
 const tmp=manifest+'.'+process.pid+'.tmp'
 fs.writeFileSync(tmp,JSON.stringify(index),{flag:'wx',flush:true})
 fs.renameSync(tmp,manifest)
 console.table(index.boxes.map(({name,count,areas,links})=>({name,count,areas,links})))
}
function enabled(){return !process.env.KIPONEMA_COMMUNITY_VAULT}
const cache=new Map()
// The owner index is small but read on every request; cache it and invalidate when the file changes.
let indexCache
function readManifest(){
 const st=fs.statSync(manifest)
 if(indexCache&&indexCache.mtimeMs===st.mtimeMs&&indexCache.size===st.size)return indexCache
 const raw=fs.readFileSync(manifest)
 indexCache={mtimeMs:st.mtimeMs,size:st.size,raw,index:JSON.parse(raw)}
 return indexCache
}
function readSnapshot(id){
 if(!fs.existsSync(manifest)){
  const boxId='memory-'+digest('kiponema-community-default')
  const boxName='Мои заметки'
  return {boxId,boxName,version:'local',nodes:[],areas:[],areaInfo:[],history:[],
   boxes:[{id:boxId,name:boxName,ready:true,count:0,areas:0,links:0}]}
 }
 const {raw,index}=readManifest()
 const box=index.boxes.find(b=>b.id===(id??index.defaultId))
 check(box&&valid(box.id))
 const boxes=index.boxes.map(({id,name,hash,count,areas,links,captured})=>({id,name,ready:!!hash,count,areas,links,captured}))
 const common={boxes,boxId:box.id,boxName:box.name,version:digest(raw)+box.id,readOnly:true,captured:box.captured}
 if(!box.hash)return {...common,locked:true,nodes:[],areas:[],areaInfo:[],history:[]}
 if(!cache.has(box.hash)){
  const contents=fs.readFileSync(path.join(root,box.id+'.snapshot'))
  check(digest(contents)===box.hash)
  const data=JSON.parse(contents)
  check(data.box.id===box.id)
  cache.set(box.hash,project(data))
 }
 return {...cache.get(box.hash),...common}
}
let workspace
function local(){
 if(!enabled())throw Error('Локальная память недоступна.')
 if(!workspace)fs.mkdirSync(root,{recursive:true,mode:0o700})
 return workspace??=require('./workspace.cjs').createWorkspace(path.join(root,'local.sqlite'),readSnapshot)
}
let library
function boxes(){
 if(!library){
  const index=fs.existsSync(manifest)?readManifest().index:null
  const oldProfile=!index&&fs.existsSync(path.join(root,'local.sqlite'))
  const primary=oldProfile?readSnapshot(null).boxes[0]:index?.boxes.find(b=>b.id===index.defaultId)
  if(index)check(primary?.hash)
  const catalog=require('./boxes.cjs').catalog(root,primary)
  if(oldProfile&&catalog.list().entries.some(b=>b.legacy)){
   const ws=local()
   try{catalog.migratePrimary(ws,primary.id,ws.read(primary.id).version)}
   catch(err){if(catalog.list().entries.some(b=>b.legacy))throw err}
  }
  library=catalog
 }
 return library
}
function withBox(id,ai,fn){
 const lib=boxes(),e=lib.find(id,ai)
 return e.legacy?fn(local(),e):lib.use(e,ws=>fn(ws,e))
}
function readOwner(id,ai=false){return withBox(id,ai,(ws,e)=>ws.read(e.id))}
function updateOwner(id,input,actor){return withBox(id,actor==='ai',ws=>ws.apply(id,input,actor))}
function storage(id){
 return withBox(id,false,(ws,e)=>({
  snapshot:e.legacy?fs.statSync(path.join(root,id+'.snapshot')).size:0,
  database:fs.statSync(e.file||path.join(root,'local.sqlite')).size,pictures:ws.pictureSizes()
 }))
}
function listBoxes(ai=false){
 const {entries,invalid}=boxes().list()
 const result=entries.filter(e=>!ai||e.mcp).map(e=>{
  const counts=e.legacy?local().read(e.id).boxes[0]:e
  return {id:e.id,name:e.name,count:counts.count,areas:counts.areas,links:counts.links,mcp:e.mcp,filename:e.filename,bytes:e.bytes}
 })
 return {boxes:result,invalid:ai?[]:invalid}
}
function exportBox(id){
 return withBox(id,false,(ws,e)=>{
  const db=ws.read(e.id),pictures={}
  for(const n of [...db.nodes,...db.history.map(h=>h.before)])for(const p of n.pictures||[]){
   pictures[p.hash]??=ws.picture(p.hash)
  }
  return require('./boxes.cjs').serialize(db,pictures)
 })
}
function migratePrimary(id,expectedEtag){
 check(valid(id)&&typeof expectedEtag==='string')
 return boxes().migratePrimary(local(),id,expectedEtag)
}
module.exports={migratePrimary,root,storage,boxes,listBoxes,exportBox,picture:(hash,id)=>withBox(id,false,ws=>ws.picture(hash)),readOwner,updateOwner,enabled,project,inspect}
if(require.main===module&&process.argv[2]==='--publish')publish()

const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {createHash,randomUUID}=require('node:crypto')
const YAML=require('yaml')
const file=path.resolve(process.env.KIPONEMA_COMMUNITY_VAULT||path.join(os.homedir(),'Documents','Kiponema Community Vault'))
const meta=path.join(file,'.kiponema')
const hash=s=>createHash('sha256').update(s).digest('hex')
function safeName(title){
 const name=title.trim().replace(/[<>:"/\\|?*\[\]#^\x00-\x1F]/g,'-').replace(/^\.+|[. ]+$/g,'').slice(0,100)
 if(!name||/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name))throw Error('Выбери другое название файла.')
 return name
}
function check(p){
 const rel=path.relative(file,p)
 if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('Неверный путь.')
 let at=file
 for(const s of ['',...rel.split(path.sep)]){
  at=path.join(at,s)
  if(fs.lstatSync(at,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Ссылки на внешние папки отключены.')
 }
 return p
}
function put(p,text,create=false){
 check(p)
 if(create)return fs.writeFileSync(p,text,{flag:'wx',mode:0o600})
 const tmp=p+'-'+randomUUID()+'.tmp'
 fs.writeFileSync(tmp,text,{flag:'wx',flush:true,mode:0o600})
 fs.renameSync(tmp,p)
}
function init(){
 if(fs.existsSync(check(path.join(meta,'ready'))))return
 fs.mkdirSync(check(meta),{recursive:true})
 put(path.join(meta,'ready'),'1')
}
function parse(text){
 const front=text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
 const props=front?YAML.parse(front[1],{maxAliasCount:10})||{}:{}
 if(typeof props!=='object'||Array.isArray(props))throw Error('Некорректные свойства Markdown.')
 return {props,body:text.slice(front?.[0].length||0)}
}
function read(){
 init()
 const nodes=[],folders=[],areaInfo={},ids=new Set(),digest=createHash('sha256')
 const files=new Map(),byName=new Map()
 function scan(dir){
  for(const e of fs.readdirSync(check(dir),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'ru'))){
   if(e.name.startsWith('.')||e.isSymbolicLink())continue
   const abs=check(path.join(dir,e.name))
   const key=path.relative(file,abs).split(path.sep).join('/')
   if(e.isDirectory()){if(dir===file)folders.push(key);scan(abs);continue}
   if(!e.isFile()||!key.toLowerCase().endsWith('.md'))continue
   const raw=fs.readFileSync(abs,'utf8')
   digest.update(JSON.stringify([key,raw]))
   const {props,body}=parse(raw)
   const base=key.slice(0,-3),stem=path.basename(base)
   let id=String(props.kiponemaId||hash(key).slice(0,24))
   if(ids.has(id)||!/^[a-zA-Z0-9_-]+$/.test(id))id=hash(key)
   ids.add(id)
   files.set(base.toLowerCase(),id)
   const short=stem.toLowerCase()
   byName.set(short,byName.has(short)?null:id)
   const area=key.includes('/')?key.split('/')[0]:''
   const [text,...details]=body.split('\n\n<!-- kiponema:details -->\n\n')
   nodes.push({fileBytes:fs.statSync(abs).size,id,title:String(props.title||stem),area,text:text.trimEnd(),details:details.join('\n\n<!-- kiponema:details -->\n\n'),sourceLabel:String(props.sourceLabel||''),sourcePath:String(props.sourcePath||''),confidence:String(props.confidence||'high'),revision:Number(props.revision)||1,tags:[].concat(props.tags||[]).map(String),links:[],updated:fs.statSync(abs).mtimeMs,key,extraAreas:Array.isArray(props.areas)?props.areas.map(String):[]})
  }
 }
 scan(file)
 for(const n of nodes){
  const refs=[...(n.text+'\n'+n.details).matchAll(/\[\[([^\]|#]+)(?:[^\]]*)\]\]/g)]
  n.links=[...new Set(refs.map(m=>{
   const key=m[1].trim().replace(/\.md$/i,'').toLowerCase()
   return files.get(key)||files.get(path.posix.join(path.posix.dirname(n.key),key).toLowerCase())||byName.get(key)
  }).filter(id=>id&&id!==n.id))]
 }
 const areaPath=check(path.join(meta,'areas.json'))
 const cfg=fs.existsSync(areaPath)?JSON.parse(fs.readFileSync(areaPath,'utf8')):{}
 digest.update(JSON.stringify([folders,cfg]))
 const areas=folders.map((folder,i)=>{
  const data=Object.hasOwn(cfg,folder)?cfg[folder]:{}
  areaInfo[i]={coreIdea:data.coreIdea,parentIds:(data.parents||[]).filter(p=>folders.includes(p)).map(p=>'area-'+folders.indexOf(p))}
  return data.title||folder
 })
 for(const n of nodes)if(n.area)n.area=areas[folders.indexOf(n.area)]
 const historyPath=check(path.join(meta,'history.jsonl'))
 const history=fs.existsSync(historyPath)?fs.readFileSync(historyPath,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s)).reverse():[]
 return {version:digest.digest('hex'),nodes,areas,folders,areaInfo,history}
}
function update({version,node,remove,areaEdit}){
 const db=read()
 if(version!==db.version)throw Error('Хранилище изменилось. Обнови страницу.')
 if(areaEdit){
  const {index,title,coreIdea,parentIds}=areaEdit
  if(!Number.isInteger(index)||index<0||index>db.areas.length||!title.trim()||db.areas.some((s,i)=>s===title&&i!==index))throw Error('Проверь название области.')
  const folder=db.folders[index]||safeName(title)
  const areaPath=check(path.join(meta,'areas.json'))
  const cfg=fs.existsSync(areaPath)?JSON.parse(fs.readFileSync(areaPath,'utf8')):{}
  const parents=parentIds.map(id=>db.folders[Number(id.slice(5))]).filter(Boolean)
  if(!db.folders[index])fs.mkdirSync(check(path.join(file,folder)))
  put(areaPath,JSON.stringify({...cfg,[folder]:{title,coreIdea,parents}}))
  return read()
 }
 const old=db.nodes.find(n=>n.id===node.id)
 if(node.id&&!old)throw Error('Файл перемещён или удалён.')
 const archive=before=>fs.appendFileSync(check(path.join(meta,'history.jsonl')),JSON.stringify({before,action:remove?'Удалён':'Изменён',at:Date.now()})+'\n')
 if(remove){
  if(!old)throw Error('Нет узла.')
  const trash=check(path.join(meta,'trash'))
  fs.mkdirSync(trash,{recursive:true})
  archive(old)
  fs.renameSync(check(path.join(file,old.key)),path.join(trash,randomUUID()+'.md'))
 }else{
  if(!node.title?.trim()||typeof node.text!=='string')throw Error('Проверь заголовок и содержание.')
  const folder=db.folders[db.areas.indexOf(node.area)]||''
  const abs=check(old?path.join(file,old.key):path.join(file,folder,safeName(node.title)+'.md'))
  const props=old?parse(fs.readFileSync(abs,'utf8')).props:{}
  const data={...props,kiponemaId:old?.id||randomUUID(),title:node.title,revision:(old?.revision||0)+1,tags:node.tags||[],sourceLabel:node.sourceLabel||'',sourcePath:node.sourcePath||'',confidence:node.confidence||'high'}
  if(old&&node.area&&old.area!==node.area)data.areas=[...new Set([...old.extraAreas,node.area])]
  if(old)archive(old)
  put(abs,'---\n'+YAML.stringify(data)+'---\n'+node.text+(node.details?'\n\n<!-- kiponema:details -->\n\n'+node.details:'')+'\n',!old)
 }
 return read()
}
module.exports={read,update,file}

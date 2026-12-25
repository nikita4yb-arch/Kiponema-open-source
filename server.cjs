const path=require('node:path')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {read,update,file}=require('./store.cjs')
const owner=require('./owner.cjs')
const port=47832,origin='http://127.0.0.1:'+port
function homePath(){return '/'}
const portable=require('node:fs').existsSync(path.join(__dirname,'runtime','Kiponema.exe'))
const media=require('./materials.cjs')
function configFor(name){
 const exe=process.execPath
 return {mcpServers:{'kiponema-local':{command:exe,...(process.versions.electron?{env:{ELECTRON_RUN_AS_NODE:'1'}}:{}),args:[path.join(__dirname,name+'.cjs')]}}}
}
const config=configFor('bridge')
async function action(source,input,id){
 if(input.action==='config')return {config,full:source.enabled()?configFor('garden'):null}
 if(!source.enabled())throw Error('Нужна локальная память.')
 if(input.action==='model'){
  const model=require('./model.cjs')
  if(input.install===true&&!model.ready()){
   if(!process.versions.electron)throw Error('Для установки выполни node model.cjs.')
   const {dialog}=require('electron')
   const answer=await dialog.showMessageBox({message:'Загрузить MiniLM с Hugging Face?',detail:'Около 135 МБ. Поиск выполняется на этом компьютере.',buttons:['Скачать','Отмена'],cancelId:1})
   if(answer.response===0){
    if(!action.downloading)action.downloading=model.install().then(()=>require('./semantic.cjs').prepare(source.readOwner(null))).catch(()=>{}).finally(()=>{action.downloading=null})
   }
  }
  return {ready:model.ready(),busy:!!action.downloading}
 }
 if(input.action==='chooseFolder'){
  if(!process.versions.electron)throw Error('Вставь путь вручную.')
  const result=await require('electron').dialog.showOpenDialog({properties:['openDirectory'],title:'Привязать папку к знанию'})
  return {folder:result.canceled?null:media.folderPath(result.filePaths[0])}
 }
 if(source.boxes){
  if(input.action==='trashList')return source.boxes().trashList()
  if(input.action==='restoreBox')return source.boxes().restore(input.key)
  if(input.action==='boxes')return source.listBoxes()
  if(input.action==='createBox')return source.boxes().empty(input.name)
  if(input.action==='beginDeleteBox')return source.boxes().beginDelete(id,input.filename,input.version)
  if(input.action==='finishDeleteBox')return source.boxes().finishDelete(id,input.token)
  if(input.action==='renameBox')return source.boxes().rename(input.id,input.filename,input.name)
  if(input.action==='permit')return source.boxes().permit(input.id,input.enabled)
  if(input.action==='exportBox')return source.exportBox(id)
  if(input.action==='copyBox'){
   const data=source.exportBox(id)
   return source.boxes().create({...data,name:input.name||data.name+' — копия'})
  }
  if(input.action==='importBox'){
   const stem=typeof input.filename==='string'?path.basename(input.filename).replace(/\.json$/i,'').trim():''
   return source.boxes().create(stem?{...input.data,name:stem}:input.data)
  }
  if(input.action==='openMemory'){
   const dir=source.boxes().dir
   if(process.versions.electron){
    if(await require('electron').shell.openPath(dir))throw Error('Не удалось открыть memory.')
   }else require('node:child_process').execFile(path.join(process.env.SystemRoot,'explorer.exe'),[dir],{windowsHide:true})
   return {ok:true}
  }
 }
 const db=source.readOwner(id??null)
 if(input.action==='duplicates'){
  const draft=input.draft
  const data=draft?{id:draft.id,title:String(draft.title||'').slice(0,500),text:String(draft.text||'').slice(0,2400),details:String(draft.details||'').slice(0,1200)}:null
  return require('./quality.cjs').duplicates(db,{wait:false,draft:data,includeArchive:false,limit:data?3:500})
 }
 if(input.action==='search'){
  const scope=input.scope??'active'
  if(!['active','archive','replaced','cancelled'].includes(scope))throw Error('Неизвестная область поиска.')
  const ids=new Set(db.nodes.filter(n=>scope==='active'?!n.archived:n.archived&&(scope==='archive'||n.decisionState===scope)).map(n=>n.id))
  const result=await require('./semantic.cjs').search(db,String(input.query||''),false,ids)
  return {...result,hits:result.hits.filter(h=>ids.has(h.id)).slice(0,24)}
 }
 const n=db.nodes.find(n=>n.id===input.id)
 if(input.action==='openFolder'){
  await media.openFolder(n,input.path,async dir=>{
   if(process.versions.electron){
    if(await require('electron').shell.openPath(dir))throw Error('Не удалось открыть папку.')
   }else await new Promise((resolve,reject)=>require('node:child_process').execFile(path.join(process.env.SystemRoot,'explorer.exe'),[dir],{windowsHide:true},e=>e&&e.code!==1?reject(e):resolve()))
  })
  return {ok:true}
 }
 if(input.action==='picture'&&n?.pictures?.some(i=>i.hash===input.hash))return {data:source.picture(input.hash,db.boxId)}
 throw Error('Материал не найден.')
}
// The HTTP host has no database of its own. All mutations use the same SQLite
// transaction code as the stdio MCP server, including revision checks.
async function dispatch(source,{body,tag,legacy}){
 const write=body!==null
 if(write&&JSON.parse(body)?.action)return [{status:200},JSON.stringify(await action(source,JSON.parse(body),legacy))]
 if(source.enabled()){
  if(legacy!=null&&!/^memory-[a-f0-9]{64}$/.test(legacy))return [{status:404},'Память недоступна']
  const current=source.readOwner(legacy??null)
  if(legacy!=null&&legacy!==current.boxId)return [{status:404},'Память недоступна']
  const db=write?source.updateOwner(current.boxId,JSON.parse(body)):current
  const etag=JSON.stringify(db.viewVersion)
  if(!write&&tag===etag)return [{status:304,tag:etag},'']
  const {boxes,boxId,boxName,...view}=db
  return [{status:200,tag:etag},JSON.stringify({...view,...(source.boxes?{currentName:boxName}:{}),storage:source.storage?.(boxId),preferenceKey:boxId,config})]
 }
 if(legacy!=null)return [{status:404},'Память недоступна']
 if(write&&Buffer.byteLength(body)>200000)return [{status:413},'Слишком большой запрос']
 const db=write?update(JSON.parse(body)):read()
 return [{status:200},JSON.stringify({...db,config,file})]
}

function start(listenPort=port,source=owner){
 return new Promise((resolve,reject)=>{
  const dll=portable?null:require('./host-path.cjs')
  const child=spawn(portable?path.join(__dirname,'runtime','Kiponema.exe'):'dotnet',portable?[String(listenPort)]:[dll,String(listenPort)],{cwd:__dirname,windowsHide:true,stdio:['pipe','pipe','inherit']})
  let ready=false,closing=false
  const closed=new Promise(done=>child.once('exit',done))
  const close=()=>{if(!closing){closing=true;child.stdin.end()}return closed}
  const stop=()=>child.kill()
  process.once('exit',stop)
  child.once('error',reject)
  child.stdin.on('error',()=>child.kill())
  child.once('exit',()=>{
   process.removeListener('exit',stop)
   if(!ready)reject(Error('Не удалось запустить сервер. Проверь .NET и выполни npm run build.'))
   else if(!closing)console.error('Сервер Kiponema остановлен.')
  })
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
  lines.on('line',async line=>{
   let request
   try{request=JSON.parse(line)}catch{child.kill();reject(Error('Неверный ответ сервера.'));return}
   if(!ready){
    if(request.error){reject(Object.assign(Error(request.error),{code:request.error}));return}
    if(!request.port){child.kill();reject(Error('Не удалось открыть порт.'));return}
    ready=true
    if(source===owner&&source.enabled())setImmediate(()=>{
     try{require('./semantic.cjs').prepare(source.readOwner(null))?.catch(()=>{})}catch{}
    })
    resolve({address:()=>({port:request.port}),close})
    return
   }
   if(closing)return
   let result
   try{result=await dispatch(source,request)}
   catch(e){result=[{status:400},String(e.message).replace(/[\r\n]/g,' ')]}
   child.stdin.write(JSON.stringify(result[0])+'\n'+result[1]+'\n')
  })
 })
}
if(require.main===module)start().then(()=>console.log(origin))
module.exports={start,origin,homePath}

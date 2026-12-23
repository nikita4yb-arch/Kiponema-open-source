const path=require('node:path')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {read,update,file}=require('./store.cjs')
const owner=require('./owner.cjs')
const port=47832,origin='http://127.0.0.1:'+port
function homePath(){return '/'}
const portable=require('node:fs').existsSync(path.join(__dirname,'runtime','Kiponema.exe'))
const config={mcpServers:{'kiponema-local':{...(portable?{command:process.execPath,env:{ELECTRON_RUN_AS_NODE:'1'}}:{command:'node'}),args:[path.join(__dirname,'bridge.cjs')]}}}

// The HTTP host has no database of its own. All mutations use the same SQLite
// transaction code as the stdio MCP server, including revision checks.
function dispatch(source,{body,tag,legacy}){
 const write=body!==null
 if(source.enabled()){
  const current=source.readOwner(null)
  if(legacy!=null&&legacy!==current.boxId)return [{status:404},'Память недоступна']
  const db=write?source.updateOwner(current.boxId,JSON.parse(body)):current
  const etag=JSON.stringify(db.viewVersion)
  if(!write&&tag===etag)return [{status:304,tag:etag},'']
  const {boxes,boxId,boxName,...view}=db
  return [{status:200,tag:etag},JSON.stringify({...view,preferenceKey:boxId,config})]
 }
 if(legacy!=null)return [{status:404},'Память недоступна']
 if(write&&Buffer.byteLength(body)>200000)return [{status:413},'Слишком большой запрос']
 const db=write?update(JSON.parse(body)):read()
 return [{status:200},JSON.stringify({...db,config,file})]
}

function start(listenPort=port,source=owner){
 return new Promise((resolve,reject)=>{
  const dll=path.join(__dirname,'host','bin','Release','net9.0','Kiponema.dll')
  const child=spawn(portable?path.join(__dirname,'runtime','Kiponema.exe'):'dotnet',portable?[String(listenPort)]:[dll,String(listenPort)],{cwd:__dirname,windowsHide:true,stdio:['pipe','pipe','inherit']})
  let ready=false,closing=false
  const close=()=>{closing=true;child.stdin.end()}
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
  lines.on('line',line=>{
   let request
   try{request=JSON.parse(line)}catch{child.kill();reject(Error('Неверный ответ сервера.'));return}
   if(!ready){
    if(request.error){reject(Object.assign(Error(request.error),{code:request.error}));return}
    if(!request.port){child.kill();reject(Error('Не удалось открыть порт.'));return}
    ready=true
    resolve({address:()=>({port:request.port}),close})
    return
   }
   if(closing)return
   let result
   try{result=dispatch(source,request)}
   catch(e){result=[{status:400},String(e.message).replace(/[\r\n]/g,' ')]}
   child.stdin.write(JSON.stringify(result[0])+'\n'+result[1]+'\n')
  })
 })
}
if(require.main===module)start().then(()=>console.log(origin))
module.exports={start,origin,homePath}

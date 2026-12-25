const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {pipeline}=require('node:stream/promises')
const {spawn}=require('node:child_process')
const repo='nikita4yb-arch/Kiponema-open-source'
const asset='Kiponema-Windows-x64.zip'
const version=require('../package.json').version
const home=path.join(process.env.LOCALAPPDATA||require('node:os').homedir(),'KiponemaCommunityUpdates')
const valid=t=>/^v(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/.test(t)
function newer(tag,local){
 if(!valid(tag))return false
 const a=tag.slice(1).split('.').map(Number),b=local.split('.').map(Number)
 for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]
 return false
}
async function latest(request=fetch){
 const r=await request('https://api.github.com/repos/'+repo+'/releases/latest',{
  headers:{Accept:'application/vnd.github+json','User-Agent':'Kiponema-Community'},redirect:'error',signal:AbortSignal.timeout(10000)
 })
 if(r.status===404)return null
 if(!r.ok)throw Error('GitHub '+r.status)
 const {tag_name:tag,draft,prerelease,assets}=await r.json()
 if(draft||prerelease||!newer(tag,version))return null
 const zip=assets.find(a=>a.name===asset&&a.state==='uploaded')
 if(!zip||!/^sha256:[a-f0-9]{64}$/.test(zip.digest)||!(zip.size>0&&zip.size<512*1024*1024))throw Error('Нет проверенного архива')
 return {tag,url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+asset,digest:zip.digest,size:zip.size}
}
function member(root,name){
 if(!name.startsWith('Kiponema/')||name.includes('\\')||name.includes(':')||name.includes('\0')||
    name.replace(/\/$/,'').split('/').some(s=>!s||/[. ]$/.test(s)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)))throw Error('Недопустимый путь')
 const dest=path.resolve(root,name)
 if(!dest.startsWith(path.resolve(root)+path.sep))throw Error('Выход за каталог')
 return dest
}
function extract(file,root){
 return new Promise((resolve,reject)=>{
  require('yauzl').open(file,{lazyEntries:true,strictFileNames:true},(error,zip)=>{
   if(error)return reject(error)
   let expanded=0
   const fail=e=>{zip.close();reject(e)}
   zip.on('error',fail).once('end',resolve)
   if(zip.entryCount>10000)return fail(Error('Слишком много файлов'))
   zip.on('entry',e=>{
    try{
     const dest=member(root,e.fileName),type=(e.externalFileAttributes>>>16)&0xf000
     expanded+=e.uncompressedSize
     if(![0,0x4000,0x8000].includes(type)||expanded>1500000000||e.isEncrypted())throw Error('Неверный ZIP')
     if(e.fileName.endsWith('/')){zip.readEntry();return}
     fs.mkdirSync(path.dirname(dest),{recursive:true})
     zip.openReadStream(e,(err,stream)=>{
      if(err)return fail(err)
      pipeline(stream,fs.createWriteStream(dest,{flags:'wx'})).then(()=>zip.readEntry(),fail)
     })
    }catch(e){fail(e)}
   })
   zip.readEntry()
  })
 })
}
function executable(root,tag){
 if(!valid(tag))return null
 const app=path.join(root,'Kiponema'),res=path.join(app,'resources','app')
 try{
  const pkg=JSON.parse(fs.readFileSync(path.join(res,'package.json'),'utf8'))
  if(pkg.productName!=='Kiponema Community'||'v'+pkg.version!==tag)return null
  if(!['electron.cjs','server.cjs','garden.cjs','bridge.cjs','runtime/Kiponema.exe','garden/app.html'].every(f=>fs.statSync(path.join(res,f)).isFile()))return null
  const exe=path.join(app,'Kiponema.exe')
  return fs.statSync(exe).isFile()?exe:null
 }catch{return null}
}
async function stage(update,root=home,request=fetch){
 const {tag,url,digest,size}=update
 if(!newer(tag,version)||url!=='https://github.com/'+repo+'/releases/download/'+tag+'/'+asset)throw Error('Неизвестный источник')
 fs.mkdirSync(root,{recursive:true})
 const target=path.join(root,tag)
 if(executable(target,tag))return
 const temp=fs.mkdtempSync(path.join(root,'.stage-'))
 try{
  const res=await request(url,{signal:AbortSignal.timeout(900000)})
  if(!res.ok||!['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(new URL(res.url).hostname)||!res.url.startsWith('https://'))throw Error('Неверный адрес')
  const hash=crypto.createHash('sha256'),zip=path.join(temp,asset)
  let bytes=0
  await pipeline(res.body,async function*(body){
   for await(const chunk of body){
    bytes+=chunk.length
    if(bytes>size)throw Error('Неверный размер')
    hash.update(chunk);yield chunk
   }
  },fs.createWriteStream(zip,{flags:'wx'}))
  if(bytes!==size||'sha256:'+hash.digest('hex')!==digest)throw Error('Контрольная сумма не совпадает')
  await extract(zip,temp)
  if(!executable(temp,tag))throw Error('Сборка неполная')
  fs.unlinkSync(zip)
  fs.renameSync(temp,target)
 }finally{
  if(path.dirname(temp)===path.resolve(root)&&path.basename(temp).startsWith('.stage-')&&fs.existsSync(temp))fs.rmSync(temp,{recursive:true,force:true})
 }
}
function candidate(root=home){
 try{
  const tags=fs.readdirSync(root).filter(t=>newer(t,version)).sort((a,b)=>newer(a,b.slice(1))?-1:1)
  for(const tag of tags){
   const exe=executable(path.join(root,tag),tag)
   if(exe&&!fs.existsSync(path.join(root,tag,'.failed')))return exe
  }
 }catch{}
 return null
}
async function forward(){
 const exe=candidate()
 if(!exe)return false
 return new Promise(resolve=>{
  const child=spawn(exe,[],{detached:true,stdio:'ignore',windowsHide:true,cwd:path.dirname(exe)})
  child.once('error',()=>resolve(false))
  child.once('spawn',()=>{child.unref();resolve(true)})
 })
}
function markFailed(){
 const root=path.dirname(path.dirname(process.execPath))
 if(path.dirname(root)===home&&path.basename(root)==='v'+version)fs.writeFileSync(path.join(root,'.failed'),'')
}
let busy=false,deferred
async function check({dialog,restart},manual=false,service={latest,stage,candidate}){
 if(busy){
  if(manual)await dialog.showMessageBox({message:'Уже проверяю или скачиваю обновление. После загрузки появится окно.'})
  return
 }
 busy=true
 let ready=false
 try{
  const update=await service.latest()
  if(!update){
   if(manual)await dialog.showMessageBox({message:'Установлена последняя версия',detail:'Kiponema '+version})
   return
  }
  if(!manual&&deferred===update.tag)return
  await service.stage(update)
  const exe=service.candidate()
  if(!exe)throw Error('Не удалось подготовить обновление')
  ready=true
  const choice=await dialog.showMessageBox({type:'question',title:'Обновление Kiponema',
   message:'Обновить Kiponema до '+update.tag+'?',
   detail:'Обновление скачано и проверено. Сохрани открытые правки перед перезапуском. Память останется на месте. Если выбрать «Позже», обновление применится при следующем запуске.',
   buttons:['Обновить и перезапустить','Позже'],defaultId:0,cancelId:1,noLink:true})
  if(choice.response===0)await restart(exe)
  else deferred=update.tag
 }catch{
  if(manual||ready)await dialog.showMessageBox({type:'warning',message:ready?'Не удалось перезапустить. Закрой Kiponema через трей и открой снова.':'Не удалось получить обновление. Сохранена текущая сборка.'})
 }finally{busy=false}
}
module.exports={newer,latest,check,stage,candidate,forward,member,markFailed}

const repo='nikita4yb-arch/Kiponema-open-source'
const asset='Kiponema-Windows-x64.zip'
const version=require('../package.json').version
function newer(tag,local){
 if(!/^v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(tag))return false
 const parts=tag.slice(1).split('.').map(Number)
 const base=local.split('.').map(Number)
 for(let i=0;i<3;i++)if(parts[i]!==base[i])return parts[i]>base[i]
 return false
}
async function latest(request=fetch){
 const r=await request('https://api.github.com/repos/'+repo+'/releases/latest',{
  headers:{Accept:'application/vnd.github+json','User-Agent':'Kiponema-Community'},
  redirect:'error',signal:AbortSignal.timeout(6000)
 })
 if(r.status===404)return null
 if(!r.ok)throw Error('GitHub '+r.status)
 const {tag_name:tag,draft,prerelease,assets}=await r.json()
 if(draft||prerelease||!newer(tag,version))return null
 if(!assets.some(a=>a.name===asset&&a.state==='uploaded'))throw Error('Нет архива')
 return {tag,url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+asset}
}
let busy=false
async function check({dialog,shell},manual=false){
 if(busy)return
 busy=true
 try{
  const update=await latest()
  if(update){
   const answer=await dialog.showMessageBox({type:'info',message:'Доступна Kiponema '+update.tag,
    detail:'Установлена версия '+version+'. Распакуйте ZIP в новую папку и закройте текущую версию перед запуском. Память хранится отдельно.',
    buttons:['Скачать ZIP','Позже'],cancelId:1})
   if(answer.response===0)await shell.openExternal(update.url)
  }else if(manual)await dialog.showMessageBox({message:'Новых выпусков нет',detail:'Kiponema '+version})
 }catch{
  if(manual)await dialog.showMessageBox({message:'Не удалось проверить обновления. Попробуйте позже.'})
 }finally{busy=false}
}
module.exports={newer,latest,check}

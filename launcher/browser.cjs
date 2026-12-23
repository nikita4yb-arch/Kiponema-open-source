const path=require('node:path')

// The port belongs to a single server, including when started with npm run web.
async function launch({app,dialog,Menu,shell,Tray},{start,origin,homePath}){
 let server,tray,opening=false
 async function openMap(){
  if(opening)return
  opening=true
  try{
   await shell.openExternal(origin+homePath())
  }catch(e){
   dialog.showErrorBox('Kiponema','Не удалось открыть карту в браузере.\n'+e.message)
  }finally{opening=false}
 }
 try{server=await start()}
 catch(e){
  if(e.code!=='EADDRINUSE')throw e
  const res=await fetch(origin+'/health',{redirect:'error',signal:AbortSignal.timeout(3000)})
  if(!res.ok||await res.text()!=='kiponema-community-v1')throw Error('Порт 47832 занят другим приложением.')
 }
 if(server){
  app.once('before-quit',()=>{tray?.destroy();server.close()})
  tray=new Tray(path.join(__dirname,'kiponema.ico'))
  tray.setToolTip('Kiponema · локальная карта')
  tray.setContextMenu(Menu.buildFromTemplate([
   {label:'Открыть в браузере',click:openMap},
   {label:'Проверить обновления',click:()=>require('./update.cjs').check({dialog,shell},true)},
   {label:'Остановить локальный сервер',click:()=>app.quit()}
  ]))
  tray.on('click',openMap)
 }
 await openMap()
 if(server&&app.isPackaged)void require('./update.cjs').check({dialog,shell})
 if(!server)app.quit()
}
module.exports={launch}

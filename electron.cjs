const {app,dialog}=require('electron')
const {launch}=require('./launcher/browser.cjs')
app.disableHardwareAcceleration()
app.whenReady().then(async()=>{
 if(app.isPackaged&&await require('./launcher/update.cjs').forward())return app.quit()
 await launch(require('electron'),require('./server.cjs'))
}).catch(e=>{
 if(app.isPackaged)require('./launcher/update.cjs').markFailed()
 dialog.showErrorBox('Kiponema',e.message)
 app.quit()
})

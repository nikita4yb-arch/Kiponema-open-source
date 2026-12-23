const {app,dialog}=require('electron')
const {launch}=require('./launcher/browser.cjs')
app.disableHardwareAcceleration()
app.whenReady().then(()=>launch(require('electron'),require('./server.cjs'))).catch(e=>{
 dialog.showErrorBox('Kiponema',e.message)
 app.quit()
})

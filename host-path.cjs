const path=require('node:path')
const fs=require('node:fs')
const hash=require('node:crypto').createHash('sha256')
// Keep a running Windows host usable while building changed sources.
for(const file of ['Program.cs','Kiponema.csproj'])hash.update(fs.readFileSync(path.join(__dirname,'host',file)))
module.exports=path.join(__dirname,'host','bin','Release',hash.digest('hex').slice(0,12),'Kiponema.dll')

const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {buildSync}=require('esbuild')
process.chdir(__dirname)
if(process.platform!=='win32'||process.arch!=='x64')throw Error('Use Windows x64')
const dest=path.resolve('release')
fs.mkdirSync(dest,{recursive:true})
const work=fs.mkdtempSync(path.join(dest,'win-'))
const folder=path.join(work,'Kiponema')
const app=path.join(folder,'resources','app')
const electron=path.dirname(require('electron'))
const copy=(file,to)=>{fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(file,to)}
for(const f of fs.readdirSync(electron)){
 if(f==='resources')continue
 fs.cpSync(path.join(electron,f),path.join(folder,f==='electron.exe'?'Kiponema.exe':f),{recursive:true})
}
for(const f of ['package.json','electron.cjs','launcher/kiponema.ico','launcher/LUCIDE-LICENSE.txt','launcher/ONNXRUNTIME-LICENSE.txt','launcher/ONNXRUNTIME-NOTICES.txt','launcher/browser.cjs','README.md'])copy(f,path.join(app,f))
for(const f of ['app.html','atlas.js','atlas.css','layout.wasm','theme.js','theme.css','guide.html','guide.css','guide.js','vault.html','vault.js','art/kiponema-symbol.svg','fonts/eden-golos-text.ttf','fonts/eden-eb-garamond.ttf','fonts/eden-golos-text-license.txt','fonts/eden-eb-garamond-license.txt']){
 copy('garden/'+f,path.join(app,'garden',f))
}
for(const name of ['onnxruntime-common','onnxruntime-node']){
 const pkg='node_modules/'+name
 for(const file of ['package.json','LICENSE','LICENSE.txt','ThirdPartyNotices.txt']){
  if(fs.existsSync(path.join(pkg,file)))copy(path.join(pkg,file),path.join(app,pkg,file))
 }
 fs.cpSync(path.join(pkg,'dist'),path.join(app,pkg,'dist'),{recursive:true,filter:f=>!f.endsWith('.map')})
}
const bin='node_modules/onnxruntime-node/bin/napi-v6/win32/x64'
fs.cpSync(bin,path.join(app,bin),{recursive:true})
const build=buildSync({entryPoints:['server.cjs','bridge.cjs','garden.cjs','launcher/update.cjs'],external:['onnxruntime-node'],outdir:app,bundle:true,platform:'node',target:'node24',outExtension:{'.js':'.cjs'},metafile:true,minify:true,legalComments:'eof'})
const notices=new Set()
for(const f of Object.keys(build.metafile.inputs)){
 let dir=path.dirname(f)
 while(dir.startsWith('node_modules')){
  if(fs.existsSync(path.join(dir,'package.json'))){
   for(const n of fs.readdirSync(dir))if(/^(?:license|licence|notice)(?:[-.][\w.-]+)?$/i.test(n))notices.add(path.join(dir,n))
  }
  dir=path.dirname(dir)
 }
}
fs.writeFileSync(path.join(folder,'Dependencies.txt'),[...notices].map(f=>f+'\n'+fs.readFileSync(f,'utf8')).join('\n\n'))
const runtime=path.join(app,'runtime')
execFileSync('dotnet',['publish','host','-r','win-x64','-c','Release','--self-contained','true','-p:DebugType=None','-p:DebugSymbols=false','-p:UseAppHost=true','-o',runtime],{stdio:'inherit'})
const dotnet=path.dirname(execFileSync('where.exe',['dotnet'],{encoding:'utf8'}).split(/\r?\n/)[0])
for(const n of ['LICENSE.txt','ThirdPartyNotices.txt'])copy(path.join(dotnet,n),path.join(runtime,n))
copy('README.md',path.join(folder,'README.md'))
const name='Kiponema-Windows-x64.zip',zip=path.join(dest,name)
execFileSync('tar.exe',['-a','-cf',zip,'-C',work,'Kiponema'],{stdio:'inherit'})
const digest=crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
fs.writeFileSync(zip+'.sha256',digest+'  '+name+'\n')
console.log(digest,name)


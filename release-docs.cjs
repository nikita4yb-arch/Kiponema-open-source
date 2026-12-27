const fs=require('node:fs'),path=require('node:path')

// Explicit list. Never archive a working directory, local vaults or configuration.
const sourceFiles=new Set([
 'Kiponema.cmd',
 'LICENSE',
 'README.md',
 'boxes.cjs',
 'bridge.cjs',
 'build-ui.cjs',
 'build.cjs',
 'electron.cjs',
 'example.cjs',
 'garden.cjs',
 'garden/art/kiponema-symbol.svg',
 'garden/fonts/eden-eb-garamond-license.txt',
 'garden/fonts/eden-eb-garamond.ttf',
 'garden/fonts/eden-golos-text-license.txt',
 'garden/fonts/eden-golos-text.ttf',
 'garden/guide.css',
 'garden/guide.html',
 'garden/guide.js',
 'garden/layout.wasm',
 'garden/theme.css',
 'garden/theme.js',
 'garden/vault.html',
 'garden/vault.js',
 'host-path.cjs',
 'host/Kiponema.csproj',
 'host/Program.cs',
 'icons.cjs',
 'launcher/LUCIDE-LICENSE.txt',
 'launcher/ONNXRUNTIME-LICENSE.txt',
 'launcher/ONNXRUNTIME-NOTICES.txt',
 'launcher/browser.cjs',
 'launcher/install.ps1',
 'launcher/kiponema.ico',
 'launcher/update.cjs',
 'materials.cjs',
 'merge.cjs',
 'model.cjs',
 'native/layout.cpp',
 'owner.cjs',
 'package-lock.json',
 'package-win.cjs',
 'package.json',
 'quality.cjs',
 'release-docs.cjs',
 'semantic.cjs',
 'server.cjs',
 'store.cjs',
 'tests.cjs',
 'ui/atlas.html',
 'ui/boxes.css',
 'ui/boxes.jsx',
 'ui/delete-box.jsx',
 'ui/gpu.jsx',
 'ui/graph.jsx',
 'ui/local.jsx',
 'ui/main.jsx',
 'ui/materials.jsx',
 'ui/motion.js',
 'ui/notes.jsx',
 'ui/overview.jsx',
 'ui/review.css',
 'ui/review.jsx',
 'ui/size.js',
 'ui/stats.jsx',
 'ui/styles.css',
 'ui/tree.jsx',
 'workspace.cjs',
])

function releaseDocs(folder,inputs){
 const copy=(file,to)=>{
  fs.mkdirSync(path.dirname(to),{recursive:true})
  fs.copyFileSync(file,to)
 }
 const notices=new Set(),packages=new Set()
 for(const input of new Set(inputs)){
  const file=input.replaceAll('\\','/')
  if(!file.startsWith('node_modules/')){
   if(!sourceFiles.has(file))throw Error('Missing build input in sourceFiles: '+file)
   continue
  }
  if(file.split('/').includes('..'))throw Error('Unexpected input: '+file)
  const pkg=file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)[0]
  packages.add(pkg)
  // Keep the exact pre-bundle inputs outside the installed application.
  copy(file,path.join(folder,'Bundled',file))
 }
 for(const pkg of packages){
  let found=false
  for(const entry of fs.readdirSync(pkg,{withFileTypes:true})){
   if(!entry.isFile()||!/^(?:license|licence|notice)(?:[-.][\w.-]+)?$/i.test(entry.name))continue
   if(/^licen[sc]e/i.test(entry.name))found=true
   notices.add(pkg+'/'+entry.name)
  }
  if(!found)throw Error('Missing license for '+pkg)
  copy(pkg+'/package.json',path.join(folder,'Bundled',pkg,'package.json'))
 }
 const texts=[...notices].sort().map(f=>f+'\n'+fs.readFileSync(f,'utf8'))
 fs.writeFileSync(path.join(folder,'Dependencies.txt'),texts.join('\n\n'))
 for(const file of sourceFiles)copy(file,path.join(folder,'Source',file))
 // Electron already ships a LICENSE of its own.
 copy('LICENSE',path.join(folder,'Kiponema-LICENSE.txt'))
 copy('LICENSE',path.join(folder,'resources','app','LICENSE'))
 const links='[Исходный код этой сборки](Source/README.md) · [GNU AGPL v3](Kiponema-LICENSE.txt) · [Зависимости](Dependencies.txt)'
 fs.writeFileSync(path.join(folder,'README.md'),links+'\n\n'+fs.readFileSync('README.md','utf8'))
}
module.exports={releaseDocs}

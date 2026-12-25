const fs=require('node:fs'),{execFileSync}=require('node:child_process')
process.chdir(__dirname)
if(process.env.ZIG||!fs.existsSync('garden/layout.wasm')){
 execFileSync(process.env.ZIG||'zig',['c++','-target','wasm32-freestanding','-nostdlib','-O3','-fno-exceptions','-fno-rtti','-fno-builtin','-Wl,--strip-all','-Wl,--no-entry','-Wl,--export=layout','-Wl,--export=points','-Wl,--export=edges','native/layout.cpp','-o','garden/layout.wasm'],{stdio:'inherit'})
}
const moduleWasm=new WebAssembly.Module(fs.readFileSync('garden/layout.wasm'))
if(WebAssembly.Module.imports(moduleWasm).length)throw Error('Unexpected WASM imports')
execFileSync('dotnet',['build','host','-c','Release','--nologo','-o',require('node:path').dirname(require('./host-path.cjs'))],{stdio:'inherit'})
require('esbuild').buildSync({entryPoints:['ui/main.jsx'],bundle:true,external:['/fonts/*','/Eva/*'],minify:true,outfile:'garden/atlas.js',define:{'process.env.NODE_ENV':'"production"'},legalComments:'eof'})
fs.copyFileSync('ui/atlas.html','garden/app.html')

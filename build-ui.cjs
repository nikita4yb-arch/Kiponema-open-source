const fs=require('node:fs'),path=require('node:path')
const {buildSync}=require('esbuild')

module.exports=function buildUI(dir){
 const build=buildSync({
  entryPoints:['ui/main.jsx'],bundle:true,external:['/fonts/*','/Eva/*'],
  minify:true,outfile:path.join(dir,'atlas.js'),metafile:true,
  define:{'process.env.NODE_ENV':'"production"'},legalComments:'eof'
 })
 fs.copyFileSync('ui/atlas.html',path.join(dir,'app.html'))
 return Object.keys(build.metafile.inputs)
}

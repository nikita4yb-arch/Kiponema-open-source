const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const dir=path.join(process.env.LOCALAPPDATA||require('node:os').homedir(),'KiponemaModels','minilm-multi-v1')
const url='https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/2c4055b12046f11709e9df2c122e59ffbdc2f900/'
const files={
 'onnx/model_quantized.onnx':'66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc',
 'tokenizer.json':'b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441'
}
function verify(buf,name){
 if(crypto.createHash('sha256').update(buf).digest('hex')!==files[name])throw Error('Проверка модели не пройдена.')
 return buf
}
const file=name=>path.join(dir,path.basename(name))
const read=name=>verify(fs.readFileSync(file(name)),name)
function ready(){return Object.keys(files).every(n=>fs.existsSync(file(n)))}
async function install(){
 fs.mkdirSync(dir,{recursive:true})
 for(const name of Object.keys(files)){
  if(fs.existsSync(file(name))){try{read(name);continue}catch{}}
  const res=await fetch(url+name,{signal:AbortSignal.timeout(300000)})
  if(!res.ok)throw Error('HTTP '+res.status)
  const data=verify(Buffer.from(await res.arrayBuffer()),name)
  const temp=file(name)+'.'+crypto.randomUUID()
  fs.writeFileSync(temp,data,{flag:'wx'})
  fs.renameSync(temp,file(name))
 }
}
module.exports={install,read,ready}
if(require.main===module)install().then(()=>console.log('Model verified'))

const path=require('node:path'),fs=require('node:fs'),{createHash}=require('node:crypto')
function folderPath(value){
 if(typeof value!=='string'||value.length>1024||!/^[a-z]:[\\/]/i.test(value)||/[\0-\x1f<>:"|?*]/.test(value.slice(2)))throw Error('Укажи полный путь к локальной папке.')
 return path.win32.normalize(value)
}
function paths(n){
 const found=[n.sourcePath,...(n.mergedSources||[]).map(s=>s.sourcePath),...[n.text,n.details].flatMap(s=>Array.from((s||'').matchAll(/(?:^|[\s("'«\x60\[])([A-Za-z]:[\\/][^<>"|\x60\r\n?*'»\])]+)(?=$|[<>"|\x60\r\n?*'»\])])/gm),m=>m[1].trim().replace(/[.,;]$/,'')))]
 const result=new Set(n.folders||[])
 for(const f of found)try{result.add(folderPath(f))}catch{}
 return [...result].slice(0,50)
}
function openFolder(n,value,open){
 if(!n||!paths(n).includes(value))throw Error('Путь не привязан к записи.')
 let dest=folderPath(value)
 try{
  if(fs.statSync(dest).isFile())dest=path.dirname(dest)
  const real=folderPath(fs.realpathSync.native(dest))
  if(!fs.statSync(real).isDirectory())throw Error()
  return open(real)
 }catch{throw Error('Путь недоступен. Проверь диск и адрес папки.')}
}
function imageType(buf){
 const hex=buf.subarray(0,12).toString('hex')
 if(hex.startsWith('89504e470d0a1a0a'))return 'image/png'
 if(hex.startsWith('ffd8ff'))return 'image/jpeg'
 if(/^52494646.{8}57454250/.test(hex))return 'image/webp'
 throw Error('Поддерживаются PNG, JPEG и WebP.')
}
function saveImages(sql,images){
 if(!Array.isArray(images)||images.length>32)throw Error('Допускается до 32 изображений.')
 sql.exec('CREATE TABLE IF NOT EXISTS pictures(hash TEXT PRIMARY KEY, mime TEXT, bytes BLOB)')
 let total=0
 const used=new Set()
 return images.map(i=>{
  let hash=i.hash
  if(i.data){
   const buf=Buffer.from(i.data.split(',')[1]||'','base64')
   total+=buf.length
   if(total>16*1024*1024)throw Error('За одно сохранение можно добавить до 16 МБ.')
   hash=createHash('sha256').update(buf).digest('hex')
   sql.prepare('INSERT OR IGNORE INTO pictures VALUES(?,?,?)').run(hash,imageType(buf),buf)
  }
  if(!/^[a-f0-9]{64}$/.test(hash)||!sql.prepare('SELECT 1 FROM pictures WHERE hash=?').get(hash))throw Error('Снимок не найден.')
  if(used.has(hash))return null
  used.add(hash)
  return {hash,name:String(i.name||'Снимок').slice(0,160)}
 }).filter(Boolean)
}
function picture(sql,hash){
 const row=sql.prepare('SELECT mime,bytes FROM pictures WHERE hash=?').get(hash)
 if(!row)throw Error('Снимок недоступен.')
 return 'data:'+row.mime+';base64,'+Buffer.from(row.bytes).toString('base64')
}
module.exports={paths,folderPath,openFolder,saveImages,picture}

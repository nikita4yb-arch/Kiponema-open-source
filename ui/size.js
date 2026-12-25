const measurement=Symbol()
const encoder=new TextEncoder()

export function measure(db){
 const pictures=db.storage?.pictures
 for(const n of db.nodes){
  const {localPaths,area,extraAreas,...record}=n
  const bytes=n.fileBytes??encoder.encode(JSON.stringify(record)).length
  const images=new Map((n.pictures||[]).map(p=>[p.hash,pictures?.[p.hash]||0]))
  n[measurement]={bytes,images}
 }
}
export function weight(items){
 let sum=0
 const seen=new Set()
 for(const n of items){
  const entry=n[measurement]
  if(!entry)continue
  sum+=entry.bytes
  for(const [hash,size] of entry.images)if(!seen.has(hash)){seen.add(hash);sum+=size}
 }
 return sum
}
export function formatSize(bytes){
 const unit=Math.min(4,Math.floor(Math.log2(Math.max(1,bytes))/10))
 return (bytes/1024**unit).toLocaleString('ru',{maximumFractionDigits:1})+' '+['Б','КиБ','МиБ','ГиБ','ТиБ'][unit]
}

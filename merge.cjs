const {randomUUID}=require('node:crypto')
const unique=list=>[...new Set(list)]
function check(v,msg){if(!v)throw Error(msg)}
function merge(items,history,op,save){
 const {keep,other}=op
 const a=items.get(keep),b=items.get(other)
 check(a&&b&&a!==b&&a.revision===op.keepRevision&&b.revision===op.otherRevision,'Записи изменились. Повтори сравнение.')
 check([a,b].every(n=>!n.archived&&n.decisionState==='current'),'Выбери два актуальных знания.')
 const pictures=[...new Map([...(a.pictures||[]),...(b.pictures||[])].map(p=>[p.hash,p])).values()]
 check(pictures.length<=32,'Вместе больше 32 изображений. Оставь записи отдельно.')
 const batch=randomUUID(),changes=[]
 const record=(old,next)=>{
  save(old,next)
  Object.assign(history[0],{batch,action:'Объединение',keep,other,afterRevision:next.revision})
  changes.push(old.id)
 }
 // Resolve a title only when unambiguous. Never rewrite an unrelated alias.
 const titles=new Map()
 for(const n of items.values()){
  const t=n.title.trim().toLowerCase()
  titles.set(t,titles.has(t)?null:n.id)
 }
 function rewrite(text,self){
  return (text||'').replace(/\[\[([^\]\n|#]+)(#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g,(full,key,hash,alias)=>{
   const clean=key.trim().replace(/\.md$/i,'')
   const dest=items.has(clean)?clean:titles.get(clean.toLowerCase())
   if(dest!==other&&!(self===keep&&dest===keep))return full
   const label=alias||items.get(dest).title
   return self===keep?label:'[['+keep+(hash||'')+'|'+label.replace(/[\[\]\n]/g,' ')+']]'
  })
 }
 const mapLinks=(list,id)=>unique(list.map(k=>k===other?keep:k).filter(k=>k!==id))
 function linksFor(nodes,id){
  const direct=new Set(mapLinks(nodes.flatMap(n=>n.links.filter(k=>!n.autoLinks?.includes(k))),id))
  const links=mapLinks(nodes.flatMap(n=>n.links),id)
  return {links,autoLinks:links.filter(k=>!direct.has(k))}
 }
 const extra=unique([b.text,b.details].filter(t=>t?.trim()&&t!==a.text&&t!==a.details))
 const details=[a.details,extra.length?'### '+b.title+'\n\n'+extra.join('\n\n'):''].filter(Boolean).join('\n\n')
 const sources=[...(a.mergedSources||[]),{id:b.id,title:b.title,sourceLabel:b.sourceLabel,sourcePath:b.sourcePath,confidence:b.confidence},...(b.mergedSources||[])]
 record(a,{...a,text:rewrite(a.text,keep),details:rewrite(details,keep),tags:unique([...a.tags,...b.tags]),
  areaIds:unique([...a.areaIds,...b.areaIds]),pictures,folders:unique([...(a.folders||[]),...(b.folders||[])]),
  mergedSources:sources,...linksFor([a,b],keep)})
 record(b,{...b,archived:true,mergedInto:keep,mergeBatch:batch,decisionState:'replaced',supersededBy:[keep]})
 for(const n of items.values()){
  if(n.id===keep||n.id===other)continue
  const text=rewrite(n.text,n.id),details=rewrite(n.details,n.id)
  if(!n.links.includes(other)&&text===n.text&&details===n.details&&!n.supersededBy?.includes(other))continue
  const links=linksFor([n],n.id)
  if((text!==n.text||details!==n.details)&&!links.links.includes(keep)){
   links.links.push(keep);links.autoLinks.push(keep)
  }
  record(n,{...n,...links,text,details,supersededBy:mapLinks(n.supersededBy||[],n.id)})
 }
 return {batch,keep,other,affected:changes.length}
}
function undo(items,history,op,save){
 const rows=history.filter(r=>r.batch===op.batch&&r.action==='Объединение')
 check(rows.length&&op.batch,'Объединение не найдено.')
 for(const row of rows)check(items.get(row.before.id)?.revision===row.afterRevision,'После объединения записи изменились. Автоматическая отмена затёрла бы правки.')
 for(const row of rows){
  save(items.get(row.before.id),{...row.before})
  Object.assign(history[0],{action:'Отмена объединения',undoOf:op.batch})
 }
 return {undone:op.batch,affected:rows.length}
}
module.exports={merge,undo}

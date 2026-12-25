import React,{useEffect,useState} from 'react'
import {CopyCheck,Undo2,Check,ArrowUpRight,ChevronRight,ArrowLeft,Merge} from 'lucide-react'
import {action} from './materials'
import './review.css'

const reasons={identical:'Совпадают название и текст',title:'Одинаковые названия',body:'Одинаковый текст',words:'Похожий текст',meaning:'Близки по смыслу'}
function usePairs(db,draft){
 const [data,set]=useState(null)
 const body=draft?JSON.stringify({id:draft.id,title:draft.title,text:draft.text?.slice(0,2400),details:draft.details?.slice(0,1200)}):''
 useEffect(()=>{
  let stopped=false,timer
  set(null)
  if(draft&&!draft.title.trim())return
  async function scan(){
   try{
    const result=await action('duplicates',body?{draft:JSON.parse(body)}:{})
    if(stopped)return
    if(result.mode==='indexing'){timer=setTimeout(scan,1300);return}
    if(result.etag===db.version)set(result)
    else set({error:'Память изменилась. Открой список заново.'})
   }catch{if(!stopped)set({error:'Не удалось проверить совпадения.'})}
  }
  timer=setTimeout(scan,draft?650:0)
  return()=>{stopped=true;clearTimeout(timer)}
 },[db.version,body])
 return data?.etag===db.version||data?.error?data:null
}
export function DraftMatches({db,n}){
 const data=usePairs(db,n)
 if(!data?.entries?.length)return null
 return <details className="draftMatches"><summary>Есть похожие записи · {data.entries.length}</summary>
 {data.entries.map(p=>{
  const item=db.nodes.find(m=>m.id===p.first)
  return item&&<div key={item.id}><b>{item.title}</b><small>{item.archived?'Архив · ':''}{item.area} · {reasons[p.reason]}</small><p>{item.text.slice(0,320)}</p></div>
 })}</details>
}
function time(n){return n.updated?new Date(n.updated).toLocaleString('ru',{dateStyle:'medium',...(!n.dateOnly&&{timeStyle:'short'})}):'Без даты'}
export function Review({db,idx,open,request,toast}){
 const data=usePairs(db)
 const key='kip-distinct-'+db.preferenceKey
 const [ignored,I]=useState(()=>{try{return new Set(JSON.parse(localStorage.getItem(key)||'[]'))}catch{return new Set()}})
 const [selected,S]=useState(null),[primary,P]=useState(null),[ask,A]=useState(false),[busy,B]=useState(false),[problem,E]=useState('')
 const [showHidden,H]=useState(false)
 function select(pair){S(pair);P(pair?.first);A(false);E('')}
 const pairs=(data?.entries||[]).map(p=>({...p,key:JSON.stringify([p.first,idx.by.get(p.first)?.revision,p.second,idx.by.get(p.second)?.revision])}))
 const visible=pairs.filter(p=>ignored.has(p.key)===showHidden)
 const current=pairs.find(p=>p.key===selected?.key)
 const merged=db.nodes.filter(n=>n.mergedInto&&n.mergeBatch).sort((a,b)=>b.updated-a.updated)
 function hide(pair){
  const next=new Set(ignored)
  if(!next.delete(pair.key))next.add(pair.key)
  try{localStorage.setItem(key,JSON.stringify([...next]))}catch{toast('Не удалось запомнить выбор в браузере')}
  I(next);select(null)
 }
 async function apply(review){
  if(busy)return
  E('');B(true)
  try{
   await request({review,version:db.version})
   select(null);toast(review.kind==='merge'?'Записи объединены. Оригинал в архиве.':'Объединение отменено')
  }catch(e){E(e.message)}finally{B(false)}
 }
 const a=idx.by.get(primary),b=current&&idx.by.get(current.first===primary?current.second:current.first)
 return <section className="scroll review">
 <div className="title"><h1>Похожие знания</h1><span>{data?.mode==='hybrid'?'По тексту и смыслу':data?.mode==='text'?'По тексту':''}</span></div>
 {problem&&<p role="alert">{problem}</p>}
 {current&&a&&b?<div className="comparison">
 <div className="row"><button className="plain" onClick={()=>select(null)}><ArrowLeft/>Все пары</button><small>{reasons[current.reason]}</small></div>
 <h2>Какую запись оставить основной?</h2>
 <div className="compareCards">{[current.first,current.second].map(id=>{
  const n=idx.by.get(id)
  return <article key={id} className={primary===id?'chosen':''}>
   <div className="row"><button aria-pressed={primary===id} onClick={()=>{P(id);A(false)}}>{primary===id?<><Check/>Основная</>:'Сделать основной'}</button><button title="Открыть запись" onClick={()=>open(id)}><ArrowUpRight/></button></div>
   <h3>{n.title}</h3><small>{[n.area,...n.extraAreas].filter(Boolean).join(' · ')} · {time(n)}</small>
   <p>{[n.text,n.details].filter(Boolean).join('\n\n')||'Без текста'}</p>
   <small>Связей {idx.degree.get(id)} · Снимков {n.pictures?.length||0} · Папок {n.folders?.length||0}</small>
   {n.sourceLabel&&<small>{n.sourceLabel}</small>}
  </article>
 })}</div>
 <div className="reviewFoot">
 {ask?<><p>В «{a.title}» добавятся текст, связи, области и вложения второй записи. «{b.title}» останется в архиве. Отмена доступна до следующей правки затронутых записей.</p>
 <div className="actions"><button className="primary" disabled={busy} onClick={()=>apply({kind:'merge',keep:a.id,other:b.id,keepRevision:a.revision,otherRevision:b.revision})}><Merge/>Подтвердить объединение</button><button className="plain" disabled={busy} onClick={()=>A(false)}>Отмена</button></div></>:
 <div className="actions"><button className="primary" onClick={()=>A(true)}><Merge/>Объединить</button><button className="plain" onClick={()=>hide(current)}>{showHidden?'Вернуть к проверке':'Это разные записи'}</button></div>}
 </div></div>:<>
 <div className="actions"><button className={showHidden?'plain':'primary'} onClick={()=>H(false)}>Проверить · {pairs.filter(p=>!ignored.has(p.key)).length}</button>
 <button className={showHidden?'primary':'plain'} onClick={()=>H(true)}>Разные · {pairs.filter(p=>ignored.has(p.key)).length}</button></div>
 {merged.length>0&&<details className="past"><summary>Объединения · {merged.length}</summary>{merged.map(n=><div key={n.id} className="row"><button onClick={()=>open(n.id)}>{n.title} → {idx.by.get(n.mergedInto)?.title}</button><button className="plain" disabled={busy} onClick={()=>apply({kind:'undoMerge',batch:n.mergeBatch})}><Undo2/>Отменить</button></div>)}</details>}
 {data?.error?<p role="alert">{data.error}</p>:!data?<p role="status">Сравниваю записи…</p>:visible.length===0?<p className="zero">{showHidden?'Здесь будут отмеченные тобой пары.':'Новых совпадений нет.'}</p>:
 <div className="pairList">{visible.map(p=><button key={p.key} onClick={()=>select(p)}><CopyCheck/>{[p.first,p.second].map(id=><span key={id}><strong>{idx.by.get(id).title}</strong><small>{idx.by.get(id).area||'Без области'} · {time(idx.by.get(id))}</small></span>)}<small>{reasons[p.reason]}</small><ChevronRight/></button>)}</div>}
 {data?.nextOffset!=null&&<small>Первые {pairs.length} из {data.totalMatched} пар</small>}
 </>}
 </section>
}
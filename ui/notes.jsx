import {weight,formatSize} from './size'
import {DraftMatches} from './review'
import {Materials} from './materials'
import {ArchiveRestore} from 'lucide-react'
import {Choices} from './local'
import {motion} from './motion'
import {Bold,Italic,Heading2,List,Quote,Code,Highlighter,ArrowDownUp} from 'lucide-react'
import React,{useRef,useState,useEffect} from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {ArrowLeft,ArrowRight,History,Star,Trash2,Link2,ChevronRight,ChevronLeft,FileText,Network,Focus,PenLine,ArrowUpRight,X,Check,ArrowDownLeft,Plus,Eye,Braces,CalendarDays,Copy} from 'lucide-react'
import {hue,Mark} from './graph'
export const date=(ms,day=false)=>ms==null?'Без даты':new Date(ms).toLocaleString('ru',{day:'numeric',month:'short',year:'numeric',...(!day&&{hour:'2-digit',minute:'2-digit',second:'2-digit'})})+(day?' · время неизвестно':'')
const stateLabel={replaced:'Заменено',cancelled:'Отменено'}
export function Entries({items,open,idx,starred=[]}){
 return <div className="entries">{items.map(n=><button key={n.id} onClick={()=>open(n.id)}><span className="fileIcon" style={{color:hue(n.area)}}><FileText/></span><span><b>{n.title}</b><small>{stateLabel[n.decisionState]&&stateLabel[n.decisionState]+' · '}{n.area||'Без области'} · {date(n.updated,n.dateOnly)} · {formatSize(weight([n]))}</small></span>{starred.includes(n.id)&&<Star className="star"/>}<small><Link2/>{idx.degree.get(n.id)}</small><ChevronRight/></button>)}{!items.length&&<p className="zero">Здесь пока нет знаний.</p>}</div>
}
function Rich({body,db,open}){
 const [hover,setHover]=useState(null)
 const timer=useRef()
 useEffect(()=>()=>clearTimeout(timer.current),[])
 const preview=(id,event)=>{
  const n=db.nodes.find(n=>n.id===id)
  if(!n)return
  const rect=event.currentTarget.getBoundingClientRect()
  clearTimeout(timer.current)
  timer.current=setTimeout(()=>setHover({n,x:Math.max(12,Math.min(window.innerWidth-320,rect.left)),y:rect.bottom+165<window.innerHeight?rect.bottom+9:rect.top-160}),225)
 }
 const hide=()=>{clearTimeout(timer.current);setHover(null)}

 const source=body.replace(/\[\[([^\]\n]+)\]\]/g,(_,raw)=>{
  const [target,label]=raw.split('|'),key=target.split('#')[0].toLowerCase().replace(/\.md$/,'')
  const exact=db.local&&db.nodes.find(n=>n.id.toLowerCase()===key)
  const files=exact?[exact]:db.nodes.filter(n=>[n.key.slice(0,-3).toLowerCase(),n.key.split('/').at(-1).slice(0,-3).toLowerCase(),...(db.local?[n.title.trim().toLowerCase()]:[])].includes(key))
  if(files.length!==1)return _
  return '['+(label||target.split('/').at(-1))+'](#note-'+files[0].id+')'
 })
 return <div className="rich"><Markdown remarkPlugins={[remarkGfm]} components={{a:({href,children})=>href?.startsWith('#note-')?<button className="inlineLink" onPointerEnter={e=>preview(href.slice(6),e)} onPointerLeave={hide} onFocus={e=>preview(href.slice(6),e)} onBlur={hide} onClick={()=>{hide();open(href.slice(6))}}>{children}</button>:<span title={href}>{children} {href&&<code>{href}</code>}</span>,img:({alt})=><i>{alt}</i>}}>{source}</Markdown>{hover&&<div className="peek" style={{left:hover.x,top:hover.y}}><small>{hover.n.area}</small><b>{hover.n.title}</b><p>{hover.n.text.replace(/\[\[([^\]]+)\]\]/g,'$1').slice(0,155)}</p></div>}</div>
}
function Decision({n,db,archive}){
 const [state,S]=useState(n.decisionState||'current')
 const [reason,R]=useState(n.decisionReason||''),[next,N]=useState(n.supersededBy?.[0]||''),[q,Q]=useState('')
 const options=db.nodes.filter(m=>m.id!==n.id&&!m.archived&&m.decisionState==='current'&&m.title.toLowerCase().includes(q.toLowerCase()))
 return <details className="decisionEdit"><summary>{stateLabel[n.decisionState]||'Актуально'} · Изменить статус</summary>
 <div><select aria-label="Статус" value={state} onChange={e=>S(e.target.value)}>
 <option value="current">Актуально</option><option value="replaced">Заменено</option><option value="cancelled">Отменено</option></select>
 {state==='replaced'&&<><input placeholder="Найти новое решение" value={q} onChange={e=>{Q(e.target.value);N('')}}/>
 <select aria-label="Новое решение" value={next} onChange={e=>N(e.target.value)}><option value="">Выбери новое решение</option>
 {options.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></>}
 {state!=='current'&&<input value={reason} maxLength={600} placeholder="Почему это больше не актуально?" onChange={e=>R(e.target.value)}/>}
 <small>{state==='current'?'Запись доступна в общем поиске.':'Запись останется в архиве. ИИ пропустит её при обычном поиске.'}</small>
 <button className="primary" disabled={state==='replaced'&&!next} onClick={()=>archive(n,{decisionState:state,decisionReason:state==='current'?'':reason,supersededBy:state==='replaced'?[next]:[],archived:state!=='current'})}>Сохранить статус</button></div></details>
}
export function Reader({n,db,idx,open,close,edit,goLocal,startLink,star,toggle,archive,remove,prev,next}){
 const [history,H]=useState(false),[confirm,C]=useState(false)
 const versions=db.history.filter(v=>v.before?.id===n.id)
 const sections=[[ArrowDownLeft,'Обратные ссылки',idx.incoming.get(n.id)],[ArrowUpRight,'Исходящие ссылки',n.links.map(id=>idx.by.get(id))]]
 const newer=n.supersededBy?.map(id=>idx.by.get(id)).filter(Boolean)||[]
 const earlier=db.nodes.filter(item=>item.supersededBy?.includes(n.id))
 if(earlier.length)sections.unshift([History,'Предыдущие решения',earlier])
 return <aside className="reader"><div className="bar"><button title="Назад" disabled={!prev} onClick={prev}><ArrowLeft/></button><button title="Вперёд" disabled={!next} onClick={next}><ArrowRight/></button><span/>{!db.readOnly&&<button title="История правок" onClick={()=>motion(()=>H(!history))}><History/></button>}<button title="Избранное" onClick={toggle}><Star className={star?'star':''}/></button><button title="Закрыть" onClick={close}><X/></button></div>
 <div className="readbody"><small className="areaTag" style={{color:hue(n.area)}}><Mark a={n.area}/>{[n.area,...n.extraAreas].filter(Boolean).join(' · ')||'Без области'}</small><h2>{n.title}</h2>{n.created!=null&&<><small>Создано {date(n.created,n.createdDateOnly)}</small><br/></>}<small>Обновлено {date(n.updated,n.dateOnly)} · Версия {n.revision} · <span title="Данные записи и прикреплённые изображения">{formatSize(weight([n]))}</span></small>
 {n.archived&&!stateLabel[n.decisionState]&&<section className="decision">В архиве · не использовать как актуальное знание</section>}
 {stateLabel[n.decisionState]&&<section className="decision"><h3>{stateLabel[n.decisionState]}</h3>{n.decisionReason&&<p>{n.decisionReason}</p>}{newer.map(item=><button key={item.id} className="statline" onClick={()=>open(item.id)}><ArrowUpRight/><span>{item.title}</span></button>)}</section>}
 <div className="actions">{!db.readOnly&&!n.mergedInto&&<button className="plain" onClick={()=>edit(n)}><PenLine/>Изменить</button>}{!n.archived&&<button className="plain" onClick={goLocal}><Focus/>Локальный граф</button>}{!n.archived&&!db.readOnly&&<button className="plain" onClick={startLink}><Link2/>Связать</button>}{db.local&&n.archived&&!n.mergedInto&&<button className="plain" onClick={()=>archive(n)}><ArchiveRestore/>Вернуть в актуальные</button>}</div>
 {db.local&&!n.mergedInto&&<Decision key={n.revision} n={n} db={db} archive={archive}/>}
 {history?<><h3>История версий</h3>{!versions.length&&<small>Нет предыдущих версий</small>}{versions.map((v,i)=><details key={i}><summary>{date(v.at)} · {v.before.title}</summary><p>{v.before.text}</p>{!n.mergedInto&&<button className="plain" onClick={()=>edit({...v.before,id:n.id,revision:n.revision,area:n.area,extraAreas:n.extraAreas})}>Открыть в редакторе</button>}</details>)}</>:<>
 {db.local&&<Materials n={n}/>}
 <Rich body={n.text} db={db} open={open}/>{n.details&&<Rich body={n.details} db={db} open={open}/>}
 <div className="tags">{n.tags.map(t=><span key={t}>#{t}</span>)}</div>
 {sections.map(([Icon,title,items])=><section key={title}><h3><Icon/>{title}<small>{items.length}</small></h3>{items.map(item=><button key={item.id} className="statline" onClick={()=>open(item.id)}><i className="dot" style={{background:hue(item.area)}}/><span>{item.archived?stateLabel[item.decisionState]+' · ':''}{item.title}</span><ChevronRight/></button>)}</section>)}
 {db.local&&<details><summary>Источник</summary><p>{n.sourceLabel||n.type}</p><small>{n.sourcePath}</small>{n.mergedSources?.map(x=><p key={x.id}><b>{x.title}</b><br/>{x.sourceLabel}<br/><small>{x.sourcePath}</small></p>)}</details>}{!db.readOnly&&!n.mergedInto&&<>{!db.local&&<small>{n.key}</small>}<br/><button className="danger" onClick={()=>C(!confirm)}><Trash2/>{db.local?'Удалить':'В корзину'}</button></>}
 {confirm&&<button className="plain" onClick={()=>remove(n)}>Подтвердить удаление</button>}</>}
 </div></aside>
}
export function Editor({n,db,save,close}){
 const [data,D]=useState(n),[mode,M]=useState(false),[pick,P]=useState(null),[ask,Q]=useState(false),[busy,B]=useState(false)
 const [uploading,Pending]=useState(false)
 const text=useRef()
 function wrap(left,right='',example='текст'){
  const t=text.current;if(!t)return
  const a=t.selectionStart,b=t.selectionEnd,part=data.text.slice(a,b)||example
  const inner=left+part+right
  field('text',data.text.slice(0,a)+inner+data.text.slice(b))
  P(null)
  requestAnimationFrame(()=>{t.focus();t.setSelectionRange(a+left.length,a+left.length+part.length)})
 }
 function choose(){
  const t=text.current
  if(!t)return
  const a=t.selectionStart,b=t.selectionEnd
  P({q:'',start:a,end:b,alias:data.text.slice(a,b).replace(/[\[\]\r\n|]/g,' ')})
  requestAnimationFrame(()=>document.getElementById('alias-pick')?.focus())
 }
 const field=(key,val)=>D(d=>({...d,[key]:val}))
 const matches=pick?db.nodes.filter(x=>!x.archived&&x.id!==data.id&&x.title.toLowerCase().includes(pick.q.toLowerCase())).slice(0,6):[]
 function insert(x){
  const v=data.text.slice(0,pick.start)+'[['+x.key.slice(0,-3)+'|'+(pick.alias||x.title).replace(/[\[\]\r\n|]/g,' ')+']]'
  field('text',v+data.text.slice(pick.end).replace(/^\]\]/,''));P(null);requestAnimationFrame(()=>{text.current.focus();text.current.setSelectionRange(v.length,v.length)})
 }
 async function submit(){if(!data.title.trim()||busy||uploading)return;B(true);try{await save(data)}finally{B(false)}}
 const titleKey=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')
 const duplicate=db.nodes.find(item=>!item.archived&&item.id!==data.id&&titleKey(item.title)===titleKey(data.title))
 const extra=(data.extraAreas||[]).filter(a=>a!==data.area)
 const outgoing=(data.links||[]).filter(id=>!data.autoLinks?.includes(id))
 const cancel=()=>data===n?close():Q(true)
 return <div className="veil" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();if(pick)P(null);else cancel()}if(e.ctrlKey&&e.key==='Enter')submit()}}>
 <div className="editor"><div className="row"><h2>{data.id?'Редактор':'Новое знание'}</h2><button title="Закрыть" onClick={cancel}><X/></button></div>
 <input className="name" placeholder="Название знания" value={data.title} onChange={e=>field('title',e.target.value)} autoFocus maxLength="500"/>
 {db.local&&!duplicate&&(n.title!==data.title||n.text!==data.text||n.details!==data.details)&&<DraftMatches db={db} n={data}/>}
 {duplicate&&<small role="status">Такое название уже есть в памяти · {duplicate.area||'Без области'} · {date(duplicate.updated,duplicate.dateOnly)}</small>}
 <div className="row"><select disabled={!!data.id&&!db.local} value={data.area} onChange={e=>{const a=e.target.value;D(d=>({...d,area:a,extraAreas:a?extra.filter(x=>x!==a):[]}))}}><option value="">Без области</option>{db.areas.map(a=><option key={a}>{a}</option>)}</select><span/>
 <button title="Вставить ссылку" disabled={mode} onClick={()=>{choose()}}><Link2/>Связать</button>
 <button onClick={()=>{M(!mode);P(null)}}>{mode?<><Braces/>Markdown</>:<><Eye/>Просмотр</>}</button></div>
 {!mode&&<div className="format">{[[Heading2,'Заголовок','## ','','Заголовок'],[Bold,'Жирный · Ctrl+B','**','**'],[Italic,'Курсив · Ctrl+I','*','*'],[List,'Список','- ','','Пункт'],[Quote,'Цитата','> ','','Цитата'],[Code,'Код',String.fromCharCode(96),String.fromCharCode(96),'код']].map(([Icon,label,left,right,example])=><button key={label} title={label} onMouseDown={e=>e.preventDefault()} onClick={()=>wrap(left,right,example)}><Icon/></button>)}<button title="Связать выделенный текст · Ctrl+K" onClick={choose}><Link2/></button></div>}
 <div className="compose">{mode?<Rich body={data.text} db={db} open={()=>{}}/>:<textarea ref={text} value={data.text} placeholder="Напиши мысль… Введи [[ для связи с другим знанием." onKeyDown={e=>{if(e.ctrlKey&&['KeyK','KeyB','KeyI'].includes(e.code)){
 e.preventDefault()
 if(e.code==='KeyK')choose();else{const mark=e.code==='KeyB'?'**':'*';wrap(mark,mark)}
 return
 }
 if(pick&&e.key==='Enter'&&!e.ctrlKey&&matches.length){e.preventDefault();insert(matches[0])}}} onChange={e=>{const v=e.target.value,end=e.target.selectionStart;field('text',v);const match=v.slice(0,end).match(/\[\[([^\]\n]*)$/);P(match?{q:match[1],start:end-match[0].length,end}:null)}}/>}
 {pick&&<div className="suggest">{pick.alias!==undefined&&<><small>{pick.alias?'Текст ссылки: '+pick.alias:'Вставить ссылку'}</small><input id="alias-pick" placeholder="Найти знание…" value={pick.q} onChange={e=>P({...pick,q:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'&&matches.length){e.preventDefault();insert(matches[0])}}}/></>}{matches.map(x=><button key={x.id} onClick={()=>insert(x)}><FileText/>{x.title}<small>{x.area}</small></button>)}{!matches.length&&<small>Совпадений нет</small>}<button onClick={()=>P(null)}>Закрыть</button></div>}</div>
 {db.local&&<Materials n={data} field={field} pending={Pending}/>}
 {db.local&&data.area&&<Choices label="Другие области" options={db.areas.filter(a=>a!==data.area).map(a=>({id:a,title:a}))} values={extra} change={v=>field('extraAreas',v)}/>}
 {db.local&&<Choices label="Исходящие связи" options={db.nodes.filter(x=>x.id!==data.id&&(!x.archived||outgoing.includes(x.id)))} values={outgoing} change={v=>field('links',v)}/>}
 {(db.local||data.details)&&<details><summary>Подробности</summary><textarea value={data.details||''} onChange={e=>field('details',e.target.value)}/></details>}
 <input className="taginput" placeholder="Теги через запятую" defaultValue={data.tags?.join(', ')} onChange={e=>field('tags',e.target.value.split(',').map(t=>t.trim().replace(/^#/, '')).filter(Boolean))}/>
 <div className="row">{ask?<><span>Закрыть без сохранения?</span><button onClick={close}>Закрыть</button><button onClick={()=>Q(false)}>Продолжить</button></>:<><small>Ctrl + Enter</small><button disabled={uploading||busy||!data.title.trim()} className="primary" onClick={submit}><Check/>Сохранить</button></>}</div></div></div>
}

import DeleteBox from './delete-box'
import React,{useRef,useState,useEffect} from 'react'
import {createPortal} from 'react-dom'
import {Database,ChevronsUpDown,FolderOpen,Plus,Upload,Download,Copy,X,FileText,RefreshCw,ArrowUpRight,Check,ArrowLeft,Search,Ellipsis,Trash2,RotateCcw} from 'lucide-react'
import {action} from './materials'
import {formatSize} from './size'
import {count} from './graph'
import './boxes.css'

const url=id=>'/?vault='+encodeURIComponent(id)
export default function Boxes({db,onRename}){
 const dialog=useRef(),file=useRef(),serial=useRef(0)
 const [list,setList]=useState({boxes:[],invalid:[]}),[error,fail]=useState(''),[busy,setBusy]=useState(false)
 const [text,preview]=useState(''),[query,search]=useState(''),[opened,setOpen]=useState(false)
 const [trash,setTrash]=useState(null),[restored,setRestored]=useState(null)
 function back(){setTrash(null);setRestored(null);fail('')}
 function openTrash(){
  cancel();setMore(false);stopClick()
  run(async()=>setTrash(await action('trashList')))
 }
 function restore(key){
  run(async()=>{
   const result=await action('restoreBox',{key})
   setRestored(result)
   setTrash(t=>t&&({...t,items:t.items.filter(item=>item.key!==key)}))
   await refresh()
  })
 }
 const [deleting,setDeleting]=useState(null)
 const [more,setMore]=useState(false)
 useEffect(()=>{
  if(more&&!text)dialog.current?.querySelector('.boxOptions')?.scrollIntoView({block:'nearest'})
 },[more,text])
 const [editing,edit]=useState(null)
 const clickTimer=useRef(),field=useRef()
 function stopClick(){clearTimeout(clickTimer.current)}
 useEffect(()=>stopClick,[])
 useEffect(()=>{
  if(editing){field.current?.focus();field.current?.select()}
 },[editing])
 function startRename(b){
  stopClick()
  if(!b.filename||busy)return
  fail('');edit(b)
 }
 function cancel(){edit(null);fail('')}
 function select(e,b,active){
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
  e.preventDefault();stopClick()
  const go=()=>active?dialog.current.close():choose(b)
  if(!e.detail||!b.filename||!e.target.closest('b'))return go()
  if(e.detail===1)clickTimer.current=setTimeout(go,450)
 }
 function save(e){
  e.preventDefault()
  const {id,filename}=editing
  const value=field.current.value
  run(async()=>{
   const result=await action('renameBox',{id,filename,name:value}).catch(err=>{
    if(err.message==='Материал не найден.')throw Error('Перезапусти Кипонему через значок в трее, чтобы включить переименование.')
    throw err
   })
   if(id===db.preferenceKey)onRename(result.name)
   edit(null);search('');await refresh()
  })
 }
 const current=list.boxes.find(b=>b.id===db.preferenceKey)
 const name=current?.name||db.currentName
 async function run(fn){
  if(busy)return
  setBusy(true);fail('')
  try{await fn()}catch(e){fail(e.message)}finally{setBusy(false)}
 }
 async function refresh(){
  const token=++serial.current
  const result=await action('boxes')
  if(token===serial.current){setList(result);return result}
 }
 useEffect(()=>{
  if(!opened)return
  const sync=()=>refresh().catch(e=>fail(e.message))
  window.addEventListener('focus',sync)
  return()=>window.removeEventListener('focus',sync)
 },[opened])
 function open(rename=false){
  stopClick();setMore(false);search('');setOpen(true);dialog.current.showModal()
  run(async()=>{
   const result=await refresh()
   const b=result?.boxes.find(item=>item.id===db.preferenceKey)
   if(rename&&b?.filename&&dialog.current.open)startRename(b)
  })
 }
 function choose({id}){location.assign(url(id))}
 async function json(save){
  const data=JSON.stringify(await action('exportBox'),null,2)
  if(!save){preview(data);return}
  const a=document.createElement('a')
  a.download=name+'.json'
  a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 const shown=list.boxes.filter(b=>b.name.toLowerCase().includes(query.trim().toLowerCase()))
 return <><button className="boxPick" title={db.currentName} aria-haspopup="dialog" onClick={e=>{
  if(!e.detail||!e.target.closest('span'))return open()
  stopClick()
  if(e.detail===1)clickTimer.current=setTimeout(open,450)
 }} onDoubleClick={e=>{if(e.target.closest('span'))open(true)}}><Database/><span>{db.currentName}</span><ChevronsUpDown/></button>
 {createPortal(<dialog className="boxPanel" aria-labelledby="boxesTitle" ref={dialog} onClose={()=>{back();setDeleting(null);stopClick();cancel();preview('');setOpen(false)}} onKeyDown={e=>{
  e.stopPropagation()
  if(e.key==='Escape'&&trash){e.preventDefault();back()}
  if(e.key==='Escape'&&editing){e.preventDefault();cancel()}
 }}>
 {trash?<section className="boxTrash">
 <div className="boxHeading"><button aria-label="К ящикам" onClick={back}><ArrowLeft/></button>
 <h2 id="boxesTitle">Корзина</h2><button aria-label="Закрыть" onClick={()=>dialog.current.close()}><X/></button></div>
 {restored&&<div className="restoredBox" role="status"><Check/><span>«{restored.name}» восстановлен. Доступ ИИ выключен.</span><a href={url(restored.id)}>Открыть</a></div>}
 <div className="trashRows">{trash.items.map(item=><div key={item.key}>
 <div><b>{item.name}</b><small>{new Date(item.deletedAt).toLocaleString('ru',{dateStyle:'short',timeStyle:'short'})} · {count(item.count)} · {formatSize(item.bytes)}</small></div>
 <button disabled={busy} aria-label={'Восстановить '+item.name} onClick={()=>restore(item.key)}><RotateCcw/>Восстановить</button></div>)}</div>
 {!trash.items.length&&!trash.invalid.length&&!restored&&<p className="trashEmpty"><Trash2/>Корзина пуста</p>}
 {trash.invalid.length>0&&<p>Не удалось прочитать — {trash.invalid.join(', ')}</p>}
 {error&&<p role="alert">{error}</p>}
 </section>:deleting?<DeleteBox box={deleting} version={deleting.version} back={()=>setDeleting(null)}/>:<>
 <div className="boxHeading">{text&&<button aria-label="Назад" onClick={()=>preview('')}><ArrowLeft/></button>}
 <h2 id="boxesTitle">{text?name+'.json':'Ящики'}</h2>
 {!text&&<button className="primary boxNew" disabled={busy} onClick={()=>run(async()=>choose(await action('createBox',{name:'Новый ящик'})))}><Plus/>Новый ящик</button>}
 <button aria-label="Закрыть" onClick={()=>dialog.current.close()}><X/></button></div>
 {text?<textarea aria-label="Содержимое JSON" readOnly value={text} spellCheck={false}/>:<>

 {(list.boxes.length>6||query)&&<label className="boxSearch"><Search/><input placeholder="Найти ящик" value={query} onChange={e=>search(e.target.value)}/></label>}
 <div className="boxLabels"><span>Название <button title="Обновить список" aria-label="Обновить список" onClick={()=>run(refresh)}><RefreshCw/></button></span><span title="Разрешить ИИ читать и изменять ящик через MCP">Доступ ИИ · MCP</span></div>
 <div className="boxList" aria-busy={busy}>{shown.map(b=>{
  const active=b.id===db.preferenceKey
  return <div key={b.id} className={active?'chosen':''}>
   {editing?.id===b.id?<form className="boxRename" onSubmit={save}>
    <input key={b.id} ref={field} aria-label="Имя ящика" defaultValue={editing.name} maxLength={246} required readOnly={busy}/>
    <button type="submit" disabled={busy} aria-label="Сохранить название" title="Сохранить (Enter)"><Check/></button>
    <button type="button" disabled={busy} aria-label="Отменить переименование" title="Отмена (Esc)" onClick={cancel}><X/></button>
   </form>:<a href={url(b.id)} aria-current={active?'page':undefined} title={b.filename||b.name} onClick={e=>select(e,b,active)}
    onKeyDown={e=>{if(e.key==='F2'){e.preventDefault();startRename(b)}}}>
    <span><b title={b.filename?'Переименовать — двойной щелчок или F2':b.name} onDoubleClick={()=>startRename(b)}>{b.name}{active&&<Check aria-label="Открыт"/>}</b><small>{count(b.count)}{b.bytes!=null?' · '+formatSize(b.bytes):''}</small></span>
   </a>}
   <a href={url(b.id)} target="_blank" rel="noopener" aria-label={b.name+' в новой вкладке'} title="В новой вкладке"><ArrowUpRight/></a>
   <button type="button" role="switch" aria-checked={b.mcp} aria-label={'Доступ ИИ через MCP — '+b.name} aria-disabled={busy}
    title={b.mcp?'Отключить доступ ИИ':'Разрешить ИИ читать и изменять ящик'}
    onClick={()=>run(async()=>{await action('permit',{id:b.id,enabled:!b.mcp});await refresh()})}><span><Check/></span></button>
  </div>
 })}{!shown.length&&!busy&&<p>Ящики не найдены</p>}</div>
 {list.invalid.length>0&&<p>Ошибка файла или повторяющийся ID — {list.invalid.join(', ')}</p>}
 <footer>
 <div className="boxActions">
 <button onClick={()=>run(()=>action('openMemory'))}><FolderOpen/>Папка memory</button>
 <button onClick={()=>file.current.click()}><Upload/>Импорт JSON</button>
 <input type="file" accept=".json" hidden ref={file} onChange={e=>{
  const f=e.target.files[0];e.target.value=''
  if(f)run(async()=>{
   if(f.size>24*1024*1024)throw Error('Лимит импорта JSON — 24 МиБ. Большой ящик перенеси файлом .kiponema в memory.')
   let data
   try{data=JSON.parse(await f.text())}catch{throw Error('Не удалось прочитать JSON.')}
   choose(await action('importBox',{data:{...data,name:f.name.replace(/\.json$/i,'')},filename:f.name}))
  })
 }}/>
 <button className="openTrash" onClick={openTrash} disabled={busy}><Trash2/>Корзина</button>
 <button title="Ещё" aria-label="Ещё" className="boxMore" aria-expanded={more} aria-controls="boxOptions" onClick={()=>setMore(!more)}><Ellipsis/></button>
 </div>
 <div className="boxOptions" id="boxOptions" hidden={!more}>
 <strong>{name}</strong><div className="boxActions">
 <button onClick={()=>run(async()=>choose(await action('copyBox',{name:name+' — копия'})))}><Copy/>Копия .kiponema</button>
 <button onClick={()=>run(()=>json(true))}><Download/>Экспорт JSON</button>
 <button onClick={()=>run(()=>json(false))}><FileText/>Как текст</button>
 </div>
 {current?.filename&&<button className="removeBox" disabled={busy} onClick={()=>{stopClick();cancel();setDeleting({...current,version:db.version})}}><Trash2/>Удалить ящик</button>}
 </div></footer></>}
 {error&&<p role="alert">{error}</p>}
 </>}</dialog>,document.body)}</>
}

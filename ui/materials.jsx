import React,{useState,useRef,useEffect} from 'react'
import {createPortal} from 'react-dom'
import {FolderOpen,FolderPlus,ImagePlus,X,Maximize2} from 'lucide-react'

const selected=new URLSearchParams(location.search).get('vault')
export let api='/api/map'+(selected?'?box='+encodeURIComponent(selected):'')
export function pinBox(id){
 api='/api/map?box='+encodeURIComponent(id)
 history.replaceState(null,'','/?vault='+encodeURIComponent(id))
}
export async function action(action,fields={}){
 const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})})
 if(!res.ok)throw Error(await res.text())
 return res.json()
}
function Preview({id,item,remove}){
 const [src,S]=useState(item.data),[error,E]=useState(false),[large,L]=useState(false),[actual,A]=useState(false)
 useEffect(()=>{
  if(item.data)return
  let live=true
  action('picture',{id,hash:item.hash}).then(r=>live&&S(r.data)).catch(()=>live&&E(true))
  return()=>{live=false}
 },[id,item.hash])
 useEffect(()=>{
  if(!large)return
  const key=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();L(false)}}
  window.addEventListener('keydown',key,true)
  return()=>window.removeEventListener('keydown',key,true)
 },[large])
 return <div className="shot">
 <button title={item.name} disabled={error||!src} onClick={()=>{A(false);L(true)}}>{error?'Снимок недоступен':src?<><img src={src} alt={item.name} onError={()=>E(true)}/><Maximize2/></>:'Загрузка…'}</button>
 {remove&&<button title="Открепить снимок" onClick={remove}><X/></button>}
 {large&&createPortal(<div role="dialog" aria-label={item.name} className="photoView" onClick={()=>L(false)}>
 <div><span>{item.name}</span><button onClick={e=>{e.stopPropagation();A(!actual)}}>{actual?'Вписать':'1:1'}</button><button autoFocus title="Закрыть"><X/></button></div>
 <section><img className={actual?'actual':''} src={src} alt={item.name} onClick={e=>{e.stopPropagation();A(!actual)}}/></section></div>,document.body)}
 </div>
}
const read=file=>new Promise((ok,fail)=>{
 const reader=new FileReader()
 reader.onload=()=>ok({name:file.name||'Снимок',data:reader.result})
 reader.onerror=()=>fail(Error('Не удалось прочитать снимок.'))
 reader.readAsDataURL(file)
})
export function Materials({n,field,pending}){
 const {pictures=[],folders=[]}=n
 const paths=field?folders:n.localPaths||folders
 const [error,E]=useState(''),[manual,M]=useState(false),[path,P]=useState('')
 const input=useRef(),loading=useRef(false)
 async function add(files){
  if(loading.current)return
  E('')
  const images=Array.from(files)
  if(images.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)))return E('Выбери PNG, JPEG или WebP.')
  if(pictures.length+images.length>32||images.reduce((s,f)=>s+f.size,0)+pictures.reduce((s,i)=>s+(i.data?.length||0)*.75,0)>16*1024*1024)return E('До 32 снимков на запись и 16 МБ за одно сохранение.')
  loading.current=true;pending(true)
  try{field('pictures',[...pictures,...await Promise.all(images.map(read))])}catch(e){E(e.message)}
  finally{loading.current=false;pending(false)}
 }
 useEffect(()=>{
  if(!field)return
  const paste=e=>{if(e.clipboardData.files.length){e.preventDefault();add(e.clipboardData.files)}}
  window.addEventListener('paste',paste)
  return()=>window.removeEventListener('paste',paste)
 })
 function attach(value){
  if(!value)return
  field('folders',[...new Set([...folders,value.trim().replace(/^"|"$/g,'')])]);M(false);P('');E('')
 }
 if(!field&&!paths.length&&!pictures.length)return null
 return <div className="materials" onDragOver={e=>field&&e.preventDefault()} onDrop={e=>{if(field){e.preventDefault();add(e.dataTransfer.files)}}}>
 {field&&<div className="attachRow">
 <input ref={input} hidden type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{add(e.target.files);e.target.value=''}}/>
 <button title="Вставь из буфера или перетащи снимок" onClick={()=>input.current.click()}><ImagePlus/>Снимок <small>Ctrl + V</small></button>
 <button onClick={async()=>{try{attach((await action('chooseFolder')).folder)}catch{M(true)}}}><FolderPlus/>Папка</button>
 <button onClick={()=>M(!manual)}>Вставить путь</button></div>}
 {manual&&<div className="row"><input autoFocus placeholder="Полный путь к папке" value={path} onChange={e=>P(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')attach(path)}}/><button onClick={()=>attach(path)}>Добавить</button></div>}
 {pictures.length>0&&<div className="shots">{pictures.map((item,i)=><Preview key={item.hash||i+item.name} id={n.id} item={item} remove={field?()=>field('pictures',pictures.filter((_,j)=>j!==i)):null}/>)}</div>}
 {paths.map(p=><button className="folderLink" key={p} title={field?'Открепить '+p:'Открыть папку · '+p} onClick={async()=>{
  if(field)return field('folders',folders.filter(f=>f!==p))
  E('');try{await action('openFolder',{id:n.id,path:p})}catch(e){E(e.message)}
 }}><FolderOpen/><span><b>{p.split(/[\\/]/).filter(Boolean).at(-1)||p}</b><small>{p}</small></span>{field&&<X/>}</button>)}
 {error&&<small role="alert">{error}</small>}
 </div>
}

import React,{useEffect,useRef,useState} from 'react'
import {action} from './materials'

const duration=5000
export default function DeleteBox({box,version,back}){
 const hold=useRef(null),button=useRef(),cancelButton=useRef()
 const [seconds,time]=useState(null),[error,fail]=useState(''),[saving,save]=useState(false)
 function reset(){
  const h=hold.current
  if(!h)return
  hold.current=null
  cancelAnimationFrame(h.frame)
  button.current?.style.removeProperty('--progress')
  time(null)
 }
 useEffect(()=>{
  cancelButton.current.focus()
  const dialog=button.current.closest('dialog')
  function escape(e){e.preventDefault();reset();if(!hold.current?.done)back()}
  function interrupt(){if(!hold.current?.done)reset()}
  dialog.addEventListener('cancel',escape)
  window.addEventListener('blur',interrupt)
  document.addEventListener('visibilitychange',interrupt)
  return ()=>{
   dialog.removeEventListener('cancel',escape)
   window.removeEventListener('blur',interrupt)
   document.removeEventListener('visibilitychange',interrupt)
   cancelAnimationFrame(hold.current?.frame)
   hold.current=null
  }
 },[])
 async function start(key){
  if(hold.current||saving)return
  const h={key}
  hold.current=h
  fail('');time(5)
  try{
   const {token}=await action('beginDeleteBox',{filename:box.filename,version})
   if(hold.current!==h)return
   h.token=token
   h.start=performance.now()
   h.frame=requestAnimationFrame(tick)
  }catch(e){
   if(hold.current===h){reset();fail(e.message==='Материал не найден.'?'Перезапусти Кипонему через значок в трее.':e.message)}
  }
 }
 function tick(){
  const h=hold.current
  if(!h||h.done)return
  const elapsed=performance.now()-h.start
  button.current.style.setProperty('--progress',Math.min(1,elapsed/duration))
  time(Math.max(0,Math.ceil((duration-elapsed)/1000)))
  if(elapsed<duration){h.frame=requestAnimationFrame(tick);return}
  h.done=true;save(true)
  action('finishDeleteBox',{token:h.token}).then(({id})=>location.replace('/?vault='+encodeURIComponent(id)))
   .catch(e=>{reset();save(false);fail(e.message)})
 }
 function stop(key){
  if(hold.current?.key===key&&!hold.current.done)reset()
 }
 const release=e=>stop(e.pointerId)
 const label=saving?'Перемещаю…':seconds===null?'Удерживать 5 с':'Удалить · '+seconds+' с'
 return <section className="deleteBox">
  <h2 id="boxesTitle">Переместить «{box.name}» в корзину?</h2>
  {error&&<p role="alert">{error}</p>}
  <div>
   <button ref={cancelButton} disabled={saving} onClick={()=>{reset();back()}}>Отмена</button>
   <button ref={button} className="holdDelete" data-label={label} aria-label="Удерживать 5 секунд для удаления"
    onPointerDown={e=>{
     if(!e.isPrimary||e.button!==0||hold.current)return
     e.currentTarget.setPointerCapture(e.pointerId);start(e.pointerId)
    }}
    onPointerMove={e=>{
     const r=e.currentTarget.getBoundingClientRect()
     if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)release(e)
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    onContextMenu={e=>e.preventDefault()}
    onBlur={()=>{if(!hold.current?.done)reset()}}
    onKeyDown={e=>{
     if(['Space','Enter'].includes(e.code)){e.preventDefault();if(!e.repeat)start(e.code)}
    }} onKeyUp={e=>stop(e.code)}>
    <span>{label}</span>
   </button>
  </div>
 </section>
}

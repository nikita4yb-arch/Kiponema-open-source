import {useEffect,useMemo,useState} from 'react'
import {flushSync} from 'react-dom'
let active
export const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
export function motion(fn){
 if(!document.startViewTransition||reduced())return fn()
 active?.skipTransition()
 const transition=document.startViewTransition(()=>flushSync(fn))
 active=transition
 transition.finished.finally(()=>{if(active===transition)active=null})
}

// Wait for the pointer to settle. A fast sweep never changes React state.
export function hoverIntent(publish,delay=280){
 let timer,shown=null,pending=null,x=0,y=0
 function cancel(){clearTimeout(timer);pending=null}
 function show(id){
  cancel()
  if(id!==shown){shown=id;publish(id)}
 }
 function track(id,e){
  if(id==null||e.buttons||e.pointerType==='touch')return show(null)
  if(shown===id)return
  if(pending===id&&(x-e.clientX)**2+(y-e.clientY)**2<=16)return
  show(null)
  x=e.clientX;y=e.clientY;pending=id
  timer=setTimeout(()=>show(id),delay)
 }
 return {track,show,clear:()=>show(null),cancel}
}
export function useHoverIntent(){
 const [active,set]=useState(null)
 const intent=useMemo(()=>hoverIntent(set),[])
 useEffect(()=>{
  window.addEventListener('blur',intent.clear)
  return ()=>{window.removeEventListener('blur',intent.clear);intent.cancel()}
 },[intent])
 return [active,intent]
}

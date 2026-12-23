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

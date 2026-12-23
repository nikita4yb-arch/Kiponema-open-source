import {GPU,graphScene,pickEdge} from './gpu'
import {Glyph} from './local'
import {motion,reduced} from './motion'
import React, {useState, useMemo, useRef, useEffect} from 'react'
import {Sprout,Lightbulb,FlaskConical,CodeXml,Palette,Flower2,Book,Plus,Minus,Scan,SlidersHorizontal,Maximize2,Minimize2,ChevronLeft,X,Check,Network,Focus,ArrowUpRight,Move,Link2,ArrowRight} from 'lucide-react'
const order=['Кипонема','Дизайн','Разработка','Идеи','Исследования']
const hues=['#36775a','#ba6d55','#5e85a5','#c09238','#8d77a9','#549c94','#978052','#a65c76']
const symbols=[Sprout,Palette,CodeXml,Lightbulb,FlaskConical,Flower2,Book]
export function rank(a){let i=order.indexOf(a);return i>=0?i:[...a].reduce((s,c)=>(s*31+c.charCodeAt(0))>>>0,0)%hues.length}
export const hue=a=>{const i=rank(a);return 'var(--area-'+i+', '+hues[i]+')'}
export function Mark({a,...props}){const Icon=symbols[rank(a)]||Book;return <Glyph a={a} fallback={Icon} {...props}/>}
export const plural=(n,one,few,many)=>n+' '+([11,12,13,14].includes(n%100)?many:n%10===1?one:[2,3,4].includes(n%10)?few:many)
export const count=n=>plural(n,'знание','знания','знаний')
export const links=n=>plural(n,'связь','связи','связей')
export function indexOf(db){
 const by=new Map(db.nodes.map(n=>[n.id,n]))
 const incoming=new Map(db.nodes.map(n=>[n.id,[]]))
 const degree=new Map()
 const edges=[]
 for(const n of db.nodes)for(const id of n.links)if(by.has(id)){incoming.get(id).push(n);edges.push([n,by.get(id)])}
 for(const n of db.nodes)degree.set(n.id,new Set([...n.links,...incoming.get(n.id).map(x=>x.id)]).size)
 const areas=[...db.areas].sort((a,b)=>rank(a)-rank(b))
 if(db.nodes.some(n=>!n.area))areas.push('')
 const members=new Map(areas.map(a=>[a,[]]))
 for(const n of db.nodes)for(const a of new Set([n.area,...n.extraAreas||[]]))members.get(a)?.push(n)
 const groups=areas.map(a=>({a,items:members.get(a).sort((x,y)=>degree.get(y.id)-degree.get(x.id))}))
 return {by,incoming,degree,edges,groups,areas:db.areas,areaInfo:db.areaInfo}
}
function useSize(ref){
 const [size,set]=useState([980,680])
 useEffect(()=>{const ro=new ResizeObserver(([e])=>set([Math.max(1,e.contentRect.width),Math.max(1,e.contentRect.height)]));ro.observe(ref.current);return()=>ro.disconnect()},[])
 return size
}
const phi=Math.PI*(3-Math.sqrt(5))
let kernel
export function installLayout(exports){kernel=exports}
function solve(pts,hubs,idx,focus,gap,w,h){
 if(!kernel||pts.length+hubs.length>8192)return false
 const xy=new Float64Array(kernel.memory.buffer,kernel.points(),5*(pts.length+hubs.length))
 const edges=new Int32Array(kernel.memory.buffer,kernel.edges(),131072)
 const ids=new Map(),groups=new Map(hubs.map((p,i)=>[p,i]))
 let cursor=0
 for(const p of [...pts,...hubs]){
  ids.set(p.id,cursor/5)
  xy[cursor++]=p.x;xy[cursor++]=p.y;xy[cursor++]=p.r
  xy[cursor++]=groups.get(p.hub)??0;xy[cursor++]=p.i||0
 }
 let count=0
 if(!focus&&pts.length<220)for(const [a,b] of idx.edges){
  const i=ids.get(a.id),j=ids.get(b.id)
  if(i===undefined||j===undefined)continue
  if(count>=edges.length)return false
  edges[count++]=i;edges[count++]=j
 }
 kernel.layout(pts.length,hubs.length,count/2,w,h,+!!focus,gap)
 pts.forEach((p,i)=>{p.x=xy[i*5];p.y=xy[i*5+1]})
 return true
}
// Pack groups as soft disks. Strong connections pull their centers together.
// Positions are deterministic so an unchanged graph does not jump on refresh.
function islands(groups,idx,w,h){
 const count=groups.length
 const cell=Math.sqrt(w*h/count),base=Math.min(18,cell*.115)
 const centers=groups.map(({a,items},i)=>{
  const t=i*phi+.24,d=.44*Math.sqrt((i+.2)/count)
  const size=Math.sqrt(items.filter(n=>n.area===a).length)
  return {a,x:w*d*Math.cos(t),y:h*d*Math.sin(t),radius:base*(1.85+.52*size),size}
 })
 const by=new Map(centers.map((p,i)=>[p.a,i])),weights=new Map()
 for(const [a,b] of idx.edges){
  const i=by.get(a.area),j=by.get(b.area)
  if(i===j||i==null||j==null)continue
  const key=Math.min(i,j)*count+Math.max(i,j)
  weights.set(key,(weights.get(key)||0)+1)
 }
 const edges=Array.from(weights,([k,n])=>[centers[Math.floor(k/count)],centers[k%count],Math.log1p(n)])
 for(let pass=0;pass<(count>350?0:72);pass++){
  const cooling=Math.max(0,1-pass/58)
  for(const [a,b,weight] of edges){
   const f=.009*cooling*weight,dx=(a.x-b.x)*f,dy=(a.y-b.y)*f
   a.x-=dx;a.y-=dy;b.x+=dx;b.y+=dy
  }
  for(let i=0;i<count;i++){
   const a=centers[i]
   a.x*=1-.022*cooling*h/w;a.y*=1-.022*cooling*w/h
   for(let j=0;j<i;j++){
    const b=centers[j],dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy)||1
    const separation=(a.radius+b.radius)*1.09
    if(d>=separation)continue
    const f=.49*(separation/d-1)
    a.x+=f*dx;a.y+=f*dy;b.x-=f*dx;b.y-=f*dy
   }
  }
 }
 const span=k=>[Math.min(...centers.map(p=>p[k]-p.radius)),Math.max(...centers.map(p=>p[k]+p.radius))]
 const [l,r]=span('x'),[t,b]=span('y')
 const sx=w*.96/(r-l),sy=h*.94/(b-t),scale=Math.min(sx,sy)
 return centers.map(p=>({x:w/2+(p.x-(l+r)/2)*sx,y:h/2+(p.y-(t+b)/2)*sy,
  r:base*scale*1.07,radius:p.radius*scale}))
}
export function boundCamera([x,y,z],w,h){
 const limit=(n,size)=>{
  const room=size*(.075+Math.max(0,z-1)*.47)
  return Math.max(-room,Math.min(room,n))
 }
 return [limit(x,w),limit(y,h),z]
}
export function arrange(idx,area,focus,w,h){
 const groups=idx.groups.filter(g=>g.items.length||g.a===area)
 const pts=[],hubs=[],paths=[]
 const point=(n,x,y,i,rad)=>({n,x,y,i,id:n.id,r:rad,c:hue(n.area),name:n.title})
 if(focus){
  const n=idx.by.get(focus)
  const connected=[...new Set([...idx.incoming.get(focus),...n.links.map(id=>idx.by.get(id))])]
  pts.push(point(n,w/2,h/2,0,23))
  connected.forEach((e,i)=>{
   const angle=i*2*Math.PI/connected.length-Math.PI/2
   const mult=connected.length>12&&i%2?.62:1
   pts.push(point(e,w/2+Math.cos(angle)*w*.36*mult,h/2+Math.sin(angle)*h*.34*mult,i+1,9))
  })
 }else{
  const shown=area===null?groups:groups.filter(g=>g.a===area)
  const atlas=shown.length>8
  if(atlas){
   const order=new Map(idx.areas.map((a,i)=>[a,i]))
   shown.sort((a,b)=>b.items.length-a.items.length||order.get(a.a)-order.get(b.a))
  }
  const packed=shown.length>1?islands(shown,idx,w,h):null
  shown.forEach(({a,items},j)=>{
   const simple=shown.length===1
   const center=packed?.[j]
   const x=center?.x??w/2,y=center?.y??h*.48
   const r=simple?Math.max(17,Math.min(36,Math.min(w,h)*.051)):atlas?Math.max(6,Math.min(18,center.r)):Math.min(27,center.r*1.35)
   const hub={x,y,a,c:hue(a),id:'@'+a,r,name:a||'Без области',size:items.length}
   hubs.push(hub)
   const rx=simple?w*.39:center.radius
   const ry=simple?h*.38:center.radius
   const primary=simple?items:items.filter(n=>n.area===a)
   primary.forEach((n,i)=>{
    const t=(i*phi+j*1.22+.42)
    const d=simple&&primary.length>10?Math.sqrt(.09+.91*(i+.5)/primary.length):.34+.67*Math.sqrt(((i*0.41173+.24+j*.13)%1))
    const angle=simple?t:t+.11*Math.sin(t*15)
    const rad=Math.min(12,4+Math.sqrt(idx.degree.get(n.id))*1.85)*(simple?1.2:1)
    const p=point(n,x+Math.cos(angle)*rx*d,y+Math.sin(angle)*ry*d,i,rad)
    if(atlas){
     const theta=t+.085*Math.sin(i*3.1+j)
     const inner=r+10,outer=Math.max(inner+4,center.radius*.97)
     const distance=Math.sqrt(inner*inner+(outer*outer-inner*inner)*(i+.55)/primary.length)
     p.x=x+Math.cos(theta)*distance
     p.y=y+Math.sin(theta)*distance
     p.r=Math.max(1.65,Math.min(4.3,r*.215))*Math.min(1.35,rad/7)
    }
    p.hub=hub;pts.push(p)
   })
  })
 }
 // Separate circles, reserving a rectangle beneath each area for the heading.
 const points=new Map(pts.map(p=>[p.id,p]))
 if(!solve(pts,hubs,idx,focus,hubs.length>8?4:area===null&&!focus?16:30,w,h)&&hubs.length<=8){
 const steps=pts.length>300?6:pts.length>150?10:22
 for(let step=0;step<steps&&pts.length<750;step++){
  for(let i=focus?1:0;i<pts.length;i++){
   const p=pts[i]
   for(const target of hubs){
    const dx=p.x-target.x,dy=p.y-target.y
    const mx=Math.abs(dx),my=Math.abs(dy)
    if(mx<target.r+22&&my<target.r+24||mx<82&&dy>0&&dy<target.r+48){
     const angle=Math.atan2(dy,dx)
     p.x+=Math.cos(angle)*4;p.y+=Math.sin(angle)*5
    }
   }
   for(let k=0;k<i;k++){
    const q=pts[k],dx=p.x-q.x,dy=p.y-q.y,limit=p.r+q.r+(area===null&&!focus?16:30)
    if(dx*dx+dy*dy>=limit*limit)continue
    const d=Math.sqrt(dx*dx+dy*dy)||1
    const push=(limit-d)*.48/d
    p.x+=dx*push;p.y+=dy*push
    if(!focus||k){q.x-=dx*push;q.y-=dy*push}
   }

  }
 }
 // Minimise local edge length without disturbing already separated positions.
 if(!focus&&pts.length<220){
  const near=new Map(pts.map(p=>[p,[]]))
  for(const [a,b] of idx.edges){
   const p=points.get(a.id),q=points.get(b.id)
   if(p&&q){near.get(p).push(q);near.get(q).push(p)}
  }
  function cost(p,at,except){
   let total=0
   for(const q of near.get(p)){
    if(q===except)continue
    const d=Math.sqrt((at.x-q.x)**2+(at.y-q.y)**2)
    total+=d*(q.hub===p.hub?1:.47)
   }
   return total+(p.i<4?.42:0)*Math.hypot(at.x-p.hub.x,at.y-p.hub.y)
  }
  for(let pass=0;pass<(pts.length>120?2:4);pass++){
   let change=false
   for(let j=0;j<pts.length;j++)for(let k=j+1;k<pts.length;k++){
    const a=pts[j],b=pts[k]
    if(a.hub!==b.hub)continue
    if(cost(a,b,b)+cost(b,a,a)+2<cost(a,a,b)+cost(b,b,a)){
     const x=a.x,y=a.y;a.x=b.x;a.y=b.y;b.x=x;b.y=y;change=true
    }
   }
   if(!change)break
  }
 }
 }
 // Fit once after relaxation. Clipping each point separately creates straight walls.
 const factor=pts.reduce((k,p)=>Math.min(k,Math.max(1,w/2-14)/(Math.abs(p.x-w/2)+p.r),Math.max(1,h/2-14)/(Math.abs(p.y-h/2)+p.r)),1)
 if(factor<1)for(const p of [...pts,...hubs]){
  p.x=w/2+(p.x-w/2)*factor;p.y=h/2+(p.y-h/2)*factor;p.r*=Math.sqrt(factor)
 }
 for(const [a,b] of idx.edges)if(points.has(a.id)&&points.has(b.id))paths.push([points.get(a.id),points.get(b.id)])
 for(const p of pts)if(p.hub&&(p.i<4||!idx.degree.get(p.id)))paths.push([p.hub,p])
 return {pts,hubs,paths,linkCount:paths.filter(([p,q])=>p.n&&q.n).length}
}
function crop(s,n){return s.length>n?s.slice(0,n-1)+'…':s}
const widths=new Map()
let measure
if(typeof document!=='undefined')document.fonts?.addEventListener('loadingdone',()=>widths.clear())
function labelWidth(label){
 if(!widths.has(label)){
  if(widths.size>=2000)widths.clear()
  if(!measure&&typeof document!=='undefined'){
   measure=document.createElement('span')
   measure.style.cssText='position:fixed;visibility:hidden;white-space:pre;font:500 14px Golos;top:0;left:0;pointer-events:none;contain:layout'
   document.body.append(measure)
  }
  if(measure)measure.textContent=label
  widths.set(label,(measure?measure.getBoundingClientRect().width:label.length*8)+14)
 }
 return widths.get(label)
}
export function labelsFor(points,hubs,w,h,level,hover,all,active=new Set()){
 const boxes=[],out=[]
 const add=(x,y,width,height)=>boxes.push([x-width/2,y-height/2,x+width/2,y+height/2])
 for(const p of [...points,...hubs])add(p.x,p.y,p.r*2+6,p.r*2+6)
 for(const p of hubs)add(p.x,p.y+p.r+20,Math.min(22,p.name.length)*13+26,40)
 const priority=p=>p.id===hover?-2:active.has(p.id)?-1:p.i
 const order=[...points].sort((a,b)=>priority(a)-priority(b))
 for(const p of order){
  if(!all&&!active.has(p.id)&&(hubs.length>1?p.i>=level:out.length>=level))continue
  if(p.x<0||p.x>w||p.y<0||p.y>h)continue
  const label=crop(p.name,p.id===hover||points.length<36?25:17)
  const width=labelWidth(label)
  const gap=p.r+width/2+5
  for(const [x,y] of [[p.x,p.y+p.r+17],[p.x,p.y-p.r-17],[p.x+gap,p.y],[p.x-gap,p.y]]){
   if(x<width/2||x>w-width/2||y<14||y>h-14)continue
   if(boxes.some(([l,t,r,b])=>x+width/2>l&&x-width/2<r&&y+12>t&&y-12<b))continue
   out.push({x,y,label,p,width});add(x,y,width,25);break
  }
 }
 return out
}
const EdgeLayer=React.memo(function EdgeLayer({paths,hover,edge,linking,moved,plotRef,w,h,showEdge}){
 const dense=paths.length>100
 return <>{paths.map(([a,b],i)=>{
 const p=a,q=b,cross=p.c!==q.c
 const bend=dense ? .045 : .095
 const activeLine=hover===p.id||hover===q.id||edge?.a===p.id&&edge?.b===q.id
 const route='M'+p.x+' '+p.y+' Q'+((p.x+q.x)/2+(q.y-p.y)*bend)+' '+((p.y+q.y)/2+(p.x-q.x)*bend)+' '+q.x+' '+q.y
 return <g className="edgePair" key={i}>{!linking&&p.n&&<path vectorEffect="non-scaling-stroke" className="hitline" d={route} fill="none" stroke="transparent" strokeWidth={dense?8:13} onClick={e=>{
  if(moved.current)return
  const rect=plotRef.current.getBoundingClientRect()
  showEdge({a:p.id,b:q.id,x:Math.max(6,Math.min(w-292,e.clientX-rect.left-135)),y:Math.max(4,Math.min(h-160,e.clientY-rect.top+8))})
 }}><title>{p.name+' → '+q.name}</title></path>}
 <path vectorEffect="non-scaling-stroke" className="edge" pointerEvents="none" d={route} stroke={cross?'var(--cross-edge,#7e9281)':p.c} fill="none" opacity={activeLine ? .96 : (hover||edge) ? .06 : dense ? .19 : cross ? .43 : .36} strokeWidth={activeLine?2.5:cross?1.5:1.2} strokeDasharray={a.n?'':'3 4'}/></g>})}</>
})
export default function Graph({overview,readOnly,idx,area,setArea,focus,setFocus,open,full,setFull,connect,initialLink,onCancelLink}){
 const ref=useRef(),drag=useRef(null),moved=useRef(false)
 const [w,h]=useSize(ref)
 const [cam,C]=useState([0,0,1]),[hover,H]=useState(null),[menu,M]=useState(false),[all,A]=useState(false),[lines,B]=useState(true)
 const [dx,dy,z]=cam
 const frame=useRef(0),goal=useRef([0,0,1]),live=useRef([0,0,1])
 const [linking,linkMode]=useState(!!initialLink),[from,source]=useState(initialLink||null),[pointer,move]=useState(null)
 const wire=useRef(null)
 const [edge,showEdge]=useState(null)
 useEffect(()=>{if(initialLink){source(initialLink);linkMode(true);showEdge(null)}},[initialLink])
 useEffect(()=>{if(!edge)return;const close=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();showEdge(null)}};window.addEventListener('keydown',close,true);return()=>window.removeEventListener('keydown',close,true)},[edge])
 function stopLink(){linkMode(false);source(null);wire.current=null;move(null);onCancelLink()}
 function complete(id){if(from===id){source(null);return}connect(from,id);stopLink()}
 useEffect(()=>{const key=e=>{if(e.key==='Escape'&&linking){e.stopImmediatePropagation();stopLink()}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)},[linking])
 useEffect(()=>()=>cancelAnimationFrame(frame.current),[])
 useEffect(()=>{pan(live.current)},[w,h])
 function pan(next){next=boundCamera(next,w,h);cancelAnimationFrame(frame.current);live.current=goal.current=next;C(next)}
 function glide(next){showEdge(null);next=boundCamera(next,w,h);
  if(reduced())return pan(next)
  cancelAnimationFrame(frame.current)
  goal.current=next
  const start=live.current,t0=performance.now()
  const tick=now=>{
   const t=Math.min(1,Math.max(0,(now-t0)/270))
   const ease=1-Math.pow(1-t,3.5)
   const value=start.map((v,i)=>v+(next[i]-v)*ease)
   live.current=value;C(value)
   if(t<1)frame.current=requestAnimationFrame(tick)
  }
  frame.current=requestAnimationFrame(tick)
 }
 const fit=()=>glide([0,0,1])
 function zoom(f,x=w/2,y=h/2){
  const [a,b,k]=goal.current,g=Math.min(5,Math.max(.78,k*f))
  glide([x-w/2+(a-x+w/2)*g/k,y-h/2+(b-y+h/2)*g/k,g])
 }
 const layout=useMemo(()=>arrange(idx,area,focus,w,h),[idx,area,focus,w,h])
 const {hubs,pts}=useMemo(()=>{
  const transform=p=>({...p,x:w/2+(p.x-w/2)*z+dx,y:h/2+(p.y-h/2)*z+dy,r:p.r*Math.min(1.25,Math.sqrt(z))})
  return {hubs:layout.hubs.map(transform),pts:layout.pts.map(transform)}
 },[layout,w,h,z,dx,dy])
 const names=useMemo(()=>{
  const result=new Map(),boxes=[]
  if(hubs.length<=8)return result
  const sorted=[...hubs].sort((a,b)=>Number(b.id===hover)-Number(a.id===hover)||b.size-a.size)
  const limit=all||z>1.55?hubs.length:Math.max(3,Math.floor(w*h*z*z/97000))
  for(const p of sorted){
   if(result.size>=limit)break
   const name=crop(p.name,p.id===hover?38:z>1.5?24:18)
   const x=p.x,y=p.y+p.r+17,d=labelWidth(name)/2
   if(p.id!==hover&&(x-d<0||x+d>w||y>h-10||y<10||
    boxes.some(q=>Math.abs(q.x-x)<q.d+d&&Math.abs(q.y-y)<24)||
    hubs.some(q=>q!==p&&Math.abs(x-q.x)<q.r+d&&Math.abs(y-q.y)<q.r+14)))continue
   boxes.push({x,y,d});result.set(p.id,name)
  }
  return result
 },[hubs,w,h,z,hover,all])
 const active=useMemo(()=>{
  const nodes=new Set([hover])
  if(hover)for(const [p,q] of layout.paths){if(p.id===hover)nodes.add(q.id);if(q.id===hover)nodes.add(p.id)}
  return nodes
 },[hover,layout])
 const labels=useMemo(()=>{
  if(hubs.length>8&&z<1.65&&!all&&!hover)return []
  const budget=Math.max(3,Math.floor(w*h*z*z/(hubs.length>1?165000:37500)))
  return labelsFor(pts,hubs,w,h,budget,hover,all||pts.length<=10,active)
 },[pts,hubs,w,h,z,hover,all,active])
 function pick(p){
  if(moved.current)return
  H(null);M(false)
  if(linking){if(p.n){if(from)complete(p.id);else source(p.id)}return}
  if(p.n)open(p.n.id);else motion(()=>setArea(area===null?p.a:null))
 }
 function events(p){return {onPointerDown:e=>{
  if(readOnly||!p.n||(!linking&&!e.shiftKey))return
  e.stopPropagation()
  moved.current=false
  wire.current={id:p.id,x:e.clientX,y:e.clientY}
  if(!linking)linkMode(true)
 },onPointerEnter:()=>{if(!drag.current)H(p.id)},onPointerLeave:()=>H(null),onClick:()=>pick(p)}}
 const aim=pointer?.to
 const scene=useMemo(()=>graphScene(layout,lines,hover,edge,active,linking,new Set([from,aim])),[layout,lines,hover,edge,active,linking,from,aim])
 function gpuHit(e,click=false){
  const rect=ref.current.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top
  let p,best=Infinity
  for(const n of pts){
   const d=(n.x-x)**2+(n.y-y)**2
   if(d<best&&d<=Math.max(8,n.r+3)**2){p=n;best=d}
  }
  if(p||!click||!lines||linking||moved.current)return p
  const pair=pickEdge(layout.paths,(x-w/2-dx)/z+w/2,(y-h/2-dy)/z+h/2,z)
  if(pair)showEdge({a:pair[0].id,b:pair[1].id,x:Math.max(6,Math.min(w-292,x-135)),y:Math.max(4,Math.min(h-160,y+8))})
 }
 const highlighted=pts.find(p=>p.id===hover)
 const origin=pts.find(p=>p.id===from)
 function target(e){
  const box=ref.current.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top
  const entry=pts.find(p=>p.id!==wire.current?.id&&Math.hypot(p.x-x,p.y-y)<p.r+15)||labels.find(l=>Math.abs(l.y-y)<14&&Math.abs(l.x-x)<l.width/2)?.p
  return {x,y,to:entry?.id}
 }
 const center=idx.by.get(focus)
 const desc=Array.isArray(idx.areaInfo)&&area&&idx.areaInfo[idx.areas.indexOf(area)]
 const neighbors=desc?idx.areaInfo.map((c,i)=>({...c,label:idx.areas[i]})).filter(c=>desc.parentIds.includes(c.id)||desc.relatedClusterIds.includes(c.id)||c.parentIds.includes(desc.id)||c.relatedClusterIds.includes(desc.id)):[]
 return <div className="graphBox">
 <div className="maphead"><div>{(center||area!==null)&&<button className="back" onClick={()=>motion(()=>{setFocus(null);setArea(null)})}><ChevronLeft/>Вся карта</button>}
 <h1>{center?center.title:area!==null?area||'Без области':'Карта знаний'}</h1>
 <div className="metric">{count(pts.length)}<i/>{links(layout.linkCount)}{area===null&&!focus&&<><i/>{plural(idx.areas.length,'область','области','областей')}</>}</div></div>
 <div className="maptools">{overview&&<button className="plain" onClick={overview}>Области</button>}{!readOnly&&<button className={linking?"primary":"plain"} aria-pressed={linking} title="Связать заметки · Shift + перетаскивание" onClick={()=>{showEdge(null);if(linking)stopLink();else linkMode(true);M(false)}}><Link2/><span>Связать</span></button>}<button className="plain" title="Настроить вид" onClick={()=>{showEdge(null);M(!menu)}}><SlidersHorizontal/><span>Вид карты</span></button><button className="plain" title={full?'Показать панели':'Во весь экран'} onClick={()=>motion(()=>setFull(!full))}>{full?<Minimize2/>:<Maximize2/>}</button>
 {menu&&<div className="popover"><button onClick={()=>motion(()=>A(!all))}>Больше подписей{all&&<Check/>}</button><button onClick={()=>motion(()=>B(!lines))}>Линии связей{lines&&<Check/>}</button><button onClick={()=>{fit();M(false);A(false);B(true)}}>Сбросить вид</button></div>}</div></div>
 {desc&&<details className="topic"><summary>Об области{neighbors.length?' · Связанные области ('+neighbors.length+')':''}</summary><p>{desc.coreIdea}</p>{neighbors.map(c=><button key={c.id} onClick={()=>setArea(c.label)}>{c.label}<ArrowUpRight/></button>)}</details>}
 <div className={linking?"plot linking":"plot"} ref={ref} onWheel={e=>{const box=ref.current.getBoundingClientRect();zoom(e.deltaY>0?.89:1/.89,e.clientX-box.left,e.clientY-box.top)}}
 onClick={e=>{if(e.target!==e.currentTarget)return;const p=gpuHit(e,true);if(p)pick(p)}}
 onPointerDown={e=>{if(e.target===e.currentTarget&&(linking||e.shiftKey)&&!readOnly){const p=gpuHit(e);if(p){events(p).onPointerDown(e);return}}
 wire.current=null;showEdge(null);pan(cam);drag.current=[e.clientX,e.clientY,dx,dy];moved.current=false;M(false)}}
 onPointerMove={e=>{
 if(!drag.current&&!wire.current&&e.target===e.currentTarget&&ref.current.querySelector("canvas")){
  const id=gpuHit(e)?.id??null
  if(id!==hover)H(id)
  e.currentTarget.style.cursor=linking?'crosshair':id?'pointer':''
 }
 if(wire.current&&e.buttons){
  const anchor=wire.current
  if(Math.hypot(e.clientX-anchor.x,e.clientY-anchor.y)>5){
    e.currentTarget.setPointerCapture(e.pointerId)
    source(anchor.id);moved.current=true;move(target(e))
  }
  return
 }
 if(linking&&from&&!drag.current)move(target(e))
 if(!drag.current)return;const [x,y,a,b]=drag.current;if(Math.hypot(e.clientX-x,e.clientY-y)>4){e.currentTarget.setPointerCapture(e.pointerId);moved.current=true;H(null);pan([a+e.clientX-x,b+e.clientY-y,z])}}}
 onPointerUp={e=>{
  if(wire.current&&moved.current){
   const id=target(e).to
   if(id&&id!==wire.current.id){connect(wire.current.id,id);stopLink()}
  }
  wire.current=null;drag.current=null
 }} onPointerCancel={()=>{wire.current=null;drag.current=null;move(null)}} onPointerLeave={()=>{H(null);if(!wire.current)move(null)}}>
 <GPU width={w} height={h} scene={scene} cam={cam} fallback={()=>(
 <svg width={w} height={h} className="plotSvg svgFallback">
 <defs>{hubs.map((p,i)=><radialGradient key={p.id} id={'wash'+i}><stop stopColor={p.c} stopOpacity=".14"/><stop offset="1" stopColor={p.c} stopOpacity="0"/></radialGradient>)}</defs>
 {hubs.map((p,i)=><ellipse key={p.id} cx={p.x} cy={p.y} rx={w*(area!==null?.48:.25)*z} ry={h*.34*z} fill={'url(#wash'+i+')'}/>)}
 {lines&&<g transform={'translate('+(w/2*(1-z)+dx)+' '+(h/2*(1-z)+dy)+') scale('+z+')'}>
  <EdgeLayer paths={layout.paths} hover={hover} edge={edge} linking={linking} moved={moved} plotRef={ref} w={w} h={h} showEdge={showEdge}/>
 </g>}
 {pts.map(p=><g style={{'--delay':(p.i%10)*14+'ms'}} className={'vertex '+(from===p.id||linking&&pointer?.to===p.id?'aim':'')} key={p.id} transform={'translate('+p.x+' '+p.y+')'} opacity={!linking&&hover&&!active.has(p.id)?.32:1} {...events(p)}>
 <circle r={p.r+7} fill={p.c} opacity={hover===p.id?.24:p.i<4?.14:0}/>
 <circle r={p.r} fill={p.c} stroke="var(--node-stroke,#fffef6)" strokeWidth={p.r>7?2:1.3}/>
 {focus===p.id&&<Network x="-11" y="-11" size={22} color="var(--node-icon,white)"/>}
 <circle r={Math.max(12,p.r+3)} fill="transparent"/><title>{p.name}</title></g>)}
 {hubs.map(p=><circle key={p.id} cx={p.x} cy={p.y} r={p.r} fill={p.c}/>)}
 </svg>)}/>
 <svg width={w} height={h} className="plotSvg overlay">
 {focus&&pts[0]&&<Network x={pts[0].x-11} y={pts[0].y-11} size={22} color="var(--node-icon,white)"/>}
  {linking&&origin&&pointer&&<path stroke="var(--green)" strokeWidth="2.4" fill="none" className="wire" pointerEvents="none" d={'M'+origin.x+' '+origin.y+' Q'+((origin.x+pointer.x)/2)+' '+(Math.min(pointer.y,origin.y)-45)+' '+pointer.x+' '+pointer.y}/>}
 {hubs.map(p=><g className="vertex" key={p.id} transform={'translate('+p.x+' '+p.y+')'} {...events(p)} opacity={hover&&!active.has(p.id)?.53:1}>
 <circle r={p.r+4} fill="transparent"/>
 <Mark a={p.a} size={p.r*1.1} x={-p.r*.55} y={-p.r*.55} color="var(--node-icon,#fffff9)" strokeWidth={1.6}/>
 <title>{p.name}</title>
 {hubs.length>8?names.has(p.id)&&<text className="hubTitle atlasTitle" textAnchor="middle" y={p.r+22}>{names.get(p.id)}</text>:<text className="hubTitle" style={{fontSize:w<670?17:p.r>29?26:22}} textAnchor="middle" y={p.r+27}>{crop(p.name,22)}</text>}</g>)}
 {labels.map(({x,y,label,p})=><text key={p.id} className="pointText" x={x} y={y+5} fill={hover===p.id?p.c:'var(--point-label,#344a40)'} opacity={!linking&&hover&&!active.has(p.id)?.48:1} textAnchor="middle" {...events(p)}>{label}</text>)}
 </svg>
 {edge&&idx.by.has(edge.a)&&idx.by.has(edge.b)&&<div className="edgeInfo" onPointerDown={e=>e.stopPropagation()} style={{left:edge.x,top:edge.y}}>
 <div className="row"><small>Направление ссылки</small><button title="Закрыть" onClick={()=>showEdge(null)}><X/></button></div>
 {[edge.a,edge.b].map((id,i)=><button key={id} onClick={()=>{showEdge(null);open(id)}}><small>{i?'Куда':'Откуда'}</small><i className="dot" style={{background:hue(idx.by.get(id).area)}}/><span>{idx.by.get(id).title}</span><ArrowUpRight/></button>)}</div>}
 {highlighted&&!labels.some(l=>l.p.id===hover)&&<div className="hov" style={{left:Math.max(100,Math.min(w-100,highlighted.x)),top:highlighted.y>58?highlighted.y-50:highlighted.y+22}}>{highlighted.name}</div>}
 {!pts.length&&!hubs.length&&<p className="empty">В этой области пока нет знаний.</p>}
 </div>
 <div className="mapfoot"><div className="zoom"><button title="Уменьшить" onClick={()=>zoom(.85)}><Minus/></button><button title="Вернуть исходный масштаб" onClick={fit}>{Math.round(z*100)}%</button><button title="Увеличить" onClick={()=>zoom(1/.85)}><Plus/></button><em/><button title="Показать всю карту" onClick={fit}><Scan/></button></div>
 {linking?<div className="linkHelp"><Link2/>{from?(idx.by.get(from)?.title+' → Выбери второе знание'):'Выбери два знания или перетащи линию'}<button title="Отменить" onClick={stopLink}><X/></button></div>:null}</div></div>
}


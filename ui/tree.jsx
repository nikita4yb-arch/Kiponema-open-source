import {GPU} from './gpu'
import React,{useMemo,useState} from 'react'
import {Plus,Minus} from 'lucide-react'
import {hue,Mark,count} from './graph'
import {motion} from './motion'

// A shared area is drawn once. All of its parents remain accessible in the area details.
export function treeLayout(idx,hidden,query,width,scale){
 const byId=new Map(idx.areaInfo.map((c,i)=>[c.id,idx.areas[i]]))
 const nodes=new Map(idx.groups.map(g=>[g.a,{...g,children:[],parents:[],weight:g.items.length}]))
 for(const c of idx.areaInfo){
  const child=nodes.get(byId.get(c.id))
  child.parents=c.parentIds.map(id=>nodes.get(byId.get(id))).filter(Boolean)
  const parent=child.parents[0]
  if(parent){
   let p=parent
   while(p&&p!==child)p=p.parent
   if(!p){child.parent=parent;parent.children.push(child)}
  }
 }
 const roots=[...nodes.values()].filter(g=>!g.parent)
 const q=query.trim().toLowerCase()
 let depth=0
 function prepare(g,d){
  g.depth=d;g.match=(g.a||'Без области').toLowerCase().includes(q)
  for(const child of g.children){prepare(child,d+1);g.weight+=child.weight}
  g.visible=g.match||g.children.some(c=>c.visible)
  g.open=q||!hidden.has(g.a)
  g.branches=g.open?g.children.filter(c=>c.visible).sort(sort):[]
 }
 function sort(a,b){return b.weight-a.weight||a.a.localeCompare(b.a,'ru')}
 for(const root of roots)prepare(root,0)
 let row=0
 const visible=[]
 function place(n,color){
  depth=Math.max(depth,n.depth)
  n.color=color
  visible.push(n)
  if(!n.branches.length){n.row=row++;return}
  for(const c of n.branches)place(c,n.depth===0?hue(c.a):color)
  n.row=(n.branches[0].row+n.branches.at(-1).row)/2
  if(!n.depth)n.row=Math.min(n.row,n.branches[0].row+1.5)
 }
 for(const g of roots.filter(g=>g.visible).sort(sort)){
  if(row)row+=.4
  place(g,hue(g.a))
 }
 const gap=Math.round(78*scale)
 const col=Math.max(255*scale,(width-26)/(depth+1))
 const cell=Math.min(312*scale,col-50*scale)
 for(const g of visible){
  g.x=Math.round(14+g.depth*col)
  g.y=Math.round((g.row+.5)*gap+9)
 }
 return {visible,width:Math.ceil(col*depth+cell+32),height:Math.ceil(row*gap+20),cell}
}
export function Tree({idx,width,scale,query,setArea,active,intent,hidden,toggle}){
 const {visible,width:w,height,cell}=useMemo(()=>treeLayout(idx,hidden,query,width,scale),[idx,hidden,query,width,scale])
 const chosen=visible.find(g=>g.a===active)
 const line=new Set(chosen?[chosen,...chosen.children]:[])
 for(let n=chosen;n;n=n.parent)line.add(n)
 if(!visible.length)return <p className="zero">Нет таких областей</p>
 return <div className="mindTree" style={{width:w,height,'--k':scale}}>
 <GPU width={w} height={height} scene={({curve})=>visible.forEach(g=>{
  if(!g.parent)return
  const lit=chosen&&line.has(g)&&line.has(g.parent)
  curve({x:g.parent.x+cell-7,y:g.parent.y},{x:g.x+4,y:g.y},g.color,lit?2.8:g.depth===1?2:1.55,lit?.9:chosen?.12:.46,false,0,true)
 })} fallback={()=><svg aria-hidden="true"  width={w} height={height}>
 {visible.map(g=>{
  if(!g.parent)return null
  const x=g.parent.x+cell-7,y=g.parent.y,dx=g.x-x
  const lit=chosen&&line.has(g)&&line.has(g.parent)
  return <path key={g.a} d={'M'+x+' '+y+' C'+(x+dx*.56)+' '+y+' '+(x+dx*.4)+' '+g.y+' '+(g.x+4)+' '+g.y} stroke={g.color} strokeWidth={lit?2.8:g.depth===1?2:1.55} opacity={lit?.9:chosen?.12:.46} fill="none"/>
 })}
 </svg>}/>
 {visible.map((g,i)=>{
  const label=g.a||'Без области',parent=g.children.length>0
  return <div key={g.a} className={'twig '+(g.depth===0?'trunk ':'')+(chosen&&!line.has(g)?'mutedTwig':'')} style={{left:g.x,top:g.y,width:cell,'--ink':g.color,'--delay':Math.min(12,i)*16+'ms'}} onPointerMove={e=>intent.track(g.a,e)} onPointerLeave={intent.clear} onFocus={e=>{if(e.target.matches(':focus-visible'))intent.show(g.a)}} onBlur={intent.clear}>
   <button title={label+' · '+count(g.items.length)} className="twigLabel" onClick={()=>motion(()=>setArea(g.a))}><i><Mark a={g.a}/></i><span>{label}</span><small>{g.items.length}</small></button>
   {parent&&!query.trim()&&<button title={g.open?'Свернуть ветку':'Развернуть ветку'} aria-expanded={!!g.open} onClick={()=>motion(()=>toggle(g.a))} className="twigSwitch">{g.open?<Minus/>:<Plus/>}</button>}
  </div>
 })}
 </div>
}

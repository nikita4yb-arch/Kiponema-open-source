import {weight,formatSize} from './size'
import {GPU} from './gpu'
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {Tree} from './tree'
import {Maximize2,ListTree,Minimize2,Plus,Minus,Network,Search,X} from 'lucide-react'
import {Mark,hue,links,count,plural} from './graph'
import {motion,useHoverIntent} from './motion'

export function topology(idx){
 const areas=new Map(idx.areaInfo.map((c,i)=>[c.id,idx.areas[i]]))
 const pairs=new Map(), connected=new Map(idx.groups.map(g=>[g.a,new Map()]))
 function join(a,b,kind){
  if(a===b||!connected.has(a)||!connected.has(b))return
  const pair=JSON.stringify([a,b].sort())
  if(!pairs.has(pair)){
   const p={a,b,direct:0,knowledge:0}
   pairs.set(pair,p)
   connected.get(a).set(b,p)
   connected.get(b).set(a,p)
  }
  pairs.get(pair)[kind]++
 }
 for(const c of idx.areaInfo){
  for(const id of [...c.parentIds,...c.relatedClusterIds])join(areas.get(c.id),areas.get(id),'direct')
 }
 for(const [a,b] of idx.edges)join(a.area,b.area,'knowledge')
 const points=idx.groups.map(g=>({...g,adj:connected.get(g.a)}))
 points.sort((a,b)=>b.items.length-a.items.length||a.a.localeCompare(b.a,'ru'))
 return {points,pairs:[...pairs.values()]}
}

// Keep nearby areas close on the page, with space for long titles between rows.
export function place(points,columns,width,height){
 const positions=new Map(),left=new Set(points)
 for(let i=0;i<points.length;i++){
  const row=Math.floor(i/columns), col=i%columns
  const slot={x:(col+.5)*width/columns,y:row*height+height*(.3+.085*((row+col)%2))}
  let winner,top=-Infinity
  for(const g of left){
   let score=Math.log2(1+g.items.length)*.52
   for(const [name,edge] of g.adj){
    const p=positions.get(name)
    if(!p)continue
    const d2=(slot.x-p.x)**2+(slot.y-p.y)**2
    score+=((edge.direct?4:0)+Math.log2(1+edge.knowledge))*height*height/d2
   }
   if(score>top){top=score;winner=g}
  }
  left.delete(winner)
  positions.set(winner.a,{...winner,...slot})
 }
 return positions
}
export function Overview({graph,idx,setArea,full,setFull,position}){
 const saved=position?.current||{}
 const view=useRef(),[width,W]=useState(saved.width||1000),[scale,Z]=useState(saved.scale||1)
 const [active,intent]=useHoverIntent(),[query,Q]=useState(saved.query||''),[searching,S]=useState(!!saved.query)
 const hierarchical=idx.areaInfo.some(c=>c.parentIds?.length)
 const [tree,setTree]=useState(()=>hierarchical&&(typeof localStorage==='undefined'||localStorage.getItem('kip-layout')!=='network'))
 const [hidden,collapse]=useState(saved.hidden||new Set())
 useLayoutEffect(()=>{
  view.current.scrollTo(saved.x||0,saved.y||0)
 },[])
 useLayoutEffect(()=>{
  const node=view.current
  return ()=>{
   if(position)position.current={x:node.scrollLeft,y:node.scrollTop,scale,query,hidden,width}
  }
 },[position,scale,query,hidden,width])
 function changeMode(value){
  if(value===tree)return
  intent.clear()
  localStorage.setItem('kip-layout',value?'tree':'network')
  motion(()=>{setTree(value);view.current?.scrollTo(0,0)})
 }
 function toggle(name){collapse(prev=>{const next=new Set(prev);if(!next.delete(name))next.add(name);return next})}
 const {points,pairs}=useMemo(()=>topology(idx),[idx])
 useEffect(()=>{
  const observer=new ResizeObserver(([e])=>W(Math.max(1,e.contentRect.width)))
  observer.observe(view.current);return()=>observer.disconnect()
 },[])
 const shown=useMemo(()=>points.filter(g=>(g.a||'Без области').toLowerCase().includes(query.trim().toLowerCase())),[points,query])
 const columns=Math.max(1,Math.floor(width/(202*scale)))
 const rowHeight=Math.round(174*scale)
 const positions=useMemo(()=>tree?null:place(shown,columns,width,rowHeight),[tree,shown,columns,width,rowHeight])
 const selected=active===null?null:points.find(p=>p.a===active)
 const zoom=step=>{Z(s=>Math.max(.85,Math.min(1.45,Math.round((s+step)*100)/100)))}
 const change=q=>{Q(q);intent.clear();view.current.scrollTop=0}
 return <div className="graphBox overview">
  <div className="maphead"><div><h1>Карта знаний</h1>
   <div className="metric">{count(idx.by.size)}<i/>{links(idx.edges.length)}<i/>{plural(idx.areas.length,'область','области','областей')}</div></div>
   <div className="maptools"><button className="plain" onClick={graph}><Network/>Все узлы</button>
    {hierarchical&&<div className="graphModes"><button title="Дерево областей" aria-pressed={tree} onClick={()=>changeMode(true)}><ListTree/><span>Дерево</span></button><button title="Сеть областей" aria-pressed={!tree} onClick={()=>changeMode(false)}><Network/><span>Сеть</span></button></div>}
    {searching?<div className="areaSearch"><Search/><input autoFocus value={query} aria-label="Фильтр областей" placeholder="Найти область" onChange={e=>change(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){change('');S(false)}else if(e.key==='Enter'&&shown.length)motion(()=>setArea(shown[0].a))}}/><button title="Закрыть" onClick={()=>{change('');S(false)}}><X/></button></div>:<button className="plain" onClick={()=>S(true)} title="Найти область"><Search/><span>Найти область</span></button>}
    <button className="plain" title={full?'Показать панели':'Во весь экран'} onClick={()=>motion(()=>setFull(!full))}>{full?<Minimize2/>:<Maximize2/>}</button>
   </div>
  </div>
  <div className="topicViewport" ref={view} onScroll={intent.clear} onPointerLeave={intent.clear} onPointerDown={intent.clear}>
   {tree?<Tree idx={idx} width={width} scale={scale} query={query} setArea={setArea} active={active} intent={intent} hidden={hidden} toggle={toggle}/>:<div className="topicCanvas" style={{height:Math.ceil(shown.length/columns)*rowHeight+12}}>
    <GPU width={width} height={Math.ceil(shown.length/columns)*rowHeight+12} scene={({curve})=>pairs.forEach(({a,b,direct,knowledge},i)=>{
     const p=positions.get(a),q=positions.get(b),lit=active===a||active===b
     if(!p||!q||(!lit&&(!direct&&knowledge<5||Math.abs(p.y-q.y)>rowHeight*2.1)))return
     curve(p,q,lit?hue(active):'var(--overview-edge,#608576)',lit?2:1.25,lit?.8:selected?.035:direct?.28:.14,!direct,(i%2?1:-1)*.12)
    })} fallback={()=><svg aria-hidden="true"  width={width} height="100%">
     {pairs.map(({a,b,direct,knowledge},i)=>{
      const p=positions.get(a),q=positions.get(b)
      if(!p||!q)return null
      const lit=active===a||active===b
      if(!lit&&(!direct&&knowledge<5||Math.abs(p.y-q.y)>rowHeight*2.1))return null
      const bend=(i%2?1:-1)*.12
      const route='M'+p.x+' '+p.y+' Q'+((p.x+q.x)/2+(q.y-p.y)*bend)+' '+((p.y+q.y)/2+(p.x-q.x)*bend)+' '+q.x+' '+q.y
      return <path key={i} d={route} fill="none" stroke={lit?hue(active):'var(--overview-edge,#608576)'} strokeWidth={lit?2:1.25} opacity={lit?.8:selected?.035:direct?.28:.14} strokeDasharray={direct?undefined:'4 5'}/>
     })}
    </svg>}/>
    {[...positions.values()].map((g,i)=>{
     const size=Math.round(Math.min(60,32+Math.sqrt(g.items.length)*2.8)*scale)
     const relation=selected?.adj.get(g.a)
     const name=g.a||'Без области'
     return <button key={g.a} className={'topicNode '+(selected&&active!==g.a&&!relation?'fade':'')} style={{left:g.x,top:g.y,width:Math.min(300,width/columns-8),'--ink':hue(g.a),'--size':size+'px','--delay':(i%12)*20+'ms',fontSize:Math.max(13,15*scale)}} title={name+' · '+count(g.items.length)+' · '+formatSize(weight(g.items))} onPointerMove={e=>intent.track(g.a,e)} onPointerLeave={intent.clear} onFocus={e=>{if(e.target.matches(':focus-visible'))intent.show(g.a)}} onBlur={intent.clear} onClick={()=>motion(()=>setArea(g.a))}>
      <span className="topicPin"><Mark a={g.a}/><small>{g.items.length}</small></span>
      <span className="topicName">{name}</span>
     </button>
    })}
    {!shown.length&&<p className="zero">Нет таких областей</p>}
   </div>}
  </div>
  <div className="mapfoot"><div className="zoom"><button title="Уменьшить" onClick={()=>zoom(-.15)} disabled={scale<=.85}><Minus/></button><button title="Сбросить масштаб" onClick={()=>Z(1)}>{Math.round(scale*100)}%</button><button title="Увеличить" onClick={()=>zoom(.15)} disabled={scale>=1.45}><Plus/></button></div>
   {tree&&hidden.size>0&&<button className="expandAll" onClick={()=>collapse(new Set())}>Развернуть всё</button>}
   {selected&&<div className="relationSummary"><Network/>{count(selected.items.length)} · {plural(selected.adj.size,'соседняя область','соседние области','соседних областей')}</div>}
  </div>
 </div>
}

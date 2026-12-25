import {weight,formatSize} from './size'
import React,{useMemo,useState} from 'react'
import {FileText,Link2,Network,Unplug,ArrowUpRight,ChartNoAxesColumn,ChevronRight} from 'lucide-react'
import {links,plural,hue,Mark} from './graph'
const dformat=new Intl.DateTimeFormat('ru',{day:'numeric',month:'short'})
export default function Stats({db,idx,open,show}){
 const [period,P]=useState(30)
 const isolated=db.nodes.filter(n=>idx.degree.get(n.id)===0)
 const sorted=db.nodes.slice().sort((a,b)=>idx.degree.get(b.id)-idx.degree.get(a.id))
 const days=Array.from({length:period},(_,i)=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()+i-period+1);const end=new Date(d);end.setDate(d.getDate()+1);return {date:d,n:db.nodes.filter(n=>n.updated>=d&&n.updated<end).length}})
 const max=Math.max(1,...days.map(d=>d.n))
 const groups=idx.groups.map(g=>({...g,n:g.items.length})).sort((a,b)=>b.n-a.n)
 const memberships=groups.reduce((sum,g)=>sum+g.n,0)
 let start=0
 const share=groups.map(g=>{const from=start;start+=g.n/Math.max(1,memberships)*100;return hue(g.a)+' '+from+'% '+start+'%'}).join(',')
 const linked=db.nodes.length-isolated.length
 const storage=db.storage
 const cross=new Map()
 for(const [a,b] of idx.edges){
  if(a.area===b.area)continue
  const pair=[a.area,b.area].sort()
  const key=JSON.stringify(pair)
  if(!cross.has(key))cross.set(key,{pair,items:[]})
  cross.get(key).items.push([a,b])
 }
 const [peek,V]=useState(null)
 return <section className="scroll stats"><div className="title"><h1>Статистика</h1><span className="storage" title={storage?(storage.snapshot?'Снимок '+formatSize(storage.snapshot)+' + ':'')+'База SQLite '+formatSize(storage.database)+' (включая архив, историю и изображения)':'Сумма размеров активных записей'}>{storage?'Хранилище':'Знания'} <strong>{formatSize(storage?storage.snapshot+storage.database:weight(db.nodes))}</strong></span></div>
 <div className="kpis">{[[FileText,'Знания',db.nodes.length,'all'],[Link2,'Связи',idx.edges.length,'map'],[Network,'Связано',db.nodes.length?Math.round(100*linked/db.nodes.length)+'%':'—','linked'],[Unplug,'Без связей',isolated.length,'isolated']].map(([Icon,title,num,route])=><button key={title} onClick={()=>show(route)}><span><Icon/>{title}<ArrowUpRight/></span><b>{num}</b></button>)}</div>
 <div className="charts"><article><div className="row"><h2>Последние правки</h2><select value={period} onChange={e=>{P(+e.target.value);V(null)}}>{[7,30,90].map(v=><option key={v} value={v}>{v} дней</option>)}</select></div>

 <div className="bars">{days.map(({date,n},i)=><button key={i} title={dformat.format(date)+' · '+n} onPointerEnter={()=>V(i)} onFocus={()=>V(i)} onPointerLeave={()=>V(null)}><i style={{height:n?Math.max(4,100*n/max)+'%':'3px',background:n?'var(--accent)':'var(--line)'}}/></button>)}</div>
 <div className="row"><small>{dformat.format(days[0].date)}</small><b>{peek===null?'За период: '+days.reduce((s,d)=>s+d.n,0):dformat.format(days[peek].date)+' · '+days[peek].n}</b><small>Сегодня</small></div>
 </article><article><h2>По областям</h2><div className="areasChart"><div className="ring" style={{background:db.nodes.length?'conic-gradient('+share+')':'var(--line)'}}><b>{db.areas.length}</b></div><div>{groups.map(g=><button key={g.a} onClick={()=>show('all',g.a)}><i className="dot" style={{background:hue(g.a)}}/><span>{g.a||'Без области'}</span><b>{g.n}</b><small title="Объём активных знаний области">{formatSize(weight(g.items))}</small></button>)}</div></div></article>
 <article><h2>Ключевые знания</h2>{sorted.filter(n=>idx.degree.get(n.id)).slice(0,6).map(n=><button className="statline" key={n.id} onClick={()=>open(n.id)}><Mark a={n.area} color={hue(n.area)}/><span>{n.title}</span><b>{idx.degree.get(n.id)}</b><ChevronRight/></button>)}</article>
 {isolated.length>0&&<article><h2>Без связей</h2>
 {isolated.length?isolated.slice(0,6).map(n=><button className="statline" key={n.id} onClick={()=>open(n.id)}><FileText/><span>{n.title}</span><ChevronRight/></button>):<p className="zero">У каждого знания есть хотя бы одна связь.</p>}
 </article>}
 {cross.size>0&&<article className="between"><h2>Связи между областями</h2>
 {[...cross.values()].sort((a,b)=>b.items.length-a.items.length).map(({pair,items})=><details key={JSON.stringify(pair)}><summary><ChevronRight/><span className="pairName"><i className="dot" style={{background:hue(pair[0])}}/>{pair[0]||'Без области'}</span><span className="pairArrow">↔</span><span className="pairName"><i className="dot" style={{background:hue(pair[1])}}/>{pair[1]||'Без области'}</span><b>{items.length}</b></summary>{items.map(([a,b])=><div key={a.id+b.id}><button onClick={()=>open(a.id)}>{a.title}</button>→<button onClick={()=>open(b.id)}>{b.title}</button></div>)}</details>)}</article>}
 </div></section>
}

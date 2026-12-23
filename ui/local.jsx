import React,{useState,createContext,useContext} from 'react'
import {icons,Search,Plus,Check,X,Link2,Database,ChevronDown} from 'lucide-react'
import catalog from '../icons.cjs'

export const AreaIcons=createContext(new Map())
export function Glyph({a,fallback,...props}){
 const name=useContext(AreaIcons).get(a)
 const Icon=icons[name]||fallback
 return <Icon {...props}/>
}
export function Choices({options,values,change,label}){
 const [q,Q]=useState('')
 const shown=options.filter(o=>!values.includes(o.id)&&o.title.toLowerCase().includes(q.toLowerCase())).slice(0,15)
 return <details className="choices"><summary>{label} · {values.length}</summary>
 <div className="chosenList">{values.map(id=><button type="button" key={id} onClick={()=>change(values.filter(x=>x!==id))}>{options.find(o=>o.id===id)?.title||id}<X/></button>)}</div>
 <input placeholder="Поиск…" value={q} onChange={e=>Q(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/>
 <div className="choicesList">{shown.map(o=><button type="button" key={o.id} onClick={()=>{change([...values,o.id]);Q('')}}><Plus/>{o.title}{o.area&&<small>{o.area}</small>}</button>)}</div></details>
}
export function LocalForm({db,modal,close,submit}){
 const area=db.areaInfo[modal.index]
 const [title,T]=useState(modal.a||''),[desc,D]=useState(area?.coreIdea||''),[parents,P]=useState(area?.parentIds||[]),[related,R]=useState(area?.relatedClusterIds||[])
 const [icon,I]=useState(null),[open,O]=useState(false),[q,Q]=useState(''),[limit,N]=useState(84),[busy,B]=useState(false)
 const name=icon===null&&area?.iconMode!=='auto'&&area?.icon?area.icon:icon||catalog.suggest(title)
 const Icon=icons[name]||Database
 const opts=db.areaInfo.filter(c=>c.id!==area?.id)
 const names=open?catalog.search(q):[]
 return <div className="veil"><form className="editor areaform" onSubmit={async e=>{
  e.preventDefault();if(!title.trim()||busy)return
  B(true)
  try{await submit({areaEdit:{index:modal.index,title:title.trim(),coreIdea:desc,parentIds:parents,relatedClusterIds:related,...(icon===null?{}:{icon})}})}
  finally{B(false)}
 }}>
 <div className="row"><h2>{area?'Изменить область':'Новая область'}</h2><button type="button" title="Закрыть" onClick={close}><X/></button></div>
 <div className="row"><button type="button" className="iconChoice" title="Выбрать иконку" aria-expanded={open} onClick={()=>O(!open)}><Icon/><ChevronDown/></button>
 <input style={{flex:1}} placeholder="Название области" autoFocus required maxLength={200} value={title} onChange={e=>T(e.target.value)}/></div>
 {open&&<section className="iconChooser"><div className="row"><Search/><input autoFocus value={q} placeholder="Иконка на русском или английском" onChange={e=>{Q(e.target.value);N(84)}} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/><small>{names.length}</small></div>
 <div className="iconGrid">{names.slice(0,limit).map(id=>{const Item=icons[id];return <button type="button" title={id} aria-pressed={name===id} key={id} onClick={()=>{I(id);O(false)}}><Item/></button>})}</div>
 <div className="row"><button type="button" onClick={()=>{I('');O(false)}}>Автовыбор</button>{limit<names.length&&<button type="button" onClick={()=>N(limit+168)}>Показать ещё</button>}</div></section>}
 <textarea value={desc} onChange={e=>D(e.target.value)} placeholder="Что объединяет эти знания?"/>
 <Choices label="Родительские области" options={opts} values={parents} change={P}/>
 <Choices label="Связанные области" options={opts} values={related} change={R}/>
 <button className="primary" disabled={busy||!title.trim()}>{area?'Сохранить':'Создать'}</button>
 </form></div>
}
export function SelectLink({db,from,pick,close}){
 const [q,Q]=useState('')
 const targets=db.nodes.filter(n=>n.id!==from.id&&!from.links.includes(n.id)&&[n.title,n.area].join(' ').toLowerCase().includes(q.toLowerCase())).slice(0,40)
 return <div className="veil"><div className="editor areaform">
 <div className="row"><h2>Связать знания</h2><button title="Закрыть" onClick={close}><X/></button></div>
 <strong>{from.title}</strong>
 <input autoFocus value={q} placeholder="Название знания или область" onChange={e=>Q(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&targets.length)pick(targets[0].id)}}/>
 <section className="choicesList">{targets.map(n=><button key={n.id} onClick={()=>pick(n.id)}><Link2/><span>{n.title}</span><small>{n.area}</small></button>)}{!targets.length&&<p>Нет доступных знаний</p>}</section>
 </div></div>
}

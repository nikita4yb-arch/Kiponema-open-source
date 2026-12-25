import {measure} from './size'
import {action} from './materials'
import {Review} from './review'
import {CopyCheck,Archive} from 'lucide-react'
import {motion} from './motion'
import React,{useState,useRef,useEffect,useLayoutEffect,useMemo} from 'react'
import {createRoot} from 'react-dom/client'
import {Network,Files,Bookmark,ChartNoAxesColumn,History,Menu,PanelLeft,Search,ChevronDown,ChevronRight,Plus,Plug,BookOpen,Settings,HardDrive,FileText,Clock,Sun,Moon,SunMedium,X,ArrowRight,Download,Database,Leaf,Tag,FolderPlus,LayoutGrid,SlidersHorizontal,Check,Star,ArrowUpRight,GitFork,FolderOpen,FolderClosed,Ellipsis} from 'lucide-react'
import Graph,{installLayout,indexOf,count,hue,Mark} from './graph'
import Stats from './stats'
import {Overview} from './overview'
import {Entries,Reader,Editor} from './notes'
import {AreaIcons,LocalForm,SelectLink} from './local'
import './styles.css'
import catalog from '../icons.cjs'
const nav=[['map','Карта знаний',Network],['all','Все знания',Files],['saved','Избранное',Star],['stats','Статистика',ChartNoAxesColumn],['recent','Недавние',Clock],['archive','Архив',Archive],['review','Похожие знания',CopyCheck]]
const titles=Object.fromEntries([...nav,['isolated','Без связей'],['linked','Связанные знания'],['settings','Настройки'],['recent','Недавние']])
// Preserve existing browser preferences when opening old bookmarks at /.
function useList(prefix,scope){
 const key=scope&&prefix+scope
 const [stored,set]=useState(null)
 const value=useMemo(()=>{
  if(!key)return []
  if(stored?.key===key)return stored.items
  try{
   const items=JSON.parse(localStorage.getItem(key))
   if(Array.isArray(items))return items
  }catch{}
  return []
 },[key,stored])
 useEffect(()=>{if(key&&stored?.key===key)localStorage.setItem(key,JSON.stringify(stored.items))},[stored,key])
 return [value,next=>set(prev=>({key,items:typeof next==='function'?next(prev?.key===key?prev.items:value):next}))]
}
import {api,pinBox} from './materials'
import Boxes from './boxes'
function ModelSettings(){
 const [state,S]=useState(null)
 useEffect(()=>{
  let live=true,timer
  async function refresh(){
   try{const r=await action('model');if(live){S(r);if(r.busy)timer=setTimeout(refresh,1800)}}catch{}
  }
  refresh();return()=>{live=false;clearTimeout(timer)}
 },[state?.busy])
 return <article><h2>Поиск по смыслу</h2><p>MiniLM · 135 МБ · работает локально. Тексты и запросы остаются на этом компьютере.</p>
 {state?.busy?'Подготовка модели…':state?.ready?'Модель установлена':<button className="plain" onClick={async()=>{try{S(await action('model',{install:true}))}catch(e){S({error:e.message})}}}>Скачать модель</button>}
 {state?.error&&<p>{state.error}</p>}</article>
}
function App(){
 const [archiveState,State]=useState('all')
 const [showHistory,showPast]=useState(()=>localStorage.getItem('kip-map-history')!=='hide')
 function toggleHistory(){showPast(!showHistory);localStorage.setItem('kip-map-history',showHistory?'hide':'show')}
 const [network,chooseNetwork]=useState(()=>localStorage.getItem('kip-map-mode')!=='areas')
 function setNetwork(value){chooseNetwork(value);localStorage.setItem('kip-map-mode',value?'network':'areas')}
 const [db,D]=useState(null),[page,P]=useState('map'),[area,A]=useState(null),[focus,F]=useState(null),[full,U]=useState(false),[small,S]=useState(false),[mob,M]=useState(false),[expanded,E]=useState('~'),[query,Q]=useState(null),[edit,T]=useState(null),[modal,L]=useState(null),[fault,err]=useState(''),[toast,V]=useState(''),[trail,R]=useState([]),[pos,I]=useState(-1),[sort,Y]=useState('date'),[filter,K]=useState(''),[idxSearch,J]=useState(0)
 const scope=db&&(db.preferenceKey||'default')
 const [starred,star]=useList('garden-stars-',scope),[recent,rec]=useList('garden-recents-',scope),[theme,H]=useState(document.documentElement.dataset.theme||'light')
 const allIndex=useMemo(()=>db&&indexOf(db),[db]),current=allIndex?.by.get(trail[pos])
 const active=useMemo(()=>{
  if(!db||!db.nodes.some(n=>n.archived))return db
  const nodes=db.nodes.filter(n=>!n.archived),ids=new Set(nodes.map(n=>n.id))
  return {...db,nodes:nodes.map(n=>({...n,links:n.links.filter(id=>ids.has(id))}))}
 },[db])
 const idx=useMemo(()=>active===db?allIndex:indexOf(active),[active,db,allIndex])
 const [joining,Join]=useState(null),[initialLink,begin]=useState(null)
 const mapPosition=useRef({}),timer=useRef(),seq=useRef(0),etag=useRef('')
 function toastIt(s){V(s);clearTimeout(timer.current);timer.current=setTimeout(()=>V(''),3200)}
 async function request(payload){
  const id=++seq.current
  const res=await fetch(api,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:edit?.version??db.version,...payload})}:{headers:etag.current?{'If-None-Match':etag.current}:{}})
  if(res.status===304){if(id===seq.current)err('');return}
  if(!res.ok)throw Error(await res.text())
  const data=await res.json()
  if(data.currentName&&id===seq.current)pinBox(data.preferenceKey)
  measure(data)
  if(id===seq.current){etag.current=res.headers.get('ETag');D(d=>(d?.viewVersion||d?.version)===(data.viewVersion||data.version)?d:data);err('')}
  return data
 }
 useLayoutEffect(()=>{
  document.documentElement.dataset.theme=theme
  try{
   localStorage.setItem('kip-theme',JSON.stringify(theme))
   localStorage.setItem('garden-theme',theme)
  }catch{}
 },[theme])
 useEffect(()=>{
 let failures=0,disposed=false
 const sync=()=>{
  if(document.hidden||edit||modal||joining)return
  const next=seq.current+1
  request().then(()=>{failures=0}).catch(()=>{
   if(!disposed&&seq.current===next&&(!etag.current||++failures>=2))err('Хранилище недоступно. Проверь локальный сервер.')
  })
 }
 sync();const id=setInterval(sync,6000);window.addEventListener('focus',sync)
 return()=>{disposed=true;clearInterval(id);window.removeEventListener('focus',sync)}
 },[edit,modal,joining])
 const reset=()=>{R([]);I(-1)};const close=()=>motion(reset)
 function go(p,a=null,f=null,link=null){motion(()=>{P(p);A(a);F(f);begin(link);U(false);M(false);reset();Q(null);K('');L(null)})}
 function connect(first,last){
  if(!first||first===last||!idx.by.has(first)||last&&!idx.by.has(last))return
  Join({first,last,version:db.version})
 }
 const first=allIndex?.by.get(joining?.first),last=allIndex?.by.get(joining?.last)
 async function commitLink(){
  if(db.version!==joining.version){toastIt('Карта изменилась. Выбери знания заново.');return}
  const ref='[['+last.key.slice(0,-3)+'|'+last.title+']]'
  try{
   await request({node:db.local?{...first,links:[...first.links,last.id]}:{...first,text:first.text.trimEnd()+'\n\n'+ref}})
   motion(()=>Join(null));toastIt('Связь добавлена')
  }catch(e){toastIt(e.message)}
 }
 function open(id){if(!allIndex.by.has(id))return;motion(()=>{R([...trail.slice(0,pos+1),id]);I(pos+1);Q(null);M(false);rec(prev=>[id,...prev.filter(x=>x!==id)].slice(0,20))})}
 function editor(n){if(db.readOnly)return;motion(()=>{T({node:n||{title:'',text:'',area:area??'',tags:[]},version:db.version});M(false);Q(null)})}
 function favorite(id){star(prev=>prev.includes(id)?prev.filter(x=>x!==id):[id,...prev])}
 async function save(node,remove=false){
  try{const data=await request({node,remove})
   T(null)
   if(remove){close();if(focus===node.id)F(null);toastIt(db.local?'Знание удалено':'Файл перемещён в корзину хранилища');return}
   const id=node.id||data.created?.[0]||data.nodes.find(n=>!idx.by.has(n.id)&&n.title===node.title)?.id
   if(id){R([id]);I(0);rec(prev=>[id,...prev.filter(x=>x!==id)].slice(0,20))}
   toastIt('Сохранено')
  }catch(e){toastIt(e.message.includes('EEXIST')?'В этой области уже есть такой файл':e.message)}
 }
 useEffect(()=>{
 const key=e=>{
  if(edit)return
  if(joining){if(e.key==='Escape')motion(()=>Join(null));return}
  if(e.key==='Escape'){if(modal)motion(()=>L(null));else if(query!==null)motion(()=>Q(null));else if(current)close();else if(mob)M(false);else if(full)U(false);else if(focus||area!==null)go('map');return}
  if(!db||modal)return
  if((e.ctrlKey||e.metaKey)&&['KeyK','KeyO','KeyN'].includes(e.code)){e.preventDefault();if(e.code==='KeyN')editor();else {Q('');J(0)}}
 }
 window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
 })
 const term=(query??filter).trim()
 const searchScope=page==='archive'&&query===null?(archiveState==='all'?'archive':archiveState):'active'
 const [related,Found]=useState(null)
 useEffect(()=>{
  if(!db?.local||term.length<2||term.includes('#')){Found(null);return}
  let gone=false,timer
  const find=async()=>{
   try{
    const res=await action('search',{query:term,scope:searchScope})
    if(gone)return
    Found({...res,term,scope:searchScope})
    if(res.mode==='indexing')timer=setTimeout(find,1600)
   }catch{if(!gone)Found(null)}
  }
  timer=setTimeout(find,280)
  return()=>{gone=true;clearTimeout(timer)}
 },[term,db?.version,page,query===null,searchScope])
 if(!db)return <div className="waiting">{fault||'Открываю хранилище…'}{fault&&<a href="/">К основной памяти</a>}</div>
 const recentItems=recent.map(id=>idx.by.get(id)).filter(Boolean)
 const search=(list,q)=>!q.trim()?list:list.filter(n=>q.trim().toLowerCase().split(/\s+/).every(k=>k.startsWith('#')?n.tags.some(t=>t.toLowerCase().includes(k.slice(1))):[n.title,n.area,...n.extraAreas,n.text,n.details,...n.tags].join(' ').toLowerCase().includes(k)))
 const addRelated=(base,pool)=>{
  if(related?.term!==term||related.scope!==searchScope||!term)return base
  const by=new Map(pool.map(n=>[n.id,n]))
  return [...base,...related.hits.map(h=>by.get(h.id)).filter(n=>n&&!base.includes(n))]
 }
 const searchable=active.nodes.filter(n=>!n.decisionState||n.decisionState==='current')
 const matches=query===null?[]:addRelated(search(searchable,query).sort((a,b)=>Number(b.title.toLowerCase().startsWith(query.toLowerCase()))-Number(a.title.toLowerCase().startsWith(query.toLowerCase()))),searchable).slice(0,25)
 const scoped=page==='recent'?active.nodes.filter(n=>!n.decisionState||n.decisionState==='current').sort((a,b)=>(b.updated??-Infinity)-(a.updated??-Infinity)||a.id.localeCompare(b.id)).slice(0,10):page==='archive'?db.nodes.filter(n=>n.archived&&(archiveState==='all'||n.decisionState===archiveState)):area===null?active.nodes:idx.groups.find(g=>g.a===area)?.items||[]
 const pool=scoped.filter(n=>page==='saved'?starred.includes(n.id):page==='isolated'?!idx.degree.get(n.id):page==='linked'?idx.degree.get(n.id)>0:true)
 const mapIdx=showHistory?allIndex:idx,degree=page==='archive'?allIndex.degree:idx.degree
 const listed=addRelated(search(pool,filter).sort((a,b)=>sort==='name'?a.title.localeCompare(b.title,'ru'):sort==='degree'?degree.get(b.id)-degree.get(a.id):b.updated-a.updated),pool)
 const focused=idx.by.has(focus)?focus:null
 const guide=()=>location.assign('/guide.html')
 return <AreaIcons.Provider value={new Map(db.areas.map((a,i)=>[a,db.areaInfo[i]?.icon||catalog.suggest(a)]))}><div className={'frame '+(small?'small ':'')+(mob?'mob ':'')+(full?'full ':'')+(current?'reading':'')}>
 {mob&&<div className="shade" onClick={()=>M(false)}/>}
 <aside className="side"><button className="logo" onClick={()=>go('map')}><img src="/art/kiponema-symbol.svg"/><b>Kiponema</b></button>
 {db.currentName&&<Boxes db={db} onRename={name=>D(d=>({...d,currentName:name}))}/>}
 <div className="sidenav">{nav.filter(([p])=>db.local||!['archive','review'].includes(p)).map(([p,t,Icon])=><button className={page===p?'active':''} key={p} onClick={()=>{if(p==='recent')Y('date');go(p)}}><Icon/>{t}{p==='all'&&<small>{active.nodes.length}</small>}{p==='archive'&&<small>{db.nodes.length-active.nodes.length}</small>}</button>)}</div>
 <div className="tree"><div className="caption">Области{!db.readOnly&&<button title="Создать область" onClick={()=>L({index:db.areas.length})}><Plus/></button>}</div>
 {(page==='map'?mapIdx:idx).groups.map(({a,items})=><div key={a}><div className={'folder '+(area===a?'selected':'')}><button title={expanded===a?'Свернуть':'Развернуть'} onClick={()=>motion(()=>E(expanded===a?'~':a))}>{expanded===a?<ChevronDown/>:<ChevronRight/>}</button>
 <button title={a||"Без области"} onClick={()=>go(page==='all'?'all':'map',a)}><i className="dot" style={{background:hue(a)}}/><span>{a||'Без области'}</span><small>{items.length}</small></button>
 {a&&!db.readOnly&&<button className="more" title="Изменить область" onClick={()=>L({index:db.areas.indexOf(a),a})}><Ellipsis/></button>}</div>
 {expanded===a&&<div className="subtree">{items.map(n=><button key={n.id} title={n.title} onClick={()=>open(n.id)}><FileText opacity={n.archived?.45:1}/><span>{n.archived?'Архив · ':''}{n.title}</span></button>)}{!db.readOnly&&<button onClick={()=>editor({title:'',text:'',area:a,tags:[]})}><Plus/>Добавить</button>}</div>}</div>)}
 {recentItems.length>0&&<><div className="caption">Открывали</div><div className="subtree">{recentItems.slice(0,4).map(n=><button key={n.id} onClick={()=>open(n.id)}><Clock/><span>{n.title}</span></button>)}</div></>}
 </div>
 <div className="foot"><button onClick={guide}><Plug/>Подключение ИИ<ArrowUpRight/></button><button onClick={()=>go('settings')}><Settings/>Настройки</button>
 {!db.local&&!db.readOnly&&<button className="local" onClick={()=>location.assign('/vault.html')}><span><Database/></span><div>Личная память<small><i/>Локально</small></div><ChevronRight/></button>}</div>
 </aside>
 <section className="stage">
 <header><button className="toggle" title="Боковая панель" onClick={()=>motion(()=>window.innerWidth<900?M(!mob):S(!small))}><PanelLeft/></button>
 <button className="search" onClick={()=>{Q('');J(0)}}><Search/>Поиск по памяти<kbd>Ctrl K</kbd></button><span/>
 <button className="theme" aria-label="Тёмная тема" aria-pressed={theme==='dark'} title={theme==='dark'?'Включить светлую тему':'Включить тёмную тему'} onClick={()=>motion(()=>H(theme==='dark'?'light':'dark'))}>{theme==='dark'?<Moon/>:<Sun/>}<span>{theme==='dark'?'Тёмная':'Светлая'}</span></button>
 {!db.readOnly&&<button className="primary" onClick={()=>editor()}><Plus/>Новое знание</button>}</header>
 {fault&&<div className="warning">{fault}</div>}
 <div className="desk">
 {page==='map'&&!network&&db.local&&(mapIdx.groups.length>8||mapIdx.by.size>150)&&area===null&&!focused?<Overview graph={()=>setNetwork(true)} position={mapPosition} idx={mapIdx} setArea={a=>{A(a);F(null);reset()}} full={full} setFull={U}/>:page==='map'?<Graph overview={area===null&&!focused&&network&&(mapIdx.groups.length>8||mapIdx.by.size>150)?()=>setNetwork(false):null} readOnly={db.readOnly} connect={connect} initialLink={initialLink} onCancelLink={()=>begin(null)} idx={mapIdx} showHistory={showHistory} toggleHistory={toggleHistory} archivedCount={db.nodes.length-active.nodes.length} area={area} setArea={a=>{A(a);F(null);reset();begin(null)}} focus={focused} setFocus={F} open={open} full={full} setFull={U}/>:page==='review'?<Review db={db} idx={allIndex} open={open} request={request} toast={toastIt}/>:page==='stats'?<Stats db={active} idx={idx} open={open} show={go}/>:page==='settings'?<section className="scroll setup"><h1>Настройки</h1><article><h2>Тема сада</h2><div className="actions">{[['light','Светлая'],['dark','Тёмная']].map(([k,t])=><button key={k} className={theme===k?'primary':'plain'} aria-pressed={theme===k} onClick={()=>theme!==k&&motion(()=>H(k))}>{t}{theme===k&&<Check/>}</button>)}</div></article>
 {!db.local&&<><article><h2>Файлы Obsidian</h2><p>{db.file}</p><div className="actions"><a className="plain" href="/vault.html">Хранилище <ArrowUpRight/></a><a className="plain" download="Kiponema.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({nodes:db.nodes,areas:db.areas,areaInfo:db.areaInfo},null,2))}><Download/>Экспорт JSON</a></div></article>
 <article><h2>Инструменты</h2><p>Поиск для внешней модели доступен через MCP только для чтения.</p><div className="actions"><button className="plain" onClick={guide}>Подключение ИИ</button></div></article></>}
 {db.local&&<ModelSettings/>}<article><h2>Горячие клавиши</h2><p>Ctrl + K или Ctrl + O　 Поиск знаний</p>{!db.readOnly&&<><p>Ctrl + N　 Новое знание</p><p>Ctrl + Enter　 Сохранить</p></>}<p>Esc　 Закрыть панель</p></article></section>:
 <section className="scroll library"><div className="title"><h1>{area??titles[page]}</h1><span>{count(listed.length)}</span></div><div className="row"><input placeholder={page==='archive'?'Поиск в архиве по смыслу или словам…':'Название, текст или #тег'} value={filter} onChange={e=>K(e.target.value)}/>{page==='archive'&&<select aria-label="Статус" value={archiveState} onChange={e=>State(e.target.value)}><option value="all">Все статусы</option><option value="replaced">Заменено</option><option value="cancelled">Отменено</option></select>}{page!=='recent'&&<select value={sort} onChange={e=>Y(e.target.value)}><option value="date">По дате</option><option value="name">По названию</option><option value="degree">По связям</option></select>}</div>{page==='archive'&&term.length>=2&&!term.includes('#')&&related?.term===term&&related.scope===searchScope&&<small className="searchStatus">{related.mode==='hybrid'?'MiniLM · поиск по смыслу и словам':related.mode==='indexing'?'Индексирую архив · пока поиск по словам':'Поиск по словам'}</small>}<Entries items={listed} open={open} idx={allIndex} starred={starred}/></section>}
 {current&&<Reader key={current.id} n={current} db={db} idx={allIndex} archive={async (n,change)=>{
  const fields=change||{archived:false,decisionState:'current',supersededBy:[],decisionReason:''}
  try{await request({node:{...n,...fields}});close();toastIt(change?'Статус сохранён':'Знание восстановлено')}catch(e){toastIt(e.message)}
 }} open={open} close={close} edit={editor} goLocal={()=>go('map',null,current.id)} startLink={()=>db.local?connect(current.id,null):go('map',null,null,current.id)} star={starred.includes(current.id)} toggle={()=>favorite(current.id)} remove={n=>save(n,true)} prev={pos>0?()=>I(pos-1):null} next={pos<trail.length-1?()=>I(pos+1):null}/>}
 </div></section>
 {query!==null&&<div className="veil" onMouseDown={e=>{if(e.target===e.currentTarget)Q(null)}}><div className="finder"><div><Search/><input autoFocus placeholder="По смыслу, названию или #тегу…" value={query} onKeyDown={e=>{if(e.key==='Enter'&&matches[idxSearch])open(matches[idxSearch].id);if(['ArrowDown','ArrowUp'].includes(e.key)&&matches.length){e.preventDefault();const i=(idxSearch+(e.key==='ArrowUp'?-1:1)+matches.length)%matches.length;J(i);document.getElementById('result'+i)?.scrollIntoView({block:'nearest'})}}} onChange={e=>{Q(e.target.value);J(0)}}/><button onClick={()=>Q(null)}><kbd>Esc</kbd></button></div><section>{related?.term===term&&related.mode==='indexing'&&<small className="searchStatus">Индексирую заметки · доступен поиск по словам</small>}{related?.term===term&&related.mode==='unavailable'&&<small className="searchStatus">Сейчас доступен поиск по словам</small>}{matches.map((n,i)=><button id={'result'+i} key={n.id} onClick={()=>open(n.id)} className={i===idxSearch?'active':''}><Mark a={n.area} color={hue(n.area)}/><span>{n.title}</span><small>{query.trim()&&!search([n],query).length?'По смыслу · ':''}{n.area}</small><ArrowRight/></button>)}{!matches.length&&<p className="zero">Совпадений нет</p>}</section>{!db.readOnly&&<button onClick={()=>editor({title:query,text:'',area:area??'',tags:[]})}><Plus/>Создать знание</button>}</div></div>}
 {edit&&<Editor n={edit.node} db={db} save={save} close={()=>motion(()=>T(null))}/>}
 {db.local&&modal&&<LocalForm modal={modal} db={db} close={()=>L(null)} submit={async payload=>{
  try{
   await request(payload)
   go('map',payload.areaEdit.title);toastIt('Область сохранена')
  }catch(e){toastIt(e.message)}
 }}/>}
 {modal&&!db.local&&<div className="veil"><form className="editor areaform" onSubmit={async e=>{e.preventDefault();const title=e.target.titleInput.value.trim();try{const info=db.areaInfo[modal.index];await request({areaEdit:{index:modal.index,title,coreIdea:e.target.desc.value,parentIds:info?.parentIds||[]}});go('map',title);toastIt('Область сохранена')}catch(e){toastIt(e.message)}}}><div className="row"><h2>{modal.a?'Изменить область':'Новая область'}</h2><button type="button" onClick={()=>L(null)}><X/></button></div><input required name="titleInput" defaultValue={modal.a} autoFocus placeholder="Название" maxLength="80"/><textarea name="desc" defaultValue={db.areaInfo[modal.index]?.coreIdea||''} placeholder="Что объединяет эти знания?"/><button className="primary">Сохранить</button></form></div>}
 {joining&&first&&!last&&<SelectLink db={active} from={first} close={()=>Join(null)} pick={id=>connect(first.id,id)}/>}
 {joining&&first&&last&&<div className="veil" onClick={e=>{if(e.target===e.currentTarget)motion(()=>Join(null))}}><div className="editor areaform"><div className="row"><h2>Связать знания</h2><button title="Отмена" onClick={()=>motion(()=>Join(null))}><X/></button></div>
 <p>Ссылка появится в первой заметке. У второй появится обратная ссылка.</p>
 <div className="pair"><div><Mark a={first.area} color={hue(first.area)}/><span>{first.title}</span></div>
 <button title="Поменять направление" onClick={()=>Join({...joining,first:last.id,last:first.id})}><ArrowRight/></button><div><Mark a={last.area} color={hue(last.area)}/><span>{last.title}</span></div></div>
 {first.links.includes(last.id)?<p>Такая ссылка уже есть. Можно поменять направление.</p>:<button className="primary" onClick={commitLink}><GitFork/>Добавить связь</button>}</div></div>}
 {toast&&<div className="toast">{toast}</div>}</div></AreaIcons.Provider>
}
async function mount(){
 try{
  const {instance}=await WebAssembly.instantiateStreaming(fetch('/layout.wasm'))
  installLayout(instance.exports)
  document.documentElement.dataset.layout='wasm'
 }catch(e){console.warn(e);document.documentElement.dataset.layout='js'}
 createRoot(document.getElementById('root')).render(<App/>)
}
mount()

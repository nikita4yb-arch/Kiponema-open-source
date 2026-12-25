const {test}=require('node:test')
const assert=require('node:assert/strict')
const os=require('node:os'),fs=require('node:fs'),path=require('node:path')
const {Client}=require('@modelcontextprotocol/sdk/client/index.js')
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js')
process.env.KIPONEMA_COMMUNITY_VAULT=fs.mkdtempSync(path.join(os.tmpdir(),'kiponema-test-'))
process.env.LOCALAPPDATA=fs.mkdtempSync(path.join(os.tmpdir(),'kiponema-isolated-'))
const {read,update,file}=require('./store.cjs')
test('Локальные заметки, внешние правки, ссылки и MCP',async()=>{
 let db=read()
 assert.equal(db.nodes.length,0)
 for(const title of ['Архитектура','Граф знаний']){
  db=update({version:db.version,node:{title,area:'Дизайн',text:'Тест'}})
 }
 const node={title:'Мой тест',text:'Тест [[Архитектура]]',area:'Дизайн'}
 const after=update({version:db.version,node})
 const saved=after.nodes.find(n=>n.title===node.title)
 assert.equal(saved.links.length,1)
 const md=path.join(file,saved.key)
 fs.appendFileSync(md,'\nИз Obsidian')
 assert.throws(()=>update({version:after.version,node:saved}))
 const edited=read()
 const rewritten=update({version:edited.version,node:{...saved,text:'Янтарный рассвет'}})
 assert.match(rewritten.history[0].before.text,/Из Obsidian/)
 const client=new Client({name:'test',version:'1'})
 try{
 await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve('bridge.cjs')],env:{KIPONEMA_COMMUNITY_VAULT:file}}))
 assert.deepEqual((await client.listTools()).tools.map(x=>x.name),['search_notes'])
 const res=await client.callTool({name:'search_notes',arguments:{query:'рассвет'}})
 assert.equal(JSON.parse(res.content[0].text)[0].title,node.title)
 const preview=JSON.parse(res.content[0].text)[0]
 assert(preview.contextPartial&&preview.text.length<=322)
 const byId=await client.callTool({name:'search_notes',arguments:{query:preview.id}})
 assert.equal(JSON.parse(byId.content[0].text)[0].text,'Янтарный рассвет')
 }finally{await client.close()}
 const last=update({version:rewritten.version,node:saved,remove:true})
 assert.equal(last.nodes.length,2)
 assert.equal(last.history.length,2)
})
test('Ссылки с подписями обновляют граф и сохраняют старую версию',()=>{
 const db=read()
 const from=db.nodes.find(n=>n.title==='Архитектура')
 const to=db.nodes.find(n=>n.title==='Граф знаний')
 assert.ok(!from.links.includes(to.id))
 const changed=update({version:db.version,node:{...from,text:from.text+'\n\n[['+to.key.slice(0,-3)+'|проект]]'}})
 const written=changed.nodes.find(n=>n.id===from.id)
 assert.ok(written.links.includes(to.id))
 assert.equal(changed.history[0].before.text,from.text)
 assert.equal(written.revision,from.revision+1)
 assert.equal(written.area,from.area)
 assert.deepEqual(written.tags,from.tags)
 assert.equal(changed.nodes.filter(x=>x.links.includes(to.id)).length,db.nodes.filter(x=>x.links.includes(to.id)).length+1)
})
test('Снимок Gateway сохраняет направления, несколько областей и иерархию',()=>{
 const {project}=require('./owner.cjs')
 const box={id:'memory-'+'0'.repeat(64),available:true,name:'Тест'}
 const src={box,etag:'one',clusters:[
  {id:'cluster:a',title:'Раздел',memberIds:['a','b'],parentIds:[],relatedClusterIds:['cluster:b']},
  {id:'cluster:b',title:'Раздел',memberIds:['b'],parentIds:['cluster:a'],relatedClusterIds:[]}
 ],items:['a','b'].map(id=>({id,title:id,summary:'[[не ссылка]]',details:['1','2'],updatedAt:'2026-01-01',related:id==='a'?['b']:[]}))}
 const result=project(src)
 assert.deepEqual(result.nodes.map(n=>n.links),[['b'],[]])
 assert.equal(result.nodes[1].details,'1\n\n2')
 assert.deepEqual(result.nodes[1].extraAreas,[result.areas[1]])
 assert.notEqual(...result.areas)
 assert.deepEqual(result.areaInfo,src.clusters)
 assert.throws(()=>project({...src,box:{...box,locked:true}}))
 assert.throws(()=>project({...src,items:src.items.slice(0,1)}))
 assert.throws(()=>project({...src,clusters:src.clusters.slice(0,1)}))
 const historic={...src.items[0],updatedAt:'18.07.2026',decisionState:'replaced',supersededBy:['b']}
 const item=project({...src,items:[historic,src.items[1]]}).nodes[0]
 assert.equal(new Date(item.updated).getMonth(),6)
 assert.deepEqual(item.supersededBy,['b'])
 assert.throws(()=>project({...src,items:[{...historic,supersededBy:['missing']},src.items[1]]}))
 assert.throws(()=>project({...src,clusters:[{...src.clusters[0],members:[]},src.clusters[1]]}))
})
test('Обзор областей показывает общие знания, пустые области и записи без области',()=>{
 const out=path.join(os.tmpdir(),'kiponema-layout-'+require('node:crypto').randomUUID()+'.cjs')
 require('esbuild').buildSync({bundle:true,platform:'node',outfile:out,stdin:{resolveDir:__dirname,loader:'jsx',contents:`
  import React from 'react'
  import {renderToStaticMarkup} from 'react-dom/server'
  import {indexOf,arrange,labelsFor} from './ui/graph'
  import {Overview,topology,place} from './ui/overview'
  import {treeLayout} from './ui/tree'
  export function render(db){
   const idx=indexOf(db)
   const {points,pairs}=topology(idx)
   return {html:renderToStaticMarkup(<Overview idx={idx}/>),links:pairs,groups:idx.groups,
    layout:(...args)=>treeLayout(idx,...args),network:(...args)=>place(points,...args)}
  }
  export function detail(db,w,h){
   const idx=indexOf(db)
   const {pts,hubs,linkCount}=arrange(idx,db.areas[0],null,w,h)
   return {pts,hubs,linkCount,labels:labelsFor(pts,hubs,w,h,22,null,false)}
  }
 `}})
 try{
  const areas=Array.from({length:43},(_,i)=>'Область '+(i+1))
  const areaInfo=areas.map((a,i)=>({id:'c'+i,parentIds:i===1?['c0']:[],relatedClusterIds:i===2?['c0']:[]}))
  const nodes=[{id:'a',area:areas[0],extraAreas:[areas[1]],links:['b']},{id:'b',area:areas[2],links:[]},{id:'c',area:'',links:[]}]
  const {render,detail}=require(out)
  const {html,links,groups,layout,network}=render({areas,areaInfo,nodes})
  assert.equal(groups.length,44)
  assert.equal((html.match(/class="twig /g)||[]).length,44)
  const flat=render({areas,areaInfo:areaInfo.map(a=>({...a,parentIds:[]})),nodes})
  assert.equal((flat.html.match(/class="topicNode /g)||[]).length,44)
  const closed=new Set([areas[0]])
  assert.equal(layout(closed,'',900,1).visible.length,43)
  assert(layout(closed,areas[1],900,1).visible.some(g=>g.a===areas[1]))
  for(const width of [360,900,1280,1600])for(const scale of [.85,1,1.45]){
   const t=layout(new Set(),'',width,scale)
   assert.equal(t.visible.length,44)
   for(const a of t.visible)for(const b of t.visible)if(a!==b)
    assert(Math.abs(a.x-b.x)>=t.cell+12||Math.abs(a.y-b.y)>=65*scale)
   const cols=Math.max(1,Math.floor(width/(202*scale)))
   const net=network(cols,width,Math.round(174*scale))
   assert.equal(net.size,44)
   for(const a of net.values())for(const b of net.values())if(a!==b)
    assert(Math.abs(a.x-b.x)>=width/cols-1||Math.abs(a.y-b.y)>=148*scale)
  }
  const dense=Array.from({length:95},(_,i)=>({id:String(i),title:'Длинное название записи '+i,area:areas[0],links:[1,2,3].map(n=>String((i+n)%95))}))
  const {pts,labels,linkCount}=detail({areas,areaInfo,nodes:dense},1250,745)
  assert.equal(pts.length,95)
  assert.equal(linkCount,285)
  assert(labels.length>=5&&labels.length<=22)
  for(const a of labels)for(const b of labels)if(a!==b)
   assert(Math.abs(a.x-b.x)>=(a.width+b.width)/2||Math.abs(a.y-b.y)>=24)
  assert.match(html,/Без области/)
  assert.match(html,/Область 43/)
  assert.equal(links.length,2)
  assert.equal(links.filter(p=>p.direct&&p.knowledge).length,1)
 }finally{fs.unlinkSync(out)}
})
test('Статические файлы отдаются из кэша с проверкой по mtime и размеру',async()=>{
 const server=await require('./server.cjs').start(0,{enabled:()=>false,readOwner:()=>({}),updateOwner:()=>({})})
 try{
  const origin='http://127.0.0.1:'+server.address().port
  const temp=path.join(__dirname,'garden','test-static-'+require('node:crypto').randomUUID()+'.css')
  const name='/'+path.basename(temp)
  fs.writeFileSync(temp,'body{color:red}')
  try{
   const first=await fetch(origin+name)
   assert.equal(first.status,200)
   const etag=first.headers.get('ETag')
   assert.equal(await first.text(),'body{color:red}')
   const second=await fetch(origin+name,{headers:{'If-None-Match':etag}})
   assert.equal(second.status,304)
   fs.writeFileSync(temp,'body{color:blue !important}')
   const third=await fetch(origin+name,{headers:{'If-None-Match':etag}})
   assert.equal(third.status,200)
   assert.notEqual(third.headers.get('ETag'),etag)
   assert.equal(await third.text(),'body{color:blue !important}')
  }finally{fs.unlinkSync(temp)}
  const gone=await fetch(origin+name)
  assert.ok(gone.status>=400)
 }finally{server.close()}
})
test('Запуск из ярлыка ждёт сервер, открывает браузер и не создаёт вторую службу',async()=>{
 const {launch}=require('./launcher/browser.cjs')
 const http=require('node:http')
 const {EventEmitter,once}=require('node:events')
 const app=new EventEmitter()
 let stopped=0,created=0,menu,port=0,instance
 const opened=[]
 const runtime={
  app:Object.assign(app,{quit(){stopped++}}),
  Menu:{buildFromTemplate:items=>items},
  Tray:class extends EventEmitter{
   constructor(icon){super();assert(fs.existsSync(icon));created++}
   setToolTip(){}
   setContextMenu(items){menu=items}
   destroy(){created--}
  },
  shell:{async openExternal(url){assert(instance.listening);opened.push(url)}}
 }
 const service={
  origin:'http://127.0.0.1',homePath:require('./server.cjs').homePath,
  async start(){
   const server=http.createServer((req,res)=>res.end(req.url==='/health'?'kiponema-community-v1':''))
   server.listen(port,'127.0.0.1')
   await once(server,'listening')
   instance=server;port=server.address().port
   return server
  }
 }
 try{
  await launch(runtime,service)
  service.origin+=':'+port
  await launch(runtime,service)
  assert.equal(stopped,1)
  assert.equal(created,1)
  assert.equal(opened.length,2)
  assert.equal(opened[1],service.origin+'/')
  await menu[0].click()
  assert.equal(opened.length,3)
  menu[2].click()
  assert.equal(stopped,2)
 }finally{app.emit('before-quit');instance?.close()}
 assert.equal(created,0)
})
test('Локальные правки и MCP используют одну транзакционную базу, без изменения снимка',async()=>{
 const {createWorkspace}=require('./workspace.cjs')
 const {project,inspect}=require('./owner.cjs')
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'kiponema-db-'))
 const root=path.join(home,'KiponemaCommunity');fs.mkdirSync(root)
 const id='memory-'+'a'.repeat(64),box={id,name:'Тест',available:true}
 const snap={box,boxes:[box],defaultBoxId:id,etag:'initial',clusters:[{id:'cluster:x',title:'Книги',parentIds:[],relatedClusterIds:[],memberIds:['a'],revision:1,coreIdea:''}],
 items:[{id:'a',title:'Архив',summary:'Исходный текст',details:[],related:[],tags:[],revision:1,updatedAt:'2026-01-01'}]}
 const f=path.join(root,id+'.snapshot')
 fs.writeFileSync(f,JSON.stringify(snap))
 const index=inspect(root),raw=JSON.stringify(index)
 fs.writeFileSync(path.join(root,'owner-index.json'),raw)
 const base=()=>({...project(snap),boxes:index.boxes.map(b=>({...b,ready:true})),version:require('crypto').createHash('sha256').update(raw).digest('hex')+id})
 const create=()=>createWorkspace(path.join(root,'local.sqlite'),base)
 let ws=create(),client=new Client({name:'test',version:'1'})
 try{
 const d=ws.read(id)
 assert.throws(()=>ws.apply(id,{version:d.version,createBox:'Идеи'}),/единая память/)
 const a=ws.apply(id,{version:d.version,areaEdit:{index:1,title:'Курс',icon:'BookOpen',parentIds:['cluster:x']}})
 const area=a.areaInfo[1]
 assert.equal(area.iconMode,'manual')
 assert.throws(()=>ws.apply(id,{version:d.version,node:d.nodes[0]}))
 assert.throws(()=>ws.apply(id,{version:a.version,areaEdit:{index:0,title:'Цикл',parentIds:[area.id]}}))
 const c=ws.apply(id,{version:a.version,node:{title:'Экзамен',text:'Текст [[a|Архив]]',area:'Курс',extraAreas:['Книги'],tags:['тег']}})
 assert.deepEqual(c.nodes[1].links,['a'])
 const moved=ws.apply(id,{version:c.version,node:{...c.nodes[1],area:'Книги',extraAreas:[],text:'Новый текст'}})
 assert.deepEqual(moved.nodes[1].links,[])
 const saved=ws.apply(id,{version:moved.version,node:{...moved.nodes[0],links:[moved.nodes[1].id]}})
 const renamed=ws.apply(id,{version:saved.version,areaEdit:{index:0,title:'Библиотека',relatedClusterIds:[area.id]}})
 ws.close();ws=create()
 assert.equal(ws.read(id).nodes[0].area,'Библиотека')
 assert.equal(ws.read(id).areaInfo[0].memberIds.length,2)
 assert.deepEqual(ws.read(id).nodes[0].links,[c.nodes[1].id])
 assert.throws(()=>ws.read('memory-'+'b'.repeat(64)))
 await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve('garden.cjs')],env:{LOCALAPPDATA:home,KIPONEMA_COMMUNITY_VAULT:''}}))
 const call=async(name,args)=>{const res=await client.callTool({name,arguments:args});if(res.isError)throw Error(res.content[0].text);return JSON.parse(res.content[0].text)}
 assert.equal((await call('brain_boxes_list',{})).boxes.length,1)
 const full=await call('brain_read',{boxId:id,kind:'items',view:'full'})
 assert.equal(full.entries.length,2)
 assert.equal(full.etag,renamed.version)
 const tools=(await client.listTools()).tools
 assert.equal(tools.length,8)
 assert(Buffer.byteLength(JSON.stringify(tools))<8000)
 assert.equal(tools.filter(t=>!t.annotations.readOnlyHint).length,1)
 const brief=await call('brain_read',{boxId:id,kind:'items'})
 assert(brief.entries.every(n=>n.contextPartial&&!('details' in n)&&!('sourcePath' in n)))
 assert(JSON.stringify(brief).length<JSON.stringify(full).length)
 const fuzzy=await call('brain_read',{boxId:id,query:'Экзамен расписание'})
 assert.equal(fuzzy.searchMode,'partial')
 assert.equal(fuzzy.entries[0].title,'Экзамен')
 assert.equal((await call('brain_read',{boxId:id,query:'Экзамен расписание',searchMode:'text'})).totalMatched,0)
 const checkFailure=async(op,pattern)=>{
  await assert.rejects(()=>call('brain_write_batch',{boxId:id,reason:'test',requestId:'invalid',expectedEtag:full.etag,operations:[op]}),pattern)
  assert.equal(ws.read(id).version,full.etag)
 }
 await checkFailure({kind:'cluster',id:area.id,title:'Ошибочная правка'},/REVISION_REQUIRED operations\[0\].revision/)
 await checkFailure({kind:'item',id:'a',revision:100,title:'Проверка'},/REVISION_CONFLICT/)
 await checkFailure({kind:'item',id:'a',revision:1,surprise:'test'},/INVALID_INPUT operations\[0\].*surprise/)
 await checkFailure({kind:'item',id:'test',create:true,title:'Без области'},/AREA_REQUIRED/)
 await checkFailure({kind:'item',id:'a',revision:1},/EMPTY_UPDATE/)
 await assert.rejects(()=>call('brain_read',{boxId:id,expectedEtag:'wrong'}),/VERSION_CONFLICT/)
 await assert.rejects(()=>call('brain_read',{boxId:id,archve:'only'}),/INVALID_INPUT.*archve/)
 const h0=await call('brain_history',{boxId:id,itemId:'a'})
 const h1=await call('brain_history',{boxId:id,itemId:'a',view:'full'})
 assert(h0.entries.length&&h0.entries[0].before.contextPartial)
 assert(!('text' in h0.entries[0].before)&&'text' in h1.entries[0].before)
 assert((await call('brain_icons',{boxId:id,query:'сервер'})).names.includes('Server'))
 const req={boxId:id,requestId:'new-note',reason:'Проверка',expectedEtag:full.etag,operations:[
  {kind:'item',id:'n2',create:true,title:'Запись',summary:'Текст',areaIds:['cluster:new'],related:['a']},
  {kind:'cluster',id:'cluster:new',create:true,title:'Письма',icon:'Mail'}]}
 const receipt=await call('brain_write_batch',req)
 assert.equal(receipt.status,'applied')
 assert.deepEqual(await call('brain_write_batch',req),receipt)
 await assert.rejects(()=>call('brain_write_batch',{...req,requestId:'other'}))
 await assert.rejects(()=>call('brain_write_batch',{...req,requestId:'manual',expectedEtag:receipt.etag,operations:[{kind:'area',id:area.id,revision:1,icon:'House'}]}))
 assert.equal(ws.read(id).areaInfo[2].icon,'Mail')
 assert.equal(ws.read(id).nodes.length,3)
 assert.equal(ws.read(id).version,receipt.etag)
 const after=ws.apply(id,{version:receipt.etag,node:ws.read(id).nodes[1],remove:true})
 assert.deepEqual(after.nodes[0].links,[])
 assert.equal(after.history[0].before.id,'a')
 assert.equal(fs.readFileSync(f,'utf8'),JSON.stringify(snap))
 const server=await require('./server.cjs').start(0,{enabled:()=>true,readOwner:ws.read,updateOwner:ws.apply,picture:ws.picture})
 try{
  const origin='http://127.0.0.1:'+server.address().port
  const url=origin+'/api/map?box='+id
  const headers={'Content-Type':'application/json',Origin:origin}
  const input={method:'POST',headers,body:JSON.stringify({createBox:'Новый',version:after.version})}
  const route=origin+'/api/map'
  const bookmark=await fetch(origin+'/?box='+id,{redirect:'manual'})
  assert.equal(bookmark.headers.get('location'),'/')
  assert.equal((await fetch(origin+'/')).status,200)
  assert.equal((await fetch(route,input)).status,400)
  assert.equal((await fetch(url,input)).status,400)
  assert.equal((await fetch(route+'?box=unknown',input)).status,404)
  assert.equal((await fetch(url,{...input,headers:{...headers,Origin:'https://example.org'}})).status,403)
  const memory=await (await fetch(route)).json()
  assert.equal(memory.readOnly,false)
  assert.equal(memory.preferenceKey,id)
  for(const k of ['boxes','boxId','boxName'])assert.equal(k in memory,false)
  assert.equal(memory.config.mcpServers['kiponema-local'].args.length,1)
  const post=async payload=>(await fetch(route,{method:'POST',headers,body:JSON.stringify(payload)})).json()
  const area=await post({version:memory.version,areaEdit:{title:'Наука',index:memory.areas.length,icon:'Microscope'}})
  const first=await post({version:area.version,node:{title:'Статья',text:'Первая',area:'Наука'}})
  const article=first.nodes.at(-1)
  const next=await post({version:first.version,node:{title:'Обзор',text:'Итог',area:'Наука',links:[article.id]}})
  assert.deepEqual(next.nodes.at(-1).links,[article.id])
  assert.equal((await fetch(route,{method:'POST',headers,body:JSON.stringify({version:first.version,node:article})})).status,400)
  const edited=await post({version:next.version,node:{...article,text:'После правки'}})
  assert.equal(edited.nodes.find(n=>n.id===article.id).text,'После правки')
  const remote=await call('brain_read',{boxId:id,kind:'items',view:'full',ids:[article.id]})
  assert.equal(remote.entries[0].summary,'После правки')
  assert.equal(edited.areaInfo.at(-1).icon,'Microscope')
  const conf=await post({action:'config'})
  assert(conf.full.mcpServers['kiponema-local'].args[0].endsWith('garden.cjs'))
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aV8AAAAASUVORK5CYII='
  const n=edited.nodes.find(n=>n.id===article.id)
  const upload=await post({version:edited.version,node:{...n,pictures:[{name:'a.png',data:png}],folders:[home]}})
  const savedNote=upload.nodes.find(x=>x.id===n.id)
  assert(savedNote.created&&savedNote.updated>=savedNote.created)
  assert.deepEqual(savedNote.localPaths,[home])
  const hash=savedNote.pictures[0].hash
  assert.equal((await post({action:'picture',id:n.id,hash})).data,png)
  assert.equal((await fetch(route,{method:'POST',headers,body:JSON.stringify({action:'picture',id:'unknown',hash})})).status,400)
  const {openFolder}=require('./materials.cjs')
  assert.equal(openFolder(savedNote,home,x=>x),fs.realpathSync.native(home))
  assert.throws(()=>openFolder(savedNote,os.homedir(),()=>true))
  const recent=await call('brain_recent',{boxId:id})
  assert(recent.entries.some(x=>x.id===n.id&&x.createdAt&&x.updatedAt.includes('T')))
  const archived=await post({version:upload.version,node:{...savedNote,archived:true}})
  const found=await call('brain_read',{boxId:id,archive:'only'})
  assert.equal(found.entries[0].id,n.id)
  assert.equal(found.entries[0].archived,true)
  assert.equal(found.entries[0].decisionState,'cancelled')
  assert.equal((await call('brain_read',{boxId:id,ids:[n.id]})).entries.length,0)
  assert.equal((await call('brain_history',{boxId:id,itemId:n.id})).entries.length,0)
  assert((await call('brain_history',{boxId:id,itemId:n.id,includeArchive:true})).entries.length)
  assert(!(await call('brain_context',{boxId:id})).entries.some(x=>x.id===n.id))
  await assert.rejects(()=>call('brain_duplicates',{boxId:id,itemId:n.id}))
  assert(!(await call('brain_read',{boxId:id,kind:'clusters',view:'full'})).entries.some(c=>c.memberIds.includes(n.id)))
  assert(!(await post({action:'duplicates',draft:{title:n.title}})).entries.some(p=>p.first===n.id))
  await assert.rejects(()=>post({action:'search',query:n.title,scope:'unknown'}))
  assert(!(await call('brain_recent',{boxId:id})).entries.some(x=>x.id===n.id))
  assert(!(await call('brain_read',{boxId:id,kind:'items'})).entries.some(x=>x.id===n.id))
  const overview=archived.nodes.find(x=>x.title==='Обзор')
  const preserve={boxId:id,expectedEtag:archived.version,requestId:'hidden-link',reason:'test',operations:[
   {kind:'item',id:overview.id,revision:overview.revision,related:[]}]}
  const hiddenReceipt=await call('brain_write_batch',preserve)
  assert.deepEqual(await call('brain_write_batch',preserve),hiddenReceipt)
  const visibleOverview=await call('brain_read',{boxId:id,ids:[overview.id],view:'full'})
  assert(!visibleOverview.entries[0].related.includes(n.id))
  const restored=await call('brain_write_batch',{boxId:id,expectedEtag:hiddenReceipt.etag,requestId:'restore',reason:'test',operations:[{kind:'item',id:n.id,revision:found.entries[0].revision,archived:false}]})
  const again=ws.read(id).nodes.find(x=>x.id===n.id)
  assert(!again.archived)
  assert.equal(again.pictures[0].hash,hash)
  assert.equal(restored.status,'applied')
  assert(ws.read(id).nodes.find(x=>x.title==='Обзор').links.includes(n.id))
  const context=await call('brain_context',{boxId:id,clusterId:edited.areaInfo.at(-1).id,limit:4})
  assert(context.entries.length>=2&&context.entries.every(n=>!n.archived&&n.decisionState==='current'))
  const draft=await call('brain_duplicates',{boxId:id,draft:{title:again.title},includeArchive:true})
  assert(draft.entries.some(p=>p.first.id===again.id))
  const cloned=await post({version:restored.etag,node:{title:again.title,area:'Библиотека',text:'Дополнительное описание',tags:['важно'],links:['a']}})
  const keep=cloned.nodes.at(-1)
  const mentions=await post({version:cloned.version,node:{title:'Связи',area:'Курс',text:'[['+again.id+'|Перейти]]'}})
  const pairs=await call('brain_duplicates',{boxId:id,expectedEtag:mentions.version})
  assert(pairs.entries.some(p=>[p.first.id,p.second.id].includes(keep.id)&&p.reason==='title'))
  assert((await post({action:'duplicates'})).entries.length)
  const op={kind:'merge',keep:keep.id,other:again.id,keepRevision:keep.revision,otherRevision:again.revision}
  const mergeInput={boxId:id,requestId:'pair',reason:'test',expectedEtag:mentions.version,operations:[op]}
  await assert.rejects(()=>call('brain_write_batch',{...mergeInput,operations:[{...op,otherRevision:1}]}))
  const result=await call('brain_write_batch',mergeInput)
  assert.deepEqual(await call('brain_write_batch',mergeInput),result)
  const readMerged=ws.read(id)
  const kept=readMerged.nodes.find(n=>n.id===keep.id),old=readMerged.nodes.find(n=>n.id===again.id)
  assert(kept.details.includes(again.text)&&kept.pictures[0].hash===hash&&kept.folders.includes(home))
  assert(kept.areaIds.includes(again.areaIds[0])&&kept.areaIds.includes(keep.areaIds[0]))
  assert.equal(old.mergedInto,keep.id);assert(old.archived)
  assert.deepEqual(readMerged.nodes.at(-1).links,[keep.id])
  assert.equal(readMerged.nodes.at(-1).text,'[['+keep.id+'|Перейти]]')
  assert((await call('brain_read',{boxId:id,archive:'only'})).entries.some(x=>x.id===again.id))
  assert(!(await call('brain_context',{boxId:id})).entries.some(x=>x.id===again.id))
  const undo=await call('brain_write_batch',{...mergeInput,requestId:'undo',expectedEtag:result.etag,operations:[{kind:'undoMerge',batch:result.batch}]})
  const restoredPair=ws.read(id)
  assert.equal(restoredPair.nodes.at(-1).text,mentions.nodes.at(-1).text)
  assert.deepEqual(restoredPair.nodes.at(-1).links,[again.id])
  assert(!restoredPair.nodes.find(n=>n.id===again.id).archived)
  const repeat=await post({version:undo.etag,review:{...op,keepRevision:kept.revision+1,otherRevision:old.revision+1}})
  const editAfter=await post({version:repeat.version,node:{...repeat.nodes.at(-1),title:'Свежая правка'}})
  await assert.rejects(()=>call('brain_write_batch',{...mergeInput,requestId:'stale',expectedEtag:editAfter.version,operations:[{kind:'undoMerge',batch:repeat.batch}]}))
  assert.equal(ws.read(id).nodes.at(-1).title,'Свежая правка')
  const changed=editAfter.nodes.at(-1)
  const status=async(key,etag,n,decisionState,supersededBy=[])=>call('brain_write_batch',{boxId:id,requestId:key,reason:'test',expectedEtag:etag,operations:[{kind:'item',id:n.id,revision:n.revision,decisionState,supersededBy,decisionReason:'Отметка для проверки'}]})
  await assert.rejects(()=>status('self',editAfter.version,changed,'replaced',[changed.id]))
  await assert.rejects(()=>status('missing',editAfter.version,changed,'replaced',['missing']))
  const retired=await status('replace',editAfter.version,changed,'replaced',[keep.id])
  const historyNote=(await call('brain_read',{boxId:id,ids:[changed.id],archive:'only',view:'full'})).entries[0]
  assert.equal(historyNote.archived,true)
  assert.equal(historyNote.decisionReason,'Отметка для проверки')
  assert.deepEqual(historyNote.supersededBy,[keep.id])
  assert.deepEqual(historyNote.related,changed.links)
  assert(!(await call('brain_recent',{boxId:id})).entries.some(x=>x.id===changed.id))
  assert((await call('brain_read',{boxId:id,decisionState:'replaced'})).entries.some(x=>x.id===changed.id))
  await assert.rejects(()=>status('defer',retired.etag,historyNote,'deferred'))
  const later=await status('cancel',retired.etag,historyNote,'cancelled')
  const past=await call('brain_read',{boxId:id,archive:'only',decisionState:'cancelled',query:changed.title})
  assert(past.entries.some(x=>x.id===changed.id)&&past.entries.every(x=>x.decisionState==='cancelled'))
  assert(!(await call('brain_read',{boxId:id,query:changed.title,decisionState:'all'})).entries.some(x=>x.id===changed.id))
  const delayed=ws.read(id).nodes.at(-1)
  assert.equal(delayed.archived,true)
  assert.equal(delayed.decisionState,'cancelled')
  await status('back',later.etag,delayed,'current')
  assert.equal(ws.read(id).nodes.at(-1).archived,false)
  assert.deepEqual(ws.read(id).nodes.at(-1).supersededBy,[])
  const cluster=(await call('brain_read',{boxId:id,ids:['cluster:new'],view:'full'})).entries[0]
  const change={boxId:id,reason:'test',requestId:'cluster-alias',expectedEtag:ws.read(id).version,
   operations:[{kind:cluster.kind,id:cluster.id,revision:cluster.revision,coreIdea:'Краткое описание'}]}
  const applied=await call('brain_write_batch',change)
  assert.deepEqual(await call('brain_write_batch',change),applied)
  assert.equal(ws.read(id).areaInfo.find(c=>c.id===cluster.id).coreIdea,'Краткое описание')
  assert.equal((await call('brain_read',{boxId:id,kind:'items',limit:1})).nextOffset,1)
  const src=ws.read(id).nodes.find(n=>n.id==='n2')
  const added=ws.read(id).nodes.find(n=>n.id!==src.id&&!src.links.includes(n.id)&&!n.archived)
  const append={boxId:id,requestId:'link-only',reason:'test',expectedEtag:applied.etag,
   operations:[{kind:'item',id:src.id,revision:src.revision,addRelated:[added.id,added.id]}]}
  await assert.rejects(()=>call('brain_write_batch',{...append,operations:[{...append.operations[0],related:[]}]}),/LINK_MODE/)
  const linked=await call('brain_write_batch',append)
  assert.deepEqual(await call('brain_write_batch',append),linked)
  assert.deepEqual(ws.read(id).nodes.find(n=>n.id===src.id).links,[...src.links,added.id])
  assert.equal(ws.read(id).nodes.find(n=>n.id===added.id).revision,added.revision)


  const library=require('./boxes.cjs').catalog(root,box)
  assert.throws(()=>library.migratePrimary(ws,id,'wrong'),/VERSION_CONFLICT/)
  assert.equal(ws.read(id).version,linked.etag)
  const migrated=library.migratePrimary(ws,id,linked.etag)
  assert(migrated.verified)
  assert.throws(()=>ws.read(id))
  assert.equal(library.list().entries.length,1)
  assert.equal(library.find(id,true).file,migrated.target)
  assert.equal(library.use(library.find(id),w=>w.picture(hash)),png)
  assert.deepEqual(await call('brain_write_batch',append),linked)
  const live=await call('brain_recent',{boxId:id})
  assert.notEqual(live.etag,linked.etag)
  const written=await call('brain_write_batch',{boxId:id,expectedEtag:live.etag,requestId:'portable',reason:'test',operations:[{kind:'area',create:true,id:'portable',title:'После переноса'}]})
  assert.equal(written.status,'applied')
  assert.equal(library.use(library.find(id),w=>w.read(id).version),written.etag)



 }finally{server.close()}
 }finally{ws.close();await client.close()}
})
test('Тема применяется до первой отрисовки карты и справочных страниц',()=>{
 const vm=require('node:vm')
 const asset=name=>fs.readFileSync(path.join(__dirname,'garden',name),'utf8')
 const script=new vm.Script(asset('theme.js'))
 for(const name of ['app.html','guide.html','vault.html']){
  const html=asset(name)
  assert.match(html,/<script src="\/theme.js"><\/script>.*theme.css/s)
  assert.ok(html.indexOf('/theme.js')<html.indexOf('rel="stylesheet"'))
 }
 for(const [stored,legacy,expected] of [
  ['"dark"','light','dark'],['"light"','dark','light'],['"soft"',null,'dark'],
  ['"vivid"',null,'light'],[null,'soft','dark'],['invalid','dark','dark'],[null,null,'light']
 ]){
  const document={documentElement:{dataset:{}}}
  script.runInNewContext({document,localStorage:{getItem:key=>key==='kip-theme'?stored:legacy}})
  assert.equal(document.documentElement.dataset.theme,expected)
 }
})
test('WebAssembly размещает все узлы и сохраняет направленные связи',()=>{
 const out=path.join(os.tmpdir(),'kiponema-wasm-'+require('node:crypto').randomUUID()+'.cjs')
 require('esbuild').buildSync({entryPoints:['ui/graph.jsx'],bundle:true,platform:'node',outfile:out})
 try{
  const {installLayout,indexOf,arrange}=require(out)
  const instance=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync('garden/layout.wasm')))
  let called=0
  installLayout({...instance.exports,layout(...args){called++;instance.exports.layout(...args)}})
  const areas=Array.from({length:27},(_,i)=>'Group '+i)
  const nodes=Array.from({length:405},(_,i)=>({id:String(i),title:'Test '+i,area:areas[i%areas.length],links:[String((i+1)%405),String((i+27)%405)]}))
  Object.assign(nodes[1],{archived:true,decisionState:'replaced'})
  Object.assign(nodes[2],{archived:true,decisionState:'cancelled'})
  const index=indexOf({areas,nodes,areaInfo:[]})
  for(const [area,focus] of [[null,null],[areas[0],null],[null,'0']]){
   const {pts,paths,linkCount}=arrange(index,area,focus,1200,680)
   const ids=new Set(pts.map(p=>p.id))
   if(!area&&!focus){
    assert.equal(pts.find(p=>p.id==='1').past,'Заменено')
    assert.equal(pts.find(p=>p.id==='2').past,'Отменено')
    assert.equal(pts.filter(p=>p.past).length,2)
    assert.notEqual(pts.find(p=>p.id==='1').c,pts.find(p=>p.id==='28').c)
   }
   const expected=index.edges.filter(([a,b])=>ids.has(a.id)&&ids.has(b.id)).map(([a,b])=>[a.id,b.id])
   assert.deepEqual(paths.filter(([a])=>a.n).map(([a,b])=>[a.id,b.id]),expected)
   assert.equal(linkCount,expected.length)
   assert.equal(pts.length,focus?5:area?15:405)
   assert(pts.every(p=>Number.isFinite(p.x+p.y)&&p.x>=0&&p.x<=1200&&p.y>=0&&p.y<=680))
  }
  assert.equal(called,3)
 }finally{fs.unlinkSync(out)}
})
test('Kestrel отдаёт WASM и отклоняет запрос с чужого сайта',async()=>{
 const {start}=require('./server.cjs')
 const server=await start(0)
 try{
  const origin='http://127.0.0.1:'+server.address().port
  const response=await fetch(origin+'/layout.wasm')
  assert.equal(response.headers.get('content-type'),'application/wasm')
  assert(response.headers.get('content-security-policy').includes("'wasm-unsafe-eval'"))
  assert((await WebAssembly.instantiateStreaming(response)).instance.exports.layout)
  assert.equal((await fetch(origin+'/api/map',{headers:{Origin:'https://example.org'}})).status,403)
  assert.equal((await fetch(origin+'/owner-index.json')).status,404)
  await assert.rejects(()=>start(server.address().port),{code:'EADDRINUSE'})
 }finally{server.close()}
})

test('Обновление принимается только из стабильного релиза с готовым ZIP',async()=>{
 const {newer,latest}=require('./launcher/update.cjs')
 assert(newer('v0.10.0','0.0.1'))
 assert(!newer('v0.0.1','0.0.1'))
 assert(!newer('v1.2.3-beta','0.0.1'))
 const stub=fields=>async()=>({ok:true,json:async()=>({tag_name:'v999.0.0',assets:[{name:'Kiponema-Windows-x64.zip',state:'uploaded',size:100,digest:'sha256:'+'a'.repeat(64)}],...fields})})
 await assert.rejects(()=>latest(stub({assets:[{name:'Kiponema-Windows-x64.zip',state:'uploaded'}]})))
 assert.equal(await latest(stub({draft:true})),null)
 assert.equal(await latest(stub({prerelease:true})),null)
 assert.equal(await latest(stub({tag_name:'v5.0.0/other'})),null)
 assert.match((await latest(stub({}))).url,/^https:\/\/github\.com\/nikita4yb-arch\/Kiponema-open-source\/releases\/download\/v999\.0\.0\/Kiponema-Windows-x64\.zip$/)
})
test('Камера и расположение групп устойчивы к большому смещению',()=>{
 const out=path.join(os.tmpdir(),'kiponema-pack-'+require('node:crypto').randomUUID()+'.cjs')
 require('esbuild').buildSync({entryPoints:['ui/graph.jsx'],bundle:true,platform:'node',outfile:out})
 try{
  const {boundCamera,indexOf,arrange,installLayout}=require(out)
  installLayout(new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync('garden/layout.wasm'))).exports)
  assert.deepEqual(boundCamera([1e5,-1e5,1],1200,800),[90,-60,1])
  const areas=Array.from({length:45},(_,i)=>'Example '+i)
  const nodes=Array.from({length:543},(_,i)=>({id:String(i),title:'Text '+i,area:areas[i<95?0:i%45],links:[]}))
  for(const [w,h] of [[1350,740],[600,590],[350,560]]){
   const map=arrange(indexOf({areas,nodes}),null,null,w,h)
   assert.equal(map.pts.length,543)
   assert(new Set(map.hubs.map(p=>Math.round(p.y))).size>28)
   assert(map.pts.every(p=>p.x>0&&p.x<w&&p.y>0&&p.y<h))
  }
 }finally{fs.unlinkSync(out)}
})

test('Автообновление проверяет архив и переключает версию только после полной распаковки',async()=>{
 const {member,stage,candidate}=require('./launcher/update.cjs')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kiponema-update-'))
 const app=path.join(dir,'Kiponema/resources/app')
 for(const file of ['Kiponema.exe','resources/app/electron.cjs','resources/app/garden.cjs','resources/app/bridge.cjs','resources/app/runtime/Kiponema.exe','resources/app/server.cjs','resources/app/garden/app.html']){
  const dst=path.join(dir,'Kiponema',file)
  fs.mkdirSync(path.dirname(dst),{recursive:true});fs.writeFileSync(dst,'placeholder')
 }
 fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({productName:'Kiponema Community',version:'999.0.0'}))
 const zip=path.join(dir,'test.zip')
 require('node:child_process').execFileSync('tar.exe',['-a','-cf',zip,'-C',dir,'Kiponema'])
 const data=fs.readFileSync(zip),root=path.join(dir,'stage')
 const digest='sha256:'+require('node:crypto').createHash('sha256').update(data).digest('hex')
 const update={tag:'v999.0.0',digest,size:data.length,url:'https://github.com/nikita4yb-arch/Kiponema-open-source/releases/download/v999.0.0/Kiponema-Windows-x64.zip'}
 const request=async url=>({url,ok:true,body:require('node:stream').Readable.from([data])})
 for(const name of ['Kiponema/../escape','Kiponema/file:stream','Kiponema/CON','outside'])assert.throws(()=>member(root,name))
 await assert.rejects(()=>stage({...update,digest:'sha256:'+'0'.repeat(64)},root,request))
 assert.equal(candidate(root),null)
 await stage(update,root,request)
 assert.equal(candidate(root),path.join(root,update.tag,'Kiponema','Kiponema.exe'))
 fs.writeFileSync(path.join(root,update.tag,'.failed'),'')
 assert.equal(candidate(root),null)
})

test('Кнопка обновления и отложенный перезапуск',async()=>{
 const {check}=require('./launcher/update.cjs')
 const dialogs=[],runs=[],events=[]
 const mock={latest:async()=>({tag:'v101.0.0'}),stage:async()=>events.push('checked'),candidate:()=> 'updated.exe'}
 let response=1
 const dialog={showMessageBox:async opts=>{dialogs.push(opts);events.push('dialog');return {response}}}
 const restart=async exe=>runs.push(exe)
 await check({dialog,restart},false,mock)
 assert.deepEqual(events,['checked','dialog'])
 assert.equal(dialogs[0].cancelId,1)
 assert.deepEqual(dialogs[0].buttons,['Обновить и перезапустить','Позже'])
 await check({dialog,restart},false,mock)
 assert.equal(dialogs.length,1);assert.deepEqual(runs,[])
 response=0
 await check({dialog,restart},true,mock)
 assert.deepEqual(runs,['updated.exe'])
 await check({dialog,restart},true,{...mock,stage:async()=>{throw Error('failed')}})
 assert.equal(dialogs.at(-1).type,'warning');assert.equal(runs.length,1)
})

test('Карта ждёт остановки курсора, повторно использует раскладку и находит точки после масштабирования',async()=>{
 const out=path.join(os.tmpdir(),'kiponema-pointer-'+require('node:crypto').randomUUID()+'.cjs')
 require('esbuild').buildSync({bundle:true,platform:'node',outfile:out,stdin:{resolveDir:__dirname,contents:
  "export {hoverIntent} from './ui/motion'; export {indexOf,layoutFor,pointIndex} from './ui/graph'"}})
 try{
  const {hoverIntent,indexOf,layoutFor,pointIndex}=require(out)
  const log=[],intent=hoverIntent(id=>log.push(id),15)
  const pointer={clientX:2,clientY:5,pointerType:'mouse',buttons:0}
  const rest=()=>new Promise(r=>setTimeout(r,35))
  for(let i=0;i<80;i++)intent.track(String(i),{...pointer,clientX:i*7})
  intent.clear()
  await rest()
  assert.deepEqual(log,[])
  intent.track('a',pointer);intent.track('b',pointer)
  assert.deepEqual(log,[])
  await rest()
  assert.deepEqual(log,['b'])
  intent.track('b',pointer);intent.track('c',{...pointer,buttons:1})
  intent.track('d',{...pointer,pointerType:'touch'})
  intent.track('e',pointer);intent.cancel()
  await rest()
  assert.deepEqual(log,['b',null])
  const areas=['A','B'],nodes=Array.from({length:32},(_,i)=>({id:String(i),title:'Test '+i,area:areas[i%2],links:[String((i+1)%32)]}))
  const idx=indexOf({areas,nodes})
  const layout=layoutFor(idx,null,null,950,690)
  const detail=layoutFor(idx,'A',null,950,690)
  assert.equal(detail.pts.length,16)
  assert.equal(layoutFor(idx,null,null,950,690),layout)
  assert.notEqual(layoutFor(indexOf({areas,nodes}),null,null,950,690),layout)
  assert.notEqual(layoutFor(idx,null,null,900,690),layout)
  const hit=pointIndex(layout.pts)
  for(const [i,p] of layout.pts.entries())for(const z of [.78,1,2,5]){
   const radius=Math.max(8,p.r*Math.min(1.25,Math.sqrt(z))+3)/z
   for(const offset of [-radius,0,radius])assert(hit(p.x+offset,p.y-offset).includes(i))
  }
 }finally{fs.unlinkSync(out)}
})

test('Размер записей учитывает UTF-8, общие картинки и не меняет сохраняемые данные',async()=>{
 const {measure,weight,formatSize}=await import('./ui/size.js')
 const nodes=['Ёж','Тест'].map(title=>({title,pictures:[{hash:'same'}]}))
 const raw=JSON.stringify(nodes)
 measure({nodes,storage:{pictures:{same:1024}}})
 const [a,b]=nodes.map(n=>Buffer.byteLength(JSON.stringify(n)))
 assert.equal(weight([nodes[0]]),a+1024)
 assert.equal(weight(nodes),a+b+1024)
 assert.equal(JSON.stringify(nodes),raw)
 assert.equal(formatSize(1024),'1\u00a0КиБ')
})

test('Ящики SQLite, JSON, изоляция вкладок и отзыв MCP без переподключения',async()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'kiponema-boxes-'))
 const root=path.join(home,'KiponemaCommunity')
 const lib=require('./boxes.cjs').catalog(root)
 const [one]=lib.list().entries
 const two=lib.empty('Второй').id
 assert.equal(lib.list().entries.length,2)
 assert.equal(lib.find(null).id,one.id)
 assert.equal(lib.find(two).mcp,false)
 const clients=[]
 const oldHome=process.env.KIPONEMA_COMMUNITY_VAULT,oldApp=process.env.LOCALAPPDATA
 process.env.KIPONEMA_COMMUNITY_VAULT=''
 process.env.LOCALAPPDATA=home
 const ownerPath=require.resolve('./owner.cjs'),prev=require.cache[ownerPath]
 delete require.cache[ownerPath]
 const source=require('./owner.cjs')
 require.cache[ownerPath]=prev
 const server=await require('./server.cjs').start(0,source)
 const origin='http://127.0.0.1:'+server.address().port
 async function api(id,data){
  const r=await fetch(origin+'/api/map?box='+id,data?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  if(!r.ok)throw Error(await r.text())
  return r.json()
 }
 try{
  const beforeRename=await api(two)
  lib.permit(two,true)
  fs.renameSync(lib.find(two).file,path.join(lib.dir,'Курс.2026.KIPONEMA'))
  const blank=await api(two)
  assert.equal(blank.currentName,'Курс.2026')
  assert.equal(blank.version,beforeRename.version)
  assert.notEqual(blank.viewVersion,beforeRename.viewVersion)
  assert.equal(source.listBoxes(true).boxes[0].name,'Курс.2026')
  assert.equal((await api(two,{action:'exportBox'})).name,'Курс.2026')
  lib.permit(two,false)
  const area=await api(two,{version:blank.version,areaEdit:{index:0,title:'Тема'}})
  const first=await api(two,{version:area.version,node:{title:'Заметка',text:'Мой текст',area:'Тема',pictures:[{name:'тест',data:'data:image/png;base64,iVBORw0KGgo='}]}})
  const next=await api(two,{version:first.version,node:{...first.nodes[0],text:'Изменено'}})
  await assert.rejects(api(two,{version:first.version,node:first.nodes[0]}))
  assert.equal((await api(one.id)).nodes.length,0)
  const data=await api(two,{action:'exportBox'})
  assert.equal(data.history[0].before.text,'Мой текст')
  const copy=await api(two,{action:'importBox',data,filename:'Материалы курса.json'})
  const restored=await api(copy.id)
  assert.equal(restored.currentName,'Материалы курса')
  assert.equal(restored.nodes[0].text,'Изменено')
  assert.equal(restored.nodes[0].area,'Тема')
  assert.equal(restored.history.length,1)
  assert.equal(restored.storage.pictures[first.nodes[0].pictures[0].hash],8)
  assert.notEqual(restored.version,next.version)
  await assert.rejects(api(two,{action:'importBox',data:{...data,areas:[]}}))
  assert.equal(lib.list().entries.length,3)
  for(const name of ['garden','bridge']){
   const c=new Client({name:'boxes',version:'1'})
   clients.push(c)
   await c.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(name+'.cjs')],env:{LOCALAPPDATA:home,KIPONEMA_COMMUNITY_VAULT:''}}))
   const call=async(tool,args={})=>{
    const r=await c.callTool({name:tool,arguments:args})
    if(r.isError)throw Error(r.content[0].text)
    return JSON.parse(r.content[0].text)
   }
   const read=id=>name==='garden'?call('brain_read',{boxId:id}):call('search_notes',{boxId:id,query:'Заметка'})
   const allow=enabled=>api(one.id,{action:'permit',id:two,enabled})
   assert.equal((await call('brain_boxes_list')).boxes.length,0)
   await assert.rejects(read(two))
   await allow(true)
   assert.deepEqual((await call('brain_boxes_list')).boxes.map(b=>b.id),[two])
   await read(two)
   await assert.rejects(read(copy.id))
   await allow(false)
   await assert.rejects(read(two))
   if(name==='garden'){
    await assert.rejects(call('brain_write_batch',{boxId:two,reason:'test',expectedEtag:next.version,requestId:'deny',operations:[{kind:'area',id:'another',create:true,title:'Новая'}]}),/недоступен/)
   }
   assert.equal((await api(two)).nodes[0].text,'Изменено')
  }
  const previous=lib.find(two)
  const rename=(filename,name)=>api(one.id,{action:'renameBox',id:two,filename,name})
  const originalBytes=fs.readFileSync(previous.file)
  lib.permit(two,true)
  for(const bad of ['../тест','CON','  ','a:b','Тема.','a\\b',one.name]){
   await assert.rejects(rename(previous.filename,bad))
  }
  await rename(previous.filename,'Курс физики.kiponema')
  const renamed=lib.find(two,true)
  assert.equal(renamed.name,'Курс физики')
  assert.equal(fs.existsSync(previous.file),false)
  assert.deepEqual(fs.readFileSync(renamed.file),originalBytes)
  assert.equal((await api(two)).currentName,renamed.name)
  assert.equal((await api(two)).version,next.version)
  await assert.rejects(rename(previous.filename,'Другая версия'))
  await rename(renamed.filename,'курс физики')
  assert.equal(lib.find(two,true).name,'курс физики')
  await rename(lib.find(two).filename,previous.name)
  lib.permit(two,false)
  const cleaned=await api(two,{action:'createBox',name:'Тест.kipanema.KIPONEMA.kipanema'})
  assert.equal(lib.find(cleaned.id).filename,'Тест.kiponema')
  await api(two,{action:'renameBox',id:cleaned.id,filename:'Тест.kiponema',name:'Ещё.kiPonema.KIPANEMA'})
  assert.equal(lib.find(cleaned.id).filename,'Ещё.kiponema')
  await assert.rejects(api(two,{action:'createBox',name:'.kipanema.kiponema'}))
  await assert.rejects(api(two,{action:'renameBox',id:cleaned.id,filename:'Ещё.kiponema',name:'.kipanema'}))
  const imp=await api(two,{action:'importBox',data,filename:'Из файла.kiponema.kipanema.json'})
  assert.equal(lib.find(imp.id).filename,'Из файла.kiponema')
  const newOne=await api(two,{action:'createBox'})
  const newTwo=await api(two,{action:'createBox'})
  assert.equal((await api(newOne.id)).currentName,'Новый ящик')
  assert.equal((await api(newTwo.id)).currentName,'Новый ящик (2)')
  const clone=await api(two,{action:'copyBox'})
  assert.equal((await api(clone.id)).currentName,'Курс.2026 — копия')
  assert.equal(lib.find(clone.id).mcp,false)
  fs.writeFileSync(path.join(lib.dir,'bad.kiponema'),'bad')
  assert.deepEqual(lib.list().invalid,['bad.kiponema'])
  const other=require('./boxes.cjs').catalog(path.join(home,'other'))
  fs.copyFileSync(lib.find(two).file,path.join(other.dir,'test.kiponema'))
  assert.equal(other.find(two).mcp,false)
  assert.equal(other.use(other.find(two),ws=>ws.read(two).nodes[0].text),'Изменено')
 }finally{
  for(const c of clients)await c.close()
  server.close()
  process.env.LOCALAPPDATA=oldApp
  process.env.KIPONEMA_COMMUNITY_VAULT=oldHome
 }
})

test('Удаление ящика требует 5 секунд и одноразового подтверждения для той же версии',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'kip-delete-'))
 const lib=require('./boxes.cjs').catalog(root)
 const {id,file,filename}=lib.find(null)
 lib.permit(id,true)
 const read=()=>lib.use(lib.find(id),ws=>ws.read(id))
 const before=read(),contents=fs.readFileSync(file)
 const start=()=>lib.beginDelete(id,filename,before.version).token
 assert.throws(()=>lib.beginDelete(id,filename,'stale'))
 const early=start()
 assert.throws(()=>lib.finishDelete(id,early),/5 секунд/)
 assert(fs.existsSync(file))
 const token=start()
 await new Promise(resolve=>setTimeout(resolve,5050))
 assert.throws(()=>lib.finishDelete(id,early))
 const next=lib.finishDelete(id,token)
 assert.throws(()=>lib.finishDelete(id,token))
 assert(!fs.existsSync(file))
 assert.throws(()=>lib.find(id,true))
 assert.notEqual(next.id,id)
 assert.equal(lib.find(next.id).mcp,false)
 const bin=path.join(lib.dir,'Корзина')
 const saved=path.join(bin,fs.readdirSync(bin)[0],filename)
 assert.deepEqual(fs.readFileSync(saved),contents)
 const {items}=lib.trashList()
 assert.equal(items.length,1)
 assert.equal(items[0].name,'Основная память')
 assert.throws(()=>lib.restore('../escape'))
 const sameName=lib.empty('Основная память')
 const restored=lib.restore(items[0].key)
 assert.equal(restored.id,id)
 assert.equal(restored.name,'Основная память (2)')
 assert.equal(lib.find(sameName.id).file,file)
 assert.deepEqual(fs.readFileSync(lib.find(id).file),contents)
 assert.equal(lib.trashList().items.length,0)
 assert.throws(()=>lib.restore(items[0].key))
 assert.equal(read().version,before.version)
 assert.equal(lib.find(id).mcp,false)
})

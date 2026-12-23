const {McpServer}=require('@modelcontextprotocol/sdk/server/mcp.js')
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js')
const {z}=require('zod')
const store=require('./owner.cjs')
const icons=require('./icons.cjs')
const mcp=new McpServer({name:'kiponema-local',version:'1.0.0'},{instructions:
 'Local Kiponema, no cloud. Start with brain_boxes_list. Always supply exact boxId. Use brain_context to resume a topic and brain_recent for latest changes. Archived items are historical only. Before creating, use brain_duplicates with draft and includeArchive=true. Do not merge without the owner choosing the pair. Read full entities before edits. Check nextOffset and pass the exact etag to subsequent pages. Use brain_write_batch with a stable requestId and expectedEtag. Use brain_icons to select a relevant Lucide icon when creating an area. Never overwrite a manual icon. Do not store secrets. Only applied receipts confirm writes.'})
const str=z.string(),boxId=str.regex(/^memory-[a-f0-9]{64}$/),id=str.regex(/^[\w.:-]{1,128}$/)
const page={limit:z.number().int().min(1).max(20).default(5),offset:z.number().int().nonnegative().default(0),expectedEtag:str.optional()}
const lower=s=>s.toLowerCase()
function tool(name,description,inputSchema,fn,write=false){
 mcp.registerTool(name,{description,inputSchema,annotations:{readOnlyHint:!write,openWorldHint:false,destructiveHint:false}},async args=>{
  try{
   const value=await fn(args)
   return {content:[{type:'text',text:JSON.stringify(value)}]}
  }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
 })
}
function read(args){
 const db=store.readOwner(args.boxId)
 if(args.expectedEtag&&args.expectedEtag!==db.version)throw Error('Версия памяти изменилась. Перечитай с первой страницы.')
 return db
}
tool('brain_boxes_list','Get the single local memory ID. Pass it as boxId for compatibility.',{},()=>{
 const db=store.readOwner(null)
 return {defaultBoxId:db.boxId,boxes:db.boxes.map(b=>({...b,isDefault:b.id===db.boxId,available:b.ready,locked:!b.ready,passwordProtected:false}))}
})
tool('brain_icons','Find local Lucide names by Russian or English keyword. Search again by English name for exact matches.',{
 boxId,query:str.default(''),offset:z.number().int().nonnegative().default(0),limit:z.number().int().min(1).max(100).default(32)
},args=>{
 read(args)
 const results=icons.search(args.query),end=args.offset+args.limit
 return {totalMatched:results.length,names:results.slice(args.offset,end),nextOffset:end<results.length?end:null}
})
function stamp(ms,dateOnly){
 if(ms==null)return null
 const d=new Date(ms)
 return dateOnly?[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'):d.toISOString()
}
function metadata(n){
 return {archived:!!n.archived,decisionState:n.decisionState,decisionReason:n.decisionReason||undefined,supersededBy:n.supersededBy,createdAt:stamp(n.created,n.createdDateOnly),
  updatedAt:stamp(n.updated,n.dateOnly),timePrecision:n.updated==null?'unknown':n.dateOnly?'day':'millisecond'}
}
function brief(n){
 return {id:n.id,title:n.title,revision:n.revision,areaIds:n.areaIds,summary:n.text.slice(0,250),
  ...metadata(n),contextPartial:true}
}
tool('brain_context','Start work with recent changes and connected notes, optionally scoped by topic query or cluster. Only current active notes. Read full records before edits.',{
 boxId,expectedEtag:str.optional(),query:str.trim().max(500).optional(),clusterId:id.optional(),limit:z.number().int().min(1).max(15).default(8)
},async a=>{
 const db=read(a),{entries,mode}=await require('./quality.cjs').context(db,a)
 return {boxId:a.boxId,etag:db.version,mode,entries:entries.map(({n,why,via})=>({...brief(n),why,via}))}
})
tool('brain_duplicates','Review possible duplicates in memory, for itemId or before creating a draft. Similarity is not proof. Read both full notes. Never merge without owner choosing the pair.',{
 boxId,...page,itemId:id.optional(),clusterId:id.optional(),includeArchive:z.boolean().default(false),
 draft:z.object({title:str.trim().min(1).max(500),summary:str.max(12000).optional(),details:str.max(12000).optional()}).strict().optional()
},async a=>{
 const db=read(a),by=new Map(db.nodes.map(n=>[n.id,n]))
 const r=await require('./quality.cjs').duplicates(db,{...a,draft:a.draft&&{...a.draft,text:a.draft.summary}})
 return {boxId:a.boxId,...r,entries:r.entries.map(p=>({...p,first:brief(by.get(p.first)),second:p.second?brief(by.get(p.second)):null}))}
})
tool('brain_recent','Latest created or updated active notes, newest first. Date-only legacy records have unknown time. Read full entries with brain_read before editing.',{
 boxId,...page,limit:z.number().int().min(1).max(20).default(10),clusterId:id.optional()
},a=>{
 const db=read(a)
 const notes=db.nodes.filter(n=>!n.archived&&n.decisionState==='current'&&(!a.clusterId||n.areaIds.includes(a.clusterId)))
  .sort((a,b)=>(b.updated??-Infinity)-(a.updated??-Infinity)||a.id.localeCompare(b.id))
 const end=a.offset+a.limit
 return {boxId:a.boxId,etag:db.version,totalMatched:notes.length,nextOffset:end<notes.length?end:null,
  entries:notes.slice(a.offset,end).map(n=>({id:n.id,title:n.title,revision:n.revision,areaIds:n.areaIds,summary:n.text.slice(0,280),contextPartial:true,...metadata(n)}))}
})
tool('brain_read','Search local knowledge and areas. Hybrid combines exact words and local semantic vectors. Use searchMode=text for exact terms. Full view includes revision, references, areaIds and provenance.',{
 boxId,...page,view:z.enum(['brief','full']).default('brief'),kind:z.enum(['all','items','clusters']).default('all'),
 ids:z.array(id).max(20).optional(),query:str.optional(),tags:z.array(str).optional(),space:str.optional(),
 clusterId:id.optional(),includeDescendants:z.boolean().default(false),memberItemId:id.optional(),
 archive:z.enum(['active','only','all']).default('active'),
 decisionState:z.enum(['current','all','replaced','deferred','cancelled']).default('current'),
 searchMode:z.enum(['hybrid','text','semantic']).default('hybrid'),
 maxTokens:z.number().int().min(256).max(32000).default(4000)
},async a=>{
 const db=read(a)
 const groups=new Set(a.clusterId?[a.clusterId]:[])
 if(a.clusterId&&!db.areaInfo.some(c=>c.id===a.clusterId))throw Error('Область не найдена.')
 if(a.clusterId&&a.includeDescendants)for(const group of groups)for(const c of db.areaInfo)if(c.parentIds.includes(group))groups.add(c.id)
 const results=[]
 const words=lower(a.query||'').split(/\s+/).filter(Boolean)
 const semantic=words.length&&a.searchMode!=='text'?await require('./semantic.cjs').search(db,a.query):{mode:'text',hits:[]}
 const scores=new Map(semantic.hits.map(h=>[h.id,h.score]))
 const rank=new Map()
 function consider(n,item){
  if(a.ids&&!a.ids.includes(n.id)||a.space&&n.space!==a.space||a.tags?.some(t=>!n.tags?.includes(t)))return
  if(item){
   if(a.kind==='clusters'||a.memberItemId||groups.size&&!n.areaIds.some(i=>groups.has(i)))return
   if(!a.ids&&a.archive==='only'&&!n.archived||!a.ids&&a.archive==='active'&&a.decisionState==='current'&&n.archived)return
   if(!a.ids&&a.decisionState!=='all'&&a.decisionState!==n.decisionState&&!(n.archived&&a.archive!=='active'&&a.decisionState==='current'))return
  }else if(!['current','all'].includes(a.decisionState)||a.archive==='only'||a.kind==='items'||a.memberItemId&&!n.memberIds.includes(a.memberItemId)||groups.size&&!groups.has(n.id))return
  if(words.length){
   const hay=lower([n.title,n.text,n.details,n.coreIdea,n.space,...(n.tags||[])].join(' '))
   const exact=words.every(w=>hay.includes(w))&&(a.searchMode!=='semantic'||semantic.mode!=='hybrid')
   if(!exact&&!scores.has(n.id))return
   rank.set(n.id,(exact?1:0)+(scores.get(n.id)||0)+(exact&&lower(n.title).includes(lower(a.query.trim()))?1:0))
  }
  const common={kind:item?'item':'cluster',id:n.id,title:n.title,revision:n.revision,confidence:n.confidence,
   updatedAt:n.updatedAt||(n.updated?new Date(n.updated).toISOString():null),sourceLabel:n.sourceLabel,sourcePath:n.sourcePath,
   ...(item?metadata(n):{}),contextPartial:a.view!=='full'}
  if(a.view==='full'){
   if(!item)results.push({...n,...common})
   else results.push({...common,space:n.space,type:n.type,summary:n.text,details:n.details,tags:n.tags,
    mergedInto:n.mergedInto,mergeBatch:n.mergeBatch,mergedSources:n.mergedSources,pictureCount:n.pictures?.length||0,folderCount:n.folders?.length||0,related:n.links,areaIds:n.areaIds,decisionState:n.decisionState,supersededBy:n.supersededBy})
  }else results.push({...common,...(item?{summary:n.text.slice(0,260),areaIds:n.areaIds}:{coreIdea:n.coreIdea.slice(0,220),icon:n.icon,iconMode:n.iconMode,memberCount:n.memberIds.length})})
 }
 db.areaInfo.forEach(c=>consider(c,false))
 db.nodes.forEach(n=>consider(n,true))
 if(words.length)results.sort((a,b)=>rank.get(b.id)-rank.get(a.id))
 const entries=[]
 let used=0
 for(const n of results.slice(a.offset,a.offset+a.limit)){
  const size=Buffer.byteLength(JSON.stringify(n))
  if(entries.length&&used+size>a.maxTokens*4)break
  entries.push(n);used+=size
 }
 const end=a.offset+entries.length
 return {boxId:a.boxId,etag:db.version,searchMode:semantic.mode,totalMatched:results.length,entries,nextOffset:end<results.length?end:null,
 missingIds:(a.ids||[]).filter(i=>!results.some(n=>n.id===i))}
})
tool('brain_history','Read local changes since import.',{boxId,...page,itemId:id.optional()},a=>{
 const db=read(a),rows=db.history.filter(r=>!a.itemId||a.itemId===r.before.id)
 const end=a.offset+a.limit
 return {etag:db.version,entries:rows.slice(a.offset,end),nextOffset:end<rows.length?end:null}
})
const core={id,create:z.boolean().default(false),revision:z.number().int().positive().optional(),title:str.optional()}
const item=z.object({...core,kind:z.literal('item'),archived:z.boolean().optional(),decisionState:z.enum(['current','replaced','deferred','cancelled']).optional(),
 decisionReason:str.max(600).optional(),supersededBy:z.array(id).optional(),summary:str.optional(),details:str.optional(),tags:z.array(str).optional(),
 areaIds:z.array(id).optional(),related:z.array(id).optional(),sourceLabel:str.optional(),sourcePath:str.optional(),
 confidence:str.optional(),space:str.optional(),type:str.optional()}).strict()
const area=z.object({...core,kind:z.literal('area'),coreIdea:str.optional(),parentIds:z.array(id).optional(),
 relatedClusterIds:z.array(id).optional(),icon:str.optional()}).strict()
const mergeOp=z.object({kind:z.literal('merge'),keep:id,other:id,keepRevision:z.number().int().positive(),otherRevision:z.number().int().positive()}).strict()
const undoOp=z.object({kind:z.literal('undoMerge'),batch:str.uuid()}).strict()
tool('brain_write_batch','Atomic local edits. Use decisionState=replaced with supersededBy=[activeId], deferred, or cancelled plus decisionReason to retire a decision. Set current to restore. Only for an owner-selected pair, send a standalone merge with keep, other, keepRevision and otherRevision. Archives original. Undo via standalone undoMerge and batch from receipt. For create supply a fresh stable id, create=true, title and areaIds for items. For update supply id and revision. Omitted fields are preserved. Use icon from brain_icons for areas. Reuse requestId only for exact retries.',{
 boxId,requestId:str.min(1).max(180),reason:str.trim().min(1),expectedEtag:str.min(1),operations:z.array(z.union([item,area,mergeOp,undoOp])).min(1).max(500)
},a=>{
 if(Buffer.byteLength(JSON.stringify(a))>2097152)throw Error('Пакет превышает 2 МиБ.')
 return store.updateOwner(a.boxId,{version:a.expectedEtag,requestId:a.requestId,reason:a.reason,
 operations:a.operations.map(op=>op.kind==='item'?{...op,text:op.summary,links:op.related}:op)},'ai')
},true)
mcp.connect(new StdioServerTransport())


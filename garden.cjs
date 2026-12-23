const {McpServer}=require('@modelcontextprotocol/sdk/server/mcp.js')
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js')
const {z}=require('zod')
const store=require('./owner.cjs')
const icons=require('./icons.cjs')
const mcp=new McpServer({name:'kiponema-local',version:'1.0.0'},{instructions:
 'Local Kiponema, no cloud. Start with brain_boxes_list. Always supply exact boxId. Read full entities before edits. Check nextOffset and pass the exact etag to subsequent pages. Use brain_write_batch with a stable requestId and expectedEtag. Use brain_icons to select a relevant Lucide icon when creating an area. Never overwrite a manual icon. Do not store secrets. Only applied receipts confirm writes.'})
const str=z.string(),boxId=str.regex(/^memory-[a-f0-9]{64}$/),id=str.regex(/^[\w.:-]{1,128}$/)
const page={limit:z.number().int().min(1).max(20).default(5),offset:z.number().int().nonnegative().default(0),expectedEtag:str.optional()}
const lower=s=>s.toLowerCase()
function tool(name,description,inputSchema,fn,write=false){
 mcp.registerTool(name,{description,inputSchema,annotations:{readOnlyHint:!write,openWorldHint:false,destructiveHint:false}},async args=>{
  try{
   const value=fn(args)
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
tool('brain_read','Search local knowledge and areas. Full view includes revision, references, areaIds and provenance.',{
 boxId,...page,view:z.enum(['brief','full']).default('brief'),kind:z.enum(['all','items','clusters']).default('all'),
 ids:z.array(id).max(20).optional(),query:str.optional(),tags:z.array(str).optional(),space:str.optional(),
 clusterId:id.optional(),includeDescendants:z.boolean().default(false),memberItemId:id.optional(),
 decisionState:z.enum(['current','all','replaced','deferred','cancelled']).default('current'),
 maxTokens:z.number().int().min(256).max(32000).default(4000)
},a=>{
 const db=read(a)
 const groups=new Set(a.clusterId?[a.clusterId]:[])
 if(a.clusterId&&!db.areaInfo.some(c=>c.id===a.clusterId))throw Error('Область не найдена.')
 if(a.clusterId&&a.includeDescendants)for(const group of groups)for(const c of db.areaInfo)if(c.parentIds.includes(group))groups.add(c.id)
 const results=[]
 const words=lower(a.query||'').split(/\s+/).filter(Boolean)
 function consider(n,item){
  if(a.ids&&!a.ids.includes(n.id)||a.space&&n.space!==a.space||a.tags?.some(t=>!n.tags?.includes(t)))return
  if(item){
   if(a.kind==='clusters'||a.memberItemId||groups.size&&!n.areaIds.some(i=>groups.has(i)))return
   if(!a.ids&&a.decisionState!=='all'&&a.decisionState!==n.decisionState)return
  }else if(a.kind==='items'||a.memberItemId&&!n.memberIds.includes(a.memberItemId)||groups.size&&!groups.has(n.id))return
  if(words.length){
   const hay=lower([n.title,n.text,n.details,n.coreIdea,n.space,...(n.tags||[])].join(' '))
   if(!words.every(w=>hay.includes(w)))return
  }
  const common={kind:item?'item':'cluster',id:n.id,title:n.title,revision:n.revision,confidence:n.confidence,
   updatedAt:n.updatedAt||(n.updated?new Date(n.updated).toISOString():null),sourceLabel:n.sourceLabel,sourcePath:n.sourcePath,
   contextPartial:a.view!=='full'}
  if(a.view==='full'){
   if(!item)results.push({...n,...common})
   else results.push({...common,space:n.space,type:n.type,summary:n.text,details:n.details,tags:n.tags,
    related:n.links,areaIds:n.areaIds,decisionState:n.decisionState,supersededBy:n.supersededBy})
  }else results.push({...common,...(item?{summary:n.text.slice(0,260),areaIds:n.areaIds}:{coreIdea:n.coreIdea.slice(0,220),icon:n.icon,iconMode:n.iconMode,memberCount:n.memberIds.length})})
 }
 db.areaInfo.forEach(c=>consider(c,false))
 db.nodes.forEach(n=>consider(n,true))
 const entries=[]
 let used=0
 for(const n of results.slice(a.offset,a.offset+a.limit)){
  const size=Buffer.byteLength(JSON.stringify(n))
  if(entries.length&&used+size>a.maxTokens*4)break
  entries.push(n);used+=size
 }
 const end=a.offset+entries.length
 return {boxId:a.boxId,etag:db.version,totalMatched:results.length,entries,nextOffset:end<results.length?end:null,
 missingIds:(a.ids||[]).filter(i=>!results.some(n=>n.id===i))}
})
tool('brain_history','Read local changes since import.',{boxId,...page,itemId:id.optional()},a=>{
 const db=read(a),rows=db.history.filter(r=>!a.itemId||a.itemId===r.before.id)
 const end=a.offset+a.limit
 return {etag:db.version,entries:rows.slice(a.offset,end),nextOffset:end<rows.length?end:null}
})
const core={id,create:z.boolean().default(false),revision:z.number().int().positive().optional(),title:str.optional()}
const item=z.object({...core,kind:z.literal('item'),summary:str.optional(),details:str.optional(),tags:z.array(str).optional(),
 areaIds:z.array(id).optional(),related:z.array(id).optional(),sourceLabel:str.optional(),sourcePath:str.optional(),
 confidence:str.optional(),space:str.optional(),type:str.optional()}).strict()
const area=z.object({...core,kind:z.literal('area'),coreIdea:str.optional(),parentIds:z.array(id).optional(),
 relatedClusterIds:z.array(id).optional(),icon:str.optional()}).strict()
tool('brain_write_batch','Atomic local edits. For create supply a fresh stable id, create=true, title and areaIds for items. For update supply id and revision. Omitted fields are preserved. Use icon from brain_icons for areas. Reuse requestId only for exact retries.',{
 boxId,requestId:str.min(1).max(180),reason:str.trim().min(1),expectedEtag:str.min(1),operations:z.array(z.union([item,area])).min(1).max(500)
},a=>{
 if(Buffer.byteLength(JSON.stringify(a))>2097152)throw Error('Пакет превышает 2 МиБ.')
 return store.updateOwner(a.boxId,{version:a.expectedEtag,requestId:a.requestId,reason:a.reason,
 operations:a.operations.map(op=>op.kind==='item'?{...op,text:op.summary,links:op.related}:op)},'ai')
},true)
mcp.connect(new StdioServerTransport())


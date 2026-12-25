const {McpServer}=require('@modelcontextprotocol/sdk/server/mcp.js')
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js')
const {z}=require('zod')
const {read}=require('./store.cjs')
const owner=require('./owner.cjs')
const server=new McpServer({name:'kiponema-local',version:'0.1.0'})
if(owner.enabled())server.registerTool('brain_boxes_list',{description:'Ящики с доступом MCP',inputSchema:{}},async()=>{
 const boxes=owner.enabled()?owner.listBoxes(true).boxes.map(({id,name})=>({id,name})):[]
 return {content:[{type:'text',text:JSON.stringify({defaultBoxId:boxes[0]?.id??null,boxes})}]}
})
server.registerTool('search_notes',{
 description:'Поиск без записи. До 5 фрагментов. Для фрагмента до 2500 символов передай id как query. archive=true только по явной просьбе.',
 inputSchema:{boxId:z.string().optional(),archive:z.boolean().default(false),query:z.string().trim().min(1).max(200),limit:z.number().int().min(1).max(10).default(5)}
},async({query,archive,limit,boxId})=>{
 const db=owner.enabled()?owner.readOwner(boxId??process.argv[2]??null,true):read()
 if(db.locked)throw Error('Память недоступна')
 const scope=db.nodes.filter(n=>!!n.archived===archive)
 const by=new Map(scope.map(n=>[n.id,n]))
 const exact=by.get(query)
 const words=query.toLowerCase().split(/\s+/)
 const results=exact?[exact]:scope.filter(n=>{
  const text=[n.title,n.text,n.area,n.details,...n.extraAreas].join(' ').toLowerCase()
  return words.every(w=>text.includes(w))
 }).slice(0,limit)
 if(!exact&&results.length<limit&&owner.enabled()){
  const semantic=await require('./semantic.cjs').search(db,query,true,new Set(by.keys()))
  for(const hit of semantic.hits){
   const n=by.get(hit.id)
   if(n&&!results.includes(n))results.push(n)
   if(results.length>=limit)break
  }
 }
 const entries=results.map(n=>{
  const data={id:n.id,title:n.title,area:n.area,decisionState:n.decisionState,archived:!!n.archived}
  if(exact)return {...data,text:n.text.slice(0,2500),tags:n.tags,extraAreas:n.extraAreas,updated:n.updated,revision:n.revision,contextPartial:true}
  const text=n.text.slice(0,2500)
  const offset=text.toLowerCase().indexOf(words[0])
  const start=Math.max(0,offset-75)
  return {...data,text:(start?'…':'')+text.slice(start,start+320)+(text.length>start+320?'…':''),contextPartial:true}
 })
 return {content:[{type:'text',text:JSON.stringify(entries)}]}
})
server.connect(new StdioServerTransport())

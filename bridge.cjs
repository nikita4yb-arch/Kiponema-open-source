const {McpServer}=require('@modelcontextprotocol/sdk/server/mcp.js')
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js')
const {z}=require('zod')
const {read}=require('./store.cjs')
const owner=require('./owner.cjs')
const server=new McpServer({name:'kiponema-local',version:'0.1.0'})
server.registerTool('search_notes',{description:'Найти заметки в локальной карте Kiponema по тексту или области. Только чтение.',inputSchema:{query:z.string().min(1).max(200)}},async({query})=>{
 const db=owner.enabled()?owner.readOwner(process.argv[2]||null):read()
 if(db.locked)throw Error('Память недоступна')
 const semantic=owner.enabled()?await require('./semantic.cjs').search(db,query):{hits:[]}
 const results=db.nodes.filter(n=>!n.archived&&(!n.decisionState||n.decisionState==="current")&&[n.title,n.text,n.area,n.details,...n.extraAreas].join(' ').toLowerCase().includes(query.toLowerCase())).slice(0,10)
 for(const hit of semantic.hits){
  if(results.length>=10)break
  const n=db.nodes.find(n=>n.id===hit.id)
  if(n&&!n.archived&&n.decisionState==='current'&&!results.includes(n))results.push(n)
 }
 return {content:[{type:'text',text:JSON.stringify(results.map(n=>({id:n.id,title:n.title,area:n.area,extraAreas:n.extraAreas,tags:n.tags,updated:n.updated,revision:n.revision,text:n.text.slice(0,2500)})))}]}
})
server.connect(new StdioServerTransport())

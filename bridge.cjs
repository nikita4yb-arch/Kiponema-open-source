const {McpServer}=require('@modelcontextprotocol/sdk/server/mcp.js')
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js')
const {z}=require('zod')
const {read}=require('./store.cjs')
const owner=require('./owner.cjs')
const server=new McpServer({name:'kiponema-local',version:'0.1.0'})
server.registerTool('search_notes',{description:'Найти заметки в локальной карте Kiponema по тексту или области. Только чтение.',inputSchema:{query:z.string().min(1).max(200)}},({query})=>{
 const db=owner.enabled()?owner.readOwner(process.argv[2]||null):read()
 if(db.locked)throw Error('Память недоступна')
 const results=db.nodes.filter(n=>[n.title,n.text,n.area,n.details,...n.extraAreas].join(' ').toLowerCase().includes(query.toLowerCase())).slice(0,10)
 return {content:[{type:'text',text:JSON.stringify(results.map(n=>({...n,text:n.text.slice(0,2500)})))}]}
})
server.connect(new StdioServerTransport())

fetch('/api/map').then(r=>r.json()).then(({file,nodes,areas})=>{
 document.querySelector('#stats').textContent='Markdown · Областей: '+areas.length+' · Знаний: '+nodes.length
 document.querySelector('pre').textContent=file
 const button=document.querySelector('button')
 button.onclick=async()=>{try{await navigator.clipboard.writeText(file);button.textContent='Скопировано'}catch{button.textContent='Выдели путь и нажми Ctrl+C'}}
})

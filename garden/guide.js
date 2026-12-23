document.querySelector('main a').href='/'
fetch('/api/map').then(r=>r.json()).then(({config,local})=>{
 if(local){
  document.querySelector('main>p').textContent='Поиск по общей памяти работает только для чтения. Подключай только доверенные локальные приложения.'
  document.querySelector('h2:last-of-type').remove()
  document.querySelector('p:last-of-type').remove()
 }
 const pre=document.querySelector('pre'),button=document.querySelector('button')
 pre.textContent=JSON.stringify(config,null,2)
 button.onclick=async()=>{try{await navigator.clipboard.writeText(pre.textContent);button.textContent='Скопировано'}catch{button.textContent='Выдели текст и нажми Ctrl+C'}}
})

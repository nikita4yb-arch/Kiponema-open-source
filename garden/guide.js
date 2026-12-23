const $=s=>document.querySelector(s)
const buttons=[...document.querySelectorAll('[data-kind]')]
const list=[['brain_boxes_list','Идентификатор памяти'],['brain_context','Недавние и связанные записи по теме'],['brain_duplicates','Поиск похожих знаний и проверка черновика'],['brain_recent','Последние 10 изменений'],['brain_read','Поиск по смыслу и словам, чтение, архив'],['brain_history','История версий'],['brain_icons','Иконки областей'],['brain_write_batch','Создание, изменение и архивирование']]
fetch('/api/map',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'config'})}).then(r=>r.json()).then(data=>{
 function select(kind){
  const full=kind==='full'
  const server=data[kind].mcpServers['kiponema-local']
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.kind===kind))
  $('#about').textContent=full?'Клиент читает и меняет память. По умолчанию видны актуальные знания. Для поиска в архиве попроси ИИ вызвать brain_read с archive=only.':'Клиент ищет среди актуальных записей. Для поиска в архиве укажи archive=true в search_notes. Изменения отключены.'
  $('#runtime').textContent=server.env?'Используется встроенная среда Electron. Устанавливать Node.js отдельно не требуется.':'Сервер написан на .NET, коннектор MCP работает через Node.js. Путь к среде уже указан в команде.'
  $('pre').textContent=JSON.stringify(data[kind],null,2)
  $('blockquote').textContent=full?'«Получи ID памяти через brain_boxes_list и покажи десять последних знаний через brain_recent».':'«Найди через search_notes записи о карте знаний».'
  $('#tools').replaceChildren(...(full?list:[['search_notes','До 10 совпадений']]).map(([tool,title])=>{
   const row=document.createElement('div'),code=document.createElement('code')
   code.textContent=tool;row.append(code,title);return row
  }))
  $('#copy').disabled=false;$('#copy').textContent='Скопировать'
 }
 buttons.forEach(b=>{b.disabled=!data[b.dataset.kind];b.onclick=()=>select(b.dataset.kind)})
 select('config')
 $('#copy').onclick=async()=>{try{await navigator.clipboard.writeText($('pre').textContent);$('#copy').textContent='Скопировано'}catch{$('#copy').textContent='Выдели текст и нажми Ctrl+C'}}
}).catch(()=>$('#about').textContent='Не удалось загрузить настройки. Проверь сервер Kiponema.')

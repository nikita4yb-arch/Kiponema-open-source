// Apply before loading styles, including on the standalone help pages.
;(() => {
  try {
    const raw = localStorage.getItem('kip-theme')
    let value
    try { value = JSON.parse(raw) } catch { value = raw }
    if (!['light','dark','soft','vivid'].includes(value)) value = localStorage.getItem('garden-theme')
    document.documentElement.dataset.theme = value === 'dark' || value === 'soft' ? 'dark' : 'light'
  } catch { document.documentElement.dataset.theme = 'light' }
})()

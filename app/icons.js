const paths = {
  layers:'M12 3 22 8 12 13 2 8ZM2 12 12 17 22 12M2 16 12 21 22 16',
  copy:'M9 9H21V21H9ZM5 15H3V3H15V5',
  trash:'M3 6H21M6 6 7 21H17L18 6M9 6V3H15V6M10 10V17M14 10V17',
  undo:'M9 5 3 11 9 17M4 11H15Q21 11 21 17V19',
  redo:'M15 5 21 11 15 17M20 11H9Q3 11 3 17V19',
  stop:'M5 5H19V19H5Z',
  silent:'M11 4 6 9H3V15H6L11 20ZM16 9 22 15M16 15 22 9',
  sound:'M11 4 6 9H3V15H6L11 20ZM15 8Q19 12 15 16M18 5Q25 12 18 19',
  cube:'M12 2 21 7V17L12 22 3 17V7ZM3 7 12 12 21 7M12 12V22',
  game:'M8.6 5.5H15.4Q20 5 21 11L22 16Q22 21 18.5 19L15 15.8H9L5.5 19Q2 21 2 16L3 11Q4 5 8.6 5.5ZM6.1 10.6H10.1M8.1 8.6V12.6M16.1 11.8H16.2M18.4 9.4H18.5',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 0 1 6 0c0 2.1-3 2.4-3 4.5M12 17h.01',
  expand:'M8 3H3V8M16 3H21V8M21 16V21H16M3 16V21H8',
  shrink:'M3 8H8V3M21 8H16V3M16 21V16H21M8 21V16H3',
  mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 2V10M5 10H19M8.5 5.5V8',
  scroll:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 6V11',
  pause:'M7 5H10V19H7ZM14 5H17V19H14Z',
  play:'M7 4 20 12 7 20Z',
  down:'M6 9 12 15 18 9',
  fit:'M8 4H4V8M16 4H20V8M20 16V20H16M4 16V20H8M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  camera:'M5 7H7L9 4H15L17 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18V9Q2 7 5 7ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  save:'M12 3V15M7 10 12 15 17 10M3 15V19Q3 21 5 21H19Q21 21 21 19V15',
  open:'M3 19 2 6Q2 4 4 4H9L12 7H19Q21 7 21 9M3 19 6 11H22L19 20H4Z',
  minus:'M5 12H19', plus:'M5 12H19M12 5V19',
  tune:'M3 6H7M11 6H21M3 12H15M19 12H21M3 18H5M9 18H21M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M19 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  reset:'M3 4V10H9M3.5 10a8.5 8.5 0 1 1 .5 6',
  panel:'M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4ZM14 4V20',
  close:'M6 6 18 18M6 18 18 6'
}
export function icon(el,name) {
  el.innerHTML='<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="'+(name==='pause'||name==='play'?'currentColor':'none')+'" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
}
export function populateIcons() {
  for(const el of document.querySelectorAll('[data-icon]')) icon(el,el.dataset.icon)
}

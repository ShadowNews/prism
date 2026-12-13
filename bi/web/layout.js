// The plot can change size after a reply, a font load or a view change.
const chartSizes=new ResizeObserver(entries=>{
  for(const {target} of entries){
    const chart=echarts.getInstanceByDom(target)
    if(chart&&target.clientWidth&&target.clientHeight&&
       (chart.getWidth()!==target.clientWidth||chart.getHeight()!==target.clientHeight))chart.resize()
  }
})

function questionBox(placeholder,label,questions){
  return `<div class="ask">
    <form id="ask"><input id="q" maxlength="350" autocomplete="off" data-hint="${placeholder}" placeholder="${placeholder}" aria-label="${label}" required>
      <kbd>/</kbd><button class="examples" type="button" aria-expanded="false" aria-controls="examples">Примеры</button>
      <button aria-label="Задать вопрос">${icon('arrow-up')}</button>
    </form>
    <div class="chips" id="examples">${questions.map(q=>`<button data-prompt>${q}</button>`).join('')}</div>
  </div>`
}

const panelButtons='.examples,.more-actions'
function closePanels(){
  document.querySelectorAll(panelButtons).forEach(b=>b.setAttribute('aria-expanded','false'))
}
document.addEventListener('click',event=>{
  const toggle=event.target.closest(panelButtons)
  const open=toggle?.getAttribute('aria-expanded')==='false'
  closePanels()
  if(open)toggle.setAttribute('aria-expanded','true')
})
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return
  const toggle=$('.examples[aria-expanded=true],.more-actions[aria-expanded=true]')
  if(toggle){
    closePanels()
    toggle.focus()
  }
})
document.addEventListener('focusin',event=>{
  if(!event.target.closest('.ask,.report-actions'))closePanels()
})

// Test whole blocks against the available height; the plot expands into spare space.
// Never crop content when a larger type size or an unusually long reply needs more room.
function fitReport(){
  const shell=$('#content'), panels=$('.panels')
  if(!panels)return
  const plot=$('.chart'), detail=$('.ranking'), cards=$('.cards')
  const reply=$('.answer'), insight=$('.insight'), foot=$('footer')
  const active=$('.sections [aria-pressed=true]')?.dataset.section
  $('.sections')?.remove()
  const parts=[reply,cards,plot,detail,insight].filter(Boolean)
  const fits=()=>shell.offsetHeight<=$('main').clientHeight
  function show(items){
    for(const block of parts)block.hidden=!items.includes(block)
    foot.hidden=insight.hidden
    panels.hidden=plot.hidden&&detail.hidden
  }
  show(parts)
  for(const item of parts)delete item.dataset.section
  const field=$('#q')
  field.placeholder=innerWidth<380||innerHeight<520?'Ваш вопрос…':field.dataset.hint
  content.classList.toggle('fold',shell.clientWidth<900||innerHeight<600)
  if(fits())return
  content.classList.add('fold')
  if(fits())return

  const nav=document.createElement('div')
  nav.className='sections'
  nav.setAttribute('role','group')
  nav.setAttribute('aria-label','Разделы отчёта')
  $('.ask').after(nav)
  // Reserve one row for navigation while measuring the available combinations.
  nav.innerHTML='<button>Обзор</button>'
  const views=[]
  function addView(key,title,first,...extras){
    if(views.some(view=>view.items.includes(first)))return
    const items=[first]
    for(const block of extras){
      show([...items,block])
      if(fits())items.push(block)
    }
    views.push({key,title,items})
  }
  if(reply)addView('answer','Ответ',reply,cards,plot,detail,insight)
  addView('overview','Сводка',cards,plot,detail,insight)
  addView('plot','График',plot,detail,cards,insight)
  addView('detail','Разбор',detail,insight,cards)
  addView('insight','Вывод',insight,cards)
  function select(view){
    show(view.items)
    for(const b of nav.children)b.setAttribute('aria-pressed',b.dataset.section===view.key)
  }
  nav.replaceChildren()
  for(const view of views){
    const button=document.createElement('button')
    button.dataset.section=view.key
    button.textContent=view.key==='overview'&&view.items.includes(plot)?'Обзор':view.title
    button.addEventListener('click',()=>select(view))
    for(const item of view.items)if(!item.dataset.section)item.dataset.section=view.key
    nav.append(button)
  }
  select(views.find(view=>view.key===active)||views[0])
}

function revealBlock(block){
  if(!block?.hidden)return
  $(`.sections button[data-section="${block.dataset.section}"]`)?.click()
}
window.addEventListener('resize',fitReport)
document.fonts.addEventListener('loadingdone',fitReport)

// Use complete rows per page. Preserve the selected month / first visible row
// when the window changes size. The chart and library never coexist.
const listSizes=new ResizeObserver(entries=>entries.forEach(entry=>pageRows(entry.target)))
function watchRows(box){
  listSizes.disconnect()
  listSizes.observe(box)
}
function pageRows(box){
  if(!box?.clientHeight)return
  const rows=[...box.querySelectorAll('tbody tr,:scope > .line')]
  if(!rows.length)return
  let pager=box.querySelector('.pager')
  const anchor=pager?rows.find(row=>!row.hidden):box.querySelector('.highlight')
  pager?.remove()
  for(const row of rows)row.hidden=false
  if(box.scrollHeight<=box.clientHeight)return
  pager=document.createElement('div')
  pager.className='pager'
  pager.innerHTML='<button>Назад</button><span aria-live="polite"></span><button>Далее</button>'
  box.append(pager)
  const [prev,status,next]=pager.children
  const heights=rows.map(row=>row.getBoundingClientRect().height)
  const available=box.clientHeight-(box.scrollHeight-heights.reduce((n,h)=>n+h,0))-1
  const starts=[0]
  // Month tables run from oldest to newest. Fill the most recent page first.
  const recent=!!box.querySelector('.highlight')
  let used=0
  for(let n=0;n<rows.length;n++){
    const i=recent?rows.length-1-n:n
    if(used&&used+heights[i]>available){
      starts.push(recent?i+1:i)
      used=0
    }
    used+=heights[i]
  }
  starts.sort((a,b)=>a-b)
  let index=0
  function go(pageIndex){
    index=pageIndex
    const first=starts[index],end=starts[index+1]??rows.length
    rows.forEach((row,i)=>row.hidden=i<first||i>=end)
    prev.disabled=!index
    next.disabled=end===rows.length
    status.textContent=`${first+1}–${end} из ${rows.length}`
    box.scrollTop=0
  }
  prev.onclick=()=>go(index-1)
  next.onclick=()=>go(index+1)
  const start=Math.max(0,rows.indexOf(anchor))
  go(starts.filter(i=>i<=start).length-1)
}

// Only fold the explanation if the initial calculation would need scrolling.
// An explicitly opened section stays open across a viewport change.
function fitAudit(){
  const body=$('#modal[open] .modal-body:has(.audit-definition)')
  if(!body||body.querySelector('details[open]'))return
  const method=body.querySelector('.audit-method')
  if(method)method.replaceWith(...method.querySelector('.audit-body').children)
  if(body.scrollHeight<=body.clientHeight)return
  const formula=body.querySelector('.audit-definition')
  formula.insertAdjacentHTML('beforebegin',modalSection('calculator','Формула и расчёт',''))
  const group=formula.previousElementSibling
  group.classList.add('audit-method')
  const container=group.querySelector('.audit-body')
  while(group.nextElementSibling&&!group.nextElementSibling.matches('details')){
    container.append(group.nextElementSibling)
  }
  paint()
}
window.addEventListener('resize',fitAudit)

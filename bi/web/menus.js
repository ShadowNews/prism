// The dashboard reuses one floating list, outside animated and scrollable cards.
const pickerTitles = {month:'Месяц',source:'Источник данных',compare:'Сравнить с',city:'Город',group:'Группировка'}
const pickerItems = new Map()
const menu = document.getElementById('options')
let trigger = null, activeIndex = -1, searchText = '', lastKey = 0

function selector(field, values, labels, value){
  const items = values.map((v,i)=>({value:v, label:labels[i]}))
  const selected = items.find(item=>item.value===value)
  if(field==='month'){
    // Show the newest year first, in calendar order within each year.
    for(const item of items){
      const [month,year]=item.label.split(' ')
      item.year=year
      item.month=month
    }
    items.sort((a,b)=>b.year-a.year || config.months.indexOf(a.month)-config.months.indexOf(b.month))
  }
  pickerItems.set(field,items)
  return `<button type="button" class="select picker ${field==='source'?'source':''}"
    id="${field}" role="combobox" aria-label="${pickerTitles[field]}" aria-haspopup="listbox"
    aria-expanded="false" aria-controls="options" value="${escapeHTML(value)}">
    <span>${escapeHTML(selected.label)}</span>${icon('chevron-down')}</button>`
}

function optionMarkup(item,index,caption,hint){
  const selected=String(item.value)===trigger.value
  return `<div id="option-${index}" role="option" aria-selected="${selected}" aria-label="${escapeHTML(item.label)}" data-index="${index}">
    <span>${escapeHTML(caption)}${hint?`<small>${hint}</small>`:''}</span>
    ${selected?icon('check'):''}</div>`
}

function menuMarkup(field,items){
  if(field==='month'){
    const years=[...new Set(items.map(item=>item.year))]
    return years.map(year=>{
      const group=items.filter(item=>item.year===year)
      if(group.length===1)return `<div class="prior-month">${optionMarkup(group[0],items.indexOf(group[0]),group[0].label)}</div>`
      return `<div role="group" aria-label="${year}" class="months">
        <div class="year" aria-hidden="true">${year}</div>
        ${group.map(item=>optionMarkup(item,items.indexOf(item),item.month)).join('')}</div>`
    }).join('')
  }
  return items.map((item,index)=>{
    const hint=field==='source'?(item.value==='demo'?'Учебные данные':'Открытые данные'):''
    return optionMarkup(item,index,item.label,hint)
  }).join('')
}

function positionPicker(){
  if(!trigger)return
  const r=trigger.getBoundingClientRect()
  const viewport=window.visualViewport
  const left=viewport?.offsetLeft||0, top=viewport?.offsetTop||0
  const right=left+(viewport?.width||document.documentElement.clientWidth)
  const bottom=top+(viewport?.height||innerHeight)
  if(!trigger.isConnected||r.bottom<top||r.top>bottom)return closePicker()
  const gap=8, pad=10
  menu.style.minWidth=Math.min(r.width,right-left-2*pad)+'px'
  menu.style.maxWidth=right-left-2*pad+'px'
  const below=bottom-r.bottom-gap-pad, above=r.top-top-gap-pad
  const up=below<menu.scrollHeight+2&&above>below
  menu.dataset.side=up?'above':'below'
  menu.style.maxHeight=Math.max(0,up?above:below)+'px'
  menu.style.left=Math.round(Math.max(left+pad,Math.min(r.left,right-pad-menu.offsetWidth)))+'px'
  menu.style.top=Math.round(up?r.top-gap-menu.offsetHeight:r.bottom+gap)+'px'
}

function closePicker(){
  if(!trigger)return
  trigger.setAttribute('aria-expanded','false')
  trigger.removeAttribute('aria-activedescendant')
  trigger=null
  menu.hidden=true
  menu.replaceChildren()
  searchText=''
}

function highlightOption(index,keyboard){
  const options=menu.querySelectorAll('[role=option]')
  activeIndex=Math.max(0,Math.min(index,options.length-1))
  const option=options[activeIndex]
  menu.querySelector('.pointed')?.classList.remove('pointed')
  option.classList.add('pointed')
  menu.classList.toggle('keyboard',keyboard)
  trigger.setAttribute('aria-activedescendant',option.id)
  if(keyboard)option.scrollIntoView({block:'nearest'})
}

function togglePicker(button,keyboard=false){
  const same=trigger===button
  closePicker()
  if(same)return
  trigger=button
  trigger.focus({preventScroll:true})
  const items=pickerItems.get(button.id)
  menu.dataset.field=button.id
  menu.setAttribute('aria-label',pickerTitles[button.id])
  menu.innerHTML=menuMarkup(button.id,items)
  paint()
  button.setAttribute('aria-expanded','true')
  menu.hidden=false
  menu.scrollTop=0
  positionPicker()
  if(!trigger)return
  highlightOption(items.findIndex(item=>String(item.value)===button.value),keyboard||menu.scrollHeight>menu.clientHeight)
}

function chooseOption(index){
  const {id,value}=trigger
  const next=pickerItems.get(id)[index].value
  closePicker()
  if(String(next)!==value)applyFilter(id,next)
}

menu.addEventListener('click',e=>{
  const option=e.target.closest('[role=option]')
  if(option&&trigger)chooseOption(+option.dataset.index)
})
menu.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')e.preventDefault()})
menu.addEventListener('pointermove',e=>{
  const option=e.target.closest('[role=option]')
  if(option&&trigger&&e.pointerType==='mouse')highlightOption(+option.dataset.index,false)
})
function dismissOutside(e){
  if(trigger&&!trigger.contains(e.target)&&!menu.contains(e.target))closePicker()
}
document.addEventListener('pointerdown',dismissOutside)
document.addEventListener('focusin',dismissOutside)
window.addEventListener('resize',positionPicker)
window.addEventListener('scroll',positionPicker,{passive:true})
window.visualViewport?.addEventListener('resize',positionPicker)

document.addEventListener('keydown',e=>{
  const button=e.target.closest('.picker')
  if(!button||e.metaKey||e.ctrlKey)return
  const {key}=e
  if(key==='Tab'||key==='Escape'){
    if(trigger&&key==='Escape')e.preventDefault()
    closePicker()
    return
  }
  const typing=key.length===1&&/[а-яёa-z0-9]/i.test(key)
  if(!typing&&!['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(key))return
  e.preventDefault()
  if(!trigger){
    togglePicker(button,true)
    if(!typing&&key!=='Home'&&key!=='End')return
  }
  const items=pickerItems.get(button.id)
  if(key==='Enter'||key===' ')return chooseOption(activeIndex)
  if(typing){
    const time=Date.now()
    searchText=(time-lastKey<750?searchText:'')+key.toLowerCase()
    lastKey=time
    const index=items.findIndex(item=>item.label.toLowerCase().startsWith(searchText))
    if(index>=0)highlightOption(index,true)
    return
  }
  const columns=button.id==='month'?3:1
  const target={ArrowUp:activeIndex-columns,ArrowDown:activeIndex+columns,
    ArrowLeft:activeIndex-1,ArrowRight:activeIndex+1,Home:0,End:items.length-1}
  highlightOption(target[key],true)
})

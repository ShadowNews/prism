const $ = s => document.querySelector(s)
const icon = name => `<i data-lucide="${name}"></i>`
const paint = () => {
  lucide.createIcons({attrs:{'stroke-width':1.8}})
}
const escapeHTML = s => String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const chartFont=getComputedStyle(document.body).fontFamily
const content=$('#report'), modal=$('#modal')
let dataset='demo',coffee=false,airport=false
let profile='network'
const accessCity=()=>config.scope||config.profiles[profile]?.city
const storageKey=k=>dataset!=='demo'?'prism.'+dataset+'.'+k:accessCity()?'prism.city.'+accessCity()+'.'+k:'prism.'+k
const read = k => JSON.parse(localStorage.getItem(storageKey(k))||'[]')
const save = (k,v) => {localStorage.setItem(storageKey(k),JSON.stringify(v)); counts()}
function counts(){
  const items=read('reports')
  $('#count').textContent=items.length||''
  $('#recent').hidden=!items.length
  $('#recent').innerHTML='<h4>Недавние отчёты</h4>'+items.slice(0,4).map(({text},i)=>
    `<button data-recent="${i}">${icon('file-chart-column')}<span>${escapeHTML(text)}</span></button>`).join('')
  paint()
}
const fmt = (v,d=0) => v.toLocaleString('ru-RU',{maximumFractionDigits:d,minimumFractionDigits:d})
const isLight=()=>document.documentElement.dataset.theme==='light'
// ECharts needs resolved colors for its SVGs and gradients. Read the same variables as the controls.
const themeColor=name=>getComputedStyle(document.documentElement).getPropertyValue('--'+name).trim()
const palette=()=>['ink','chart-secondary','chart-blue','chart-rose','chart-deep'].map(themeColor)
const axisLabel=()=>({hideOverlap:true,color:themeColor('muted'),fontFamily:chartFont,fontSize:Math.max(14,parseFloat(getComputedStyle(document.documentElement).fontSize)*.85)})
let colors=palette()
function themeName(){
  $('#themeName').textContent=isLight()?'Тёмная тема':'Светлая тема'
}
function toggleTheme(){
  document.documentElement.dataset.theme=isLight()?'dark':'light'
  localStorage.setItem('prism.theme',document.documentElement.dataset.theme)
  themeName()
  colors=palette()
  const y=window.scrollY
  if(page==='home'&&current)dashboard()
  else if(page!=='home')library(page)
  window.scrollTo(0,y)
}
function chartTabs(){
  return chartNames.map((x,i)=>`<button data-chart="${x}" class="${x===chartType?'on':''}" aria-pressed="${x===chartType}">${['Линии','Столбцы','Таблица'][i]}</button>`).join('')
}
themeName()
const icons=['wallet','shopping-bag','receipt-text','undo-2']
const titles={revenue:'выручки',orders:'заказов',ticket:'среднего чека',returns:'возвратов'}
const prompts=['Как изменились продажи?','Почему упала выручка?','Средний чек по городам']
const chartNames=['line','bar','table']
let config, metrics, current, plan, charts=[], page='home', chartType='line', pending, seq=0, notice
function money(v,k='revenue',compact=true) {
  const unit=metrics[k].unit
  if(k==='revenue'&&compact && Math.abs(v)>=1e6) return fmt(v/1e6,2)+' млн ₽'
  return fmt(v,k==='returns'?2:0)+(unit?' '+unit:'')
}
function change(a,b,k) {
  const diff=k==='returns'?a-b:100*(a-b)/b
  if(!Number.isFinite(diff))return '—'
  return `<span class="delta ${diff*(k==='returns'?-1:1)<0?'bad':''}">${icon(diff>=0?'arrow-up-right':'arrow-down-right')}${fmt(Math.abs(diff),k==='returns'?2:1)}${k==='returns'?' п.п.':'%'}</span>`
}
function toast(text){
  $('#toast').textContent=text
  $('#toast').className='show'
  clearTimeout(notice)
  notice=setTimeout(()=>$('#toast').className='',4000)
}
function popup(title,body,wide=false){
  closePicker()
  modal.className=wide?'wide':''
  modal.setAttribute('aria-labelledby','modal-title')
  modal.innerHTML=`<div class="top modal-heading">
    <h2 id="modal-title" tabindex="-1" autofocus>${title}</h2>
    <button class="modal-close" data-do="close" aria-label="Закрыть">${icon('x')}</button>
  </div><div class="modal-body">${body}</div>`
  if(!modal.open)modal.showModal()
  paint()
  fitAudit()
}
function heading(p){
  if(airport)return airportTitle(p)
  if(coffee)return coffeeTitle(p)
  return [metrics[p.metric].name, p.city,p.category,config.months[p.month-1]+' 2026'].filter(Boolean).join(' · ')
}
function monthSelection(){
  const s=current.selection
  if(!s)return ''
  const ties=s.months.length>1?' · Совпадения: '+s.months.map(periodName).join(', '):''
  return `<div class="search-result">${icon('calendar-search')}<span>${escapeHTML(s.label)} · ${periodName(s.first)} — ${periodName(s.last).toLowerCase()} · ${s.count} мес.${ties}</span></div>`
}
function track(item) {
  const list=read('history').filter(x=>x.text!==item.text||JSON.stringify(x.plan)!==JSON.stringify(item.plan))
  save('history',[item,...list].slice(0,40))
}
async function requestReport(payload){
  const r=await fetch('/api/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  const data=await r.json()
  if(!r.ok)throw Object.assign(Error(data.error||'Ошибка запроса'),{status:r.status})
  return data
}
async function load(p={},question='',follow=''){
  const id=++seq
  if(dataset!=='demo')p={...p,dataset}
  const payload={plan:p,question}
  if(!config.scope&&dataset==='demo')payload.profile=profile
  try{
    const data=window.prismDemo?prismDemo.report(payload):await requestReport(payload)
    if(id!==seq)return
    if(data.mode==='clarify'){
      pending={plan:data.plan,question}
      if(coffee)return coffeeClarify()
      const options=Object.entries(metrics).map(([k,v],i)=>
        `<button class="choice" data-clarify="${k}">${icon(icons[i])}<div><b>${v.name}</b><small>${v.formula}</small></div>${icon('chevron-right')}</button>`).join('')
      popup('Что считать продажами?',`<p class="modal-note">«${escapeHTML(question)}»</p>
        <p>Выберите показатель. Период и фильтры сохранятся.</p>${options}`)
      return
    }
    current=data
    plan=data.plan
    current.text=question||follow
    if(current.text&&!guideStep)track({plan,text:current.text,search:!!current.selection})
    dashboard()
    if(data.mode==='analysis')analysis()
    if(data.mode==='cohorts')cohorts()
    if(data.mode==='opposites')airportMonths()
  }catch(e){
    if(id!==seq)return
    const limited=e.status===403
    const retry=airport?'А в среднем за день?':coffee?'Покажи продажи всей сети':'Покажи выручку'
    const title=limited?'Действует ограничение доступа':e.status===400?'Уточните вопрос':'Не удалось получить ответ'
    const example=question&&current&&e.status<500?`<button class="choice" data-prompt>${icon('sparkles')}<b>${retry}</b>${icon('arrow-up-right')}</button>`:''
    popup(title,`<p class="modal-note">${escapeHTML(e.message)}</p>${example}
      <button class="primary" data-do="editQuestion">Изменить вопрос</button>`)
  }
}
function switchPage(name,title,filters=''){
  // A chart or filter can replace the report independently of a guided click.
  if(guideTarget)endGuide()
  closePicker()
  page=name
  $('.heading h1').textContent=title
  $('#period').innerHTML=filters
  $('.tools .audit').hidden=name!=='home'
  $('.tools [data-do=save]').hidden=name!=='home'
  $('.tools [data-do=home]').hidden=name==='home'
  $('.heading').hidden=false
  closePanels()
  chartSizes.disconnect()
  listSizes.disconnect()
  charts.forEach(c=>c.dispose())
  charts=[]
  document.title=title+' · PRISM'
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.do===name))
  window.scrollTo(0,0)
}
function pairs(){
  const [prev,now]=current.totals
  const get=period=>current.grouped.filter(d=>d.period===period)
  return get(now.period).map(d=>({d,b:get(prev.period).find(x=>x.segment===d.segment)})).sort((x,y)=>y.d[plan.metric]-x.d[plan.metric])
}
function dashboard(){
  if(airport)return airportDashboard()
  if(coffee)return coffeeDashboard()
  const k=plan.metric, [prev,now]=current.totals, month=config.months[plan.month-1],before=config.months[plan.month-2]
  const cityOptions=accessCity()?[accessCity()]:['',...config.cities]
  const list=pairs()
  const lead=list[0].d
  const city=plan.group==='city'
  const answer=`${metrics[k].name} · ${month.toLowerCase()} — <b>${money(now[k],k,false)}</b> ${change(now[k],prev[k],k)} к предыдущему месяцу. ${list.length>1?`Максимум в разрезе «${city?'Города':'Категории'}» — ${lead.segment} (${money(lead[k],k)}).`:''}`
  switchPage('home','Обзор продаж',
    selector('month',config.periods,config.periods.map(n=>config.months[n-1]+' 2026'),plan.month) +
    selector('city',cityOptions,cityOptions.map(x=>x||'Все города'),plan.city))
  content.innerHTML=`${questionBox("Задайте вопрос о продажах…","Вопрос о продажах",prompts)}
   ${current.text?`<div class="answer"><b>${escapeHTML(current.text)}</b><div>${answer}</div></div>`:''}
   ${plan.category?`<button class="filter" data-do="clearCat">${plan.category} ${icon('x')}</button>`:''}
   <div class="cards">${Object.keys(metrics).map((m,i)=>`<button data-metric="${m}" aria-pressed="${k===m}" class="card kpi ${k===m?'selected':''}" style="--ink:${colors[i]}">
    <span class="label">${metrics[m].name}</span>
    <strong>${money(now[m],m)}</strong>
    <span class="under">${change(now[m],prev[m],m)}<small>к ${['маю','июню','июлю','августу','сентябрю','октябрю'][plan.month-6]}</small></span><span class="mini" id="mini${i}"></span></button>`).join('')}</div>
   <div class="panels">
    <section class="card chart">
      <div class="top"><h2>Динамика ${titles[k]}</h2><div class="tabs" role="group" aria-label="Вид графика">${chartTabs()}</div></div>
      <div class="legend"><span>${month} 2026</span><span>${before} 2026</span></div>
      <div id="chart"></div>
    </section>
    <section class="card ranking">
     <div class="top"><h2>${metrics[k].name}</h2>${selector('group',['category','city'],['По категориям','По городам'],plan.group)}</div>
     <div class="rows">${list.map(({d,b},i)=>`<button class="rank" data-segment="${d.segment}" title="Открыть детализацию">
      <div><b>${d.segment}</b><b>${money(d[k],k)}</b></div>
      <div><span class="track"><span style="width:${100*d[k]/lead[k]}%;background:${colors[i]}"></span></span>${change(d[k],b[k],k)}</div></button>`).join('')}</div>
    </section>
   </div>
   <div class="card insight"><div><h3>${k==='revenue'?'Что повлияло на выручку?':'Изменение показателя'}</h3>
   <p>${k==='revenue'?`Число заказов ${now.orders>prev.orders?'выросло':'снизилось'} на ${fmt(Math.abs(100*(now.orders/prev.orders-1)),1)}%, средний чек ${now.ticket>prev.ticket?'вырос':'снизился'} на ${fmt(Math.abs(100*(now.ticket/prev.ticket-1)),1)}%.`:answer}</p></div>
   <button class="secondary" data-do="analysis">Подробнее</button></div>
   <footer><span>Данные на ${current.asOf}</span></footer>`
  paint()
  fitReport()
  plot()
}
function seriesData(rows,period,k){return rows.filter(d=>d.period===period).map(d=>d[k])}
function comparisonColors(index){
  const ink=colors[index], prior=colors[index%2===0?1:0]
  const legend=$('.legend')
  legend.style.setProperty('--ink',ink)
  legend.style.setProperty('--chart-secondary',prior)
  return [ink,prior]
}
function gradient(color) {
  return new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:color+'50'},{offset:1,color:color+'02'}])
}
function renderChart(el,options){
  const c=echarts.init($(el),null,{renderer:'svg'})
  charts.push(c)
  chartSizes.observe(c.getDom())
  const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches
  c.setOption({animation:motion,animationDuration:el==='#chart'?860:650,animationEasing:'cubicOut',
    animationDurationUpdate:430,animationEasingUpdate:'cubicInOut',...options,
    tooltip:options.tooltip?{
      renderMode:'html',
      className:'chart-tooltip',
      backgroundColor:themeColor('tooltip'),borderColor:themeColor('tooltip-edge'),borderRadius:10,
      axisPointer:{type:'line',lineStyle:{color:themeColor('muted'),type:'dashed'}},
      padding:[8,12],shadowBlur:16,shadowOffsetY:4,shadowColor:'rgba(0,0,0,.24)',
      textStyle:{color:themeColor('paper'),fontFamily:chartFont,fontSize:15},
      transitionDuration:motion ? .16 : 0,hideDelay:motion ? 50 : 0,
      position:([x],_items,_element,_rect,{contentSize,viewSize})=>{
        const [width]=contentSize
        const left=Math.max(0,Math.min(x-width/2,viewSize[0]-width))
        return [left,8]
      },
      ...options.tooltip
    }:undefined})
  return c
}
function plot(){
  const {daily,totals}=current,k=plan.metric, [prev,now]=totals
  Object.keys(metrics).forEach((m,i)=>{
    const data=seriesData(daily,now.period,m)
    const trend=data.map((v,i)=>data.slice(Math.max(0,i-2),i+1).reduce((a,b)=>a+b)/Math.min(i+1,3))
    renderChart('#mini'+i,{grid:{top:4,bottom:0,left:1,right:1},xAxis:{type:'category',show:false,boundaryGap:false},yAxis:{show:false,scale:true},series:[{type:'line',symbol:'none',smooth:.28,data:trend,lineStyle:{color:colors[i],width:1.9},areaStyle:{color:gradient(colors[i])}}]})
  })
  const a=seriesData(daily,now.period,k), b=seriesData(daily,prev.period,k)
  const days=Array.from({length:Math.max(a.length,b.length)},(_,i)=>i+1)
  const names=[config.months[plan.month-1],config.months[plan.month-2]]
  const [ink,priorInk]=comparisonColors(Object.keys(metrics).indexOf(k))
  if(chartType==='table'){
    $('#chart').innerHTML=`<table><thead><tr><th>День</th><th>${names[0]}</th><th>${names[1]}</th></tr></thead><tbody>${days.map((d,i)=>`<tr><td>${d}</td>${[a,b].map(x=>`<td>${x[i]==null?'—':money(x[i],k,false)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    watchRows($('#chart'))
    return
  }
  const line=chartType==='line'
  const label=axisLabel()
  renderChart('#chart',{
    grid:{left:2,top:15,bottom:5,right:12,containLabel:true},
    tooltip:{trigger:'axis',confine:true,formatter:xs=>`<b>${+xs[0].axisValue}-е число</b><br>`+xs.filter(x=>x.value!=null&&!isNaN(x.value)).map(x=>x.marker+' '+x.seriesName+'　'+money(x.value,k,false)).join('<br>')},
    xAxis:{type:'category',data:days.map(String),boundaryGap:!line,axisLabel:{...label,margin:15,interval:(i)=>i===0||(i+1)%5===0,formatter:d=>d==='1'?d+' '+names[0].slice(0,3).toLowerCase():d},axisTick:{show:false},axisLine:{show:false}},
    yAxis:{type:'value',scale:line,splitNumber:5,axisLabel:{...label,margin:12,formatter:v=>k==='revenue'?v>=1e6?fmt(v/1e6,1)+' млн':fmt(v/1000)+' тыс.':fmt(v,k==='returns'?1:0)+(k==='returns'?'%':'')},splitLine:{lineStyle:{type:'dashed',color:themeColor('grid')}}},
    series:[a,b].map((data,i)=>({name:names[i],data,type:chartType,smooth:.32,showSymbol:false,symbol:'circle',symbolSize:8,z:i?1:2,itemStyle:{color:i?priorInk:ink,borderRadius:3},lineStyle:{width:i?2:3,type:i?'dashed':'solid'},areaStyle:!i&&line?{color:gradient(ink)}:undefined}))
  })
}
function signed(v,k){
  return (v>0?'+':'')+(k==='returns'?fmt(v,2)+' п.п.':money(v,k,false))
}
function analysis(){
  const [b,a]=current.totals,k=plan.metric
  const by=pairs().sort((x,y)=>Math.abs(y.d[k]-y.b[k])-Math.abs(x.d[k]-x.b[k]))
  const volume=(a.orders-b.orders)*b.ticket
  const ticket=a.orders*(a.ticket-b.ticket)
  const total=a[k]-b[k], additive=['revenue','orders'].includes(k)
  const result=modalResult({
    label:metrics[k].name,period:config.months[plan.month-1]+' 2026',
    value:signed(total,k),delta:k==='returns'?'':change(a[k],b[k],k),
    comparison:[plan.city,plan.category,'К предыдущему месяцу'].filter(Boolean).join(' · ')
  })
  const factors=k==='revenue'?modalSection('calculator','Как сложилась разница',
    auditFields({'Число заказов':signed(volume,k),'Средний чек':signed(ticket,k)})+
    '<p>Сначала меняем количество заказов при прежнем чеке, затем применяем новый чек ко всем заказам текущего месяца. Округление до рубля.</p>'):''
  popup('Разбор изменения',`${result}
   <h3>${additive?'Вклад в изменение':'Изменения по группам'} · ${plan.group==='city'?'города':'категории'}</h3>
   ${by.map(({d,b})=>`<button class="line choice" data-segment="${d.segment}">${d.segment}<b>${signed(d[k]-b[k],k)} ${icon('chevron-right')}</b></button>`).join('')}
   <p>${additive?'Сумма вкладов равна общему изменению.':'Средние и доли нельзя складывать.'} Разбор показывает, где изменились показатели. Для установления причин нужны дополнительные данные.</p>
   ${factors}
   <button class="secondary" data-do="audit">${icon('shield-check')}Проверить расчёт</button>`,true)
}
function modalResult({label,period,value,delta,comparison}){
  return `<section class="audit-result">
    <div class="audit-label"><b>${label}</b><span>${period}</span></div>
    <div class="audit-value"><strong>${value}</strong>${delta}</div>
    <div class="audit-base">${comparison}</div>
  </section>`
}
function modalSection(symbol,title,body){
  return `<details class="audit-section">
    <summary>${icon(symbol)}${title}${icon('chevron-down')}</summary>
    <div class="audit-body">${body}</div>
  </details>`
}
function auditFields(fields){
  return `<dl class="audit-fields">${Object.entries(fields).map(([label,value])=>
    `<div><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd></div>`).join('')}</dl>`
}
function showAudit({value,delta,period,comparison,breakdown,sections,metric=metrics[plan.metric]}){
  const queries=Object.entries(current.queries).map(([label,sql])=>{
    const params=coffee ? (sql.includes('?')?'Параметр '+plan.month:'') : 'Параметры\n'+JSON.stringify(current.args)
    return `<h3>${escapeHTML(label)}</h3><pre>${escapeHTML(params?sql+'\n\n'+params:sql)}</pre>`
  }).join('')
  popup('Проверка расчёта',`
    ${modalResult({label:metric.name,period,value,delta,comparison})}
    <p class="audit-definition">${metric.formula}</p>
    ${breakdown}
    ${sections}
    ${modalSection('database','Запросы SQL',queries)}`,true)
}
function audit(){
  if(airport)return airportAudit()
  if(coffee)return coffeeAudit()
  const [b,a]=current.totals,k=plan.metric
  const lastDay=p=>new Date(2026,p,0).getDate()
  const dates=n=>`01–${lastDay(n)}.${String(n).padStart(2,'0')}.2026`
  const filters=(plan.city||'Все города')+' · '+(plan.category||'Все категории')
  const meta={'Владелец':metrics[k].owner+' · версия 1.0','Доступ':accessCity()||'Вся сеть',
    'Источник':current.source+' · SQLite · только чтение','Срез':current.asOf}
  showAudit({
    value:money(a[k],k,false), delta:change(a[k],b[k],k), period:dates(plan.month),
    comparison:`${dates(plan.month-1)} · ${money(b[k],k,false)}`,
    breakdown:auditFields({'Фильтры':filters})+
      `<p class="audit-check">${icon('circle-check')}За каждый день есть все выбранные города и категории. Итоги по выручке и заказам совпали с суммами по дням и группам.</p>`,
    sections:modalSection('file-text','Источник и доступ',auditFields(meta))
  })
}
function library(name){
  const title={reports:'Мои отчёты',history:'История'}[name]
  switchPage(name,title)
  const body=read(name).map(({text,plan},i)=>`<div class="line"><button class="choice" data-open="${i}">${icon(name==='reports'?'file-chart-column':'history')}<div><b>${escapeHTML(text)}</b><small>${escapeHTML(heading(plan))}${dataset!=='demo'?'':' · '+(plan.group==='city'?'По городам':'По категориям')}</small></div></button><button aria-label="Удалить" data-remove="${i}">${icon('trash-2')}</button></div>`).join('') || `<p>${name==='reports'?'Сохраните отчёт из обзора продаж, чтобы вернуться к нему позже.':'Задайте вопрос на странице обзора.'}</p>`
  content.innerHTML=`<div class="card library">${body}</div>`
  paint()
  watchRows($('.library'))
}
function profiles(){
  const choices=Object.entries(config.profiles).map(([id,{name,city}])=>
    `<button class="choice" data-profile="${id}" aria-pressed="${dataset==='demo'&&profile===id}">${icon(city?'store':'network')}<div><b>${name}</b><small>${city||'Все города сети'}</small></div>${icon(dataset==='demo'&&profile===id?'check':'chevron-right')}</button>`).join('')
  const source=coffee&&current?'<button class="secondary" data-do="sourceInfo">О данных «Дринкита»</button>':''
  popup('Демо-профили',choices
    ? `<p>Выберите, от чьего лица открыть витрину «Магазины · демо».</p>${choices}${source}`
    : `<p>Руководитель города · ${escapeHTML(config.scope)}. Профиль задан при запуске.</p>`)
}
const compactNav=matchMedia('(max-width:1100px)')
function showMenu(open){
  document.body.classList.toggle('toggle',open)
  $('#open-menu').setAttribute('aria-expanded',open)
  $('main').inert=open
  if(open)$('#side .active').focus()
}
compactNav.addEventListener('change',()=>showMenu(false))
const actions={
  theme:toggleTheme,
  menu:()=>showMenu(compactNav.matches&&!document.body.classList.contains('toggle')),
  home:()=>current?dashboard():load(),
  reports:()=>library('reports'),history:()=>library('history'),
  startGuide:toggleGuide,
  editQuestion:()=>$('#q')?.focus(),
  close:()=>modal.close(),audit,analysis,cohorts,coffeeDetail,
  clearCat:()=>load({...plan,category:''}),
  save:()=>{
    popup('Сохранить отчёт',`<form id="save">
      <label>Название отчёта<input value="${escapeHTML(heading(plan))}" maxlength="95" required></label>
      <p>В этом браузере сохранятся фильтры, показатель и вид графика. При открытии данные пересчитаются.</p>
      <button class="primary">${icon('bookmark')}Сохранить</button></form>`)
    $('#save input').select()
  },
  user:profiles,sourceInfo:coffeeSource,airportMonths
}
document.addEventListener('click',async e=>{
  const btn=e.target.closest('button,[data-do]')
  if(btn?.closest('#guide'))return guideControl(btn.dataset.do)
  if(!btn)return
  const next=guideTransition(btn)
  const request=dispatchButton(btn)
  if(next){
    const id=seq
    await request
    if(id===seq&&guideStep)showGuide(next)
  }
})
function dispatchButton(btn){
  const d=btn.dataset
  if(btn.classList.contains('picker'))return togglePicker(btn)
  if(d.do==='menu')return actions.menu()
  if(document.body.classList.contains('toggle'))showMenu(false)
  if(modal.open && !btn.form)modal.close()
  if(d.do)return actions[d.do]()
  if(d.profile){
    if(dataset==='demo'&&profile===d.profile)return
    profile=d.profile
    return changeSource('demo')
  }
  if(d.prompt!=null)return load(plan,btn.textContent.trim())
  if(d.lens)return load({...pending.plan,view:d.lens==='days'?'days':'stores'},'',pending.question+' · '+btn.querySelector('b').textContent)
  if(d.view)return switchView(d.view)
  if(d.clarify)return load({...pending.plan,metric:d.clarify},'',pending.question+' · '+metrics[d.clarify].name)
  if(d.period)return load({...plan,month:d.period})
  if(d.metric)return load({...plan,metric:d.metric})
  if(d.chart){
    chartType=d.chart
    if(coffee)updateChart()
    else dashboard()
    revealBlock($('.chart'))
    return
  }
  if(d.segment)return load({...plan,[plan.group]:d.segment,group:plan.group==='city'?'category':'city'})
  if(d.recent!=null){const item=read('reports')[d.recent];chartType=item.chartType||'line';return load(item.plan)}
  if(d.open!=null){
    const item=read(page)[d.open]
    chartType=item.chartType||'line'
    if(page==='history'&&item.search)return load(item.plan,item.text)
    return load(item.plan,'',page==='history'?item.text:'')
  }
  if(d.remove!=null){
    const list=read(page)
    list.splice(+d.remove,1)
    save(page,list)
    library(page)
  }
}
async function applyFilter(id,value){
  const y=window.scrollY
  if(id==='source')await changeSource(value)
  else {
    const p={...plan,[id]:value}
    if(id==='group' && p[value]&&!accessCity())p[value]=''
    if(id==='city'&&value&&p.group==='city')p.group='category'
    await load(p)
    if(id==='group'&&!modal.open)window.scrollTo(0,y)
  }
  if(!modal.open&&document.activeElement===document.body)document.getElementById(id)?.focus({preventScroll:true})
}
document.addEventListener('submit',e=>{
  e.preventDefault()
  if(e.target.id==='ask' && $('#q').value.trim()){
    endGuide()
    load(plan,$('#q').value.trim())
  }
  if(e.target.id==='save'){
    const text=$('#save input').value.trim()
    if(!text)return
    save('reports',[{text,plan,chartType},...read('reports')])
    modal.close()
    toast('Отчёт сохранён в «Мои отчёты»')
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('toggle')){
    showMenu(false)
    $('#open-menu').focus()
  }
  if(!modal.open&&!$('main').inert&&e.key==='/'&&$('#q')&&e.target.tagName!=='INPUT'){e.preventDefault();$('#q').focus()}
})
modal.addEventListener('click',e=>{if(e.target===modal&&e.clientX<modal.getBoundingClientRect().left)modal.close()})
async function init(){
  config=window.prismDemo?.config||await (await fetch('/api/config')).json()
  window.addEventListener('hashchange',openExample)
  return openExample()
}
async function openExample(){
  if(modal.open)modal.close()
  if(location.hash==='#learn'){
    history.replaceState(null,'',location.pathname+location.search)
    if(!current)await selectSource(config.coffee?'drinkit':'demo')
    if(!guideStep&&!modal.open)toggleGuide()
    return
  }
  profile='network'
  // Only public presentation examples can set initial filters.
  if(config.airport && location.hash==='#airport')return selectSource('airport')
  if(!window.prismDemo && !config.scope && location.hash==='#kazan'){
    return selectSource('demo',{metric:'revenue',city:'Казань',group:'category',month:11})
  }
  if(config.coffee && location.hash==='#drinkit'){
    return selectSource('drinkit',{metric:'sales',month:'2026-11',compare:'mom',view:'days'})
  }
  return selectSource(config.coffee?'drinkit':'demo')
}
function changeSource(source){
  // Drop the link to the previous slide when a user changes the dataset.
  if(location.hash)history.replaceState(null,'',location.pathname+location.search)
  return selectSource(source)
}
async function selectSource(source,initialPlan={}){
  dataset=source
  coffee=source==='drinkit'
  airport=source==='airport'
  endGuide()
  current=plan=pending=null
  chartType='line'
  metrics=airport?config.airport:coffee?config.coffee:config.metrics
  if(window.prismDemo){
    $('#workspace').innerHTML='<button class="select source" data-do="sourceInfo">Дринкит</button>'
    $('.profile-button').hidden=true
  }else $('#workspace').innerHTML=selector('source',['drinkit','demo','airport'],['Дринкит','Магазины · демо','Аэропорт Чанги'],dataset)
  $('#workspace').hidden=!!accessCity()
  $('#profileName').textContent=dataset!=='demo'?'Демо-профили':accessCity()||'Вся сеть'
  document.body.classList.toggle('coffee',coffee)
  document.body.classList.toggle('airport',airport)
  $('.heading').hidden=true
  content.textContent='Загружаем витрину…'
  counts()
  await load(initialPlan)
}
init().catch(error=>{console.error(error);content.textContent='Не удалось подключиться к локальному серверу. Обновите страницу.'})

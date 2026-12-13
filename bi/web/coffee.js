function coffeePrompts(){
  return ['Как изменились продажи?',
    dailySales()?'Оборот за месяц':'А в среднем за день?',
    plan.compare==='mom'?'Сравни с прошлым годом':'Сравни с прошлым месяцем', 'Когда продажи были максимальными?']
}
const dailySales=()=>plan.metric==='sales'&&plan.view==='days'
const dailyMetric={name:'Продажи в день',formula:'Валовые продажи сети за месяц делим на число календарных дней. Сравниваем средние за день по двум месяцам. В исходном отчёте суммы округлены до миллионов рублей.'}
const monthName=m=>config.months[Number(m.slice(-2))-1]
const periodName=m=>monthName(m)+' '+m.slice(0,4)
const lensName=p=>p.compare==='mom'?'к пред. месяцу':'год к году'
const coffeeTitle=p=>[p.metric==='sales'&&p.view==='days'?dailyMetric.name:metrics[p.metric].name,periodName(p.month),lensName(p)].join(' · ')
const pct=v=>(v>0?'+':'')+fmt(v,1).replace('-','−')+'%'
const amount=(n,d=0)=>(n>0?'+':'')+fmt(n,d).replace('-','−')
const positive=v=>v<0?'negative':v>0?'positive':''
const tint=(v,label=pct(v))=>`<b class="${positive(v)}">${label}</b>`
const pdfLink=(r,page,title)=>`<a href="${r.source}#page=${page}" target="_blank" rel="noopener">${title} ${icon('arrow-up-right')}</a>`
const baseLink='https://dodobrands.io/reports/monthly/report-monthly-nov-'
function coffeeClarify(){
  popup('Какие продажи сравнить?',`<p class="modal-note">«${escapeHTML(pending.question)}» · ${periodName(pending.plan.month)}</p>
    <button class="choice" data-lens="stores">${icon('store')}<div><b>Всей сети за месяц</b><small>Покажем вклад действующих и новых кофеен</small></div>${icon('chevron-right')}</button>
    <button class="choice" data-lens="days">${icon('calendar-days')}<div><b>В среднем за день</b><small>Учтём разницу в длине месяцев</small></div>${icon('chevron-right')}</button>`)
}
function coffeeSource(){
  const r=current.focus
  popup('Данные «Дринкита»',`
    <p class="modal-note">Сводные показатели сети из ежемесячных отчётов Dodo Brands за декабрь 2025 — ноябрь 2026.</p>
    <h3>${periodName(plan.month)}</h3>
    <p class="audit-links">${pdfLink(r,r.page,'Продажи и вклад кофеен')} ${pdfLink(r,r.page+1,'Возраст кофеен')}</p>
    ${modalSection('file-text','Откуда взяты данные',`<p>Данные импортированы из PDF. Число точек взято с пятой страницы ноябрьских отчётов за <a target="_blank" rel="noopener" href="${baseLink}2025.pdf#page=5">2025</a> и <a target="_blank" rel="noopener" href="${baseLink}2026.pdf#page=5">2026</a> годы.</p>
      <p>Кассы и Dodo IS к стенду не подключены. Сохранённые отчёты и история остаются в этом браузере. В полной версии на Python доступна отдельная витрина магазинов.</p>`)}`)
}
function coffeeAnswer(r){
  const ctx=`${periodName(plan.month)} и ${periodName(r.priorMonth).toLowerCase()}`
  if(plan.metric==='stores')return `${ctx} · ${r.stores} и ${r.priorStores} кофеен на конец месяца. Изменение сети с учётом закрытий — ${amount(r.stores-r.priorStores)}.`
  if(plan.metric!=='sales')return `${ctx} · ${metrics[plan.metric].name} в действующих кофейнях — ${tint(r[plan.metric])}. В отчёте опубликовано только изменение в процентах.`
  if(plan.view==='days')return `${periodName(plan.month)} — <b>${fmt(r.daily,2)} млн ₽ в день</b> (${tint(r.dailyGrowth)}). ${periodName(r.priorMonth)} — ${fmt(r.priorDaily,2)} млн ₽ в день. За месяц ${tint(r.growth)}.`
  return `${ctx} · продажи сети ${fmt(r.sales)} млн ₽ (${tint(r.growth)}). Действующие кофейни дали ${tint(r.existing,amount(r.existing)+' млн ₽')} (${pct(r.rate)}), новые ${tint(r.added,amount(r.added)+' млн ₽')}.`
}
function coffeeDashboard(){
  const r=current.focus,months=current.series.map(x=>x.month).reverse()
  const daily=plan.view==='days'
  const labels=[(daily?fmt(r.daily,2):fmt(r.sales))+' <small>млн ₽</small>',fmt(r.stores),pct(r.orders),pct(r.ticket)]
  const prev=monthName(r.priorMonth).slice(0,3).toLowerCase()+'. '+r.priorMonth.slice(2,4)
  const detail=[tint(daily?r.dailyGrowth:r.growth)+'<small>к '+prev+'</small>',tint(r.stores-r.priorStores,amount(r.stores-r.priorStores))+'<small>к '+prev+'</small>','<small>Действующие точки</small>','<small>Действующие точки</small>']
  switchPage('home','Обзор сети',
    selector('month',months,months.map(periodName),plan.month) +
    selector('compare',['mom','yoy'],['К прошлому месяцу','Год к году'],plan.compare))
  content.innerHTML=`${questionBox("Спросите о продажах сети…","Вопрос о сети",coffeePrompts())}
   ${current.text?`<div class="answer" role="status"><b>${escapeHTML(current.text)}</b>${monthSelection()}<div>${coffeeAnswer(r)}</div></div>`:''}
   <div class="cards">${Object.keys(metrics).map((m,i)=>`<button data-metric="${m}" aria-pressed="${plan.metric===m}" class="card kpi ${plan.metric===m?'selected':''}" style="--ink:${colors[i]};--n:${i}">
    <span class="label">${daily&&i===0?dailyMetric.name:metrics[m].name}</span>
    <strong class="${i>1?positive(r[m]):''}">${labels[i]}</strong>
    <span class="under">${detail[i]}</span><span class="mini" id="mini${i}"></span></button>`).join('')}</div>
   <div class="panels">
    <section class="card chart">
      <div class="top"><h2>${[daily?'Продажи в день, млн ₽':'Продажи, млн ₽','Количество кофеен','Заказы в действующих точках, %','Средний чек в действующих точках, %'][Object.keys(metrics).indexOf(plan.metric)]}</h2><div class="tabs" role="group" aria-label="Вид графика">${chartTabs()}</div></div>
      <div class="legend"></div><div id="chart"></div>
    </section>
    <section class="card ranking split"></section>
   </div>
   <div class="card insight"><div><h3>${r.days!==r.priorDays?'Что меняет длина месяца?':'Как изменилась сеть?'}</h3>
   <p>${r.days!==r.priorDays?`В месяце ${r.days} дн. против ${r.priorDays}. Продажи в день ${tint(r.dailyGrowth)}, за весь месяц ${tint(r.growth)}. В действующих точках заказы ${tint(r.orders)}, чек ${tint(r.ticket)}.`:`Продажи всей сети ${tint(r.growth)}, в действующих кофейнях ${tint(r.rate)}. Заказы в них ${tint(r.orders)}, средний чек ${tint(r.ticket)}.`}</p></div>
   <button class="secondary" data-do="cohorts">Кофейни по возрасту</button></div>
   <footer>${pdfLink(r,r.page,'Dodo Brands · '+periodName(plan.month))}<span>Вся сеть · данные на ${r.asOf}</span></footer>`
  paint()
  renderBreakdown(plan.view)
  Object.keys(metrics).forEach((m,i)=>{
    const data=current.series.map(d=>d[daily&&i===0?'daily':m])
    renderChart('#mini'+i,{grid:{top:4,bottom:1,left:1,right:1},xAxis:{type:'category',show:false,boundaryGap:false},yAxis:{show:false,scale:true},series:[{type:'line',symbol:'none',smooth:.32,data,lineStyle:{color:colors[i],width:1.9},areaStyle:{color:gradient(colors[i])}}]})
  })
  updateChart()
}
function switchView(view){
  const y=window.scrollY
  const refocus=document.activeElement?.hasAttribute('data-view')
  plan={...plan,metric:'sales',view}
  current.text=''
  coffeeDashboard()
  revealBlock($('.ranking'))
  if(refocus){
    window.scrollTo(0,y)
    $(`[data-view="${view}"]`).focus({preventScroll:true})
  }
}
function renderBreakdown(view){
  const r=current.focus,days=view==='days'
  const entries=days?[[`Длина месяца · ${r.priorDays} → ${r.days} дн.`,r.calendarPart],['Вклад дневного темпа',r.pacePart]]:[['Действующие кофейни',r.existing],['Новые кофейни',r.added]]
  const scale=Math.max(...entries.map(x=>Math.abs(x[1])),1)
  $('.split').innerHTML=`<div class="top"><h2>Разбор продаж</h2></div>
  <div class="switch">${['stores','days'].map((v,i)=>`<button data-view="${v}" aria-pressed="${v===view}">${['По кофейням','По календарю'][i]}</button>`).join('')}</div>
  <div class="breakdown"><div class="top"><span>${monthName(r.priorMonth)} ${r.priorMonth.slice(0,4)}</span><b>${fmt(r.prior)} млн ₽</b></div>
  ${entries.map(([key,v],i)=>`<div class="factor"><div class="top"><span>${key}</span>${tint(v,amount(v,days?1:0)+' млн ₽')}</div><div class="track"><span class="${positive(v)}" style="--n:${i};width:${Math.abs(v)/scale*100}%"></span></div></div>`).join('')}
  ${!days&&r.residual?`<div class="top"><small>Округление</small><small>${amount(r.residual)} млн ₽</small></div>`:''}
  <div class="top sum"><b>Изменение</b>${tint(r.diff,amount(r.diff)+' млн ₽')}</div></div>
  <button class="openDetail" data-do="coffeeDetail">Подробный разбор</button>`
  paint()
}
function updateChart(){
  listSizes.disconnect()
  const previous=charts.find(c=>c.getDom()===$('#chart'))
  if(previous){charts=charts.filter(c=>c!==previous);previous.dispose()}
  $('#chart').replaceChildren()
  document.querySelectorAll('[data-chart]').forEach(b=>{b.classList.toggle('on',b.dataset.chart===chartType);b.setAttribute('aria-pressed',b.dataset.chart===chartType)})
  const m=plan.metric, rows=current.series, idx=Object.keys(metrics).indexOf(m)
  const labels=rows.map(d=>monthName(d.month).slice(0,3))
  const daily=dailySales(), prior=plan.compare==='mom'?'Месяцем ранее':'Годом ранее'
  const series=[rows.map(d=>d[daily?'daily':m])]
  const shortPeriod=d=>monthName(d.month).slice(0,3)+' '+d.month.slice(2,4)
  const range=shortPeriod(rows[0])+' — '+shortPeriod(rows.at(-1)).toLowerCase()
  const names=[idx<2?range:plan.compare==='mom'?'К предыдущему месяцу':'К тому же месяцу год назад']
  if(idx<2){series.push(rows.map(d=>d[daily?'priorDaily':m==='sales'?'prior':'priorStores']));names.push(prior)}
  const [ink,priorInk]=comparisonColors(idx),line=chartType==='line'
  const val=v=>idx>1?pct(v):fmt(v,daily?2:0)+(m==='sales'?' млн ₽':'')
  $('.legend').innerHTML=names.map(n=>`<span>${n}</span>`).join('')
  fitReport()
  if(chartType==='table'){
    $('#chart').innerHTML=`<table><thead><tr><th>Месяц</th>${names.map(n=>`<th>${n===range?'Значение':n}</th>`).join('')}</tr></thead><tbody>${rows.map((d,i)=>`<tr class="${d.month===plan.month?'highlight':''}"><td>${periodName(d.month)}</td>${series.map(a=>`<td>${val(a[i])}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    watchRows($('#chart'))
    return
  }
  const label=axisLabel()
  const active=rows.findIndex(d=>d.month===plan.month)
  const instance=renderChart('#chart',{
    grid:{left:3,top:15,bottom:4,right:16,containLabel:true},
    tooltip:{trigger:'axis',confine:true,
      formatter:xs=>xs.map(x=>{
        const row=rows[x.dataIndex]
        return x.marker+' '+periodName(x.seriesIndex?row.priorMonth:row.month)+'　'+val(x.value)
      }).join('<br>')},
    xAxis:{type:'category',data:labels,boundaryGap:!line,axisLabel:{...label,margin:15,hideOverlap:true},axisTick:{show:false},axisLine:{show:false}},
    yAxis:{type:'value',splitNumber:5,axisLabel:{...label,margin:12,formatter:v=>fmt(v)+(idx>1?'%':'')},splitLine:{lineStyle:{type:'dashed',color:themeColor('grid')}}},
    series:series.map((data,i)=>({name:names[i],data,type:chartType,smooth:.28,showSymbol:false,symbol:'circle',symbolSize:8,z:i?1:2,
      animationDelay:line?i*80:j=>j*32,barMaxWidth:24,
      markPoint:!i&&line?{symbol:'circle',symbolSize:12,silent:true,label:{show:false},itemStyle:{color:ink,borderWidth:3,borderColor:themeColor('surface'),shadowColor:ink,shadowBlur:16},animationDelay:540,data:[{coord:[active,data[active]]}]}:undefined,
      itemStyle:{color:i?priorInk:ink,borderRadius:4},lineStyle:{width:i?2.3:3.3,type:i?'dashed':'solid'},areaStyle:!i&&line?{color:gradient(ink)}:undefined}))
  })
  instance.getZr().on('click',e=>{
    const xy=[e.offsetX,e.offsetY]
    if(instance.containPixel('grid',xy)){
      const row=rows[instance.convertFromPixel({xAxisIndex:0},xy[0])]
      if(row&&row.month!==plan.month)load({...plan,month:row.month})
    }
  })
}
function coffeeContributions(r){
  return `<div class="audit-contributions">
    <div>Действующие кофейни ${tint(r.existing,amount(r.existing)+' млн ₽')}</div>
    <div>Новые кофейни ${tint(r.added,amount(r.added)+' млн ₽')}</div>
    ${r.residual?`<div>Округление в отчёте <b>${amount(r.residual)} млн ₽</b></div>`:''}
    <div>Изменение продаж ${tint(r.diff,amount(r.diff)+' млн ₽')}</div>
  </div>`
}

function coffeeDetail(){
  const r=current.focus
  const result=modalResult({
    label:'Изменение продаж сети',period:periodName(plan.month),
    value:amount(r.diff)+' млн ₽',delta:tint(r.growth),
    comparison:'Базовый месяц · '+periodName(r.priorMonth)
  })
  const calendar=`<p>${fmt(r.prior)} млн ₽ за ${r.priorDays} дн. → ${fmt(r.priorDaily,2)} млн ₽ в день.<br>
    ${fmt(r.sales)} млн ₽ за ${r.days} дн. → ${fmt(r.daily,2)} млн ₽ в день (${pct(r.dailyGrowth)}).</p>
    <p>При прежнем темпе за ${r.days} дн. сеть получила бы ${fmt(r.priorDaily*r.days,2)} млн ₽. Разница с этим ориентиром ${amount(r.pacePart,2)} млн ₽.</p>
    <p>Разбор по календарю и разбор по кофейням объясняют одну разницу. Складывать их между собой нельзя.</p>`
  let check='Проверьте, как изменилась загрузка давно открытых кофеен. Сравните заказы за час работы в сопоставимые дни.'
  if(r.orders<0 && r.ticket>=0){
    check='В действующих кофейнях стало меньше заказов. Прежде чем обсуждать скидки, сравните заказы за час работы в одинаковые дни недели на одних и тех же точках.'
  }else if(r.ticket<0){
    check='У действующих кофеен снизился средний чек. Проверьте долю скидок и состав заказа в сопоставимых точках.'
  }
  popup('Разбор продаж',`${result}
    <h3>Вклад кофеен</h3>
    ${coffeeContributions(r)}
    <p>В действующих кофейнях заказы ${tint(r.orders)}, средний чек ${tint(r.ticket)}, продажи ${tint(r.rate)}.</p>
    ${modalSection('calendar-days','Если учесть длину месяца',calendar)}
    ${modalSection('clipboard-check','Что проверить перед совещанием',`<p>${check} Для проверки причин нужны данные по точкам и сменам. В сводном отчёте такой детализации нет.</p>`)}
    <button class="secondary" data-do="audit">${icon('shield-check')}Проверить расчёт</button>`,true)
}
function cohorts(){
  const r=current.focus
  popup('Кофейни по возрасту',`<p class="modal-note">Россия · ${periodName(plan.month)} к тому же месяцу прошлого года. В таблице только сопоставимые кофейни старше года.</p>
  <div class="scroll"><table class="cohort-table"><thead><tr><th>Возраст</th><th>Точек</th><th>Заказы</th><th>Чек</th><th>Продажи</th></tr></thead>
  <tbody>${['1–2 года','2–3 года','Старше 3 лет'].map((age,i)=>`<tr>
    <td>${age}</td><td data-label="Точек">${r['ru'+i+'Count']}</td>
    <td data-label="Заказы">${tint(r['ru'+i+'Orders'])}</td>
    <td data-label="Чек">${tint(r['ru'+i+'Ticket'])}</td>
    <td data-label="Продажи">${tint(r['ru'+i+'Sales'])}</td>
  </tr>`).join('')}</tbody></table></div>
  <p>У кофеен старше трёх лет заказы ${tint(r.ru2Orders)}, чек ${tint(r.ru2Ticket)}. Продажи ${tint(r.ru2Sales)}.</p>
  ${modalSection('chart-line','Как читать таблицу','<p>Изменения показаны относительно своей группы год назад. Разница между группами сама по себе не доказывает влияние возраста.</p>')}
  ${pdfLink(r,r.page+1,'Dodo Brands · стр. '+(r.page+1))}`,true)
}
function coffeeAudit(){
  const r=current.focus
  const sales=plan.metric==='sales'
  const stores=plan.metric==='stores'
  const period=periodName(plan.month)+' · '+r.days+' дн.'
  const base=periodName(r.priorMonth)+' · '+r.priorDays+' дн.'
  let value=pct(r[plan.metric]), delta='', comparison='К периоду '+base.toLowerCase()
  if(dailySales()){
    value=fmt(r.daily,2)+' млн ₽'
    delta=tint(r.dailyGrowth)
    comparison=base+' · '+fmt(r.priorDaily,2)+' млн ₽ в день'
  }else if(sales){
    value=fmt(r.sales)+' млн ₽'
    delta=tint(r.growth)
    comparison=base+' · '+fmt(r.prior)+' млн ₽'
  }else if(stores){
    value=fmt(r.stores)
    const diff=r.stores-r.priorStores
    delta=tint(diff,amount(diff))
    comparison=base+' · '+fmt(r.priorStores)
  }
  const sources=auditFields({
    'Страны':'Россия, Казахстан, ОАЭ'+(r.countries===4?', Азербайджан':''),
    'Данные на':r.asOf,
    'Источник':'Dodo Brands · PDF → SQLite · только чтение'
  })+`<p class="audit-links">${pdfLink(r,r.page,'Продажи · стр. '+r.page)}
      ${pdfLink(r,r.page+1,'Возраст кофеен · стр. '+(r.page+1))}</p>
    <p>Число кофеен указано на стр. 5 ноябрьских отчётов за
      <a href="${baseLink}2025.pdf#page=5" target="_blank" rel="noopener">2025</a> и
      <a href="${baseLink}2026.pdf#page=5" target="_blank" rel="noopener">2026</a> годы.</p>`
  const contributions=coffeeContributions(r)
  const method=`<p>Продажи сети за месяц изменились на ${amount(r.diff)} млн ₽
    (${fmt(r.sales)} − ${fmt(r.prior)}). Проценты взяты из отчёта, суммы округлены до миллионов.</p>
    <h3>Действующие кофейни</h3>
    <p>Перемножаем индексы числа заказов и среднего чека, затем вычитаем единицу.
    Сверяем результат с ${pct(r.rate)} из отчёта с допуском 0,25 п. п.</p>
    <h3>Длина месяца</h3>
    <p>Умножаем средние продажи за день в базовом месяце на разницу в числе дней.
    Поправка составляет ${amount(r.calendarPart,2)} млн ₽. Изменение средних продаж за день даёт ещё ${amount(r.pacePart,2)} млн ₽.</p>`
  showAudit({
    value, delta, period, comparison, metric:dailySales()?dailyMetric:metrics[plan.metric],
    breakdown:dailySales()?auditFields({
      [periodName(plan.month)]:fmt(r.sales)+' ÷ '+r.days+' ≈ '+fmt(r.daily,2)+' млн ₽',
      [periodName(r.priorMonth)]:fmt(r.prior)+' ÷ '+r.priorDays+' ≈ '+fmt(r.priorDaily,2)+' млн ₽'
    }):sales?contributions:'',
    sections:modalSection('calculator','Как изменились продажи',(sales&&!dailySales()?'':contributions)+method)
      +modalSection('file-text','Источники и охват',sources)
  })
}

const airportTitle=p=>metrics[p.metric].name+' · '+periodName(p.month)+' · Чанги'
const airportLink=()=>`<a href="${current.source}" target="_blank" rel="noopener">Changi Airport Group ${icon('arrow-up-right')}</a>`
const airportShort=m=>monthName(m).slice(0,3)+' '+m.slice(2,4)
function airportMonths(){
  const examples=current.series.filter(r=>r.opposite).reverse()
  popup('Где вывод меняется?',`<p class="modal-note">В ${examples.length} из ${current.series.length} сравнений месячный итог и среднее за день менялись в разные стороны. Выберите месяц, чтобы проверить расчёт.</p>
    ${examples.map(r=>`<button class="choice" data-period="${r.month}">${icon('calendar-days')}<div><b>${periodName(r.month)}</b>
    <small>За месяц ${tint(r.growth)} · В день ${tint(r.dailyGrowth)}</small></div>${icon('chevron-right')}</button>`).join('')}`)
}
function airportAudit(){
  const r=current.focus, daily=plan.metric==='daily'
  const value=(n,d)=>fmt(n,d?2:0)+' тыс.'
  popup('Проверка расчёта',`
    ${modalResult({label:metrics[plan.metric].name,period:periodName(r.month),value:value(daily?r.daily:r.passengers,daily),
      delta:tint(daily?r.dailyGrowth:r.growth),comparison:periodName(r.priorMonth)+' · '+value(daily?r.priorDaily:r.prior,daily)})}
    <p class="audit-definition">${metrics[plan.metric].formula} Изменение в процентах равно отношению нового значения к предыдущему минус единица, умноженному на 100.</p>
    ${auditFields({[periodName(r.priorMonth)]:fmt(r.prior)+' ÷ '+r.priorDays+' = '+value(r.priorDaily,true)+'/день',
      [periodName(r.month)]:fmt(r.passengers)+' ÷ '+r.days+' = '+value(r.daily,true)+'/день',
      'За месяц':pct(r.growth),'В среднем за день':pct(r.dailyGrowth)})}
    ${modalSection('calculator','Как учли календарь',`<p>Изменение числа дней умножаем на среднее за день в предыдущем месяце. Получаем ${amount(r.calendarPart,2)} тыс. Изменение дневного темпа даёт ещё ${amount(r.pacePart,2)} тыс. В сумме ${amount(r.passengers-r.prior)} тыс. пассажиров.</p>`)}
    ${modalSection('file-text','Источник и точность',`<p>${airportLink()} · Passenger Movements · ${current.asOf}. В публикации тысячи пассажиров округлены до трёх значащих цифр. Проценты считаем по этим итогам до округления средних.</p>`)}
    <p class="audit-links">${airportLink()}</p>`,true)
}
function airportDashboard(){
  const r=current.focus,rows=current.series,months=rows.map(d=>d.month)
  const prompts=['Как изменился пассажиропоток?', 'А в среднем за день?', 'В какие месяцы динамика разная?', 'Когда было больше всего пассажиров?']
  const values=[[r.passengers,r.prior,r.growth],[r.daily,r.priorDaily,r.dailyGrowth]]
  switchPage('home','Пассажиропоток',
    selector('month',months,months.map(periodName),plan.month))
  content.innerHTML=`${questionBox("Спросите о пассажирах…","Вопрос о пассажиропотоке",prompts)}
   ${current.text?`<div class="answer" role="status"><b>${escapeHTML(current.text)}</b>${monthSelection()}<div>${periodName(r.month)} · ${metrics[plan.metric].name} · ${plan.metric==='daily'?fmt(r.daily,2):fmt(r.passengers)} тыс. ${tint(plan.metric==='daily'?r.dailyGrowth:r.growth)} к предыдущему месяцу.</div></div>`:''}
   <div class="cards">${Object.keys(metrics).map((m,i)=>{
     const [a,b,g]=values[i],d=i?2:0
     return `<button data-metric="${m}" aria-pressed="${plan.metric===m}" class="card kpi ${plan.metric===m?'selected':''}" style="--ink:${colors[i]};--n:${i}">
     <span class="label">${metrics[m].name}</span>
     <strong>${fmt(a,d)} <small>тыс.</small></strong><span class="under">${tint(g)} <small>${airportShort(r.priorMonth)} · ${fmt(b,d)} тыс.</small></span><span class="mini" id="mini${i}"></span></button>`
   }).join('')}</div>
   <div class="panels">
    <section class="card chart">
      <div class="top"><h2>К предыдущему месяцу, %</h2><div class="tabs" role="group" aria-label="Вид графика">${chartTabs()}</div></div>
      <div class="legend"><span>За месяц</span><span>В среднем за день</span></div><div id="chart"></div>
    </section>
    <section class="card ranking split">
      <h2>Как влияет календарь</h2>
      <div class="breakdown">
        ${[[r.priorMonth,r.prior,r.priorDays,r.priorDaily],[r.month,r.passengers,r.days,r.daily]].map(([m,n,days,daily])=>
        `<div class="factor"><div class="top"><b>${periodName(m)}</b><span>${days} дн.</span></div>
         <div class="track"><span style="width:${100*days/31}%;background:var(--ink)"></span></div>
         <p>${fmt(n)} тыс. ÷ ${days} = <b>${fmt(daily,2)} тыс. в день</b></p></div>`).join('')}
        <div class="top sum"><b>Разница за день</b>${tint(r.dailyGrowth,amount(r.daily-r.priorDaily,2)+' тыс.')}</div>
      </div>
      <button class="openDetail" data-do="audit">Проверить расчёт</button>
    </section>
   </div>
   <div class="card insight"><div><h3>${r.opposite?'За месяц и за день динамика разная':'Оба показателя движутся в одну сторону'}</h3>
   <p>За месяц ${tint(r.growth)}, в среднем за день ${tint(r.dailyGrowth)}. Перед изменением расписания смен проверьте нагрузку по часам.</p></div>
   <button class="secondary" data-do="airportMonths">Все примеры · ${current.oppositeCount} из ${rows.length}</button></div>
   <footer>${airportLink()}<span>Сингапур · открытые данные на ${current.asOf}</span></footer>`
  paint()
  fitReport()
  for(const [i,key] of ['passengers','daily'].entries()){
    renderChart('#mini'+i,{grid:{top:4,bottom:1,left:1,right:1},xAxis:{type:'category',show:false,boundaryGap:false},yAxis:{show:false,scale:true},series:[{type:'line',symbol:'none',smooth:.22,data:rows.map(x=>x[key]),lineStyle:{color:colors[i],width:1.9},areaStyle:{color:gradient(colors[i])}}]})
  }
  if(chartType==='table'){
    $('#chart').innerHTML=`<table><thead><tr><th>Месяц</th><th>За месяц</th><th>За день</th></tr></thead><tbody>${rows.map(x=>`<tr class="${x.month===r.month?'highlight':''}"><td><button data-period="${x.month}">${periodName(x.month)}</button></td><td>${tint(x.growth)}</td><td>${tint(x.dailyGrowth)}</td></tr>`).join('')}</tbody></table>`
    watchRows($('#chart'))
    return
  }
  const label=axisLabel()
  const chart=renderChart('#chart',{
    grid:{left:3,top:15,bottom:4,right:16,containLabel:true},
    tooltip:{trigger:'axis',confine:true,formatter:xs=>periodName(rows[xs[0].dataIndex].month)+'<br>'+xs.map(x=>x.marker+' '+x.seriesName+'　'+pct(x.value)).join('<br>')},
    xAxis:{type:'category',data:months.map(airportShort),boundaryGap:chartType==='bar',axisLabel:{...label,margin:15,hideOverlap:true},axisTick:{show:false},axisLine:{show:false}},
    yAxis:{type:'value',axisLabel:{...label,margin:10,formatter:v=>v+'%'},splitLine:{lineStyle:{type:'dashed',color:themeColor('grid')}}},
    series:['growth','dailyGrowth'].map((key,i)=>({
      name:i?'В среднем за день':'За месяц',data:rows.map(x=>x[key]),type:chartType,showSymbol:false,
      itemStyle:{color:colors[i]},lineStyle:{width:plan.metric===(i?'daily':'passengers')?3:2},
      markPoint:{symbol:'circle',symbolSize:11,label:{show:false},itemStyle:{color:colors[i],borderWidth:2,borderColor:themeColor('surface')},data:[{coord:[months.indexOf(r.month),r[key]]}]}
    }))
  })
  chart.getZr().on('click',e=>{
    const xy=[e.offsetX,e.offsetY]
    if(!chart.containPixel('grid',xy))return
    const month=months[chart.convertFromPixel({xAxisIndex:0},xy[0])]
    if(month&&month!==plan.month)load({...plan,month})
  })
}

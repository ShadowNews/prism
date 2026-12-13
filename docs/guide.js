// The guide follows the same buttons and responses as an ordinary report.
const guide=document.getElementById('guide')
const demoButton=document.querySelector('.demo-start')
let guideStep=0, guideTarget, guideDraft=''
const guideObserver=new ResizeObserver(positionGuide)

function toggleGuide(){
  if(guideStep)return endGuide()
  if(!current)return
  if(page!=='home')dashboard()
  guideDraft=$('#q').value
  demoButton.setAttribute('aria-expanded','true')
  showGuide(1)
}

function clearHint(){
  guideObserver.disconnect()
  guideTarget?.removeAttribute('aria-describedby')
  guideTarget?.classList.remove('guided')
  guideTarget=null
  guide.hidden=true
  guide.removeAttribute('style')
  guide.replaceChildren()
  document.body.append(guide)
}

function endGuide(){
  if(!guideStep)return
  clearHint()
  guideStep=0
  demoButton.setAttribute('aria-expanded','false')
  if(guideDraft&&$('#q')&&!$('#q').value)$('#q').value=guideDraft
  guideDraft=''
}

function guideTransition(button){
  if(!guideStep||button===demoButton)return
  // Accept either comparison, even if the visitor picks a different example.
  const choice=guideStep===2&&button.matches('[data-clarify],[data-lens]')
  if(button===guideTarget||choice){
    clearHint()
    return guideStep+1
  }
  endGuide()
}

function guideControl(action){
  endGuide()
  if(modal.open)modal.close()
  if(action==='audit'){
    $('.tools .audit').focus({preventScroll:true})
    return audit()
  }
  if(action==='finishGuide')$('#q').focus()
  else demoButton.focus({preventScroll:true})
}

function showGuide(step){
  clearHint()
  const [selector,instruction]={
    1:['.chips [data-prompt]','Нажмите на вопрос'],
    2:airport?['.chips [data-prompt]:nth-child(2)','Уточните число пассажиров за день']:
      coffee?['#modal[open] [data-lens=days]','Сравните продажи за день']:
        ['#modal[open] [data-clarify=revenue]','Выберите выручку'],
    3:['.answer','Ответ готов']
  }[step]
  guideTarget=$(selector)
  if(!guideTarget||modal.open!==modal.contains(guideTarget))return endGuide()
  guideStep=step
  guide.innerHTML=`<div class="guide-tip">
    <div class="guide-top">
      <span>Шаг ${step} из 3</span>
      <button data-do="endGuide" aria-label="Выйти из демо">Выйти</button>
    </div>
    <h2 id="guide-instruction" aria-live="polite">${instruction}</h2>
    ${step===3?`<div class="guide-actions">
      <button class="guide-next" data-do="audit">Как рассчитано?</button>
      <button data-do="finishGuide">${guideDraft?'К моему вопросу':'Свой вопрос'}</button>
    </div>`:''}
  </div>`
  guideTarget.classList.add('guided')
  guideTarget.setAttribute('aria-describedby','guide-instruction')
  guide.hidden=false
  if(modal.open){
    // Native dialogs make the rest of the page inert. Keep the hint inside.
    modal.querySelector('.modal-body').prepend(guide)
  }else{
    guideTarget.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
    guideObserver.observe(guideTarget)
    guideObserver.observe($('#content'))
    guideObserver.observe($('.guide-tip'))
    positionGuide()
  }
  const focus=guide.querySelector('.guide-next')||guideTarget
  focus?.focus({preventScroll:true})
}

function positionGuide(){
  if(!guideTarget||guide.hidden||modal.open)return
  const rect=guideTarget.getBoundingClientRect()
  if(rect.bottom<0||rect.top>innerHeight)return endGuide()
  const tip=guide.firstElementChild
  const center=rect.left+rect.width/2
  const left=Math.max(12,Math.min(center-tip.offsetWidth/2,document.documentElement.clientWidth-tip.offsetWidth-12))
  const above=rect.bottom+tip.offsetHeight+24>innerHeight&&rect.top>tip.offsetHeight+24
  guide.style.left=rect.left+'px'
  guide.style.top=rect.top+'px'
  guide.style.width=rect.width+'px'
  guide.style.height=rect.height+'px'
  guide.classList.toggle('above',above)
  tip.style.left=(left-rect.left)+'px'
  tip.style.setProperty('--pointer',center-left+'px')
}
window.addEventListener('resize',positionGuide)
window.addEventListener('scroll',positionGuide,{capture:true,passive:true})
document.addEventListener('keydown',event=>{
  if(guideStep&&event.key==='Escape'){
    event.preventDefault()
    guideControl('endGuide')
  }
})
document.addEventListener('focusin',event=>{
  if(guideStep&&event.target.id==='q')endGuide()
})
document.getElementById('modal').addEventListener('close',()=>{
  if(guideTarget&&guide.closest('dialog')&&!modal.open)endGuide()
})

// GitHub Pages serves only a snapshot. The full local version uses the Python API.
window.prismDemo=(()=>{
  const data=null /*SNAPSHOT*/
  function report({plan,question}){
    const p={...data.default,...plan}
    const key=question.toLowerCase().replaceAll('ё','е').trim().replace(/[?!. ]+$/,'').replace(/\s+/g,' ')
    const prompt=Object.hasOwn(data.prompts,key)?data.prompts[key]:null
    if(question&&!prompt){
      throw Object.assign(Error('В веб-демо доступны вопросы из примеров. Можно выбрать месяц, сравнить продажи или посмотреть число кофеен. Для других формулировок запустите полную версию на Python.'),{status:400})
    }
    Object.assign(p,prompt?.changes)
    return {plan:p,mode:prompt?.mode||'answer',focus:data.focus[p.compare][p.month],
      series:data.series[p.compare],queries:data.queries[p.compare],selection:prompt?.selection}
  }
  return {config:data.config,report}
})()

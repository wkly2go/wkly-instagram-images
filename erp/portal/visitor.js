// Thin binding for the renewal portal. The layout and print views share one draft.
const WKVisitor=(()=>{
  const {svg}=visitorBridge
  // Keep detected model dimensions independent of the legacy editor.
  const catalog=createWklyInventory(WK_ARCHIVE,WKDesign.models)
  for(const row of catalog.rows){
    const profile=WKProfiles[row.post]
    if(!profile)continue
    row.m={...row.m,...profile}
    row.terms+=' '+profile.name.toLowerCase()
  }
  const E=WKDesign
  const create=()=>createVisitorPlanner({engine:E,catalog,topics:fiction})
  const drafts=new Map()
  let renderKey='',renderImage=''
  const imageKey=(f,rows)=>JSON.stringify([f.id,rows.map(i=>[i.postId,i.x,i.y,i.angle,i.w,i.h,i.d])])
  let last=''
  try {last=sessionStorage.getItem('wkly-visitor-last')||''} catch {}
  if(!fiction.some(t=>t.key===last))last=''
  function activePath(step=''){
    return last?'studio/'+last+step:'studio'
  }
  function remember(key){
    last=key
    try {sessionStorage.setItem('wkly-visitor-last',key)} catch {}
  }
  let current,selected='',three=false,renderer=null,topicKey='',notice=''
  const ref=i=>catalog.byPost.get(i.postId)
  const label=id=>locationsLab[id].label
  const storage=key=>'wkly-visitor-1-'+key
  const amount=n=>n.toLocaleString('ko-KR')+'원'
  function persistDraft(){
    try {sessionStorage.setItem(storage(topicKey),current.serialize())} catch {}
  }
  function enter(key){
    if(topicKey!==key){selected='';three=false;notice=''}
    topicKey=key
    if(!key)return
    if(!drafts.has(key)){
      const draft=create()
      let saved
      try {saved=sessionStorage.getItem(storage(key))} catch {}
      if(!draft.restore(saved,key)){
        draft.start(key)
        if(saved)notice='이전 배치를 열 수 없어 추천 배치를 보여드려요.'
      }
      drafts.set(key,draft)
    }
    current=drafts.get(key)
    remember(key)
  }
  const action=(id,name,attrs='')=>`<button type="button" class="btn" data-quick="${id}" ${attrs}>${name}</button>`
  const status=()=>`<p role="status" aria-live="polite" id="quickStatus">${esc(notice)}</p>`
  function choose(){
    return `<section class="visitor"><h1>팝업 기획실</h1>
      <h2>어떤 팝업을 열고 싶으세요?</h2>
      <p>하나를 고르면 공간과 아이템을 추천하고 도면에 바로 놓아 드려요.</p>
      <div class="actions">${fiction.map(t=>go('studio/'+t.key,t.name,'btn dark')).join('')}</div>
      ${last?'<small>같은 목적을 다시 고르면 이 탭에서 작업하던 배치가 열려요.</small>':''}
      </section>`
  }
  let allowance=null,allowanceFor=''
  function quote(rows){
    return WKMarket.calculate(rows.map(i=>({...i,tag:ref(i).tag})),{work:allowanceFor===current.serialize()?allowance:null})
  }
  function inventory(lines,rows){
    return lines.map(line=>{
      const item=rows.find(i=>i.postId===line.post)
      const numbers=rows.flatMap((i,n)=>i.postId===line.post?[n+1]:[]).join(', ')
      return `<li><a href="#post/${line.post}">${numbers}　${esc(line.name)}</a> × ${line.qty}　${item.w} × ${item.d} × ${item.h} mm${item.resized?' (축소안)':''}</li>`
    }).join('')
  }
  function costs(q){
    const lines=q.lines.map(l=>`<tr><td>${esc(l.name)}</td><td>${l.qty}${l.unit}</td><td>${amount(l.rate)}</td><td>${amount(l.amount)}</td></tr>`).join('')
    const sources=[...new Map(q.lines.filter(l=>l.url).map(l=>[l.url,l])).values()]
    return `<details class="market"><summary>제작비 산출 근거</summary>
      <div class="marketBody"><h3>기본 목공 제작안 · ${q.asOf}</h3>
      ${q.lines.length?`<table><thead><tr><th>항목</th><th>수량</th><th>단가</th><th>금액</th></tr></thead><tbody>${lines}</tbody></table>
        <p>직접비 ${amount(q.subtotal)} + 자재·출력 부가세 가정 10% ${amount(q.vat)} = <b>${amount(q.total)}</b></p>`:''}
      <p>판재 1,220 × 2,440 mm 기준으로 부품을 함께 재단합니다. 절단 여유 3 mm를 두고 출력은 장당 최소 1㎡로 계산했습니다.</p>
      <p>${q.work?'유사 현장 실행자료('+esc(q.full?q.work.oldest+' ~ '+q.work.asOf:q.work.asOf)+') 기준입니다. '+q.basis+' 기준으로 계산했습니다. '+(q.full?'현장 노임을 집기 제작에 적용한 추정액입니다. ':'')+'실제 공수와 세금·부담금은 별도입니다.':'투입 기준을 확인할 수 없어 노임은 합계에서 제외했습니다.'}</p>
      ${q.work?.source==='snapshot'?'<p>12월 20일 확인한 금액입니다. 자동 갱신 연결을 기다리고 있습니다.</p>':q.work?.source==='server'?'<p>정산자료 확인일　'+esc(q.work.checked)+'</p>':''}
      <p>별도 확인 · ${esc([...q.pending,q.excluded].join(' / '))}</p>
      <p>${sources.map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noreferrer">${esc(l.source)} ${l.date}</a>`).join(' · ')}</p>
      <small>판재는 기준일, 출력은 가격 확인일입니다. 사례 사진의 원자재와 실제 제작 방식은 다를 수 있습니다.</small>
      ${action('costs','물량·단가 내역 받기')}</div></details>`
  }
  function proposal(f,rows,t){
    const a=current.summary(),q=quote(rows)
    return `<section class="visitor" id="summary">
      <div class="actions">${go('studio/'+topicKey,'배치 수정','btn')}${action('print','인쇄 · PDF 저장')}</div>
      <article id="paper">
        <div class="sheetHead"><b>팝업 기획서</b><span>기획용 초안</span></div>
        <h2>${t.name} 팝업</h2><p>${esc(a.goal)}</p>
        <h3>${label(f.id)} · ${f.area}</h3>
        ${a.flow.length?'<p>추천 동선　'+a.flow.map(esc).join(' → ')+'</p>':''}
        <div class="planDraw">${svg(f,rows,'','visitorPrint')}</div>
        ${renderKey===imageKey(f,rows)?'<img class="visitorFilm" alt="배치 렌더링" src="'+renderImage+'">':''}
        <h3>아이템 ${a.count}개 · ${q.lines.length?'제작비 추정 소계 '+amount(q.total):'제작비 별도 확인'}</h3>
        <ol>${inventory(a.items,rows)}</ol>
        <p>${q.full?'판재·출력, 목공·도장 인력, 설치·철거와 왕복 운송을 포함한 추정액입니다.':q.work?'판재·출력 및 설치·철거 인력 예상액입니다.':'산정 가능한 판재·출력 기준이며 노임은 제외했습니다.'} 자재·출력에만 부가세 10%를 가정했습니다. 미산정 항목은 산출 근거에서 확인하세요.</p>
        ${costs(q)}
        <small>모양과 크기는 추정치입니다. ${rows.some(i=>i.resized)?'층 높이를 넘는 아이템은 비례 축소했습니다. ':''} 제작 전 실제 치수를 확인해 주세요.</small>
      </article></section>`
  }
  function editor(f,rows,t){
    const active=rows.find(i=>i.id===selected)
    return `<section class="visitor">
      <div class="vLine"><h1>${go('studio','‹ 팝업 기획실')} · ${t.name}</h1>
       ${rows.length?go('studio/'+topicKey+'/plan','기획서 보기','btn dark'):''}</div>
      <div class="vLine">
       <select aria-label="공간 변경" id="quickFloor">${E.floors.map(s=>`<option value="${s.id}" ${s===f?'selected':''}>${label(s.id)} · ${s.area}</option>`).join('')}</select>
       ${action('view',three?'도면 보기':'3D로 보기')}
      </div>
      <div class="model" id="quickViewer">${three?'<canvas aria-label="3D로 보는 팝업 배치"></canvas>':svg(f,rows,selected,'quick')}</div>
      <p id="quickHint">${three?'끌어서 방향을 바꿔 보세요.':active?'도면에서 옮길 곳을 눌러 주세요.':rows.length?'번호를 고르고 옮길 곳을 누르세요.':'아이템을 추가하면 빈 곳에 놓아 드려요.'}</p>
      ${status()}<div class="actions">${rows.map((i,n)=>action('select:'+i.id,(n+1)+' '+esc(ref(i).m.name),'aria-pressed="'+(i.id===selected)+'"')).join('')}
      ${action('add','＋ 아이템 추가')}${active?action('remove','선택한 아이템 빼기'):''}${current.canUndo()?action('undo','되돌리기'):''}</div>
      <small>아이템 크기는 추정치입니다. ${rows.some(i=>i.resized)?'이 층의 높이 한도를 넘는 집기는 축소한 제안입니다. ':''} 배치는 이 탭에서만 이어집니다.</small>
      </section>`
  }
  function view(){
    let [,key,step]=location.hash.slice(1).split('/')
    const requested=key==='item'?catalog.byPost.get(Number(step)):null
    const target=key==='floor'?E.floors.find(f=>f.id===step):null
    if(requested||target){
      const suggested=target?locationsLab[target.id].story:
        ['photo','event','rail'].includes(requested.m.k)?2:['shelf','island','info'].includes(requested.m.k)?1:0
      key=last||fiction[suggested].key
      enter(key)
      selected='';three=false;notice=''
      try {
        if(target)current.changeFloor(target.id)
        else {
          const existing=current.read().rows.find(i=>i.postId===requested.post)
          selected=existing?.id||current.add(requested.post).rows.at(-1).id
          notice=existing?'이미 놓은 아이템을 선택했어요.':'고른 아이템을 빈 곳에 놓았어요.'
        }
        persistDraft()
      }catch(error){notice=error.message}
      // Consume the action once. A reload or browser back must never add a second copy.
      history.replaceState(null,'','#studio/'+key)
      step=''
    }
    const t=fiction.find(v=>v.key===key)
    enter(t?.key||'')
    if(!t)return choose()
    const {floor,rows}=current.read(),f=E.floors.find(s=>s.id===floor)
    const paper=step==='plan'&&!!rows.length
    return paper?proposal(f,rows,t):editor(f,rows,t)
  }
  function stop(){renderer?.dispose();renderer=null}
  function tell(msg){
    notice=msg
    const status=document.querySelector('#quickStatus')
    if(!status)return
    status.textContent=msg
    if(status.getBoundingClientRect().bottom>innerHeight-68)toast(msg)
  }
  function refresh(focus=''){
    const root=document.querySelector('#main')
    stop()
    root.innerHTML=view()
    mount()
    if(focus)root.querySelector('[data-quick="'+focus+'"]')?.focus({preventScroll:true})
    if(notice)tell(notice)
  }
  function change(fn,msg,focus='',keepSelection=false){
    try {
      fn()
      persistDraft()
      notice=msg
      if(!keepSelection)selected=''
      refresh(focus)
    } catch(e) {
      const picker=document.querySelector('#quickFloor')
      if(picker)picker.value=current.read().floor
      tell(e.message)
    }
  }
  function select(id){
    selected=id===selected?'':id
    notice=''
    refresh('select:'+id)
  }
  async function priceWork(paper){
    const key=current.serialize(),q=quote(current.read().rows)
    if(!q.units||q.units!==q.items.length||key===allowanceFor){paper.dataset.ready='yes';return}
    const button=document.querySelector('[data-quick=print]')
    button.disabled=true
    paper.querySelector('.market').outerHTML='<p role="status">현장 비용을 확인하고 있어요.</p>'
    let result=null
    const controller=new AbortController()
    const timer=setTimeout(()=>controller.abort(),4500)
    try {
      const response=await fetch('/api/visitor-work?units='+q.units+'&floor='+encodeURIComponent(current.read().floor),{credentials:'omit',cache:'no-store',signal:controller.signal})
      if(response.ok)result=await response.json()
    }catch{}finally{clearTimeout(timer)}
    if(!paper.isConnected||key!==current.serialize())return
    allowanceFor=key
    allowance=result
    refresh()
  }
  function mount(){
    const paper=document.querySelector('#paper .market')?.closest('#paper')
    if(paper){priceWork(paper);return}
    allowanceFor='';allowance=null
    const viewer=document.querySelector('#quickViewer')
    if(!viewer)return
    const {floor,rows}=current.read()
    const f=E.floors.find(v=>v.id===floor)
    const picker=document.querySelector('#quickFloor')
    picker.onchange=e=>{
      change(()=>current.changeFloor(e.target.value),'새 공간에 맞춰 다시 놓았어요.')
      document.querySelector('#quickFloor')?.focus({preventScroll:true})
    }
    viewer.closest('section').onkeydown=e=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
      if (!delta||e.altKey||e.ctrlKey||e.metaKey||!e.target.matches('[aria-pressed="true"]'))return
      const part=rows.find(i=>i.id===selected)
      if(!part)return
      e.preventDefault()
      const step=e.shiftKey?500:100
      change(()=>current.move(part.id,part.x+step*delta[0],part.y+step*delta[1]),'아이템을 옮겼어요.','select:'+part.id,true)
    }
    if(three){
      const canvas=viewer.querySelector('canvas')
      if(!canvas.getContext('webgl2',{preserveDrawingBuffer:true,antialias:true,powerPreference:'high-performance'})){fallback();return}
      const key=imageKey(f,rows)
      const report=msg=>{if(canvas.isConnected)document.querySelector('#quickHint').textContent=msg}
      report('공간과 사례 모델을 준비하고 있어요.')
      canvas.addEventListener('webglcontextlost',()=>{if(canvas.isConnected)fallback()},{once:true})
      import('./visit.js').then(async mod=>{
        if(!canvas.isConnected)return
        const handle=await mod.visit(canvas,f.id,rows,selected,report,img=>{
          if(canvas.isConnected){renderKey=key;renderImage=img}
        })
        if(canvas.isConnected)renderer=handle
        else handle?.dispose()
      }).catch(e=>{console.warn('3D',e);if(canvas.isConnected)fallback()})
      return
    }
    function fallback(){three=false;notice='이 기기에서 3D를 열 수 없어 도면을 표시했어요.';refresh('view')}
    const diagram=viewer.querySelector('svg')
    diagram.onclick=e=>{
      const id=e.target.closest('[data-obj]')?.dataset.obj
      if(id)return select(id)
      if(!selected)return tell('먼저 옮길 아이템의 번호를 골라 주세요.')
      const matrix=diagram.getScreenCTM()
      if(!matrix)return
      const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
      change(()=>current.move(selected,x,y),'아이템을 옮겼어요.')
    }
  }
  function picker(){
    showModal('<h2>아이템 추가</h2><input id="quickQuery" type="search" maxlength="80" aria-label="아이템 검색" placeholder="예를 들어 포토월, 선반"><div id="quickResults"></div>')
    const input=modal.querySelector('input'),out=modal.querySelector('#quickResults')
    out.addEventListener('error',e=>{
      if(e.target.tagName==='IMG')e.target.replaceWith(document.createTextNode(''))
    },true)
    function list(offset=0){
      const {count,rows}=current.search(input.value,offset)
      out.innerHTML=`<p role="status">${count?count.toLocaleString('ko-KR')+'건':'검색 결과가 없어요. 다른 이름으로 찾아보세요.'}</p>`+
        rows.map(i=>action('place:'+i.post,`<img loading="lazy" referrerpolicy="no-referrer" alt="" width="48" height="48" src="${esc(i.src)}"><span>${esc(i.name)} · ${esc(i.brand)}</span>`)).join('')+
        (offset?action('back','이전'):'')+(offset+rows.length<count?action('next','다음'):'')
      out.onclick=e=>{
        const op=e.target.closest('[data-quick]')?.dataset.quick
        if(op==='back'||op==='next'){list(offset+(op==='next'?8:-8));input.focus()}
      }
    }
    input.oninput=()=>list()
    list()
    input.focus()
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-quick]')
    if(!b||route!=='studio')return
    const [op,v]=b.dataset.quick.split(':')
    switch(op){
      case 'view':three=!three;notice='';refresh('view');break
      case 'select':three=false;select(v);break
      case 'remove':change(()=>current.remove(selected),'아이템을 뺐어요.','undo');break
      case 'undo':change(()=>current.undo(),'이전 배치로 돌아갔어요.','add');break
      case 'print':window.print();break
      case 'costs':{
        const url=URL.createObjectURL(new Blob([WKMarket.csv(quote(current.read().rows))],{type:'text/csv;charset=utf-8'}))
        const a=document.createElement('a');a.href=url;a.download='WKLY-제작비-물량.csv';a.click()
        setTimeout(()=>URL.revokeObjectURL(url),10000);break
      }
      case 'add':picker();break
      case 'place':modal.close();change(()=>current.add(Number(v)),'빈 곳에 아이템을 놓았어요.','add');break
    }
  })
  // Bind site actions without changing the renewal templates or saved professional files.
  function bindPortal(main,route){
    if(['layout','estimate','plan','inquiry'].includes(route))return
    for(const link of document.querySelectorAll('a[href^="#layout/item/"]')){
      const id=link.hash.split('/')[2]
      if(catalog.byPost.has(Number(id)))link.href='#studio/item/'+id
    }
    for(const link of document.querySelectorAll('a[href="#layout/catalog"],a[href="#plan"]')){
      link.href='#'+activePath(link.hash==='#plan'?'/plan':'')
    }
    for(const button of main.querySelectorAll('[data-act^="useCase:"]')){
      const detail=byId[button.dataset.act.split(':')[1]]
      if(!detail)continue
      const post=new URL(detail.url).searchParams.get('idx')
      const target=E.floors.find(f=>String(f.post)===post)
      const dest=type(detail)==='items'&&catalog.byPost.has(Number(post))?'item/'+post:target?'floor/'+target.id:''
      if(dest){
        button.removeAttribute('data-act')
        button.onclick=()=>{location.hash='studio/'+dest}
      }
    }
  }
  return {view,mount,stop,bindPortal}
})()

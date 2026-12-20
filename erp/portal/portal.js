/* portal.html에서만 사용하는 포털 시연 모듈 */
window.WKPortal=(()=>{
 const keyOf=d=>new URL(d.url).searchParams.get('idx');
 const byPost=new Map(WK_ARCHIVE.map(x=>[x.id,x])),curated=new Map(DATA.map(d=>[keyOf(d),d]));
 const onMap=new Map(Object.entries(WK_MAP_POINTS).flatMap(([region,rows])=>rows.map(([id])=>[id,region])));
 const date='2026-12-20', perPage=8, mainKeys=['schedule','interview','items','space','trend','project'];
 const titles={schedule:'팝업 일정',interview:'인터뷰',items:'아이템',space:'공간',studio:'팝업 기획실',trend:'트렌드',project:'프로젝트',community:'커뮤니티',inquiry:'문의하기'};
 const intro={schedule:'언제, 어디로 갈까요?',items:'원하는 장면을 도면에 놓아보세요.',space:'지역과 면적으로 공간 찾기',interview:'기획자 인터뷰 찾기',trend:'주제별 트렌드 찾기',project:'프로젝트와 실행 파트너 찾기'};
 const $=s=>document.querySelector(s),fmt=n=>n.toLocaleString('ko-KR');
 const href=x=>curated.get(x.id)?.id||'post/'+x.id;
 const name=x=>curated.get(x.id)?.title||x.title;
 const region=x=>onMap.get(x.id)||curated.get(x.id)?.area||x.tag;
 const image=x=>{const d=curated.get(x.id);return d?(d.photos[cover(d)]||d.photos[0]):x.im};
 const b=(id,label,cls='',extra='')=>`<button type="button" class="${cls}" data-p="${esc(id)}" ${extra}>${label}</button>`;
 const a=(to,text,cls='')=>`<a class="${cls}" href="#${esc(to)}">${text}</a>`;
 const read=(key,def)=>{try{return JSON.parse(localStorage.getItem('wkly-pilot-'+key))??def}catch{return def}};
 const write=(key,value)=>{try{localStorage.setItem('wkly-pilot-'+key,JSON.stringify(value))}catch{toast('이 창에서만 유지됩니다.')}};
 const loadSet=k=>new Set((read(k,[])||[]).filter(id=>byPost.has(id)));
 const visits=loadSet('visit'),clips=loadSet('clip');
 let state={},activeNotes=read('notes',[]),hidden=read('hidden',[]),replies=read('answers',{}),areaPick='';
 function enter(r,s){
   const initial=r==='schedule'?(param==='weekend'?'weekend':param==='all'?'all':'today'):'all';
   state=s||{date:initial,q:'',tag:'',limit:perPage,area:'',size:'',kind:param==='pro'?'pro':'site'};
   if(r==='schedule'&&areas.includes(state.tag))area=state.tag;
   areaPick=r==='community'&&byPost.get(param)?.k==='schedule'?param:'';
   labels.community='커뮤니티';labels.locker='저장함';
 }
 function total(){return visits.size+clips.size+saved.filter(id=>type(byId[id])!=='schedule').length}
 function header(){
   const active=familyOf(page);
   return `<header id="head"><div class="wrap pNav"><a href="#home" aria-label="더위클리 홈">${logo}</a>
    <nav aria-label="주 메뉴">${Object.keys(titles).map(k=>`<a href="#${k}" ${(k===page||k===active)?'aria-current="page"':''} class="${k==='studio'?'pLab':''}" style="${token(k)}">${lang?(en[k]||'Community'):titles[k]}</a>`).join('')}</nav>
    <div class="pTools"><button type="button" data-act="search">${lang?'Search':'검색'}</button>${a('locker',(lang?'Saved':'저장함')+' <b data-total>'+total()+'</b>')}<button data-act="menu" aria-haspopup="dialog">전체 메뉴</button></div>
   </div></header>`
 }
 function menu(){
   const g=[['방문하기',[['schedule','오늘의 일정'],['schedule/weekend','다음 주말'],['map','지역별 지도'],['locker','내 방문 일정'],['community','현장 소식']]],
    ['기획하기',[['space','대관 공간'],['compare','공간 비교'],['items','아이템 찾기'],['studio','팝업 기획실'],['layout/catalog','도면 배치'],['estimate','예상 견적'],['plan','기획서 작성'],['locker/plan','저장한 자료']]],
    ['읽고 참여하기',[['interview','기획 인터뷰'],['trend','마케팅 트렌드'],['project','프로젝트'],['crew','실행 크루'],['community/pro','기획 질문'],['subscribe','뉴스레터 구독'],['inquiry','문의하기']]]];
   return `<div class="pMenu"><div>${a('home','홈')}${searchJump()}${btn('lang',lang?'English':'한국어')}</div>${g.map(([t,ls])=>'<h2>'+t+'</h2><div>'+ls.map(l=>a(...l)).join('')+'</div>').join('')}</div>`
 }
 function paths(){
   const rows=[['방문하기','schedule',[['schedule','오늘 일정'],['schedule/weekend','다음 주말'],['map','지역 지도'],['community','현장 소식']]],
    ['기획하기','studio',[['compare','공간 비교'],['items','아이템 찾기'],['layout/catalog','도면 배치'],['plan','기획서 쓰기']]]];
   return `<div class="pPaths" aria-label="상황별 바로가기">${rows.map(([l,c,ls])=>`<div style="${token(c)}"><strong>${l}</strong>${ls.map(row=>a(...row)).join('')}</div>`).join('')}</div>`
 }
 function span(x){const [start,end=start]=x.when.split('~');return [start,end]}
 function includes(x,s,e=s){const [start,end]=span(x);return !!start&&start<=e&&end>=s}
 function shortDate(x){return x.when.replace(/\d{4}-/g,'').replaceAll('-','.').replace('~',' – ')}
 function tagFor(x){return ['schedule','space'].includes(x.k)?region(x):x.tag}
 const tracking=x=>x.k==='schedule'?visits:clips;
 function has(x){const d=curated.get(x.id);return x.k!=='schedule'&&d?saved.includes(d.id):tracking(x).has(x.id)}
 function saveButton(x){
   const on=has(x),label=x.k==='schedule'?(on?'일정 저장됨':'일정 저장'):(on?'자료 저장됨':'자료 저장');
   return b('save:'+x.id,label,'pSave','aria-label="'+esc(name(x)+' '+label)+'" aria-pressed="'+on+'"')
 }
 function extra(x){
   const d=curated.get(x.id);
   if(x.k==='schedule')return a('community/'+x.id,'현장 소식');
   if(x.k==='items')return a('layout/item/'+x.id,'도면에 놓기');
   if(x.k==='space')return d?a('compare/'+d.id,'비교하기'):a('inquiry','대관 문의');
   if(x.k==='project')return d?btn('useCase:'+d.id,'기획에 적용'):a(href(x),'사례 보기');
   return d?btn('useCase:'+d.id,'기획에 적용'):a('community/pro','기획 질문');
 }
 function item(x){
   const d=curated.get(x.id),meta=x.k==='schedule'?shortDate(x)||'일정 확인 필요':d?.size?d.floor+' · '+d.size+'평':d?.brand||d?.cat||x.date;
   return `<article class="pItem ${x.k}" style="${token(x.k)}">${a(href(x),`<div><img loading="lazy" referrerpolicy="no-referrer" data-kind="${x.k}" src="${esc(image(x))}" alt=""></div><small>${esc(tagFor(x))}<span>${esc(meta)}</span></small><h3>${esc(name(x))}</h3>`,'pThumb')}<div class="pRow">${saveButton(x)}${extra(x)}</div>${route==='locker'&&x.k==='schedule'&&x.when?b('calendar:'+x.id,'캘린더 파일 받기','pCal'):''}</article>`
 }
 const periods=[['today','오늘'],['end','오늘 마감'],['weekend','다음 주말'],['all','전체 기간']];
 function pool(k){return WK_ARCHIVE.filter(x=>x.k===k).sort((x,y)=>Number(curated.has(y.id))-Number(curated.has(x.id)))}
 function search(k){
   let rows=pool(k);
   if(k==='schedule')rows=rows.filter(x=>state.date==='all'||state.date==='weekend'&&includes(x,'2026-12-26','2026-12-27')||state.date==='end'&&span(x)[1]===date||state.date==='today'&&includes(x,date)||state.date.includes('-')&&includes(x,state.date));
   if(k==='space'&&state.size)rows=rows.filter(x=>{const n=curated.get(x.id)?.size||Number(x.title.match(/(\d+(?:\.\d+)?)평/)?.[1]);return state.size==='s'?n<=30:state.size==='m'?n>30&&n<=80:n>80});
   const clean=t=>t.toLowerCase().replace(/\s/g,'');
   if(state.tag)rows=rows.filter(x=>tagFor(x)===state.tag);
   const words=state.q.toLowerCase().trim().split(/\s+/).filter(Boolean);
   return rows.filter(x=>{const d=curated.get(x.id),text=clean([name(x),x.title,x.detail,x.tag,tagFor(x),d?.place,d?.brand,d?.cat,d?.desc,d?.size?d.size+'평':'',x.id].join(' '));return words.every(w=>text.includes(w))})
 }
 function chips(field,options){return options.map(([key,t])=>b(field+':'+key,esc(t),'','aria-pressed="'+((field==='region'?state.area:state[field])===key)+'"')).join('')}
 function catalog(k){
   const rows=search(k),tags=k==='schedule'&&['today','end'].includes(state.date)?Object.keys(WK_MAP_POINTS):unique(pool(k).map(tagFor).filter(Boolean));
   const chosenTags=tags.length>1&&tags.length<=10?`<div class="pChoices">${chips('tag',[['','전체'],...tags.map(t=>[t,t])])}</div>`:tags.length>10?`<label>지역 <select data-region><option value="">전체</option>${tags.map(t=>`<option ${state.tag===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`:'';
   const kTitle={items:'분류나 브랜드',schedule:'팝업 이름이나 장소',space:'공간명이나 지역',project:'프로젝트나 크루'}[k]||'브랜드나 주제';
   return `<div class="pSearchHead"><h2>${intro[k]}</h2><form data-portal="catalog"><input name="q" type="search" aria-label="${kTitle} 검색" placeholder="${kTitle} 검색" maxlength="80" value="${esc(state.q)}"><button>찾기</button></form></div>
   <div class="pFilters">${k==='schedule'?'<div class="pChoices">'+chips('date',periods)+'</div><input type="date" aria-label="방문 날짜" data-day value="'+(state.date.includes('-')?state.date:'')+'">':''}${chosenTags}${k==='space'?'<div class="pChoices">'+chips('size',[['','전체 면적'],['s','30평 이하'],['m','30평 초과–80평'],['l','80평 초과']])+'</div>':''}</div>
   <div class="pCount"><strong role="status">${fmt(rows.length)}건</strong><span>${k==='schedule'?'2026.12.20 기준'+(state.date==='weekend'?' · 12.26–27':''):k==='space'?'면적은 대표 층 기준':'더위클리 수록 자료'}</span>${b('reset','초기화')}</div>
   <div class="pGrid">${rows.slice(0,state.limit).map(item).join('')}</div>
   ${rows.length>state.limit?b('more','더 보기　'+state.limit+' / '+fmt(rows.length),'pMore'):!rows.length?'<div class="pEmpty">조건에 맞는 자료가 없습니다. '+b('reset','조건 지우기')+'</div>':''}`
 }
 function linkToArea(){
   if(route!=='schedule')return;
   const tag=areas.includes(state.tag)?state.tag:'';
   const target=tag?'#map/'+encodeURIComponent(tag):'#map';
   for(const link of document.querySelectorAll('#main .jump a[href^="#map"],#main .maprow a[href^="#map"]')){
     link.setAttribute('href',target);
     link.setAttribute('aria-label',tag?tag+' 지도 보기':'지도 보기')
   }
 }
 function refreshCatalog(mode){
   let el=$('.pCatalog');if(!el)return;
   const n=el.querySelectorAll('.pItem').length;
   if(route==='schedule'&&areas.includes(state.tag)&&area!==state.tag){
     const y=scrollY;
     area=state.tag;WklyMap.pause();draw();window.scrollTo(0,y);
     el=$('.pCatalog')
   }else{el.innerHTML=catalog(route);linkToArea()}
   if(mode==='more'){const next=el.querySelectorAll('.pThumb')[n];next?.focus({preventScroll:true});next?.scrollIntoView({block:'nearest'})}
   else if(mode==='q')el.querySelector('input')?.focus({preventScroll:true});
   else [...el.querySelectorAll('[data-p]')].find(o=>o.dataset.p===mode)?.focus({preventScroll:true})
 }
 function calendar(x){
   const [s,e]=span(x);if(!s||!e)return;
   const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z',end=new Date(Date.parse(e)+864e5).toISOString().slice(0,10);
   const clean=t=>t.replace(/[\\;,]/g,m=>'\\'+m).replace(/\r?\n/g,'\\n');
   const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//WKLY//Popup//KO','BEGIN:VEVENT','UID:'+x.id+'@thewklyn.com','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+s.replaceAll('-',''),'DTEND;VALUE=DATE:'+end.replaceAll('-',''),'SUMMARY:'+clean(name(x)),'LOCATION:'+clean(curated.get(x.id)?.address||region(x)),'URL:'+x.url,'END:VEVENT','END:VCALENDAR',''];
   // 한글 글자의 중간을 자르지 않고 iCalendar의 긴 줄을 접는다.
   const encoder=new TextEncoder();
   const fold=line=>{
     let text='',octets=0;
     for(const char of line){
       const len=encoder.encode(char).length;
       if(octets+len>75){text+='\r\n ';octets=1}
       text+=char;octets+=len
     }
     return text
   };
   const file=URL.createObjectURL(new Blob([lines.map(fold).join('\r\n')],{type:'text/calendar;charset=utf-8'})),a=document.createElement('a');a.href=file;a.download='WKLY-'+x.id+'.ics';a.click();setTimeout(()=>URL.revokeObjectURL(file),2000)
 }
 function locker(){
   const isPlan=param==='plan',arr=Array.from(isPlan?clips:visits).map(k=>byPost.get(k)).filter(Boolean),ds=chosen().filter(d=>type(d)!=='schedule');
   return `<div class="pTitle"><div><em>MY WKLY</em><h1>저장함</h1></div><p>이 브라우저에 저장됩니다.</p></div>
   <div class="pTabs">${a('locker','방문 일정 '+visits.size,!isPlan?'now':'')}${a('locker/plan','기획 자료 '+(clips.size+ds.length),isPlan?'now':'')}</div>
   ${isPlan?'<div class="pLinks">'+a('board','기획 보드')+a('layout/catalog','도면 열기')+a('plan','기획서 작성')+'</div>':''}
   ${!arr.length&&!(isPlan&&ds.length)?`<div class="pEmpty">${isPlan?'비교할 공간과 아이템을 저장해 보세요.':'가고 싶은 팝업에서 ‘일정 저장’을 눌러보세요.'} ${a(isPlan?'items':'schedule',isPlan?'아이템 찾기':'오늘 일정 보기')}</div>`:''}
   <div class="pGrid">${arr.map(item).join('')}</div>
   ${isPlan&&ds.length?grid(ds):''}`
 }

 const samples=[
  {id:'a',kind:'site',event:'177062480',tag:'대기',age:8,text:'현장 등록 후 15분 정도 기다렸어요. 입장 전에 순서를 확인해 주세요.'},
  {id:'b',kind:'site',event:'177091460',tag:'입장',age:24,text:'예약한 시간에 맞춰 도착했어요. 예약 확인 화면을 미리 열어 두니 편했어요.'},
  {id:'c',kind:'site',event:'176950664',tag:'방문 팁',age:42,text:'체험을 먼저 하고 나오면서 사진을 찍으니 동선이 편했어요.'},
  {id:'d',kind:'pro',tag:'공간',text:'20평 공간에서 입장 줄과 포토존 대기를 어떻게 나누나요?',answer:'입구와 포토존을 대각선으로 두고, 대기 줄이 겹치는지 도면에서 먼저 확인해 보세요.',dest:'studio/photo'},
  {id:'e',kind:'pro',tag:'제작',text:'진열대와 체험 테이블을 함께 쓴 사례가 궁금합니다.',dest:'items'},
  {id:'f',kind:'pro',tag:'운영',text:'팝업 종료일 철거 일정은 어떤 순서로 준비하시나요?',dest:'crew'}
 ];
 function notes(){return [...activeNotes,...samples].filter(n=>!hidden.includes(n.id)&&(!n.created||n.kind==='pro'||Date.now()-n.created<7200000))}
 function note(n,mini=false){
   const x=byPost.get(n.event),age=n.created?Math.max(0,Math.floor((Date.now()-n.created)/60000)):n.age;
   const answers=[...(n.answer?[n.answer]:[]),...(replies[n.id]||[])];
   const meta=x?region(x)+' · '+(age?age+'분 전':'방금'):'기획 질문 · 답변 '+answers.length;
   const chip=`<small><b>${esc(n.tag)}</b> ${esc(meta)}<em>${n.created?'내 기기':'예시'}</em></small>`;
   if(mini)return a('community/'+n.event,chip+'<h3>'+esc(name(x))+'</h3><p>'+esc(n.text)+'</p>','pSnippet');
   return `<article class="pNote" id="note-${n.id}">${x?a(href(x),'<img src="'+esc(image(x))+'" alt="" referrerpolicy="no-referrer" data-kind="schedule">','pPoster'):''}<div>${chip}
    <h2>${x?a(href(x),esc(name(x))+' ↗'):esc(n.text)}</h2>${x?'<p>'+esc(n.text)+'</p>':''}
    ${answers.map((m,j)=>'<blockquote>'+(j===0&&n.answer?'답변 예시':'내 답변')+'　'+esc(m)+(j===0&&n.answer?'':b('unreply:'+n.id,'내 답변 삭제','pUndo','data-reply="'+(j-Number(!!n.answer))+'"'))+'</blockquote>').join('')}
    <div class="pReplies">${x?saveButton(x):a(n.dest||'studio','관련 자료')+b('answer:'+n.id,'답변 쓰기')}
    ${b('hide:'+n.id,n.created?'내 글 삭제':'신고·숨기기')}</div></div></article>`
 }
 function preview(){
   const list=notes().filter(n=>n.kind==='site').slice(0,3);
   return `<section class="pPreview"><div><h2>방문 전 현장 소식 <small>${list.some(n=>n.created)?'내 기기 · 시연':'시연 예시'}</small></h2>${a('community','커뮤니티 보기 ↗')}</div><div>${list.length?list.map(n=>note(n,true)).join(''):a('community','현장 소식 남기기')}</div></section>`
 }
 function community(){
   const pro=state.kind==='pro',topic=byPost.get(areaPick),all=notes().filter(n=>n.kind===state.kind);
   const rows=all.filter(n=>(!topic||n.event===topic.id)&&(!state.area||region(byPost.get(n.event))===state.area));
   return `<div class="pTitle pCommunity"><div><em>WKLY　/　COMMUNITY　·　시험판</em><h1>${pro?'팝업을 만드는 사람들의 질문':'지금, 현장은 어때요?'}</h1></div>${b('new',pro?'질문하기':'현장 소식 쓰기','pBlack')}</div>
   <div class="pTabs">${a('community','현장 소식',!pro?'now':'')}${a('community/pro','기획 질문',pro?'now':'')}</div>
   <div class="pTalk"><section><div class="pTalkTitle"><strong>${topic?esc(name(topic)):pro?'질문과 답변':'최근 2시간'}</strong>${topic?a('community','모든 팝업 보기'):pro?'':`<div class="pChoices">${chips('region',[['','전체'],...unique(all.map(n=>region(byPost.get(n.event)))).map(k=>[k,k])])}</div>`}</div>
   <p class="pCaution">사용 예시입니다. 실제 현장 정보가 아니며, 작성한 글은 이 기기에만 남습니다.</p>
   ${rows.map(n=>note(n)).join('')||'<div class="pEmpty">아직 소식이 없습니다. '+b('new','첫 소식 쓰기')+'</div>'}</section>
   <aside><h2>${pro?'기획에 바로 쓰기':'현장 소식 이용법'}</h2>
   ${pro?`<p>공간과 제작, 운영에 관한 질문을 나눠보세요. 견적이나 협업 요청은 문의하기에서만 받습니다.</p>${a('compare','공간 세 곳 비교 ↗')+a('layout/catalog','도면에 배치하기 ↗')+a('inquiry','문의하기 ↗')}`:
    `<p>방문자가 남긴 내용은 시점에 따라 달라집니다. 예약과 운영 변경은 주최 측 공지를 먼저 확인하세요.</p><p>대기·입장 정보는 작성 후 2시간 동안 표시합니다. 연락처와 홍보 글은 올리지 마세요.</p>${a('schedule','오늘의 일정 ↗')+a('map','지도에서 확인 ↗')}`}
   ${hidden.length?b('restorePosts','숨긴 예시 복원'):''}</aside></div>`
 }
 function form(kind,id){
   const pro=state.kind==='pro',x=byPost.get(areaPick),answer=kind==='answer';
   const title=answer?'기획 질문에 답하기':pro?'기획 질문하기':'현장 소식 쓰기';
   const choices=pool('schedule').filter(d=>includes(d,date)||d.id===areaPick);
   showModal(`<form class="pForm" data-portal="${kind}"><h2>${title}</h2><p>시연용입니다. 연락처나 개인정보는 적지 마세요.</p>
    ${!answer&&!pro?`<label>팝업<select name="event" required>${choices.map(d=>`<option value="${d.id}" ${x?.id===d.id?'selected':''}>${esc(name(d))}</option>`).join('')}</select></label>`:''}
    ${!answer?`<label>구분<select name="tag">${(pro?['공간','제작','운영']:['대기','입장','방문 팁']).map(t=>'<option>'+t+'</option>').join('')}</select></label>`:'<input type="hidden" name="id" value="'+esc(id)+'">'}
    <label>내용<textarea name="body" placeholder="${pro?'질문이나 경험을 구체적으로 적어주세요.':'직접 확인한 대기 시간이나 입장 방법을 알려주세요.'}" maxlength="220" minlength="4" required></textarea></label>
    <button class="pBlack">이 기기에만 등록</button></form>`)
 }
 function refreshNotes(){const y=scrollY;draw();window.scrollTo(0,y)}
 function view(r){
   if(r==='community')return community();
   if(r==='locker')return locker();
 }
 function mount({route:r,page:k,d,article}){
   const main=$('#main');
   if(r==='home'){
     main.insertAdjacentHTML('afterbegin',paths());
     main.querySelector('.duo').insertAdjacentHTML('afterend',preview())
   }
   if(mainKeys.includes(r)){
     const dest=main.querySelector('#catalog'),start=main.querySelector('.guides');
     if(dest&&start){
       dest.classList.add('pCatalog');dest.innerHTML=catalog(r);start.after(dest);
       if(r==='items'){
          const openBoard=start.querySelector('.jump>a');if(openBoard){openBoard.href='#locker/plan';openBoard.innerHTML='<b>03</b>저장 자료<i>'+icon('rise',17)+'</i>'}
          const bar=main.querySelector('.boardbar');if(bar){bar.href='#locker/plan';bar.innerHTML='<b>저장한 기획 자료　'+(total()-visits.size)+'</b><span>아이템과 공간, 인터뷰를 함께 모아보세요.</span><strong>저장함 열기 →</strong>'}
       }
       const clicks=start.querySelectorAll('.jump > *');
       if(r==='schedule'&&clicks[0]){clicks[0].removeAttribute('data-act');clicks[0].dataset.p='date:end'}
       if(clicks[1])clicks[1].innerHTML='<b>02</b>'+({schedule:'날짜와 지역',items:'분류와 브랜드',space:'지역과 면적',interview:'브랜드로 찾기',trend:'주제로 찾기',project:'프로젝트·크루'})[r]+ '<i>'+icon('down',17)+'</i>';
       for(const cell of clicks)for(const node of [...cell.childNodes])if(node.nodeType===3&&node.textContent.trim()){
         const t=document.createElement('span');t.textContent=node.textContent;node.replaceWith(t)
       }
       linkToArea();
       if(r==='space')start.querySelector('.introLine em span')?.remove();
     }
   }
   if(r==='map'){
     const panel=main.querySelector('.maprow>div:last-child');
     if(panel){const filtered=pool('schedule').filter(x=>onMap.get(x.id)===area&&(month||includes(x,date)));
     panel.innerHTML=`<div class="pMapList"><h2>${esc(area)} · ${filtered.length}곳</h2>${filtered.map(x=>`<div>${a(href(x),esc(name(x)))}${saveButton(x)}</div>`).join('')}</div>`}
   }
   // 카드에서 저장해도 상세 페이지에서 저장해도 동일한 공개 글 번호로 연결한다.
   for(const el of main.querySelectorAll('[data-act^="save:"]')){
      const ref=byId[el.dataset.act.split(':')[1]];
      if(!ref||type(ref)!=='schedule')continue;
      const x=byPost.get(keyOf(ref));if(!x)continue;
      el.removeAttribute('data-act');el.dataset.p='save:'+x.id;
      el.setAttribute('aria-pressed',String(has(x)));el.setAttribute('aria-label',ref.title+' 방문 일정 저장');
      el.innerHTML=el.classList.contains('add')?(has(x)?'✓':'+'):(has(x)?'일정 저장됨':'일정 저장');
   }
   const ref=article||(d&&byPost.get(keyOf(d)));
   if(ref){
     const row=main.querySelector('.detailInfo .actions,.recordInfo .actions');
     if(row){
       if(article)row.insertAdjacentHTML('afterbegin',saveButton(ref));
       if(ref.k==='schedule')row.insertAdjacentHTML('beforeend',a('community/'+ref.id,'현장 소식','btn')+(ref.when?b('calendar:'+ref.id,'캘린더 파일','btn'):''));
       if(ref.k==='interview'||ref.k==='trend')row.insertAdjacentHTML('beforeend',a('community/pro','기획 질문','btn'))
     }
   }
   if(r==='studio'){const bar=main.querySelector('.labHead');bar?.insertAdjacentHTML('afterend',`<div class="pSteps qSteps">${a('space','01　공간 찾기')+a('items','02　아이템 저장')+a('layout/catalog','03　도면에 놓기')+a('estimate','04　예상 견적')+a('plan','05　기획서 확인')}</div>`)}
   if(r==='inquiry'){
     const box=main.querySelector('.requestBody');box?.insertAdjacentHTML('beforebegin',`<div class="pSteps">${b('help:0','일정 등록')+b('help:3','기획 상담')+b('help:4','홍보 문의')+a('locker/plan','저장 자료 확인')}</div><small class="pCaution">시험판에서는 상담 내용이 전송되지 않습니다.</small>`)
   }
   if(r==='inquiry'||r==='plan'||r==='board'){
     const section=r==='board'?main:main.querySelector('#summary,.requestL');if(clips.size&&section)section.insertAdjacentHTML('beforeend',`<div class="pExtras"><b>저장한 추가 자료</b>${[...clips].map(id=>a('post/'+id,esc(name(byPost.get(id))))).join('')}</div>`)
   }

   if(r!=='layout')root.insertAdjacentHTML('beforeend',`<nav aria-label="모바일 주요 기능" class="pMobile">${[['home','홈'],['schedule','일정'],['map','지도'],['locker','저장함'],['community','커뮤니티']].map(([v,l])=>a(v,l,v===k?'active':'')).join('')}</nav>`);

 }


 function toggle(x){
   const d=curated.get(x.id),y=scrollY;
   if(d&&x.k!=='schedule'){
     saved=has(x)?saved.filter(id=>id!==d.id):[...saved,d.id];persist();
   }else{
     const set=tracking(x);has(x)?set.delete(x.id):set.add(x.id);write(x.k==='schedule'?'visit':'clip',[...set])
   }
   if(['locker','plan','inquiry','board'].includes(route)){draw();window.scrollTo(0,y)}
   else {
     for(const el of document.querySelectorAll('[data-p="save:'+x.id+'"]')){
       el.setAttribute('aria-pressed',String(has(x)));
       el.textContent=el.classList.contains('add')?(has(x)?'✓':'+'):(x.k==='schedule'?'일정':'자료')+(has(x)?' 저장됨':' 저장');
       el.setAttribute('aria-label',name(x)+' '+(has(x)?'저장 취소':'저장'));
     }
     document.querySelectorAll('[data-total]').forEach(el=>el.textContent=total());
     if((d&&x.k!=='schedule')||route==='items'){draw();window.scrollTo(0,y)}
   }
   toast(has(x)?(x.k==='schedule'?'방문 일정':'기획 자료')+'에 저장했습니다.':'저장함에서 뺐습니다.')
 }
 document.addEventListener('click',e=>{
   const el=e.target.closest('[data-p]');if(!el)return;
   e.preventDefault();e.stopImmediatePropagation();
   const [op,v]=el.dataset.p.split(':'),x=byPost.get(v);
   if(op==='save'&&x)return toggle(x);
   if(op==='calendar'&&x)return calendar(x);
   if(['size','date','tag','reset','more'].includes(op)){
     if(op==='reset'){enter(route,null)}
     else if(op!=='more'){state[op]=v;if(op==='date')state.tag=''}
     state.limit=op==='more'?state.limit+perPage:perPage;
     refreshCatalog(el.dataset.p);if(el.closest('.jump'))$('.pCatalog')?.scrollIntoView();return
   }
   if(op==='new'||op==='answer')return form(op,v);
   if(op==='unreply'){
     const pos=Number(el.dataset.reply);
     if(replies[v]?.[pos]!=null){
       const show=document.querySelector('#note-'+CSS.escape(v))?.getBoundingClientRect().top;
       replies[v].splice(pos,1);write('answers',replies);refreshNotes();
       const row=document.querySelector('#note-'+CSS.escape(v));
       if(row&&show!==undefined)scrollBy(0,row.getBoundingClientRect().top-show);
       toast('내 답변을 삭제했습니다.')
     }
     return
   }
   if(op==='region'){state.area=v;refreshNotes();return}
   if(op==='restorePosts'){hidden=[];write('hidden',[]);refreshNotes();return}
   if(op==='hide'){
     const mine=activeNotes.some(n=>n.id===v);
     showModal('<h2>'+(mine?'내 글을 삭제할까요?':'이 예시를 숨길까요?')+'</h2><p>'+(mine?'이 기기에 쓴 글과 답변이 삭제됩니다.':'이 기기에서만 숨기며 신고는 전송되지 않습니다.')+'</p><div class="actions">'+btn('close','취소','btn')+b('hideNow:'+v,mine?'삭제':'숨기기','pBlack')+'</div>');return
   }
   if(op==='hideNow'){
     if(activeNotes.some(n=>n.id===v)){
       activeNotes=activeNotes.filter(n=>n.id!==v);write('notes',activeNotes);delete replies[v];write('answers',replies)
     }else{hidden.push(v);write('hidden',hidden)}
     modal.close();refreshNotes();return
   }
   if(op==='help'){
     const button=$('[data-act="service:'+v+'"]');
     if(button&&button.getAttribute('aria-pressed')!=='true')button.click();
     $('.requestBody')?.scrollIntoView()
   }
 },true);
 document.addEventListener('change',e=>{
    if(e.target.matches('[data-region]'))state.tag=e.target.value;
    else if(e.target.matches('[data-day]')){state.date=e.target.value||'all';state.tag=''}else return;
    state.limit=perPage;refreshCatalog()
 });
 document.addEventListener('submit',e=>{
   const f=e.target,act=f.dataset.portal;if(!act)return;
   e.preventDefault();e.stopImmediatePropagation();const d=Object.fromEntries(new FormData(f));
   if(act==='catalog'){state.q=d.q.trim();state.limit=perPage;refreshCatalog('q');return}
   const text=d.body.trim();if(text.length<4||/https?:\/\/|@|(?:\d[ .-]?){9}/i.test(text)){const field=f.elements.body;field.setCustomValidity('연락처와 링크를 제외하고 4자 이상 적어주세요.');field.reportValidity();field.oninput=()=>field.setCustomValidity('');return}
   if(act==='answer'){(replies[d.id]??=[]).push(text);write('answers',replies)}
   else{activeNotes.unshift({id:crypto.randomUUID(),created:Date.now(),kind:state.kind,event:d.event,tag:d.tag,text});write('notes',activeNotes);state.area=''}
   modal.close();
   if(areaPick&&d.event&&d.event!==areaPick)location.hash='community/'+d.event;
   else{refreshNotes();if(act==='new')$('.pTalk')?.scrollIntoView()}
   toast('이 기기에만 저장했습니다.')
 },true);
 document.addEventListener('error',e=>{const t=e.target;if(t.tagName==='IMG'&&t.closest('.pPoster,.pThumb')&&!t.dataset.backup){t.dataset.backup='1';t.src='icons/'+t.dataset.kind+'.svg'}},true);
 setInterval(()=>{if(!modal.open&&activeNotes.some(n=>n.kind==='site'&&Date.now()-n.created>=7200000)){
   activeNotes=activeNotes.filter(n=>n.kind==='pro'||Date.now()-n.created<7200000);write('notes',activeNotes);
   if(route==='community')refreshNotes();
   if(route==='home'&&$('.pPreview'))$('.pPreview').outerHTML=preview()
 }},60000);
 return {enter,view,mount,menu,header,state:()=>({...state})}
})();

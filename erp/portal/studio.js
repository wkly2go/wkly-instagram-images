const navKeys=['schedule','interview','items','space','studio','trend','project','inquiry'];
navKeys.forEach((k,i)=>IDENTITY[k].n=String(i+1).padStart(2,'0'));
const shortNav=['팝업 일정','기획 인터뷰','팝업 아이템','공간 소개','팝업 기획실','마케팅 트렌드','프로젝트','문의하기'];
const subs={schedule:['map'],interview:['report'],items:['board'],space:['compare'],studio:['layout','estimate','plan'],trend:['guide'],project:['crew'],inquiry:[]};
function labHeader(){
const fam=familyOf(page),active=page==='board'?'items':page==='crew'?'project':fam;
return `<header id="head"><div class="wrap navbar">${go('home',logo,'brand')}${btn('lang',lang?'EN':'한국어','localize','aria-label="표시 언어 선택" aria-haspopup="dialog"')}<nav aria-label="주 메뉴">${navKeys.map((k,i)=>`<a href="#${k}" style="${token(k)}" class="${k==='studio'?'labNav ':''}${active===k?'on':''}" ${active===k?'aria-current="page"':''}>${lang?en[k]:shortNav[i]}${k==='studio'&&parts.length?`<sup>${parts.length}</sup>`:''}</a>`).join('')}</nav>${go('studio',lang?'POP-UP LAB':'팝업 기획실','mobileLab')}${btn('menu',lang?'Menu':'메뉴','burger','aria-label="전체 메뉴" aria-haspopup="dialog"')}</div></header>`
}
function labMenu(){return `<div class="navTools">${searchJump()+go('board','기획 보드 '+saved.length)+go('subscribe','구독')+go('home','홈')}</div><div class="labMenu">${navKeys.map((k,i)=>`<div style="${token(k)}">${go(k,lang?en[k]:shortNav[i],'mainLink')}<div>${subs[k].map(q=>go(q,(lang?en[q]:labels[q]))).join('')}</div></div>`).join('')}</div><a class="returnLink" href="#plan">팝업 기획서</a>`}
const locationsLab={
a1:{label:'성수 메종앨리 1층',size:'17.5평',story:0,src:'175421371',door:'입구'},
a2:{label:'성수 메종앨리 2층',size:'17.5평',story:2,src:'175421371',door:'계단'},
d1:{label:'홍대 덴3355 1층',size:'32평',story:1,src:'175521461',door:'입구'}};
const fiction=[
{key:'experience',name:'제품 체험',floor:'a1',title:'17.5평에 체험 테이블과<br>포토존이 함께 들어갈까?',intro:'입구에서 사용법을 보고, 중앙에서 제품을 써 본 뒤 안쪽에서 사진을 남깁니다. 체험하는 사람과 촬영하는 사람이 어디서 마주칠까요?',goal:'제품을 써 본 고객이 원하는 제품과 함께 사진을 남기도록 합니다.',steps:[['sign','입장 안내','입구 옆에 안내판을 두고 문 앞은 비워 둡니다.'],['desk','제품 체험','제품을 채우는 직원과 체험자의 자리를 구분합니다.'],['photo','기념 촬영','촬영자가 물러날 거리와 대기 줄을 함께 확인합니다.']]},
{key:'goods',name:'굿즈 판매',floor:'d1',title:'굿즈를 고르는 줄과<br>받는 줄, 어디서 나눌까?',intro:'입구에는 대표 상품만 두고, 벽을 따라 옵션을 비교하게 합니다. 주문한 상품을 바로 찾으러 온 사람은 진열대를 지나지 않아도 됩니다.',goal:'상품을 비교하는 고객과 수령만 하는 고객의 길을 분리합니다.',steps:[['island','신상품 소개','입구에서 보이는 좌대에 대표 상품을 진열합니다.'],['shelf','옵션 비교','진열장 앞에 머무는 사람 뒤로 지나갈 공간을 둡니다.'],['info','주문 확인과 수령','결제 줄과 수령 대기 줄이 엉키는지 확인합니다.']]},
{key:'photo',name:'촬영·참여',floor:'a2',title:'포토존 대기 줄이<br>계단 앞을 막는다면?',intro:'소품을 고르는 곳을 계단에서 안쪽으로 옮기고 촬영과 선물 수령을 나눕니다. 사진에 대기 줄이 보이지 않는 방향을 찾아보세요.',goal:'촬영을 기다리는 사람이 계단에서 벗어나 소품을 고르도록 합니다.',steps:[['rail','소품 선택','반납하는 손님과 이동 방향을 나눕니다.'],['photo','참여 촬영','촬영 방향과 대기하는 방향을 엇갈리게 합니다.'],['event','참여 확인','사진 확인과 기념품 전달을 촬영 구역 밖으로 뺍니다.']]}];
const itemToPiece={i0:'photo',i44:'sign',i99:'info',i1:'shelf',i6:'sign',i16:'event',i34:'photo',i14:'sign',i15:'photo',i3:'event',i35:'arch',i28:'island'};
const stages=['기획실','도면 배치','예상 견적','기획서','문의하기'];
const venueURL=k=>'https://www.thewklyn.com/space/?bmode=view&idx='+locationsLab[k].src;
function barLab(active){return `<div class="labSteps">${['studio','layout','estimate','plan','inquiry'].map((k,i)=>go(k,'<b>0'+(i+1)+'</b> '+stages[i],i===active?'current':'')).join('')}</div>`}
function labStrip(){return `<section class="toLab panel"><div>${sticker('studio')}<div><em>시험판　/　POP-UP LAB</em><h2>팝업 기획실</h2><p>팝업 아이템 2,953건을 실제 도면에 배치해 보세요.</p></div></div><div class="labLinks">${fiction.map((s,i)=>go('studio/'+s.key,'<b>0'+(i+1)+'</b>'+s.name+arrow)).join('')}</div>${link('studio','배치 기사 보기','dark')}</section>`}
function planner(){
 return `<section class="labHead"><div>${sticker('studio')}<h1>팝업 기획서</h1></div>${barLab(3)}</section>
 <div class="planZone"><form data-form="plan" class="panel"><h2>브랜드와 목표</h2>${field('brand','브랜드 · 프로젝트','예시 브랜드')+field('field','업종','뷰티 · 스킨케어')+field('goal','팝업 목적',fiction[parts.length?activeTopic:sceneId].goal)+field('who','주요 고객','신제품을 직접 써 보고 싶은 고객')}
 <h2>공간과 일정</h2>${field('place','검토 중인 공간',extraVenue||locationsLab[place].label)+field('size','검토 면적',locationsLab[place].size)+field('date','오픈 희망일','2027년 3월 중')+field('duration','운영 기간',WKQuote.durationText()||'2주')+field('flow','방문 동선',fiction[parts.length?activeTopic:sceneId].steps.map(t=>t[1]).join(' → '))}
 <h2>필요한 서비스</h2><div class="checkgrid">${services.map(t=>`<label><input type="checkbox" name="services" value="${t}" ${plan.services?.includes(t)?'checked':''}>${t}</label>`).join('')}</div>
 <label>현장 확인 메모<textarea name="memo" placeholder="설치와 철거, 대기 공간 등">${esc(plan.memo)}</textarea></label>
 <div class="actions">${btn('saveLab','이 기기에 저장','btn')}<button class="btn dark">기획서 확인 ↓</button></div></form>
 <section id="summary"><div id="paper">${briefLab()}</div><div class="actions">${btn('printLab','인쇄 · PDF 저장','btn')+link('inquiry','기획서로 문의하기','dark')}</div></section></div>`
}
function helpPage(){return `<section class="helpTop"><div><em>08　/　PROJECT INQUIRY</em><h1>무엇을 도와드릴까요?</h1><p>기획서가 없어도 상담할 수 있습니다. 아래에서 필요한 서비스와 질문을 남겨 주세요.</p></div>${sticker('inquiry')}</section>
 <div class="requestBody"><div class="requestL"><h2>필요한 서비스</h2><div class="services">${services.map((s,i)=>btn('service:'+i,`<small>0${i+1}</small><h3>${s}</h3><i>${icon(inquiryServices().includes(s)?'close':'plus',16)}</i>`,inquiryServices().includes(s)?'active':'',`aria-pressed="${!!inquiryServices().includes(s)}"`)).join('')}</div>
 <div id="requestBrief">${summaryHelp()}</div></div><div class="formlayout requestR">${formPage('contact').split('<form data-form="contact">').slice(1).map(x=>'<form data-form="contact">'+x.slice(0,x.lastIndexOf('</form>'))+'</form>').join('')}</div></div>
 <section><details><summary>장소나 예산이 정해지지 않았어요.</summary><p>희망하는 지역과 시기만 남겨도 괜찮습니다. 대관과 시공 범위는 상담에서 확인합니다.</p></details><details><summary>기획서에 어떤 내용이 담기나요?</summary><p>브랜드와 고객, 선택한 서비스, 층별 배치도, 집기 규격과 수량, 예상 견적과 참고할 장면이 포함됩니다.</p></details></section>`}
function summaryHelp(){return `<div class="brief"><em>MY PLAN</em><h2>${esc(plan.brand||'내 기획')}</h2><p>${esc(plan.goal||(parts.length?fiction[parts.length?activeTopic:sceneId].goal:'준비된 내용만 알려 주세요.'))}</p><dl>
<div><dt>서비스</dt><dd>${esc(inquiryServices().join(' · ')||'상담 후 결정')}</dd></div><div><dt>공간</dt><dd>${esc(plan.place||extraVenue||(parts.length?locationsLab[place].label:'미정'))}</dd></div><div><dt>일정</dt><dd>${esc([plan.date,WKQuote.durationText()].filter(Boolean).join(' · ')||'미정')}</dd></div><div><dt>집기</dt><dd>${chosenInfo()||'미정'}</dd></div></dl>
 ${WKQuote.summary(true)}<h3>참고 자료　${saved.length}건</h3><div class="savedline">${chosen().slice(0,5).map(d=>go(d.id,photo(d,cover(d)))).join('')}</div><div class="actions">${link('plan','기획서 확인')+link('layout','배치 수정')}</div></div>`}
function openFromDetail(d){
 if(['space','items','interview','project','trend'].includes(type(d)))return btn('useCase:'+d.id,sticker('studio')+({space:'이 공간으로 기획하기',items:'실제 도면에 배치하기',interview:'이 기획 방식 적용하기',project:'비슷한 팝업 기획하기',trend:'이 주제로 기획하기'})[type(d)],'btn useCase');
 return ''
}


function modelPlaces(){
 return `<section class="venueModels"><div><em>POP-UP LAB　/　02 VENUES</em><h2>배치해 볼 수 있는 공간</h2><p>두 공간, 세 개 층을 같은 집기로 비교하세요.</p></div>${['a1','d1'].map(k=>go(k==='a1'?'maison':'den',sticker('space')+'<div><strong>'+(k==='a1'?'성수 메종앨리':'홍대 덴3355')+'</strong><small>'+(k==='a1'?'1·2층 각각 17.5평':'1층 32평')+'</small></div>'+arrow)).join('')}</section>`
}
function floorGuide(k){
 let a=k==='maison',title=a?'성수 메종앨리':'홍대 덴3355',fl=a?['a1','a2']:['d1'];
 return `<section class="labHead"><div>${sticker('space')}<h1>${title}</h1></div>${link('space','공간 전체 보기')}</section>
 <div class="venueText"><div><b>${a?'서울 성동구 연무장길 5-9':'서울 마포구 와우산로29다길 13'}</b><p>${a?'1층의 제품 체험과 2층의 촬영을 분리한 예시입니다. 계단에 대기 줄이 이어지지 않는지 확인해 보세요.':'상품을 둘러보는 고객과 수령하는 고객을 나눠 보는 1층 예시입니다. 외부 마당은 배치 면적에서 제외했습니다.'}</p></div><a class="btn" href="${venueURL(fl[0])}" target="_blank" rel="noopener">원문과 대관 조건 ↗</a></div>
 <section class="floors">${fl.map(f=>{let g=locationsLab[f],t=fiction[g.story];return `<div><h2>${g.label}　·　${g.size}</h2><div class="model">${miniDrawing(f)}</div><div class="actions">${btn('where:'+f,'이 층에 배치해 보기 '+arrow,'btn dark')+link('studio/'+t.key,'배치 기사 읽기')}</div></div>`}).join('')}</section><p>공간명과 면적은 더위클리의 공개 소개 기준입니다. 더위클리 도면 표기 치수를 기준으로 한 기획용 배치입니다. 벽과 출입구 위치는 현장 확인이 필요합니다.</p>${labStrip()}`
}

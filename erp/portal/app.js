const edition='WKLY',root=document.querySelector('#root'),modal=document.querySelector('#dialog');
const byId=Object.fromEntries(DATA.map(d=>[d.id,d])),files={s:'schedule',i:'items',l:'space',t:'trend',v:'interview',j:'project',p:'crew'};
const group=k=>DATA.filter(d=>files[d.id[0]]===k), keys=(s)=>s.split(' ').map(id=>byId[id]), unique=a=>[...new Set(a)],num=i=>String(i).padStart(2,'0');
const labels={estimate:'예상 견적',maison:'성수 메종앨리',den:'홍대 덴3355',studio:'팝업 기획실',layout:'내 공간 배치',home:'홈',schedule:'팝업스케줄',items:'팝업아이템',space:'팝업공간소개',trend:'마케팅트렌드',interview:'기획 인터뷰',project:'팝업프로젝트',crew:'실행 크루',board:'기획 보드',search:'AI 검색',report:'인터뷰 리포트',compare:'성수 대관 비교',inquiry:'문의하기',plan:'팝업 기획서',contact:'상담 신청',subscribe:'뉴스레터 구독',complete:'신청 결과',policy:'이용 안내',map:'팝업 지도',guide:'에디터 추천'};
const en={estimate:'ESTIMATE',studio:'POP-UP LAB',layout:'LAYOUT',home:'HOME',schedule:'SCHEDULE',items:'POP-UP ITEMS',space:'SPACE',trend:'TREND',interview:'INTERVIEW',project:'PROJECTS',inquiry:'CONTACT',crew:'CREW',board:'MY BOARD',search:'SEARCH',report:'REPORT',compare:'VENUES',plan:'BRIEF',contact:'GET IN TOUCH',subscribe:'NEWSLETTER',map:'CITY MAP',guide:'PICKS',policy:'POLICIES'};
const tones=Object.fromEntries(Object.entries(IDENTITY).map(([k,v])=>[k,v.hex]));
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const icon=(s='rise',size=20)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="2" fill="none">${({rise:'<path d="M4 20 20 4M4 4h16v16"/>',search:'<circle cx="10" cy="10" r="7.5"/><path d="m16 16 6 6"/>',arr:'<path d="M2 12h20m-9-9 9 9-9 9"/>',down:'<path d="M12 2v20M3 13l9 9 9-9"/>',plus:'<path d="M2 12h20M12 2v20"/>',close:'<path d="M3 3l18 18M21 3 3 21"/>',save:'<path d="M5 2h14v19l-7-4-7 4z"/>',globe:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>',menu:'<path d="M1 5h22M1 12h22M1 19h22"/>',pin:'<path d="M12 22Q3 12 4 9a8 8 0 0116 0q0 5-8 13Z"/><circle cx="12" cy="9" r="2.6"/>'})[s]}</svg>`;
const arrow=icon(),bubble=`<span class="bubble">${arrow}</span>`,logo=`<span class="word"><img alt="WKLY" src="assets/wkly-black.png"></span>`;
let saved=[],lang=false,plan={},previous='';
try{saved=JSON.parse(localStorage.getItem('wkly-edition-cases')||'[]').filter(x=>byId[x])}catch{}
const chosen=()=>saved.map(x=>byId[x]);
const star=(n=14)=>Array(n*2).fill(0).map((_,i)=>{let t=i*Math.PI/n,r=i%2?40:50;return (50+r*Math.cos(t))+'% '+(50+r*Math.sin(t))+'%'}).join(',');
const daisy=`<svg class="daisy" viewBox="0 0 144 144" aria-hidden="true"><g fill="#FF9BCD" stroke="#101011" stroke-width="3">${Array.from({length:10},(_,i)=>`<ellipse cx="72" cy="37" rx="18.9" ry="34" transform="rotate(${i*36} 72 72)"/>`).join('')}<circle cx="72" cy="72" r="49" stroke="none"/><circle cx="72" cy="72" r="35" fill="#efff36"/></g><g fill="#111"><ellipse cx="61" cy="66" rx="4" ry="9"/><ellipse cx="81" cy="66" rx="4" ry="9"/></g><path d="M51 79Q70 107 93 79" fill="none" stroke="#111" stroke-linecap="round" stroke-width="4.5"/></svg>`;
const go=(p,txt,c='')=>`<a href="#${esc(p)}" class="${c}">${txt}</a>`;
const link=(p,txt,cls='')=>go(p,txt+icon('rise',17),'btn '+cls);
const btn=(action,text,cls='',opts='')=>`<button type="button" data-act="${esc(action)}" class="${cls}" ${opts}>${text}</button>`;
const photo=(d,index=0,cls='')=>`<img data-kind="${type(d)}" class="photo ${cls}" src="${esc(d.photos[index]||d.photos[0])}" alt="${esc(d.title)}" decoding="async" loading="lazy" referrerpolicy="no-referrer">`;
const type=d=>files[d.id[0]],cover=(d)=>type(d)==='interview'?1:0;
const label=d=>d.period?d.area+' · '+d.cat:d.brand||d.cat;
const meta=d=>d.period?d.period+'　'+d.place:d.floor?(d.size?areaValue(d):'면적 문의')+' · '+d.floor:d.cat;
const savedbtn=(d,full=false)=>btn('save:'+d.id,(saved.includes(d.id)?'✓':icon(full?'save':'plus',18))+(full?(saved.includes(d.id)?' 보드에서 빼기':' 보드에 담기'):''),full?'btn saveful':'add',`aria-label="${esc(d.title)} ${saved.includes(d.id)?'보드에서 빼기':'보드에 담기'}" aria-pressed="${saved.includes(d.id)}"`);
let route='home',param='',page='',filter='',focusId='',photoNo=0,month=false,area='성수',slide=0,placeArea='성수',sector='전체',tab='전체',variant=0,dates=0,sizeFilter=0;const selectedSpace=new Set(['l25','l15','l24']);
const familyOf=k=>IDENTITY[k]?k:({maison:'space',den:'space',map:'schedule',board:'items',guide:'trend',policy:'inquiry',subscribe:'home',compare:'space',report:'interview',contact:'inquiry',estimate:'studio',plan:'studio',layout:'studio',complete:param==='report'?'interview':param==='subscribe'?'home':'inquiry'})[k]||'home';
const dataFor=k=>IDENTITY[familyOf(k)];
const token=k=>{
const {hex,tint,key}=dataFor(k);
return `--tone:${hex};--tint:${tint};--on:${key==='items'?'#fff':'#101013'}`
};
const sticker=(k,cls='')=>`<img class="object ${cls}" alt="" src="icons/${familyOf(k)}.svg" aria-hidden="true">`;
const cue=(k,str)=>`<span class="cue" style="${token(k)}">${sticker(k)}${str||dataFor(k).name}</span>`;
let areaMetric=false,quick='',altShot=false;

const moment=d=>d.from>20?'오픈 전':d.to===20?'오늘 마감':d.to<=31?'D−'+(d.to-20):'진행 중';
const unitSwitch=()=>`<span class="units" role="group" aria-label="면적 단위">${['평','㎡'].map((x,i)=>btn('units:'+i,x,+areaMetric===i?'on':'',`aria-pressed="${+areaMetric===i}"`)).join('')}</span>`;
const byDay=d=>!quick?(!dates||d.from<=dates&&d.to>=dates):quick==='end'?d.to===20:quick==='today'?current(d):d.from<=27&&d.to>=26;
const rush=()=>`<div class="rush">${[['today','오늘 진행'],['end','오늘 마감'],['sat','다음 주말 26–27일']].map(([k,x])=>btn('quick:'+k,x+' <b>'+group('schedule').filter(d=>k==='today'?current(d):k==='end'?d.to===20:d.from<=27&&d.to>=26).length+'</b>',quick===k?'on':'',`aria-pressed="${quick===k}"`)).join('')}</div>`;
const head=()=>window.WKPortal?.header()??labHeader();
const sectionHead=(t,p='',sub='',tag='')=>{
let f=({map:'schedule',compare:'space',board:'items',plan:'project',guide:'home'})[p]||p||page;
if(t==='지금 진행 중')f='home';
return `<div class="secHead" style="${token(f)}"><div class="subject">${sticker(f)}<div>${tag?`<em>${tag}</em>`:''}<h2>${t}</h2>${sub?`<p>${sub}</p>`:''}</div></div>${p?go(p,({map:'지도 보기',compare:'공간 비교',plan:'기획서 쓰기',board:'보드 열기'}[p]||'전체 보기')+' '+bubble,'all'):''}</div>`};
function card(d,style=''){
let k=type(d),caption=d.period?d.area:d.cat,detail=d.period?d.period:d.floor?sizeText(d)+' · '+d.floor:d.sub||d.cat;
return `<article class="card ${style} ${k}" style="${token(k)}">${go(d.id,`<div class="pic">${photo(d,cover(d))}<b>${esc(caption)}</b>${d.period?`<span class="dayflag">${moment(d)}</span>`:''}</div><div class="caption"><small>${esc(d.brand||d.place||labels[k])}</small><h3>${esc(d.title)}</h3><p>${esc(detail)}</p></div>`)}${savedbtn(d)}</article>`
}
const guideCopy={
schedule:['이번 주 어디 갈까?','날짜별로 팝업을 찾아보세요.','마감 임박','날짜와 지역','지도로 보기'],
items:['눈에 남은 장면을','내 기획 보드에 담아보세요.','아이템 추천','구성별로 보기','기획 보드 열기'],
space:['같은 성수라도,','우리 브랜드에 맞는 공간은?','추천 공간','지역과 면적','세 곳 비교'],
trend:['요즘 뜨는 팝업,','사람들은 왜 모일까요?','에디터 추천','주제별로 읽기','기획자 인터뷰'],
project:['한 장의 기획이','어떻게 현장이 됐을까요?','대표 프로젝트','분야별로 보기','실행 크루 찾기'],
interview:['팝업을 만든 사람에게','기획의 시작을 물었습니다.','추천 인터뷰','업종별로 읽기','리포트 받기'],
crew:['현장을 함께 만들','실행 파트너를 찾아보세요.','추천 크루','작업별로 찾기','파트너 문의']
};
const related={
t18:['v7','음악과 영상이 만나는 순간'],t0:['s44','한 장의 편지로 남기는 마음'],t1:['i16','운을 직접 뽑는 경험'],t5:['j26','브랜드의 색을 입은 매장'],t6:['s32','산타마을을 직접 걷는다면'],t2:['v3','방문객이 주인공이 되는 장면'],t12:['v0','신소재를 알리는 팝업'],t43:['i34','향을 눈으로 기억하는 방법']
};
function side(k,d){
let linkText=(label)=>`<strong>${label} ${icon('rise',18)}</strong>`,tag=(label)=>`<b class="sideTag">${label}</b>`;
if(k==='schedule')return `<aside class="side ticket"><div class="sideTop">${tag('마감 알림')}<em>WKLY &nbsp; / &nbsp; 12.20</em></div><div class="ticketDate"><small>${d.area}　/　${d.cat}</small><h3>${moment(d)}</h3><b>${d.title}</b><p>${d.period}</p></div><div class="tear"></div><div class="ticketBase"><i></i>${btn('closing','오늘 마감만 보기 '+icon('down',17),'btn dark')}</div></aside>`;
if(k==='items'){
const stack=chosen().slice(-3).reverse(),f=stack[0]||d;
return `<aside class="side kit"><div class="sideTop">${tag('기획 보드')}<em>${num(saved.length)} PICK</em></div><div class="fan">${[f,stack[1]||byId.i44,stack[2]||byId.i1].map((x,i)=>go(x.id,photo(x,cover(x)),`polaroid p${i}`)).reverse().join('')}</div><div class="sideBottom"><p>${saved.length?'최근 담은 사례':'추천 아이템'}</p><h3>${f.title}</h3>${link('board','보드 열기','dark')}</div></aside>`
}
if(k==='space')return `<aside class="side spaceCard">${go(d.id,photo(d,1),'second')}<div class="sideTop">${tag('공간 정보')}${unitSwitch()}</div><div class="sideBottom"><span>${d.area} · ${d.floor}</span><h3>${sizeText(d)}</h3>${link('compare/'+d.id,'공간 비교','dark')}</div></aside>`;
if(k==='trend'){
let [id,t]=related[d.id],z=byId[id];return go(id,photo(z,cover(z))+tag('연결된 현장')+`<div class="sideCopy"><p>${t}</p><h3>${z.title}</h3>${linkText('사례 보기')}</div>`,'side pictorial related')
}
if(k==='interview')return go(d.id,photo(d,2)+tag('기획 질문')+`<div class="sideCopy"><em>Q.</em><h3>${d.sub}</h3>${linkText('이야기 읽기')}</div>`,'side pictorial question');
if(k==='project')return `<aside class="side pictorial addShot">${go(d.id,photo(d,altShot?0:1),'second')}${tag(altShot?'01 / 02':'02 / 02')}<div class="sideCopy"><h3>${d.sub}</h3>${btn('swap','사진 바꿔 보기 '+icon('arr',17),'btn')}</div></aside>`;
return go('contact/'+d.id,photo(d)+tag(d.cat)+`<div class="sideCopy"><h3>${d.sub}</h3>${linkText('크루 문의')}</div>`,'side pictorial')
}
function showcase(k){
const [,,,,topname,,,dest,ids]=groups[k],list=keys(ids).filter(Boolean);if(!list.some(d=>d.id===focusId))focusId=list[0].id;
const d=byId[focusId],f=dataFor(k),[pre,strong,...steps]=guideCopy[k];
const guides=`<div class="panel guides guidePlus"><div class="introLine"><div><em><b>${f.n}</b> ${f.en} ${k==='space'?'<span> / 성수 대관 가이드</span>':''}</em><h1>${pre} <mark>${strong}</mark></h1></div><div class="inkZone">${sticker(k)}</div></div><div class="jump">${steps.map((t,i)=>{let name=`<b>0${i+1}</b>${t}<i>${icon(i===2?'rise':'down',17)}</i>`;return i===2?go(dest,name):btn('scroll:'+(i?'catalog':'heroPick'),name)}).join('')}</div></div>`;
return guides+(k==='items'?boardbar():'')+`<section class="rankbox panel" id="heroPick"><div class="splitcard" aria-live="polite">${go(d.id,photo(d,k==='project'&&altShot?1:cover(d))+'<b>상세 보기 ↗</b>')}<div><span class="tag">${label(d)}</span><h2>${go(d.id,d.title)}</h2><small>${meta(d)}</small><p>${d.desc}</p>${savedbtn(d,true)}</div></div><div class="picker"><div><em>WKLY　/　EDITOR’S PICK</em><h2>${topname}</h2><small>제목을 고르면 사진과 설명이 바뀝니다.</small></div>${rank(list,true)}</div>${side(k,d)}</section>`}

const footerGroups=[["팝업 찾기","home",[["home","더위클리 홈"],["search","AI 검색"],["schedule","팝업 일정"],["schedule/weekend","다음 주말 일정"],["map","팝업 지도"]]],["매거진","interview",[["interview","기획 인터뷰"],["report","인터뷰 리포트"],["trend","마케팅 트렌드"],["guide","에디터 추천"],["subscribe","뉴스레터 구독"]]],["아이템·공간","space",[["items","팝업 아이템"],["space","팝업 공간 소개"],["compare","공간 비교"],["maison","성수 메종앨리"],["den","홍대 덴3355"]]],["팝업 기획","studio",[["studio","팝업 기획실"],["board","기획 보드"],["layout","도면 배치"],["estimate","예상 견적"],["plan","팝업 기획서"]]],["커뮤니티·저장","trend",[["community","현장 소식"],["community/pro","기획 질문과 답변"],["locker","저장한 방문 일정"],["locker/plan","저장한 기획 자료"]]],["실행·문의","project",[["project","팝업 프로젝트"],["crew","실행 크루"],["inquiry/listing","팝업 일정 등록"],["inquiry/ad","광고·홍보 상담"],["inquiry","문의하기"]]]];
const searchJump=()=>'<a href="#home" data-act="search">AI 검색</a>';
function footerLink([key,name]){
 if(key==='search')return searchJump();
 const portalOnly=/^(community|locker)(\/|$)|^schedule\/weekend$/.test(key);
 const path=portalOnly&&!window.WKPortal?'portal.html':'';
 const active=!path&&((location.hash||'#home')==='#'+key||key==='layout'&&route==='layout'||key==='studio'&&route==='studio');
 return `<a href="${path}#${key}"${active?' aria-current="page"':''}>${name}</a>`
}
function foot(){
 return `<footer class="companyFoot" aria-label="더위클리 사이트맵과 회사 정보">
 <div class="wrap">
 <div class="ftTitle"><h2>전체 사이트맵</h2><span aria-hidden="true"></span><button class="ftTop" type="button" data-act="footTop">맨 위로<span aria-hidden="true">↑</span></button></div>
 <nav id="footLinks" aria-label="하단 전체 메뉴">${footerGroups.map(([title,family,entries],i)=>`<section class="ftList" style="--mark:${tones[family]}"><h3><b aria-hidden="true">0${i+1}</b>${title}</h3>${entries.map(footerLink).join('')}</section>`).join('')}</nav>
 <div class="ftDetails">
  <div class="ftBrand">
   <a class="ftLogo" href="#home" aria-label="더위클리 홈"><img src="assets/the-weekly.png" alt="THE WEEKLY"><span>비교부터 선택, 실행까지 이어지는 기획 중심 팝업 플랫폼</span></a>
   <div><b>COMPANY INFO</b><strong>더위클리 컴퍼니 주식회사</strong></div>
  </div>
  <div class="ftFacts">
   <div><span>제호 더위클리 WKLY</span><span>인터넷신문 서울 아56908</span><span>등록·발행 2026.11.30</span><span>대표자·발행인·편집인·청소년보호책임자 박기호</span></div>
   <div><span>서울 마포구 양화로 50, 4층 402호</span><span>사업자등록번호 218-87-03900</span><span>호스팅 아임웹</span></div>
   <div class="ftPolicy"><a href="tel:07042702450">070-4270-2450</a><a href="mailto:info@thewklyn.com">info@thewklyn.com</a>${go('policy/privacy','개인정보처리방침')}${go('policy/youth','청소년보호정책')}</div>
   <small>© THE WKLY COMPANY</small>
  </div>
 </div>
 </div>
 </footer>`
}
function footTop(){
 const el=document.querySelector('#head .brand,#head a[href="#home"]');
 window.scrollTo({top:0,behavior:'instant'});el?.focus({preventScroll:true})
}
function cta(){
 let dest='inquiry',headline='팝업 기획·공간 프로젝트 문의',copy='공간 선정부터 디자인, 시공, 운영까지 필요한 단계부터 시작하세요.',action='문의하기';
 if(window.WKPortal){
   if(route==='compare'){
     dest='inquiry/space';headline='선택한 공간의 대관 조건이 궁금하세요?';
     copy='비교한 공간 '+selectedSpace.size+'곳의 이름을 상담 내용에 담아드립니다.';action='대관 상담'
   }else if(route==='project'){
     dest='inquiry/project';headline='우리 브랜드도 팝업을 준비한다면?';
     copy='생각해 둔 공간이나 일정이 있다면 기획팀과 상의해 보세요.';action='프로젝트 상담'
   }else return ''
 }
 return go(dest,`${sticker('inquiry')}<div><h2>${headline}</h2><p>${copy}</p></div><strong>${action} ${arrow}</strong>`,'cta')
}

const grid=(d,cols=4,style='')=>d.length?`<div class="grid" style="--cols:${cols}">${d.map(x=>card(x,style)).join('')}</div>`:`<div class="none">이 조건에 맞는 시안 사례가 없습니다. ${btn('reset','전체 보기','btn')}</div>`;
const rank=(arr,pick=false)=>`<div class="list">${arr.map((d,i)=>{const inside=`<b>${num(i+1)}</b><span><small>${esc(label(d))}</small><strong>${esc(d.title)}</strong></span>${pick?'':bubble}`;return pick?btn('pick:'+d.id,inside,focusId===d.id?'selected':'',`aria-pressed="${focusId===d.id}"`):go(d.id,inside)}).join('')}</div>`;
const filters=(arr,val,act='filter')=>`<div class="filters">${arr.map(x=>btn(act+':'+x,x,val===x?'on':'',`aria-pressed="${val===x}"`)).join('')}</div>`;
const steppers=(action='slide')=>`<div class="step">${btn(action+':-1',icon('arr'),'', 'aria-label="이전"')+btn(action+':1',icon('arr'),'','aria-label="다음"')}</div>`;
const series=(arr,i,n)=>Array.from({length:n},(_,k)=>arr[(i+k+arr.length*10000)%arr.length]);
const areas=['성수','홍대','여의도','잠실','기타'],current=d=>d.from<=20&&d.to>=20;
function inArea(a,all=false){return group('schedule').filter(d=>(a==='기타'?['용산','기타'].includes(d.area):d.area===a)&&(all||current(d)))}
function stepHome(next){
 if(route!=='home'||!document.querySelector('#main .pink .mapbox'))return;
 WklyMap.destroy();area=next;
 const panel=document.querySelector('#main .pink');panel.innerHTML=mapView(false);WklyMap.mount(area,month)
}
function mapView(big=false){
 const count=WklyMap.count(null,month),nums=areas.map(k=>WklyMap.count(k,month));
 const header='<i class="geoTrend" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16l5-5 4 4 7-7"/></svg></i>';
 const place=areas.map((a,i)=>btn('area:'+a,a+' <b>'+nums[i]+'</b>',a===area?'on':'','aria-label="'+a+' '+nums[i]+'곳" aria-pressed="'+(a===area)+'"')).join('');
 return `<div class="mapbox ${big?'largeMap':''}" style="${WklyMap.theme(area)}"><div class="flex"><div class="citytitle">${header}<h3>${month?'이달의 팝업':'팝업 현황'}</h3></div><div class="tog">${btn('today','오늘',month?'':'on')+btn('month','이번 달',month?'on':'')}</div></div><div class="diagram"><div class="regions">${place}</div>${WklyMap.markup(area,month,big)}</div><div class="mapText"><strong>${month?'이달의 팝업':'오늘 진행 중인 팝업'}<br><small>${month?'12월 위치 확인 기준':'12.20 기준'}</small></strong><span>${count}<small>곳</small></span></div></div>`
}
function homeSearchTitle(){
 return `<div class="intro homeAiTitle" id="homeAI"><div><h2 id="aiTitle">팝업스토어 <mark>AI 검색</mark></h2><p>지역, 날짜, 공간, 아이템을 한 번에 찾아보세요.</p></div>${searchArtwork()}</div>`
}
let focusSearchOnHome=false;
function jumpToSearch(){
 if(modal.open)modal.close();
 if(route==='home'){HomeSearch.focusInput();return}
 rememberList();focusSearchOnHome=true;location.hash='home';
}
function homeA(){const d=inArea(area,month)[0],p=byId.v0;
return `<section class="duo"><div class="leadA panel"><div class="news"><span>●　12.20<em class="asOf"> 기준</em> · 진행 55곳</span>${go('s5','<b>오늘 마감</b><span>사르르 크리스마스<i> · 틸테이블 성수</i></span>↗','todayPick')+go('subscribe','구독하기')+btn('menu',icon('plus'),'', 'aria-label="바로가기"')}</div><div class="mast"><h1>모든 팝업의<br><span>시작과 연결</span></h1><svg class="motion" viewBox="0 0 212 180" fill="none" aria-hidden="true" stroke="black" stroke-width="3.6" stroke-linecap="round"><path d="M42 28L31 16M37 41L19 39M51 21L47 5M174 127L193 134M168 138L180 153M159 144L161 162"/><path d="M10 148Q27 164 47 139M47 139L35 140M47 139L48 152"/></svg>${go('schedule',`<span>지금<strong>55곳</strong>진행 중</span>`,'burst')}</div>${homeSearchTitle()+HomeSearch.input()}</div>${HomeSearch.section()}<aside class="panel pink">${mapView()}</aside></section>
<section class="trio"><div class="panel local">${sectionHead('지금 진행 중','schedule','지역을 고르면 대표 팝업이 바뀝니다.')}${['홍대','성수','잠실','기타','여의도'].map((a,i)=>btn('area:'+a,`<i style="background:${['#ff4db9','#5854ff','#ff6335','#E2FF19','#43ac58'][i]}"></i>${a}<small>${WklyMap.count(a,month)}곳</small>`,'region '+(area===a?'on':''))).join('')}${go(d.id,photo(d)+`<div><h3>${d.title}</h3><p>${d.period}</p><small>${d.place}</small></div>`,'mini')}</div>
<div class="panel coverStory">${go(p.id,photo(p,1)+`<b>${sticker('interview')}기획 인터뷰 ↗</b><h3>${p.title}</h3>`)}</div><div class="column">${go('i0',photo(byId.i0)+'<b>WKLY SNAP</b><h3>거울에 담은 데이지 정원 ↗</h3>','panel reels')+go('s5','<span class="tag">오늘 마감</span><h3>사르르 크리스마스<br>틸테이블 성수 ↗</h3><small>12.20까지</small>','panel ending')}</div></section>
<section class="panel now"><div>${sticker('schedule')}<h2>POP-UP NOW</h2><h3>이번 주 어디로 갈까요?</h3><p>날짜와 장소를 확인하고, 가 볼 팝업을 보드에 담아보세요.</p>${steppers()}${link('schedule','일정 전체 보기','dark')}</div>${grid(series(group('schedule'),slide,4))}</section>
<section class="panel">${sectionHead('기획 인터뷰','interview','브랜드 담당자에게 듣는 팝업 기획 이야기')+grid(keys('v0 v2 v3 v1'),4,'overlay')}</section>
<section class="panel">${sectionHead('팝업 아이템','items','팝업을 이루는 여덟 가지 구성')+grid(group('items').slice(0,8),4,'overlay')}</section>
<div class="split"><section class="panel">${sectionHead('팝업 공간 소개','space','위치와 층별 조건으로 비교')+grid(group('space').filter(v=>v.area===placeArea).slice(0,2),2,'overlay')+filters(unique(group('space').map(v=>v.area)),placeArea,'place')}</section><section class="panel">${sectionHead('마케팅 트렌드','trend','브랜드가 주목하는 흐름')+rank(group('trend').slice(0,5))}</section></div>
${labStrip()}<section class="panel">${sectionHead('팝업 프로젝트','project','공간을 채운 아이디어와 현장 기록')+grid(group('project').slice(0,4),2,'wide')}</section>
<section class="panel">${sectionHead('실행 크루','crew','팝업 현장을 함께 만드는 사람들')+grid(group('crew'))}</section>
<section class="panel">${sectionHead('THE WEEKLY HOT 7','guide','이번 주 에디터가 고른 장면들')+rank(keys('s17 v9 i16 l25 t0 j26 v3'))}</section>
<section class="panel">${sectorBlock()}</section>${cta()}`}
function sectorBlock(){let a=group('schedule');return sectionHead('업종별로 보기','schedule')+filters(['전체',...unique(a.map(x=>x.cat))],sector,'sector')+grid(a.filter(d=>sector==='전체'||d.cat===sector).slice(0,4))}
const groups={
schedule:['이번 주 끝나는 팝업부터 챙기고, 지역별로 동선을 짜 보세요.','오늘 마감','지역별로 보기','지도로 보기','곧 끝나는 팝업','이번 주 팝업','지도 보기','map','s5 s17 s7 s9 s10'],
items:['구성과 스타일을 골라 담으면, 나만의 팝업 기획이 시작돼요.','구성 고르기','스타일 둘러보기','기획 보드로','주목할 아이템 5개','팝업의 디테일','기획 보드','board','i34 i0 i16 i44 i1'],
space:['성수에서 우리 브랜드에 맞는 팝업 공간은 어디일까요?','공간 둘러보기','지역과 면적','대관 비교','이번 달 추천 공간','팝업 공간 대관','성수 대관 비교','compare','l25 l24 l26 l4 l28'],
trend:['트렌드로 흐름을 잡고, 기획자의 시선으로 현장을 읽어보세요.','이번 주 흐름','주제별로 읽기','기획자의 시선','이번 달 추천 글','마케팅 트렌드','기획자 인터뷰','interview','t18 t0 t1 t5 t6'],
interview:['팝업을 만든 사람에게 기획의 시작과 현장의 선택을 묻습니다.','추천 인터뷰','업종으로 고르기','리포트 받기','기획자의 시선','기획자의 시선','27인 리포트','report','v0 v1 v9 v3 v2'],
project:['우리 브랜드에 맞는 크루를 실제 현장 기록에서 찾아보세요.','현장 기록 보기','프로젝트 찾기','크루 찾기','이번 달 추천 프로젝트','만든 사람들','실행 크루','crew','j26 j67 j59 j13 j14'],
crew:['함께 일할 사람을 찾고, 필요한 범위를 기획서에 적어보세요.','현장 파트너','분야 선택','함께 문의하기','현장 크루 추천','실행 크루','상담 신청','contact','p0 p1 p4 p5']};
function boardbar(){return go('board',`<b>${sticker('items')}기획 보드　${saved.length}</b><div class="miniShots">${chosen().slice(-3).reverse().map(d=>photo(d,cover(d))).join('')}</div><span>${saved.length?esc(chosen().map(d=>d.title).join(' · ')):'사례의 + 버튼을 눌러 담아보세요.'}</span><strong>열기 →</strong>`,'boardbar')}
function pageHeading(k,title,copy='',act='',dest=''){
return `<div class="heading"><div><em>${sticker(k)} WKLY　/　${en[k]||'SERVICE'}</em><h1>${title}</h1>${copy?`<p>${copy}</p>`:''}</div>${dest?link(dest,act,'dark'):''}</div>`}
const areaValue=d=>areaMetric?(d.size*3.305785).toLocaleString('ko-KR',{maximumFractionDigits:1})+'㎡':d.size+'평';
const sizeText=d=>d.size?areaValue(d):'별도 확인';
function directory(k){
let list=group(k),tags=unique(list.map(d=>d.cat)),caps={items:'팝업을 이루는 8가지 구성',schedule:'팝업 일정',trend:'전체 글',project:'프로젝트 아카이브',space:'공간 찾기',crew:'분야별 파트너',interview:'전체 인터뷰'};
const isS=k==='schedule',isL=k==='space';
if(isS)tags=unique(list.map(x=>x.area));
const filtered=list.filter(d=>(!filter||filter==='전체'||(isS?d.area:d.cat)===filter)&&(!isS||byDay(d))&&(!isL||!sizeFilter||d.size>0&&(sizeFilter===1?d.size<=30:sizeFilter===2?d.size>30&&d.size<=80:d.size>80)));
const days=`<div class="calendar"><div><b>2026.12</b>${btn('day:0','전체 날짜',!dates&&!quick?'on':'')}</div>${[18,19,20,21,22,23,24,25,26,27,28,29,30,31].map(x=>btn('day:'+x,'<small>'+'일월화수목금토'[(x-20+7)%7]+'</small>'+x,dates===x||quick==='today'&&x===20||quick==='end'&&x===20||quick==='sat'&&x>25&&x<28?'on':'')).join('')}</div>`;
let mid='';
if(isS)mid=`<section>${sectionHead('새로 올라온 팝업','map')+grid(keys('s2 s3 s11 s4'))}</section>`;
if(k==='trend')mid=`<section class="twoCards">${go('t12',photo(byId.t12)+'<h2>월간 트렌드 리포트 ↗</h2>')+go('interview',photo(byId.v0,1)+'<h2>기획자의 시선 ↗</h2>')}</section>`;
if(k==='project')mid=`<section>${sectionHead('팝업 실행 크루','crew')+grid(group('crew'))}</section>`;
if(isL)mid=`<section class="venueIntro"><div><em>SEONGSU　/　SPACE GUIDE</em><h2>첫 팝업이라면, 성수 1층부터</h2><p>쇼윈도가 있는 두 공간과 실내외를 함께 쓰는 복합 공간의 조건을 비교합니다.</p>${link('compare','성수 공간 비교','dark')}</div>${grid(keys('l25 l15 l24'),3)}</section>`;

const catalog=`<section id="catalog">${sectionHead(caps[k],isS?'map':isL?'compare':'',isS?'2026년 12월 · 시안에 수록한 일정만 표시합니다.':isL?'면적은 표시된 기준 층 또는 구간을 따릅니다.':'') }
${isS?rush()+days:''}${filters(['전체',...tags],filter||'전체')}
${isL?`<div class="choice">${unitSwitch()}${(areaMetric?['모든 면적','약 99㎡ 이하','약 99–264㎡','약 264㎡ 초과']:['모든 면적','30평 이하','30평 초과–80평','80평 초과']).map((x,i)=>btn('size:'+i,x,sizeFilter===i?'on':'')).join('')}</div>`:''}
<div class="resultline"><strong>${filtered.length}건</strong>${btn('reset','선택 초기화 ↺')}</div>${grid(filtered,k==='crew'?2:4,k==='crew'?'wide':'')}</section>`;
let extra=isS?`<section class="twoCards">${go('s5',photo(byId.s5)+'<h2>방문 특전과 체험 ↗</h2>')+go('s21',photo(byId.s21)+'<h2>서울의 겨울 축제 ↗</h2>')}</section><section class="split maprow">${mapView(true)}<div>${sectionHead('지역별 팝업','map')+rank(inArea(area,month))}</div></section>`:
k==='items'?`<section class="panel">${sectionHead('사례, 이렇게 골라보세요','board','방문자가 처음 보는 외관, 참여하는 공간, 집으로 가져갈 물건을 하나씩 선택해 보세요.')+grid(keys('i44 i3 i1'),3)}</section>`:k==='interview'?`<section class="banner"><h2>팝업 기획자 27인 인터뷰</h2>${link('report','리포트 받기')}</section>`:
k==='project'?`<section class="panel">${sectionHead('과제와 해법','plan')+rank(keys('j26 j67 j13'))}</section>`:k==='trend'?`<section>${sectionHead('함께 읽기','interview')+grid(group('interview').slice(0,4))}</section>`:'';
return showcase(k)+(k==='space'?modelPlaces():k==='items'?labStrip():'')+(mid+catalog)+extra+cta()}
function details(d){
let k=type(d),sch=k==='schedule',space=k==='space',v=k==='interview',art=v||k==='trend',item=k==='items',team=k==='crew';
let notes={schedule:['방문 전 확인','운영 시간과 현장 대기 방식은 바뀔 수 있습니다. 방문 전에 주최 측의 최신 공지를 확인해 주세요.'],space:['공간을 보러 가기 전','전용 면적과 공용부를 구분하고 설치 가능 시간, 전력, 외부 사인 부착과 철거 조건을 운영자에게 확인하세요.'],items:['기획 보드 활용법','이 장면을 담고 다른 팝업에서 같은 역할을 하는 집기와 비교해 보세요. 필요한 크기와 개수는 현장 치수를 확인한 뒤 결정합니다.'],project:['다음 현장에 적용하기','닮은 사례를 기획 보드에 담고 브랜드명과 예정 장소를 적어 보세요. 상담 화면에서 참조할 현장을 한 번에 확인할 수 있습니다.'],crew:['함께 준비할 자료','현장 사진이나 평면도, 설치와 철수 일정, 원하는 작업 범위를 정리해 주세요. 필요한 인력과 장비를 검토할 때 도움이 됩니다.']};
const [s,b]=notes[k]||[v?'기획 포인트':'현장에서 써볼 질문',d.body];let info=sch?[['일정',d.period],['운영',d.time],['장소',d.place],['주소',d.address]]:space?[['위치',d.address],['기준',d.floor],['면적',sizeText(d)]]:[['분류',d.cat],...(d.brand?[['브랜드',d.brand]]:[]),['기록','더위클리 에디터']];
let imgs=art&&v?[...d.photos.keys()].slice(1):[...d.photos.keys()];if(team)imgs=[0];
const idx=imgs[photoNo%imgs.length];let others=group(k).filter(x=>x!==d).sort((a,b)=>Number(b.cat===d.cat)-Number(a.cat===d.cat)).slice(0,3);
return `<div class="crumb">${go('home','WKLY')} / ${go(k,labels[k])} / <b>${d.cat}</b></div><article class="detail ${art?'article':''}">
<div class="detailTop"><div class="deck ${sch?'poster':''}">${photo(d,idx)}${imgs.length>1?`<div class="slidecount">${num(imgs.indexOf(idx)+1)} / ${num(imgs.length)}${steppers('photo')}</div>`:''}</div>
<div class="detailInfo"><div><em>${sticker(k)} ${en[k]}　/　${d.cat} ${space?unitSwitch():sch?`<b>${moment(d)}</b>`:''}</em><h1>${d.title}</h1><p>${d.desc}</p></div><dl>${info.map(([a,b])=>`<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
<div class="actions">${openFromDetail(d)}${savedbtn(d,true)}${sch?link('map/'+(areas.includes(d.area)?d.area:'기타')+(current(d)?'':'/month'),'주변 팝업','dark'):art?link('report','리포트 보기','dark'):space?link('compare/'+d.id,'공간 비교','dark'):link('contact/'+d.id,team?'크루 문의':'비슷한 사례 문의','dark')}</div></div></div>
<div class="read"><aside><em>${v?'INTERVIEW NOTES':art?'WKLY READS':'FIELD NOTES'}</em><p>${v?'인터뷰 요약':art?'에디터 노트':labels[k]}</p></aside><div><h2>${d.sub||s}</h2><p>${d.body||b}</p>${imgs.length>1?`<figure>${photo(d,imgs[1])}<figcaption>${d.title}　·　${labels[k]}</figcaption></figure>`:''}
 ${d.sub&&!art?`<h3>${s}</h3><p>${b}</p>`:''}${item?`<div class="note"><b>기획 메모</b><p>이 장면에서 가져오고 싶은 부분을 기획서의 메모에 남겨 보세요.</p>${link('plan','기획서 쓰기')}</div>`:''}
${space?link('contact/'+d.id,'이 공간 문의하기','dark'):''}
<div class="credit">${esc(d.credit||'자료 · 더위클리 '+labels[k])}　<a target="_blank" rel="noopener" href="${d.url}">원문에서 확인 ↗</a></div></div></div></article>
<section>${sectionHead(sch?'다른 팝업 일정':'함께 볼 만한 사례',k)+grid(others,3)}</section>${cta()}`}
function board(){
return pageHeading('board','내 기획 보드','다시 볼 팝업과 공간, 참고할 장면을 한곳에서 정리하세요.','기획실로 이어가기','studio')+`<div class="boardBar"><strong>담은 사례　${saved.length}</strong>${saved.length?btn('clear','모두 비우기'):btn('sample','예시 3개 담아보기 ＋','btn')}</div>${saved.length?grid(chosen(),3):`<div class="empty"><b>＋</b><h2>첫 장면을 골라보세요.</h2><p>사진의 +를 누르면 이 보드에 모입니다.</p>${link('items','아이템 찾기','dark')}</div>`}<section>${sectionHead('함께 담기 좋은 사례','items')+grid(keys('i0 i44 l25 j26 v0 i34 l15 i1').filter(d=>!saved.includes(d.id)).slice(0,4))}</section>${cta()}`}
function compare(){let list=Array.from(selectedSpace).map(id=>byId[id]);return pageHeading('compare','대관 공간 비교','성수 추천 후보와 다른 지역 공간을 최대 세 곳까지 나란히 비교해 보세요.','공간 더 찾기','space')+`<div class="filters">${unitSwitch()}${group('space').map(d=>btn('compare:'+d.id,d.title,selectedSpace.has(d.id)?'on':'')).join('')}</div><div class="comparison">${list.map(d=>`<article>${go(d.id,photo(d)+`<h2>${d.title} ↗</h2>`)}<dl><div><dt>지역</dt><dd>${d.area}</dd></div><div><dt>면적</dt><dd>${sizeText(d)}</dd></div><div><dt>구간</dt><dd>${d.floor}</dd></div><div><dt>주소</dt><dd>${d.address}</dd></div></dl><p>${d.desc}</p><div class="actions">${savedbtn(d,true)+(window.WKPortal?link(d.id,'공간 상세','dark'):link('contact/'+d.id,'문의','dark'))}</div></article>`).join('')}</div><p class="fine">표시 면적은 각 공간의 대표 구간 기준입니다. 대관료와 예약 가능 여부는 운영자 확인이 필요합니다.</p>${cta()}`}
function mapPage(){return pageHeading('map','팝업 지도','지역을 고른 후 방문할 팝업의 실제 주소를 확인하세요.','전체 일정','schedule')+`<section class="split maprow">${mapView(true)}<div>${sectionHead(area+' · 수록 일정')+rank(inArea(area,month))}</div></section><p class="fine">이름 옆의 +숫자는 같은 구역의 다른 팝업 수입니다. 핀을 누르면 함께 볼 수 있습니다.</p><section>${sectorBlock()}</section>`}

// A contextual inquiry starts a local selection without overwriting the planning brief.
let inquirySelection=null;
const inquiryServices=()=>inquirySelection??plan.services??[];
function inquiryMessage(){
 const current=byId[param]?byId[param].title+' 관련 상담을 요청합니다.':plan.memo||'';
 if(route!=='inquiry'||param!=='space')return current;
 return ['비교한 공간의 대관료와 예약 가능 일정을 문의합니다.',[...selectedSpace].map(k=>byId[k]?.title).filter(Boolean).join(' / '),current].filter(Boolean).join('\n')
}
const services=['팝업 일정 등록','인터뷰·공간 분석 기사','공간 추천·대관','기획·디자인·시공','마케팅·광고','실행 크루 연결'];
const field=(name,label,placeholder='',type='text',required=false)=>`<label>${label}${required?' *':''}<input name="${name}" type="${type}" placeholder="${placeholder}" value="${esc(plan[name])}" ${required?'required':''}></label>`;
function formPage(k){
let inquiry=k==='contact',report=k==='report';let text=report?'팝업 기획자 27인<br>인터뷰 리포트':inquiry?'상담 신청':'더위클리 구독하기';
let copy=report?'기획자들이 말한 성과 지표, 예산에 따른 목표, 공간과 파트너 선택 기준을 22쪽에 담았습니다.':inquiry?'필요한 서비스와 참고 사례를 확인하고 연락받을 곳을 남겨 주세요.':'새로운 팝업 일정과 현장 인터뷰를 이메일로 받아보세요.';
return `<div class="formlayout subscribe"><div class="statement"><em>${sticker(k)} WKLY　/　${en[k]}</em><h1>${text}</h1><p>${copy}</p>${inquiry?'':report?`<div class="book"><strong>27</strong><b>POP-UP<br>PLANNERS</b><small>WKLY INTERVIEWS　/　22P</small></div>`:daisy}</div>
<form data-form="${k}"><h2>${report?'리포트 신청':inquiry?'담당자 정보':'이메일로 구독'}</h2><p class="notice">디자인 시안입니다. 예시 정보만 입력해 주세요. 실제 전송이나 신청은 이루어지지 않습니다.</p>
${inquiry?field('company','회사 또는 브랜드명','예시 브랜드','text',true)+field('name','담당자','예시 담당자','text',true):report?field('company','브랜드명 (선택)','브랜드명'):''}
${report||inquiry?field('tel','연락처','010-0000-0000','tel',true):''}${field('email','이메일','hello@example.com','email',true)}
${report?'<label>리포트 활용 목적 *<select name="use" required><option value="">선택해 주세요</option><option>기획안 작성</option><option>시장 조사</option><option>공간 및 파트너 선정</option><option>기타</option></select></label><label>소속 *<select name="type" required><option value="">선택해 주세요</option><option>브랜드</option><option>대행사</option><option>공간·몰</option><option>학생·연구</option><option>기타</option></select></label>':''}
${inquiry?`<label>문의 내용 *<textarea required name="message" placeholder="궁금한 점과 희망 일정을 적어주세요.">${esc(inquiryMessage())}</textarea></label>`:''}
<label class="consent"><input type="checkbox" required>개인정보 수집·이용 동의 (시안)</label>${report?'<label class="consent"><input type="checkbox">뉴스레터와 새 리포트 알림 받기 (선택)</label>':''}<button class="btn dark">${report?'리포트 신청':inquiry?'상담 신청':'구독 신청'} 화면 확인 →</button></form></div>`}
function complete(){return `<section class="finished"><b>✓</b><em>WKLY　/　PREVIEW</em><h1>${param==='report'?'리포트':param==='subscribe'?'구독':'상담'} 신청 완료 화면</h1><p>시안 확인이 끝났습니다. 입력 내용은 전송하지 않았습니다.</p>${param==='report'?'<a class="btn dark" href="https://www.thewklyn.com/report" target="_blank" rel="noopener">공식 리포트 페이지 ↗</a>':link('board','보드 보기','dark')}${link('home','홈으로')}</section>`}
function policy(){return pageHeading('policy','이용 안내','운영 정책은 더위클리의 공식 고지에서 확인하세요.')+`<section class="policies"><h2>개인정보처리방침</h2><p>시안의 신청 양식은 서버에 연결하지 않았습니다. 기획 보드의 사례 번호는 이 브라우저에 저장합니다. 기획서는 저장 버튼을 누른 경우에만 이 기기에 보관되며, 브라우저 사이트 데이터에서 삭제할 수 있습니다.</p><a class="btn" href="https://www.thewklyn.com/" target="_blank" rel="noopener">공식 홈페이지 하단의 정책 보기 ↗</a><h2>청소년보호정책</h2><p>청소년보호책임자 박기호　·　문의 070-4270-2450　·　info@thewklyn.com</p></section>`}
function draw(scroll=false){
WklyMap.destroy();stopDrawing();WKVisitor.stop();
const d=byId[route],article=route==='post'?WK_ARCHIVE.find(x=>x.id===param):null;page=article?article.k:d?type(d):route;
document.title='[시험판] '+edition+' · '+(article?.title||d?.title||labels[page]||'홈')+' — WKLY';
document.body.setAttribute('style',token(page));
const view=window.WKPortal?.view(route)??(article?archiveDetail(article):d?details(d):groups[route]?directory(route):({home:homeA,maison:()=>floorGuide("maison"),den:()=>floorGuide("den"),board,compare,map:mapPage,studio:WKVisitor.view,layout,estimate:WKQuote.page,plan:planner,contact:helpPage,report:()=>formPage('report'),subscribe:()=>formPage('subscribe'),complete,policy,inquiry:helpPage,guide:()=>pageHeading('guide','WEEKLY HOT 7','시안 추천 사례')+grid(keys('s17 v9 i16 l25 t0 j26 v3'))}[route]||homeA)());
root.innerHTML=head()+`<main class="wrap ${page}" id="main">${view}</main>`+foot();
window.WKPortal?.mount({route,page,d,article});decorateMast();applyFeed();WKEntry.mount({route,page,d,article});WklyMap.mount(area,month);if(route==="layout")mountDrawing();if(route==="studio")WKVisitor.mount();
if(scroll)window.scrollTo({top:0,behavior:'instant'});
}
// Preserve a reader's list filters and scroll position on back/forward.
if('scrollRestoration' in history)history.scrollRestoration='manual';
function rememberList(){
 if(!['home','map','community','locker',...Object.keys(groups)].includes(route))return;
 const list={hash:location.hash,portal:window.WKPortal?.state(),quick,altShot,filter,focusId,dates,sizeFilter,month,slide,sector,area,placeArea,search:route==="home"?HomeSearch.state():undefined,y:window.scrollY};
 try{history.replaceState({list},'')}catch{}
}
function navigate(){
 if(modal.open)modal.close();
 // 기존 공유 주소만 수용한다. 검색 중에는 URL이나 페이지를 변경하지 않는다.
 const legacy=location.hash.match(/^#(?:search|home\/ai)(?:\/(.*))?$/);
 let initial='';
 if(legacy){
   try{initial=decodeURIComponent(legacy[1]||'').trim()}catch{initial=legacy[1]||''}
   history.replaceState(null,'','#home');
 }
[route,param='']=location.hash.slice(1).split('/');route=route||'home';if(route==='studio'&&param){let target=fiction.findIndex(x=>x.key===param);if(target>=0)sceneId=target;reading=0}quick='';altShot=false;filter='';photoNo=0;focusId='';dates=0;sizeFilter=0;month=false;slide=0;tab='전체';sector='전체';area='성수';HomeSearch.restore();
if(route==='map'&&location.hash.endsWith('/month'))month=true;
if(route==='map'&&param)area=areas.includes(decodeURIComponent(param))?decodeURIComponent(param):'기타';
if(route==='compare'&&typeSafe(param)==='space'&&!selectedSpace.has(param)){let x=[...selectedSpace];if(x.length>=3)selectedSpace.delete(x.at(-1));selectedSpace.add(param)}
const withService=route==='inquiry'?({listing:0,space:2,project:3,ad:4})[param]:undefined;
inquirySelection=Number.isInteger(withService)?[services[withService]]:null;
const back=history.state?.list;
window.WKPortal?.enter(route,back?.hash===location.hash?back.portal:null);
if(back&&back.hash===location.hash){
({quick,altShot,filter,focusId,dates,sizeFilter,month,slide,sector,area,placeArea}=back);
if(route==='home'&&back.search)HomeSearch.restore(back.search);
draw();window.scrollTo(0,back.y);
}else{draw(true);if(route==='home'&&(legacy||focusSearchOnHome)){
 focusSearchOnHome=false;
 if(initial)HomeSearch.run(initial);else HomeSearch.focusInput();
}
if(route==='home'&&param==='sitemap')requestAnimationFrame(()=>document.querySelector('.companyFoot')?.scrollIntoView({block:'start'}));
if(route==='policy'&&param==='youth')document.querySelector('.policies h2:last-of-type')?.scrollIntoView({block:'start'})}}
function typeSafe(id){return byId[id]&&type(byId[id])}
let timer;
function toast(msg){let t=document.querySelector('#toast');t.textContent=msg;t.classList.add('up');clearTimeout(timer);timer=setTimeout(()=>t.classList.remove('up'),2000)}
function showModal(content){modal.innerHTML=`<div class="modalbar">${logo}${btn('close',icon('close',26),'','aria-label="닫기"')}</div>${content}`;modal.showModal()}
function persist(){try{localStorage.setItem('wkly-edition-cases',JSON.stringify(saved))}catch{}}
function syncPlan(form){const data=new FormData(form);plan={...Object.fromEntries(data),services:data.getAll('services')};let el=document.getElementById('paper');if(el)el.innerHTML=briefLab()}
document.addEventListener('input',e=>{if(e.target.form?.dataset.form==='plan')syncPlan(e.target.form)});
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target,k=f.dataset.form;
if(k==='search'){HomeSearch.run(f.elements.q.value)}
else if(k==='plan'){syncPlan(f);document.querySelector('#summary').scrollIntoView({block:'start'});toast('기획서 초안을 정리했습니다.')}
else location.hash='complete/'+k});
document.addEventListener('click',e=>{
let b=e.target.closest('[data-act]');if(!b){let anchor=e.target.closest('a');if(anchor){if(anchor.closest('.companyFoot')&&anchor.pathname===location.pathname&&anchor.hash&&anchor.hash===(location.hash||'#home')){e.preventDefault();footTop();return}if(anchor.hash&&anchor.hash!==location.hash)rememberList();if(modal.open)modal.close()}return}
let [a,v]=b.dataset.act.split(':');let wasY=window.scrollY;
if(a==='search'){e.preventDefault();jumpToSearch();return}
if(a==='collapseSearch'){HomeSearch.clear();return}
if(a==='hint'){HomeSearch.run(v);return}
if(a==='homeMore'){HomeSearch.more();return}
if(a==='homeKind'){HomeSearch.filter(v);return}
if(a==='footTop'){footTop();return}
if(a==='menu'){showModal(window.WKPortal?.menu()??labMenu());return}
if(labAction(a,v)!==false)return;
if(a==='lang'){showModal(`<h2>메뉴 표시 언어</h2><p>시안에서는 상단 메뉴의 언어만 전환합니다.</p><div class="actions">${btn('language:ko','한국어','btn')+btn('language:en','English','btn')}</div>`);return}
if(a==='language'){lang=v==='en';modal.close()}
if(a==='close'){modal.close();return}

if(a==='scroll'){document.getElementById(v)?.scrollIntoView({block:'start'});return}
if(a==='pick'){focusId=v;altShot=false;if(matchMedia('(max-width:760px)').matches){draw();document.querySelector('#heroPick').scrollIntoView();return}}
if(a==='swap')altShot=!altShot;
if(a==='units')areaMetric=v==='1';
if(a==='quick'){quick=v===quick?'':v;dates=0}
if(a==='closing'){quick='end';dates=0;filter='';draw();document.getElementById('catalog').scrollIntoView();return}

if(a==='pickStep'){let ids=keys(groups[route][8]).filter(Boolean).map(d=>d.id);focusId=ids[(ids.indexOf(focusId)+ids.length+Number(v))%ids.length]}
if(a==='hero')variant+=Number(v);
if(a==='slide')slide+=Number(v);
if(a==='photo')photoNo+=Number(v)+((typeSafe(route)==='interview'?byId[route].photos.length-1:byId[route].photos.length));
if(a==='size')sizeFilter=+v;
if(a==='filter')filter=v;
if(a==='tab'){tab=v;slide=0}
if(a==='sector')sector=v;if(a==='area'){area=v;WklyMap.pause()}if(a==='place')placeArea=v;
if(a==='day'){dates=+v;quick=''}
if(a==='today'||a==='month'){month=a==='month';WklyMap.pause()}
if(a==='reset'){quick='';filter='';dates=0;sizeFilter=0;}
if(a==='compare'){if(selectedSpace.has(v)){if(selectedSpace.size===1)return toast('비교할 공간을 하나 이상 남겨주세요.');selectedSpace.delete(v)}else{if(selectedSpace.size===3)return toast('선택된 공간 하나를 먼저 해제하세요.');selectedSpace.add(v)}}
if(a==='service'){let t=services[+v];const list=inquiryServices(),next=list.includes(t)?list.filter(i=>i!==t):[...list,t];if(inquirySelection!==null)inquirySelection=next;else plan.services=next;if(document.querySelector('#requestBrief')){document.querySelector('#requestBrief').innerHTML=summaryHelp();b.classList.toggle('active',inquiryServices().includes(t));b.setAttribute('aria-pressed',String(inquiryServices().includes(t)));b.querySelector('i').innerHTML=icon(inquiryServices().includes(t)?'close':'plus',16);return}}
if(a==='save'){const had=saved.includes(v);saved=had?saved.filter(i=>i!==v):[...saved,v];persist();toast(had?'보드에서 뺐습니다.':'기획 보드에 담았습니다.')}
if(a==='clear'){showModal('<h2>기획 보드를 비울까요?</h2><div class="actions">'+btn('clearNow','비우기','btn dark')+btn('close','취소','btn')+'</div>');return}
if(a==='clearNow'){modal.close();saved=[];persist()}
if(a==='sample'){saved=['i0','l25','j26'];persist()}
draw();window.scrollTo(0,wasY);if(e.detail===0)Array.from(document.querySelectorAll('button[data-act]')).find(x=>x.dataset.act===b.dataset.act)?.focus({preventScroll:true});
});
window.addEventListener('hashchange',navigate);
window.addEventListener('storage',e=>{if(e.key==='wkly-edition-cases'){saved=JSON.parse(e.newValue||'[]').filter(id=>byId[id]);if(!document.activeElement.closest('form'))draw()}});
document.documentElement.style.setProperty("--star","polygon("+star()+")");
navigate();

// Local planning worksheet. The optional prices are invented examples, never vendor data.
const WKQuote=(()=>{
 const fixture={sign:180000,desk:450000,island:250000,arch:580000,shelf:380000,rail:210000,photo:850000,info:550000,event:1100000};
 const fees=[
   ['rent','공간 대관','일',600000],['finish','바닥·벽체 시공','평',90000],
   ['design','기획·디자인','식',1200000],['ship','왕복 운송','식',350000],
   ['install','설치·철거','식',750000],['labor','현장 운영','인일',150000],
   ['etc','기타 비용','식',0]
 ];
 const nf=new Intl.NumberFormat('ko-KR'),num=n=>nf.format(n),won=n=>num(n)+'원';
 const limits={days:[1,365],people:[0,500],reserve:[0,100],tax:[0,100],budget:[0,999999999999]};
 const rule=k=>limits[k]||[0,9999999999];
 let book={};
 const snapshot=()=>structuredClone(book);
 function restore(data){book=structuredClone(data||{})}
 function settings(id){
   if(!book[id])book[id]={manual:{},demo:false,scope:'venue'};
   return book[id]
 }
 const demo=on=>{const s=settings(quoteInput().venue);s.demo=on;if(on)for(const [k,v] of Object.entries(s.manual))if(v===null)delete s.manual[k]};
 const durationText=()=>{
   const a=calculate();
   return a.s.manual.days!=null||(!plan.duration&&a.priced)?a.values.days+'일':plan.duration
 };
 function hasSaved(){try{return !!localStorage.getItem('wkly-floor-lab-20261220-1')}catch{return false}}
 const duration=t=>{
   const m=String(t||'').trim().match(/^(\d+)\s*(일|주|주일|주간|일간)$/);
   const d=m?+m[1]*(m[2].startsWith('주')?7:1):0;
   return d>0&&d<=365?d:7
 };
 function groupByItem(floors){
   const grouped=new Map();
   for(const f of floors)for(const item of f.rows){
     const {post,k,w,d,h,mat}=item;
     const id=['p',post,k,w,d,h,mat].join('-');
     if(!grouped.has(id))grouped.set(id,{...item,id,qty:0,distribution:{}});
     const row=grouped.get(id);row.qty++;row.distribution[f.label]=(row.distribution[f.label]||0)+1
   }
   return [...grouped.values()]
 }
 function calculate(input=quoteInput()){
   const s=settings(input.venue),m=s.manual;
   const floors=input.floors.filter(f=>f.id===input.current||(s.scope!=='floor'&&f.rows.length));
   const venue=floors.map(f=>f.label).join(' + '),area=floors.reduce((n,f)=>n+f.area,0);
   const values={days:m.days??duration(plan.duration),people:m.people??2,reserve:m.reserve??0,tax:m.tax??0,budget:m.budget??null};
   const {days,people,reserve,tax,budget}=values;
   const line=(id,name,qty,unit,test,category,extra={})=>{
     const own=Object.hasOwn(m,id),rate=own?m[id]:s.demo?test:null;
     const source=qty===0?'미사용':rate==null?'미입력':own?'입력':'예시';
     return {...extra,id,name,category,qty,unit,rate,source,amount:qty===0?0:rate==null?null:Math.round(qty*rate)}
   };
   const items=groupByItem(floors).map(v=>line(v.id,v.name,v.qty,'개',fixture[v.k],'제작',v));
   const costs=fees.map(([id,name,unit,test])=>line(id,name,({rent:days,finish:area,labor:days*people})[id]??1,unit,test,'공간·운영'));
   const all=items.concat(costs),sum=ls=>ls.reduce((n,l)=>n+(l.amount??0),0);
   const subtotal=sum(all),buffer=Math.round(subtotal*reserve/100),vat=Math.round((subtotal+buffer)*tax/100);
   const total=subtotal+buffer+vat,missing=all.filter(l=>l.source==='미입력'),sample=all.some(l=>l.source==='예시');
   const priced=all.some(l=>l.source==='예시'||l.source==='입력');
   const count=items.reduce((n,l)=>n+l.qty,0);
   const title=!priced?'단가 입력 전':missing.length?'입력 항목 소계':'예상 합계';
   const status=[sample?'예시 단가 포함':priced?'직접 입력':'단가 미입력',missing.length?missing.length+'항목 제외':'',tax?'부가세 '+tax+'% 적용':'부가세 별도'].filter(Boolean).join(' · ');
   return {s,venue,floors,area,values,items,costs,all,subtotal,buffer,vat,total,missing,sample,priced,count,title,status,
     product:sum(items),operations:sum(costs),gap:budget==null?null:budget-total}
 }
 const button=(id,title,extra='')=>`<button type="button" data-quote="${id}" class="qBtn ${extra}">${title}</button>`;
 function field(key,label,value,suffix){
   const [lo,hi]=rule(key);
   return `<label class="qField"><span>${label}</span><span><input type="text" inputmode="numeric" autocomplete="off" aria-label="${label}" data-amount="${key}" placeholder="${key==='budget'?'선택':'미입력'}" value="${value==null?'':num(value)}" title="${num(lo)}~${num(hi)} 사이 정수"><i>${suffix}</i></span></label>`
 }
 const details=l=>l.post?Object.entries(l.distribution).map(([k,n])=>k+' × '+n).join(' · '):'';
 const spec=l=>l.w+' × '+l.d+' × '+l.h+' mm · '+l.finish;
 const factor=(l,v)=>l.id==='labor'?v.people+'명 × '+v.days+'일':num(l.qty)+l.unit;
 function rateRow(l,v){
   const rev=l.post?`<a href="#post/${l.post}" title="${esc(l.title)}">${esc(l.name)} <small>#${l.post} ↗</small></a><small>${esc(spec(l))}</small><small>${esc(details(l))}</small>`:l.name;
   return `<div class="qRow" data-qrow="${l.id}"><div class="qName">${rev}</div><div class="qFactor">${factor(l,v)}</div>
   <div class="qRate">${field(l.id,esc(l.name)+(l.post?' '+l.post:'')+' 단가',l.rate,'원')}<em data-kind="${l.source}">${l.source}</em></div>
   <strong>${l.amount==null?'제외':won(l.amount)}</strong></div>`
 }
 function lines(a,title,list){
   return `<section class="qBox"><div class="qHead"><h2>${title}</h2>${title.includes('제작')?'<a href="#layout">도면 수정 ↗</a>':'<small>원 단위</small>'}</div>
   ${!list.length?`<div class="qEmpty">현재 도면에 집기가 없습니다. 공간과 운영비만 계산하거나 도면에 아이템을 놓아보세요. <a href="#layout">도면 열기 ↗</a></div>`:
     `<div class="qRow qLegend"><b>항목</b><b>수량</b><b>단가</b><b>금액</b></div>${list.map(l=>rateRow(l,a.values)).join('')}`}
   </section>`
 }
 function breakdown(a){
   return `<dl>${[['아이템 제작',a.product],['공간·운영',a.operations],['예비비 '+a.values.reserve+'%',a.buffer],['부가세 '+a.values.tax+'%',a.vat]].map(([k,n])=>'<div><dt>'+k+'</dt><dd>'+won(n)+'</dd></div>').join('')}</dl>`
 }
 function amount(a){return a.priced?won(a.total):'—'}
 function note(a){
   return (plan.duration&&!/^\d+\s*(일|주|주일|주간|일간)$/.test(plan.duration.trim())&&a.s.manual.days==null?'<p>기획서의 기간을 일수로 바꿀 수 없어 7일을 적용했습니다. 운영 기간을 확인하세요.</p>':'')+(a.sample?'<p><b>가상 단가</b> 계산 연습용 금액입니다. 실제 대관료와 제작비는 별도 확인이 필요합니다.</p>':'')+
   (a.missing.length?'<p><b>금액에서 제외</b> '+a.missing.map(l=>esc(l.name)+(l.post?' #'+l.post:'')).join(', ')+'</p>':'')+
   (!a.count?'<p>배치한 집기가 없어 제작비는 포함되지 않았습니다.</p>':'')
 }
 function compare(a){
   if(!a.priced||a.gap===null)return '';
   if(a.gap<0)return '<p class="qOver">목표 예산보다 '+won(-a.gap)+' 초과</p>';
   if(a.missing.length||!a.count)return '<p>빠진 항목을 더하기 전 예산 차액은 '+won(a.gap)+'입니다.</p>';
   return '<p class="qSafe">'+(a.gap?'예산 잔액 '+won(a.gap):'목표 예산과 일치합니다.')+'</p>'
 }
 function result(a){
   const pct=a.subtotal?Math.round(a.product/a.subtotal*100):0;
   return `<div class="qTotal"><b>${a.title}</b><strong>${amount(a)}</strong><span>${a.status}</span></div>
   <div class="qReceipt">${breakdown(a)}
   ${a.subtotal?`<div class="qSplit"><span style="width:${pct}%"></span></div><div class="qKeys"><span>제작 ${pct}%</span><span>공간·운영 ${100-pct}%</span></div>`:''}
   ${compare(a)}${note(a)}
   </div>`
 }
 function mini(a){
   return '<span>'+a.title+(a.sample?' · 예시':'')+'</span><strong>'+amount(a)+'</strong><b>내역 ↓</b>'
 }
 function page(){
   const a=calculate(),v=a.values;
   return `<section class="labHead"><div>${sticker('studio')}<h1>예상 견적 <small class="devTag">기획용</small></h1></div>${barLab(2)}</section>
   <div class="qSetup"><div><b>${esc(a.venue)}</b><span>${a.area}평　·　집기 ${a.count}개　·　${a.items.length}종</span></div>
    <div class="qActions">${!a.count&&!a.priced&&hasSaved()?btn('openEstimate','저장본 열기','qBtn'):''}${quoteInput().floors.length>1?`<select id="qScope" aria-label="견적에 포함할 층"><option value="venue">같은 공간의 층 합산</option><option value="floor" ${a.s.scope==='floor'?'selected':''}>현재 층만</option></select>`:''}
    ${!a.count?btn('examplePrice','예시 배치와 단가 적용','qBtn qDemo'):''}
    ${button('demo',a.s.demo?'예시 단가 끄기':'예시 단가 적용','qDemo')}</div></div>
   <button class="qMini" data-quote="jump" type="button">${mini(a)}</button>
   <div class="qGrid">
    <div class="qMain">
     <section class="qBox qConditions"><div class="qHead"><h2>01　운영 조건</h2><span>선택한 공간 기준</span></div>
     <div class="qNumbers">${field('days','운영 기간',v.days,'일')+field('people','운영 인원',v.people,'명')+field('budget','목표 예산',v.budget,'원')}</div>
     <p>대관료는 공간 전체의 하루 금액, 운영비는 1인당 하루 금액입니다. 시공 면적은 선택한 층의 합계입니다.</p>
     </section>
     ${lines(a,'02　아이템 제작',a.items)}
     ${lines(a,'03　공간·운영',a.costs)}
     <section class="qBox qConditions"><div class="qHead"><h2>04　추가 비용</h2><span>선택 입력</span></div>
     <div class="qNumbers qPair">${field('reserve','예비비',v.reserve,'%')+field('tax','부가세',v.tax,'%')}</div>
     <p>제작비와 공간·운영비를 합한 뒤 예비비를 더합니다. 부가세율을 입력하면 예비비를 포함한 금액에 적용합니다.</p></section>
     <details class="qDetails"><summary>견적 기준과 저장 범위</summary>
     <p>동일 게시물·규격·마감의 집기는 수량을 합칩니다. 규격이나 마감이 달라지면 별도 단가를 입력합니다. 예시 단가는 집기 유형별 가상 금액입니다.</p>
     <p>단가를 비우면 합계에서 빠집니다. 무료 또는 불필요한 항목은 0원을 입력하세요. 예시를 꺼도 직접 입력한 값은 유지됩니다. 운영 기간은 기본 7일이며 기획서에 일·주 단위 기간이 있으면 처음에 가져옵니다.</p>
     <p>한 공간의 대관료와 공통 비용은 한 번만 계산합니다. 다른 장소와 배치하지 않은 저장 아이템은 제외합니다. 층 범위가 달라지면 대관료도 확인하세요.</p>
     <p>브라우저 저장본 한 개에 도면과 단가를 함께 기록합니다. 외부 설계 프로그램과 주고받는 배치 파일에는 견적이 포함되지 않습니다.</p></details>
    </div>
    <aside class="qSide"><div class="qBox qBill"><div id="qResult" aria-live="polite">${result(a)}</div>
     <div class="qBillActions"><a href="#plan" class="qBtn qNext">기획서에서 확인하기 →</a>
     <div>${btn('saveLab','기기에 저장','qBtn')+button('csv','견적 CSV ↓')}</div>
     <a href="#inquiry">이 조건으로 문의하기 ↗</a></div></div>
     <p class="qDisclaimer">시안에서는 문의와 견적이 전송되지 않습니다.</p></aside>
   </div>`
 }


 function strip(){
   const a=calculate();
   return `<a class="qStrip" href="#estimate"><span>예상 견적　·　${a.count}개${a.priced?'　'+a.title+' '+amount(a):''}<small>${a.priced?a.status:'단가를 입력해 계산해 보세요.'}</small></span><b>견적 계산 ↗</b></a>`
 }
 function summary(short){
   const a=calculate();
   if(!a.priced)return '<div class="qSummary"><a href="#estimate">예상 견적 계산하기 ↗</a></div>';
   return `<div class="qSummary"><div class="qTitle"><b>예상 견적　·　${a.title}</b><strong>${amount(a)}</strong></div>
    <p>${esc(a.venue)} · ${a.area}평 · ${a.count}개 · 운영 ${a.values.days}일</p><p>${a.status}</p>
    ${!short?breakdown(a)+compare(a)+note(a):''}
    <a href="#estimate">견적 내역 확인·수정 ↗</a></div>`
 }
 function csv(){
   const a=calculate(),v=a.values;
   if(!a.priced){toast('단가를 먼저 입력하거나 예시 단가를 적용하세요.');return}
   const top=[['더위클리 기획용 예상 견적',a.status],['공간',a.venue],['면적(평)',a.area],['운영 기간(일)',v.days],['인원(명)',v.people],['목표 예산(원)',v.budget??'미정'],['수량은 배치 기준입니다. 확정 견적은 별도 확인이 필요합니다.']];
   if(!a.count)top.push(['집기 미배치 · 제작비 제외']);
   if(a.sample)top.push(['예시 단가는 실제 거래가와 무관한 가상 금액입니다.']);
   const data=[...top,[],['구분','항목','게시물 번호','규격·마감','층별 수량','수량','단위','단가(원)','금액(원)','단가 출처'],
     ...a.all.map(l=>[l.category,l.name,l.post||'',l.post?spec(l):'',details(l),l.qty,l.unit,l.rate??'',l.amount??'제외',l.source]),
     [],...[[ '기본 소계',a.subtotal],['예비비 '+v.reserve+'%',a.buffer],['부가세 '+v.tax+'%',a.vat],[a.title,a.total]].map(([k,n])=>[k,'','','','','','','',n])];
   const cell=x=>{let v=String(x);if(/^\s*[=+@-]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'};
   const url=URL.createObjectURL(new Blob(['\uFEFF',data.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download='WKLY-예상견적-'+a.floors.map(f=>f.id).join('-')+(a.sample?'-예시':'')+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),2500)
 }
 function refresh(){
   const a=calculate();
   document.querySelector('#qResult').innerHTML=result(a);
   document.querySelector('.qMini').innerHTML=mini(a);
   const rows=new Map(a.all.map(l=>[l.id,l]));
   for(const el of document.querySelectorAll('[data-qrow]')){
     const l=rows.get(el.dataset.qrow),em=el.querySelector('em');
     em.textContent=em.dataset.kind=l.source;
     el.querySelector('.qFactor').textContent=factor(l,a.values);
     el.querySelector('strong').textContent=l.amount==null?'제외':won(l.amount)
   }
 }
 function redraw(){const y=scrollY;draw();window.scrollTo(0,y)}
 document.addEventListener('click',e=>{
   const cmd=e.target.closest('[data-quote]')?.dataset.quote;
   if(cmd==='jump')document.querySelector('.qSide').scrollIntoView({block:'start'});
   if(cmd==='demo'){const a=calculate();demo(!a.s.demo);redraw()}
   if(cmd==='csv')csv()
 });
 document.addEventListener('change',e=>{
   if(e.target.id==='qScope'){settings(quoteInput().venue).scope=e.target.value;redraw()}
 });
 function currentValue(k){
   const a=calculate();
   return Object.hasOwn(a.values,k)?a.values[k]:a.all.find(v=>v.id===k)?.rate
 }
 document.addEventListener('focusin',e=>{
   const el=e.target;if(!el.dataset.amount)return;
   el.value=el.value.replaceAll(',','');el.select()
 });
 document.addEventListener('input',e=>{
   if(e.target.matches('[data-form="plan"] [name="duration"]')){delete settings(quoteInput().venue).manual.days;return}
   const el=e.target,k=el.dataset.amount;if(!k)return;
   const s=settings(quoteInput().venue),[min,max]=rule(k),raw=el.value.trim().replaceAll(',','');
   if(!/^\d*$/.test(raw)||+raw>max||+raw<min){
     el.setAttribute('aria-invalid','true');return
   }
   el.removeAttribute('aria-invalid');
   s.manual[k]=raw!==''?+raw:Object.hasOwn(limits,k)&&k!=='budget'?0:null;
   refresh()
 });
 document.addEventListener('focusout',e=>{
   const el=e.target,k=el.dataset.amount;if(!k)return;
   if(el.getAttribute('aria-invalid')==='true'){
     const [lo,hi]=rule(k);
     toast(num(lo)+'~'+num(hi)+' 사이의 정수만 반영합니다.');el.removeAttribute('aria-invalid')
   }
   const n=currentValue(k);el.value=n==null?'':num(n)
 });
 return {exampleUnit:k=>fixture[k],calculate,durationText,page,summary,strip,demo,snapshot,restore}
})();

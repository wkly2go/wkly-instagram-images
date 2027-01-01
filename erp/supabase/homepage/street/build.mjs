// 그림과 wk-street.css · wk-newyear.css 를 ../wk-street.js 한 파일로 묶음: node erp/supabase/homepage/street/build.mjs
import { readFileSync as r, writeFileSync } from 'node:fs'
const d = new URL('.', import.meta.url), f = (n) => r(new URL(n, d), 'utf8').trim()
writeFileSync(new URL('../wk-street.js', d), `/* wk-street · 팝업 거리 그림 (2027-01-01 대표 '세 곳 모두 넣기' · '새 디자인 반영해')
   자리: 홈 맨 아래 문의 상자 · 홈을 뺀 쪽의 바닥글 위에 같은 문의 상자(10:42 대표 '메인의 문의하기를 다른 메뉴에도 적용해'· 글과 여는 곳만 쪽에 맞추고 모양과 간격은 모든 쪽이 같음, 11:21 대표 '하단 디자인은 모든 페이지 공통으로') · 레터 구독 창 위 · 홈 '팝업 현황' 상자 바탕 노랑(10:43)
   2027-01-01 10:00(한국)부터 보임. 그 전에 보려면 주소에 ?wkst=1
   새해 인사(2027-01-01 09:12 대표 '상단에 너무 큰게 들어가는거 말고 상단 네비게이션을 활용하고 오른쪽 지도를 활용해, 텍스트를 부르탈리즘 스타일로'): 홈 오른쪽 지도 위와 레터 구독 창 머리. 상단 메뉴의 인사는 10:37 대표 '이거는 빼자' 로 뺌(되살리지 말 것). 1/10 24:00(한국)까지만 보이고 저절로 사라짐(대표가 카드에서 고름) · 미리 보기 ?wkny=1 · 홈 맨 위를 차지하는 큰 상자로 되돌리지 말 것
   가로 폭 규칙(같은 날 대표 '신규 디자인 반영하면서 가로 사이즈는 꼭 지키게'): 가운데 1280 · 좁으면 양옆 28 · 휴대폰은 12. 화면 끝까지 넓히지 말 것
   불러오는 곳: wk-qa 맨 아래 한 줄 · 저장소 원본: erp/supabase/homepage/street (build.mjs 로 만듦) · 끄려면 wk-qa 의 그 줄만 지움 */
(function(){try{
if(document.getElementById('wk-street-css'))return;
var n=Date.now(),ny=/[?&]wkny=1/.test(location.search)||(n>=Date.UTC(2027,0,1,1)&&n<Date.UTC(2027,0,10,15));
if(Date.now()<Date.UTC(2027,0,1,1)&&!ny&&!/[?&]wkst=1/.test(location.search))return;
var B=${JSON.stringify(f('street-band.svg'))},
R=${JSON.stringify(f('street-row.svg'))},
P=${JSON.stringify(f('newyear-pair.svg'))},
I=${JSON.stringify(f('newyear-line.svg'))},
q=function(s){var m=/viewBox="0 0 (\\S+) (\\S+)"/.exec(s);return m[1]+'/'+m[2]},
u=function(s){return 'url("data:image/svg+xml,'+encodeURIComponent(s)+'")'},s=document.createElement('style');
s.id='wk-street-css';
s.textContent=':root{--wk-street-band:'+u(B)+';--wk-street-row:'+u(R)+'}'+${JSON.stringify(f('wk-street.css'))};
if(ny)s.textContent+=':root{--wk-nypair:'+u(P)+';--wk-nyline:'+u(I)+';--wk-nypair-r:'+q(P)+';--wk-nyline-r:'+q(I)+'}'+${JSON.stringify(f('wk-newyear.css'))};
document.head.appendChild(s);
var PP=location.pathname.replace(/\\/+$/,'').toLowerCase(),OFF=/[?&]embed=/.test(location.search);
/* 쪽에 맞는 글과 여는 곳: [제목, 설명, 주소] */
var T={'/schedule':['팝업 일정 등록·홍보 문의','오픈할 팝업을 스케줄에 올리고 기사와 SNS로 소개합니다.','/inquiry?kind=promo#form'],
'/popup-items':['팝업 집기·제작물 문의','집기, 포토존, 사인물을 공간에 맞게 설계하고 제작합니다.','/inquiry?kind=plan#form'],
'/space':['팝업 공간 대관 문의','지역, 면적, 기간, 예산에 맞는 공간을 찾고 대관을 상담합니다.','/inquiry?kind=space#form'],
'/trend':['브랜드 콘텐츠·인터뷰 문의','팝업과 브랜드, 공간 이야기를 기사와 인터뷰로 소개합니다.','/inquiry?kind=story#form'],
'/interview':['브랜드 인터뷰 참여 문의','팝업을 만든 과정과 현장 이야기를 인터뷰로 소개합니다.','/inquiry?kind=story#form'],
'/popup-portfolio':['팝업 기획·설계·시공 문의','기획, 디자인, 시공, 운영 중 필요한 범위부터 상담합니다.','/inquiry?kind=plan#form'],
'/report':['팝업 기획·상권 상담 문의','업종과 상권, 일정에 맞춰 팝업 기획을 상담합니다.','/inquiry?kind=plan#form'],
'/area-report':['팝업 상권·입지 상담 문의','업종, 예산, 일정에 맞는 상권과 팝업 공간을 상담합니다.','/inquiry?kind=space#form'],
'/feature':['팝업 기사·홍보 문의','오픈할 팝업을 기사와 팝업스케줄로 소개하는 방법을 상담합니다.','/inquiry?kind=promo#form'],
'/inquiry':['전화·이메일 문의','070-4270-2450 · info@thewklyn.com으로도 상담합니다.','#'],
'':['팝업 기획·공간 프로젝트 문의','공간 선정, 기획, 설계·시공, 운영까지 프로젝트 단계별로 상담합니다.','/inquiry']};
if(!OFF){
var D=document,H=D.documentElement,Z=null,SP=CSSStyleDeclaration.prototype.setProperty,home=PP==='',moved=0,CL=/^transparent$|^rgba\\(.*, 0\\)$/;
/* 본문에서 눈에 보이는 마지막 내용의 아래끝. 나중에 떠오르는 내용(투명)도 자리로 셈 */
var ink=function(){var z=Z.getBoundingClientRect(),best=-1e9,A=D.body.getElementsByTagName('*'),i,e,r,c,b,q,g,n,t;
for(i=0;i<A.length;i++){e=A[i];if(e===Z)break;r=e.getBoundingClientRect();if(r.bottom<=best||r.bottom<z.top-900||r.width<2||r.height<1)continue;
c=getComputedStyle(e);if(c.visibility==='hidden')continue;b=0;
if(/^(IMG|svg|VIDEO|CANVAS|IFRAME|INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.tagName))b=r.bottom;
else if((parseFloat(c.borderBottomWidth)>0&&!CL.test(c.borderBottomColor))||c.backgroundImage!=='none'||!CL.test(c.backgroundColor)&&c.backgroundColor!=='rgb(255, 255, 255)')b=r.bottom;
else for(n=e.firstChild;n;n=n.nextSibling)if(n.nodeType===3&&n.nodeValue.trim()){t=D.createRange();t.selectNodeContents(n);b=Math.max(b||-1e9,t.getBoundingClientRect().bottom)}
if(!b||b<=best)continue;
for(q=e;q&&q!==D.body;q=q.parentElement){g=q===e?c:getComputedStyle(q);if(g.position==='fixed'||g.position==='sticky'){b=-1e9;break}if(q!==e&&g.overflowY!=='visible')b=Math.min(b,q.getBoundingClientRect().bottom)}
if(b>best)best=b}return best};
/* e 의 위끝을 기준 아래끝(y)에서 gap 만큼 떨어지게. 이 쪽의 바닥글 간격은 여기서만 정함 */
var fit=function(e,y,gap){for(var k=0;k<4;k++){var d=gap-(e.getBoundingClientRect().top-y());if(Math.abs(d)<=1)return;var v=(parseFloat(getComputedStyle(e).marginTop)||0)+d;SP.call(e.style,'margin-top',Math.max(-700,Math.min(500,v)).toFixed(1)+'px','important')}},
/* 문의 상자(a)의 위끝을 본문 끝(y)에서 gap 만큼. 앞 구역의 float 가 상자만 밀어내는 쪽이 있어 margin 말고 top 으로 옮기고, 바닥글은 아래 fit 이 따라감 */
lift=function(a,y,gap,s){for(var k=0;k<3;k++){var d=gap-(a.getBoundingClientRect().top-y());if(Math.abs(d)<=1)return;Z.style.top=Math.max(-400,Math.min(300,(parseFloat(Z.style.top)||0)+d/s)).toFixed(1)+'px'}},
/* 사이트의 예전 간격 코드(wk-1225n-js low · vg)가 margin-top 을 !important 로 굳혀 바닥글이나 상자가 본문 위로 올라가던 것을 막음 */
lock=function(e){if(e.__wkf)return;e.__wkf=1;e.__vg=9;e.style.setProperty=function(p){if(p!=='margin-top')return SP.apply(e.style,arguments)}},
run=function(){var F=D.getElementById('doz_footer_wrap');if(!F)return;
lock(F);if(RO&&!F.__ro){F.__ro=1;RO.observe(F)}
/* 바닥글 내용이 아직 없으면 재지 않음(그때 잰 값이 남아 상자를 덮었음) */
if(F.offsetHeight<80)return;
var g=innerWidth<768?24:32,B;
if(home){B=D.querySelector('#wkv2 a.c-inq');if(!B||B.offsetHeight<60)return}
else{if(!Z){Z=D.createElement('section');Z.id='wk-inqz';Z.setAttribute('aria-label','문의');var a=D.createElement('a'),t=T[PP]||T[''];a.className='wk-inqm';a.href=t[2];
a.innerHTML='<span><span class="h">'+t[0]+'</span><span class="p">'+t[1]+'</span></span><span class="go">문의하기 <span aria-hidden="true">→</span></span>';
a.addEventListener('click',function(ev){if(PP==='/inquiry'){ev.preventDefault();scrollTo({top:0,behavior:'smooth'});return}
var b=PP==='/schedule'&&D.querySelector('#wk-s7f .wk-cta2 button'),f=D.querySelector('#wk-s7f form');if(b&&f){ev.preventDefault();var used=0,U=function(){used=1};setTimeout(function(){['wheel','touchstart','keydown','mousedown'].forEach(function(n){addEventListener(n,U,{once:true,passive:true})})},60);
/* 열린 뒤에도 위쪽 내용이 늘어나 양식이 밀리므로, 손을 대지 않았으면 자리를 다시 맞춤 */
[0,700,1500,2600,4000,5500].forEach(function(t){setTimeout(function(){if(used)return;if(!f.offsetHeight){b.click();setTimeout(S,120)}else S()},t)});
function S(){var r=f.getBoundingClientRect(),y=innerWidth<768?76:96;if(!used&&f.offsetHeight&&Math.abs(r.top-y)>12)scrollTo({top:r.top+scrollY-y,behavior:'smooth'})}}});
lock(a);Z.appendChild(a);H.classList.add('wk-inqm-on')}
if(F.previousElementSibling!==Z&&moved<20){moved++;F.parentNode.insertBefore(Z,F)}
if(PP==='/schedule'&&D.querySelector('#wk-s7f form'))H.classList.add('wk-inqm-form');
if(H.classList.contains('wkln-on')&&!Z.__en){Z.__en=1;Z.querySelector('.h').textContent='Pop-up & space inquiry';Z.querySelector('.p').textContent='Venue, planning, design, build and operation in Seoul.';Z.querySelector('.go').firstChild.nodeValue='Contact us '}
Z.style.zoom=getComputedStyle(F).zoom||1;B=Z.firstChild;var s=parseFloat(Z.style.zoom)||1,y=ink();if(y>-1e8){var y0=y+scrollY;lift(B,function(){return y0-scrollY},g*s,s)}}
fit(F,function(){return B.getBoundingClientRect().bottom},g*(parseFloat(getComputedStyle(F).zoom)||1))},
tm=0,RO=null,ask=function(){if(!tm)tm=setTimeout(function(){tm=0;try{run()}catch(e){}},180)},
go=function(){if(window.ResizeObserver){RO=new ResizeObserver(home?function(){try{run()}catch(e){}}:ask);RO.observe(D.body)}run();[500,1200,2500,4000,6000,9000,14000].forEach(function(t){setTimeout(ask,t)});addEventListener('load',ask);addEventListener('resize',ask)};
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',go);else go()}
if(!ny||location.pathname!=='/')return;
var mk=function(c){var e=document.createElement('div');e.className=c;e.setAttribute('role','img');e.setAttribute('aria-label','2027 새해 복 많이 받으세요');return e},
put=function(){var t=document.getElementById('wkv2-stat'),m=document.getElementById('wkv2-map');
if(t&&m&&m.parentNode===t&&!t.querySelector('.wk-nym')){t.insertBefore(mk('wk-nym'),m);t.classList.add('wk-nyon')}
return !!t};
if(!put()){var o=new MutationObserver(function(){if(put())o.disconnect()});o.observe(document.documentElement,{childList:true,subtree:true});setTimeout(function(){o.disconnect()},15000)}
}catch(e){}})();
`)

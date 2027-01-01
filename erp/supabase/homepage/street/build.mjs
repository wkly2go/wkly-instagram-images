// 그림과 wk-street.css · wk-newyear.css 를 ../wk-street.js 한 파일로 묶음: node erp/supabase/homepage/street/build.mjs
import { readFileSync as r, writeFileSync } from 'node:fs'
const d = new URL('.', import.meta.url), f = (n) => r(new URL(n, d), 'utf8').trim()
writeFileSync(new URL('../wk-street.js', d), `/* wk-street · 팝업 거리 그림 (2027-01-01 대표 '세 곳 모두 넣기' · '새 디자인 반영해')
   자리: 홈 맨 아래 문의 상자 · 홈을 뺀 쪽의 바닥글 위에 같은 문의 상자(10:42 대표 '메인의 문의하기를 다른 메뉴에도 적용해' · 문의 쪽만 그림 띠) · 레터 구독 창 위 · 홈 '팝업 현황' 상자 바탕 노랑(10:43)
   2027-01-01 10:00(한국)부터 보임. 그 전에 보려면 주소에 ?wkst=1
   새해 인사(2027-01-01 09:12 대표 '상단에 너무 큰게 들어가는거 말고 상단 네비게이션을 활용하고 오른쪽 지도를 활용해, 텍스트를 부르탈리즘 스타일로'): 홈 오른쪽 지도 위와 레터 구독 창 머리. 상단 메뉴의 인사는 10:37 대표 '이거는 빼자' 로 뺌(되살리지 말 것). 1/10 24:00(한국)까지만 보이고 저절로 사라짐(대표가 카드에서 고름) · 미리 보기 ?wkny=1 · 홈 맨 위를 차지하는 큰 상자로 되돌리지 말 것
   가로 폭 규칙(같은 날 대표 '신규 디자인 반영하면서 가로 사이즈는 꼭 지키게'): 가운데 1280 · 좁으면 양옆 28 · 990 아래 12. 화면 끝까지 넓히지 말 것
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
if(location.pathname!=='/'&&!/^\\/inquiry\\/?$/i.test(location.pathname)){
var fq=function(){var F=document.getElementById('doz_footer_wrap');if(!F)return false;if(F.querySelector('.wk-inqm'))return true;
var a=document.createElement('a');a.className='wk-inqm';a.href='/inquiry';
a.innerHTML='<span><span class="h">팝업 기획·공간 프로젝트 문의</span><span class="p">공간 선정, 기획, 설계·시공, 운영까지 프로젝트 단계별로 상담합니다.</span></span><span class="go">문의하기 <span aria-hidden="true">→</span></span>';
F.insertBefore(a,F.firstChild);document.documentElement.classList.add('wk-inqm-on');if(/^\\/popup-portfolio/i.test(location.pathname))document.documentElement.classList.add('wk-inqm-pf');if(/^\\/space\\/?$/i.test(location.pathname)&&!/bmode=/.test(location.search))document.documentElement.classList.add('wk-inqm-sp');return true};
if(!fq())document.addEventListener('DOMContentLoaded',fq)}
if(!ny||location.pathname!=='/')return;
var mk=function(c){var e=document.createElement('div');e.className=c;e.setAttribute('role','img');e.setAttribute('aria-label','2027 새해 복 많이 받으세요');return e},
put=function(){var t=document.getElementById('wkv2-stat'),m=document.getElementById('wkv2-map');
if(t&&m&&m.parentNode===t&&!t.querySelector('.wk-nym')){t.insertBefore(mk('wk-nym'),m);t.classList.add('wk-nyon')}
return !!t};
if(!put()){var o=new MutationObserver(function(){if(put())o.disconnect()});o.observe(document.documentElement,{childList:true,subtree:true});setTimeout(function(){o.disconnect()},15000)}
}catch(e){}})();
`)

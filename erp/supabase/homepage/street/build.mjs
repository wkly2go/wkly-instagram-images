// 그림과 wk-street.css · wk-newyear.css 를 ../wk-street.js 한 파일로 묶음: node erp/supabase/homepage/street/build.mjs
import { readFileSync as r, writeFileSync } from 'node:fs'
const d = new URL('.', import.meta.url), f = (n) => r(new URL(n, d), 'utf8').trim()
writeFileSync(new URL('../wk-street.js', d), `/* wk-street · 팝업 거리 그림 (2027-01-01 대표 '세 곳 모두 넣기' · '새 디자인 반영해')
   자리: 홈 맨 아래 문의 상자 · 홈을 뺀 쪽의 바닥글 위 띠 · 레터 구독 창 위
   2027-01-01 10:00(한국)부터 보임. 그 전에 보려면 주소에 ?wkst=1
   새해 인사(2027-01-01 09:12 대표 '상단에 너무 큰게 들어가는거 말고 상단 네비게이션을 활용하고 오른쪽 지도를 활용해, 텍스트를 부르탈리즘 스타일로'): 홈의 상단 메뉴 빈자리와 오른쪽 지도 위. 09:30 대표 '상부 네비게이션 디자인과 어울리게' — 2027 은 로고처럼 먹색 각진 글자, 인사말은 메뉴 단추와 같은 검정 알약. 1/10 24:00(한국)까지만 보이고 저절로 사라짐(대표가 카드에서 고름) · 미리 보기 ?wkny=1 · 홈 맨 위를 차지하는 큰 상자로 되돌리지 말 것
   가로 폭 규칙(같은 날 대표 '신규 디자인 반영하면서 가로 사이즈는 꼭 지키게'): 가운데 1280 · 좁으면 양옆 28 · 990 아래 12. 화면 끝까지 넓히지 말 것
   불러오는 곳: wk-qa 맨 아래 한 줄 · 저장소 원본: erp/supabase/homepage/street (build.mjs 로 만듦) · 끄려면 wk-qa 의 그 줄만 지움 */
(function(){try{
if(document.getElementById('wk-street-css'))return;
var n=Date.now(),ny=/[?&]wkny=1/.test(location.search)||(n>=Date.UTC(2027,0,1,1)&&n<Date.UTC(2027,0,10,15));
if(Date.now()<Date.UTC(2027,0,1,1)&&!ny&&!/[?&]wkst=1/.test(location.search))return;
var B=${JSON.stringify(f('street-band.svg'))},
R=${JSON.stringify(f('street-row.svg'))},
P=${JSON.stringify(f('newyear-pair.svg'))},
Z=${JSON.stringify(f('newyear-2027.svg'))},
K=${JSON.stringify(f('newyear-text.svg'))},
I=${JSON.stringify(f('newyear-line.svg'))},
y=function(s){return s.replace(/#111/g,'#ffe100')},q=function(s){var m=/viewBox="0 0 (\\S+) (\\S+)"/.exec(s);return m[1]+'/'+m[2]},
u=function(s){return 'url("data:image/svg+xml,'+encodeURIComponent(s)+'")'},s=document.createElement('style');
s.id='wk-street-css';
s.textContent=':root{--wk-street-band:'+u(B)+';--wk-street-row:'+u(R)+'}'+${JSON.stringify(f('wk-street.css'))};
if(ny)s.textContent+=':root{--wk-nypair:'+u(P)+';--wk-ny27:'+u(Z)+';--wk-nytext-y:'+u(y(K))+';--wk-nyline:'+u(I)+';--wk-nypair-r:'+q(P)+';--wk-nyline-r:'+q(I)+'}'+${JSON.stringify(f('wk-newyear.css'))};
document.head.appendChild(s);
if(!ny||location.pathname!=='/')return;
var mk=function(c){var e=document.createElement('div');e.className=c;e.setAttribute('role','img');e.setAttribute('aria-label','2027 새해 복 많이 받으세요');return e},
put=function(){var h=document.querySelectorAll('#inline_header_normal .inline-col-group-left,#inline_header_mobile .inline-col-group-left'),t=document.getElementById('wkv2-stat'),m=document.getElementById('wkv2-map');
for(var i=0;i<h.length;i++)if(!h[i].querySelector('.wk-nyn'))h[i].appendChild(mk('wk-nyn'));
if(t&&m&&m.parentNode===t&&!t.querySelector('.wk-nym')){t.insertBefore(mk('wk-nym'),m);t.classList.add('wk-nyon')}
return h.length>1&&!!t};
if(!put()){var o=new MutationObserver(function(){if(put())o.disconnect()});o.observe(document.documentElement,{childList:true,subtree:true});setTimeout(function(){o.disconnect()},15000)}
}catch(e){}})();
`)

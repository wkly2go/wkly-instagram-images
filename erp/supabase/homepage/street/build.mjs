// 그림 세 장과 wk-street.css · wk-newyear.css 를 ../wk-street.js 한 파일로 묶음: node erp/supabase/homepage/street/build.mjs
import { readFileSync as r, writeFileSync } from 'node:fs'
const d = new URL('.', import.meta.url), f = (n) => r(new URL(n, d), 'utf8').trim()
writeFileSync(new URL('../wk-street.js', d), `/* wk-street · 팝업 거리 그림 (2027-01-01 대표 '세 곳 모두 넣기' · '새 디자인 반영해')
   자리: 홈 맨 아래 문의 상자 · 홈을 뺀 쪽의 바닥글 위 띠 · 레터 구독 창 위
   2027-01-01 10:00(한국)부터 보임. 그 전에 보려면 주소에 ?wkst=1
   새해 인사(홈 맨 위 · 같은 날 대표 '2027년 새행 인사를 홈페이지에 디자인으로 만들어'): 대표가 카드에서 '1월 10일까지 보이기'를 고름 — 1/1 10:00 ~ 1/10 24:00(한국) 에만 보이고 저절로 사라짐 · 미리 보기 ?wkny=1
   가로 폭 규칙(같은 날 대표 '신규 디자인 반영하면서 가로 사이즈는 꼭 지키게'): 가운데 1280 · 좁으면 양옆 28 · 990 아래 12. 화면 끝까지 넓히지 말 것
   불러오는 곳: wk-qa 맨 아래 한 줄 · 저장소 원본: erp/supabase/homepage/street (build.mjs 로 만듦) · 끄려면 wk-qa 의 그 줄만 지움 */
(function(){try{
if(document.getElementById('wk-street-css'))return;
var n=Date.now(),ny=/[?&]wkny=1/.test(location.search)||(n>=Date.UTC(2027,0,1,1)&&n<Date.UTC(2027,0,10,15));
if(Date.now()<Date.UTC(2027,0,1,1)&&!ny&&!/[?&]wkst=1/.test(location.search))return;
var B=${JSON.stringify(f('street-band.svg'))},
R=${JSON.stringify(f('street-row.svg'))},
N=${JSON.stringify(f('newyear.svg'))},
u=function(s){return 'url("data:image/svg+xml,'+encodeURIComponent(s)+'")'},s=document.createElement('style');
s.id='wk-street-css';
s.textContent=':root{--wk-street-band:'+u(B)+';--wk-street-row:'+u(R)+'}'+${JSON.stringify(f('wk-street.css'))};
if(ny)s.textContent+=':root{--wk-newyear:'+u(N)+'}'+${JSON.stringify(f('wk-newyear.css'))};
document.head.appendChild(s);
if(!ny||location.pathname!=='/')return;
var put=function(){var m=document.querySelector('#wkv2 .k-main');if(!m)return false;if(m.querySelector('.wk-ny'))return true;
var e=document.createElement('section');e.className='wk-ny';e.setAttribute('aria-label','2027년 새해 인사');
e.innerHTML='<div><p>2027년,<br><b>새해 복 많이 받으세요</b></p><p>더위클리는 올해도<br>서울의 팝업과 공간 소식을 전하겠습니다.</p></div>';
m.insertBefore(e,m.firstChild);return true};
if(!put()){var o=new MutationObserver(function(){if(put())o.disconnect()});o.observe(document.documentElement,{childList:true,subtree:true});setTimeout(function(){o.disconnect()},15000)}
}catch(e){}})();
`)

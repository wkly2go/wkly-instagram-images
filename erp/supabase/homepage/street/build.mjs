// 그림 두 장과 wk-street.css 를 ../wk-street.js 한 파일로 묶음: node erp/supabase/homepage/street/build.mjs
import { readFileSync as r, writeFileSync } from 'node:fs'
const d = new URL('.', import.meta.url), f = (n) => r(new URL(n, d), 'utf8').trim()
writeFileSync(new URL('../wk-street.js', d), `/* wk-street · 팝업 거리 그림 (2027-01-01 대표 '세 곳 모두 넣기' · '새 디자인 반영해')
   자리: 홈 맨 아래 문의 상자 · 홈을 뺀 쪽의 바닥글 위 띠 · 레터 구독 창 위
   2027-01-01 10:00(한국)부터 보임. 그 전에 보려면 주소에 ?wkst=1
   불러오는 곳: wk-qa 맨 아래 한 줄 · 저장소 원본: erp/supabase/homepage/street (build.mjs 로 만듦) · 끄려면 wk-qa 의 그 줄만 지움 */
(function(){try{
if(document.getElementById('wk-street-css'))return;
if(Date.now()<Date.UTC(2027,0,1,1)&&!/[?&]wkst=1/.test(location.search))return;
var B=${JSON.stringify(f('street-band.svg'))},
R=${JSON.stringify(f('street-row.svg'))},
u=function(s){return 'url("data:image/svg+xml,'+encodeURIComponent(s)+'")'},s=document.createElement('style');
s.id='wk-street-css';
s.textContent=':root{--wk-street-band:'+u(B)+';--wk-street-row:'+u(R)+'}'+${JSON.stringify(f('wk-street.css'))};
document.head.appendChild(s);
}catch(e){}})();
`)

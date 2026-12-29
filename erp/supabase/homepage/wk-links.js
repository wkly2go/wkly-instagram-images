/* wk-links · 글마다 그 글의 인스타그램 · 유튜브 · 틱톡으로 가는 단추 (2026-12-28 대표 '모든 콘텐츠에 인스타와 유튜브 틱톡을 홈페이지와 연결해')
   주소 목록은 wkly_static 의 wk-links-data(window.WKCH) — 인트라넷 제작소에서 올리면 10분마다 저절로 바뀜 · 여기에 링크를 손으로 적지 말 것
   불러오는 곳: wk-qa 맨 아래 한 줄 · 저장소 사본: erp/supabase/homepage/wk-links.js · 끄려면 wk-qa 의 그 줄만 지움 */
(function(){try{
if(window.__wkLinks)return;window.__wkLinks=1;
var idx=(location.search.match(/[?&]idx=(\d{1,15})/)||[])[1];if(!idx)return;
var NAME=[['instagram','인스타그램'],['youtube','유튜브'],['tiktok','틱톡']];
function css(){if(document.getElementById('wk-links-css'))return;var s=document.createElement('style');s.id='wk-links-css';
s.textContent='.wk-links{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:26px 0 0;font-family:"Noto Sans KR",sans-serif;word-break:keep-all}.wk-links b{font-size:15px;line-height:1.6;font-weight:700;color:#000;margin-right:6px;white-space:nowrap}.wk-links a,.wk-links a:visited{display:inline-flex;align-items:center;min-height:40px;margin:0!important;padding:0 18px!important;border:1.5px solid #000!important;background:#fff;color:#000!important;font-size:15px;line-height:1.4;font-weight:700;text-decoration:none!important;white-space:nowrap;box-sizing:border-box}.wk-links a:hover,.wk-links a:focus-visible{background:#ffeb00}td .wk-links{margin:10px 0 0}.p13 .wk-links{margin:14px 0 12px}@media(max-width:767px){.wk-links{margin:20px 0 0}.wk-links b{flex:0 0 100%}.wk-links a{min-height:44px;padding:0 14px!important}}';
document.head.appendChild(s)}
/* 놓는 자리: 매거진 글은 맨 위 요약 상자 바로 아래, 팝업 기사는 영상 옆, 일정은 'SNS / 홈페이지' 칸, 대관 공간은 이름 아래 꼬리표 줄 다음, 나머지는 본문 끝. [기준 요소, 넣는 방법, 이미 있는 링크를 볼 곳] */
function spot(done){var v=document.querySelector('.board_view .board_txt_area');
var h=v&&v.querySelector('.cs-header');if(h)return[h,'afterend'];
var e=v&&v.querySelector('.wka-end');if(e)return[e,'beforeend'];
var s=v&&v.querySelector('p.wk-sns');if(s)return[s,'afterend',s];
var c=document.querySelector('.p13 h1~.hash');if(c)return[c,'afterend'];
return done&&v&&v.getBoundingClientRect().height>40?[v,'beforeend']:null}
function put(l,done){if(document.querySelector('.wk-links'))return true;var p=spot(done);if(!p)return false;
var seen='';if(p[2])[].forEach.call(p[2].querySelectorAll('a'),function(a){if(a.getBoundingClientRect().width)seen+=' '+a.href});
var box=document.createElement('div'),b=document.createElement('b'),film=!!(l.youtube||l.tiktok||/\/reel\//.test(l.instagram||''));
box.className='wk-links';b.textContent=film&&p[0].className.indexOf('wka-end')>=0?'다른 채널에서 보기':film?'영상으로 보기':'사진으로 더 보기';box.appendChild(b);
NAME.forEach(function(n){var u=l[n[0]];if(typeof u!=='string'||!/^https:\/\//.test(u))return;var id=u.replace(/\/+$/,'').split('/').pop();if(seen.indexOf(id)>=0)return;
var a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener';a.textContent=n[1];a.setAttribute('aria-label',n[1]+'에서 이 글의 게시물 보기 (새 창)');box.appendChild(a)});
if(box.children.length>1){css();p[0].insertAdjacentElement(p[1],box)}return true}
function start(){var l=((window.WKCH||{}).links||{})[idx];if(!l)return;var n=0;(function go(){n++;if(!put(l,n>20)&&n<40)setTimeout(go,300)})()}
var s=document.createElement('script');s.async=true;s.onload=start;
s.src='https://qtfxdqvrqtwuswjriosj.supabase.co/functions/v1/wkly-static?n=wk-links-data&v=h'+Math.floor(Date.now()/36e5);
document.head.appendChild(s);
}catch(e){}})();

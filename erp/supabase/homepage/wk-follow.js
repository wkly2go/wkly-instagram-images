/* wk-follow · 팝업스케줄 목록 화면 아래의 인스타그램 팔로우 띠 (2026-12-30 대표 '4번까지 반영하고')
   나오는 때: 그 화면을 6초 넘게 보거나 한 화면만큼 내린 뒤. 닫거나 누르면 7일 동안 안 나옴. 글을 적는 중에는 숨음
   누른 수는 wkly_nav_clicks 의 slot 'wk-follow'(닫기는 'wk-follow-x')에 쌓임
   불러오는 곳: wk-qa 맨 아래 한 줄 · 저장소 사본: erp/supabase/homepage/wk-follow.js · 끄려면 wk-qa 의 그 줄만 지움 */
(function(){try{
if(window.__wkFollow)return;window.__wkFollow=1;
var KEY='wk-follow-off',DAY=864e5,URL_='https://www.instagram.com/theweekly_magazine/',box=null;
function off(){try{return Date.now()-Number(localStorage.getItem(KEY)||0)<7*DAY}catch(e){return false}}
function rest(){try{localStorage.setItem(KEY,String(Date.now()))}catch(e){}}
if(off()||/instagram/i.test(navigator.userAgent))return;
function tk(s,u){try{if(window.WKD&&WKD.nav)WKD.nav(s,u)}catch(e){}}
function css(){var s=document.createElement('style');s.id='wk-follow-css';
s.textContent='#wk-follow{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:900;display:flex;align-items:center;gap:14px;width:max-content;max-width:calc(100vw - 32px);box-sizing:border-box;padding:10px 10px 10px 18px;background:#fff;border:1.5px solid #000;font-family:"Noto Sans KR",sans-serif;color:#000;word-break:keep-all}#wk-follow[hidden]{display:none}#wk-follow p{margin:0;font-size:15px;line-height:1.45;font-weight:700;color:#000}#wk-follow p span{display:inline-block}#wk-follow a,#wk-follow a:visited{display:inline-flex;align-items:center;justify-content:center;flex:none;min-height:44px;padding:0 16px;background:#ffeb00;border:1.5px solid #000;font-size:15px;line-height:1.3;font-weight:700;color:#000;border-radius:999px;text-decoration:none;white-space:nowrap;box-sizing:border-box}#wk-follow a:hover,#wk-follow a:focus-visible{background:#fff}#wk-follow button{flex:none;width:44px;height:44px;margin:0 0 0 -8px;padding:0;background:none;border:0;font-size:22px;line-height:1;color:#000;cursor:pointer}@media(max-width:767px){#wk-follow{left:12px;right:12px;bottom:calc(var(--wkf-b,12px) + env(safe-area-inset-bottom));transform:none;width:auto;max-width:none;gap:10px;padding:8px 4px 8px 14px}#wk-follow p{flex:1 1 auto;min-width:0;font-size:14px}#wk-follow a{padding:0 12px;font-size:14px}}@media print{#wk-follow{display:none}}';
document.head.appendChild(s)}
function show(){if(box||off())return;css();
box=document.createElement('aside');box.id='wk-follow';box.setAttribute('aria-label','더위클리 인스타그램');
box.innerHTML='<p><span>매주 월요일,</span> <span>동네별 팝업 지도</span></p><a href="'+URL_+'" target="_blank" rel="noopener" aria-label="인스타그램에서 더위클리 팔로우하기 (새 창)">인스타에서 받기</a><button type="button" aria-label="닫기">×</button>';
box.querySelector('a').addEventListener('click',function(){tk('wk-follow',URL_);rest();box.hidden=true});
box.querySelector('button').addEventListener('click',function(){tk('wk-follow-x','/schedule');rest();box.hidden=true});
document.body.appendChild(box);
/* 휴대폰 아래에 늘 떠 있는 메뉴 · 물어보기 · 문의하기 줄(#wk-mbar) 바로 위에 놓음 */
function lift(){var m=document.getElementById('wk-mbar'),r=m&&m.getBoundingClientRect();if(r&&r.height)box.style.setProperty('--wkf-b',Math.round(r.height)+8+'px')}
lift();setTimeout(lift,1500);addEventListener('resize',lift);
document.addEventListener('focusin',function(e){if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))box.style.visibility='hidden'});
document.addEventListener('focusout',function(){box.style.visibility=''})}
setTimeout(show,6000);
addEventListener('scroll',function h(){if(scrollY>innerHeight){removeEventListener('scroll',h);show()}},{passive:true});
}catch(e){}})();

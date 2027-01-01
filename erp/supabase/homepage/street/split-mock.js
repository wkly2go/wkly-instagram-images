// 시안 그림을 만드는 도구(운영에 들어가지 않음)
const {chromium}=require('playwright'),fs=require('fs'),http=require('http');const S='/home/user/wkly-instagram-images/erp/supabase/homepage/street/',OUT='/mnt/project-files/홈페이지-문의정리-20270101/';
const W=':is(html,'+'#_'.repeat(20)+')',r=f=>fs.readFileSync(S+f,'utf8'),css=r('split.css').replaceAll('@W',W),js=r('split.js').replace(/^\/\*[\s\S]*?\*\/\s*/,'');
const u=f=>'url("data:image/svg+xml,'+encodeURIComponent(r(f).trim())+'")';
const base=`:root{--wk-street-band:${u('street-band.svg')};--wk-street-row:${u('street-row.svg')}}`+r('wk-street.css');
let plan=fs.readFileSync('/tmp/w/plan.js','utf8');for(const [a,b] of JSON.parse(r('inquiry-copy.json')))plan=plan.replace(a,()=>b);
const fonts=['400','500','700','900'].map(w=>`<link rel=stylesheet href="/node_modules/@fontsource/noto-sans-kr/${w}.css">`).join('')+'<link rel=stylesheet href="/node_modules/@fontsource/black-han-sans/400.css">';
const bx=(k,h,p,g='문의하기')=>`<a class="wk-inqm ${k}" href="#"><span><span class=h>${h}</span><span class=p>${p}</span></span><span class=go>${g} <span>→</span></span></a>`;
const lb=t=>`<div class=lb>${t}</div>`;
const boxes=`<style>.lb{font:700 15px "Noto Sans KR";max-width:1280px;width:calc(100% - 56px);margin:36px auto 12px;color:#000}@media(max-width:767px){.lb{width:auto;margin:30px 12px 10px}}</style><div id=wk-inqz style="margin:0;padding-bottom:40px">`+
lb('홈')+`<div class=wk-inq2>${bx('','팝업 제보·취재 제안','일정 등록은 무료입니다. 취재는 편집팀이 정합니다.','보내기')}${bx('b','팝업 기획·공간 상담','공간 추천, 설계·시공, 홍보 중 필요한 일부터 시작합니다.','상담하기')}</div>`+
lb('팝업스케줄 (매거진)')+bx('','팝업 일정 무료 등록','팝업 이름과 기간, 주소를 보내시면 확인 후 목록과 지도에 올립니다.','등록하기')+
lb('공간소개 (비즈니스)')+bx('b','팝업 공간 추천·대관 상담','지역, 면적, 기간을 남기면 공간을 추리고 답사에 동행합니다.','상담하기')+
lb('팝업프로젝트 (비즈니스)')+bx('b','팝업 기획·설계·시공 상담','공간 구성과 3D 시안부터 시공, 철거까지 맡습니다.','상담하기')+`</div>`;
const srv=http.createServer((q,s)=>{const p=q.url.split('?')[0];if(p.startsWith('/node_modules')){s.setHeader('content-type',p.endsWith('css')?'text/css':'font/woff2');return s.end(fs.readFileSync('/tmp/w/h'+p))}
s.setHeader('content-type','text/html;charset=utf8');const pre=`<!doctype html><meta name=viewport content="width=device-width">${fonts}<body style="margin:0">`;
s.end(p==='/b'?pre+boxes:pre+`<div class=section_wrap><div id=wkly-inquiry-app></div></div><script>${plan.replaceAll('</script','<\\/script')}</script>`)}).listen(5199);
(async()=>{const b=await chromium.launch();for(const [w,n] of [[1440,'PC'],[390,'휴대폰']])for(const k of ['inquiry','b']){const p=await b.newPage({viewport:{width:w,height:900},deviceScaleFactor:2});await p.goto('http://localhost:5199/'+k);await p.waitForTimeout(1200);await p.addStyleTag({content:base+css});
if(k==='inquiry')await p.evaluate(`(${js})(document)`);await p.waitForTimeout(600);
const h=k==='b'?await p.evaluate(()=>document.querySelector('#wk-inqz').getBoundingClientRect().bottom|0):await p.evaluate(()=>document.querySelector('.wq').getBoundingClientRect().bottom+28|0);
console.log(w,k,h,await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth+' '+[...document.querySelectorAll('.wk-inqm')].map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.height].map(Math.round)}).join('|')));
await p.setViewportSize({width:w,height:h});await p.screenshot({path:OUT+`매거진비즈니스_${k==='b'?'아래상자':'문의하기'}_${n}.png`,clip:{x:0,y:0,width:w,height:h}})}await b.close();srv.close()})()

// 실제 홈페이지를 임시 크롬(로그인 없음)으로 열어 새 디자인을 얹어 보고 사진을 찍음. 저장하거나 보내는 것은 없음.
// node check.mjs <결과 폴더> [얹을 js 파일] [폭,폭,…]
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const [out, js, ws = '1440,1100,800,390'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const bin = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/opt/pw-browsers/chromium'].find(existsSync)
const port = 9300 + Math.floor(Math.random() * 500)
const ch = spawn(bin, ['--headless=new', '--no-first-run', '--hide-scrollbars', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'wkny-'))}`, 'about:blank'], { stdio: 'ignore' })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await wait(250); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => 0) }
  const s = new WebSocket(t.webSocketDebuggerUrl), q = {}; let n = 0
  await new Promise((r) => (s.onopen = r))
  const errs = []
  s.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { q[m.id](m.result || m); delete q[m.id] } else if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 160)) }
  const c = (method, params = {}) => new Promise((r) => { q[++n] = r; s.send(JSON.stringify({ id: n, method, params })) })
  const ev = async (x) => { const r = await c('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description || '').slice(0, 300) : r.result?.value }
  const shot = async (f) => writeFileSync(join(out, f), Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await c('Page.enable'); await c('Runtime.enable'); await c('Network.enable')
  for (const w of ws.split(',').map(Number)) {
    const m = w < 768; errs.length = 0
    await c('Emulation.setDeviceMetricsOverride', { width: w, height: m ? 844 : 900, deviceScaleFactor: 2, mobile: m })
    await c('Emulation.setTouchEmulationEnabled', { enabled: m })
    await c('Page.navigate', { url: 'https://www.thewklyn.com/' }); await wait(9000)
    await ev(`document.head.insertAdjacentHTML('beforeend','<style>.wk-rpm-dim{display:none!important}</style>')`)
    const before = errs.length
    if (js) { await ev(`history.replaceState(0,'','/?wkny=1');document.getElementById('wk-street-css')?.remove()`); await ev(readFileSync(js, 'utf8') + ';0'); await wait(2500) }
    await shot(`${w}-top.png`)
    console.log(`\n== ${w}`, await ev(`(()=>{const d=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return e.tagName+(e.id?'#'+e.id:'')+(e.className?'.'+String(e.className.baseVal??e.className).trim().split(/\\s+/).slice(0,5).join('.'):'')+' ['+[r.left,r.top,r.right,r.bottom].map(Math.round)+'] '+c.display+' '+c.position+' ov:'+c.overflow+' z:'+c.zIndex};
const up=(x,y,k)=>{let e=document.elementFromPoint(x,y),o=[];while(e&&o.length<k){o.push(d(e));e=e.parentElement}return o};
const W=innerWidth,st=document.querySelector('#wkv2-stat'),walk=(e,l)=>e&&l>=0?[d(e),...[...e.children].slice(0,7).flatMap(x=>walk(x,l-1).map(y=>'  '+y))]:[];
return ['title '+document.title,'scrollW '+document.documentElement.scrollWidth,...(${!!js}?[]:['LOGO',...up(W<768?60:W*.1,30,12),'GAP',...up(W<768?220:W*.25,30,9),'RIGHT',...up(W<768?345:W*.9,35,9),'STAT',...walk(st,4)]),'NY',...[...document.querySelectorAll('.wk-nyn,.wk-nym,#wkv2-stat>*,#wkv2-stat,#wkv2 .c-hero,.k-nmap,#inline_header_normal a,.inline-col-group-right')].filter(e=>e.offsetWidth).map(d)].join('\\n')})()`))
    await ev(`document.querySelector('#wkv2-stat')?.scrollIntoView({block:'center',behavior:'instant'})`); await wait(1800)
    await shot(`${w}-map.png`)
    if (js) console.log('CLICK', await ev(`(async()=>{const o=[],hit=e=>{const r=e.getBoundingClientRect(),x=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!x&&(e.contains(x)||x.contains(e)&&!x.matches('.wk-nyn,.wk-nym'))};
const st=document.querySelector('#wkv2-stat'),bs=[...st.querySelectorAll('button')].filter(b=>b.offsetWidth);o.push('map buttons '+bs.length+' hit '+bs.filter(hit).length);
const seg=st.querySelector('[data-r=m]'),sn=()=>document.querySelector('#wkv2-sn')?.textContent;const a=sn();seg?.click();await new Promise(r=>setTimeout(r,1800));o.push('today '+a+' month '+sn());
scrollTo({top:0,behavior:'instant'});await new Promise(r=>setTimeout(r,600));
const ls=[...document.querySelectorAll('a')].filter(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=90&&r.width>20&&getComputedStyle(e).visibility!='hidden'});o.push('nav links '+ls.length+' hit '+ls.filter(hit).length+' : '+ls.map(e=>e.textContent.trim().slice(0,10)+(hit(e)?'':'(X)')).join('/'));
return o.join('\\n')})()`))
    if (js) { await ev(`[...document.querySelectorAll('a,button')].find(e=>/구독하기/.test(e.textContent)&&e.getBoundingClientRect().width>20&&e.getBoundingClientRect().top<90)?.click()`); await wait(1500); await shot(`${w}-modal.png`)
      console.log('MODAL', await ev(`(()=>{const b=document.querySelector('.wk-sub-dim .wk-sub-box');if(!b)return 'none';const r=b.getBoundingClientRect(),f=[...b.querySelectorAll('input,button,a')].filter(e=>e.offsetWidth);return ['box '+[r.left,r.top,r.right,r.bottom].map(Math.round),'view '+innerWidth+'x'+innerHeight,'scroll '+b.scrollHeight+'/'+b.clientHeight,...f.map(e=>{const q=e.getBoundingClientRect(),x=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);return e.tagName+' '+(e.textContent||e.type||'').trim().slice(0,12)+' '+(x&&(e.contains(x)||x.contains(e))?'ok':'X')})].join(' | ')})()`)) }
    console.log('errors before/after', before, errs.length, [...new Set(errs)].slice(0, 5))
  }
} finally { ch.kill() }

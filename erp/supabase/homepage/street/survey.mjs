// 공개된 모든 쪽에서 문의를 권하는 상자와 단추를 찾음(로그인 없음 · 읽기만). node survey.mjs <결과 폴더> [js 파일 또는 -] [폭] [쪽,…]
// 환경 변수 COPY=inquiry-copy.json : 문의하기 쪽(wk-plan)의 글만 이 화면에서 바꿔 봄 · FULL=1 : 쪽 전체 사진(2배)
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const O = 'https://www.thewklyn.com', [out, js = '-', W = '1440', ps] = process.argv.slice(2), w = +W, m = w < 768, wait = (x) => new Promise((r) => setTimeout(r, x))
mkdirSync(out, { recursive: true })
const bin = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/opt/pw-browsers/chromium'].find(existsSync)
const port = 9300 + Math.floor(Math.random() * 600), ch = spawn(bin, ['--headless=new', '--no-first-run', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'wksv-'))}`, 'about:blank'], { stdio: 'ignore' })
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await wait(250); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => 0) }
  const s = new WebSocket(t.webSocketDebuggerUrl), q = {}; let n = 0
  await new Promise((r) => (s.onopen = r))
  const c = (method, params = {}) => new Promise((r) => { q[++n] = r; s.send(JSON.stringify({ id: n, method, params })) })
  s.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id) { q[d.id](d.result || d); delete q[d.id] } else if (d.method === 'Fetch.requestPaused') give(d.params) }
  const give = async (d) => {
    let b = null
    if (/wk-street/.test(d.request.url)) b = readFileSync(js, 'utf8')
    else { b = await fetch(d.request.url).then((r) => r.text()); for (const [x, y] of JSON.parse(readFileSync(process.env.COPY, 'utf8'))) { const k = b.split(x).length - 1; if (k !== 1) console.log('COPY', k, x.slice(0, 30)); b = b.replace(x, () => y) } }
    c('Fetch.fulfillRequest', { requestId: d.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/javascript; charset=utf-8' }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(b).toString('base64') })
  }
  const ev = async (x) => { const r = await c('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description || '').slice(0, 200) : r.result?.value }
  await c('Page.enable'); await c('Emulation.setDeviceMetricsOverride', { width: w, height: m ? 844 : 900, deviceScaleFactor: process.env.FULL ? 2 : 1, mobile: m })
  const pt = [...(js !== '-' ? ['*wk-street*'] : []), ...(process.env.COPY ? ['*wk-plan*'] : [])]; if (pt.length) await c('Fetch.enable', { patterns: pt.map((urlPattern) => ({ urlPattern })) })
  let pages = ps ? ps.split(',') : null
  if (!pages) {
    await c('Page.navigate', { url: O + '/' }); await wait(7000)
    const g = await ev(`(async()=>{const S=new Set(['/']),V={};const add=h=>{try{const u=new URL(h,location.origin);if(u.host!==location.host)return;const b=u.pathname.replace(/\\/+$/,'')||'/';if(/\\.(xml|jpg|png|js|css)$/.test(b)||/^\\/(login|logout|admin|shop_)/.test(b))return;if(u.searchParams.get('bmode')==='view'){const k=b.toLowerCase();(V[k]=V[k]||[]).push(b+'/?bmode=view&idx='+u.searchParams.get('idx'))}else S.add(b)}catch(e){}};
document.querySelectorAll('a[href]').forEach(a=>add(a.getAttribute('href')));
const rd=async(x,d)=>{const t=await fetch(x).then(r=>r.text()).catch(()=>'');for(const k of t.matchAll(/<loc>(.*?)<\\/loc>/g)){const l=k[1].replace(/&amp;/g,'&');if(/sitemap|\\.xml/.test(l)&&d<2)await rd(l.replace(/^https?:\\/\\/[^/]+/,''),d+1);else add(l)}};await rd('/sitemap.xml',0);
return {S:[...S],V:Object.fromEntries(Object.entries(V).map(([k,v])=>[k,[v.length,v[0],v[v.length-1]]]))}})()`)
    console.log('PAGES', JSON.stringify(g)); pages = [...g.S, ...Object.values(g.V || {}).map((v) => v[1])]
  }
  for (const p of pages) {
    await c('Page.navigate', { url: O + p }); await wait(6000)
    await ev(`(async()=>{for(let y=0;y<Math.min(document.body.scrollHeight,16000);y+=900){scrollTo(0,y);await new Promise(r=>setTimeout(r,60))}})()`); await wait(1800)
    console.log(w, p, await ev(`(()=>{const vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>20&&r.height>12&&c.visibility!=='hidden'&&+c.opacity>.05&&e.checkVisibility()},F=document.getElementById('doz_footer_wrap'),H=document.getElementById('doz_header_wrap'),o=[];
document.querySelectorAll('a,button,[role=button]').forEach(e=>{if(F&&F.contains(e)||H&&H.contains(e)||e.closest('header,.wk-sub-dim'))return;const x=(e.innerText||e.getAttribute('aria-label')||'').replace(/\\s+/g,' ').trim(),h=e.getAttribute('href')||'';if(!(/inquiry|^tel:|^mailto:/i.test(h)||/문의|상담|의뢰|신청|참여|contact/i.test(x))||!vis(e))return;const r=e.getBoundingClientRect();let b=e;while(b.parentElement&&b.parentElement!==document.body&&b.parentElement.getBoundingClientRect().height<420)b=b.parentElement;
o.push({y:Math.round(r.top+scrollY),wh:Math.round(r.width)+'x'+Math.round(r.height),t:x.slice(0,70),h:h.slice(0,60),cls:(e.id?'#'+e.id:'')+'.'+String(e.className).split(' ').slice(0,2).join('.'),box:(b.id?'#'+b.id:'')+'.'+String(b.className).split(' ').slice(0,2).join('.')+' '+(b.innerText||'').replace(/\\s+/g,' ').slice(0,90)})});
const f=F?F.getBoundingClientRect().top+scrollY:0,z=document.querySelector('#wk-inqz a,#wkv2 a.c-inq');
return JSON.stringify({url:location.pathname,title:document.title.slice(0,60),h1:[...document.querySelectorAll('h1')].map(e=>e.innerText.trim().slice(0,40)),len:document.body.innerText.length,H:document.documentElement.scrollHeight,foot:Math.round(f),box:z?Math.round(z.getBoundingClientRect().bottom+scrollY):null,over:document.documentElement.scrollWidth-innerWidth,cta:o})})()`))
    if (ps || p === '/inquiry') writeFileSync(join(out, p.replace(/[^a-zA-Z0-9]+/g, '-') + '-' + w + '.png'), Buffer.from((await c('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!process.env.FULL, ...(process.env.FULL ? { clip: { x: 0, y: 0, width: w, height: Math.min(8000, await ev('document.documentElement.scrollHeight')), scale: 1 } } : {}) })).data, 'base64'))
  }
} finally { ch.kill() }

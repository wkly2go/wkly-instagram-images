// 실제 쪽에 새 wk-street.js 를 얹어 맨 아래 문의 상자와 홈 '팝업 현황' 바탕을 재고 사진을 찍음(로그인 없음 · 저장이나 전송 없음).
// node check-inq.mjs <결과 폴더> [js 파일 또는 - (운영 그대로)] [폭,…] [쪽,…]
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const V = (b, i) => `/${b}/?bmode=view&idx=${i}`
const [out, js = '-', ws = '1440,390', ps] = process.argv.slice(2), pages = ps ? ps.split(',') : ['/', '/schedule', '/POPUP-ITEMS', '/space', '/trend', '/interview', '/popup-portfolio', '/report', '/feature', '/inquiry', V('POPUP-ITEMS', 177382368), V('trend', 177397977), V('interview', 177430525), V('space', 177397988), V('schedule', 177382341)]
mkdirSync(out, { recursive: true })
const bin = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/opt/pw-browsers/chromium'].find(existsSync), wait = (ms) => new Promise((r) => setTimeout(r, ms))
await Promise.all(ws.split(',').map(Number).map(async (w, k) => {
  const port = 9400 + k * 7 + Math.floor(Math.random() * 300) * 20, ch = spawn(bin, ['--headless=new', '--no-first-run', '--hide-scrollbars', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'wkiq-'))}`, 'about:blank'], { stdio: 'ignore' })
  try {
    let t; for (let i = 0; i < 40 && !t; i++) { await wait(250); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => 0) }
    const s = new WebSocket(t.webSocketDebuggerUrl), q = {}, errs = []; let n = 0
    await new Promise((r) => (s.onopen = r))
    s.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { q[m.id](m.result || m); delete q[m.id] } else if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 120)) }
    const c = (method, params = {}) => new Promise((r) => { q[++n] = r; s.send(JSON.stringify({ id: n, method, params })) })
    const ev = async (x) => { const r = await c('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description || '').slice(0, 200) : r.result?.value }
    const shot = async (f) => writeFileSync(join(out, f), Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    const m = w < 768; await c('Page.enable'); await c('Runtime.enable')
    await c('Emulation.setDeviceMetricsOverride', { width: w, height: m ? 844 : 900, deviceScaleFactor: 2, mobile: m }); await c('Emulation.setTouchEmulationEnabled', { enabled: m })
    for (const p of pages) {
      errs.length = 0; await c('Page.navigate', { url: 'https://www.thewklyn.com' + p }); await wait(7000)
      const b = errs.length
      if (js !== '-') { await ev(`document.getElementById('wk-street-css')?.remove();document.querySelectorAll('.wk-inqm,#wk-inqz').forEach(e=>e.remove());document.documentElement.classList.remove('wk-inqm-on','wk-inqm-sp','wk-inqm-pf');document.getElementById('doz_footer_wrap').style.removeProperty('margin-top')`); await ev(readFileSync(js, 'utf8') + ';0') }
      await ev(`document.head.insertAdjacentHTML('beforeend','<style>.wk-rpm-dim{display:none!important}</style>')`)
      const sel = p === '/' ? '#wkv2-stat' : p === '/inquiry' ? '#doz_footer_wrap' : '.wk-inqm'
      await ev(`document.querySelector('${sel}')?.scrollIntoView({block:'${p === '/' ? 'center' : 'end'}',behavior:'instant'});0`); await wait(1500)
      if (p !== '/' && p !== '/inquiry') { await ev(`scrollBy({top:${m ? 120 : 150},behavior:'instant'});0`); await wait(900) }
      await shot(`${(p === '/' ? 'home' : p.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-/, ''))}-${w}.png`)
      console.log(w, p, await ev(`(()=>{const R=e=>{const r=e.getBoundingClientRect();return [r.left,r.top+scrollY,r.right,r.bottom+scrollY].map(x=>Math.round(x)).join(',')},a=document.querySelector('${sel}');if(!a)return 'NONE';const x=document.elementFromPoint(...(r=>[r.left+r.width/2,r.top+20])(a.getBoundingClientRect())),
vis=[...document.querySelectorAll('.wk-inqm,.wk-inqw,.w8-cta2,.c-inq,.wi-cta,.wk-cta2')].filter(e=>e.getBoundingClientRect().height>20).map(e=>e.className.split(' ').slice(0,2).join('.')+' '+R(e));
return 'box '+R(a)+' bg '+getComputedStyle(a).backgroundColor+' hit '+!!(x&&a.contains(x))+' | '+[...a.querySelectorAll('.h,.p,.go')].map(e=>e.className+' '+R(e)+' '+getComputedStyle(e).fontSize+' '+getComputedStyle(e).webkitTextFillColor).join(' ; ')+' | visible: '+vis.join(' / ')+' | over '+(document.documentElement.scrollWidth-innerWidth)+' h1 '+document.querySelectorAll('h1').length+' title '+document.title.slice(0,20)})()`), 'errs', b, errs.length)
    }
  } finally { ch.kill() }
}))

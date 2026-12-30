// 포트폴리오 효과 버전 → PDF 낱장 · 표지 · 글 넘침 확인. 설치된 크롬을 창 없이 켜서 쓴다(따로 받는 프로그램 없음)
//   node print.mjs <풀어 둔 폴더> <낱장을 넣을 폴더> <크롬 경로> <공유 링크> <새 현장 이름 JSON> [첫 장] [끝 장]
//   마지막 줄에 { pages, bad } 를 찍는다. bad = 새 현장이나 바뀐 장에서 글이 칸을 넘친 곳
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.avif': 'image/avif', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
/** 첫 장 버튼 자리 (1600 × 900 화면 기준) */
const BUTTON = {
  magazine: { left: 71, top: 539, bg: '#000', fg: '#ffee08', shadow: 'none' },
  photo: { left: 71, top: 651, bg: '#ffee08', fg: '#000', shadow: 'none' },
  nukki: { left: 640, top: 571, bg: '#000', fg: '#fff', shadow: '5px 5px 0 #ff5a36' },
}
/** 종이에 찍히는 크기의 1.3배(125ppi)로 줄인 JPEG 로 바꿔 넣어 파일을 가볍게 한다 */
const DENSITY = 1.3, QUALITY = .66
const wait = ms => new Promise(r => setTimeout(r, ms))

export async function serve(root) {
  const server = http.createServer(async (req, res) => {
    const file = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/$/, '/index.html'))
    if (!file.startsWith(root + path.sep)) { res.writeHead(404).end(); return }
    try { const b = await fs.readFile(file); res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(b) } catch { res.writeHead(404).end() }
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }
}

/** 크롬을 파이프로 조종한다. 포트를 열지 않아 다른 프로그램이 끼어들 수 없다 */
export async function chrome(bin) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wkly-chrome-'))
  const p = spawn(bin, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${home}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--hide-scrollbars', '--force-color-profile=srgb', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const waits = new Map()
  let id = 0, rest = '', gone = null
  const fail = e => { gone = e; for (const w of waits.values()) w.no(e); waits.clear() }
  p.on('error', fail)
  p.on('exit', () => fail(new Error('크롬이 닫혔습니다.')))
  p.stdio[3].on('error', () => {})
  p.stdio[4].setEncoding('utf8').on('data', d => {
    const parts = (rest + d).split('\0')
    rest = parts.pop()
    for (const x of parts) {
      const m = JSON.parse(x), w = waits.get(m.id)
      if (!w) continue
      waits.delete(m.id)
      if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result)
    }
  })
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    if (gone) { no(gone); return }
    const n = ++id
    const t = setTimeout(() => { waits.delete(n); no(new Error(`크롬이 답하지 않습니다: ${method}`)) }, 180e3)
    waits.set(n, { ok: v => { clearTimeout(t); ok(v) }, no: e => { clearTimeout(t); no(e) } })
    p.stdio[3].write(JSON.stringify({ id: n, method, params, sessionId }) + '\0')
  })
  return {
    async page(w, h) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
      const cdp = (m, x) => send(m, x, sessionId)
      await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
      await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
      await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
      const run = async expression => {
        const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
        if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 200))
        return r.result.value
      }
      return { cdp, run, open: async (url, ready) => { await cdp('Page.navigate', { url }); for (let i = 0; i < 100; i++) { await wait(100); if (await run(`document.readyState==='complete'&&(${ready})`).catch(() => false)) return } throw new Error('포트폴리오 화면이 열리지 않습니다.') } }
    },
    async close() { p.kill(); await wait(300); await fs.rm(home, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}) },
  }
}

const COUNT = "(typeof PAGES!=='undefined'?PAGES.length:typeof N!=='undefined'?N:0)"
const SETTLE = `Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode().catch(()=>{}))])`
const SHRINK = `(()=>{const jobs=[];for(const m of document.images){const r=m.getBoundingClientRect();if(!m.src.endsWith('.avif')||r.width<2||!m.naturalWidth)continue;const f=getComputedStyle(m).objectFit,k=Math.min(1,(f==='contain'?Math.min:Math.max)(r.width/m.naturalWidth,r.height/m.naturalHeight)*${DENSITY}),c=document.createElement('canvas');c.width=Math.round(m.naturalWidth*k);c.height=Math.round(m.naturalHeight*k);const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(m,0,0,c.width,c.height);m.src=c.toDataURL('image/jpeg',${QUALITY});jobs.push(m.decode().catch(()=>{}))}return Promise.all(jobs).then(()=>jobs.length)})()`
/** 보이는 글자가 화면이나 제 칸 밖으로 나갔는지 */
const LOOK = names => `(()=>{const t=document.createTreeWalker(document.body,4),R=document.createRange(),names=${JSON.stringify(names)};let n,all='',bad='';while(n=t.nextNode()){const s=n.data.trim(),p=n.parentElement;if(!s||p.closest('script,style,nav'))continue;const c=getComputedStyle(p);if(c.visibility==='hidden'||c.display==='none')continue;R.selectNodeContents(n);for(const r of R.getClientRects()){if(r.width<1||r.height<1)continue;const x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>innerWidth||y>innerHeight)continue;all+=s+' ';if(r.right>innerWidth+1||r.bottom>innerHeight+1)bad=bad||s;for(let q=p;q&&q!==document.body;q=q.parentElement){const g=getComputedStyle(q);if(g.overflow!=='visible'){const b=q.getBoundingClientRect();if(r.bottom>b.bottom+3||r.right>b.right+3||r.left<b.left-3)bad=bad||s}}}}return names.some(x=>all.includes(x))&&bad?bad.slice(0,30):''})()`

/** 정한 폭에서 새 현장이 든 장만 글이 넘치는지 본다 */
export async function check(browser, url, names, w, h) {
  const p = await browser.page(w, h), bad = []
  await p.open(`${url}/index.html`, COUNT)
  const n = await p.run(COUNT)
  for (let i = 0; i < n; i++) {
    await p.run(`(window.go||go)(${i})`)
    await wait(60)
    const s = await p.run(LOOK(names))
    if (s) { await wait(900); const again = await p.run(LOOK(names)); if (again) bad.push(`${w}x${h} ${i + 1}쪽: ${again}`) }
  }
  return bad
}

export async function print(browser, url, out, { kind, link, names, from = 0, to = Infinity }) {
  const p = await browser.page(1600, 900), bad = []
  await p.open(`${url}/index.html?print#s${from}`, COUNT)
  await p.run(`document.head.insertAdjacentHTML('beforeend','<style>@page{size:1600px 900px;margin:0}.al,.tp{display:none!important}*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}</style>')`)
  await wait(600)
  await p.run("dispatchEvent(new Event('resize'))")
  const total = await p.run(COUNT), b = BUTTON[kind]
  for (let n = from; n < Math.min(to, total); n++) {
    await p.run(`(window.go||go)(${n})`)
    await wait(350)
    await p.run(SETTLE)
    if (n === 0 && link) await p.run(`document.body.insertAdjacentHTML('beforeend',${JSON.stringify(`<a id="wk-live" href="${link}" style="position:fixed;z-index:99999;left:${b.left}px;top:${b.top}px;width:320px;height:61px;background:${b.bg};color:${b.fg};box-shadow:${b.shadow};font:800 26.7px/61px P;letter-spacing:-.02em;display:flex;align-items:center;justify-content:center;gap:15px;white-space:nowrap;text-decoration:none"><svg width="20" height="23" viewBox="0 0 15 17"><path d="M0 0L15 8.5L0 17Z" fill="${b.fg}"/></svg><span>움직이는 버전 보기</span></a>`)})`)
    const s = await p.run(LOOK(names))
    if (s) bad.push(`PDF ${n + 1}쪽: ${s}`)
    await p.run(SHRINK)
    const { data } = await p.cdp('Page.printToPDF', { paperWidth: 1600 / 96, paperHeight: 900 / 96, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, printBackground: true, pageRanges: '1' })
    await fs.writeFile(path.join(out, `${String(n).padStart(3, '0')}.pdf`), Buffer.from(data, 'base64'))
    if (n === 0) await p.run("document.getElementById('wk-live')?.remove()")
  }
  return { pages: total, bad }
}

/** 카드에 보이는 표지 */
export async function cover(browser, url, file) {
  const p = await browser.page(1280, 720)
  await p.open(`${url}/index.html`, COUNT)
  await p.run(SETTLE)
  await wait(2500)
  const { data } = await p.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 82 })
  await fs.writeFile(file, Buffer.from(data, 'base64'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, out, bin, kind, link, names, from, to] = process.argv.slice(2)
  const s = await serve(path.resolve(root)), b = await chrome(bin)
  try { console.log(JSON.stringify(await print(b, s.url, out, { kind, link, names: JSON.parse(names), from: from ? +from : 0, to: to ? +to : Infinity }))) } finally { await b.close(); s.close() }
}

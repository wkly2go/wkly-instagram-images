// 포트폴리오 자동 업데이트 — 맥 처리기 쪽 (2026-12-27 대표 '자동 업데이트 버튼을 넣어서 자동으로 제작되고 수정되게')
//  인트라넷에서 '이대로 만들기'를 누르면: 지금 효과 버전 세 개를 받음 → 새 현장을 넣음(build.py) → 글 넘침 확인 · PDF 인쇄(print.mjs) → 자료실과 드라이브에 올림
//  글 · 주소 · 권한은 서버 함수 portfolio-update 가 정한다. 여기서는 받은 것으로 만들기만 하고 AI 를 부르지 않는다. PPT 는 만들지 않는다
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { check, chrome, cover, print, serve } from './print.mjs'

const run = promisify(execFile)
const HERE = path.dirname(fileURLToPath(import.meta.url))
export const CHROMES = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/opt/pw-browsers/chromium']
/** 새 현장이 든 장을 이 폭에서도 본다 (넓은 화면 · 작은 노트북) */
const VIEWS = [[1440, 900], [1100, 760]]
const MAX_PHOTO = 40 * 1024 * 1024

async function download(url, file, max) {
  const r = await fetch(url, { signal: AbortSignal.timeout(180e3) })
  if (!r.ok) throw new Error(`파일을 받지 못했습니다 (${r.status})`)
  if (Number(r.headers.get('content-length') ?? 0) > max) throw new Error('받을 파일이 너무 큽니다.')
  const b = Buffer.from(await r.arrayBuffer())
  if (b.length > max) throw new Error('받을 파일이 너무 큽니다.')
  await fs.writeFile(file, b)
}
async function upload(url, file, mime, method = 'PUT') {
  const r = await fetch(url, { method, headers: { 'Content-Type': mime }, body: await fs.readFile(file), signal: AbortSignal.timeout(600e3) })
  if (!r.ok) throw new Error(`올리지 못했습니다 (${r.status})`)
  return r
}

/** ctx: { python, fonts, chrome, call(action, body), log } */
export async function make(job, ctx) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wkly-portfolio-'))
  const py = async (...a) => {
    try { return JSON.parse((await run(ctx.python, ['-m', 'portfolio.build', ...a], { cwd: path.dirname(HERE), maxBuffer: 1 << 24, timeout: 900e3 })).stdout.trim().split('\n').pop()) } catch (e) { throw new Error(String(e.stderr || e.message).trim().split('\n').pop().slice(0, 200)) }
  }
  const step = s => { ctx.log('포트폴리오:', s); return ctx.call('progress', { step: s }).catch(() => {}) }
  try {
    const photos = path.join(tmp, 'photos')
    await fs.mkdir(photos)
    const items = []
    for (const it of job.items) {
      const files = await Promise.all(it.photos.map(async (u, n) => { const f = path.join(photos, `${it.idx}-${n}`); await download(u, f, MAX_PHOTO); return f }))
      items.push({ ...it, files })
    }
    let at = 0
    // 하나가 실패해도 나머지가 끝난 뒤에 치운다 (쓰는 중인 폴더를 지우면 진짜 까닭이 가려진다)
    const names = items.map(i => i.ko), tried = await Promise.allSettled(job.decks.map(async (d, n) => {
      const root = path.join(tmp, `d${n}`), zip = path.join(tmp, `${n}.zip`), web = path.join(tmp, `${n}.web.zip`), pdf = path.join(tmp, `${n}.pdf`), sheets = path.join(tmp, `s${n}`)
      await download(d.url, zip, 60 * 1024 * 1024)
      const st = await py('open', zip, root)
      const jobFile = path.join(tmp, `${n}.json`)
      await fs.writeFile(jobFile, JSON.stringify({ month: job.month, items: items.map((i, k) => ({ ...i, key: st.next + k })) }))
      const got = await py('put', root, jobFile, ctx.fonts)
      // 버전마다 크롬을 따로 켠다: 한 크롬에 탭을 여럿 열면 뒤에 가린 탭은 맥에서 사진을 풀지 않아 멈춘다(2026-12-27 맥미니)
      const s = await serve(root), browser = await chrome(ctx.chrome)
      try {
        const bad = []
        if (names.length) for (const [w, h] of VIEWS) bad.push(...await check(browser, s.url, names, w, h))
        if (bad.length) throw new Error(`글이 칸을 넘칩니다. 글을 줄여 주세요: ${bad[0]}`)
        await fs.mkdir(sheets)
        const p = await print(browser, s.url, sheets, { kind: got.kind, link: d.link, names })
        if (p.bad.length) throw new Error(`글이 칸을 넘칩니다. 글을 줄여 주세요: ${p.bad[0]}`)
        await cover(browser, s.url, path.join(root, 'cover.jpg'))
        const z = await py('pack', root, web)
        await py('pdf', sheets, pdf, d.title)
        await step(`${job.decks.length}개 중 ${++at}개를 만들었습니다`)
        return { d, web, pdf, pages: p.pages, count: got.count, shrunk: z.shrunk }
      } finally { await browser.close(); s.close() }
    }))
    const broken = tried.find(t => t.status === 'rejected')
    if (broken) throw broken.reason
    const made = tried.map(t => t.value)
    await step('자료실과 드라이브에 올리는 중')
    const list = await Promise.all(made.flatMap(m => [[m.d.web, m.web, m.pages], [m.d.pdf, m.pdf, m.pages]]).map(async ([id, file, pages]) => ({ id, file, pages, size: (await fs.stat(file)).size })))
    const { files } = await ctx.call('sign', { files: list.map(({ id, size }) => ({ id, size })) }), out = []
    for (const f of files) {
      const { file, pages } = list.find(x => x.id === f.id)
      await upload(f.url, file, f.mime)
      // 드라이브가 막혀도 만든 것은 버리지 않는다. 카드에 '드라이브에 저장' 단추가 남는다
      const drive = f.drive ? await upload(f.drive, file, f.mime).then(async r => (await r.json()).id).catch(() => null) : null
      out.push({ id: f.id, pages, drive })
    }
    return { files: out, count: made[0]?.count ?? 0, shrunk: Math.max(0, ...made.map(m => m.shrunk)) }
  } finally { await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5 }) }
}

/** 만들 것이 있으면 하나 만든다. 처리기가 1분마다 부른다 */
export async function portfolioTick({ rpc, url, anon, token, python, fonts, chrome: bin = CHROMES.find(existsSync), log }) {
  if (!await rpc('agent_portfolio_pending', {})) return false
  const post = async (action, body = {}) => {
    const r = await fetch(`${url}/functions/v1/portfolio-update`, { method: 'POST', headers: { apikey: anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action, ...body }), signal: AbortSignal.timeout(120e3) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error || `서버 오류 ${r.status}`)
    return j
  }
  const { job } = await post('claim')
  if (!job) return false
  const call = (action, body) => post(action, { id: job.id, ...body })
  try {
    if (!bin) throw new Error('이 컴퓨터에 크롬이 없습니다.')
    log(`포트폴리오 만들기 시작: 새 현장 ${job.items.length}곳`)
    await call('done', await make(job, { python, fonts, chrome: bin, call, log }))
    log('포트폴리오를 새로 바꿨습니다.')
  } catch (e) {
    log('포트폴리오 실패:', e.message)
    await call('fail', { error: e.message }).catch(() => {})
  }
  return true
}

#!/usr/bin/env node
// 화면 검사 — 체험 모드로 메뉴 · 탭을 모두 열어 CLAUDE.md '텍스트 정렬이 가장 중요한 규칙'을 잽니다.
//   글자가 세로로 쪼개짐 · 낱말/숫자/금액 중간 끊김 · 잘림(말줄임 없이) · 글자 겹침 · 옆으로 미는 스크롤 ·
//   화면 밖으로 나감 · 화면 오류 · 이름 없는 아이콘 단추 · 작은 누르기 칸(휴대폰) · 아주 작은 글자 · 낮은 대비
// 쓰는 법 (erp 폴더에서):
//   npm run check:screens                       모든 메뉴 × 1440 · 1100 · 390
//   npm run check:screens -- --routes=/,/projects --widths=1440,390 --shots
//   --no-tabs  탭은 누르지 않음 · --port=5191 · --out=<폴더>(기본 screen-audit-out)
// 결과: <out>/report.json (모든 항목) · <out>/summary.md (화면별 요약) · --shots 면 <out>/shots/*.png
// 개발 서버(체험 모드)를 직접 띄우고 끝나면 닫습니다. 운영 자료는 읽지 않습니다.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const arg = (name, fallback) => {
  const hit = process.argv.find(a => a === `--${name}` || a.startsWith(`--${name}=`))
  if (!hit) return fallback
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : true
}

const ROUTES = [
  // 프로젝트 화면은 위쪽 탭(목록 · 일정표 · 결제 대장 …)을 누르며 모두 봄
  '/', '/plan?v=year', '/plan?v=month', '/plan?v=week', '/my', '/research', '/approvals', '/projects', '/chat', '/drive', '/boards', '/company', '/team', '/clients',
  '/sales', '/leads', '/ads', '/gov', '/site', '/design', '/design-orders', '/design-cards', '/design-prices', '/ilwi', '/design-vendors',
  '/design-materials', '/design-learn', '/agents', '/ledger', '/connect', '/hr', '/hr?tab=leave', '/hr?tab=attendance', '/hr?tab=intern', '/hr?tab=docs', '/hr?tab=pay', '/hr?tab=duty', '/admin', '/help', '/download', '/vote', '/review', '/review?edit=demo-interview', '/review?s=make', '/review?s=lab', '/review?m=creative', '/review?s=ads&tab=plan', '/review?s=check', '/review?s=post', '/review?s=trash', '/review?s=ads&ad=demo-ad', '/review?s=ads&new=demo-4', '/ads?tab=summary', '/ads?tab=studio', '/ads?tab=seo', '/ads?tab=autopilot',
  'detail:오브제 위크', 'detail:한남 플래그십',
]

const port = Number(arg('port', 5191))
const base = `http://127.0.0.1:${port}`
const routes = arg('routes', '') ? String(arg('routes')).split(',') : ROUTES
const widths = String(arg('widths', '1440,1100,390')).split(',').map(Number)
const shots = !!arg('shots', false)
const withTabs = !arg('no-tabs', false)
const out = String(arg('out', 'screen-audit-out'))
const verbose = !!arg('verbose', false)
const t0 = Date.now()
const log = (...a) => { if (verbose) console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a) }
mkdirSync(join(out, 'shots'), { recursive: true })

// ---- 화면 안에서 재는 함수 (브라우저에서 돎) ----
function auditPage({ touch }) {
  const vw = document.documentElement.clientWidth
  const res = { pageOverflow: Math.max(0, document.documentElement.scrollWidth - vw), hscroll: [], cut: [], split: [], broken: [], long: [], clipped: [], vclipped: [], ellipsis: [], overlap: [], noname: [], small: [], tiny: [], contrast: [], fieldclip: [], won: [], loading: 0 }
  const main = document.querySelector('#wkly-main') ?? document.body
  const cls = el => {
    const c = typeof el.className === 'string' ? el.className : el.className?.baseVal ?? ''
    return c.trim().split(/\s+/).filter(Boolean).filter(x => !/^(t-|tx-)/.test(x)).slice(0, 2).join('.')
  }
  const name = el => {
    const parts = []
    let e = el
    for (let i = 0; e && e !== document.body && i < 4; i++, e = e.parentElement) {
      const c = cls(e)
      parts.unshift(e.tagName.toLowerCase() + (c ? `.${c}` : ''))
    }
    return parts.join(' > ')
  }
  const shown = el => !el.checkVisibility || el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())
  const snip = s => s.replace(/\s+/g, ' ').trim().slice(0, 48)
  const styleOf = new Map()
  const css = el => { let s = styleOf.get(el); if (!s) { s = getComputedStyle(el); styleOf.set(el, s) } return s }
  const scrollers = new Set()
  const clipOf = new Map()
  // 보이는 영역 = 넘침을 가리는 조상들의 안쪽 영역을 모두 겹친 것
  const clipRect = el => {
    if (clipOf.has(el)) return clipOf.get(el)
    const p = el.parentElement
    let rect = p && p !== document.documentElement ? clipRect(p) : { left: 0, top: -1e9, right: vw, bottom: 1e9, scroll: false }
    if (p && p !== document.documentElement && p !== document.body) {
      const s = css(p)
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const r = p.getBoundingClientRect()
        const left = r.left + p.clientLeft
        const top = r.top + p.clientTop
        const box = { left, top, right: left + p.clientWidth, bottom: top + p.clientHeight }
        const sx = s.overflowX === 'auto' || s.overflowX === 'scroll'
        rect = {
          left: s.overflowX === 'visible' ? rect.left : Math.max(rect.left, box.left),
          right: s.overflowX === 'visible' ? rect.right : Math.min(rect.right, box.right),
          top: s.overflowY === 'visible' ? rect.top : Math.max(rect.top, box.top),
          bottom: s.overflowY === 'visible' ? rect.bottom : Math.min(rect.bottom, box.bottom),
          scroll: rect.scroll || sx,
        }
      }
    }
    clipOf.set(el, rect)
    return rect
  }
  const els = [...main.querySelectorAll('*')]
  for (const el of els) {
    if (el.closest('svg, canvas, .excalidraw, [data-audit-skip]')) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    const s = css(el)
    if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2 && shown(el)) {
      scrollers.add(el)
      res.hscroll.push({ el: name(el), sw: el.scrollWidth, cw: el.clientWidth })
    }
    const text = ownText(el)
    const interactive = el.matches('button, a[href], input, select, textarea, [role=button], [role=tab]')
    if (!text && !interactive) continue
    if (!shown(el)) continue
    const clip = clipRect(el)
    if (!clip.scroll && r.right > clip.right + 2 && r.left < clip.right - 2 && r.bottom > clip.top && r.top < clip.bottom) {
      res.cut.push({ el: name(el), text: snip(el.innerText || el.value || el.getAttribute('aria-label') || ''), over: Math.round(r.right - clip.right) })
    }
    if (text) {
      if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) {
        const item = { el: name(el), text: snip(el.innerText), title: !!(el.closest('[title]') || el.getAttribute('aria-label')) }
        if (s.textOverflow === 'ellipsis') res.ellipsis.push(item)
        else res.clipped.push(item)
      }
      if ((s.overflowY === 'hidden' || s.overflowY === 'clip') && el.clientHeight > 10 && el.scrollHeight > el.clientHeight + 3 && s.webkitLineClamp === 'none' && !/^-webkit-box$/.test(s.display)) {
        res.vclipped.push({ el: name(el), text: snip(el.innerText), sh: el.scrollHeight, ch: el.clientHeight })
      }
      const fs = parseFloat(s.fontSize)
      if (fs < 12) res.tiny.push({ el: name(el), text: snip(el.innerText), size: fs })
    }
    // 입력 칸 · 고르기 칸 높이가 글자보다 낮아 위아래가 잘림
    if (el.matches('select, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=hidden])')) {
      // 고르기 칸(select)은 글자를 안쪽 칸(여백 뺀 곳)에서 자르고, 입력 칸은 여백까지 보여 줌
      const inner = el.tagName === 'SELECT' ? el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) : el.clientHeight
      const fs = parseFloat(s.fontSize)
      if (el.clientHeight > 0 && inner < fs * 1.3) res.fieldclip.push({ el: name(el), text: snip(el.value || el.selectedOptions?.[0]?.text || el.placeholder || ''), inner: Math.round(inner), fs })
    }
    if (interactive && !el.matches('input, select, textarea')) {
      const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.querySelector('img[alt]')?.getAttribute('alt') || '').trim()
      const labelled = el.getAttribute('aria-labelledby')
      if (!label && !labelled) res.noname.push({ el: name(el) })
      if (touch && (r.width < 32 || r.height < 32)) {
        const inline = el.tagName === 'A' && el.parentElement && ownText(el.parentElement)
        if (!inline) res.small.push({ el: name(el), w: Math.round(r.width), h: Math.round(r.height), text: snip(label) })
      }
    }
  }
  // 글자 줄 · 낱말 끊김 · 겹침 · 대비
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  const lines = []
  const seenContrast = new Set()
  const lum = c => {
    const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
  }
  // color-mix 로 만든 색은 'color(srgb 0.87 …)' 처럼 0~1 로 나옴
  const rgba = str => { const m = str.match(/[\d.]+/g); if (!m) return null; const k = str.startsWith('color(srgb') ? 255 : 1; return [+m[0] * k, +m[1] * k, +m[2] * k, m[3] === undefined ? 1 : +m[3]] }
  const bgOf = el => {
    for (let e = el; e; e = e.parentElement) {
      const s = css(e)
      if (s.backgroundImage && s.backgroundImage !== 'none') return null
      const c = rgba(s.backgroundColor)
      if (c && c[3] > 0.6) return c
    }
    return [255, 255, 255, 1]
  }
  let nodeIndex = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const data = node.data
    if (!data.trim()) continue
    const el = node.parentElement
    if (!el || el.closest('svg, canvas, textarea, script, style, .excalidraw, [data-audit-skip], [aria-hidden=true]')) continue
    if (!shown(el)) continue
    const s = css(el)
    if (/^pre/.test(s.whiteSpace) && el.closest('pre, code')) continue
    range.selectNodeContents(node)
    const rects = [...range.getClientRects()].filter(r => r.width > 0.5 && r.height > 0.5)
    if (!rects.length) continue
    // 글자를 감싼 요소 자신이 넘침을 가리면(말줄임 등) 그 안쪽까지만 보임
    let clip = clipRect(el)
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
      const b = el.getBoundingClientRect()
      const left = b.left + el.clientLeft, top = b.top + el.clientTop
      clip = {
        left: s.overflowX === 'visible' ? clip.left : Math.max(clip.left, left),
        right: s.overflowX === 'visible' ? clip.right : Math.min(clip.right, left + el.clientWidth),
        top: s.overflowY === 'visible' ? clip.top : Math.max(clip.top, top),
        bottom: s.overflowY === 'visible' ? clip.bottom : Math.min(clip.bottom, top + el.clientHeight),
        scroll: clip.scroll,
      }
    }
    const idx = nodeIndex++
    for (const r0 of rects) {
      const r = { left: Math.max(r0.left, clip.left), right: Math.min(r0.right, clip.right), top: Math.max(r0.top, clip.top), bottom: Math.min(r0.bottom, clip.bottom), height: r0.height }
      if (r.right - r.left < 2 || r.bottom - r.top < 2) continue
      lines.push({ idx, el, r })
    }
    const tops = new Set(rects.map(r => Math.round(r.top / 3)))
    if (tops.size > 1) {
      for (const m of data.matchAll(/\S+/g)) {
        const token = m[0]
        if (token.length < 2) continue
        range.setStart(node, m.index)
        range.setEnd(node, m.index + token.length)
        const tr = [...range.getClientRects()].filter(r => r.width > 0.5)
        const lineTops = new Set(tr.map(r => Math.round(r.top / 3)))
        if (lineTops.size < 2) continue
        // 괄호 · 가운뎃점 · 빗금 · 쉼표(숫자 사이 말고) 앞뒤에서 줄이 바뀌는 것은 정상 — 그 사이 조각이 끊길 때만
        let cutInside = false
        for (const seg of token.matchAll(/[^·()\[\]/]+/g)) {
          const parts = seg[0].split(/,(?!\d)/)
          let at = m.index + seg.index
          for (const part of parts) {
            if (part.length >= 2) {
              range.setStart(node, at)
              range.setEnd(node, at + part.length)
              const pr = new Set([...range.getClientRects()].filter(r => r.width > 0.5).map(r => Math.round(r.top / 3)))
              if (pr.size > 1) cutInside = true
            }
            at += part.length + 1
          }
        }
        if (!cutInside) continue
        const item = { el: name(el), token: token.slice(0, 40), lines: lineTops.size }
        if (token.length >= 3 && lineTops.size >= Math.min(token.length, 3) && tr.every(r => r.width < parseFloat(s.fontSize) * 2.2)) res.split.push(item)
        else if (token.length > 24 || /^https?:/.test(token)) res.long.push(item)
        else res.broken.push(item)
      }
    }
    // 대비 (글자색 vs 바탕)
    const fg = rgba(s.color)
    const bg = el.closest(':disabled, [aria-disabled=true]') ? null : bgOf(el)
    if (fg && bg) {
      const a = fg[3]
      const mix = [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a))
      const L1 = lum(mix), L2 = lum(bg)
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
      const big = parseFloat(s.fontSize) >= 18.5 || (parseFloat(s.fontSize) >= 14 && +s.fontWeight >= 700)
      if (ratio < (big ? 2.4 : 3)) {
        const key = `${s.color}|${bg.join(',')}|${cls(el)}`
        if (!seenContrast.has(key)) { seenContrast.add(key); res.contrast.push({ el: name(el), text: snip(data), ratio: Math.round(ratio * 100) / 100, color: s.color }) }
      }
    }
    // 금액은 숫자와 콤마만 (CLAUDE.md 2026-12-13) — '13,500,000원' · '4,500만원' · '1억' 꼴
    for (const m of data.matchAll(/\d[\d,]*(?:\.\d+)?\s?(?:원(?![가-힣]{2})|만\s?원|억)/g)) {
      if (/^\d{1,2}\s?원$/.test(m[0])) continue
      res.won.push({ el: name(el), text: snip(data), hit: m[0] })
    }
    if (/불러오는 중/.test(data)) res.loading++
  }
  // 겹침: 다른 글자 조각끼리 3px 넘게 겹치면
  const grid = new Map()
  const cell = 64
  for (const line of lines) {
    const { r } = line
    for (let gx = Math.floor(r.left / cell); gx <= Math.floor(r.right / cell); gx++) {
      for (let gy = Math.floor(r.top / cell); gy <= Math.floor(r.bottom / cell); gy++) {
        const k = `${gx},${gy}`
        const list = grid.get(k)
        if (list) list.push(line); else grid.set(k, [line])
      }
    }
  }
  const pairs = new Set()
  for (const list of grid.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j]
        if (a.idx === b.idx) continue
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (w <= 3 || h <= Math.min(a.r.height, b.r.height) * 0.35) continue
        const key = a.idx < b.idx ? `${a.idx}-${b.idx}` : `${b.idx}-${a.idx}`
        if (pairs.has(key)) continue
        pairs.add(key)
        res.overlap.push({ a: name(a.el), b: name(b.el), at: snip(`${a.el.innerText} ⟂ ${b.el.innerText}`) })
      }
    }
  }
  for (const k of Object.keys(res)) if (Array.isArray(res[k]) && res[k].length > 60) res[k] = res[k].slice(0, 60)
  return res
}

const startServer = () => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } })
  let done = false
  const onData = chunk => {
    if (!done && /Local:|ready in/i.test(String(chunk))) { done = true; resolve(child) }
  }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)
  child.on('exit', code => { if (!done) reject(new Error(`개발 서버가 멈췄습니다 (${code})`)) })
  setTimeout(() => { if (!done) reject(new Error('개발 서버가 60초 안에 뜨지 않았습니다')) }, 60_000)
})

const settle = async page => {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(450)
}

const signIn = async page => {
  await page.goto(`${base}/`)
  await settle(page)
  const enter = page.getByRole('button', { name: /관리자 \(대표\)로 입장/ })
  if (await enter.count()) { await enter.first().click(); await settle(page) }
}

const openRoute = async (page, route) => {
  if (route.startsWith('detail:')) {
    await page.goto(`${base}/projects?view=list&status=all`)
    await settle(page)
    const hit = page.locator('#wkly-main').getByText(route.slice(7), { exact: false }).first()
    if (!(await hit.count())) return false
    await hit.click()
    await settle(page)
    return true
  }
  await page.goto(base + route)
  await settle(page)
  return true
}

const safeName = s => s.replace(/[^a-zA-Z0-9가-힣_-]+/g, '_').slice(0, 80)

const main = async () => {
  const server = await startServer()
  log('server up')
  const browser = await chromium.launch()
  const report = []
  try {
    await Promise.all(widths.map(async width => {
      const touch = width <= 640
      const context = await browser.newContext({ viewport: { width, height: touch ? 844 : width >= 1400 ? 900 : 800 }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
      const page = await context.newPage()
      let errors = []
      // 이 작업 환경에서 막힌 바깥 주소(글꼴 · 날씨)는 화면 오류가 아님
      page.on('console', m => { if (m.type() === 'error' && !/net::ERR_(TUNNEL|PROXY|NAME|INTERNET|CONNECTION)/.test(m.text())) errors.push(m.text().slice(0, 300)) })
      page.on('pageerror', e => errors.push(`pageerror: ${String(e.message).slice(0, 300)}`))
      log(width, 'sign in')
      await signIn(page)
      log(width, 'signed in')
      const record = async (route, tab) => {
        log(width, route, tab, 'measure')
        const res = await page.evaluate(auditPage, { touch }).catch(e => ({ fail: String(e.message).slice(0, 200) }))
        report.push({ route, tab, width, errors, ...res })
        if (shots) await page.screenshot({ path: join(out, 'shots', `${safeName(route)}${tab ? `__${safeName(tab)}` : ''}__${width}.png`), fullPage: false }).catch(() => {})
        errors = []
      }
      for (const route of routes) {
        errors = []
        const ok = await openRoute(page, route).catch(() => false)
        if (!ok) { report.push({ route, width, missing: true }); continue }
        await record(route, '')
        if (!withTabs) continue
        // 본문 안의 탭을 하나씩 눌러 봄 (한 겹 + 그 안의 탭 한 겹)
        const tabNames = async () => page.locator('#wkly-main [role=tab]').evaluateAll(list => list.filter(el => el.checkVisibility()).map(el => (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean))
        const first = [...new Set(await tabNames())].slice(0, 14)
        const seen = new Set(first)
        for (const t of first) {
          const loc = page.locator('#wkly-main [role=tab]').filter({ hasText: t }).first()
          if (!(await loc.count())) continue
          if ((await loc.getAttribute('aria-selected')) === 'true') continue
          await loc.click({ timeout: 3000 }).catch(() => {})
          await settle(page)
          await record(route, t)
          const inner = (await tabNames()).filter(x => !seen.has(x)).slice(0, 10)
          for (const u of inner) {
            seen.add(u)
            const l2 = page.locator('#wkly-main [role=tab]').filter({ hasText: u }).first()
            if (!(await l2.count()) || (await l2.getAttribute('aria-selected')) === 'true') continue
            await l2.click({ timeout: 3000 }).catch(() => {})
            await settle(page)
            await record(route, `${t} › ${u}`)
          }
        }
      }
      await context.close()
    }))
  } finally {
    await browser.close()
    server.kill('SIGTERM')
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1))
  const keys = ['errors', 'pageOverflow', 'hscroll', 'cut', 'split', 'broken', 'clipped', 'vclipped', 'fieldclip', 'won', 'overlap', 'noname', 'small', 'tiny', 'contrast', 'ellipsis', 'long']
  const count = (r, k) => k === 'pageOverflow' ? (r[k] > 0 ? 1 : 0) : (r[k]?.length ?? 0)
  const lines = ['# 화면 검사 요약', '', `| 화면 | 탭 | 폭 | ${keys.join(' | ')} |`, `|${'---|'.repeat(keys.length + 3)}`]
  for (const r of report) {
    if (r.missing) { lines.push(`| ${r.route} | (못 엶) | ${r.width} |${' |'.repeat(keys.length)}`); continue }
    const cells = keys.map(k => count(r, k) || '')
    if (cells.some(Boolean)) lines.push(`| ${r.route} | ${r.tab || ''} | ${r.width} | ${cells.join(' | ')} |`)
  }
  const total = Object.fromEntries(keys.map(k => [k, report.reduce((n, r) => n + count(r, k), 0)]))
  lines.push('', `화면 ${report.length}개 · 합계 ${JSON.stringify(total)}`)
  writeFileSync(join(out, 'summary.md'), lines.join('\n'))
  console.log(`화면 ${report.length}개 검사 · 결과 ${join(out, 'summary.md')}`)
  console.log(JSON.stringify(total))
}

main().then(() => process.exit(0), e => { console.error(e); process.exit(1) })

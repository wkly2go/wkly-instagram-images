// 인쇄 창 없이 이 컴퓨터의 기본 프린터로 바로 출력 (내 비서의 출력 · v1.31)
//  문서(HTML) · 사진은 숨긴 창에 띄워 조용히 인쇄, PDF 는 맥 · 리눅스에서 lp 로 보냄 (윈도우 PDF 는 화면의 인쇄 창으로)
const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')
const { execFile } = require('child_process')

const MAX_BYTES = 40 * 1024 * 1024
const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

/** 어떤 길로 보낼지 (시험하기 쉽게 따로 둠) */
function planOf(job, platform) {
  if (!job || typeof job !== 'object') return { how: 'none', why: '출력할 내용이 없습니다.' }
  if (typeof job.html === 'string' && job.html.length > 0) {
    if (job.html.length > 5 * 1024 * 1024) return { how: 'none', why: '문서가 너무 깁니다.' }
    return { how: 'html' }
  }
  const size = job.bytes ? job.bytes.byteLength : 0
  if (!size) return { how: 'none', why: '출력할 내용이 없습니다.' }
  if (size > MAX_BYTES) return { how: 'none', why: '파일이 너무 큽니다.' }
  const type = String(job.type || '')
  if (IMAGE_EXT[type]) return { how: 'image', ext: IMAGE_EXT[type] }
  if (type === 'application/pdf') return platform === 'win32' ? { how: 'none', why: '윈도우에서는 PDF 를 인쇄 창으로 엽니다.' } : { how: 'lp' }
  return { how: 'none', why: '바로 인쇄할 수 없는 형식입니다.' }
}

function tmpFile(ext) {
  const dir = path.join(app.getPath('temp'), 'wkly-print')
  fs.mkdirSync(dir, { recursive: true })
  return path.join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`)
}
const cleanup = file => setTimeout(() => fs.rm(file, { force: true }, () => {}), 10 * 60 * 1000)

function printPage(file) {
  return new Promise(resolve => {
    // 스크립트를 돌리지 않는 숨긴 창 — 문서 글만 그림
    const w = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } })
    let done = false
    const finish = r => { if (done) return; done = true; try { w.destroy() } catch {} ; resolve(r) }
    const timer = setTimeout(() => finish({ ok: false, text: '프린터가 응답하지 않습니다.' }), 60000)
    w.webContents.once('did-fail-load', () => { clearTimeout(timer); finish({ ok: false, text: '문서를 열지 못했습니다.' }) })
    w.webContents.once('did-finish-load', async () => {
      try {
        const printers = await w.webContents.getPrintersAsync()
        if (!printers.length) { clearTimeout(timer); return finish({ ok: false, text: '이 컴퓨터에 연결된 프린터가 없습니다.' }) }
        w.webContents.print({ silent: true, printBackground: true }, (ok, reason) => { clearTimeout(timer); finish(ok ? { ok: true } : { ok: false, text: `인쇄하지 못했습니다${reason ? ` (${reason})` : ''}` }) })
      } catch (err) { clearTimeout(timer); finish({ ok: false, text: String(err && err.message || err) }) }
    })
    w.loadFile(file).catch(() => {})
  })
}

function lp(file) {
  return new Promise(resolve => {
    execFile('/usr/bin/lp', [file], { timeout: 30000 }, (err, _out, stderr) => resolve(err ? { ok: false, text: `프린터로 보내지 못했습니다 (${String(stderr || err.message).trim().slice(0, 120)})` } : { ok: true }))
  })
}

async function printNow(job) {
  const plan = planOf(job, process.platform)
  if (plan.how === 'none') return { ok: false, text: plan.why }
  if (plan.how === 'html') {
    const file = tmpFile('html')
    fs.writeFileSync(file, job.html, 'utf8')
    cleanup(file)
    return printPage(file)
  }
  const data = Buffer.from(job.bytes)
  if (plan.how === 'image') {
    const img = tmpFile(plan.ext)
    fs.writeFileSync(img, data)
    const page = tmpFile('html')
    fs.writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:10mm}body{margin:0}img{max-width:100%;max-height:277mm}</style></head><body><img src="${path.basename(img)}"></body></html>`, 'utf8')
    cleanup(img); cleanup(page)
    return printPage(page)
  }
  const pdf = tmpFile('pdf')
  fs.writeFileSync(pdf, data)
  cleanup(pdf)
  return lp(pdf)
}

module.exports = { printNow, planOf }

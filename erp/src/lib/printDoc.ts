// 비서 답 · 채팅 글을 A4 문서로 출력 (2026-12-04 대표 '내비서가 출력할 수 있게 만들어')
//  - 글을 제목 · 묶음 제목(■ · #) · 항목(· - 1.) · 표(| a | b |) · 문단으로 나눠 인쇄용 HTML 로 만든다
//  - 인쇄 창은 브라우저 것(프린터 고르기 · PDF 로 저장). 서버로 보내지 않는다
//  - 비서가 답 끝에 '[[출력:문서 제목]]' 을 붙이면 채팅이 그 줄을 빼고 '출력 · PDF' 단추를 단다

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
const ITEM_RE = /^(?:[·•\-*]|(\d{1,2})[).])\s+/
const HEAD_RE = /^(?:■\s*|#{1,3}\s+)/
const TABLE_RE = /^\|.*\|$/
const cells = (row: string) => row.slice(1, -1).split('|').map(c => c.trim())

/** 첫 줄이 짧고 문장이 아니면 문서 제목으로 씀 */
export function guessTitle(text: string): string {
  const first = text.split('\n').map(r => r.trim()).find(Boolean) ?? ''
  const t = first.replace(HEAD_RE, '').replace(/^\*\*(.+)\*\*$/, '$1')
  return t.length <= 40 && !/[.!?。]$/.test(t) && !ITEM_RE.test(first) && !TABLE_RE.test(first) ? t : ''
}

/** 글 → 인쇄용 본문 HTML (순수 함수 · 시험 대상) */
export function printBodyHtml(text: string): string {
  const rows = text.replace(/\r/g, '').split('\n').map(r => r.trim())
  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  let table: string[][] | null = null
  const close = () => {
    if (list) out.push(`</${list}>`)
    list = null
    if (table) {
      const [head, ...body] = table
      out.push(`<table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
    }
    table = null
  }
  for (const row of rows) {
    if (!row) {
      close()
      continue
    }
    if (TABLE_RE.test(row)) {
      if (list) close()
      if (/^\|[\s:\-|]+\|$/.test(row)) continue
      ;(table ??= []).push(cells(row))
      continue
    }
    if (table) close()
    const h = HEAD_RE.exec(row)
    if (h) {
      close()
      out.push(`<h2>${inline(row.slice(h[0].length).replace(/^\*\*(.+)\*\*$/, '$1'))}</h2>`)
      continue
    }
    const m = ITEM_RE.exec(row)
    if (m) {
      const kind = m[1] ? 'ol' : 'ul'
      if (list !== kind) {
        close()
        out.push(`<${kind}>`)
        list = kind
      }
      out.push(`<li>${inline(row.slice(m[0].length))}</li>`)
      continue
    }
    close()
    const bold = /^\*\*(.+)\*\*:?$/.exec(row)
    out.push(bold ? `<h2>${inline(bold[1])}</h2>` : `<p>${inline(row)}</p>`)
  }
  close()
  return out.join('\n')
}

const STYLE = `@page{size:A4;margin:18mm 16mm}*{box-sizing:border-box}body{margin:0;font-family:Pretendard,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#000;font-size:10.5pt;line-height:1.6}
h1{font-size:16pt;margin:0 0 2mm}.meta{color:#555;font-size:9pt;padding-bottom:3mm;border-bottom:2px solid #000;margin-bottom:5mm}
h2{font-size:11.5pt;margin:5mm 0 1.5mm;break-after:avoid}p{margin:0 0 2mm}ul,ol{margin:0 0 2mm;padding-left:5.5mm}li{margin:0 0 .8mm}
table{width:100%;border-collapse:collapse;margin:1mm 0 3mm;font-size:9.5pt}th,td{border:1px solid #666;padding:1.2mm 2mm;text-align:left;vertical-align:top}th{background:#eee}tr{break-inside:avoid}`

/** 문서 전체 HTML */
export function printDocHtml(title: string, text: string, meta: string): string {
  const t = title.trim() || guessTitle(text) || '문서'
  const rest = guessTitle(text) === t ? text.replace(/^\s*.*\n?/, '') : text
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(t)}</title><style>${STYLE}</style></head><body><h1>${esc(t)}</h1><div class="meta">${esc(meta)}</div>${printBodyHtml(rest)}</body></html>`
}

const metaLine = (by: string) => {
  const d = new Date()
  return `${by} · ${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

/** PC 프로그램이면 인쇄 창 없이 기본 프린터로 — 보냈으면 true, 못 보냈으면(브라우저 · 예전 버전 · 프린터 없음) false */
async function sendToPrinter(job: { html?: string; bytes?: ArrayBuffer; type?: string; name?: string }): Promise<boolean> {
  const now = window.wklyDesktop?.printNow
  if (!now) return false
  try { return (await now(job)).ok } catch { return false }
}

/** 바로 출력 (2026-12-04 대표 '따로 허락 받지 말고 바로 출력해') — PC 프로그램은 기본 프린터로 'sent', 그 밖은 인쇄 창을 바로 엶 'dialog' */
export async function printTextNow(title: string, text: string, by = 'WKLY DESK'): Promise<'sent' | 'dialog'> {
  if (await sendToPrinter({ html: printDocHtml(title, text, metaLine(by)), name: title })) return 'sent'
  printText(title, text, by)
  return 'dialog'
}

export async function printBlobNow(blob: Blob, name = ''): Promise<'sent' | 'dialog'> {
  if (window.wklyDesktop?.printNow && blob.size <= 40 * 1024 * 1024 && (await sendToPrinter({ bytes: await blob.arrayBuffer(), type: blob.type, name }))) return 'sent'
  printBlob(blob)
  return 'dialog'
}

/** 인쇄 창 열기 — 숨긴 틀에 문서를 넣고 그 틀만 인쇄 (화면은 그대로) */
export const printText = (title: string, text: string, by = 'WKLY DESK') => printHtml(printDocHtml(title, text, metaLine(by)))

/** 다 만든 HTML 한 벌을 인쇄 (인사 서류) */
export function printHtml(html: string) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.srcdoc = html
  frame.onload = () => {
    const w = frame.contentWindow
    if (!w) return
    w.onafterprint = () => frame.remove()
    w.focus()
    w.print()
    window.setTimeout(() => frame.remove(), 120000)
  }
  document.body.appendChild(frame)
}

/** 받은 파일(PDF · 사진) 인쇄 — 숨긴 틀에 띄워 그 틀만 인쇄 */
export function printBlob(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  const done = () => { frame.remove(); URL.revokeObjectURL(url) }
  if (blob.type.startsWith('image/')) frame.srcdoc = `<!doctype html><html><head><style>@page{margin:10mm}body{margin:0}img{max-width:100%;max-height:277mm}</style></head><body><img src="${url}" onload="window.focus();window.print()"></body></html>`
  else {
    frame.src = url
    frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print() }
  }
  window.setTimeout(done, 300000)
  document.body.appendChild(frame)
}

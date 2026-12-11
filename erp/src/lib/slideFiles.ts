// 어떤 파일이든 화이트보드 슬라이드로 (2026-12-11 대표 '어떤 파일도 넣으면 슬라이드 형태로 페이지가 구분 되도록')
//  - PDF → 쪽마다 한 장(쪽 그림 바탕) · PPT(.pptx) → 슬라이드마다 한 장(고칠 수 있는 요소)  ← 편집기의 기존 길
//  - 사진 → 한 장에 한 장 · 문서(워드 · 한글 · 글 · 마크다운) → 글을 제목 + 본문 장으로 · 표(엑셀 · CSV) → 시트마다 줄을 본문 장으로
//  - 그 밖(압축 · 영상 · 예전 .ppt/.doc 등) → 파일 이름 · 형식 · 크기를 적은 한 장 (내용은 못 보여 줌)
//  - 이 브라우저 안에서만 읽음(서버로 안 보냄). 종류 가르기는 순수 함수 (시험 tests/slide-maker.test.ts)

export type SlideFileKind = 'pdf' | 'pptx' | 'image' | 'docx' | 'hwp' | 'text' | 'sheet' | 'other'

export function slideFileKind(name: string, type = ''): SlideFileKind {
  const n = name.toLowerCase()
  const ext = /\.([a-z0-9]+)$/.exec(n)?.[1] ?? ''
  if (ext === 'pdf' || type === 'application/pdf') return 'pdf'
  if (ext === 'pptx' || type.includes('presentationml')) return 'pptx'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'heic', 'heif', 'svg'].includes(ext) || type.startsWith('image/')) return 'image'
  if (ext === 'docx' || type.includes('wordprocessingml')) return 'docx'
  if (ext === 'hwp' || ext === 'hwpx' || /hwp/i.test(type)) return 'hwp'
  if (['xlsx', 'xls', 'xlsm', 'xlsb', 'ods', 'csv', 'tsv'].includes(ext) || type.includes('spreadsheet') || type === 'text/csv') return 'sheet'
  if (['txt', 'md', 'markdown', 'log', 'json', 'html', 'htm', 'rtf'].includes(ext) || type.startsWith('text/')) return 'text'
  return 'other'
}

/** 파일 이름에서 확장자 뺀 제목 */
export const fileTitle = (name: string) => name.replace(/\.[a-z0-9]{1,6}$/i, '').trim() || name

export const sizeLabel = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(b / 1024))}KB`)

/** HTML · RTF 글에서 태그 · 명령을 걷어 냄 */
export function plainText(raw: string, name: string): string {
  if (/\.html?$/i.test(name)) return raw.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  if (/\.rtf$/i.test(name)) return raw.replace(/\\par[d]?/g, '\n').replace(/\{\\[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/gi, '')
  return raw
}

/** 표(시트) 줄 → 본문 글: 빈 칸은 빼고 ' | ' 로 잇기 · 시트가 여럿이면 '■ 시트 이름' 줄 */
export function sheetText(sheets: { name: string; rows: unknown[][] }[], maxRows = 200): string {
  const out: string[] = []
  for (const s of sheets) {
    const rows = s.rows.map(r => r.map(c => (c == null ? '' : String(c).trim())).filter(Boolean)).filter(r => r.length).slice(0, maxRows)
    if (!rows.length) continue
    if (sheets.length > 1) out.push(`■ ${s.name}`)
    for (const r of rows) out.push(r.join(' | '))
    out.push('')
  }
  return out.join('\n').trim()
}

/** 워드(docx) 본문 XML → 글 */
export function docxXmlText(xml: string): string {
  return xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()
}

export interface SlideImage { w: number; h: number; mime: string; data: string }

/** 사진 → 슬라이드에 넣을 그림 (긴 변 2400px 넘으면 줄임 · 브라우저가 못 그리는 사진(크롬 HEIC 등)은 null) */
export async function readSlideImage(file: Blob, longSide = 2400): Promise<SlideImage | null> {
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file) } catch { return null }
  const r = Math.min(1, longSide / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * r)), h = Math.max(1, Math.round(bmp.height * r))
  const keepPng = file.type === 'image/png' && file.size < 1_500_000 && r === 1
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  if (!keepPng) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h) }
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  const mime = keepPng ? 'image/png' : 'image/jpeg'
  const url = canvas.toDataURL(mime, 0.9)
  canvas.width = canvas.height = 0
  return { w, h, mime, data: url.slice(url.indexOf(',') + 1) }
}

/** 문서 · 표 · 글 파일 → 글 (못 읽으면 null) */
export async function readSlideText(file: File, kind: SlideFileKind): Promise<string | null> {
  if (kind === 'text') return plainText(await file.text(), file.name)
  if (kind === 'docx') {
    const { unzipSync, strFromU8 } = await import('fflate')
    try {
      const xml = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: f => f.name === 'word/document.xml' })['word/document.xml']
      return xml ? docxXmlText(strFromU8(xml)) : null
    } catch { return null }
  }
  if (kind === 'hwp') {
    const [X, ff, { hwpRead }] = await Promise.all([import('xlsx'), import('fflate'), import('../../supabase/functions/agent-chat/hwpCore.ts')])
    type Deps = Parameters<typeof hwpRead>[1]
    const CFB = ((X as { CFB?: unknown }).CFB ?? (X as { default?: { CFB?: unknown } }).default?.CFB) as Deps['CFB']
    try {
      const got = hwpRead(new Uint8Array(await file.arrayBuffer()), { CFB, inflateSync: ff.inflateSync, unzipSync: ff.unzipSync as Deps['unzipSync'] })
      return got && 'text' in got ? (got.note ? `${got.text}\n\n(${got.note})` : got.text) : null
    } catch { return null }
  }
  if (kind === 'sheet') {
    const X = await import('xlsx')
    try {
      const wb = /\.(csv|tsv)$/i.test(file.name) ? X.read(await file.text(), { type: 'string' }) : X.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' })
      return sheetText(wb.SheetNames.slice(0, 8).map(n => ({ name: n, rows: X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, blankrows: false }) as unknown[][] })))
    } catch { return null }
  }
  return null
}

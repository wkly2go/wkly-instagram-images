// 한글(hwp · hwpx) 본문 글 꺼내기 (2026-12-04 대표 '한글(hwp) 파일도 읽을 수 있게 만들어').
// hwp 5.x = 복합 파일(OLE) 안의 BodyText/SectionN 을 풀어(raw deflate) 레코드에서 문단 글(PARA_TEXT)만 모음.
// hwpx = zip 안의 Contents/sectionN.xml. 글만 읽는다 — 표 모양 · 그림 · 서식은 버림.

const PARA_TEXT = 67 // HWPTAG_BEGIN(16) + 51

/** FileHeader 스트림의 속성 (36번째 바이트부터 4바이트) */
export function hwpFlags(header: Uint8Array): { ok: boolean; compressed: boolean; locked: boolean; dist: boolean } {
  const sig = new TextDecoder('latin1').decode(header.subarray(0, 17))
  const f = header.length >= 40 ? header[36] : 0
  return { ok: sig === 'HWP Document File', compressed: !!(f & 1), locked: !!(f & 2), dist: !!(f & 4) }
}

/** PARA_TEXT 레코드 한 개 → 글 */
function paraText(v: DataView, p: number, size: number): string {
  let s = ''
  for (let i = 0; i + 1 < size; ) {
    const c = v.getUint16(p + i, true)
    if (c >= 32) { s += String.fromCharCode(c); i += 2 }
    else if (c === 0 || c === 10 || c === 13 || c >= 24) { s += c === 10 ? '\n' : c === 30 || c === 31 ? ' ' : c === 24 ? '-' : ''; i += 2 }
    else { if (c === 9) s += '\t'; i += 16 } // 표 · 그림 · 필드 같은 제어 문자는 8글자 자리를 차지
  }
  return s
}

/** 풀어 놓은 Section 스트림 → 글 (문단마다 한 줄) */
export function hwpSectionText(b: Uint8Array): string {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const out: string[] = []
  let p = 0
  while (p + 4 <= b.length) {
    const h = v.getUint32(p, true)
    p += 4
    const tag = h & 0x3ff
    let size = h >>> 20
    if (size === 0xfff) {
      if (p + 4 > b.length) break
      size = v.getUint32(p, true)
      p += 4
    }
    if (p + size > b.length) break
    if (tag === PARA_TEXT) out.push(paraText(v, p, size))
    p += size
  }
  return out.join('\n')
}

export const utf16le = (b: Uint8Array) => new TextDecoder('utf-16le').decode(b)

/** hwpx 의 section XML → 글 */
export function hwpxText(xml: string): string {
  return xml
    .replace(/<hp:tab[^>]*\/>/g, '\t')
    .replace(/<hp:lineBreak[^>]*\/>/g, '\n')
    .replace(/<\/hp:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

export const tidy = (s: string) => s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

type Cfb = { read: (d: Uint8Array, o: { type: string }) => unknown; find: (c: unknown, path: string) => { content?: ArrayLike<number> } | null }
export type HwpDeps = { CFB: Cfb; inflateSync: (d: Uint8Array) => Uint8Array; unzipSync: (d: Uint8Array, o?: { filter: (f: { name: string }) => boolean }) => Record<string, Uint8Array> }
export type HwpResult = { text: string; note?: string } | { why: string }

/** 파일 바이트 → 글. 못 읽으면 이유. (라이브러리는 부르는 쪽이 넘김 — 시험에서도 같은 함수를 씀) */
export function hwpRead(bytes: Uint8Array, d: HwpDeps): HwpResult {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const zip = d.unzipSync(bytes, { filter: f => /^Contents\/section\d+\.xml$/i.test(f.name) })
    const names = Object.keys(zip).sort((a, b) => Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0))
    if (!names.length) return { why: '한글(hwpx) 본문을 찾지 못했습니다.' }
    return { text: tidy(names.map(n => hwpxText(new TextDecoder().decode(zip[n])).trim()).join('\n')) }
  }
  let cfb: unknown
  try { cfb = d.CFB.read(bytes, { type: 'buffer' }) } catch { return { why: '한글 파일 형식이 아닙니다 (아주 예전 한글 3.x 는 PDF 로 저장해 주세요).' } }
  const get = (path: string) => { const e = d.CFB.find(cfb, path); return e?.content ? Uint8Array.from(e.content) : null }
  const head = get('/FileHeader')
  const fl = head ? hwpFlags(head) : null
  if (!fl?.ok) return { why: '한글 파일 형식이 아닙니다.' }
  const preview = () => { const pv = get('/PrvText'); const t = pv ? tidy(utf16le(pv).replace(/\r/g, '')) : ''; return t.replace(/[<>\s]/g, '') ? t : '' } // 빈 표는 '<>' 만 남음
  if (fl.locked) return { why: '암호가 걸린 한글 파일입니다. 암호를 풀어 다시 저장해 주세요.' }
  if (fl.dist) { const t = preview(); return t ? { text: t, note: '배포용 문서라 앞부분 미리보기 글만 읽었습니다.' } : { why: '배포용(잠긴) 한글 문서라 본문을 읽을 수 없습니다.' } }
  const parts: string[] = []
  for (let i = 0; i < 200; i++) {
    const raw = get(`/BodyText/Section${i}`)
    if (!raw) break
    parts.push(hwpSectionText(fl.compressed ? d.inflateSync(raw) : raw))
  }
  const text = tidy(parts.join('\n'))
  if (text) return { text }
  const t = preview()
  return t ? { text: t, note: '본문을 풀지 못해 앞부분 미리보기 글만 읽었습니다.' } : { why: '한글 파일에서 글을 찾지 못했습니다.' }
}

// ── 표를 줄 · 칸으로 (2026-12-04 대표 '견적서에 모든파일을 다 읽을 수 있게만들어' — 견적서 품목 표 읽기용) ──
const LIST_HEADER = 72, TABLE = 77

/** 풀어 놓은 Section 스트림 → 줄마다 칸. 표는 행마다 한 줄(칸 주소로 맞춤), 표 밖 문단은 탭으로 나눈 한 줄 */
export function hwpSectionLines(b: Uint8Array): string[][] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const out: string[][] = []
  let tableLevel = -1
  let cells: { r: number; c: number; t: string }[] = []
  let cur: { r: number; c: number; t: string } | null = null
  const flush = () => {
    const rows = new Map<number, { c: number; t: string }[]>()
    for (const x of cells) rows.set(x.r, [...(rows.get(x.r) ?? []), x])
    for (const r of [...rows.keys()].sort((a, z) => a - z)) out.push(rows.get(r)!.sort((a, z) => a.c - z.c).map(x => x.t.replace(/\s+/g, ' ').trim()))
    cells = []; cur = null; tableLevel = -1
  }
  let p = 0
  while (p + 4 <= b.length) {
    const h = v.getUint32(p, true)
    p += 4
    const tag = h & 0x3ff, level = (h >>> 10) & 0x3ff
    let size = h >>> 20
    if (size === 0xfff) {
      if (p + 4 > b.length) break
      size = v.getUint32(p, true)
      p += 4
    }
    if (p + size > b.length) break
    if (tableLevel >= 0 && level < tableLevel) flush()
    if (tag === TABLE && tableLevel < 0) tableLevel = level
    else if (tag === LIST_HEADER && tableLevel === level && size >= 12) { cur = { c: v.getUint16(p + 8, true), r: v.getUint16(p + 10, true), t: '' }; cells.push(cur) }
    else if (tag === PARA_TEXT) {
      const t = paraText(v, p, size)
      if (tableLevel >= 0 && cur) cur.t += (cur.t ? ' ' : '') + t
      else if (t.trim()) out.push(t.split(/\t|\n/).map(x => x.trim()).filter(Boolean))
    }
    p += size
  }
  if (tableLevel >= 0) flush()
  return out.filter(l => l.some(Boolean))
}

/** 표가 든 XML(hwpx · docx) → 줄마다 칸. 행 = tr, 칸 = tc, 표 밖 문단은 한 줄 */
export function xmlTableLines(xml: string, ns: 'hp' | 'w'): string[][] {
  const s = xml
    .replace(new RegExp(`<${ns}:tr[ >]`, 'g'), '\u0001<x ')
    .replace(new RegExp(`</${ns}:tr>`, 'g'), '\u0003')
    .replace(new RegExp(`</${ns}:tc>`, 'g'), '\u0002')
    .replace(new RegExp(`<${ns}:tab[^>]*/>`, 'g'), '\t')
    .replace(new RegExp(`<${ns}:(?:lineBreak|br)[^>]*/>`, 'g'), '\n')
    .replace(new RegExp(`</${ns}:p>`, 'g'), '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  const out: string[][] = []
  for (const part of s.split(/(\u0001[^\u0001\u0003]*\u0003)/)) {
    if (part.startsWith('\u0001')) out.push(part.slice(1, -1).split('\u0002').map(c => c.replace(/\s+/g, ' ').trim()))
    else for (const line of part.replace(/[\u0001-\u0003]/g, '\n').split('\n')) if (line.trim()) out.push(line.split('\t').map(c => c.trim()).filter(Boolean))
  }
  return out.filter(l => l.some(Boolean))
}

/** 한글 파일 바이트 → 줄마다 칸. 못 읽으면 이유 */
export function hwpLines(bytes: Uint8Array, d: HwpDeps): { lines: string[][] } | { why: string } {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const zip = d.unzipSync(bytes, { filter: f => /^Contents\/section\d+\.xml$/i.test(f.name) })
    const names = Object.keys(zip).sort((a, b) => Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0))
    if (!names.length) return { why: '한글(hwpx) 본문을 찾지 못했습니다.' }
    return { lines: names.flatMap(n => xmlTableLines(new TextDecoder().decode(zip[n]), 'hp')) }
  }
  let cfb: unknown
  try { cfb = d.CFB.read(bytes, { type: 'buffer' }) } catch { return { why: '한글 파일 형식이 아닙니다 (아주 예전 한글 3.x 는 PDF 로 저장해 주세요).' } }
  const get = (path: string) => { const e = d.CFB.find(cfb, path); return e?.content ? Uint8Array.from(e.content) : null }
  const head = get('/FileHeader')
  const fl = head ? hwpFlags(head) : null
  if (!fl?.ok) return { why: '한글 파일 형식이 아닙니다.' }
  if (fl.locked) return { why: '암호가 걸린 한글 파일입니다. 암호를 풀어 다시 저장해 주세요.' }
  if (fl.dist) return { why: '배포용(잠긴) 한글 문서라 표를 읽을 수 없습니다.' }
  const lines: string[][] = []
  for (let i = 0; i < 200; i++) {
    const raw = get(`/BodyText/Section${i}`)
    if (!raw) break
    lines.push(...hwpSectionLines(fl.compressed ? d.inflateSync(raw) : raw))
  }
  return { lines }
}

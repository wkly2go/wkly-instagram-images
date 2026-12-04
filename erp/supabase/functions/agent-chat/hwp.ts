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
    if (tag === PARA_TEXT) {
      let s = ''
      for (let i = 0; i + 1 < size; ) {
        const c = v.getUint16(p + i, true)
        if (c >= 32) { s += String.fromCharCode(c); i += 2 }
        else if (c === 0 || c === 10 || c === 13 || c >= 24) { s += c === 10 ? '\n' : c === 30 || c === 31 ? ' ' : c === 24 ? '-' : ''; i += 2 }
        else { if (c === 9) s += '\t'; i += 16 } // 표 · 그림 · 필드 같은 제어 문자는 8글자 자리를 차지
      }
      out.push(s)
    }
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

/** 서버에서 쓰는 길 — 라이브러리를 불러 hwpRead */
export async function readHwpBytes(bytes: Uint8Array): Promise<HwpResult> {
  const [XLSX, ff] = await Promise.all([import('npm:xlsx@0.18.5'), import('npm:fflate@0.8.2')])
  try { return hwpRead(bytes, { CFB: ((XLSX as { CFB?: unknown }).CFB ?? (XLSX as { default?: { CFB?: unknown } }).default?.CFB) as Cfb, inflateSync: ff.inflateSync, unzipSync: ff.unzipSync as HwpDeps['unzipSync'] }) }
  catch (e) { console.error('hwp', e); return { why: '한글 파일을 여는 중 오류가 났습니다. PDF 로 저장해 주세요.' } }
}

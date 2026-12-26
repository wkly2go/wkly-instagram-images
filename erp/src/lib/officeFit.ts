// 편집기에 넘기기 전에 파일 속을 보고 맞춘다 (2026-12-26)
//  - 편집기는 못 연 파일도 '열림'이라고 답하므로 여기서 먼저 거른다
//  - 편집기가 모르는 확장자(매크로 엑셀 · 슬라이드 쇼 · 서식 파일)는 보통 형식으로, 은행 · 홈택스의 '속이 웹 문서인 xls' 와 CSV 는 엑셀로
import type { OfficeKind } from './office.ts'

export interface Fit { file: File; note?: string }
const MIME = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
const PLAIN = { xlsx: `${MIME.xlsx}.main+xml`, docx: `${MIME.docx}.main+xml`, pptx: `${MIME.pptx}.main+xml` }
/** 요즘 형식의 본문 종류 (매크로 · 서식 · 쇼 포함) */
const MAIN: [RegExp, keyof typeof PLAIN][] = [
  [/application\/vnd\.(?:openxmlformats-officedocument\.spreadsheetml\.(?:sheet|template)|ms-excel\.(?:sheet|template)\.macroEnabled)\.main\+xml/, 'xlsx'],
  [/application\/vnd\.(?:openxmlformats-officedocument\.wordprocessingml\.(?:document|template)|ms-word\.(?:document|template)\.macroEnabledTemplate|ms-word\.(?:document|template)\.macroEnabled)\.main\+xml/, 'docx'],
  [/application\/vnd\.(?:openxmlformats-officedocument\.presentationml\.(?:presentation|template|slideshow)|ms-powerpoint\.(?:presentation|template|slideshow)\.macroEnabled)\.main\+xml/, 'pptx'],
]
const rename = (name: string, ext: string) => `${name.replace(/\.[a-z0-9]{2,5}$/i, '')}.${ext}`
const extOf = (name: string) => /\.([a-z0-9]{2,5})$/i.exec(name)?.[1].toLowerCase() ?? ''
const BROKEN = '파일이 손상됐거나 이름과 다른 형식이라 열 수 없습니다. 내려받아 확인해 주세요.'

/** 웹 문서나 CSV 의 글자. 요즘 것은 UTF-8, 예전 은행 · 관공서 파일은 CP949 */
export function readText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return new TextDecoder('euc-kr').decode(b) }
}
/** 숫자로 써도 뜻이 안 바뀌는 글만 숫자로 (전화번호 · 계좌번호처럼 0 으로 시작하거나 아주 긴 것은 글 그대로) */
export function asNumber(v: string): number | null {
  const t = v.trim()
  if (!/^-?(?:0|[1-9]\d{0,14}|[1-9]\d{0,2}(?:,\d{3}){1,4})(?:\.\d{1,10})?$/.test(t)) return null
  return Number(t.replace(/,/g, ''))
}
async function textToXlsx(text: string, name: string, csv: boolean): Promise<File> {
  const m = await import('xlsx') as typeof import('xlsx') & { default?: typeof import('xlsx') }
  const X = m.default ?? m
  const wb = X.read(text, { type: 'string', raw: true, ...(csv && /\.tsv$/i.test(name) ? { FS: '\t' } : {}) })
  for (const s of Object.values(wb.Sheets)) for (const [k, c] of Object.entries(s) as [string, { t?: string; v?: unknown; z?: string; w?: string }][]) {
    if (k[0] === '!' || c.t !== 's' || typeof c.v !== 'string') continue
    const n = asNumber(c.v)
    if (n !== null) { if (c.v.includes(',')) c.z = '#,##0.##########'.slice(0, c.v.includes('.') ? undefined : 5); c.t = 'n'; c.v = n; delete c.w }
  }
  if (!wb.SheetNames.length) throw new Error(BROKEN)
  return new File([X.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer], rename(name, 'xlsx'), { type: MIME.xlsx })
}

/** 편집기에 넘길 파일. 열 수 없는 것이면 까닭을 담아 던진다 */
export async function fitOffice(blob: Blob, name: string, kind: OfficeKind): Promise<Fit> {
  if (kind === 'hwp') return { file: await (await import('./hwpDocx.ts')).hwpToDocx(blob, name), note: '한글 파일은 글과 표만 옮겨 엽니다. 원본은 그대로 두고 워드 파일로 저장합니다.' }
  const b = new Uint8Array(await blob.arrayBuffer()), ext = extOf(name), same = (n = name) => new File([blob], n)
  if (!b.length) throw new Error('빈 파일이라 열 수 없습니다.')
  if (ext === 'csv' || ext === 'tsv') return { file: await textToXlsx(readText(b), name, true), note: 'CSV 를 엑셀로 바꿔 엽니다. 원본은 그대로 두고 엑셀 파일로 저장합니다.' }
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const ff = await import('fflate')
    let types: string
    try {
      const got = ff.unzipSync(b, { filter: f => f.name === '[Content_Types].xml' || f.name === 'mimetype' })
      if (!got['[Content_Types].xml']) { if (got.mimetype) return { file: same() }; throw new Error() }
      types = ff.strFromU8(got['[Content_Types].xml'])
    } catch { throw new Error(BROKEN) }
    const hit = MAIN.map(([re, to]) => ({ m: re.exec(types)?.[0], to })).find(x => x.m)
    if (!hit) throw new Error(BROKEN)
    if (hit.m === PLAIN[hit.to]) return { file: same(rename(name, hit.to)) }
    const all = ff.unzipSync(b)
    all['[Content_Types].xml'] = ff.strToU8(types.replace(hit.m!, PLAIN[hit.to]).replace(/<(?:Default|Override)\b[^>]*vbaProject[^>]*\/>/g, ''))
    let macro = false
    for (const k of Object.keys(all)) {
      if (/vba(?:Project|Data)[^/]*$/i.test(k)) { macro = true; delete all[k] }
      else if (/_rels\/[^/]+\.rels$/.test(k)) { const s = ff.strFromU8(all[k]), t = s.replace(/<Relationship\b[^>]*vba(?:Project|Data)[^>]*\/>/gi, ''); if (t !== s) all[k] = ff.strToU8(t) }
    }
    return { file: new File([ff.zipSync(all, { level: 1 }) as BlobPart], rename(name, hit.to), { type: MIME[hit.to] }), note: macro ? '매크로는 빼고 엽니다. 원본은 그대로 두고 보통 형식으로 저장합니다.' : undefined }
  }
  if (b[0] === 0xd0 && b[1] === 0xcf) {
    // 암호를 건 요즘 형식은 예전 형식 상자에 'EncryptedPackage' 로 담긴다
    const mark = 'EncryptedPackage', at = (i: number) => { for (let j = 0; j < mark.length; j++) if (b[i + j * 2] !== mark.charCodeAt(j) || b[i + j * 2 + 1] !== 0) return false; return true }
    for (let i = 0; i + 32 < b.length; i += 128) if (at(i)) throw new Error('암호가 걸린 파일이라 여기서 열 수 없습니다. 내려받아 암호를 풀고 다시 올려 주세요.')
    return { file: same(rename(name, { cell: 'xls', word: 'doc', slide: 'ppt' }[kind])) }
  }
  const head = new TextDecoder('latin1').decode(b.subarray(0, 2048)).replace(/^(?:ï»¿|ÿþ)/, '').replace(/\0/g, '').trimStart()
  if (head.startsWith('{\\rtf')) return { file: same(rename(name, 'rtf')) }
  const web = head.startsWith('<') || /^MIME-Version:/i.test(head)
  if (kind === 'cell' && (web || !/[\x01-\x08\x0e-\x1f]/.test(head))) return { file: await textToXlsx(readText(b), name, !web), note: '표만 옮겨 엽니다. 원본은 그대로 두고 엑셀 파일로 저장합니다.' }
  throw new Error(BROKEN)
}

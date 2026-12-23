// 표로 여러 개 만들기 (2026-12-23 대표 '여러가지 템플릿을 저장해서 제작하는 방식 … 캔바모델을 검토해봐' — 캔바의 '대량 제작'을 제작실에 맞춘 것)
//  - 템플릿의 빈 글 칸이 표의 줄이 되고, 콘텐츠 하나가 한 열. 구글 시트나 엑셀에 붙여 채운 뒤 통째로 다시 붙여넣음
//  - 고정한 글은 표에 나오지 않고 모든 콘텐츠에 그대로 들어감. 사진과 지도 자리는 만든 뒤 편집 화면에서
import { docFromTemplate, fixKey, short, type ClassicKey } from './classicModel.ts'
import { defaultTitle, fieldsOf, hasLead, pageName, setField, type Field, type StudioDoc } from './model.ts'

export const SHEET_MAX = 10
const NAME = '콘텐츠 이름', LEAD = '게시글 첫 문장'
interface Line { label: string; hint: string; start: string; max: number; at?: Field['at']; options?: string[] }

export function sheetLines(key: ClassicKey, doc: StudioDoc): Line[] {
  const lines = doc.pages.flatMap((_, n) => fieldsOf(key, doc, n).filter(f => !doc.fixed?.includes(fixKey(f.at)) && !(key === 'trend' && f.at[0] === 'info')).map((f): Line => ({
    label: `${f.at[0] === 'info' ? '함께 쓰는 글' : `${n + 1}. ${pageName(key, doc, n)}`} · ${short(f.label)}`,
    hint: f.options ? f.options.join(', ') + ' 중 하나' : [...f.label.matchAll(/\(([^)]*)\)/g)].map(m => m[1]).join(', '),
    start: f.value, max: f.max ?? (f.long ? 600 : 120), at: f.at, options: f.options,
  })))
  return [{ label: NAME, hint: '목록에 보일 이름, 비우면 자동', start: '', max: 80 }, ...lines, ...(hasLead(key, doc) ? [{ label: LEAD, hint: '', start: '', max: 500 }] : [])]
}

const cell = (s: string) => (/["\t\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s)
/** 구글 시트 · 엑셀에 붙여넣을 표. 콘텐츠 열은 count 개 */
export function sheetText(key: ClassicKey, doc: StudioDoc, count: number): string {
  const each = (f: (i: number) => string) => Array.from({ length: count }, (_, i) => f(i))
  return [['칸', '적는 법', ...each(i => `콘텐츠 ${i + 1}`)], ...sheetLines(key, doc).map(l => [l.label, l.hint, ...each(() => l.start)])].map(r => r.map(cell).join('\t')).join('\n')
}

/** 시트에서 복사한 글 읽기. 따옴표는 칸이 따옴표로 시작하고 제대로 닫힐 때만 묶음으로 봄(글에 쓴 따옴표를 지우지 않게) */
export function readCells(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), rows: string[][] = [[]]
  let i = 0
  while (i <= s.length) {
    const quoted = s[i] === '"' ? /^"((?:[^"]|"")*)"(?=\t|\n|$)/.exec(s.slice(i)) : null
    const raw = quoted ? quoted[0] : /^[^\t\n]*/.exec(s.slice(i))![0]
    rows.at(-1)!.push((quoted ? quoted[1].replaceAll('""', '"') : raw).trim())
    i += raw.length
    if (s[i] === '\n') rows.push([])
    i++
  }
  return rows.filter(r => r.some(Boolean))
}

export interface SheetPost { title: string; doc: StudioDoc; /** 고쳐야 만들 수 있는 것 */ problems: string[] }
/** 붙여넣은 표로 콘텐츠 만들기. error 가 있으면 표 전체를 못 읽은 것 */
export function readSheet(key: ClassicKey, template: StudioDoc, text: string, today: string): { posts: SheetPost[]; error: string | null; unknown: string[] } {
  const none = (error: string | null) => ({ posts: [], error, unknown: [] })
  const rows = readCells(text)
  if (!rows.length) return none(null)
  const lines = new Map(sheetLines(key, template).map(l => [l.label, l]))
  const known = rows.filter(r => lines.has(r[0])), unknown = rows.filter(r => r[0] !== '칸' && !lines.has(r[0])).map(r => r[0] || '이름 없는 줄')
  if (!known.length) return none("표에서 칸 이름을 찾지 못했습니다. 맨 왼쪽 '칸' 열부터 끝까지 모두 골라 복사해 주세요.")
  const twice = known.find((r, i) => known.findIndex(x => x[0] === r[0]) !== i)
  if (twice) return none(`'${twice[0]}' 줄이 두 번 있습니다. 하나만 남겨 주세요.`)
  const head = rows.find(r => r[0] === '칸')
  const posts: SheetPost[] = []
  for (let c = head && head[1] !== '적는 법' ? 1 : 2; c < Math.max(...known.map(r => r.length)); c++) {
    if (known.every(r => !r[c] || r[c] === lines.get(r[0])!.start)) continue // 손대지 않은 열
    let doc = docFromTemplate(key, template, today), title = ''
    const problems: string[] = []
    for (const r of known) {
      const l = lines.get(r[0])!, v = r[c] ?? ''
      if (v.length > l.max) { problems.push(`${l.label}: ${l.max}자까지 (지금 ${v.length}자)`); continue }
      if (l.options && v && !l.options.includes(v)) { problems.push(`${l.label}: ${l.options.join(', ')} 중 하나`); continue }
      if (l.at) doc = setField(doc, l.at, l.options ? v || l.start : v)
      else if (l.label === NAME) title = v
      else doc = { ...doc, lead: v }
    }
    posts.push({ title: title || defaultTitle(key, doc), doc, problems })
  }
  return posts.length > SHEET_MAX ? { ...none(`한 번에 ${SHEET_MAX}개까지 만들 수 있습니다. 지금 ${posts.length}개입니다.`) } : { posts, error: posts.length ? null : '채운 콘텐츠가 없습니다. 콘텐츠 열에 글을 적은 뒤 다시 복사해 주세요.', unknown }
}

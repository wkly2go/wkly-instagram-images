// 파일 이름 → 문서 제목 · 차수 · 날짜 (2026-12-31 '올리면 차수까지' · 견적 · 계약 · 제안 차수 기록 project_documents 를 저절로)
//  - 화면(올릴 때)과 서버(gdrive · 드라이브에 바로 넣은 파일)가 같은 규칙 · 순수 함수만
//  - 파일 이름은 그대로 두고 읽기만 함 (이름을 바꾸거나 옮기지 않음)
//  - docKey 를 고치면 DB 의 private.project_doc_key 도 함께 고칠 것 (시험이 견줌)
import { PROPOSAL_DIRS, folderKey, isOthersPath, isNotQuote, isOurName, isProposalName, submitKindOf, type SubmitKind } from './submitDocs.ts'

export type VersionKind = '견적서' | '계약서' | '제안서'
export interface DocName { title: string; version: string | null; day: string | null; stem: string }

export const versionKindOf = (kind: SubmitKind): VersionKind | null =>
  kind === '최종 견적서' ? '견적서' : kind === '계약서' ? '계약서' : kind === '입찰제안서' ? '제안서' : null

const two = (s: string) => s.padStart(2, '0')
const DATES = [
  /(?<![\d.])(20\d\d|[2-3]\d)(\d\d)(\d\d)(?!\d)/g, // 20261221 · 260827
  /(?<![\d.])(20\d\d|[2-3]\d)\s?[.-]\s?(\d{1,2})\s?[.-]\s?(\d{1,2})(?!\d)/g, // 2026.12.21 · 26-12-21
  /(?<!\d)(20\d\d|[2-3]\d)년\s?(\d{1,2})월\s?(\d{1,2})일/g,
]
/** 이름 안의 마지막 날짜와 바로 뒤 번호(_16 · (2) · -3) */
function lastDate(s: string): { at: number; end: number; day: string; no: string | null } | null {
  let best: { at: number; end: number; day: string; no: string | null } | null = null
  for (const re of DATES)
    for (const m of s.matchAll(re)) {
      const [y, mo, d] = [m[1].length === 2 ? `20${m[1]}` : m[1], two(m[2]), two(m[3])]
      if (+mo < 1 || +mo > 12 || +d < 1 || +d > new Date(Date.UTC(+y, +mo, 0)).getUTCDate() || (best && m.index < best.at)) continue
      const end = m.index + m[0].length
      const no = /^(?:_(\d{1,4})|\s?\((\d{1,3})\)|-(\d{1,2}))(?!\d)/.exec(s.slice(end))
      best = { at: m.index, end: end + (no?.[0].length ?? 0), day: `${y}-${mo}-${d}`, no: no ? (no[1] ?? no[2] ?? no[3]) : null }
    }
  return best
}

/** 끝에 붙은 차수 글 (2차 · 수정 · 최종 · v2 · 날인본 · 내려받을 때 붙은 (1)) */
const TAIL = /(?:^|[\s\-([·])(\d{1,2}차(?:\s?수정)?|수정(?:본|안)?\s?\d{0,2}|최종(?:본|안)?|v(?:er)?\.?\s?\d{1,2}(?:\.\d)?|날인본?|서명본?|직인본?|\d{1,2}(?=\)))[\s)\]]*$/i
const tidy = (s: string) => s.replace(/_/g, ' ').replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-·,]+|[\s\-·,]+$/g, '')

/** 파일 이름 → 제목 · 차수('20261221_16' · '20261221' · '2차' · 없으면 null) · 날짜 · 확장자만 뺀 이름 */
export function parseDocName(name: string): DocName {
  const stem = name.normalize('NFC').trim().replace(/\.[a-z][a-z0-9]{1,4}$/i, '').trim()
  // 우리 회사 이름표와 연번은 뺌 · 다른 이름표('[B동]')는 문서를 가르는 말이라 글자를 남김
  let s = stem.replace(/^\s*(?:\[[^\]]*(?:아트리어|더위클리|arterior|weekly)[^\]]*\]|\([^)]*(?:아트리어|더위클리|arterior|weekly)[^)]*\)|\[[^\]]*\](?=[\s_]*(?:AR|TW|RS|PJ)\d{4}))[\s_]*/i, '')
  s = s.replace(/(^|[\s_[(-])(?:AR|TW|RS|PJ)\d{4}(?:-\d{1,3})?(?=$|[\s_\])-])/gi, '$1').replace(/^\s*\[([^\]]*)\]/, '$1 ')
  const date = lastDate(s)
  const tail: string[] = []
  if (date) s = `${s.slice(0, date.at).replace(/(?:ver|v)\.?\s*$/i, '')} ${s.slice(date.end)}`
  s = tidy(s)
  for (let m = TAIL.exec(s); m; m = TAIL.exec(s)) {
    if (!/^\d+$/.test(m[1])) tail.unshift(m[1].replace(/\s+/g, ' ').trim())
    s = tidy(s.slice(0, m.index))
  }
  // '○○ 2차 견적서' 처럼 종류 바로 앞의 차수 ('2차 공사 견적서'의 2차는 공사 이름이라 둠)
  const mid = /(?:^|\s)(\d{1,2}차(?:\s?수정)?)(?=\s?(?:견적서?|제안서)$)/.exec(s)
  if (mid) {
    tail.unshift(mid[1])
    s = tidy(s.slice(0, mid.index) + s.slice(mid.index + mid[0].length).replace(/^\s?/, ' '))
  }
  const version = [date ? date.day.replace(/-/g, '') + (date.no ? `_${+date.no}` : '') : '', ...tail].filter(Boolean).join(' ').slice(0, 40).trim()
  return { title: (s || tidy(stem.replace(/[[\]()]/g, ' ')) || '이름 없음').slice(0, 200).trim(), version: version || null, day: date?.day ?? null, stem }
}

/** 같은 문서인지 보는 열쇠 — 풀어쓴 한글 · 빈칸 · 기호 · 우리 회사 이름 · 종류 낱말의 자리가 달라도 같음 */
export function docKey(title: string): string {
  const all = title.normalize('NFC').toLowerCase()
  const only = (s: string) => s.replace(/[^0-9a-z가-힣]/g, '')
  return only(all.replace(/아트리어|더위클리|견적서|견적|계약서|제안서|최종/g, '')) || only(all) || all.replace(/\s/g, '')
}

/** 한국 날짜 YYYY-MM-DD */
export const kstDate = (at: string | null) => new Date((at ? Date.parse(at) || Date.now() : Date.now()) + 9 * 3600_000).toISOString().slice(0, 10)
/** 문서 날짜: 이름의 날짜 → 든 폴더의 날짜('20261216 - 대표님 시안 전송') → 고친 날 */
export const docDay = (path: string | null, name: string, at: string | null): string =>
  parseDocName(name).day ?? (path ?? '').split('/').reverse().map(s => lastDate(s.normalize('NFC'))?.day).find(Boolean) ?? kstDate(at)

const FULL_CODE = /(?<![A-Z0-9])(AR|TW|RS|PJ)(\d{4})-(\d{1,3})(?!\d)/gi
const codesOf = (s: string) => [...s.matchAll(FULL_CODE)].map(m => `${m[1].toUpperCase()}${m[2]}-${+m[3]}`)
/** 이름의 연번이 다른 프로젝트 것인지 (참고로 복사해 넣은 것 — 이 프로젝트의 차수로 적지 않음) · before = 새로 매기기 전 번호 */
export function isOtherProject(name: string, own: string | null | undefined, before?: string | null): boolean {
  const mine = codesOf(`${own ?? ''} ${before ?? ''}`)
  const codes = codesOf(name.normalize('NFC'))
  return mine.length > 0 && codes.length > 0 && !codes.some(c => mine.includes(c))
}

const DOC_EXT = /\.(pdf|docx?|hwpx?|xlsx|pptx|key)$/i
const GOOGLE_DOC = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation)$/

/** 드라이브에 바로 넣은 파일이 우리 견적서 · 계약서 · 제안서인지 (아니면 null — 업체 것 · 참고 · 사진 · 압축은 적지 않음) */
export function autoVersionOf(path: string | null, name: string, mime: string | null): (DocName & { kind: VersionKind }) | null {
  const file = name.normalize('NFC').trim()
  if (!DOC_EXT.test(file) && !GOOGLE_DOC.test(mime ?? '')) return null
  if (isOthersPath(path) || isOthersPath(file)) return null
  const at = (path ?? '').split('/').filter(Boolean).slice(0, 2).map(folderKey)
  const kind = PROPOSAL_DIRS.every((d, i) => at[i] === folderKey(d)) ? (isProposalName(file) ? '제안서' : null) : versionKindOf(submitKindOf(path, file) ?? '기타 제출')
  if (kind === '견적서' && (!isOurName(file) || isNotQuote(file))) return null
  if (kind === '계약서' && (!/계약|약정|협약/.test(file) || /요청/.test(file))) return null
  if (kind === '제안서' && /요청|공고/.test(file)) return null
  return kind && { kind, ...parseDocName(file) }
}

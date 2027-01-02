// 제출 · 계약 자료 (2026-12-17 대표 '최종 견적서와 계약서 디자인시안등 우리가 제출하고 계약하는 자료를 모아 두는 곳을 따로 만들어
//  그리고 구글드라이브와 연동시키는 화면을 맨 위로') — 화면(src/lib/submitDocs.ts 가 그대로 씀)과 서버(drive-upload)가 같은 규칙
//  - 프로젝트 드라이브 폴더의 샘플 구성 그대로: 계약서 = 01.협의자료/04.계약서 · 낸 자료 = 01.협의자료/02.발신
//    (팀이 이미 '02.발신/20261216 - 대표님 시안 전송' 처럼 날짜 폴더에 낸 견적서 · 시안 · 제안서를 모아 둠)
//  - 인트라넷에서 올리면 계약서는 04.계약서 에, 나머지는 02.발신/<YYYYMMDD> - <종류> 에 새 파일로 · 드라이브에 직접 넣은 파일도 같은 칸에 보임
//  - 순수 함수만 (Deno · 브라우저 둘 다)

export const SUBMIT_KINDS = ['계약서', '최종 견적서', '입찰제안서', '디자인 시안', '기타 제출'] as const
export type SubmitKind = (typeof SUBMIT_KINDS)[number]

export const TALK_DIR = '01.협의자료'
export const CONTRACT_DIR = '04.계약서'
export const SENT_DIR = '02.발신'
/** 우리 견적서를 만드는 자리 (2026-12-31) — 프로젝트에 따라 01.협의자료 안이나 프로젝트 폴더 바로 아래 */
export const QUOTE_DIR = '05.견적서'
/** 제안서를 만드는 자리 (차수 기록만 · 화면의 칸에는 02.발신으로 낸 것이 보임) */
export const PROPOSAL_DIRS = ['02.성과물', '02.제안서']
/** 회의 녹음 · 회의록 (2026-12-21 대표 '회의록 작성을 위한 저장 기능과 녹음 기능') — 01.협의자료/03.회의록/<YYMMDD>_회의 */
export const MEETING_DIR = '03.회의록'
/** 회의 자리 (프로젝트 폴더 아래) — day = YYYYMMDD (한국 날짜) */
export const meetingDirs = (day: string): string[] => [TALK_DIR, MEETING_DIR, `${day.slice(2)}_회의`]
/** 회의 자리에 올릴 수 있는 것: 녹음(소리 · 웹 녹음은 video/webm 으로 오기도 함) · 받아쓴 글 */
export const meetingFileOk = (mime: string) => /^(audio\/|video\/(webm|mp4)|text\/plain)/.test(mime)

/** 폴더 이름 비교 열쇠 — 맥에서 만든 폴더(풀어쓴 한글 NFD) · '02. 발신' 처럼 빈칸이 끼어도 같은 폴더 */
export const folderKey = (name: string) => name.normalize('NFC').replace(/\s+/g, '').toLowerCase()

/** 올릴 자리 (프로젝트 폴더 아래 폴더 이름들) — day = YYYYMMDD (한국 날짜) */
export function submitDirs(kind: SubmitKind, day: string): string[] {
  if (kind === '계약서') return [TALK_DIR, CONTRACT_DIR]
  return [TALK_DIR, SENT_DIR, `${day} - ${kind}`]
}

/** 한국 날짜 YYYYMMDD */
export const kstDay = (ms = Date.now()) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, '')

const QUOTE = /견적/
/** 요청 · 발주 · 실행 · 원가 · 정산 · 내부검토는 우리가 내는 견적서가 아님 */
const NOT_QUOTE = /요청|발주(?!처)|실행|원가|정산|내부\s*검토/
/** 참고 · 업체 자료가 든 자리 (전문업체 · 업체수신 …) */
const OTHERS = /참고|업체|내부\s*검토/
const PROPOSAL = /제안서|입찰|proposal/i
const NOT_PROPOSAL = /요청|공고/
const DESIGN = /시안|제안|투시|렌더|모델링|디자인|도면|컨셉|concept|design|render/i
const BRAND = /아트리어|더위클리|arterior|weekly/i
const CODE = /(?<![A-Z0-9])(?:AR|TW|RS|PJ)\d{4}(?:-\d{1,3})?(?!\d)/i

const nfc = (s: string | null | undefined) => (s ?? '').normalize('NFC')
export const isNotQuote = (name: string) => NOT_QUOTE.test(nfc(name))
export const isProposalName = (name: string) => PROPOSAL.test(nfc(name)) && !NOT_PROPOSAL.test(nfc(name))
export const isOthersPath = (path: string | null | undefined) => OTHERS.test(nfc(path))
/** 맨 앞 이름표가 다른 회사면('[업체] 아트리어 …') 그 회사가 우리에게 낸 것 */
const foreignTag = (name: string): boolean => {
  const tag = /^\s*\[([^\]]+)\]/.exec(nfc(name))?.[1]
  return !!tag && !BRAND.test(tag) && !CODE.test(tag)
}
/** 우리 이름이나 프로젝트 연번이 든 우리 파일 */
export const isOurName = (name: string): boolean => !foreignTag(name) && (BRAND.test(nfc(name)) || CODE.test(name))

/** 드라이브 색인의 자리(path: 프로젝트 폴더 아래 '01.협의자료/02.발신/…') · 파일 이름 → 어느 칸인지 (해당 없으면 null)
 *  - 04.계약서 안 = 계약서 (이름이 견적서면 최종 견적서 · 2026-12-31)
 *  - 05.견적서 안 = 우리 이름이나 연번이 든 견적서만 최종 견적서 (업체 견적 · 실행 · 정산은 해당 없음 · 2026-12-31)
 *  - 02.발신 안: 날짜 폴더 끝 '- 최종 견적서' · '- 입찰제안서' …(인트라넷에서 올린 것)이 먼저, 아니면 파일 이름 → 폴더 이름 순으로
 *    (견적 → 최종 견적서 / 제안서 · 입찰 → 입찰제안서 / 시안 · 제안 · 투시 · 렌더 · 디자인 → 디자인 시안 / 나머지 → 기타 제출) */
export function submitKindOf(path: string | null | undefined, name: string): SubmitKind | null {
  const segs = nfc(path).split('/').filter(Boolean)
  const file = nfc(name)
  if (segs.length && folderKey(segs[0]) === folderKey(QUOTE_DIR)) segs.unshift(TALK_DIR)
  const keys = segs.map(folderKey)
  if (keys[0] !== folderKey(TALK_DIR)) return null
  const below = segs.slice(2).join('/')
  const quote = !isOthersPath(below) && !NOT_QUOTE.test(`${below} ${file}`)
  if (keys[1] === folderKey(CONTRACT_DIR)) return quote && QUOTE.test(file) && !/계약/.test(file) && !foreignTag(file) ? '최종 견적서' : '계약서'
  if (keys[1] === folderKey(QUOTE_DIR)) return quote && QUOTE.test(file) && isOurName(file) ? '최종 견적서' : null
  if (keys[1] !== folderKey(SENT_DIR)) return null
  for (const k of SUBMIT_KINDS) if (k !== '계약서' && segs.slice(2).some(s => folderKey(s).endsWith(`-${folderKey(k)}`))) return k
  for (const text of [file, below]) {
    if (quote && QUOTE.test(text)) return '최종 견적서'
    if (isProposalName(text)) return '입찰제안서'
    if (DESIGN.test(text)) return '디자인 시안'
  }
  return '기타 제출'
}

/** 프로젝트 문서(project_docs)의 종류 — 계약서 · 최종 견적서만 기록이 있음 (발주 리스트 · 업체별 결제의 발주처 줄 · 비서가 읽음) */
export const projectDocKind = (k: SubmitKind): '계약서' | '견적서' | null => (k === '계약서' ? '계약서' : k === '최종 견적서' ? '견적서' : null)

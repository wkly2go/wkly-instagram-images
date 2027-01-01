// 회사 자료실 순수 규칙 (시험 tests/company.test.ts) — 화면 · 저장 쪽은 companyApi.ts
import { isPdf, isWeb } from './docShare.ts'
import { safeSubUrl } from './subLinks.ts'

export const COMPANIES = ['공통', '아트리어', '더위클리'] as const
export type CompanyName = typeof COMPANIES[number]
export const CYCLES = ['월', '연', '구입', '기타'] as const
export const DOC_KINDS = ['자료', '양식'] as const
export type DocKind = typeof DOC_KINDS[number]
/** 분류 고르기에 먼저 보이는 이름 (직접 적어도 됨) */
export const DOC_CATEGORIES: Record<DocKind, string[]> = {
  자료: ['사업자등록증', '통장 사본', '회사 소개서', '사업계획서', '포트폴리오', '인증 · 확인서', '로고 · 브랜드', '계약서', '기타'],
  양식: ['견적서', '계약서', '제안서', '발주서', '보고서', '인사 · 근태', '공문 · 메일', '기타'],
}
export const MAX_FILE = 50 * 1024 * 1024

export interface CompanySub {
  id: string; name: string; company: CompanyName; plan: string; amount: number; currency: 'KRW' | 'USD'; cycle: typeof CYCLES[number]
  renew_on: string | null; account: string; pay_with: string; used_by: string; url: string; memo: string; active: boolean; updated_at: string
  /** 아래는 자동 갱신(서버)이 적는 칸 — 화면은 읽기만 */
  last_paid_on?: string | null; last_paid_amount?: number | null; last_paid_currency?: 'KRW' | 'USD' | null
  renew_source?: '직접' | '메일' | '계산'; ends_on?: string | null; check_note?: string; merged_into?: string | null
}
export type CompanySubInput = Pick<CompanySub, 'name' | 'company' | 'plan' | 'amount' | 'currency' | 'cycle' | 'renew_on' | 'account' | 'pay_with' | 'used_by' | 'url' | 'memo' | 'active'>
  /** 구입한 날 — 한 번 사서 쓰는 프로그램('구입')만 사람이 적음. 구독의 결제 확인일은 서버가 적음 */
  & { last_paid_on?: string | null }
export interface CompanyDoc {
  id: string; kind: DocKind; category: string; company: CompanyName; title: string; note: string
  file_path: string; file_name: string; file_size: number; mime: string; admin_only: boolean; created_by: string | null; created_at: string
  drive_file_id?: string | null; drive_url?: string | null
  /** 효과 버전만: 내려받기에 쓰는 PDF 자료 */
  pdf_doc_id?: string | null
  /** 사람이 고른 묶음 (비면 파일 형식대로) · 묶음 안 차례 (비면 맨 앞) */
  group_id?: string | null; group_sort?: number | null
}
export interface CompanyDocInput { kind: DocKind; category: string; company: CompanyName; title: string; note: string; admin_only: boolean; group_id?: string | null; group_sort?: number | null }


/** 오늘부터 갱신일까지 남은 날 (지났으면 음수) */
export function daysLeft(renewOn: string | null, today: string): number | null {
  if (!renewOn) return null
  return Math.round((Date.parse(`${renewOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
}
/** 요금을 내지 않는 플랫폼 계정 줄 */
export const isAccountOnly = (s: Pick<CompanySub, 'name'>) => s.name.startsWith('[계정]')

/** 한 번 사서 계속 쓰는 프로그램 (2026-12-25 대표 '구독에서 구입한 프로그램은 별도로 구분해') — 구독 수 · 합계 · 해지에서 뺌 */
export const isBought = (s: Pick<CompanySub, 'cycle'>) => s.cycle === '구입'

/** 구독 목록의 묶음 (2026-12-25 대표 '월구독과 년간구독 무료들 구분해') — 보이는 순서 그대로 */
export const SUB_GROUPS = ['월 구독', '연간 구독', '구입한 프로그램', '확인 필요', '그 밖', '무료', '해지'] as const
export type SubGroup = typeof SUB_GROUPS[number]
/** 주기나 요금제를 확인하지 못한 줄은 월 · 연으로 짐작하지 않고 '확인 필요'로. '그 밖'은 쓴 만큼 내거나 여러 해 치를 낸 것 */
export function subGroup(s: Pick<CompanySub, 'name' | 'cycle' | 'active' | 'check_note'>): SubGroup {
  if (!s.active) return '해지'
  if (s.cycle === '월') return '월 구독'
  if (s.cycle === '연') return '연간 구독'
  if (isBought(s)) return '구입한 프로그램'
  if (s.check_note) return '확인 필요'
  return isAccountOnly(s) ? '무료' : '그 밖'
}
/** 묶음 한 곳의 합계 — 월 구독은 한 달, 연간 구독은 1년 값 그대로(서로 나누거나 섞지 않음 · 통화도 따로). blank = 금액을 몰라 빠진 줄 수 */
export function subTotal(subs: readonly CompanySub[]): { KRW: number; USD: number; blank: number } {
  const t = { KRW: 0, USD: 0, blank: 0 }
  for (const s of subs) { if (s.amount > 0) t[s.currency] += s.amount; else t.blank++ }
  return t
}
export const money = (n: number, currency: 'KRW' | 'USD') =>
  currency === 'KRW' ? `${Math.round(n).toLocaleString('ko-KR')}원` : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const fileSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`)
/** 보관함 경로: 한글 이름은 넣지 않고 확장자만 남김 */
export function docPath(adminOnly: boolean, fileName: string, rand = Math.random().toString(36).slice(2, 10), at = Date.now()): string {
  const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(fileName)?.[1] ?? 'bin').toLowerCase()
  return `${adminOnly ? 'admin' : 'team'}/${at}-${rand}.${ext}`
}
/** 넣기 전 확인 — 문제가 있으면 그 이유 */
export function subProblem(v: CompanySubInput): string | null {
  if (!v.name.trim()) return '프로그램 이름을 적어 주세요.'
  if (!Number.isFinite(v.amount) || v.amount < 0) return '금액을 숫자로 적어 주세요.'
  if (v.url.trim() && !safeSubUrl(v.url)) return '계정 주소는 https:// 로 시작하는 주소만 적어 주세요.'
  if (/비밀번호|password|passwd|pw\s*[:=]/i.test(`${v.account} ${v.memo}`)) return '비밀번호는 적지 않습니다. 계정(아이디)만 적어 주세요.'
  if (/\b(?:\d[ -]?){13,16}\b/.test(`${v.pay_with} ${v.memo}`)) return '카드 번호 전체는 적지 않습니다. 끝 네 자리만 적어 주세요.'
  return null
}
export function docsFilter(docs: readonly CompanyDoc[], f: { kind: DocKind | '전체'; company: CompanyName | '전체'; q: string }): CompanyDoc[] {
  const words = f.q.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean)
  const text = (d: CompanyDoc) => `${d.title} ${d.category} ${d.file_name} ${d.note}`.normalize('NFC').toLowerCase()
  return docs.filter(d => (f.kind === '전체' || d.kind === f.kind) && (f.company === '전체' || d.company === f.company)
    && words.every(w => text(d).includes(w)))
}

/** 분류가 '사업계획서'인 파일은 형식과 상관없이 '사업계획서' 묶음에 모인다 (2027-01-01 대표 '사업계획서를 회사 양식에 포함시켜' — 따로 있던 탭을 없앰) */
export const PLAN_CATEGORY = '사업계획서'
export const isPlan = (d: Pick<CompanyDoc, 'category'>) => d.category.trim() === PLAN_CATEGORY
/** 문서 양식은 따로 보관한다 (2027-01-01 대표 '양식은 별도로 사업계획서 자리로 이동시켜, 문서 양식들은 별도로 보관할거야') */
export const docsOfTab = <T extends Pick<CompanyDoc, 'kind'>>(docs: readonly T[], tab: DocTab): T[] => docs.filter(d => tabOf(d.kind) === tab)
export const tabOf = (kind: DocKind): DocTab => (kind === '양식' ? 'forms' : 'docs')
/** 올리는 파일이 모두 사업계획서나 IR 자료면 분류와 '관리자만 보기'를 미리 골라 둔다 (모르고 팀 전체에 열리지 않게) */
export const looksLikePlan = (names: readonly string[]) => names.length > 0 && names.every(n => /사업\s*계획서|(^|[^a-z])IR([^a-z]|$)/i.test(n.normalize('NFC')))

/** 자료 묶음 (2026-12-27 대표 '효과있는 것과 분류를 다시해'): 움직이는 효과 버전과 PDF 를 섞지 않음.
 *  묶음 안은 분류 순서 그대로, 같은 분류는 새로 올린 날부터 · 같은 날은 이름순 (효과 버전과 PDF 가 같은 차례로 보임) */
export const DOC_GROUPS = ['움직이는 효과 버전', 'PDF', '문서 파일', PLAN_CATEGORY] as const
export type DocGroup = typeof DOC_GROUPS[number]
export const docGroup = (d: Pick<CompanyDoc, 'file_name' | 'mime'>): DocGroup =>
  isWeb(d.file_name) ? '움직이는 효과 버전' : isPdf(d.file_name, d.mime) ? 'PDF' : '문서 파일'
/** 사람이 고르지 않았을 때 들어갈 기본 묶음. 사업계획서 폴더는 잠긴 폴더라(2027-01-02) '관리자만 보기'인 것만 저절로 들어간다 — DB planbox_in 과 같은 뜻 */
export const homeGroup = (d: Pick<CompanyDoc, 'file_name' | 'mime' | 'category' | 'admin_only'>): DocGroup => (isPlan(d) && d.admin_only ? PLAN_CATEGORY : docGroup(d))
/** 화면에서 바꾸는 묶음 (표 company_doc_groups · 2026-12-31 대표 '묶음 구성과 이름을 변경할 수 있도록 만들어').
 *  auto 가 있으면 파일 형식대로 저절로 모이는 기본 묶음 — 이름과 순서만 바꾸고 지우지 않는다 */
export type DocTab = 'docs' | 'forms'
export interface DocGroupRow { id: string; tab: DocTab; auto: DocGroup | null; name: string; sort: number }
export const defaultGroups = (tab: DocTab = 'docs'): DocGroupRow[] => DOC_GROUPS.filter(g => tab === 'docs' || g === 'PDF' || g === '문서 파일').map((g, i) => ({ id: g, tab, auto: g, name: g, sort: i + 1 }))
/** 이 탭에서 쓰는 묶음. '사진' 묶음은 없앰(2027-01-01 대표 '사진은 제거하고' — 사진은 문서 파일로 모임). 표에 줄이 없으면 기본 묶음 */
export function groupsOfTab(rows: readonly (Omit<DocGroupRow, 'tab' | 'auto'> & { tab: string; auto: string | null })[], tab: DocTab): DocGroupRow[] {
  return rows.filter(g => g.tab === tab && (!g.auto || (DOC_GROUPS as readonly string[]).includes(g.auto))) as DocGroupRow[]
}
/** 묶음마다 카드. 사람이 고른 묶음이 이 탭에 없으면(지웠거나 다른 탭) 형식대로. 차례를 정하지 않은 자료가 앞 */
export function docsGrouped(docs: readonly CompanyDoc[], dayOf: (at: string) => string = at => at.slice(0, 10), groups: readonly DocGroupRow[] = defaultGroups('docs'), empty = false): { group: DocGroupRow; docs: CompanyDoc[] }[] {
  const order = [...new Set(docs.map(d => `${d.kind}/${d.category}`))]
  const sorted = [...docs].sort((a, b) => (a.group_sort ?? 0) - (b.group_sort ?? 0) || order.indexOf(`${a.kind}/${a.category}`) - order.indexOf(`${b.kind}/${b.category}`)
    || dayOf(b.created_at).localeCompare(dayOf(a.created_at)) || a.title.localeCompare(b.title, 'ko'))
  const home = (d: CompanyDoc) => (groups.find(g => g.id === d.group_id) ?? groups.find(g => g.auto === homeGroup(d)) ?? groups.find(g => g.auto === docGroup(d)) ?? groups[0])?.id
  return [...groups].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'ko')).map(group => ({ group, docs: sorted.filter(d => home(d) === group.id) })).filter(x => empty || x.docs.length)
}


/** 드라이브에도 저장할 자료인가 — '관리자만 보기'는 보관함에만 (드라이브는 팀원 화면이 회사 계정으로 읽을 수 있음) */
export const driveWanted = (d: Pick<CompanyDoc, 'admin_only' | 'drive_file_id'>): boolean => !d.admin_only && !d.drive_file_id

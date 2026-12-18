// 누적 내역 (2026-12-13 대표 지시 '쿠팡의 구매내역은 업체 하나에 리스트 누적되는 업데이트형으로 만들고 공사 부분은 자재 구매로 만들어,
//  노무비도 동일한 구조로 만들어' · '쿠팡 및 운영비 등은 영수증 첨부하면 자동으로 기입되도록')
//  - 선금 · 중도금 · 잔금으로 나누는 업체와 달리, 살 때마다 · 일할 때마다 한 줄씩 쌓이는 것은 한 줄(묶음)로 보이고 펼치면 목록
//  - 줄 하나 = 결제(payments) 한 건 그대로 (새 줄은 stage '내역') → 결제 대장 · 장부 · 비서 도구는 예전처럼 읽음 · DB 구조 변경 없음
//  - 인터넷 구매 = 쿠팡 · 네이버 등 구매처를 줄마다 고르는 기본 묶음(공사구분 '자재 구매') / 노무비 · 운영비 = 공사구분으로 묶음(줄마다 이름이 다름)
//  - 경영업무(월별) 프로젝트에는 쓰지 않음 (그쪽은 월별 칸)
import type { Payment } from './types'

export const LIST_STAGE = '내역'
export const MATERIAL_CATEGORY = '자재 구매'
/** 공사구분 하나가 한 묶음이 되는 것 (줄마다 사람 · 가게 이름이 다름) */
export const GROUP_CATEGORIES = ['노무비', '운영비']
/** 인터넷 구매 (2026-12-13 대표 '인터넷 구매 기본으로 고정시켜, 쿠팡, 네이버 등 선택할 수 있게만들어'):
 *  쿠팡 묶음을 '인터넷 구매' 한 줄로 바꿈 — 표에 늘 있는 기본 줄 · 줄마다 구매처(쿠팡 · 네이버 …)를 고름 · 구매처 이름은 결제의 payee 그대로
 *  새 줄은 stage '인터넷 구매' (이름이 목록에 없는 구매처도 이 묶음에 남게) */
export const NET_STAGE = '인터넷 구매'
const NET_STORES: [RegExp, string][] = [
  [/쿠팡|coupang/i, '쿠팡'],
  [/네이버|naver|스마트스토어/i, '네이버'],
  [/11번가|11st/i, '11번가'],
  [/g마켓|지마켓|gmarket/i, 'G마켓'],
  [/옥션|auction/i, '옥션'],
  [/ssg|쓱닷컴|이마트몰/i, 'SSG'],
  [/오늘의집|버킷플레이스/i, '오늘의집'],
  [/알리익스프레스|aliexpress/i, '알리익스프레스'],
  [/테무|temu/i, '테무'],
  [/아마존|amazon/i, '아마존'],
]
/** 구매처 고르기 목록 */
export const NET_STORE_NAMES = [...NET_STORES.map(([, n]) => n), '기타']
/** 글(업체 이름 · 영수증의 가게) → 인터넷 구매처 이름 (아니면 null) · 네이버 광고 · 클라우드 같은 이용료는 구매가 아님 */
export function netStoreName(text: string | null | undefined): string | null {
  const t = (text ?? '').trim()
  if (!t || /광고|애즈|ads|클라우드|cloud/i.test(t)) return null
  return NET_STORES.find(([re]) => re.test(t))?.[1] ?? null
}

/** 퀵비 (2026-12-17 대표 '퀵비는 운영비 항목에 포함시켜'): 업체 이름 · 공사구분에 '퀵'이 들어가거나(퀵실버 같은 상표 제외)
 *  항목이 퀵비 · 퀵서비스 · 퀵배송 · 퀵 착불 · '… 퀵' 이면 공사구분과 상관없이 운영비 묶음.
 *  DB 트리거(private.payments_quick_fee · 20261217120000)도 같은 규칙으로 공사구분을 '운영비'로 저장 — QUICK_TITLE 은 SQL 과 같은 글(시험이 확인) */
export const QUICK_TITLE = '퀵\\s*(?:비용?|서비스|배송|배달|발송|운송|착불|요금|기사|화물)|(?:오토바이|오토|다마스|라보|지하철|도보|번개|총알)\\s*퀵|퀵$'
const QUICK_TITLE_RE = new RegExp(QUICK_TITLE)
export function isQuickFee(p: Pick<Payment, 'payee' | 'title' | 'category'>): boolean {
  const payee = (p.payee ?? '').trim()
  return /퀵/.test(p.category ?? '') || (/퀵/.test(payee) && !/퀵실버/.test(payee)) || QUICK_TITLE_RE.test((p.title ?? '').trim())
}
/** 저장할 공사구분 — 매입 퀵비는 '운영비' (노무비로 적은 것은 그대로) */
export function quickCategory(direction: Payment['direction'], p: Pick<Payment, 'payee' | 'title' | 'category'>): string | null {
  const cat = (p.category ?? '').trim() || null
  return direction === '지급' && cat !== '노무비' && isQuickFee(p) ? '운영비' : cat
}

const norm = (s: string) => s.replace(/\s|㈜|\(주\)|주식회사/g, '').toLowerCase()

export interface ListDef {
  key: string
  /** store = 구매처 한 곳 · category = 공사구분 한 묶음 · net = 인터넷 구매(줄마다 구매처를 고름) */
  kind: 'store' | 'category' | 'net'
  name: string
  category: string
}
export interface ListGroup extends ListDef {
  /** 날짜 순 (오래된 것 위 · 새 줄이 아래에 쌓임) */
  lines: Payment[]
  total: number
  paid: number
  /** 영수증 · 증빙이 붙은 줄 수 */
  proofs: number
  last: string | null
}

/** 인터넷 구매 묶음 — 표에 늘 있는 기본 줄 */
export const NET_LIST: ListDef = { key: 'net', kind: 'net', name: '인터넷 구매', category: MATERIAL_CATEGORY }
/** 기본 묶음 (인터넷 구매는 늘 보이고, 노무비 · 운영비는 화면 아래 단추로 엶) */
export const BASE_LISTS: ListDef[] = [
  NET_LIST,
  { key: 'cat:노무비', kind: 'category', name: '노무비', category: '노무비' },
  { key: 'cat:운영비', kind: 'category', name: '운영비', category: '운영비' },
]

export const lineDate = (p: Pick<Payment, 'paid_date' | 'requested_date' | 'due_date' | 'created_at'>) => p.paid_date ?? p.requested_date ?? p.due_date ?? p.created_at.slice(0, 10)
const live = (p: Payment) => p.status !== '취소' && !p.is_estimate

/** 이 결제가 누적 내역이면 어느 묶음인지 (아니면 null = 선금 · 중도금 · 잔금 업체)
 *  monthly(경영업무 · 월별 칸): 정기 입출금은 월별 칸에 그대로 두고, 쿠팡과 '내역'으로 넣은 줄(영수증 등)만 묶음 */
export function listOf(p: Payment, monthly = false): ListDef | null {
  if (p.direction !== '지급' || p.is_estimate) return null
  const cat = quickCategory(p.direction, p) ?? ''
  const listed = p.stage === LIST_STAGE || p.stage === NET_STAGE
  if (GROUP_CATEGORIES.includes(cat) && (!monthly || listed)) return { key: `cat:${cat}`, kind: 'category', name: cat, category: cat }
  const payee = (p.payee ?? '').trim()
  if (p.stage === NET_STAGE || (netStoreName(payee) && !/광고/.test(cat))) return NET_LIST
  if ((cat === MATERIAL_CATEGORY || listed) && payee) return { key: `store:${norm(payee)}`, kind: 'store', name: payee, category: cat || MATERIAL_CATEGORY }
  return null
}

/** 결제를 '단계 업체'와 '누적 내역 묶음'으로 나눔 · extra = 아직 줄이 없어도 보일 묶음 */
export function splitLists(payments: Payment[], extra: ListDef[] = [], monthly = false): { staged: Payment[]; groups: ListGroup[] } {
  const staged: Payment[] = []
  const map = new Map<string, ListGroup>()
  const ensure = (d: ListDef) => {
    let g = map.get(d.key)
    if (!g) map.set(d.key, (g = { ...d, lines: [], total: 0, paid: 0, proofs: 0, last: null }))
    return g
  }
  for (const p of payments) {
    const d = listOf(p, monthly)
    if (!d) staged.push(p)
    else if (live(p)) ensure(d).lines.push(p)
  }
  for (const d of extra) ensure(d)
  const groups = [...map.values()]
  for (const g of groups) {
    g.lines.sort((a, b) => lineDate(a).localeCompare(lineDate(b)) || a.created_at.localeCompare(b.created_at))
    g.total = g.lines.reduce((n, p) => n + p.amount, 0)
    g.paid = g.lines.filter(p => p.status === '완료' || !!p.paid_date).reduce((n, p) => n + p.amount, 0)
    g.proofs = g.lines.filter(p => !!p.proof_url).length
    g.last = g.lines.length ? lineDate(g.lines[g.lines.length - 1]) : null
  }
  const rank = (g: ListGroup) => (g.kind === 'net' ? -1 : g.kind === 'store' ? 0 : 1 + GROUP_CATEGORIES.indexOf(g.category))
  return { staged, groups: groups.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko')) }
}

export interface LineInput {
  date: string
  /** 사람 · 가게 이름 (공사구분 묶음) · 구매처 (인터넷 구매) — 구매처 한 곳 묶음은 묶음 이름 */
  payee?: string
  title: string
  amount: number
  vat?: number
  /** 이미 낸 돈인지 (카드 구매 · 영수증 = true) — 안 주면 구매처 · 운영비는 true, 노무비는 false */
  paid?: boolean
}

/** 새 줄 → 저장할 결제 한 건 */
export function lineDraft(g: ListDef, d: LineInput, projectId: string): Partial<Payment> {
  const labor = g.category === '노무비'
  const paid = d.paid ?? !labor
  const net = g.kind === 'net'
  const payee = g.kind === 'store' ? g.name : (d.payee ?? '').trim() || (net ? NET_STORE_NAMES[0] : g.name)
  return {
    project_id: projectId,
    direction: '지급',
    payee,
    category: g.category,
    title: d.title.trim() || (g.kind === 'category' ? g.category : `${payee} 구매`),
    contract_type: labor ? '일용근로' : '카드',
    stage: net ? NET_STAGE : LIST_STAGE,
    amount: Math.round(d.amount),
    vat: Math.round(d.vat ?? 0),
    tax_invoice: '해당 없음',
    requested_date: d.date,
    paid_date: paid ? d.date : null,
    status: paid ? '완료' : '예정',
  }
}

/** 같은 영수증을 두 번 넣지 않게: 같은 날 · 같은 금액 · (구매처 묶음이 아니면 같은 이름) */
export function sameLine(lines: Payment[], d: { date: string; amount: number; payee?: string | null }): Payment | undefined {
  const who = d.payee ? norm(d.payee) : ''
  return lines.find(p => lineDate(p) === d.date && p.amount === Math.round(d.amount) && (!who || norm(p.payee ?? '') === who))
}

export interface AccountView {
  /** 계좌번호 (적힌 그대로) */
  no: string
  /** 번호 위 줄: 은행 + (예금주 — 업체 · 사람 이름과 다를 때만) */
  line: string
  /** 누르면 복사할 글: 숫자와 '-' 만 (은행 앱 계좌 칸에 바로 붙여 넣기 · 업체 표와 같음) */
  copy: string
  /** 마우스를 올리면 보이는 전체: 은행 · 번호 · 예금주 */
  title: string
}
/** 누적 내역 줄의 계좌 (2026-12-18 대표 '계좌번호 외부에서 확인가능하게' — '자세히'를 열지 않아도 줄에서 보임) · 번호가 없으면 null */
export function accountView(p: Pick<Payment, 'bank_name' | 'account_no' | 'account_holder' | 'payee'>): AccountView | null {
  const no = (p.account_no ?? '').trim()
  if (!no) return null
  const bank = (p.bank_name ?? '').trim()
  const holder = (p.account_holder ?? '').trim()
  const who = norm(p.payee ?? '')
  const h = norm(holder)
  const showHolder = !!h && !(who && (h.includes(who) || who.includes(h)))
  const digits = no.replace(/[^\d-]/g, '')
  return {
    no,
    line: [bank, showHolder ? `(${holder})` : null].filter(Boolean).join(' '),
    copy: /\d/.test(digits) ? digits : no,
    title: [bank, no, holder ? `예금주 ${holder}` : null].filter(Boolean).join(' · '),
  }
}

/** 영수증에서 읽은 가게 이름 → 어느 묶음에 넣을지 (쿠팡 · 네이버 같은 인터넷 구매처는 인터넷 구매, 나머지는 운영비) */
export function listForStore(store: string | null): ListDef {
  return netStoreName(store) ? NET_LIST : BASE_LISTS[2]
}

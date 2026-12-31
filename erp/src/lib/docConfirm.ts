// 견적서 · 제안서 · 계약서 대표 확인 (2026-12-31 대표 '대표 확인 개발') — 형식과 순수 규칙
//  - 확정은 대표가 본 그 파일(드라이브 id + 고친 때)에만 붙는다. 막는 곳은 DB 함수 doc_confirm_decide · 트리거
import type { Approval } from './types'
import type { DocVersion } from './submitDocs'

/** 결재 종류 이름 (approvals.kind) */
export const DOC_CONFIRM_KIND = '제출 자료'

/** 프로젝트 화면이 차수 줄 옆에 보이는 확인 요청 (취소한 것은 빼고) */
export interface DocConfirm {
  id: string
  status: '대기' | '승인' | '반려'
  document_id: string
  due: string | null
  note: string | null
  /** 고칠 것 · 확인하면서 남긴 말 */
  comment: string | null
  requested_by: string | null
  approver_id: string | null
  decided_by: string | null
  decided_at: string | null
  created_at: string
}

/** 확인 화면이 열릴 때 읽는 것 (DB doc_confirm_look) */
export interface DocConfirmLook {
  approval: Approval
  doc: DocVersion | null
  /** 드라이브에서 마지막으로 고친 때 — 승인할 때 그대로 돌려보내 '본 그 파일'인지 견줌 */
  mark: string | null
  changed_since_request: boolean
  /** 같은 문서에 더 새 차수가 있음 */
  newer: boolean
  prev: Pick<DocVersion, 'id' | 'version' | 'doc_date' | 'amount_supply' | 'amount_read' | 'status' | 'url' | 'note'>[]
  last_comment: string | null
  project: { id: string; code: string | null; name: string; division: string | null } | null
}

/** 제출 마감 (project_bids) */
export interface ProjectBid {
  project_id: string
  due_at: string
  place: string | null
  owner_id: string | null
  /** 거꾸로 계산해 만든 할 일 네 가지의 지금 상태 */
  steps: { step: 'proposal' | 'quote' | 'confirm' | 'submit'; task_id: string; status: string; due_date: string | null }[]
}

// ── 순수 규칙 (시험 tests/doc-confirm.test.ts) — 시각은 모두 한국 시각
const DAY = 86_400_000
const KST = 9 * 3_600_000
const kst = (ms: number) => new Date(ms + KST).toISOString()
export const isDocConfirm = (a: { kind: string }): boolean => a.kind === DOC_CONFIRM_KIND

/** '01.05 14:00' (비었거나 못 읽으면 빈 글) */
export function dueLabel(due: string | null | undefined): string {
  const t = due ? Date.parse(due) : NaN
  if (Number.isNaN(t)) return ''
  const k = kst(t)
  return `${k.slice(5, 7)}.${k.slice(8, 10)} ${k.slice(11, 16)}`
}
/** 24시간 안이거나 이미 지났으면 급함(빨강) */
export const dueUrgent = (due: string | null | undefined, now = Date.now()): boolean => !!due && Date.parse(due) - now < DAY
export const duePast = (due: string | null | undefined, now = Date.now()): boolean => !!due && Date.parse(due) < now

/**
 * 확인 요청의 '언제까지' 기본값
 *  - 제출 마감이 있으면 그 하루 전 18시 (이미 지났으면 마감 시각)
 *  - 없거나 마감이 지났으면 다음 업무일 18시 (주말 · 공휴일 건너뜀)
 */
export function defaultDue(bidDue: string | null | undefined, now = Date.now(), holidays: ReadonlySet<string> = new Set()): string {
  const at18 = (ms: number) => Date.parse(`${kst(ms).slice(0, 10)}T18:00:00+09:00`)
  const bid = bidDue ? Date.parse(bidDue) : NaN
  if (bid > now) {
    const eve = at18(bid - DAY)
    return new Date(eve > now ? eve : bid).toISOString()
  }
  let d = now + DAY
  while ([0, 6].includes(new Date(d + KST).getUTCDay()) || holidays.has(kst(d).slice(0, 10))) d += DAY
  return new Date(at18(d)).toISOString()
}

/** 처리할 것 순서: 마감이 있는 것 먼저 · 가까운 순, 나머지는 받은 순서 그대로 */
export function byDue<T extends { due?: string | null }>(list: readonly T[]): T[] {
  const at = (x: T) => { const t = x.due ? Date.parse(x.due) : NaN; return Number.isNaN(t) ? Infinity : t }
  return list.map((x, i) => ({ x, i, t: at(x) })).sort((a, b) => (a.t === b.t ? a.i - b.i : a.t - b.t)).map(o => o.x)
}

/** 결재 제목 — '견적서 2차 · 문서 제목' (금액은 넣지 않음 · DB doc_confirm_request 와 같은 꼴) */
export const confirmTitle = (kind: string, label: string | null | undefined, title: string): string => `${[kind, label?.trim().slice(0, 20)].filter(Boolean).join(' ')} · ${title.trim()}`.slice(0, 200)

/** 화면에 보이는 금액: 확인한 공급가, 없으면 읽은 금액 — 승인할 때 함께 보내 '본 그 금액'인지 견줌 */
export const shownAmount = (r: { amount_supply: number | null; amount_read?: number | null } | null | undefined): number | null => r?.amount_supply ?? r?.amount_read ?? null

/** 앞 차수보다 얼마나 달라졌는지 — 금액을 둘 다 알 때만 (폐기한 차수는 건너뜀) */
export function lookChange(l: Pick<DocConfirmLook, 'doc' | 'prev'>): number | null {
  const now = shownAmount(l.doc), was = shownAmount(l.prev.find(p => p.status !== '폐기'))
  return now == null || was == null ? null : now - was
}

/** 화면이 보여 준 파일의 이름표 — 이것이 바뀌면 다시 열고, 다시 열리기 전에는 승인하지 못함 */
export const fileKey = (l: Pick<DocConfirmLook, 'doc' | 'mark'> | null): string => (l?.doc ? `${l.doc.id}|${l.doc.drive_id ?? l.doc.url}|${l.mark ?? ''}` : '')

/** 드라이브에서 방금 고쳐 아직 목록(5분 동기화)에 안 들어온 파일인지 — 지금 승인하면 곧 풀리므로 잠깐 기다림 (10분이 지나도 안 들어오면 기다리지 않음) */
export function fileSettling(mark: string | null, modified: string | null | undefined, now = Date.now()): boolean {
  if (!mark || !modified) return false
  const m = Date.parse(modified)
  return m - Date.parse(mark) > 2000 && now - m < 10 * 60_000
}

type Asked = { status: string; can_decide?: boolean; requested_by: string | null }
/** 내가 처리할 결재인지 — 메뉴 숫자(navigationCounts) · 홈 · 보고서 · 채팅 카드 · 알림이 모두 이 규칙 (내가 올린 것은 대표만) */
export const mayDecide = (a: Asked, me: { id: string; role: string }): boolean => a.status === '대기' && !!a.can_decide && (a.requested_by !== me.id || me.role === 'admin')
export const toDecide = <T extends Asked>(list: readonly T[], me: { id: string; role: string }): T[] => list.filter(a => mayDecide(a, me))

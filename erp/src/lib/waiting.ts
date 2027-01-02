// '나를 기다리는 것' (2026-12-31 · 20261231234000_waiting_for_me.sql) — 여러 화면에 흩어진 '내가 처리해야 끝나는 것'을 한 칸에.
//  결재 · 할 일 · 콘텐츠 검수는 화면이 이미 받는 목록으로, 나머지(신청 · 문의 · 메일 · 마감 …)는 DB 함수 waiting_for_me 로 받음 · 새 알림은 만들지 않음
//  읽었다고 사라지지 않고 처리해야 사라짐. 순수 규칙이라 시험(tests/waiting.test.ts)이 그대로 부름
import { toDecide } from './docConfirm.ts'
import type { ApprovalSummary, AttendanceCheckin, Task } from './types'

export type WaitKind = 'approval' | 'leave' | 'plan' | 'checkin' | 'ad' | 'pay' | 'inquiry' | 'inquiry_old' | 'mail' | 'sent' | 'fix' | 'bid' | 'guest' | 'quote' | 'close' | 'tasks' | 'review' | 'planask'

/** DB 함수가 돌려주는 한 줄 */
export interface WaitRow {
  k: WaitKind
  ref: string
  title: string
  who: string | null
  project: string | null
  at: string | null
  due: string | null
  link: string
  n: number
}
export interface WaitItem extends WaitRow {
  /** 줄 앞의 종류 이름 */
  tag: string
  /** 왜 지금인지: '오늘 14:00까지' · '3일째 답 없음' */
  why: string
  /** 늦었거나 하루 안에 끝내야 하는 것 (빨강) */
  hot: boolean
  approval?: ApprovalSummary
}

export interface WaitingApi {
  waitingForMe(): Promise<WaitRow[]>
  /** 메일 · 협업방 글을 '답할 것 없음'으로, 보낸 견적을 이레 '기다리기'로 넘김 (false = 되돌리기) */
  skipWaiting(k: WaitKind, ref: string, on: boolean): Promise<void>
}

const DAY = 86_400_000
const KST = 9 * 3_600_000
const kst = (ms: number) => new Date(ms + KST).toISOString()
/** 한국 날짜로 며칠 뒤인지 (지났으면 음수) */
const daysTo = (ms: number, now: number) => Math.floor((ms + KST) / DAY) - Math.floor((now + KST) / DAY)
const time = (s: string | null | undefined) => { const t = s ? Date.parse(s) : NaN; return Number.isNaN(t) ? null : t }

const TAG: Record<WaitKind, string> = { approval: '결재', leave: '휴가 신청', plan: '근무 신청', checkin: '휴대폰 출근', ad: '광고 승인', pay: '결제', inquiry: '문의', inquiry_old: '문의', mail: '메일 답장', sent: '보낸 메일', fix: '고칠 문서', bid: '제출 마감', guest: '협업방', quote: '답 기다림', close: '마감', tasks: '할 일', review: '검수', planask: '열람 신청' }
/** 여러 건을 묶은 줄: 한 건짜리 급한 것 뒤에 */
const BUNDLE: WaitKind[] = ['inquiry_old', 'tasks', 'review']
/** 시각까지 정해진 것 (나머지는 날짜만) */
const CLOCK: WaitKind[] = ['approval', 'bid']
const REPLY: WaitKind[] = ['inquiry', 'mail', 'guest']

/** '왜 지금'과 빨강 여부 */
export function reason(r: Pick<WaitRow, 'k' | 'at' | 'due'> & { who?: string | null }, now: number): { why: string; hot: boolean } {
  const due = time(r.due)
  if (due != null) {
    const d = daysTo(due, now)
    const k = kst(due)
    const day = d === 0 ? '오늘' : d === 1 ? '내일' : `${k.slice(5, 7)}.${k.slice(8, 10)}`
    if (r.k === 'leave' || r.k === 'plan') return { why: d < 0 ? '날짜 지남' : `${day} 시작`, hot: d <= 1 }
    if (d < 0) return { why: `${-d}일 지남`, hot: true }
    if (!CLOCK.includes(r.k)) return { why: `${day}까지`, hot: d === 0 }
    return due < now ? { why: `${k.slice(11, 16)} 지남`, hot: true } : { why: `${day} ${k.slice(11, 16)}까지`, hot: due - now < DAY }
  }
  const at = time(r.at)
  if (r.k === 'close') return { why: '마감 전', hot: false }
  if (at == null) return { why: '확인 필요', hot: false }
  const d = Math.max(0, -daysTo(at, now))
  if (r.k === 'sent') return { why: r.who ?? '확인 필요', hot: true }
  if (REPLY.includes(r.k)) return { why: d === 0 ? '오늘 받음' : `${d}일째 답 없음`, hot: d >= 2 }
  if (r.k === 'quote') return { why: `${d}일째 답 없음`, hot: d >= 10 }
  if (r.k === 'inquiry_old') return { why: `${d}일째 답 없음`, hot: false }
  return { why: d === 0 ? '오늘 받음' : `${d}일째 대기`, hot: d >= 3 }
}

export interface WaitInput {
  rows: readonly WaitRow[]
  approvals: readonly ApprovalSummary[]
  tasks: readonly Pick<Task, 'id' | 'title' | 'status' | 'assignee_id' | 'created_by' | 'created_at' | 'due_date' | 'origin_ref' | 'project_id'>[]
  /** 콘텐츠 검수 한 줄 (lib/contentReview.ts reviewLine) */
  review?: { text: string; sub: string; to: string } | null
  /** 오늘 휴대폰 출근 가운데 관리자가 확인할 것 (사전 신청이 없던 것) */
  checkins?: readonly Pick<AttendanceCheckin, 'id' | 'user_id' | 'at' | 'kind' | 'note' | 'status'>[]
  me: { id: string; role: string }
  /** 활성 사람 팀원의 이름 (AI · 그만둔 사람은 null) */
  person: (id: string | null) => string | null
  nameOf?: (id: string | null) => string
  projectOf?: (id: string | null | undefined) => string | null
  now: number
}

export function waitingItems(i: WaitInput): WaitItem[] {
  const today = kst(i.now).slice(0, 10)
  const item = (r: WaitRow, more: Partial<WaitItem> = {}): WaitItem => ({ ...r, tag: TAG[r.k] ?? '확인', ...reason(r, i.now), ...more })
  // 보낸 메일의 who 는 상태('보내지 못함' · '확인 필요')라 줄 앞에만 적음
  const out: WaitItem[] = i.rows.map(r => item(r, r.k === 'sent' ? { who: null } : {}))
  for (const a of toDecide(i.approvals, i.me))
    out.push(item({ k: 'approval', ref: a.id, title: a.title, who: i.nameOf?.(a.requested_by) || null, project: i.projectOf?.(a.project_id) ?? null, at: a.created_at, due: a.due ?? null, link: `/approvals?id=${a.id}`, n: 1 }, { approval: a, ...(a.kind ? { tag: a.kind } : {}) }))
  // 본인 것은 다른 신청처럼 여기에 올리지 않음
  if (i.me.role === 'admin') for (const c of i.checkins ?? []) if (c.status === '대기' && c.user_id !== i.me.id)
    out.push(item({ k: 'checkin', ref: c.id, title: `${kst(Date.parse(c.at)).slice(11, 16)} ${c.kind}${c.note ? ` · ${c.note}` : ''}`, who: i.nameOf?.(c.user_id) || null, project: null, at: c.at, due: null, link: '/hr?tab=attendance', n: 1 }))
  // 할 일은 건수 한 줄만 (개인 업무의 '내 할 일' 표와 겹치지 않게). 이미 제 줄이 있는 것(고칠 문서 · 제출 · 문의 답장)은 두 번 세지 않음
  const own = new Set(i.rows.flatMap(r => (r.k === 'fix' ? [r.ref] : r.k === 'bid' ? [`bid:${r.ref}:submit`] : r.k === 'inquiry' ? [`inquiry:${r.ref}`] : [])))
  const mine = i.tasks.filter(t => t.assignee_id === i.me.id && t.status !== '완료' && !own.has(t.id) && !own.has(t.origin_ref ?? ''))
  const late = mine.filter(t => t.due_date && t.due_date < today).length
  const due = mine.filter(t => t.due_date === today).length
  // 다른 팀원이 맡겼는데 아직 시작하지 않은 일
  const given = mine.filter(t => t.status === '할 일' && !t.origin_ref && !(t.due_date && t.due_date <= today) && t.created_by !== i.me.id && i.person(t.created_by))
  if (late + due + given.length)
    out.push({
      k: 'tasks', ref: 'tasks', title: [due && `오늘 마감 ${due}건`, late && `기한 지난 것 ${late}건`, given.length && `맡겨 받은 일 ${given.length}건`].filter(Boolean).join(' · '),
      who: [...new Set(given.map(t => i.person(t.created_by)))].slice(0, 2).join(' · ') || null, project: null, at: null, due: null,
      link: due || given.length ? '/projects?view=mine' : '/overdue', n: late + due + given.length, tag: TAG.tasks, why: late ? '기한 지남' : due ? '오늘까지' : '시작 전', hot: late > 0,
    })
  if (i.review) out.push({ k: 'review', ref: 'review', title: i.review.text, who: i.review.sub, project: null, at: null, due: null, link: i.review.to, n: 1, tag: TAG.review, why: '확인 대기', hot: false })
  // 묶은 줄은 뒤로 → 빨강 먼저 → 마감 가까운 순 → 오래 기다린 순
  const rank = (x: WaitItem) => (BUNDLE.includes(x.k) || x.k === 'close' ? 2 : x.hot ? 0 : 1)
  const by = (a: number | null, b: number | null) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : a - b)
  return out.map((x, n) => ({ x, n })).sort((a, b) => rank(a.x) - rank(b.x) || by(time(a.x.due), time(b.x.due)) || by(time(a.x.at), time(b.x.at)) || a.n - b.n).map(o => o.x)
}

/** 접었을 때 보일 다섯 줄 — 한 종류가 자리를 다 차지하지 않게 종류마다 두 줄까지 먼저 고르고, 남으면 채움 */
export function firstLines(items: readonly WaitItem[], max = 5, perKind = 2): WaitItem[] {
  if (items.length <= max) return [...items]
  const seen = new Map<WaitKind, number>()
  const first = new Set<WaitItem>()
  for (const x of items) {
    const n = seen.get(x.k) ?? 0
    if (first.size < max && n < perKind) { first.add(x); seen.set(x.k, n + 1) }
  }
  for (const x of items) if (first.size < max) first.add(x)
  return items.filter(x => first.has(x))
}

/** 메일 제목 앞의 'Re: [RE][RE]' 를 걷어 냄 (보여 줄 때만) */
export function plainSubject(s: string): string {
  const cut = s.replace(/^(\s*(\[\s*(re|fwd?|회신|답장|전달)\s*\]|(re|fwd?|회신|답장|전달)\s*:))+\s*/i, '').trim()
  return cut || s
}

// 받을 돈 정리 (2026-12-30) — 예정일이 지났거나 없는 수금 줄을 하나씩 받음 · 아직 · 받지 않음으로 정리하는 규칙. 계산만 · AI 없음.
import type { Payment, Project } from './types'
import { addDays, daysBetween } from './overdue.ts'
import { companyOfProject, type CompanyKey } from './company.ts'

type RecvProject = Pick<Project, 'id' | 'code' | 'division' | 'status'>
export interface RecvRow {
  p: Payment
  /** 예정일이 지난 날 수 · 예정일이 없거나 남았으면 null */
  late: number | null
}
export interface RecvGroup {
  company: CompanyKey
  /** 지금 정할 것: 예정일이 지난 것(오래된 것부터) → 예정일이 없는 것 */
  todo: RecvRow[]
  /** 완료 프로젝트에 남았지만 예정일이 아직 안 된 것 — '아직'을 누른 줄도 여기로 옮겨 가 남은 수가 줄어든다 */
  waiting: RecvRow[]
  /** todo 의 합계 (부가세 포함) — 회사마다 따로, 두 회사를 더하지 않는다 */
  total: number
}

/** 안 끝난 수금 줄을 회사마다 나눔 · 프로젝트가 없는 줄은 결제 대장과 같이 아트리어 쪽 */
export function recvGroups(payments: readonly Payment[], projects: readonly RecvProject[], today: string): RecvGroup[] {
  const byId = new Map(projects.map(p => [p.id, p]))
  const groups: RecvGroup[] = (['AR', 'TW'] as const).map(company => ({ company, todo: [], waiting: [], total: 0 }))
  for (const p of payments) {
    if (p.direction !== '수금' || p.is_estimate || p.status === '완료' || p.status === '취소') continue
    const project = p.project_id ? byId.get(p.project_id) : undefined
    const g = groups[companyOfProject(project) === 'TW' ? 1 : 0]
    const late = p.due_date && p.due_date < today ? daysBetween(p.due_date, today) : null
    if (late != null || !p.due_date) {
      g.todo.push({ p, late })
      g.total += p.amount
    } else if (project?.status === '완료') g.waiting.push({ p, late })
  }
  const byDue = (a: RecvRow, b: RecvRow) => (a.p.due_date ?? '9999').localeCompare(b.p.due_date ?? '9999') || a.p.title.localeCompare(b.p.title, 'ko')
  for (const g of groups) { g.todo.sort(byDue); g.waiting.sort(byDue) }
  return groups
}

const monthEnd = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)

/** '아직'에서 바로 고르는 날짜 · 오늘이 말일이면 '이번 달 말'은 오늘이라 다음 달 말을 준다 */
export function laterPicks(today: string): { label: string; date: string }[] {
  const [y, m] = today.split('-').map(Number)
  const end = monthEnd(y, m)
  return [
    { label: '1주 뒤', date: addDays(today, 7) },
    { label: '2주 뒤', date: addDays(today, 14) },
    end > today ? { label: '이번 달 말', date: end } : { label: '다음 달 말', date: monthEnd(y, m + 1) },
  ]
}

export const REASON_MAX = 60

export const receivedPatch = (paidDate: string): Partial<Payment> => ({ status: '완료', paid_date: paidDate })
export const laterPatch = (due: string): Partial<Payment> => ({ due_date: due })
/** 까닭은 앞서 적힌 메모를 지우지 않고 뒤에 붙인다 */
export const dropPatch = (p: Pick<Payment, 'memo'>, reason: string, today: string): Partial<Payment> => ({
  status: '취소',
  memo: [p.memo?.trim(), `받지 않음 ${today} ${reason.trim().slice(0, REASON_MAX)}`].filter(Boolean).join(' · '),
})
/** 화면에서 보던 줄과 지금 결제 대장의 줄이 같은가 — 결제 표는 실시간으로 다시 받지 않아, 그 사이 통장 입금 확인이나 다른 사람이 고친 것을 덮지 않게 저장 앞에서 본다 */
export const sameRow = (a: Payment | undefined, b: Payment): boolean =>
  !!a && (['status', 'due_date', 'paid_date', 'memo', 'amount'] as const).every(k => (a[k] ?? null) === (b[k] ?? null))
/** 바꾼 칸만 누르기 전 값으로 */
export const undoPatch = (p: Payment, patch: Partial<Payment>): Partial<Payment> =>
  Object.fromEntries((Object.keys(patch) as (keyof Payment)[]).map(k => [k, p[k] ?? null])) as Partial<Payment>

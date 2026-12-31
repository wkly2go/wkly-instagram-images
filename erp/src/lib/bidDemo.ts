// 체험 모드: 제출 마감 · 계약 뒤 준비 (2026-12-31) — 서버 함수(20261231230000_bid_due.sql)와 같은 결과를 화면에서 보이게
import { inflowOf } from './moneyCheck'
import { invoiceDue } from './afterContract'
import type { BidApi } from './bidApi'
import { BID_STEPS, bidDay, bidInput, type BidStep } from './bidDue'
import { addDays, todayKey } from './date'
import type { ProjectBid } from './docConfirm'
import type { DocVersion } from './submitDocs'
import type { Payment, Project, ProjectFinance, Task } from './types'

export interface BidDemoDeps {
  tasks: () => Task[]
  setTasks: (l: Task[]) => void
  payments: () => Payment[]
  projects: () => Project[]
  finances: () => ProjectFinance[]
  clientName: (id: string | null) => string | null
  me: () => string
  nameOf: (id: string | null) => string
  notify: (to: string, title: string, body: string, link: string) => void
  docs: (projectId: string) => Promise<DocVersion[]>
  newPayment: (p: Partial<Payment>) => Payment
  save: (...tables: ('tasks' | 'payments')[]) => void
}

export function createBidDemo(d: BidDemoDeps): BidApi {
  /** from = 다음 회차면 이때 뒤의 자료만 */
  const bids = new Map<string, Omit<ProjectBid, 'steps'> & { from?: string }>()
  const refOf = (id: string, step: string) => `bid:${id}:${step}`
  const at = (id: string, step: string) => d.tasks().find(t => t.origin_ref === refOf(id, step))
  const add = (t: Partial<Task>): Task => {
    const now = new Date().toISOString()
    const row = { id: crypto.randomUUID(), project_id: null, title: '', assignee_id: null, due_date: null, status: '할 일', memo: null, completed_at: null, remind_at: null, reminded_at: null, source_research_id: null, created_by: d.me(), created_at: now, updated_at: now, ...t } as Task
    d.tasks().push(row)
    return row
  }
  /** 올라온 자료 · 확정을 보고 단계를 끝냄 (서버는 문서 트리거가 함) */
  const sync = async (id: string) => {
    const docs = (await d.docs(id)).filter(r => r.status !== '폐기' && r.created_at >= (bids.get(id)?.from ?? ''))
    const set = (step: BidStep['step'], done: boolean) => {
      const t = at(id, step)
      if (!t || done === (t.status === '완료')) return
      Object.assign(t, { status: done ? '완료' : '할 일', completed_at: done ? new Date().toISOString() : null })
      d.save('tasks')
    }
    for (const [step, kind] of [['proposal', '제안서'], ['quote', '견적서']] as const) if (docs.some(r => r.kind === kind)) set(step, true)
    const last = docs.filter(r => r.is_latest && r.kind !== '계약서')
    if (last.length && (['proposal', 'quote'] as const).every(s => !at(id, s) || at(id, s)!.status === '완료')) set('confirm', last.every(r => r.status === '확정'))
  }
  /** 시작하지 않은 할 일만 지우고 나머지는 지난 회차로 */
  const close = (id: string) => {
    d.setTasks(d.tasks().filter(t => !(t.origin_ref?.startsWith(`bid:${id}:`) && t.status === '할 일')))
    for (const t of d.tasks()) if (t.origin_ref?.startsWith(`bid:${id}:`)) t.origin_ref = t.origin_ref.replace('bid:', 'bidpast:')
    bids.delete(id)
  }
  const addInvoices = (id: string): number => {
    const need = invoiceDue(d.payments().filter(p => p.project_id === id)).filter(p => !d.tasks().some(t => t.origin_ref === `invoice:${p.id}`))
    for (const p of need) {
      const due = p.due_date && addDays(p.due_date, -7)
      add({ project_id: id, assignee_id: d.me(), origin_ref: `invoice:${p.id}`, title: `세금계산서 발행 · ${p.stage?.replace(/\s*·?\s*[\d.]+\s*%/, '').trim() || p.title}`, due_date: due && (due < todayKey() ? todayKey() : due) })
    }
    return need.length
  }
  return {
    async getProjectBid(id) {
      const b = bids.get(id)
      if (!b) return null
      await sync(id)
      const { from: _from, ...bid } = b
      return { ...bid, steps: BID_STEPS.flatMap(({ step }) => { const t = at(id, step); return t ? [{ step, task_id: t.id, status: t.status, due_date: t.due_date }] : [] }) }
    },
    async saveProjectBid(id, p) {
      let old = bids.get(id)
      if (!p.due) {
        close(id)
        return d.save('tasks')
      }
      if (Date.parse(p.due) <= Date.now() && p.due !== old?.due_at) throw new Error('이미 지난 시각입니다. 앞으로 올 마감을 넣어 주세요.')
      const owner = p.owner_id ?? d.me()
      // 제출을 마친 뒤의 다른 마감은 새 회차
      let from = old?.from
      if (old && p.due !== old.due_at && at(id, 'submit')?.status === '완료') {
        close(id)
        old = undefined
        from = new Date().toISOString()
      }
      bids.set(id, { project_id: id, due_at: p.due, place: p.place?.trim() || null, owner_id: owner, from })
      const { day, time } = bidInput(p.due)
      const due = (n: number) => { const k = bidDay(day, n); return k < todayKey() ? todayKey() : k }
      for (const [step, title, on] of [['proposal', '입찰제안서 올리기', due(3)], ['quote', '견적서 올리기', due(3)], ['confirm', '대표 확인 받기', due(2)], ['submit', `제출하기 (${time} 마감)`, day]] as const) {
        const t = at(id, step)
        if (!old) add({ project_id: id, title, assignee_id: owner, due_date: on, origin_ref: refOf(id, step) })
        else if (t && t.status !== '완료') Object.assign(t, { title, due_date: old.due_at === p.due ? t.due_date : on, assignee_id: t.assignee_id === old.owner_id ? owner : t.assignee_id })
      }
      await sync(id)
      const open = d.tasks().filter(t => t.origin_ref?.startsWith(`bid:${id}:`) && t.status !== '완료' && t.assignee_id === owner)
      if (owner !== d.me() && owner !== old?.owner_id && open.length)
        d.notify(owner, `새 할 일 배정 · 제출 마감 준비 ${open.length}가지`, `${d.nameOf(d.me())}님이 배정했어요 · ${d.projects().find(x => x.id === id)?.name ?? ''}`, `/projects?task=${open[0].id}`)
      d.save('tasks')
    },
    async createReceipts(id, contract, rows) {
      if (inflowOf(d.payments().filter(p => p.project_id === id)).length) throw new Error('받을 회차가 이미 있습니다. 결제 대장에서 확인해 주세요.')
      if (contract !== d.finances().find(f => f.project_id === id)?.contract_amount) throw new Error('매출 계약 금액이 바뀌었습니다. 금액을 다시 확인해 주세요.')
      const client_id = d.projects().find(p => p.id === id)?.client_id ?? null
      const payee = d.clientName(client_id)
      for (const r of rows)
        d.payments().push(d.newPayment({ direction: '수금', project_id: id, client_id, payee, title: `${payee ?? '발주처'} ${r.stage.split('·')[0].trim()}`, contract_type: '세금계산서', requested_date: null, ...r }))
      addInvoices(id)
      d.save('payments', 'tasks')
      return rows.length
    },
    async addInvoiceTasks(id) {
      const n = addInvoices(id)
      d.save('tasks')
      return n
    },
  }
}

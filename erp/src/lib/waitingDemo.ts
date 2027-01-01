// 체험 모드: '나를 기다리는 것' — 서버 규칙(20261231234000_waiting_for_me.sql)과 같은 모양 · 메일과 문의는 지어낸 [시험] 자료
import { demoInquiryRows, demoQuote } from './followDemo'
import type { ProjectBid } from './docConfirm'
import type { MailOut } from './mailRules'
import type { LeaveRecord, MailItem, Payment, Project, Task, WorkPlan } from './types'
import type { WaitingApi, WaitRow } from './waiting'

export interface WaitingDemoDeps {
  me: () => string
  admin: () => boolean
  nameOf: (id: string) => string
  projects: () => Project[]
  leave: () => LeaveRecord[]
  plans: () => WorkPlan[]
  payments: () => Payment[]
  tasks: () => Task[]
  bid: (projectId: string) => Promise<ProjectBid | null>
  /** 이번에 보낸 메일 (답장하면 줄이 사라지는 것을 보이려고) */
  mails: () => MailItem[]
  outbox: () => Promise<MailOut[]>
}

const HOUR = 3_600_000
const today = () => new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10)
const kst = (day: string, hm: string) => new Date(`${day}T${hm}:00+09:00`).toISOString()
const md = (day: string) => day.slice(5).replace('-', '.')

export function createWaitingDemo(d: WaitingDemoDeps): WaitingApi {
  const skipped = new Set<string>()
  return {
    async waitingForMe() {
      const me = d.me()
      const row = (k: WaitRow['k'], ref: string, title: string, link: string, more: Partial<WaitRow> = {}): WaitRow => ({ k, ref, title, link, who: null, project: null, at: null, due: null, n: 1, ...more })
      const out: WaitRow[] = []
      const open = d.projects().filter(p => ['문의', '제안 · 견적', '견적 제출', '진행'].includes(p.status))
      if (d.admin()) {
        for (const l of d.leave()) if (l.status === '신청' && l.profile_id !== me) out.push(row('leave', l.id, `${l.kind} ${md(l.start_date)}${l.end_date > l.start_date ? ` ~ ${md(l.end_date)}` : ''}`, '/team?tab=leave', { who: d.nameOf(l.profile_id), at: l.created_at, due: kst(l.start_date, '09:00') }))
        for (const p of d.plans()) if (p.status === '대기' && p.user_id !== me) out.push(row('plan', p.id, `${p.kind} ${md(p.day)}`, '/team?tab=attendance', { who: d.nameOf(p.user_id), project: p.place || null, at: p.created_at, due: kst(p.day, '09:00') }))
        const pay = d.payments().filter(p => p.direction === '지급' && !p.is_estimate && ['예정', '청구', '대기'].includes(p.status) && !!p.due_date && p.due_date <= today())
        if (pay.length) out.push(row('pay', 'out', '낼 돈', '/projects?view=payments&dir=지급&st=open', { n: pay.length, due: kst(pay.map(p => p.due_date as string).sort()[0], '18:00') }))
        const inq = demoInquiryRows(d.mails())
        for (const q of inq.list) {
          const t = inq.threads.find(x => x.inquiry_id === q.id)
          if (t ? t.state === '우리 답 필요' : q.status === '신규') out.push(row('inquiry', q.id, q.brand ?? '홈페이지 문의', `/sales?inquiry=${q.id}`, { who: q.category, project: q.site_name, at: t?.last_in_at ?? q.submitted_at }))
        }
      }
      for (const t of d.tasks()) if (t.assignee_id === me && t.origin_ref?.startsWith('docfix:') && t.status !== '완료') out.push(row('fix', t.id, t.title.replace(/^\[고칠 것\] /, ''), `/projects?view=tasks&task=${t.id}`, { who: t.created_by ? d.nameOf(t.created_by) : null, project: open.find(p => p.id === t.project_id)?.name ?? null, at: t.created_at, due: t.due_date ? kst(t.due_date, '18:00') : null }))
      for (const p of open) {
        const b = await d.bid(p.id).catch(() => null)
        const due = b ? Date.parse(b.due_at) : NaN
        const step = b?.steps.find(s => s.step === 'submit')
        const mine = !!step && d.tasks().some(t => t.id === step.task_id && t.assignee_id === me && t.status !== '완료')
        if (b && mine && due < Date.now() + 72 * HOUR && due > Date.now() - 168 * HOUR) out.push(row('bid', p.id, '제출 마감', `/projects?id=${p.id}`, { who: b.place, project: p.name, due: b.due_at }))
      }
      const pj = open.find(p => p.name.includes('오브제')) ?? open[0]
      if (pj && (pj.owner_id === me || d.admin())) out.push(row('mail', 'demo-mail-1', 'Re: [시험] 도면 보내드립니다', `/projects?id=${pj.id}`, { who: '[시험] 정민지', project: pj.name, at: new Date(Date.now() - 52 * HOUR).toISOString() }))
      const quote = demoQuote({ projects: d.projects, mails: d.mails })
      if (quote && !quote.project.deal_result && Date.now() - Date.parse(quote.quote.last_at) > 5 * 24 * HOUR && (quote.project.owner_id === me || d.admin()))
        out.push(row('quote', quote.project.id, `보낸 ${quote.quote.kind}`, `/projects?id=${quote.project.id}`, { who: quote.quote.who, project: quote.project.name, at: quote.quote.last_at }))
      const done = d.projects().filter(p => p.status === '완료' && !p.closeout_at && !/^[A-Z]{2}0000$/.test(p.code ?? '') && (p.owner_id ? p.owner_id === me : d.admin()))
      if (done.length) out.push(row('close', 'done', '마감할 프로젝트', done.length === 1 ? `/projects?id=${done[0].id}` : '/projects?view=archive&open=1', { n: done.length, project: done.length === 1 ? done[0].name : null, at: done[0].end_date ? kst(done[0].end_date, '18:00') : null }))
      for (const m of await d.outbox()) out.push(row('sent', m.id, m.subject || '(제목 없음)', `${m.project_id ? `/projects?id=${m.project_id}&` : '/my?'}mail=${m.id}`, { who: m.status === '보내지 못함' ? '보내지 못함' : '확인 필요', project: open.find(p => p.id === m.project_id)?.name ?? null, at: m.asked_at ?? m.updated_at }))
      const answered = d.mails().some(m => /도면 보내드립니다/.test(m.subject ?? ''))
      return out.filter(r => !skipped.has(`${r.k}:${r.ref}`) && !(r.ref === 'demo-mail-1' && answered))
    },
    async skipWaiting(k, ref, on) {
      if (on) skipped.add(`${k}:${ref}`)
      else skipped.delete(`${k}:${ref}`)
    },
  }
}

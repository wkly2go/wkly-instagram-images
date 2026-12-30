// 받을 돈 정리 (밀린 할 일 정리 › 받을 돈 · 2026-12-30) — 한 줄씩 받음 · 아직 · 받지 않음. 규칙은 lib/recvTidy.ts
// 두 회사는 묶음과 합계를 따로 둔다 (두 회사를 더한 금액은 보이지 않음)
import { useState } from 'react'
import { ApiError } from '../lib/api'
import { useAction, useApp } from '../lib/app'
import { COMPANIES } from '../lib/company'
import { manwon, todayKey } from '../lib/date'
import { addDays } from '../lib/overdue'
import { dropPatch, laterPatch, laterPicks, REASON_MAX, receivedPatch, sameRow, undoPatch, type RecvGroup, type RecvRow } from '../lib/recvTidy'
import { Link } from '../lib/router'
import type { Payment, Project } from '../lib/types'
import { projectOptionLabel } from './ProjectOptions'

type Act = 'got' | 'later' | 'drop'
const ACTS: [Act, string][] = [['got', '받음'], ['later', '아직'], ['drop', '받지 않음']]
const dot = (key: string) => key.slice(2).replaceAll('-', '.')

export function RecvTidy({ groups, projects }: { groups: RecvGroup[]; projects: Project[] }) {
  const { api, toast, bump } = useApp()
  const { run, busy } = useAction()
  const today = todayKey()
  const [open, setOpen] = useState<{ id: string; act: Act } | null>(null)
  const projectName = (id: string | null) => {
    const p = id ? projects.find(x => x.id === id) : null
    return p ? projectOptionLabel(p) : '프로젝트 없음' // 완료 · 보류 같은 상태도 이름 뒤에 붙음
  }
  const save = async (p: Payment, patch: Partial<Payment>, said: string) => {
    const back = undoPatch(p, patch)
    // seen 과 지금 값이 다르면 저장하지 않고 새로 받음 (자동 완료 · 다른 사람이 고친 것을 덮지 않게)
    const put = async (seen: Payment, next: Partial<Payment>) => {
      const now = (await api.listPayments(p.project_id ? { projectId: p.project_id } : {})).find(x => x.id === p.id)
      if (!sameRow(now, seen)) {
        bump()
        throw new ApiError('그 사이 다른 곳에서 바뀐 줄이라 저장하지 않았습니다. 새로 받은 값을 확인해 주세요.')
      }
      return api.savePayment({ id: p.id, ...next })
    }
    let saved = p
    if (!(await run(async () => { saved = await put(p, patch) }))) return
    setOpen(null)
    toast(`${p.title} · ${said}`, () => void run(() => put(saved, back), '되돌렸습니다.'))
  }
  const row = ({ p, late }: RecvRow) => {
    const act = open?.id === p.id ? open.act : null
    return (
      <li key={p.id} className={act ? 'on' : ''}>
        <div className="rcv-main">
          <b>{p.title}</b>
          <span className="tx-sub">{p.payee ? `${p.payee} · ` : ''}{projectName(p.project_id)}</span>
        </div>
        <span className="rcv-day"><span className="rcv-k">계산서</span>{p.tax_invoice_date ? dot(p.tax_invoice_date) : p.tax_invoice === '발행' ? '날짜 없음' : p.tax_invoice}</span>
        <span className="rcv-day"><span className="rcv-k">예정일</span>{p.due_date ? dot(p.due_date) : '없음'}{late != null && <span className="t-red">{late}일 지남</span>}</span>
        <b className="rcv-amt">{manwon(p.amount)}</b>
        <span className="rcv-acts">
          {ACTS.map(([k, l]) => (
            <button key={k} type="button" className="btn btn-sm btn-outline" aria-expanded={act === k} disabled={busy} onClick={() => setOpen(act === k ? null : { id: p.id, act: k })}>{l}</button>
          ))}
        </span>
        {act && <Panel key={act} act={act} today={today} busy={busy} onSave={(patch, said) => void save(p, patch, said)} p={p} />}
      </li>
    )
  }
  const left = groups.some(g => g.todo.length)
  return (
    <>
      <p className="tx-sub rcv-help">예정일이 지났거나 예정일이 없는 받을 돈입니다. 줄마다 하나를 누르면 결제 대장에 바로 적힙니다. 줄 돈은 <Link to="/projects?view=payments&dir=지급&st=late">결제 대장</Link>에서 봅니다.</p>
      {!left && <p className="ovd-empty">정리할 받을 돈이 없습니다.</p>}
      {groups.filter(g => g.todo.length || g.waiting.length).map(g => (
        <section key={g.company} className="ovd-group rcv" aria-label={COMPANIES[g.company].label}>
          <h2><span>{COMPANIES[g.company].label} <span className="tx-sub">{g.todo.length ? `${g.todo.length}건 남음` : '모두 정리했습니다'}</span></span>
            {g.todo.length > 0 && <span className="rcv-sum"><span className="tx-sub">합계 · 부가세 포함</span> {manwon(g.total)}</span>}</h2>
          {g.todo.length > 0 && <ul>{g.todo.map(row)}</ul>}
          {g.waiting.length > 0 && <>
            <h3 className="tx-sub">완료된 프로젝트 · 예정일을 기다리는 것 {g.waiting.length}건</h3>
            <ul>{g.waiting.map(row)}</ul>
          </>}
        </section>
      ))}
    </>
  )
}

function Panel({ act, p, today, busy, onSave }: { act: Act; p: Payment; today: string; busy: boolean; onSave: (patch: Partial<Payment>, said: string) => void }) {
  const tomorrow = addDays(today, 1)
  const [date, setDate] = useState(act === 'got' ? today : '')
  const [why, setWhy] = useState('')
  const later = (d: string) => onSave(laterPatch(d), `예정일을 ${dot(d)}로 바꿨습니다.`)
  if (act === 'got') {
    const ok = !!date && date <= today
    return (
      <form className="rcv-panel" onSubmit={e => { e.preventDefault(); if (ok) onSave(receivedPatch(date), `${dot(date)} 받음으로 적었습니다.`) }}>
        <label>받은 날 <input type="date" className="input" value={date} max={today} onChange={e => setDate(e.target.value)} autoFocus /></label>
        <button type="submit" className="btn btn-sm btn-blue" disabled={busy || !ok}>받음으로 적기</button>
      </form>
    )
  }
  if (act === 'later') {
    const ok = date >= tomorrow
    return (
      <form className="rcv-panel" onSubmit={e => { e.preventDefault(); if (ok) later(date) }}>
        <span>새 예정일</span>
        {laterPicks(today).map(x => <button key={x.label} type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => later(x.date)}>{x.label} {x.date.slice(5).replace('-', '.')}</button>)}
        <span className="ovd-date">
          <input type="date" className="input" value={date} min={tomorrow} onChange={e => setDate(e.target.value)} aria-label="새 예정일 직접 고르기" />
          <button type="submit" className="btn btn-sm btn-blue" disabled={busy || !ok}>이 날로</button>
        </span>
      </form>
    )
  }
  const ok = why.trim().length >= 2
  return (
    <form className="rcv-panel" onSubmit={e => { e.preventDefault(); if (ok) onSave(dropPatch(p, why, today), '받지 않음으로 적었습니다.') }}>
      <label className="rcv-why">까닭 <input className="input" value={why} maxLength={REASON_MAX} onChange={e => setWhy(e.target.value)} placeholder="예: 계약이 취소됨 (메모에 남습니다)" autoFocus /></label>
      <button type="submit" className="btn btn-sm btn-blue" disabled={busy || !ok}>받지 않음으로 적기</button>
    </form>
  )
}

import { useState } from 'react'
import { X } from 'lucide-react'
import { ApiError } from '../lib/api'
import { useAction, useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { HR_COMPANIES, slipDates, slipFrom, slipProblem, sumOf, type PayBody, type PayLine, type Payslip } from '../lib/hrDesk'
import { commaInput } from '../lib/moneyInput'
import type { HrRecord } from '../lib/types'
import { ask } from './Ask'
import { PayslipView } from './PayslipView'
import { Badge, Button, Empty, Field, Modal } from './ui'
import './HrDesk.css'

const won = (n: number) => n.toLocaleString('ko-KR')
type Draft = PayBody & { profile_id: string; id: string | null }

/** 급여명세서 (대표 '인트라넷에서 급여 명세서 발송되게 만들어'): 지난달 것을 이어받아 적고, 내용을 본 뒤 누른 것만 본인에게 감. 저절로 보내지 않음 */
export function HrPay() {
  const { api, profiles, version } = useApp()
  const { busy, run } = useAction()
  const [month, setMonth] = useState(todayKey().slice(0, 7)), [edit, setEdit] = useState<Draft | null>(null), [look, setLook] = useState<Payslip | null>(null)
  const { data, reload } = useAsync(async () => { const [slips, hr] = await Promise.all([api.hrDesk().then(h => h.slips()), api.listHrRecords()]); return { slips, hr } }, [version], { slips: [] as Payslip[], hr: [] as HrRecord[] })
  const people = profiles.filter(p => !p.is_agent && p.role !== 'admin' && (p.active || !!p.title?.includes('인턴') || data.slips.some(s => s.profile_id === p.id && s.month === month)))
  const nameOf = (id: string) => profiles.find(p => p.id === id)?.name ?? '–'
  const rec = (id: string) => data.hr.find(h => h.profile_id === id)
  const slipOf = (id: string) => data.slips.find(s => s.profile_id === id && s.month === month)
  const start = (id: string) => {
    const prev = data.slips.find(s => s.profile_id === id && s.month < month) ?? null
    setEdit({ id: null, profile_id: id, company: rec(id)?.company ?? prev?.company ?? '', month, ...slipDates(month), ...slipFrom(prev), note: '' })
  }
  const act = async (f: () => Promise<unknown>, msg: string) => { const ok = await run(f, msg); reload(); return ok }
  const save = async (d: Draft) => {
    const clean = { ...d, pays: d.pays.filter(l => l.amount > 0), cuts: d.cuts.filter(l => l.amount > 0) }
    if (await act(async () => { const bad = slipProblem(clean); if (bad) throw new ApiError(bad); const { id, ...v } = clean; await (await api.hrDesk()).saveSlip(id, v) }, '저장했습니다. 아직 보내지 않았습니다.')) setEdit(null)
  }
  const send = async (s: Payslip) => {
    let told = true
    if (await act(async () => { told = await (await api.hrDesk()).sendSlip(s.id, s.updated_at) }, `${nameOf(s.profile_id)} 님에게 보냈습니다.`)) { setLook(null); if (!told) await ask('이 계정에는 알림이 가지 않습니다. 명세서가 올라갔다고 직접 알려 주세요.') }
  }
  const sentN = people.filter(p => slipOf(p.id)?.status === '보냄').length
  return (
    <div className="hrd">
      <section className="hrd-card">
        <div className="hrd-top">
          <h3>급여명세서</h3>
          <input type="month" className="input" style={{ width: 160 }} value={month} onChange={e => e.target.value && setMonth(e.target.value)} aria-label="급여 달" />
          <span className="hrd-sub">{people.length}명 가운데 {sentN}명에게 보냄</span>
        </div>
        {!people.length && <Empty>직원이 없습니다.</Empty>}
        {[...HR_COMPANIES, null].map(c => {
          const list = people.filter(p => (slipOf(p.id)?.company ?? rec(p.id)?.company ?? null) === c)
          return list.length ? (
            <div key={c ?? 'none'}>
              <div className="hrd-grp">{c ?? '회사를 정하지 않음'} {list.length}명</div>
              <ul className="hrd-list slips">{list.map(p => {
                const s = slipOf(p.id)
                return (
                  <li key={p.id}>
                    <b className="nw">{p.name}</b><span className="s nw">{p.title ?? ''}</span>
                    <span><Badge>{!s ? '아직 없음' : s.status === '보냄' ? (s.seen_at ? '본인 확인함' : '보냄') : s.sent ? '고치는 중' : '작성 중'}</Badge></span>
                    <span className="s nw r">{s ? '실제 받는 금액' : ''}</span><b className="nw r">{s ? won(s.net) : ''}</b>
                    <span className="acts">
                      {!s && <Button kind="outline" size="sm" onClick={() => start(p.id)}>적기</Button>}
                      {s?.status === '작성 중' && <><Button kind="outline" size="sm" onClick={() => setEdit({ id: s.id, profile_id: s.profile_id, company: s.company, month: s.month, pay_on: s.pay_on, from_on: s.from_on, to_on: s.to_on, pays: s.pays, cuts: s.cuts, note: s.note })}>고치기</Button><Button size="sm" onClick={() => setLook(s)}>보고 보내기</Button></>}
                      {s?.status === '보냄' && <><Button kind="outline" size="sm" onClick={() => setLook(s)}>보기</Button><Button kind="ghost" size="sm" disabled={busy} onClick={async () => { if (await ask('보낸 명세서를 고칠까요? 다시 보낼 때까지 본인은 먼저 받은 것을 봅니다.')) await act(async () => (await api.hrDesk()).fixSlip(s.id), '고칠 수 있게 열었습니다.') }}>고치기</Button></>}
                      {s && !s.sent && <Button kind="ghost" size="sm" disabled={busy} onClick={async () => { if (await ask(`${p.name} 님의 작성 중인 명세서를 지울까요?`)) await act(async () => (await api.hrDesk()).dropSlip(s.id), '지웠습니다.') }}>지우기</Button>}
                    </span>
                  </li>)
              })}</ul>
            </div>) : null
        })}
      </section>
      <p className="hrd-sub">공제 금액은 세무대리인이 준 급여대장을 보고 적습니다. 이 화면은 이체나 세금 신고를 하지 않습니다.</p>
      {edit && <SlipForm d={edit} set={setEdit} name={nameOf(edit.profile_id)} busy={busy} onSave={() => void save(edit)} />}
      {look && (
        <Modal title={`${nameOf(look.profile_id)} · ${Number(look.month.slice(5))}월 급여명세서`} onClose={() => setLook(null)} wide
          actions={look.status === '작성 중' ? <><Button kind="ghost" onClick={() => setLook(null)}>닫기</Button><Button disabled={busy} onClick={() => void send(look)}>{nameOf(look.profile_id)} 님에게 보내기</Button></> : undefined}>
          <PayslipView s={{ ...look, name: nameOf(look.profile_id), no: rec(look.profile_id)?.employee_no, birthday: rec(look.profile_id)?.birthday }} />
          {look.status === '작성 중' && <p className="hrd-sub">본인만 볼 수 있는 화면으로 갑니다. 알림에는 금액을 적지 않습니다.</p>}
        </Modal>)}
    </div>
  )
}

function SlipForm({ d, set, name, busy, onSave }: { d: Draft; set: (d: Draft | null) => void; name: string; busy: boolean; onSave: () => void }) {
  const lines = (k: 'pays' | 'cuts', title: string) => {
    const put = (i: number, v: Partial<PayLine>) => set({ ...d, [k]: d[k].map((l, j) => (j === i ? { ...l, ...v } : l)) })
    return (
      <div>
        <div className="hrd-grp">{title}</div>
        <table className="hrd-lines">
          <thead><tr><th>항목</th><th className="m">금액</th><th>계산 방법</th><th className="x" /></tr></thead>
          <tbody>{d[k].map((l, i) => (
            <tr key={i}>
              <td><input className="input" value={l.name} maxLength={40} aria-label={`${title} ${i + 1} 항목`} onChange={e => put(i, { name: e.target.value })} /></td>
              <td className="m"><input className="input" inputMode="numeric" value={l.amount ? won(l.amount) : ''} placeholder="0" aria-label={`${l.name || title} 금액`} onChange={e => { commaInput(e); put(i, { amount: Number(e.target.value.replace(/\D/g, '').slice(0, 10)) }) }} /></td>
              <td className="h"><input className="input" value={l.how} maxLength={120} placeholder={/연장|야간|휴일/.test(l.name) ? '통상시급 × 1.5 × 11시간' : '계산 방법'} aria-label={`${l.name || title} 계산 방법`} onChange={e => put(i, { how: e.target.value })} /></td>
              <td className="x"><button type="button" className="icon-btn sm" aria-label={`${l.name || title} 줄 빼기`} onClick={() => set({ ...d, [k]: d[k].filter((_, j) => j !== i) })}><X size={14} /></button></td>
            </tr>))}</tbody>
        </table>
        <div className="hrd-sum"><Button kind="ghost" size="sm" disabled={d[k].length >= 30} onClick={() => set({ ...d, [k]: [...d[k], { name: '', amount: 0, how: '' }] })}>줄 더하기</Button><b>합계 {won(sumOf(d[k]))}</b></div>
      </div>)
  }
  return (
    <Modal title={`${name} · ${Number(d.month.slice(5))}월 급여명세서`} onClose={() => set(null)} wide actions={<><Button kind="ghost" onClick={() => set(null)}>취소</Button><Button disabled={busy} onClick={onSave}>저장</Button></>}>
      <div className="hrd">
        <div className="hrd-form">
          <Field label="회사"><select className="select" value={d.company} disabled={!!d.id} onChange={e => set({ ...d, company: e.target.value })}><option value="">고르기</option>{HR_COMPANIES.map(c => <option key={c}>{c}</option>)}</select></Field>
          <Field label="계산 시작"><input type="date" className="input" value={d.from_on} onChange={e => set({ ...d, from_on: e.target.value })} /></Field>
          <Field label="계산 끝"><input type="date" className="input" value={d.to_on} onChange={e => set({ ...d, to_on: e.target.value })} /></Field>
          <Field label="지급일"><input type="date" className="input" value={d.pay_on} onChange={e => set({ ...d, pay_on: e.target.value })} /></Field>
        </div>
        {lines('pays', '지급')}{lines('cuts', '공제')}
        <div className="hrd-sum hrd-net"><span>실제 받는 금액</span><b>{won(sumOf(d.pays) - sumOf(d.cuts))}</b></div>
        <Field label="본인에게 남길 말"><input className="input" value={d.note} maxLength={500} onChange={e => set({ ...d, note: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}

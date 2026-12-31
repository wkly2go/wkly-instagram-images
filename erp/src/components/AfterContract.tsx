// 계약 뒤 준비 (2026-12-31) — 계약서가 확정되면 세 가지: 매출 계약 금액 → 받을 회차 → 세금계산서 할 일. 다 되면 카드가 사라짐
//  금액은 사람이 보고 누를 때만 들어감 · 회차는 DB 함수가 한 번만 만듦(두 번 눌러도, 두 사람이 눌러도)
import { useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { SPLITS, afterDone, afterState, afterWanted, amountChoices, partLabel, readRatio, splitReceipts } from '../lib/afterContract'
import { manwon } from '../lib/date'
import { commaInput } from '../lib/moneyInput'
import type { Project } from '../lib/types'
import './AfterContract.css'

const none = null as null | { contract: number | null; state: ReturnType<typeof afterState>; choices: ReturnType<typeof amountChoices> }

export default function AfterContract({ project, contractConfirmed, onChanged }: { project: Project; contractConfirmed: boolean; onChanged: () => void }) {
  const { api, toast, version } = useApp()
  const wanted = contractConfirmed && afterWanted(project)
  const [tick, setTick] = useState(0)
  const { data } = useAsync(
    async () => {
      if (!wanted) return none
      const [fin, pays, tasks, docs] = await Promise.all([api.listFinances(), api.listPayments({ projectId: project.id }), api.listTasks({ projectId: project.id }), api.listProjectDocuments(project.id)])
      const contract = fin.find(f => f.project_id === project.id)?.contract_amount ?? null
      return { contract, state: afterState(contract, pays, tasks), choices: amountChoices(docs) }
    },
    [api, project.id, wanted, version, tick],
    none,
  )
  const [split, setSplit] = useState(0)
  const [typed, setTyped] = useState('30, 40, 30')
  const [due, setDue] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  // 저장하는 동안은 앞 모습 그대로 (카드가 바로 사라지면 두 번 누른 손이 그 아래 다른 단추를 누름)
  const kept = useRef(none)
  if (!busy) kept.current = data
  const view = kept.current
  if (!wanted || !view || afterDone(view.state)) return null
  const { contract, state, choices } = view
  const own = split === SPLITS.length
  const { ratio, problem } = own ? readRatio(typed) : { ratio: SPLITS[split], problem: null }
  const rows = contract ? splitReceipts(contract, ratio, due) : []

  const run = async (fn: () => Promise<string>) => {
    if (busy) return
    setBusy(true)
    const rest = new Promise(r => window.setTimeout(r, 600))
    try {
      toast(await fn())
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setTick(t => t + 1)
      onChanged()
      await rest
      setBusy(false)
    }
  }
  const putAmount = (n: number) => run(async () => {
    // 그사이 다른 사람이 넣었으면 덮지 않음
    if ((await api.listFinances()).find(f => f.project_id === project.id)?.contract_amount) return '매출 계약 금액이 이미 들어 있습니다. 확인해 주세요.'
    await api.saveFinance({ project_id: project.id, contract_amount: n })
    return `매출 계약 금액을 넣었습니다 · ${manwon(n)}`
  })
  const step = (n: number, done: boolean, title: string, body: ReactNode) => (
    <li className={done ? 'ac-step done' : 'ac-step'}>
      <span className="ac-n" aria-label={done ? '끝남' : `${n}번`}>{done ? <Check size={14} aria-hidden /> : n}</span>
      <div className="ac-b"><b>{title}</b>{body}</div>
    </li>
  )
  return (
    <section className="ac" aria-label="계약 뒤 준비">
      <h4>계약 뒤 준비</h4>
      <ol>
        {step(1, state.amount, '매출 계약 금액', state.amount ? <span className="ac-amt">{manwon(contract)}</span> : (
          <form className="ac-row" onSubmit={e => { e.preventDefault(); const n = Number(String(new FormData(e.currentTarget).get('n') ?? '').replace(/\D/g, '')); if (n > 0) void putAmount(n); else toast('금액을 적어 주세요.') }}>
            {choices.map(c => <button key={c.label} type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void putAmount(c.amount)}>{c.label} {manwon(c.amount)} 넣기</button>)}
            <input className="input ac-in" name="n" inputMode="numeric" placeholder="공급가 직접 적기" aria-label="매출 계약 금액 (부가세 별도)" onInput={commaInput} />
            <button type="submit" className="btn btn-outline btn-sm" disabled={busy}>넣기</button>
          </form>
        ))}
        {step(2, state.receipts, '받을 회차', state.receipts ? <span className="ac-sub">결제 대장에 있습니다</span> : !contract ? <span className="ac-sub">계약 금액을 먼저 넣어 주세요</span> : (
          <>
            <div className="ac-row" role="group" aria-label="나누는 비율">
              {SPLITS.map((s, i) => <button key={i} type="button" className={`chip${split === i ? ' active' : ''}`} aria-pressed={split === i} onClick={() => setSplit(i)}>{s.length === 1 ? '한 번에' : s.join(' / ')}</button>)}
              <button type="button" className={`chip${own ? ' active' : ''}`} aria-pressed={own} onClick={() => setSplit(SPLITS.length)}>직접</button>
              {own && <input className="input ac-in" value={typed} aria-label="비율 직접 적기" placeholder="예: 20, 30, 50" onChange={e => setTyped(e.target.value)} />}
            </div>
            {problem ? <span className="ac-sub">{problem}</span> : (
              <>
                <div className="ac-tb" role="table" aria-label="받을 회차 미리보기">
                  <div className="ac-tr ac-th" role="row">{['회차', '입금 예정일', '공급가', '부가세', '합계'].map(h => <span key={h} role="columnheader">{h}</span>)}</div>
                  {rows.map((r, i) => (
                    <div key={i} className="ac-tr" role="row">
                      <span role="cell" className="ac-name">{partLabel(i, rows.length)} <em>{ratio[i]}%</em></span>
                      <span role="cell" className="ac-date"><input className="input" type="date" aria-label={`${partLabel(i, rows.length)} 입금 예정일`} value={due[i] ?? ''} onChange={e => setDue(rows.map((_, j) => (j === i ? e.target.value : due[j] ?? '')))} /></span>
                      <span role="cell" data-h="공급가">{manwon(r.amount - r.vat)}</span>
                      <span role="cell" data-h="부가세">{manwon(r.vat)}</span>
                      <span role="cell" data-h="합계" className="ac-sum">{manwon(r.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="ac-row ac-end">
                  <span className="ac-sub">예정일은 비워 둬도 됩니다. 세금계산서 할 일도 함께 생깁니다 (예정일 7일 전).</span>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void run(async () => `받을 회차 ${await api.createReceipts(project.id, contract, rows)}개와 세금계산서 할 일을 만들었습니다.`)}>{busy ? '만드는 중' : `회차 ${rows.length}개 만들기`}</button>
                </div>
              </>
            )}
          </>
        ))}
        {step(3, state.invoices, '세금계산서 할 일', state.receipts && state.missing > 0 ? (
          <div className="ac-row"><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void run(async () => `세금계산서 할 일 ${await api.addInvoiceTasks(project.id)}개를 만들었습니다.`)}>할 일 {state.missing}개 만들기</button><span className="ac-sub">내 할 일로 들어갑니다 (예정일 7일 전)</span></div>
        ) : <span className="ac-sub">{state.invoices ? '다 만들었습니다' : '회차를 만들면 함께 생깁니다'}</span>)}
      </ol>
    </section>
  )
}

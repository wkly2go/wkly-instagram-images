// 노무비 지급 내역 — 근로자사업소득 엑셀처럼 적으면 공제 · 입금액을 자동 계산 (2026-12-21 대표 지시)
//  사람이 적는 칸: 구분(일용 · 사업) · 근무일자 · 업무 · 성명 · 일수 · 단가 · 기타 공제 · 잡비 · 대행 · 집행일
//  자동: 사업소득 · 고용보험 · 소득세 · 주민세 · 공제 계 · 입금액(= 결제 금액) — 규칙은 lib/laborPay.ts (엑셀 수식과 같음)
//  주민등록번호 · 주소는 받지 않음(원본은 드라이브 근로자사업소득 엑셀).
//  직접 주는 사람 = 결제 한 건. 인력사무소 대행 = 인력사무소 결제 한 건(입금 합계 · 계좌 · 입금 예정일 · 지급) + 사람마다 명세
//  (2026-12-21 대표 '노무비 합산해서 인력업체에 입금해야 하는데 기록하는 게 없으니 추가 · 다른 업체 결제처럼 결제 올릴 수 있게').
import './LaborPanel.css'
import { useMemo, useRef, useState } from 'react'
import { Copy, Plus, X } from 'lucide-react'
import { useAction, useApp } from '../lib/app'
import { manwon, todayKey } from '../lib/date'
import { accountView, lineDate, lineDraft, type ListGroup } from '../lib/vendorList'
import { payeeKey } from '../lib/payeeMemory'
import { openLink } from './WebSearch'
import {
  DAILY_SWITCH_DAYS, LABOR_KINDS, agencyName, agencyOf, agencyPatch, bizRate, hasRrn, insRate, kindOfContract, laborCalc, laborOf, laborPatch, makeWorker, rateDate, shouldSwitch,
  type LaborInput, type LaborKind, type Worker,
} from '../lib/laborPay'
import type { Payment } from '../lib/types'

const num = (s: string) => Number(String(s).replace(/[^\d]/g, '')) || 0
const won = (n: number) => (n ? n.toLocaleString('ko-KR') : '0')
const fmt = (s: string) => (num(s) ? num(s).toLocaleString('ko-KR') : '')

/** 화면 칸 값 (글자) */
interface Draft {
  kind: LaborKind
  dates: string
  job: string
  name: string
  days: string
  rate: string
  other: string
  misc: string
  agency: string
  date: string
}

const toInput = (d: Draft): LaborInput => ({ kind: d.kind, dates: d.dates, job: d.job, days: num(d.days), rate: num(d.rate), other: num(d.other), misc: num(d.misc), agency: agencyName(d.agency) })

function draftOf(p: Payment): Draft {
  const l = laborOf(p)
  return {
    kind: l?.kind ?? kindOfContract(p.contract_type),
    dates: l?.dates ?? '',
    job: l?.job ?? '',
    name: p.payee ?? '',
    days: l ? String(l.days) : '',
    rate: l ? won(l.rate) : '',
    other: l?.other ? won(l.other) : '',
    misc: l?.misc ? won(l.misc) : '',
    agency: l?.agency ?? '',
    date: lineDate(p),
  }
}

const EMPTY = (agency = '', kind: LaborKind = '일용'): Draft => ({ kind, dates: '', job: '', name: '', days: '1', rate: '', other: '', misc: '', agency, date: todayKey() })

/** 공제 내역 한 줄 글 */
const deductText = (c: ReturnType<typeof laborCalc>, kind: LaborKind) =>
  [kind === '일용' ? `고용보험 ${won(c.ins)}` : null, `소득세 ${won(c.tax)}`, `주민세 ${won(c.local)}`].filter(Boolean).join(' · ')

type Bankbooks = Record<string, { url: string; name: string | null }>

export function LaborPanel({ group, projectId, onOpen, bankbooks }: { group: ListGroup; projectId: string; onOpen: (p: Payment) => void; bankbooks?: Bankbooks }) {
  const { api, toast } = useApp()
  const { busy, run } = useAction()
  const [d, setD] = useState<Draft>(() => EMPTY())
  const first = useRef<HTMLInputElement>(null)
  const agencyPays = useMemo(() => group.lines.filter(p => agencyOf(p)), [group.lines])
  const direct = useMemo(() => group.lines.filter(p => !agencyOf(p)), [group.lines])
  const names = useMemo(() => [...new Set([...direct.map(p => p.payee ?? ''), ...agencyPays.flatMap(p => agencyOf(p)!.workers.map(w => w.name))].filter(Boolean))], [direct, agencyPays])
  const agencies = useMemo(() => [...new Set(agencyPays.map(p => agencyOf(p)!.agency).filter(Boolean))], [agencyPays])

  const rrnGuard = (x: Draft) => {
    if ([x.dates, x.job, x.name, x.agency].some(hasRrn)) {
      toast('주민등록번호는 인트라넷에 적지 않습니다 — 신고용 원본은 드라이브 근로자사업소득 엑셀에 두세요.')
      return false
    }
    return true
  }

  /** 사람 한 명을 인력사무소 결제에 넣음 — 아직 입금 안 한 그 인력사무소 결제가 있으면 거기에, 없으면 새 결제(계좌는 업체 기억에서 저절로) */
  const toAgency = async (agency: string, w: Worker, date: string) => {
    const name = agencyName(agency)
    const open = agencyPays.find(p => agencyOf(p)!.agency === name && p.status !== '완료' && !p.paid_date)
    if (open) return api.savePayment({ id: open.id, ...agencyPatch(name, [...agencyOf(open)!.workers, makeWorker(w.name, w, w.id, rateDate(open))]) })
    const base = lineDraft(group, { date, payee: name, title: '', amount: 0 }, projectId)
    return api.savePayment({ ...base, ...agencyPatch(name, [w]), due_date: date, memo: '인력사무소 대행 — 사람마다 공제 명세는 노무비 칸에' })
  }

  const add = () => {
    const input = toInput(d)
    if (!d.name.trim() || !input.days || !input.rate) return toast('성명 · 일수 · 단가를 적어 주세요.')
    if (!rrnGuard(d)) return
    const date = d.date || todayKey()
    const job = input.agency
      ? () => toAgency(input.agency, makeWorker(d.name, input, undefined, date), date)
      : () => api.savePayment({ ...lineDraft(group, { date, payee: d.name.trim(), title: '', amount: 0 }, projectId), ...laborPatch(input, date), due_date: date })
    void run(job, input.agency ? `${d.name.trim()}을(를) ${input.agency} 입금에 넣었습니다.` : `${d.name.trim()} 노무비를 넣었습니다.`).then(ok => {
      if (!ok) return
      setD(x => ({ ...EMPTY(x.agency, x.kind), dates: x.dates, job: x.job, rate: x.rate, date: x.date }))
      first.current?.focus()
    })
  }

  const sum = useMemo(() => {
    const s = { gross: 0, ins: 0, tax: 0, local: 0, misc: 0, total: 0, paid: 0, legacy: 0, people: 0 }
    for (const p of group.lines) {
      s.total += p.amount
      if (p.status === '완료' || p.paid_date) s.paid += p.amount
      const a = agencyOf(p)
      const ls = a ? a.workers : [laborOf(p)]
      for (const l of ls) {
        s.people++
        if (!l) { s.legacy++; continue }
        s.gross += l.gross; s.ins += l.ins; s.tax += l.tax; s.local += l.local; s.misc += l.misc
      }
    }
    return s
  }, [group.lines])

  const preview = laborCalc(toInput(d), d.date || todayKey())
  const left = sum.total - sum.paid

  return (
    <div className="lp" onClick={e => e.stopPropagation()}>
      <div className="lp-head">
        <b>노무비 지급 내역</b>
        <span className="lp-meta">{sum.people}명 · 근로자사업소득 엑셀과 같은 계산 (일용 = 고용보험 {insRate(d.date, d.dates) / 10}% + 15만 원 넘는 부분 2.7% · 사업 = {bizRate(d.date)}% + 주민세 10% · 지급일 기준)</span>
      </div>
      <div className="lp-grid lp-cols" role="row">
        <span>집행일</span><span>구분</span><span>근무일자</span><span>업무</span><span>성명</span><span className="num">일수</span><span className="num">단가</span>
        <span className="num">사업소득</span><span className="num">공제</span><span className="num" title="지난번 공제 누락분 등">기타</span><span className="num">잡비</span><span className="num">입금액</span><span>대행</span><span className="c">지급</span><span />
      </div>
      {agencyPays.map(p => (
        <AgencyBlock key={`${p.id}:${p.updated_at}`} p={p} busy={busy} onOpen={onOpen} run={run} guard={rrnGuard} />
      ))}
      {direct.length > 0 && (
        <div className="lp-group">
          {agencyPays.length > 0 && (
            <div className="lp-sub">
              <b>직접 지급</b>
              <span>{direct.length}명 · 근로자에게 바로 입금</span>
              <span className="grow" />
              <b className="lp-money">{won(direct.reduce((n, p) => n + p.amount, 0))}</b>
            </div>
          )}
          {direct.map(p => <Row key={`${p.id}:${p.updated_at}`} p={p} bankbooks={bankbooks} busy={busy} onOpen={onOpen} run={run} guard={rrnGuard} toAgency={toAgency} />)}
        </div>
      )}
      <div className="lp-grid lp-row lp-new">
        <input className="lp-in" type="date" value={d.date} onChange={e => setD({ ...d, date: e.target.value })} aria-label="새 줄 집행일" title="지급할 날 (집행일)" />
        <select className="lp-in" value={d.kind} onChange={e => setD({ ...d, kind: e.target.value as LaborKind })} aria-label="새 줄 구분">{LABOR_KINDS.map(k => <option key={k}>{k}</option>)}</select>
        <input className="lp-in" value={d.dates} onChange={e => setD({ ...d, dates: e.target.value })} placeholder="12/7-12/17" aria-label="새 줄 근무일자" />
        <input className="lp-in" value={d.job} onChange={e => setD({ ...d, job: e.target.value })} placeholder="목공 · 전기 · 일용" aria-label="새 줄 업무" />
        <input ref={first} className="lp-in" list="lp-names" value={d.name} onChange={e => setD({ ...d, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && add()} placeholder="성명" aria-label="새 줄 성명" />
        <input className="lp-in num" inputMode="numeric" value={d.days} onChange={e => setD({ ...d, days: e.target.value.replace(/[^\d]/g, '') })} onKeyDown={e => e.key === 'Enter' && add()} aria-label="새 줄 일수" />
        <input className="lp-in num" inputMode="numeric" value={fmt(d.rate)} onChange={e => setD({ ...d, rate: e.target.value })} onKeyDown={e => e.key === 'Enter' && add()} placeholder="단가" aria-label="새 줄 단가" />
        <span className="num lp-calc">{won(preview.gross)}</span>
        <span className="num lp-calc" title={deductText(preview, d.kind)}>{won(preview.deduct - num(d.other))}</span>
        <input className="lp-in num" inputMode="numeric" value={fmt(d.other)} onChange={e => setD({ ...d, other: e.target.value })} placeholder="기타" aria-label="새 줄 기타 공제" />
        <input className="lp-in num" inputMode="numeric" value={fmt(d.misc)} onChange={e => setD({ ...d, misc: e.target.value })} placeholder="잡비" aria-label="새 줄 잡비" />
        <b className="num lp-money">{won(preview.total)}</b>
        <input className="lp-in" list="lp-agencies" value={d.agency} onChange={e => setD({ ...d, agency: e.target.value })} placeholder="직접" aria-label="새 줄 대행 인력사무소" />
        <span className="lp-add">
          <button type="button" className="vs-up" disabled={busy || !num(d.rate) || !d.name.trim()} onClick={add}><Plus size={11} /> 줄 추가</button>
        </span>
      </div>
      {shouldSwitch(toInput(d)) && <p className="lp-warn">일용 {DAILY_SWITCH_DAYS}일 이상 — 회사 기준으로는 사업소득으로 바꿔 신고합니다(구분을 '사업'으로).</p>}
      <datalist id="lp-names">{names.map(n => <option key={n} value={n} />)}</datalist>
      <datalist id="lp-agencies">{agencies.map(n => <option key={n} value={n} />)}</datalist>
      <div className="lp-foot">
        <span>사업소득 <b>{won(sum.gross)}</b></span>
        <span>고용보험 <b>{won(sum.ins)}</b></span>
        <span>소득세 <b>{won(sum.tax)}</b></span>
        <span>주민세 <b>{won(sum.local)}</b></span>
        <span>잡비 <b>{won(sum.misc)}</b></span>
        <span className="grow" />
        <span>입금 합계 <b className="lp-money">{manwon(sum.total) || '0'}</b></span>
        <span>{left > 0 ? <>미지급 <b className="lp-left">{manwon(left)}</b></> : group.lines.length ? '모두 지급' : ''}</span>
      </div>
      {agencies.length === 0 && <p className="lp-note">인력사무소가 대행하면 '대행' 칸에 인력사무소 이름을 적으세요 — 그 인력사무소로 보낼 입금 한 건(합계 · 계좌 · 입금 예정일)이 저절로 만들어져 결제 대장에 올라갑니다.</p>}
      {sum.legacy > 0 && <p className="lp-note">공제 계산 없이 금액만 적힌 예전 줄 {sum.legacy}건 — 일수 · 단가를 적으면 그 줄도 공제가 계산됩니다(입금액이 바뀜).</p>}
    </div>
  )
}

function Row({ p, bankbooks, busy, onOpen, run, guard, toAgency }: {
  p: Payment
  bankbooks?: Bankbooks
  toAgency: (agency: string, w: Worker, date: string) => Promise<unknown>
  busy: boolean
  onOpen: (p: Payment) => void
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>
  guard: (d: Draft) => boolean
}) {
  const { api, toast } = useApp()
  const start = useMemo(() => draftOf(p), [p])
  const [d, setD] = useState<Draft>(start)
  const legacy = !laborOf(p)
  const paid = p.status === '완료' || !!p.paid_date
  const input = toInput(d)
  const ready = input.days > 0 && input.rate > 0
  // 칸을 안 고쳤으면 저장된 공제 그대로 · 고치면 그 지급일의 세율로
  const same = JSON.stringify(d) === JSON.stringify(start)
  const c = (same ? laborOf(p) : null) ?? laborCalc(input, d.date || rateDate(p))

  /** 칸에서 벗어날 때: 바뀐 것만 저장 */
  const commit = (next: Draft = d) => {
    if (JSON.stringify(next) === JSON.stringify(start)) return
    if (!guard(next)) return setD(start)
    const i = toInput(next)
    // 대행 칸을 채우면 그 인력사무소 입금으로 옮김 (이 사람 결제는 지우고 인력사무소 결제에 명세로)
    if (i.agency && i.days > 0 && i.rate > 0) {
      void run(async () => { await toAgency(i.agency, makeWorker(next.name || p.payee || '', i, undefined, next.date || todayKey()), next.date || todayKey()); await api.deletePayment(p.id) }, `${next.name || p.payee}을(를) ${i.agency} 입금으로 옮겼습니다.`)
      return
    }
    const patch: Partial<Payment> = {}
    if (next.name.trim() && next.name.trim() !== (p.payee ?? '')) patch.payee = next.name.trim()
    if (next.date && next.date !== start.date) Object.assign(patch, paid ? { paid_date: next.date, requested_date: next.date } : { requested_date: next.date, due_date: next.date })
    if (i.days > 0 && i.rate > 0) Object.assign(patch, laborPatch(i, next.date || rateDate(p)))
    else if (!legacy) return setD(start)
    if (!Object.keys(patch).length) return
    void run(() => api.savePayment({ id: p.id, ...patch }))
  }
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value })
  const blurEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()

  return (
    <div className={`lp-grid lp-row${paid ? ' is-paid' : ''}${legacy ? ' is-legacy' : ''}`} onBlur={e => !e.currentTarget.contains(e.relatedTarget as Node) && commit()}>
      <input className="lp-in" type="date" value={d.date} onChange={set('date')} aria-label="집행일" />
      <select className="lp-in" value={d.kind} onChange={e => { const n = { ...d, kind: e.target.value as LaborKind }; setD(n); if (ready) commit(n) }} aria-label="구분">{LABOR_KINDS.map(k => <option key={k}>{k}</option>)}</select>
      <input className="lp-in" value={d.dates} onChange={set('dates')} onKeyDown={blurEnter} placeholder={legacy ? p.title : '근무일자'} title={legacy ? p.title : d.dates} aria-label="근무일자" />
      <input className="lp-in" value={d.job} onChange={set('job')} onKeyDown={blurEnter} placeholder="업무" aria-label="업무" />
      <input className="lp-in" list="lp-names" value={d.name} onChange={set('name')} onKeyDown={blurEnter} title={p.memo ?? undefined} aria-label="성명" />
      <input className="lp-in num" inputMode="numeric" value={d.days} onChange={e => setD({ ...d, days: e.target.value.replace(/[^\d]/g, '') })} onKeyDown={blurEnter} placeholder="일" title="일수" aria-label="일수" />
      <input className="lp-in num" inputMode="numeric" value={fmt(d.rate)} onChange={set('rate')} onKeyDown={blurEnter} placeholder="단가" title="단가" aria-label="단가" />
      <span className="num lp-calc">{ready ? won(c.gross) : '–'}</span>
      <span className="num lp-calc" title={ready ? deductText(c, d.kind) : '공제 계산 없음 (예전 줄)'}>{ready ? won(c.deduct - input.other) : '–'}</span>
      <input className="lp-in num" inputMode="numeric" value={fmt(d.other)} onChange={set('other')} onKeyDown={blurEnter} placeholder="기타" aria-label="기타 공제" />
      <input className="lp-in num" inputMode="numeric" value={fmt(d.misc)} onChange={set('misc')} onKeyDown={blurEnter} placeholder="잡비" aria-label="잡비" />
      <b className="num lp-money" title={legacy && !ready ? '예전 줄 — 적힌 금액' : `지급액 ${won(c.net)} + 잡비 ${won(input.misc)}`}>{won(ready ? c.total : p.amount)}</b>
      <input className="lp-in" list="lp-agencies" value={d.agency} onChange={set('agency')} onKeyDown={blurEnter} placeholder="직접" aria-label="대행 인력사무소" />
      <span className="c">
        <input type="checkbox" checked={paid} disabled={busy} aria-label={`${p.payee ?? ''} 지급 완료`} title={paid ? `지급 ${p.paid_date ?? ''} · 체크를 풀면 예정으로` : '입금했으면 체크'}
          onChange={e => void run(() => api.savePayment({ id: p.id, ...(e.target.checked ? { paid_date: d.date || todayKey(), status: '완료' as const, ...(ready ? laborPatch(input, d.date || todayKey()) : {}) } : { paid_date: null, status: '예정' as const }) }))} />
      </span>
      <span className="lp-x">
        <button type="button" className="vl-more" title="계좌 · 메모 등 자세히 고치기" onClick={() => onOpen(p)}>자세히</button>
        <button type="button" className="vl-del" disabled={busy} aria-label={`${p.payee ?? ''} 지우기`} title="이 줄 지우기 (취소 상태로 남김)"
          onClick={() => window.confirm(`${p.payee ?? ''} 노무비(${won(p.amount)})를 지울까요?`) && void run(() => api.savePayment({ id: p.id, status: '취소', memo: [p.memo, '노무비 내역에서 지움'].filter(Boolean).join(' · ') }), '줄을 지웠습니다.')}>
          <X size={12} />
        </button>
      </span>
      {!d.agency.trim() && <Account p={p} bankbooks={bankbooks} onOpen={onOpen} toast={toast} />}
      {shouldSwitch(input) && <p className="lp-warn lp-span">일용 {d.days}일 — 회사 기준({DAILY_SWITCH_DAYS}일 이상)으로는 사업소득으로 바꿔 신고합니다.</p>}
    </div>
  )
}

/** 직접 주는 사람의 계좌 (대행이면 인력사무소로 입금하니 안 보임) — 번호를 누르면 복사 · 없으면 '계좌 넣기'(자세히 창) */
function Account({ p, bankbooks, onOpen, toast }: { p: Payment; bankbooks?: Bankbooks; onOpen: (p: Payment) => void; toast: (m: string) => void }) {
  const a = accountView(p)
  const bb = bankbooks?.[payeeKey(p.payee)]
  const name = p.payee ?? ''
  if (!a) return <span className="lp-acct"><button type="button" className="vl-acc-add" onClick={() => onOpen(p)} title="직접 입금할 계좌가 아직 없습니다 — 자세히 창의 은행 · 계좌번호 칸에 적으면 다음 줄에도 저절로 채워집니다">계좌 넣기</button></span>
  return (
    <span className="lp-acct">
      <span className="lp-acct-k">계좌</span>
      <button type="button" className="vl-acc" title={`${a.title} — 누르면 계좌번호 복사`} aria-label={`${name} 계좌번호 ${a.no} 복사`}
        onClick={() => {
          const done = navigator.clipboard?.writeText(a.copy)
          if (!done) return toast(`${name} 계좌: ${a.title}`)
          void done.then(() => toast(`${name} 계좌번호를 복사했습니다.`), () => toast(`${name} 계좌: ${a.title}`))
        }}>
        {a.no}
      </button>
      {a.line && <span className="lp-acct-k">{a.line}</span>}
      {bb && <button type="button" className="vs-est" onClick={() => openLink(bb.url)} title="통장사본 열기">통장</button>}
    </span>
  )
}

const copyAccount = (no: string, name: string, toast: (m: string) => void) => {
  const done = navigator.clipboard?.writeText(no.replace(/[^\d-]/g, '') || no)
  if (!done) return toast(`${name} 계좌: ${no}`)
  void done.then(() => toast(`${name} 계좌번호를 복사했습니다.`), () => toast(`${name} 계좌: ${no}`))
}

/** 인력사무소 입금 한 건 — 머리(업체 · 계좌 · 입금 예정일 · 지급 · 입금 합계) + 사람마다 명세 줄 */
function AgencyBlock({ p, busy, onOpen, run, guard }: {
  p: Payment
  busy: boolean
  onOpen: (p: Payment) => void
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>
  guard: (d: Draft) => boolean
}) {
  const { api, toast } = useApp()
  const a = agencyOf(p)!
  const paid = p.status === '완료' || !!p.paid_date
  const date = (paid ? p.paid_date : p.due_date) ?? lineDate(p)
  const [acc, setAcc] = useState({ name: a.agency, bank: p.bank_name ?? '', no: p.account_no ?? '', holder: p.account_holder ?? '' })
  const save = (patch: Partial<Payment>, ok?: string) => void run(() => api.savePayment({ id: p.id, ...patch }), ok)
  const saveWorkers = (workers: Worker[], ok?: string) => {
    if (!workers.length) return save({ status: '취소', memo: [p.memo, '노무비 명세를 모두 지움'].filter(Boolean).join(' · ') }, ok)
    save(agencyPatch(a.agency, workers), ok)
  }
  const blurEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()
  const commitAcc = () => {
    const patch: Partial<Payment> = {}
    if (acc.name.trim() && agencyName(acc.name) !== a.agency) Object.assign(patch, agencyPatch(acc.name, a.workers))
    if (acc.bank.trim() !== (p.bank_name ?? '')) patch.bank_name = acc.bank.trim() || null
    if (acc.no.trim() !== (p.account_no ?? '')) patch.account_no = acc.no.trim() || null
    if (acc.holder.trim() !== (p.account_holder ?? '')) patch.account_holder = acc.holder.trim() || null
    if (Object.keys(patch).length) save(patch)
  }
  const noAcc = !(p.account_no ?? '').trim()
  return (
    <div className={`lp-group lp-agency${paid ? ' is-paid' : ''}`}>
      <div className="lp-ahead" onBlur={e => !e.currentTarget.contains(e.relatedTarget as Node) && commitAcc()}>
        <span className="lp-atitle"><b>인력사무소 입금</b><span>{a.workers.length}명</span></span>
        <label className="lp-af lp-af-name"><span>업체</span><input className="lp-in" value={acc.name} onChange={e => setAcc({ ...acc, name: e.target.value })} onKeyDown={blurEnter} aria-label="인력사무소 이름" /></label>
        <label className="lp-af"><span>은행</span><input className="lp-in" value={acc.bank} onChange={e => setAcc({ ...acc, bank: e.target.value })} onKeyDown={blurEnter} placeholder="은행" aria-label="인력사무소 은행" /></label>
        <label className="lp-af lp-af-no"><span>계좌</span><input className={`lp-in${noAcc ? ' lp-need' : ''}`} value={acc.no} onChange={e => setAcc({ ...acc, no: e.target.value })} onKeyDown={blurEnter} placeholder="계좌번호 (한 번 적으면 다음에도 저절로)" aria-label="인력사무소 계좌번호" />
          {!!acc.no.trim() && <button type="button" className="lp-copy" title="계좌번호 복사" aria-label="계좌번호 복사" onClick={() => copyAccount(acc.no, a.agency, toast)}><Copy size={12} /></button>}
        </label>
        <label className="lp-af"><span>예금주</span><input className="lp-in" value={acc.holder} onChange={e => setAcc({ ...acc, holder: e.target.value })} onKeyDown={blurEnter} placeholder="예금주" aria-label="인력사무소 예금주" /></label>
        <label className="lp-af lp-af-date"><span>{paid ? '입금일' : '입금 예정일'}</span>
          <input className="lp-in" type="date" value={date} aria-label={paid ? '입금일' : '입금 예정일'}
            onChange={e => e.target.value && save(paid ? { paid_date: e.target.value } : { due_date: e.target.value, requested_date: e.target.value })} />
        </label>
        <label className="lp-af lp-af-chk" title={paid ? '체크를 풀면 예정으로' : '인력사무소에 입금했으면 체크'}>
          <input type="checkbox" checked={paid} disabled={busy} aria-label={`${a.agency} 입금 완료`}
            onChange={e => save(e.target.checked ? { ...agencyPatch(a.agency, agencyOf({ ...p, paid_date: date || todayKey(), status: '예정', amount: undefined })!.workers), paid_date: date || todayKey(), status: '완료' } : { paid_date: null, status: '예정', due_date: date })} />
          <span>{paid ? '입금 완료' : '입금'}</span>
        </label>
        <span className="lp-atotal"><span>입금 합계</span><b className="lp-money">{won(p.amount)}</b></span>
        <span className="lp-x">
          <button type="button" className="vl-more" title="증빙 · 메모 등 자세히 (결제 대장의 이 한 줄)" onClick={() => onOpen(p)}>자세히</button>
          <button type="button" className="vl-del" disabled={busy} aria-label={`${a.agency} 입금 지우기`} title="이 인력사무소 입금과 명세를 지우기 (취소 상태로 남김)"
            onClick={() => window.confirm(`${a.agency} 입금(${won(p.amount)} · ${a.workers.length}명)을 지울까요? 명세도 함께 빠집니다.`) && save({ status: '취소', memo: [p.memo, '노무비 칸에서 지움'].filter(Boolean).join(' · ') }, '지웠습니다.')}>
            <X size={12} />
          </button>
        </span>
      </div>
      {a.workers.map((w, i) => (
        <WorkerRow key={`${w.id}:${p.updated_at}`} w={w} agency={a.agency} paid={paid} busy={busy} guard={guard}
          paidOn={rateDate(p)} onSave={nw => saveWorkers(a.workers.map((x, j) => (j === i ? nw : x)))}
          onDrop={() => window.confirm(`${w.name} (${won(w.total)})을(를) ${a.agency} 입금에서 뺄까요?`) && saveWorkers(a.workers.filter((_, j) => j !== i), `${w.name}을(를) 뺐습니다.`)} />
      ))}
    </div>
  )
}

/** 인력사무소 입금 안의 한 사람 — 칸 자리는 직접 지급 줄과 같음(집행일 · 지급은 머리에서) */
function WorkerRow({ w, agency, paid, busy, guard, paidOn, onSave, onDrop }: {
  w: Worker
  paidOn: string
  agency: string
  paid: boolean
  busy: boolean
  guard: (d: Draft) => boolean
  onSave: (w: Worker) => void
  onDrop: () => void
}) {
  const start = useMemo<Draft>(() => ({ kind: w.kind, dates: w.dates, job: w.job, name: w.name, days: String(w.days), rate: won(w.rate), other: w.other ? won(w.other) : '', misc: w.misc ? won(w.misc) : '', agency, date: '' }), [w, agency])
  const [d, setD] = useState<Draft>(start)
  const input = toInput({ ...d, agency: '' })
  const c = JSON.stringify(d) === JSON.stringify(start) ? w : laborCalc(input, paidOn)
  const commit = (next: Draft = d) => {
    if (JSON.stringify(next) === JSON.stringify(start)) return
    const i = toInput({ ...next, agency: '' })
    if (!next.name.trim() || !i.days || !i.rate || !guard(next)) return setD(start)
    onSave(makeWorker(next.name, i, w.id, paidOn))
  }
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value })
  const blurEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()
  return (
    <div className={`lp-grid lp-row lp-worker${paid ? ' is-paid' : ''}`} onBlur={e => !e.currentTarget.contains(e.relatedTarget as Node) && commit()}>
      <span className="lp-calc lp-dot" aria-hidden>·</span>
      <select className="lp-in" value={d.kind} onChange={e => { const n = { ...d, kind: e.target.value as LaborKind }; setD(n); commit(n) }} aria-label="구분">{LABOR_KINDS.map(k => <option key={k}>{k}</option>)}</select>
      <input className="lp-in" value={d.dates} onChange={set('dates')} onKeyDown={blurEnter} placeholder="근무일자" aria-label="근무일자" />
      <input className="lp-in" value={d.job} onChange={set('job')} onKeyDown={blurEnter} placeholder="업무" aria-label="업무" />
      <input className="lp-in" list="lp-names" value={d.name} onChange={set('name')} onKeyDown={blurEnter} aria-label="성명" />
      <input className="lp-in num" inputMode="numeric" value={d.days} onChange={e => setD({ ...d, days: e.target.value.replace(/[^\d]/g, '') })} onKeyDown={blurEnter} placeholder="일" title="일수" aria-label="일수" />
      <input className="lp-in num" inputMode="numeric" value={fmt(d.rate)} onChange={set('rate')} onKeyDown={blurEnter} placeholder="단가" title="단가" aria-label="단가" />
      <span className="num lp-calc">{won(c.gross)}</span>
      <span className="num lp-calc" title={deductText(c, d.kind)}>{won(c.deduct - input.other)}</span>
      <input className="lp-in num" inputMode="numeric" value={fmt(d.other)} onChange={set('other')} onKeyDown={blurEnter} placeholder="기타" aria-label="기타 공제" />
      <input className="lp-in num" inputMode="numeric" value={fmt(d.misc)} onChange={set('misc')} onKeyDown={blurEnter} placeholder="잡비" aria-label="잡비" />
      <b className="num lp-money" title={`지급액 ${won(c.net)} + 잡비 ${won(input.misc)}`}>{won(c.total)}</b>
      <span className="lp-calc" title="이 사람 몫은 위 인력사무소 입금에 들어감">{agency}</span>
      <span />
      <span className="lp-x">
        <button type="button" className="vl-del" disabled={busy} aria-label={`${w.name} 빼기`} title="이 사람을 인력사무소 입금에서 빼기" onClick={onDrop}><X size={12} /></button>
      </span>
      {shouldSwitch(input) && <p className="lp-warn lp-span">일용 {d.days}일 — 회사 기준({DAILY_SWITCH_DAYS}일 이상)으로는 사업소득으로 바꿔 신고합니다.</p>}
    </div>
  )
}

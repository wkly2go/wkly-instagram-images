// 자금 계획 › 가정해 보기 — 받을 돈 한 건을 미루거나 한 번 나갈 돈을 더해 30 · 60 · 90일 뒤 잔액을 기준과 나란히 봄
//  저장하지 않는다 (화면 안의 값만 · 화면을 닫으면 사라짐) · 계산은 lib/cashScenario.ts
import { useMemo, useState } from 'react'
import { Button } from './ui'
import { manwon } from '../lib/date'
import { commaInput } from '../lib/moneyInput'
import { cashScenario, shiftable } from '../lib/cashScenario'
import type { Flow } from '../lib/acctCash'
import './CashScenario.css'

const md = (d: string | null) => (d ? d.slice(5).replace('-', '.') : '')
const num = (text: string) => Number(text.replace(/\D/g, '')) || 0
/** 차이: 0 은 '0', 늘면 '+', 줄면 '−' */
const diffText = (v: number) => (v > 0 ? `+${manwon(v)}` : manwon(v))

export default function CashScenario({ today, opening, flows, vat }: { today: string; opening: number; flows: Flow[]; vat: { expected: number; high: number } | null }) {
  const options = useMemo(() => shiftable(flows), [flows])
  const [pick, setPick] = useState('')
  const [days, setDays] = useState('')
  const [date, setDate] = useState('')
  const [amount, setAmount] = useState('')
  // 금액 칸은 치는 대로 콤마가 붙는 칸(값을 직접 고침) — '처음으로'에서 비우려고 열쇠를 바꿔 새로 그림
  const [round, setRound] = useState(0)

  const index = pick === '' ? -1 : Number(pick)
  const result = useMemo(
    () => cashScenario({ today, opening, flows, vat, scenario: { shift: index >= 0 && num(days) > 0 ? { index, days: num(days) } : null, extra: num(amount) > 0 ? { date, amount: num(amount) } : null } }),
    [today, opening, flows, vat, index, days, date, amount],
  )
  const touched = pick !== '' || days !== '' || date !== '' || amount !== ''
  const reset = () => {
    setPick('')
    setDays('')
    setDate('')
    setAmount('')
    setRound(r => r + 1)
  }
  const waiting: string[] = []
  if (index >= 0 && num(days) === 0) waiting.push('며칠 미룰지 넣어 주세요.')
  if (index < 0 && num(days) > 0) waiting.push('미룰 받을 돈을 골라 주세요.')
  const notes = [...waiting, ...result.notes]

  return (
    <section className="acct-card cash-sc" aria-label="가정해 보기">
      <header>
        <h3>가정해 보기</h3>
        <span className="t-cap">저장하지 않습니다 · 이 화면에서만 계산합니다</span>
      </header>
      <div className="cash-sc-form">
        <fieldset className="cash-sc-set">
          <legend>받을 돈 미루기</legend>
          <label className="cash-sc-f cash-sc-wide">
            <span className="t-cap">받을 돈</span>
            <select className="select" value={pick} onChange={e => setPick(e.target.value)} disabled={options.length === 0}>
              <option value="">{options.length === 0 ? '미룰 받을 돈이 없습니다' : '고르기'}</option>
              {options.map(o => (
                <option key={o.index} value={o.index}>
                  {md(o.flow.exp ?? o.flow.low)} · {o.flow.who || o.flow.label} · {manwon(o.flow.amount)}
                </option>
              ))}
            </select>
          </label>
          <label className="cash-sc-f">
            <span className="t-cap">미루는 날 수 (일)</span>
            <input className="input cash-sc-num" inputMode="numeric" maxLength={3} value={days} onChange={e => setDays(e.target.value.replace(/\D/g, '').replace(/^0+/, ''))} placeholder="0" aria-label="미루는 날 수" />
          </label>
        </fieldset>
        <fieldset className="cash-sc-set">
          <legend>한 번 나갈 돈 더하기</legend>
          <label className="cash-sc-f">
            <span className="t-cap">나갈 날짜</span>
            <input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="나갈 날짜" />
          </label>
          <label className="cash-sc-f">
            <span className="t-cap">금액</span>
            <input
              key={round}
              className="input cash-sc-num"
              inputMode="numeric"
              defaultValue=""
              placeholder="0"
              aria-label="나갈 금액"
              onInput={e => {
                commaInput(e)
                setAmount(e.currentTarget.value)
              }}
            />
          </label>
        </fieldset>
      </div>
      {notes.map(t => (
        <p key={t} className="t-cap cash-sc-note">
          {t}
        </p>
      ))}
      <div className="cash-sc-grid" role="table" aria-label="기준 · 가정 · 차이">
        <div className="cash-sc-row cash-sc-head" role="row">
          <span role="columnheader">구간</span>
          <span role="columnheader">기준</span>
          <span role="columnheader">가정</span>
          <span role="columnheader">차이</span>
        </div>
        {result.rows.map(r => (
          <div key={`e${r.label}`} className="cash-sc-row" role="row">
            <span role="rowheader">
              ~{md(r.to)} ({r.label}) 기대
            </span>
            <span role="cell" className={r.baseExp < 0 ? 't-red' : ''}>
              {manwon(r.baseExp)}
            </span>
            <b role="cell" className={r.scenExp < 0 ? 't-red' : ''}>
              {manwon(r.scenExp)}
            </b>
            <span role="cell">
              {diffText(r.diffExp)}
            </span>
          </div>
        ))}
        {result.rows.map(r => (
          <div key={`l${r.label}`} className="cash-sc-row" role="row">
            <span role="rowheader">
              ~{md(r.to)} ({r.label}) 늦으면
            </span>
            <span role="cell" className={r.baseLow < 0 ? 't-red' : ''}>
              {manwon(r.baseLow)}
            </span>
            <b role="cell" className={r.scenLow < 0 ? 't-red' : ''}>
              {manwon(r.scenLow)}
            </b>
            <span role="cell">
              {diffText(r.diffLow)}
            </span>
          </div>
        ))}
      </div>
      <div className="acct-row">
        <Button kind="ghost" size="sm" onClick={reset} disabled={!touched}>
          처음으로
        </Button>
        <span className="t-cap">{!result.changed ? '받을 돈을 미루거나 나갈 돈을 넣으면 가정 값이 바뀝니다.' : result.moved ? '가정을 넣은 값입니다 — 결제 대장 · 장부는 바뀌지 않습니다.' : '이 가정으로는 90일 안 잔액이 달라지지 않습니다.'}</span>
      </div>
    </section>
  )
}

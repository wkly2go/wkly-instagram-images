// 예산 대비 실적 (프로젝트 재무 칸 · 공사 구분별) — 화면이 열릴 때 결제 대장 · 실행 예산으로 계산만 함
//  칸이 좁으면 계약 · 약정 · 남은 금액(더 좁으면 실지급도)을 이름 아래 한 줄로 내림 — 옆으로 밀지 않음
import { useState } from 'react'
import { budgetActual, payeeLabel, type BudgetActualRow } from '../lib/budgetActual'
import { manwon } from '../lib/date'
import type { BudgetLine, Payment } from '../lib/types'
import './BudgetActual.css'

const num = (n: number | null) => (n == null ? '–' : manwon(n) || '0')

type Cells = Omit<BudgetActualRow, 'key' | 'category' | 'payees'>

function Row({ name, sub, c, noBudget, total }: { name: string; sub?: string; c: Cells; noBudget?: boolean; total?: boolean }) {
  return (
    <tr className={total ? 'ba-total' : undefined}>
      <td className="ba-name">
        <span className="strong">{name}</span>
        {sub && <span className="t-cap ba-sub">{sub}</span>}
        {noBudget && <span className="t-red ba-sub">예산에 없음</span>}
        <span className="t-cap ba-in">
          <span className="ba-in-c">계약 {num(c.contract)}</span>
          <span className="ba-in-c">약정 {num(c.committed)}</span>
          <span className="ba-in-a">실지급 {num(c.actual)}</span>
          <span className="ba-in-c">남은 금액 {num(c.remain)}</span>
        </span>
      </td>
      <td className="num ba-c">{num(c.contract)}</td>
      <td className="num">{num(c.budget)}</td>
      <td className="num ba-c">{num(c.committed)}</td>
      <td className="num ba-a">{num(c.actual)}</td>
      <td className="num ba-c">{num(c.remain)}</td>
      <td className="num">{num(c.forecast)}</td>
      <td className="num">{c.variance == null ? '–' : c.over ? <span className="t-red">{num(c.variance)}</span> : num(c.variance)}</td>
    </tr>
  )
}

export function BudgetActualTable({ lines, payments }: { lines: BudgetLine[]; payments: Payment[] }) {
  const [open, setOpen] = useState(false)
  const ba = budgetActual(lines, payments)
  if (!ba.rows.length) return null
  const over = ba.rows.filter(r => r.over).length
  const t = ba.total
  return (
    <div className="ba">
      <button type="button" className="ba-h" onClick={() => setOpen(v => !v)} aria-expanded={open}>
        <span className="t-bodyb">예산 대비 실적</span>
        <span className="t-cap ba-sum">
          <span>예상 최종 원가 {num(t.forecast)}</span>
          {t.budget != null && <span>실행 예산 {num(t.budget)}</span>}
          {t.variance != null && <span className={t.over ? 't-red' : undefined}>차액 {num(t.variance)}</span>}
          {over > 0 && <span className="t-red">예산 초과 {over}곳</span>}
        </span>
        <span className="t-cap ba-fold">{open ? '접기' : '펼치기'}</span>
      </button>
      {open && (
        <>
          <table className="table ba-table">
            <thead>
              <tr>
                <th>공사 구분</th>
                <th className="num ba-c">계약</th>
                <th className="num">실행 예산</th>
                <th className="num ba-c">약정</th>
                <th className="num ba-a">실지급</th>
                <th className="num ba-c">남은 금액</th>
                <th className="num">예상 최종 원가</th>
                <th className="num">차액</th>
              </tr>
            </thead>
            <tbody>
              {ba.rows.map(r => (
                <Row key={r.key} name={r.category} sub={payeeLabel(r.payees) || undefined} c={r} noBudget={ba.hasBudget && r.budget == null} />
              ))}
              {ba.rows.length > 1 && <Row name="합계" c={t} total />}
            </tbody>
          </table>
          <span className="t-cap ba-note">
            VAT 별도 · 약정 = 아직 안 나간 결제 + 예상 비용 · 예상 최종 원가 = 업체(예산 줄)마다 계약과 (실지급 + 약정) 중 큰 쪽의 합 · 차액 = 실행 예산 − 예상 최종 원가{ba.hasBudget ? '' : ' · 실행 예산을 넣으면 차액이 나옵니다'}
          </span>
        </>
      )}
    </div>
  )
}

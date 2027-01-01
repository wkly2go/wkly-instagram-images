// 통장에 '국세'로만 찍힌 세금이 무엇인지 날짜와 금액으로 알아봄 (대표가 하나씩 알려 주지 않아도 되게 · 2027-01-01)
//  - 원천세: 매달 10일 무렵. 같은 때 낸 지방소득세(서울특징 …)가 그 10% 면 확실
//  - 부가세: 1 · 4 · 7 · 10월 25일 무렵, 그리고 그 뒤 두 달 안에 거의 같은 금액으로 나눠 낸 것
//  - 세외수입: 구청 과태료 · 사용료 (비용이지만 과태료는 세금 계산에서 빠질 수 있음)
//  - 그 밖은 모름(null) — 법인세일 수 있어 짐작하지 않음
//  메모에 부가세 · 원천세 · 법인세라고 적혀 있으면 그 말이 먼저
import type { LedgerEntry } from './types'

export type TaxKind = '원천세' | '부가세' | '법인세' | '세외수입'
export type TaxGuess = { kind: TaxKind | null; sure: boolean }
type Row = Pick<LedgerEntry, 'id' | 'entry_date' | 'direction' | 'amount' | 'category' | 'counterparty' | 'memo' | 'method' | 'company'>

const textOf = (r: Row) => `${r.counterparty ?? ''} ${r.memo ?? ''}`
const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000)
const LOCAL = /특징|특별징수|지방소득/
const NATIONAL = /국세|국고|세무서/

function written(t: string): TaxKind | null {
  if (/법인세/.test(t)) return '법인세'
  if (/부가/.test(t)) return '부가세'
  if (LOCAL.test(t) || /원천/.test(t)) return '원천세'
  if (/세외/.test(t)) return '세외수입'
  return null
}

export function taxKinds(all: Row[]): Map<number, TaxGuess> {
  const out = new Map<number, TaxGuess>()
  const rows = all.filter(r => r.category === '세금 · 공과금' && r.direction === '출금' && r.method === '계좌')
  for (const r of rows) out.set(r.id, { kind: written(textOf(r)), sure: written(textOf(r)) != null })
  const open = rows.filter(r => !out.get(r.id)?.kind && NATIONAL.test(textOf(r)))
  const same = (a: Row, b: Row) => (a.company ?? 'AR') === (b.company ?? 'AR')

  // 원천세: 10일 무렵
  for (const r of open) {
    const day = Number(r.entry_date.slice(8))
    if (day < 5 || day > 14) continue
    const near = (x: Row) => same(x, r) && Math.abs(dayNo(x.entry_date) - dayNo(r.entry_date)) <= 3
    const local = rows.filter(x => near(x) && LOCAL.test(textOf(x))).reduce((n, x) => n + x.amount, 0)
    const state = open.filter(near).reduce((n, x) => n + x.amount, 0)
    out.set(r.id, { kind: '원천세', sure: local > 0 && Math.abs(state * 0.1 - local) <= Math.max(100, local * 0.03) })
  }
  // 부가세: 신고 달 20일부터, 그리고 나눠 낸 것
  for (const r of open) {
    const m = Number(r.entry_date.slice(5, 7))
    if (m % 3 !== 1 || Number(r.entry_date.slice(8)) < 20) continue
    out.set(r.id, { kind: '부가세', sure: false })
    for (const x of open) {
      const gap = dayNo(x.entry_date) - dayNo(r.entry_date)
      if (!out.get(x.id)?.kind && same(x, r) && gap > 0 && gap <= 75 && Math.abs(x.amount - r.amount) <= 1_000) out.set(x.id, { kind: '부가세', sure: false })
    }
  }
  return out
}

/**
 * 받은 매출을 돌려준 줄: 분류를 '돌려준 매출'로 골랐거나,
 * 아직 '확인 필요'인 출금인데 두 달 안에 그만큼을 매출로 보내온 곳이고 그곳에서 산 계산서가 없을 때.
 * 사람이 다른 분류를 골라 확인을 마친 줄은 건드리지 않음.
 */
export const REFUND = '돌려준 매출'
const nameOf = (s: string | null | undefined) => (s ?? '').normalize('NFKC').replace(/주식회사|유한회사|\(주\)|\s/g, '')
export function salesRefunds(all: (Row & Pick<LedgerEntry, 'needs_review' | 'is_transfer'>)[], sellers: string[]): Set<number> {
  const bought = new Set(sellers.map(nameOf))
  const paid = all.filter(r => r.direction === '입금' && r.method === '계좌' && r.category.startsWith('매출'))
  return new Set(
    all
      .filter(r => {
        if (r.direction !== '출금' || r.method !== '계좌' || r.is_transfer) return false
        if (r.category === REFUND) return true
        const who = nameOf(r.counterparty)
        if (!r.needs_review || who.length < 2 || bought.has(who)) return false
        const came = paid.filter(p => (p.company ?? 'AR') === (r.company ?? 'AR') && nameOf(p.counterparty) === who && dayNo(r.entry_date) - dayNo(p.entry_date) >= 0 && dayNo(r.entry_date) - dayNo(p.entry_date) <= 60)
        return came.reduce((n, p) => n + p.amount, 0) >= r.amount
      })
      .map(r => r.id),
  )
}

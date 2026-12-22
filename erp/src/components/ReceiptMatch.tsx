import { useEffect, useMemo, useState } from 'react'
import { Button } from './ui'
import { useApp } from '../lib/app'
import { friendlyError } from '../lib/api'
import { manwon, shortDate } from '../lib/date'
import { LIST_STAGE, NET_STAGE, lineDate } from '../lib/vendorList'
import { MATCH_DAYS, canAttach, duplicateReceipts, matchWindows, memoWithTag, proposeMatches, type MatchProposal, type ReceiptIn } from '../lib/receiptMatch'
import type { LedgerEntry, Payment } from '../lib/types'
import './ReceiptMatch.css'

// 영수증 ↔ 카드 · 통장 출금 짝 제안 (장부 › 이 달): 프로젝트 화면에서 영수증으로 넣은 결제 줄과 이 달 출금 줄을 견줘
//  금액이 같고 날짜가 ±3일 안이면 짝으로 보여 줌. 저절로 붙이지 않고 줄마다 '확인'을 눌러야 장부 줄 메모에 표시를 남김.
//  같은 금액 · 날짜 · 가게 영수증이 두 장이면 '중복 의심'으로 알려 줌(고치는 것은 프로젝트 화면에서).
//  계산은 화면을 열 때만(lib/receiptMatch) — 예약 · 알림 없음. 줄이 없으면 아무것도 그리지 않음.

interface Rc extends ReceiptIn {
  project_id: string | null
  file: string | null
}

const isReceipt = (p: Payment) => p.direction === '지급' && !p.is_estimate && p.status !== '취소' && !!p.proof_url && p.amount > 0 && (p.stage === LIST_STAGE || p.stage === NET_STAGE)

export default function ReceiptMatch({ month, monthEnd, stamp, onSaved }: { month: string; monthEnd: string; stamp: unknown; onSaved: () => void }) {
  const { api, toast } = useApp()
  const [pays, setPays] = useState<Payment[] | null>(null)
  const [ledger, setLedger] = useState<LedgerEntry[]>([])
  const [busy, setBusy] = useState<number | null>(null)
  // 영수증은 이 달 ±3일, 장부 줄은 그 두 배(±6일) — 달 끝 영수증이 사흘 더 앞뒤 줄에 이미 붙어 있으면 그 표시를 봐야 다시 제안하지 않음
  const { from, to, ledgerFrom: lFrom, ledgerTo: lTo } = matchWindows(`${month}-01`, monthEnd)

  useEffect(() => {
    let on = true
    api.listPayments().then(p => on && setPays(p)).catch(() => on && setPays([]))
    return () => {
      on = false
    }
  }, [api])
  // 달 경계의 짝(±3일)과 이미 붙인 표시를 보려고 앞뒤 엿새를 더 받음 — 잠겼으면 조용히 비움(잠금 화면은 장부가 띄움)
  useEffect(() => {
    let on = true
    api.listLedger(lFrom, lTo).then(r => on && setLedger(r)).catch(() => on && setLedger([]))
    return () => {
      on = false
    }
  }, [api, lFrom, lTo, stamp])

  const { proposals, dups } = useMemo(() => {
    const receipts: Rc[] = (pays ?? [])
      .filter(isReceipt)
      .map(p => ({ id: p.id, date: lineDate(p), amount: p.amount, vendor: (p.payee ?? '').trim() || p.title, project_id: p.project_id, file: p.proof_name ?? null }))
      .filter(r => r.date >= from && r.date <= to)
    const inMonth = (d: string) => d >= `${month}-01` && d <= monthEnd
    return {
      // 이 달 장부 줄에 붙는 제안만 (앞뒤 달 줄은 그 달 화면에서)
      proposals: proposeMatches(receipts, ledger).proposals.filter(p => inMonth(p.entry.entry_date)),
      dups: duplicateReceipts(receipts).filter(g => inMonth(g[0].date)),
    }
  }, [pays, ledger, from, to, month, monthEnd])
  const dupIds = useMemo(() => new Set(dups.flat().map(r => r.id)), [dups])

  if (!proposals.length && !dups.length) return null

  const confirm = async (p: MatchProposal<Rc, LedgerEntry>) => {
    if (busy != null) return
    setBusy(p.entry.id)
    try {
      // 누르기 직전의 장부를 다시 받아 확인 — 그 사이 다른 줄에 붙었거나(다른 달 화면 · 다른 사람) 이 줄에 다른 영수증이 붙었으면 저장하지 않음
      const fresh = await api.listLedger(lFrom, lTo)
      setLedger(fresh)
      if (!canAttach(fresh, p.receipt.id, p.entry.id)) {
        toast('이미 다른 출금 줄에 붙은 영수증이거나 이 줄에 다른 영수증이 붙어 있어 붙이지 않았습니다.')
        return
      }
      const now = fresh.find(e => e.id === p.entry.id) ?? p.entry
      await api.saveLedger({ id: p.entry.id, memo: memoWithTag(now.memo, p.receipt.id), project_id: now.project_id ?? p.receipt.project_id } as Partial<LedgerEntry> as LedgerEntry)
      toast('영수증을 이 출금 줄에 붙였습니다.')
      onSaved()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="rcm" aria-label="영수증 짝 제안">
      {proposals.length > 0 && (
        <>
          <div className="rcm-h">
            <b>짝 제안</b>
            <span className="t-cap">영수증과 금액이 같고 날짜가 {MATCH_DAYS}일 안인 출금 {proposals.length}건 · 확인을 눌러야 붙습니다</span>
          </div>
          <ul className="rcm-list">
            {proposals.map(p => (
              <li key={p.receipt.id} className="rcm-row">
                <span className="rcm-side">
                  <span className="rcm-date">{shortDate(p.receipt.date)}</span>
                  <span className="rcm-name" title={p.receipt.file ?? undefined}>
                    영수증 · {p.receipt.vendor || '가게 모름'}
                  </span>
                  {dupIds.has(p.receipt.id) && <span className="t-red rcm-flag">중복 의심</span>}
                </span>
                <span className="rcm-amt">{manwon(p.receipt.amount)}</span>
                <span className="rcm-side">
                  <span className="rcm-date">{shortDate(p.entry.entry_date)}</span>
                  <span className="rcm-name">
                    {p.entry.method} · {p.entry.counterparty || p.entry.category}
                  </span>
                  {!p.sameVendor && <span className="t-cap rcm-flag">이름 다름</span>}
                </span>
                <Button kind="outline" size="sm" className="rcm-ok" disabled={busy != null} onClick={() => void confirm(p)}>
                  {busy === p.entry.id ? '저장 중' : '확인'}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {dups.length > 0 && (
        <>
          <div className="rcm-h">
            <b className="t-red">중복 의심</b>
            <span className="t-cap">금액 · 날짜 · 가게가 같은 영수증 — 프로젝트 화면에서 한 장만 남겨 주세요</span>
          </div>
          <ul className="rcm-list">
            {dups.map(g => (
              <li key={g[0].id} className="rcm-row dup">
                <span className="rcm-side">
                  <span className="rcm-date">{shortDate(g[0].date)}</span>
                  <span className="rcm-name">{g[0].vendor || '가게 모름'}</span>
                </span>
                <span className="rcm-amt">{manwon(g[0].amount)}</span>
                <span className="rcm-side">
                  <span className="rcm-name t-cap">{g.map(r => r.file).filter(Boolean).join(' · ') || '파일 이름 없음'}</span>
                </span>
                <span className="rcm-count t-red">{g.length}장</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

// 돈 달력 (장부 › 세무 · 결산 › 자금 계획) — 날짜별 입금 예정 · 지급 예정 · 세금 기한 · 앞으로 7일 순현금
//  화면을 열 때 결제 대장 · 계산서에서 계산만 한다 (저장 · 알림 없음). 좁은 화면은 격자 대신 날짜 목록.
import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import './MoneyCalendar.css'
import { Button } from './ui'
import { addMonths, manwon, shortDate, weekday } from '../lib/date'
import { companyOfInvoice, type CompanyKey } from '../lib/company'
import { moneyItems, monthDays, monthGrid, next7, type MoneyDay, type MoneyItem } from '../lib/moneyCalendar'
import { useWidth } from '../lib/useWidth'
import type { Payment, TaxInvoice } from '../lib/types'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
/** 이 폭보다 좁으면 격자 대신 날짜 목록 (칸에 금액 한 건이 한 줄로 안 들어감 — 9자리 '+145,000,000' 이 760 ~ 768px 에서 칸보다 2px 넓었음) */
const GRID_MIN = 800

export default function MoneyCalendar({ today, payments, invoices, company }: { today: string; payments: Payment[]; invoices: TaxInvoice[]; company: CompanyKey }) {
  const [ref, width] = useWidth<HTMLElement>(0, 0, true)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [picked, setPicked] = useState<string | null>(today)
  const mine = useMemo(() => invoices.filter(i => companyOfInvoice(i) === company), [invoices, company])
  const all = useMemo(() => moneyItems({ today, payments, invoices: mine }), [today, payments, mine])
  const days = useMemo(() => monthDays(month, all.items), [month, all])
  const week = useMemo(() => next7(all.items, today), [all, today])
  const busy = days.filter(d => d.items.length || d.tax.length)
  const monthIn = days.reduce((n, d) => n + d.inSum, 0)
  const monthOut = days.reduce((n, d) => n + d.outSum, 0)
  const grid = width >= GRID_MIN
  const pickedDay = picked ? days.find(d => d.date === picked) : undefined
  const go = (m: string) => {
    setMonth(m)
    setPicked(m === today.slice(0, 7) ? today : null)
  }

  return (
    <section className="acct-card mcal" aria-label="돈 달력" ref={ref}>
      <header>
        <h3>돈 달력</h3>
        <span className="acct-sub">결제 대장의 입금 · 지급 예정일과 세금 기한</span>
      </header>
      <p className="mcal-week">
        <span>
          앞으로 7일 순현금 ({shortDate(week.from)} ~ {shortDate(week.to)})
        </span>
        <b className={week.net < 0 ? 'acct-neg' : ''}>{manwon(week.net)}</b>
        <span className="acct-sub">
          입금 예정 {manwon(week.inSum)} − 지급 예정 {manwon(week.outSum)}
        </span>
      </p>
      {(week.overdueIn.count > 0 || week.overdueOut.count > 0) && (
        <p className="mcal-late acct-neg">
          예정일이 지나 7일 계산에서 뺀 것:
          {week.overdueIn.count > 0 && ` 입금 ${week.overdueIn.count}건 ${manwon(week.overdueIn.amount)}`}
          {week.overdueIn.count > 0 && week.overdueOut.count > 0 && ' ·'}
          {week.overdueOut.count > 0 && ` 지급 ${week.overdueOut.count}건 ${manwon(week.overdueOut.amount)}`}
        </p>
      )}
      <div className="mcal-nav">
        <button type="button" className="icon-btn" onClick={() => go(addMonths(month, -1))} aria-label="지난달">
          <ChevronLeft size={16} />
        </button>
        <b className="t-title">
          {month.slice(0, 4)}년 {Number(month.slice(5))}월
        </b>
        <button type="button" className="icon-btn" onClick={() => go(addMonths(month, 1))} aria-label="다음 달">
          <ChevronRight size={16} />
        </button>
        {month !== today.slice(0, 7) && (
          <Button kind="outline" size="sm" onClick={() => go(today.slice(0, 7))}>
            이번 달
          </Button>
        )}
        <span className="mcal-sum acct-sub">
          이 달 입금 예정 {manwon(monthIn)} · 지급 예정 {manwon(monthOut)}
        </span>
      </div>

      {/* 폭을 재기 전(첫 그림 · width 0)에는 본문을 그리지 않음 — 넓은 화면에 날짜 목록이 한 번 비치지 않게 */}
      {width <= 0 ? null : grid ? (
        <>
          <div className="mcal-grid">
            {WEEK.map(w => (
              <span key={w} className="mcal-wd" aria-hidden="true">
                {w}
              </span>
            ))}
            {monthGrid(days)
              .flat()
              .map((d, i) =>
                d ? (
                  <button
                    key={d.date}
                    type="button"
                    className={`mcal-cell${d.date === today ? ' today' : ''}${d.date === picked ? ' on' : ''}`}
                    aria-pressed={d.date === picked}
                    aria-label={`${shortDate(d.date)} (${weekday(d.date)}) ${cellLabel(d)}`}
                    onClick={() => setPicked(d.date)}
                  >
                    <span className="mcal-d">{Number(d.date.slice(8))}</span>
                    {d.tax.map(t => (
                      <span key={t.label} className="mcal-tax">
                        {t.label}
                      </span>
                    ))}
                    {d.inSum > 0 && <span className="mcal-in">+{manwon(d.inSum)}</span>}
                    {d.outSum > 0 && <span className="mcal-out">−{manwon(d.outSum)}</span>}
                  </button>
                ) : (
                  <span key={`e${i}`} className="mcal-cell empty" aria-hidden="true" />
                ),
              )}
          </div>
          <p className="acct-sub mcal-legend">+ 입금 예정 · − 지급 예정(노무비 포함) · 날짜를 누르면 아래에 내역이 보입니다</p>
          {pickedDay && <DayBlock day={pickedDay} today={today} always />}
        </>
      ) : busy.length === 0 ? (
        <p className="acct-sub">이 달에 잡힌 입금 · 지급 예정이 없습니다.</p>
      ) : (
        <div className="mcal-list">
          {busy.map(d => (
            <DayBlock key={d.date} day={d} today={today} />
          ))}
        </div>
      )}

      {(all.undatedIn.count > 0 || all.undatedInvoices.count > 0) && (
        <p className="acct-sub">
          날짜가 없어 달력에 못 넣은 것:
          {all.undatedIn.count > 0 && ` 수금 ${all.undatedIn.count}건 ${manwon(all.undatedIn.amount)}`}
          {all.undatedIn.count > 0 && all.undatedInvoices.count > 0 && ' ·'}
          {all.undatedInvoices.count > 0 && ` 이 회사 결제 대장과 안 이어진 미수 계산서 ${all.undatedInvoices.count}건 ${manwon(all.undatedInvoices.amount)}`} — 결제 대장에 수금 예정일을 넣으면 달력에 들어갑니다.
        </p>
      )}
      <p className="acct-sub">세금 기한은 부가세 1 · 4 · 7 · 10월 25일, 원천세 · 4대보험 매달 10일 기준이며 주말이면 다음 평일로 옮겼습니다 (공휴일 · 회사별 신고 주기는 세무 일정 화면에서 확인).</p>
    </section>
  )
}

function cellLabel(d: MoneyDay): string {
  const parts = [...d.tax.map(t => `${t.label} 기한`), d.inSum > 0 ? `입금 예정 ${manwon(d.inSum)}` : '', d.outSum > 0 ? `지급 예정 ${manwon(d.outSum)}` : ''].filter(Boolean)
  return parts.length ? parts.join(', ') : '예정 없음'
}

function DayBlock({ day, today, always }: { day: MoneyDay; today: string; always?: boolean }) {
  const empty = !day.items.length && !day.tax.length
  return (
    <div className={`mcal-day${day.date === today ? ' today' : ''}`}>
      <div className="mcal-day-head">
        <b>
          {shortDate(day.date)} ({weekday(day.date)})
        </b>
        {day.date === today && <span className="acct-tag">오늘</span>}
        {day.tax.map(t => (
          <span key={t.label} className="acct-tag mcal-taxtag" title={t.moved ? `${shortDate(t.moved)} 이 주말이라 옮김` : undefined}>
            {t.label} 기한
          </span>
        ))}
      </div>
      {empty && always && <p className="acct-sub">이 날 잡힌 입금 · 지급 예정이 없습니다.</p>}
      {day.items.map((it, i) => (
        <ItemRow key={`${it.label}${i}`} it={it} />
      ))}
    </div>
  )
}

function ItemRow({ it }: { it: MoneyItem }) {
  return (
    <div className="mcal-item">
      <span className="acct-tag">{it.kind === '입금' ? '입금 예정' : it.kind === '노무비' ? '노무비' : '지급 예정'}</span>
      <span className="mcal-item-what">
        {it.label}
        {it.who && <span className="acct-sub"> · {it.who}</span>}
        {it.note && <span className={it.overdue ? 'acct-neg' : 'acct-sub'}> · {it.note}</span>}
      </span>
      <span className="mcal-item-amt">
        {it.kind === '입금' ? '+' : '−'}
        {manwon(it.amount)}
      </span>
    </div>
  )
}

// 장부 › 세무 · 결산 › 연 결산 · 새해 시작 (2027-01-01 대표 지시 '26년 결산과 27년 새로 시작하게 만들어')
//  한 회사의 한 해를 통째로 읽어 빠진 자료 · 손익 · 연말 잔액 · 남은 일을 보이고, 세무대리인에게 줄 엑셀과 새해 기초 잔액까지 잇는다.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, RefreshCw } from 'lucide-react'
import './YearClose.css'
import { Button, Empty } from './ui'
import { useApp } from '../lib/app'
import { won } from '../lib/date'
import { ACCT_DISCLAIMER } from '../lib/acct'
import { COMPANIES, type CompanyKey } from '../lib/company'
import { downloadWorkbook } from '../lib/acctExport'
import { MONTHS, NEW_YEAR_RULES, carryOver, monthsUntil, yearReport, yearSheets, type YearTodo } from '../lib/acctYear'
import { runSettlement } from '../lib/invoiceSettle'
import type { LedgerEntry, TaxInvoice } from '../lib/types'
import type { AcctData } from './Accounting'

const n = (v: number) => (v < 0 ? `−${Math.abs(v).toLocaleString('ko-KR')}` : v.toLocaleString('ko-KR'))
const WHO: YearTodo['who'][] = ['자료 올리기', '대표 확인', '세무대리인']
const WHO_SUB: Record<YearTodo['who'], string> = {
  '자료 올리기': '올리면 숫자가 저절로 바뀝니다',
  '대표 확인': '무슨 돈인지 정할 것',
  세무대리인: '결산 때 더하거나 정할 것',
}

export default function YearClose({ data, company }: { data: AcctData; company: CompanyKey }) {
  const { api, toast } = useApp()
  const thisYear = Number(data.today.slice(0, 4))
  // 상반기에는 지난해를 마감하는 중
  const [year, setYear] = useState(Number(data.today.slice(5, 7)) <= 6 ? thisYear - 1 : thisYear)
  const [ledger, setLedger] = useState<LedgerEntry[] | null>(null)
  const [invoices, setInvoices] = useState<TaxInvoice[]>(data.invoices)
  const [opening, setOpening] = useState<{ account: string; amount: number }[]>([])
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const [rows, open] = await Promise.all([api.listLedger(`${year}-01-01`, `${year}-12-31`, company), api.listLedgerOpening(year + 1, company).catch(() => [])])
      setLedger(rows)
      setOpening(open)
    } catch {
      setFailed(true)
    }
  }, [api, year, company])
  useEffect(() => {
    setLedger(null)
    void load()
  }, [load])

  const r = useMemo(() => (ledger ? yearReport({ year, company, today: data.today, ledger, invoices, payments: data.payments }) : null), [ledger, year, company, data.today, data.payments, invoices])
  const carry = useMemo(() => (r ? carryOver(r) : []), [r])
  const upto = monthsUntil(year, data.today)

  const act = async (label: string, run: () => Promise<string>) => {
    setBusy(label)
    try {
      toast(await run())
    } catch (x) {
      toast(x instanceof Error ? x.message : '끝내지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }
  const match = () =>
    act('맞추는 중', async () => {
      const x = await runSettlement(api)
      setInvoices(await api.listTaxInvoices())
      return x.changed ? `계산서 ${x.changed}건의 입출금을 새로 맞췄습니다.` : '이미 모두 맞춰져 있습니다.'
    })
  const excel = () =>
    act('엑셀 만드는 중', async () => {
      await downloadWorkbook(`결산준비_${COMPANIES[company].label}_${year}.xlsx`, yearSheets(r!, ACCT_DISCLAIMER, data.today))
      return '결산 준비 자료를 내려받았습니다.'
    })
  const ready = carry.filter(c => c.ready && opening.find(o => o.account === c.account)?.amount !== c.amount)
  const pass = () =>
    act('넘기는 중', async () => {
      for (const c of ready) await api.setLedgerOpening(year + 1, c.account, c.amount, company)
      setOpening(await api.listLedgerOpening(year + 1, company))
      return `${year + 1}년 기초 잔액 ${ready.length}개를 넣었습니다.`
    })

  const nav = (
    <div className="acct-row">
      <Button kind="outline" size="sm" aria-label="앞 해" onClick={() => setYear(year - 1)} disabled={year <= thisYear - 2}><ChevronLeft size={14} /></Button>
      <b className="yc-year">{year}년</b>
      <Button kind="outline" size="sm" aria-label="다음 해" onClick={() => setYear(year + 1)} disabled={year >= thisYear}><ChevronRight size={14} /></Button>
      {r && <span className={`acct-tag ${r.complete ? 'ok' : 'warn'}`}>{r.complete ? '자료 모두 있음' : '자료가 덜 들어옴'}</span>}
      <span className="acct-grow" />
      <Button kind="outline" size="sm" disabled={!r || !!busy} onClick={() => void match()}><RefreshCw size={14} /> 계산서와 통장 다시 맞추기</Button>
      <Button size="sm" disabled={!r || !!busy || !ledger?.length} onClick={() => void excel()}><Download size={14} /> {busy ?? '세무대리인용 엑셀'}</Button>
    </div>
  )
  if (failed) return <div className="acct">{nav}<Empty>장부를 읽지 못했습니다. <Button kind="outline" size="sm" onClick={() => void load()}>다시 시도</Button></Empty></div>
  if (!r) return <div className="acct">{nav}<Empty>한 해 장부를 모으는 중…</Empty></div>

  const kpi = (label: string, value: number, sub: string, cls = '') => (
    <div className={`acct-kpi ${cls}`}>
      <span>{label}</span>
      <b>{n(value)}</b>
      <em>{sub}</em>
    </div>
  )
  return (
    <div className="acct">
      {nav}
      {!r.complete && <p className="acct-note warn">빠진 자료가 있어 아래 숫자는 확정이 아닙니다. 자료를 올리면 다시 계산됩니다.</p>}
      <div className="acct-kpis">
        {kpi('매출', r.revenueTotal, `계산서 ${r.invoices.sales.count}건 · 부가세 뺌`)}
        {kpi('비용', r.expenseTotal, '감가상각 등 넣기 전')}
        {kpi('결산 전 이익', r.profit, '세무조정 전', r.profit < 0 ? 'warn' : 'key')}
        {kpi('통장 잔액', r.cash, '통장마다 마지막 줄')}
        {kpi('받을 돈', r.receivable, '매출 계산서 기준')}
        {kpi('줄 돈', r.payable, '매입 계산서 기준')}
        {kpi('대표에게 나간 돈', r.owner.net, `나감 ${n(r.owner.out)} · 들어옴 ${n(r.owner.in)}`)}
        {kpi(`${r.sister.name}와의 계산서`, r.sister.bill, `나감 ${n(r.sister.out)} · 들어옴 ${n(r.sister.in)}`)}
      </div>

      <div className="yc-todos">
        {WHO.map(w => {
          const list = r.todos.filter(t => t.who === w)
          return (
            <section key={w} className="acct-card" aria-label={w}>
              <header>
                <h3>{w}</h3>
                <span className="acct-sub">{list.length ? WHO_SUB[w] : '남은 것이 없습니다'}</span>
              </header>
              <ul className="yc-list">
                {list.map(t => (
                  <li key={t.key}>
                    <b>{t.title}{t.count ? ` ${t.count}건` : ''}</b>
                    <span>{t.detail}</span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      <section className="acct-card" aria-label="자료 상태">
        <header>
          <h3>통장 · 카드마다 들어온 달</h3>
          <span className="acct-sub">숫자는 그 달 거래 수 · 빈 달은 빨강</span>
        </header>
        <div className="yc-months">
          {r.accounts.map(a => (
            <div key={`${a.method}${a.account}`} className="yc-acct">
              <b>{a.account}</b>
              <div className="yc-cells">
                {MONTHS.map((m, i) => (
                  <span key={m} className={a.months[i] ? 'on' : a.missing.includes(m) ? 'miss' : i < upto ? 'none' : ''} title={`${Number(m)}월 ${a.months[i]}건`}>
                    <i>{Number(m)}</i>
                    {a.months[i] || '-'}
                  </span>
                ))}
              </div>
              <span className="yc-bal">{a.end == null ? `${Number(a.last.slice(5, 7))}월 ${Number(a.last.slice(8))}일까지` : n(a.end)}</span>
            </div>
          ))}
          {!r.accounts.length && <p className="acct-sub">이 해에 들어온 통장 · 카드 거래가 없습니다.</p>}
        </div>
        {r.repeated.length > 0 && <p className="acct-sub">같은 거래가 두 번 들어간 {r.repeated.length}줄({won(r.repeatedSum)})은 위 숫자에서 뺐습니다. 장부에는 그대로 있습니다.</p>}
      </section>

      <section className="acct-card" aria-label="손익">
        <header>
          <h3>계정별 손익</h3>
          <span className="acct-sub">세금계산서와 장부로 만든 초안 · 부가세 뺌</span>
        </header>
        <div className="yc-pl">
          {([['수익', r.revenue, r.revenueTotal], ['비용', r.expense, r.expenseTotal]] as const).map(([label, rows, total]) => (
            <table key={label} className="acct-table">
              <thead><tr><th>{label}</th><th className="acct-num">금액</th></tr></thead>
              <tbody>{rows.map(x => <tr key={x.account}><td className="acct-wrap">{x.account}</td><td className="acct-num">{n(x.amount)}</td></tr>)}</tbody>
              <tfoot><tr><td>합계</td><td className="acct-num">{n(total)}</td></tr></tfoot>
            </table>
          ))}
        </div>
      </section>

      <section className="acct-card" aria-label="새해 시작">
        <header>
          <h3>{year + 1}년 새 장부 시작</h3>
          <span className="acct-sub">연말 잔액을 새해 기초 잔액으로 넘깁니다</span>
          <span className="acct-grow" />
          <Button size="sm" disabled={!ready.length || !!busy} onClick={() => void pass()}>{year + 1}년 기초 잔액 넣기{ready.length ? ` (${ready.length})` : ''}</Button>
        </header>
        <ul className="yc-list yc-carry">
          {carry.map(c => {
            const has = opening.find(o => o.account === c.account)
            return (
              <li key={c.account}>
                <b>{c.account}</b>
                <span>{has ? `넣음 · ${n(has.amount)}` : c.why}</span>
                <b className="acct-num">{n(c.amount)}</b>
              </li>
            )
          })}
          {!carry.length && <li><span>잔액이 적힌 통장 거래가 없습니다.</span></li>}
        </ul>
        {NEW_YEAR_RULES[year + 1] && (
          <>
            <h3>{year + 1}년부터 달라진 것</h3>
            <ul className="yc-list">
              {NEW_YEAR_RULES[year + 1].map(x => (
                <li key={x.title}>
                  <b>{x.title} <span className={`acct-tag ${x.sure ? 'ok' : 'mid'}`}>{x.sure ? '확정' : '예정'}</span></b>
                  <span>{x.detail}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}

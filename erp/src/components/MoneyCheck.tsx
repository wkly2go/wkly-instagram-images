// 금액 자동 대조 화면 (2026-12-31) — 계약 금액 아래 한 줄 · 재무 칸 맨 위 한 줄 · 결제 대장 점검의 '금액 확인 필요'. 규칙은 lib/moneyCheck.ts
//  창을 띄우거나 저장을 막지 않는다. 계약 금액은 사람이 단추를 누를 때만 바뀐다
import { useAction, useApp, useAsync } from '../lib/app'
import { COMPANIES } from '../lib/company'
import { manwon, toDateKey } from '../lib/date'
import type { projectMoney } from '../lib/finance'
import { inflowOf, moneyCheckList, moneyFindings, quoteSum, type MoneyFinding } from '../lib/moneyCheck'
import { Link } from '../lib/router'
import { submitItems, versionGroups, type DocVersion } from '../lib/submitDocs'
import type { FinanceLog, Payment, Project, ProjectFinance, TaxInvoice } from '../lib/types'
import { Badge } from './ui'
import './MoneyCheck.css'

const URGENT = ['ten', 'vat', 'over']
const day = (at: string) => toDateKey(at).slice(5).replace('-', '.')

function FixButton({ project, f }: { project: Pick<Project, 'id' | 'name'>; f: MoneyFinding }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  if (!f.fix) return null
  const { amount, label } = f.fix
  return (
    <button type="button" className="btn btn-outline btn-sm" disabled={busy} title={`${project.name} 계약 금액을 ${manwon(amount)} (부가세 별도)으로 바꿉니다`}
      onClick={() => void run(() => api.saveFinance({ project_id: project.id, contract_amount: amount }), `계약 금액을 ${manwon(amount)}으로 바꿨습니다.`)}>
      {label}
    </button>
  )
}

/** 계약 금액 바로 아래: 다른 것이 있을 때만 한 줄 + 언제 누가 바꿨는지 */
export function MoneyNote({ project, finance, payments }: { project: Project; finance: ProjectFinance | undefined; payments: Payment[] }) {
  const { api, version, profileName } = useApp()
  const { data } = useAsync(
    async () => {
      const [quotes, log] = await Promise.all([api.listProjectDocuments(project.id).catch(() => [] as DocVersion[]), api.listFinanceLog(project.id).catch(() => [] as FinanceLog[])])
      return { quotes, log }
    },
    [project.id, version],
    { quotes: [] as DocVersion[], log: [] as FinanceLog[] },
  )
  const list = moneyFindings({ project, contract: finance?.contract_amount, payments, quotes: data.quotes })
  const line = (l: FinanceLog) => (
    <>
      <span>{day(l.changed_at)} {l.changed_by ? profileName(l.changed_by) : '자동'}</span>
      <span>· {l.old_amount == null ? '없음' : manwon(l.old_amount) || '0'} → {l.new_amount == null ? '없음' : manwon(l.new_amount) || '0'}</span>
    </>
  )
  if (!list.length && !data.log.length) return null
  return (
    <div className="mc-note">
      {list.map(f => (
        <div key={f.label} className="mc-line">
          {f.severity === 'none' ? <span className="mc-sub">{f.why}</span> : <Badge tone="yellow">{URGENT.includes(f.severity) ? '확인 필요' : '검토'}</Badge>}
          {f.contract != null && <span className="mc-amt">계약 <b>{manwon(f.contract)}</b></span>}
          <span className="mc-amt">{f.label} <b>{manwon(f.other)}</b></span>
          {f.severity !== 'none' && <span className="mc-sub">{f.why}</span>}
          <FixButton project={project} f={f} />
        </div>
      ))}
      {data.log.length > 1 ? (
        <details className="mc-log">
          <summary title="앞서 바꾼 기록 보기"><span className="mc-sub">계약 변경</span>{line(data.log[0])}</summary>
          {data.log.slice(1).map(l => <div key={l.changed_at} className="mc-old">{line(l)}</div>)}
        </details>
      ) : data.log.length === 1 && <div className="mc-log"><span className="mc-sub">계약 변경</span>{line(data.log[0])}</div>}
    </div>
  )
}

/** 재무 칸 맨 위 한 줄: 제안 → 견적 → 계약 → 받은 돈 (모르는 것은 0 이 아니라 '확인 안 됨') */
export function MoneySteps({ project, money, payments }: { project: Project; money: ReturnType<typeof projectMoney>; payments: Payment[] }) {
  const { api, version } = useApp()
  const { data } = useAsync(
    async () => {
      const [files, quotes] = await Promise.all([api.listDriveIndex(project.id).catch(() => []), api.listProjectDocuments(project.id).catch(() => [] as DocVersion[])])
      // 제안 = 드라이브에 있는 제안서 · 디자인 시안 가운데 가장 최근 것
      const items = submitItems(files, [], [])
      const last = [...items['입찰제안서'], ...items['디자인 시안']].flatMap(x => x.at ?? []).sort().pop()
      return { proposal: last ? day(last) : null, quotes }
    },
    [project.id, version],
    { proposal: null as string | null, quotes: [] as DocVersion[] },
  )
  const fixed = quoteSum(data.quotes)
  const last = versionGroups(data.quotes, '견적서').map(g => g.latest).find(q => q.status !== '폐기' && q.amount_supply != null)
  const steps: [string, string | null, string?][] = [
    ['제안', data.proposal],
    ['견적', fixed != null ? manwon(fixed) : last ? manwon(last.amount_supply) || '0' : null, fixed != null ? '확정' : last?.status],
    ['계약', money.contract != null ? manwon(money.contract) || '0' : null],
    ['받은 돈', inflowOf(payments).length ? manwon(money.received) || '0' : null, money.collectRate != null && inflowOf(payments).length ? `${Math.round(money.collectRate)}%` : undefined],
  ]
  if (steps.every(s => s[1] == null)) return null
  return (
    <ol className="mc-steps" aria-label="제안부터 받은 돈까지 (부가세 별도)" title="금액은 부가세 별도입니다">
      {steps.map(([name, value, sub]) => (
        <li key={name}>
          <span className="mc-sub">{name}</span>
          {value != null ? <b>{value}</b> : <span className="mc-sub">확인 안 됨</span>}
          {sub && <span className="mc-sub">{sub}</span>}
        </li>
      ))}
    </ol>
  )
}

/** 결제 대장 › 점검 맨 위: 계약 금액이 다른 자료와 다른 프로젝트 (관리자 · 회사마다 따로) */
export function MoneyCheckList({ projects, data }: { projects: Project[]; data: { payments: Payment[]; finances: ProjectFinance[] } }) {
  const { api, version } = useApp()
  const { data: more, loading } = useAsync(
    async () => {
      const [quotes, invoices] = await Promise.all([api.listConfirmedQuotes().catch(() => [] as DocVersion[]), api.listTaxInvoices().catch(() => [] as TaxInvoice[])])
      return { quotes, invoices }
    },
    [version],
    { quotes: [] as DocVersion[], invoices: [] as TaxInvoice[] },
  )
  const groups = moneyCheckList(projects, { ...data, ...more })
  if (loading || !groups.length) return null
  return (
    <section className="section mc-list" aria-label="금액 확인 필요">
      <div className="section-h">
        <span className="t-bodyb">금액 확인 필요</span>
        <Badge tone="outline">{groups.reduce((n, g) => n + g.rows.length, 0)}건</Badge>
        <span className="cap">계약 금액을 회차 · 확정 견적 · 받은 돈 · 세금계산서와 견준 것 · 부가세 별도</span>
      </div>
      {groups.map(g => (
        <div key={g.company ?? 'none'} className="mc-group" role="table" aria-label={g.company ? COMPANIES[g.company].label : '회사 미정'}>
          <div className="mc-row mc-head" role="row">
            <span role="columnheader">{g.company ? COMPANIES[g.company].label : '회사 미정'} {g.rows.length}건</span>
            <span role="columnheader" className="num">계약</span>
            <span role="columnheader" className="num">견준 금액</span>
            <span role="columnheader">확인할 것</span>
          </div>
          {g.rows.flatMap(r =>
            r.findings.map((f, i) => (
              <div key={`${r.project.id}${f.label}`} className={`mc-row${i ? ' more' : ''}`} role="row">
                <span role="cell" className="mc-name">{!i && <Link to={`/projects?id=${r.project.id}`}>{r.project.name}</Link>}</span>
                <span role="cell" className="num" data-label="계약">{manwon(f.contract)}</span>
                <span role="cell" className="num" data-label={f.label}><em>{f.label}</em>{manwon(f.other)}</span>
                <span role="cell" className="mc-do">
                  <Badge tone="yellow">{URGENT.includes(f.severity) ? '확인 필요' : '검토'}</Badge>
                  <span>{f.why}</span>
                  <FixButton project={r.project} f={f} />
                </span>
              </div>
            )),
          )}
        </div>
      ))}
    </section>
  )
}

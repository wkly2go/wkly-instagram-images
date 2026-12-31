import { isOpsProject } from '../lib/monthlyPay'
import { commaInput } from '../lib/moneyInput'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { manwon, todayKey } from '../lib/date'
import { projectMoney } from '../lib/finance'
import { Link } from '../lib/router'
import type { BudgetLine, Client, Payment, Project, ProjectFinance } from '../lib/types'
import { Meter } from './charts'
import { PaymentForm, parseMoney } from './PaymentForm'
import { MoneyNote, MoneySteps } from './MoneyCheck'
import { ProjectDocs } from './ProjectDocs'
import { VendorSheet } from './VendorSheet'
import { Help } from './ui'

// 예산 대비 실적 표 — 재무 칸 아래에서 따로 불러옴
const BudgetActualTable = lazy(() => import('./BudgetActual').then(m => ({ default: m.BudgetActualTable })))

interface Data {
  finance: ProjectFinance | undefined
  payments: Payment[]
  all: Payment[]
  lines: BudgetLine[]
}

/** 프로젝트 상세의 재무 칸: 결제 대장을 원자료로 쓰고 여기서는 간단한 그림만 (대표 지시 2026-10-31
 *  "결제 대장을 로데이터로 사용하고 대시보드에서 간단히 시각화된 자료만 보이게") — 입력 · 수정은 결제 대장(한 줄 대장)에서 */
export function FinancePanel({ project, clients, projects, viz, part }: { project: Project; clients: Client[]; projects: Project[]; viz?: ReactNode; part?: 'viz' | 'ledger' }) {
  const { api, version } = useApp()
  const today = todayKey()
  // 결제 대장을 프로젝트 화면 안에 바로 (대표 지시 2026-10-31 "결제 대장은 메인 화면으로 이동")
  const [form, setForm] = useState<Payment | null>(null)
  const { data } = useAsync<Data>(
    async () => {
      const [finances, all, lines] = await Promise.all([api.listFinances(), api.listPayments(), api.listBudgetLines(project.id)])
      return { finance: finances.find(f => f.project_id === project.id), all, payments: all.filter(p => p.project_id === project.id), lines }
    },
    [project.id, version],
    { finance: undefined, payments: [], all: [], lines: [] },
  )
  const m = projectMoney(data.finance, data.payments, data.lines, today)
  const ledger = `/projects?view=payments&project=${project.id}`
  const spent = m.paid + m.payable

  const vizBox = (
    <section className="section fin-viz" aria-label="재무">
      <div className="section-h">
        <span className="t-bodyb">재무</span>

        <Link to={ledger} className="t-cap" title="이 현장 결제 대장만 크게 보기 (이번 주 지급 · 점검 · 업체별 묶음)">
          크게 보기 ›
        </Link>
      </div>
      <MoneySteps project={project} money={m} payments={data.payments} />
      {data.payments.length === 0 && m.contract == null ? (
        <span className="t-cap">아래 결제 대장에 계약 금액과 결제를 한 줄씩 적으면 여기에 그림으로 나옵니다.</span>
      ) : (
        <>
          <div className="fin-tiles">
            <Tile label="계약" value={m.contract != null ? manwon(m.contract) : '–'} sub={m.target != null ? `목표 마진 ${m.target}%` : undefined} />
            <Tile label="수금" value={manwon(m.received) || '0'} sub={m.collectRate != null ? `${Math.round(m.collectRate)}% · 남은 ${manwon(Math.max(0, (m.contract ?? 0) - m.received)) || '0'}` : `미수 ${manwon(m.receivable) || '0'}`} rate={m.collectRate} />
            {/* 지급 · 미결제 분리 (대표 지시 2026-11-06 "미결제는 지급과 별도로 구분") · 지급 = 완료된 매입 */}
            <Tile label="지급 (완료)" value={manwon(m.paid) || '0'} sub={`매입 총액 ${manwon(spent + m.estimate) || '0'}${m.estimate ? ` · 예상 ${manwon(m.estimate)} 포함` : ''}`} rate={spent ? (m.paid / spent) * 100 : null} />
            <Tile label="미결제" value={manwon(m.payable) || '0'} sub={m.payable ? '아직 지급 안 한 매입' : '남은 지급 없음'} tone={m.payable ? 'red' : undefined} />
            {/* 예상 마진 = 매출 계약(공급가) − 매입 총액(공급가 · 완료 + 미결제 + 예상 비용) */}
            <Tile
              label="예상 마진"
              value={m.margin != null ? manwon(m.margin) : '–'}
              sub={m.marginRate != null ? `${Math.round(m.marginRate)}% · 계약 ${manwon(m.contract ?? 0)} − 매입 ${manwon(m.cost) || '0'}(VAT 별도)` : '계약을 넣으면 계산'}
              tone={m.marginRate != null && m.target != null && m.marginRate < m.target ? 'red' : undefined}
            />
          </div>
          {/* 세분화 (대표 지시 2026-10-31 "재무 항목을 더 세분화하고 시각화") */}
          {/* 연체 · 7일 안 입출금 · 계산서 · 부가세 · 업체 수는 입출금 알람으로 옮김 (대표 지시 2026-10-31) */}
        </>
      )}
      {(data.lines.length > 0 || data.payments.some(p => p.direction === '지급')) && (
        <Suspense fallback={null}>
          <BudgetActualTable lines={data.lines} payments={data.payments} />
        </Suspense>
      )}
      {viz}
    </section>
  )
  // 결제 대장 (대표 지시 2026-10-31 배치: 개요 · 알람 → 재무 시각화 → 일정 → 업무일지 · 할 일 → 결제 대장 → 자재 입출고 → 현장 작업일지)
  const ledgerBox = (
    <section className="section" aria-label="협력업체 관리">
      <div className="section-h">
        <span className="t-bodyb">협력업체 관리</span>
        <Help text="업체 한 곳이 한 줄입니다. 줄을 누르면 아래로 입력 칸이 펼쳐지고, 칸에서 나가면 바로 저장됩니다. 결제일을 넣으면 그 단계는 완료, 금액을 지우면 그 단계는 취소로 남습니다. 업체명을 누르면 오른쪽 칸에 업체 상세가 열립니다." />
        <Link to={ledger} className="t-cap">
          결제 건별 보기 ›
        </Link>
      </div>
      <ContractGoal project={project} finance={data.finance} payments={data.payments} />
      <VendorSheet client={clients.find(c => c.id === project.client_id) ?? null} monthly={isOpsProject(project.code)} projectId={project.id} payments={data.payments} all={data.all} lines={data.lines} finance={data.finance} onOpen={p => setForm(p)} />
      {form && <PaymentForm key={form.id} payment={form} preset={{ project_id: project.id }} projects={projects} clients={clients} payments={data.all} lines={data.lines} lockProject onClose={() => setForm(null)} />}
    </section>
  )
  if (part === 'viz') return vizBox
  if (part === 'ledger') return ledgerBox
  return (
    <>
      {vizBox}
      {ledgerBox}
    </>
  )
}

function Tile({ label, value, sub, rate, tone }: { label: string; value: string; sub?: string; rate?: number | null; tone?: 'red' }) {
  return (
    <div className="fin-tile">
      <span className="t-cap">{label}</span>
      <b className={`fin-num ${tone === 'red' ? 't-red' : ''}`}>{value}</b>
      {rate != null && <Meter value={Math.min(100, Math.max(0, rate))} label={`${label} 비율`} />}
      {sub && <span className="t-cap">{sub}</span>}
    </div>
  )
}

/** 결제 대장 맨 위 '계약 · 목표' 줄 (대표 지시 2026-10-31 "계약 목표는 결제 대장의 상세 항목에 포함")
 *  매출 계약은 부가세 별도(공급가)로 적고 그대로 저장 (대표 지시 2026-11-02) · 목표 마진 % · 메모. 칸에서 나가면 저장 */
export function ContractGoal({ project, finance, payments }: { project: Project; finance: ProjectFinance | undefined; payments: Payment[] }) {
  const { api } = useApp()
  const { run } = useAction()
  // 바뀐 칸만 보냄 — 나머지 칸을 같이 보내면 그 사이 다른 사람이 고친 값을 예전 값으로 되돌림 (2026-12-31)
  const save = (patch: Partial<Pick<ProjectFinance, 'contract_amount' | 'target_margin' | 'memo'>>) => {
    if (Object.entries(patch).every(([k, v]) => (finance?.[k as keyof typeof patch] ?? null) === v)) return
    void run(() => api.saveFinance({ project_id: project.id, ...patch }), '계약 · 목표를 저장했습니다.')
  }
  const supply = finance?.contract_amount ?? null
  // 입력하는 대로 바로 계산 (저장 전에도) · 마진율이 비어 있으면 기본 30% 로 보여 줌 (2026-11-19 '목표 마진 금액 노출해')
  const [typedSupply, setTypedSupply] = useState<string | null>(null)
  const [typedMargin, setTypedMargin] = useState<string | null>(null)
  const liveSupply = typedSupply != null ? (typedSupply.trim() ? Math.max(0, parseMoney(typedSupply)) : null) : supply
  const typedRate = typedMargin != null && typedMargin.trim() !== '' ? Number(typedMargin) : null
  const savedRate = typedMargin != null && typedMargin.trim() === '' ? null : finance?.target_margin ?? null
  const rate = typedRate != null && isFinite(typedRate) ? typedRate : savedRate
  const usedRate = rate ?? 30
  return (
    <div className="contract-goal" key={finance?.updated_at ?? 'none'}>
      <label>
        <span>매출 계약 (VAT 별도)</span>
        <input
          className="ps-in num"
          inputMode="numeric"
          onInput={commaInput}
          defaultValue={supply != null ? supply.toLocaleString('ko-KR') : ''}
          placeholder="예) 45,000,000"
          onChange={e => setTypedSupply(e.target.value)}
          onBlur={e => {
            const t = e.target.value.trim()
            const n = t ? Math.max(0, parseMoney(t)) : null
            save({ contract_amount: n })
          }}
          onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="매출 계약 금액 (VAT 별도)"
        />
      </label>
      <span className="t-cap">VAT 포함 {liveSupply != null ? Math.round(liveSupply * 1.1).toLocaleString('ko-KR') : '–'}</span>
      <label>
        <span>목표 마진</span>
        <input
          className="ps-in num w-s"
          inputMode="decimal"
          defaultValue={finance?.target_margin ?? ''}
          placeholder="30"
          onChange={e => setTypedMargin(e.target.value)}
          onBlur={e => {
            const t = e.target.value.trim()
            const v = t === '' ? null : Number(t)
            if (v != null && (!isFinite(v) || v < -100 || v > 100)) return
            save({ target_margin: v })
          }}
          onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="목표 마진율 (%)"
        />
        <span>%</span>
      </label>
      {/* 목표 마진 금액 (대표 지시 2026-11-19 '목표마진을 금액으로도 계산해서 노출') — 계약(VAT 별도) × 마진율 · 남는 예산 */}
      <span className="goal-margin-amt tx-key">
        {liveSupply
          ? `마진 ${Math.round((liveSupply * usedRate) / 100).toLocaleString('ko-KR')}${rate == null ? ' (기본 30%)' : ''} · 쓸 수 있는 비용 ${Math.round(liveSupply - (liveSupply * usedRate) / 100).toLocaleString('ko-KR')}`
          : '마진 금액은 매출 계약을 넣으면 계산됩니다'}
      </span>
      <label className="grow">
        <span>메모</span>
        <input className="ps-in" defaultValue={finance?.memo ?? ''} onBlur={e => save({ memo: e.target.value.trim() || null })} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="계약 메모" />
      </label>
      <MoneyNote project={project} finance={finance} payments={payments} />
      <ProjectDocs projectId={project.id} />
    </div>
  )
}



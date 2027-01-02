import { AdminFigmaKey } from '../components/AdminFigmaKey'
import { AdminNaverMail } from '../components/AdminNaverMail'
import { AdminConsole } from '../components/AdminConsole'
import { OwnerChecklist } from '../components/OwnerChecklist'
import { UsageChecksCard } from '../components/UsageChecksCard'
import { AdminAutomation } from '../components/AdminAutomation'
import { AdminMenuFold } from '../components/AdminMenuFold'
import { useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { EXPORT_TABLES, type ExportTable } from '../lib/api'
import { downloadText, toCsv } from '../lib/csv'
import { relativeLabel, shortDate, timeLabel, toDateKey, todayKey } from '../lib/date'
import { Link } from '../lib/router'
import { AGENT_SCOPES, APPROVAL_KINDS, type AdminOverview, type AdminReport, type AgentScope, type AgentToken, type ApprovalSummary, type ApprovalKind, type ApprovalRoute, type ResearchSummary } from '../lib/types'
import { Meter } from '../components/charts'
import { ReportBody } from '../components/Reports'
import { Shell } from '../components/Shell'
import { Badge, Button, Empty, Field, Modal } from '../components/ui'
import { ask } from '../components/Ask'
import { CapabilityBoard } from '../components/CapabilityBoard'
import './Admin.css'

export const SCOPE_LABEL: Record<AgentScope, string> = { read: '현황 조회', task: '할 일', daily_report: '일일 보고', notify: '알림', research: '리서치', contact: '브랜드 담당자', finance: '재무 요약(합계만)' }
// 서버 요금제 한도 (2026-11-19 · Supabase Pro · 가장 작은 컴퓨트). 요금제를 바꾸면 여기만 고칠 것
const GB = 1024 * 1024 * 1024
const PLAN = { name: 'Supabase Pro', db: 8 * GB, storage: 100 * GB, backup: '매일 자동 백업 (7일 보관)' }
const size = (b: number) => (b >= GB ? `${Number((b / GB).toFixed(2))}GB` : `${(b / 1024 / 1024).toFixed(1)}MB`)
const BACKUP_KEY = 'wkly-erp-last-backup'

interface Data {
  overview: AdminOverview | null
  routes: ApprovalRoute[]
  tokens: AgentToken[]
  approvals: ApprovalSummary[]
  research: ResearchSummary[]
}

export default function Admin() {
  const { api, me, version } = useApp()
  const { data, error } = useAsync<Data>(
    async () => {
      if (me.role !== 'admin') return { overview: null, routes: [], tokens: [], approvals: [], research: [] }
      const [overview, routes, tokens, approvals, research] = await Promise.all([
        api.adminOverview().catch(() => null),
        api.listApprovalRoutes().catch(() => []),
        api.listAgentTokens().catch(() => []),
        api.listApprovals(),
        api.listResearch().catch(() => []),
      ])
      return { overview, routes, tokens, approvals, research }
    },
    [version, me.role],
    { overview: null, routes: [], tokens: [], approvals: [], research: [] },
  )
  if (me.role !== 'admin') {
    return (
      <Shell active="admin">
        <Empty>관리자만 볼 수 있습니다.</Empty>
      </Shell>
    )
  }
  let lastBackup: string | null = null
  try {
    lastBackup = localStorage.getItem(BACKUP_KEY)
  } catch {
    lastBackup = null
  }
  return (
    <Shell active="admin">
      <div className="row">
        <h2 className="t-title">관리자</h2>
        <Badge tone="blue">관리자만 보임</Badge>
        <span className="grow" />
        <span className="t-cap">{lastBackup ? `마지막 백업 ${shortDate(lastBackup)}` : '백업 기록 없음'}</span>
      </div>
      {error && <div className="err">{error}</div>}
      <OwnerChecklist />
      <UsageChecksCard />
      <AdminConsole />
      <AdminFigmaKey />
      <AdminNaverMail />
      <AdminReports />
      <CapabilityBoard />
      <SystemStatus overview={data.overview} />
      <AdminAutomation />
      <AdminMenuFold />
      <PmAgent tokens={data.tokens} approvals={data.approvals} />
      <section className="section">
        <div className="section-h">
          <span className="t-bodyb">팀원 · 휴가 · 근태 · 인턴</span>
          <span className="cap">인사관리로 옮겼습니다</span>
          <span className="grow" />
          <Link to="/hr" className="btn btn-outline btn-sm">인사관리 열기</Link>
        </div>
      </section>
      <Routes routes={data.routes} />
      <AgentKeys tokens={data.tokens} />
      <Backup />
      <Activity approvals={data.approvals} research={data.research} />
    </Shell>
  )
}

function SystemStatus({ overview }: { overview: AdminOverview | null }) {
  const t = overview?.tables ?? {}
  const pct = (v: number, max: number) => (max > 0 ? (v / max) * 100 : 0)
  const db = overview?.db_size_bytes ?? 0
  const files = overview?.storage_bytes
  const conn = overview?.connections
  const maxConn = overview?.max_connections ?? 0
  const meters: { label: string; value: string; max: string; used: number; sub: string }[] = overview
    ? [
        { label: 'DB 사용량', value: size(db), max: size(PLAN.db), used: pct(db, PLAN.db), sub: '표 · 기록 전체. 넘으면 디스크가 자동으로 늘고 요금이 붙습니다.' },
        ...(files === undefined ? [] : [{ label: '파일 저장공간', value: size(files), max: size(PLAN.storage), used: pct(files, PLAN.storage), sub: '사진 · 첨부 · 미리보기 (드라이브 파일은 따로)' }]),
        ...(conn === undefined || !maxConn ? [] : [{ label: 'DB 연결', value: `${conn}개`, max: `${maxConn}개`, used: pct(conn, maxConn), sub: '동시에 열린 연결. 80%를 넘으면 느려질 수 있습니다.' }]),
      ]
    : []
  const groups: [string, [string, string][]][] = [
    ['업무', [['projects', '프로젝트'], ['tasks', '할 일'], ['work_logs', '업무 일지'], ['chat_messages', '채팅'], ['approvals', '결재'], ['notifications', '알림']]],
    ['거래 · 영업', [['clients', '거래처'], ['contacts', '연락처'], ['payments', '결제'], ['sales_prospects', '영업 대상'], ['sales_interviews', '서면 인터뷰'], ['web_inquiries', '웹 문의']]],
    ['자료', [['research_items', '리서치'], ['mail_index', '메일 색인'], ['drive_index', '드라이브 색인'], ['price_refs', '물가 기준'], ['g2b_items', '나라장터 자재']]],
  ]
  return (
    <section className="section">
      <div className="section-h">
        <span className="t-bodyb">시스템 현황</span>
        <span className="cap">{PLAN.name} · {PLAN.backup}</span>
      </div>
      {!overview ? (
        <div className="note">현황을 불러오지 못했습니다. 잠시 뒤 화면을 새로고침해 주세요.</div>
      ) : (
        <>
          <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {meters.map(m => (
              <div className="kpi" key={m.label}>
                <span className="t-cap">{m.label}</span>
                <span className="row" style={{ gap: 6, alignItems: 'baseline' }}>
                  <span className="v">{m.value}</span>
                  <span className="t-cap">/ {m.max} · {m.used < 0.1 && m.used > 0 ? '0.1% 미만' : `${m.used.toFixed(1)}%`}</span>
                </span>
                <Meter value={Math.max(m.used, 0.5)} red={m.used > 80} label={m.label} />
                <span className="sub">{m.sub}</span>
              </div>
            ))}
          </div>
          <div className="kpi" style={{ marginTop: 10 }}>
            <span className="t-cap">데이터 수 · 활성 팀원 {overview.active_members} · 갱신 {timeLabel(overview.generated_at)}</span>
            {groups.map(([g, items]) => (
              <span key={g} className="row wrap" style={{ gap: '2px 12px' }}>
                <span className="t-cap" style={{ minWidth: 72 }}>{g}</span>
                {items.filter(([k]) => t[k] !== undefined).map(([k, label]) => (
                  <span key={k} className="t-cap">
                    {label} <b className="t-meta t-blue">{(t[k] ?? 0).toLocaleString('ko-KR')}</b>
                  </span>
                ))}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function Routes({ routes }: { routes: ApprovalRoute[] }) {
  const { api, profiles } = useApp()
  const { busy, run } = useAction()
  const active = profiles.filter(p => p.active && !p.is_agent)
  const kinds = APPROVAL_KINDS.filter(k => k !== '기타')
  return (
    <section className="section">
      <div className="section-h">
        <span className="t-bodyb">승인 담당 설정</span>
        <span className="cap">요청할 때 승인자가 자동으로 지정됩니다 (비우면 관리자 누구나)</span>
      </div>
      <div className="row wrap" style={{ gap: 8 }}>
        {kinds.map(k => {
          const r = routes.find(x => x.kind === k)
          return (
            <label key={k} className="row" style={{ gap: 6, border: '1px solid var(--line)', padding: '3px 8px', borderRadius: 6, background: 'var(--white)' }}>
              <Badge>{k}</Badge>
              <span className="t-blue">→</span>
              <select className="select" style={{ padding: '2px 4px', fontSize: 'var(--fs-cap)', width: 'auto', border: 0, fontWeight: 700 }} value={r?.approver_id ?? ''} disabled={busy} onChange={e => run(() => api.saveApprovalRoute(k as ApprovalKind, e.target.value || null), `${k} 승인 담당을 바꿨습니다.`)} aria-label={`${k} 승인 담당`}>
                <option value="">관리자 누구나</option>
                {active.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.title ? ` (${p.title})` : ''}
                  </option>
                ))}
              </select>
            </label>
          )
        })}
      </div>
    </section>
  )
}

function AgentKeys({ tokens }: { tokens: AgentToken[] }) {
  const { api, profileName } = useApp()
  const { busy, run } = useAction()
  const [creating, setCreating] = useState(false)
  const live = tokens.filter(t => !t.revoked_at)
  return (
    <section className="section">
      <div className="section-h">
        <span className="t-bodyb">AI 에이전트 연결 키</span>
        <span className="cap">키는 만들 때 한 번만 보여요</span>
      </div>
      {live.length === 0 ? (
        <Empty>연결된 에이전트가 없습니다.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>이름</th>
                <th>팀원</th>
                <th>할 수 있는 일</th>
                <th>마지막 사용</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {live.map(t => (
                <tr key={t.id}>
                  <td className="strong nowrap">
                    {t.name} <span className="t-meta">…{t.token_hint}</span>
                  </td>
                  <td className="nowrap">{t.profile_id ? `🤖 ${profileName(t.profile_id)}` : '–'}</td>
                  <td>{t.scopes.map(s => SCOPE_LABEL[s] ?? s).join(' · ')}</td>
                  <td className="nowrap">{t.last_used_at ? relativeLabel(t.last_used_at) : '사용 전'}</td>
                  <td>
                    <Button kind="ghost" size="sm" disabled={busy} onClick={async () => (await ask(`'${t.name}' 키를 끊을까요? 이 키를 쓰는 에이전트는 더 이상 기록할 수 없습니다.`)) && run(() => api.revokeAgentToken(t.id), '키를 끊었습니다.')}>
                      끊기
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="row wrap">
        <Button kind="yellow" onClick={() => setCreating(true)}>
          새 키 만들기
        </Button>
        <span className="t-cap">
          연동 방법: <Link to="/library?tab=agents">자료실 › 에이전트 연결 안내</Link>
        </span>
      </div>
      {creating && <NewKey onClose={() => setCreating(false)} />}
    </section>
  )
}

function NewKey({ onClose }: { onClose: () => void }) {
  const { api, profiles } = useApp()
  const { busy, run } = useAction()
  const agents = profiles.filter(p => p.active && p.is_agent)
  const [name, setName] = useState('')
  const [profileId, setProfileId] = useState(agents[0]?.id ?? '')
  const [scopes, setScopes] = useState<AgentScope[]>(['read', 'research', 'contact', 'task', 'daily_report'])
  const [token, setToken] = useState<string | null>(null)
  const create = async () => {
    let raw = ''
    if (await run(async () => {
      raw = await api.createAgentToken(name.trim(), scopes, profileId || null)
    }, '키를 만들었습니다.'))
      setToken(raw)
  }
  return (
    <Modal
      title={token ? '키가 만들어졌어요' : '에이전트 연결 키 만들기'}
      onClose={onClose}
      actions={
        token ? (
          <Button onClick={onClose}>닫기</Button>
        ) : (
          <>
            <Button kind="ghost" onClick={onClose}>
              취소
            </Button>
            <Button onClick={create} disabled={busy || !name.trim() || !scopes.length}>
              만들기
            </Button>
          </>
        )
      }
    >
      {token ? (
        <TokenReveal token={token} />
      ) : (
        <div className="form-grid">
          <Field label="이름" className="full">
            <input className="input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="예) WKLY 총괄 · 팝업스케줄 리서치" />
          </Field>
          <Field label="연결할 AI 팀원" className="full">
            <select className="select" value={profileId} onChange={e => setProfileId(e.target.value)}>
              <option value="">연결 안 함 (리서치만 하는 에이전트)</option>
              {agents.map(p => (
                <option key={p.id} value={p.id}>
                  🤖 {p.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="full col gap-6">
            <span className="t-smallb">할 수 있는 일</span>
            <div className="row wrap" style={{ gap: 10 }}>
              {AGENT_SCOPES.map(s => (
                <label key={s} className="row t-cap" style={{ gap: 4 }}>
                  <input type="checkbox" checked={scopes.includes(s)} onChange={e => setScopes(e.target.checked ? [...scopes, s] : scopes.filter(x => x !== s))} />
                  {SCOPE_LABEL[s]}
                </label>
              ))}
            </div>
            {(scopes.includes('daily_report') || scopes.includes('task')) && !profileId && <span className="t-cap t-red">일일 보고·할 일 배정은 AI 팀원과 연결해야 이름으로 남습니다.</span>}
          </div>
        </div>
      )}
    </Modal>
  )
}

/** 한 번만 보이는 키 + 에이전트 쪽 설정값 */
function TokenReveal({ token }: { token: string }) {
  const { api, toast } = useApp()
  const url = api.mode === 'supabase' ? (import.meta.env.VITE_SUPABASE_URL as string) : 'https://<프로젝트>.supabase.co'
  const anon = api.mode === 'supabase' ? (import.meta.env.VITE_SUPABASE_ANON_KEY as string) : '<Supabase 공개 키>'
  const host = url.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(`${what} 복사했습니다.`)
    } catch {
      toast('복사하지 못했습니다. 직접 선택해 복사하세요.')
    }
  }
  const rows: [string, string, boolean][] = [
    ['WKLY_ERP_AGENT_TOKEN', token, true],
    ['WKLY_ERP_URL', url, false],
    ['WKLY_ERP_ANON_KEY', anon, false],
  ]
  // Claude 환경 설정의 '환경 변수' 칸에 그대로 붙여 넣는 세 줄 (.env 형식)
  const envBlock = `WKLY_ERP_URL=${url}\nWKLY_ERP_ANON_KEY=${anon}\nWKLY_ERP_AGENT_TOKEN=${token}`
  return (
    <div className="col gap-10">
      <div className="note warn">이 화면을 닫으면 키를 다시 볼 수 없습니다. 지금 복사해서 에이전트 실행 환경의 비밀값에만 넣으세요. 채팅·메일·문서에 붙여 넣지 마세요.</div>
      <div className="box col gap-6" style={{ background: 'var(--white)' }}>
        <span className="t-smallb">가장 쉬운 방법: 세 줄을 한 번에 복사</span>
        <Button onClick={() => copy(envBlock, '환경 변수 세 줄을')}>
          환경 변수 세 줄 한 번에 복사
        </Button>
        <span className="t-cap">Claude 클라우드 환경 › Edit › '환경 변수' 칸의 내용을 모두 지우고 그대로 붙여 넣은 뒤 저장하세요. 따로 고칠 것은 없습니다.</span>
      </div>
      {rows.map(([k, v, secret]) => (
        <div key={k} className="col gap-2">
          <span className="t-meta">
            {k}
            {secret ? ' · 비밀' : ' · 공개 값'}
          </span>
          <div className="row">
            <input className="input grow" readOnly value={v} onFocus={e => e.target.select()} aria-label={k} style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-cap)' }} />
            <Button kind="outline" size="sm" onClick={() => copy(v, k)}>
              복사
            </Button>
          </div>
        </div>
      ))}
      <div className="box col gap-2" style={{ background: 'var(--white)' }}>
        <span className="t-smallb">에이전트 쪽에서 할 일</span>
        <span className="t-cap">1. 에이전트가 도는 Claude 클라우드 환경 설정(세션 제목줄의 환경 메뉴 › Edit)에서 위 세 값을 이름 그대로 환경 변수로 넣습니다.</span>
        <span className="t-cap">2. 같은 화면 Network access 를 Limited 로 두고 Allowed domains 에 {host} 를 추가합니다 (Allow package managers 체크는 그대로).</span>
        <span className="t-cap">
          3. Claude에게 "WKLY 총괄 ERP 루틴 만들어줘"라고 요청하면 아침 배정·저녁 일일 보고 예약 작업을 만듭니다. 형식은 <Link to="/library?tab=agents">에이전트 연결 안내</Link>
        </span>
      </div>
    </div>
  )
}

const PM_SCOPES: AgentScope[] = ['read', 'task', 'daily_report', 'notify', 'research', 'finance']

function randomPassword(): string {
  const b = new Uint8Array(24)
  crypto.getRandomValues(b)
  return `${btoa(String.fromCharCode(...b)).replace(/[^A-Za-z0-9]/g, '').slice(0, 26)}Aa9!`
}

/** WKLY 총괄(AI 프로젝트 총괄) 등록: AI 팀원 계정 + 연결 키를 한 번에 */
function PmAgent({ tokens, approvals }: { tokens: AgentToken[]; approvals: ApprovalSummary[] }) {
  const { api, profiles } = useApp()
  const { busy, run } = useAction()
  const agent = profiles.find(p => p.is_agent && p.active && /총괄/.test(`${p.name} ${p.title ?? ''}`))
  const keys = agent ? tokens.filter(t => t.profile_id === agent.id && !t.revoked_at) : []
  const lastUsed = keys
    .map(k => k.last_used_at)
    .filter((x): x is string => !!x)
    .sort()
    .pop()
  const lastReport = agent ? approvals.filter(a => a.kind === '일일 보고' && a.requested_by === agent.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] : undefined
  const [name, setName] = useState('WKLY 총괄')
  const [email, setEmail] = useState('agent@thewklyn.com')
  const [token, setToken] = useState<string | null>(null)
  const register = async () => {
    let raw = ''
    const mail = email.trim().toLowerCase()
    const ok = await run(async () => {
      let list = await api.listProfiles()
      let p = list.find(x => x.email?.toLowerCase() === mail)
      if (p) await api.updateProfile(p.id, { is_agent: true, name: name.trim(), title: '프로젝트 총괄 (AI)' })
      else {
        await api.createMember({ email: mail, password: randomPassword(), name: name.trim(), title: '프로젝트 총괄 (AI)', role: 'member', is_agent: true })
        list = await api.listProfiles()
        p = list.find(x => x.email?.toLowerCase() === mail)
        if (!p) throw new Error('계정은 만들었지만 프로필을 찾지 못했습니다. 새로 고침 후 다시 눌러 주세요.')
      }
      raw = await api.createAgentToken(`${name.trim()} · ERP`, PM_SCOPES, p.id)
    }, `${name.trim()}을(를) AI 팀원으로 등록하고 연결 키를 만들었습니다.`)
    if (ok) setToken(raw)
  }
  const newKey = async () => {
    if (!agent) return
    let raw = ''
    if (await run(async () => {
      raw = await api.createAgentToken(`${agent.name} · ERP`, PM_SCOPES, agent.id)
    }, '새 연결 키를 만들었습니다. 예전 키는 아래 목록에서 끊어 주세요.'))
      setToken(raw)
  }
  return (
    <section className="section">
      <div className="section-h">
        <span className="t-bodyb">WKLY 총괄 (AI 프로젝트 총괄)</span>
        <span className="cap">아침에 할 일 배정 · 저녁 일일 보고 · 재무 위험 요약</span>
      </div>
      {agent ? (
        <div className="box row wrap" style={{ background: 'var(--white)', gap: 10 }}>
          <span className="col gap-2 grow">
            <span className="row" style={{ gap: 6 }}>
              <span className="t-bodyb">{agent.name}</span>
              <Badge tone="acid">AI 팀원</Badge>
              {keys.length === 0 ? <Badge tone="red">키 없음</Badge> : lastUsed ? <Badge tone="acid">연결됨</Badge> : <Badge tone="yellow">연결 대기</Badge>}
            </span>
            <span className="t-cap">
              {agent.title ?? ''} · {agent.email ?? ''} · 키 {keys.length}개{lastUsed ? ` · 마지막 사용 ${relativeLabel(lastUsed)}` : ''}
              {lastReport ? ` · 마지막 일일 보고 ${relativeLabel(lastReport.created_at)}` : ' · 일일 보고 아직 없음'}
            </span>
          </span>
          <Button kind={keys.length ? 'outline' : 'yellow'} disabled={busy} onClick={newKey}>
            {keys.length ? '키 새로 만들기' : '연결 키 만들기'}
          </Button>
        </div>
      ) : (
        <div className="box col gap-6" style={{ background: 'var(--white)' }}>
          <span className="t-small">
            로그인하지 않는 AI 팀원 계정을 만들고 연결 키를 함께 발급합니다. 할 수 있는 일: {PM_SCOPES.map(s => SCOPE_LABEL[s]).join(' · ')} (계좌·개인 이름은 보지 못함)
          </span>
          <div className="row wrap">
            <input className="input" style={{ flex: '1 1 120px' }} value={name} onChange={e => setName(e.target.value)} aria-label="AI 팀원 이름" />
            <input className="input" style={{ flex: '2 1 200px' }} type="email" value={email} onChange={e => setEmail(e.target.value)} aria-label="AI 팀원 이메일 (로그인용 아님)" />
            <Button kind="yellow" disabled={busy || !name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())} onClick={register}>
              등록하기
            </Button>
          </div>
          <span className="t-cap">이메일은 계정 구분용입니다(메일을 받지 않아도 됨). 팀원 추가 기능(Edge Function)이 꺼져 있으면, Supabase › Authentication › Add user 로 같은 이메일 계정을 먼저 만든 뒤 다시 누르세요.</span>
        </div>
      )}
      {token && (
        <Modal title="WKLY 총괄 연결 키" onClose={() => setToken(null)} actions={<Button onClick={() => setToken(null)}>닫기</Button>}>
          <TokenReveal token={token} />
        </Modal>
      )}
    </section>
  )
}

const BACKUP_GROUPS: [string, ExportTable[]][] = [
  ['업무 일지', ['work_logs']],
  ['프로젝트·할 일', ['projects', 'tasks']],
  ['거래처·담당자', ['clients', 'contacts']],
  ['결제', ['payments', 'project_finances', 'project_budget_lines']],
  ['승인', ['approvals']],
  ['리서치', ['research_items']],
  ['브랜드 담당자', ['brand_contacts']],
  ['채팅', ['chat_messages']],
]

function Backup() {
  const { api } = useApp()
  const { busy, run } = useAction()
  const stamp = () => {
    try {
      localStorage.setItem(BACKUP_KEY, todayKey())
    } catch {
      /* noop */
    }
  }
  const csv = (tables: ExportTable[]) =>
    run(async () => {
      for (const t of tables) {
        const rows = await api.exportTable(t)
        downloadText(`wkly-${t}-${todayKey()}.csv`, toCsv(rows))
        await new Promise(r => setTimeout(r, 300))
      }
      stamp()
    }, '내려받았습니다.')
  const all = () =>
    run(async () => {
      const out: Record<string, unknown> = { exported_at: new Date().toISOString() }
      for (const t of EXPORT_TABLES) out[t] = await api.exportTable(t).catch(() => [])
      downloadText(`wkly-erp-backup-${todayKey()}.json`, JSON.stringify(out, null, 1), 'application/json')
      stamp()
    }, '전체 백업 파일을 내려받았습니다.')
  return (
    <section className="section">
      <div className="section-h">
        <span className="t-bodyb">데이터 백업</span>
        <span className="cap">서버가 매일 자동 백업합니다(7일 보관) · 더 오래 둘 자료는 월 1회 내려받아 회사 드라이브에 보관</span>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <Button onClick={all} disabled={busy}>
          전체 내려받기 (JSON)
        </Button>
        {BACKUP_GROUPS.map(([label, tables]) => (
          <Button key={label} kind="outline" onClick={() => csv(tables)} disabled={busy}>
            {label}
          </Button>
        ))}
      </div>
    </section>
  )
}

function Activity({ approvals, research }: { approvals: ApprovalSummary[]; research: ResearchSummary[] }) {
  const { profileName, profileOf } = useApp()
  const items = [
    ...approvals.map(a => ({ at: a.created_at, who: a.requested_by, text: `${a.kind === '일일 보고' ? '일일 보고 제출' : `${a.kind} 승인 요청`} · ${a.title}` })),
    ...approvals.filter(a => a.decided_at && a.decided_by).map(a => ({ at: a.decided_at!, who: a.decided_by, text: `${a.title} ${a.status}` })),
    ...research.map(r => ({ at: r.created_at, who: r.created_by, agent: r.collected_by_agent, text: `리서치 등록 · ${r.title}` })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 10)
  return (
    <section className="section">
      <div className="section-h">
        <span className="t-bodyb">최근 활동</span>
      </div>
      {items.length === 0 && <Empty>최근 활동이 없습니다.</Empty>}
      {items.map((it, i) => {
        const who = 'agent' in it && it.agent && !it.who ? `🤖 ${it.agent}` : profileOf(it.who)?.is_agent ? `🤖 ${profileName(it.who)}` : profileName(it.who)
        return (
          <div key={i} className="row t-small" style={{ padding: '2px 0' }}>
            <span className="t-meta" style={{ width: 70 }}>
              {toDateKey(it.at) === todayKey() ? timeLabel(it.at) : `${shortDate(toDateKey(it.at))} ${timeLabel(it.at)}`}
            </span>
            <span className="t-smallb" style={{ whiteSpace: 'nowrap' }}>
              {who}
            </span>
            <span className="truncate">{it.text}</span>
          </div>
        )
      })}
    </section>
  )
}

/** 관리자 보고서 (2026-11-18 대표 지시 '보고서로 만들어서 인트라넷 관리자 전용 관리에 저장해') — 표 admin_reports · 관리자만 */
function AdminReports() {
  const { api, version } = useApp()
  const { data } = useAsync(() => api.listAdminReports().catch(() => [] as AdminReport[]), [version], [] as AdminReport[])
  const [open, setOpen] = useState<string | null>(null)
  if (!data.length) return null
  return (
    <section className="section admin-reports">
      <div className="section-h">
        <h3 className="t-sub">관리자 보고서</h3>
        <span className="t-cap">{data.length}건 · 관리자만 보임</span>
      </div>
      <ul className="admin-report-list">
        {data.map(r => (
          <li key={r.id} className={open === r.id ? 'open' : ''}>
            <button type="button" className="admin-report-row" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
              <span className="tag">{r.category}</span>
              <b className="grow">{r.title}</b>
              <span className="t-cap">{shortDate(r.report_date)}</span>
            </button>
            {open !== r.id && r.summary && <p className="t-cap admin-report-sum">{r.summary}</p>}
            {open === r.id && (
              <div className="panel doc-panel">
                <ReportBody body={r.body} showTitle />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

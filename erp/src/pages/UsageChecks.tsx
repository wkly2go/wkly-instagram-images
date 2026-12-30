// 실사용 확인 /checks (2026-12-20 대표 '제안 모두 실행해' — 제안 8번)
// 개발 환경에서 못 해 본 것(실제 휴대폰 · 회사 계정 · 바깥 프로그램)을 한 건 2분짜리 확인으로. 해 보고 '됨' / '안 됨'만 누름.
// 먼저 확인할 10가지(서버 priority)만 펼치고 나머지는 한 줄로 접음 · 운영 기록으로 되는 것이 드러난 확인은 서버가 하루 한 번 '됨'으로 적음 (2026-12-30).
// 맡기면 그 사람 할 일이 생기고, 결과를 적으면 그 할 일이 끝남(서버 usage_check_assign · usage_check_mark).
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, Circle, ClipboardCheck, MinusCircle, XCircle } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { shortDate, todayKey } from '../lib/date'
import { desktop } from '../lib/desktop'
import { installDevice } from '../lib/installDevice'
import { Link, useRouter } from '../lib/router'
import { byRecord, checkCounts, defaultDue, deviceCounts, deviceHere, failNoteOk, filterChecks, groupChecks, splitFirst, stepsOf, type CheckStatus, type CheckView, type UsageCheck } from '../lib/usageChecks'
import './UsageChecks.css'

const MARK = { '대기': Circle, '됨': CheckCircle2, '안 됨': XCircle, '해당 없음': MinusCircle } as const

export default function UsageChecks() {
  const { api, me, version, profiles, profileName } = useApp()
  const { run, busy } = useAction()
  const { query } = useRouter()
  const wantId = query.get('id')
  const admin = me.role === 'admin'
  const today = todayKey()
  const { data: list, loading } = useAsync(() => api.listUsageChecks(), [api, version], [] as UsageCheck[])
  // 지금 기기에서 할 수 있는 것부터 (휴대폰으로 열면 휴대폰 확인만 먼저)
  const here = useMemo(() => deviceHere(installDevice(navigator.userAgent, navigator.maxTouchPoints), !!desktop()), [])
  const [view, setView] = useState<CheckView>(wantId ? 'all' : 'left')
  const [device, setDevice] = useState<string | null>(wantId ? null : here)
  const [open, setOpen] = useState<string | null>(wantId)
  const [failing, setFailing] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [who, setWho] = useState('')
  const [due, setDue] = useState(() => defaultDue(today))

  const people = useMemo(() => profiles.filter(p => p.active && !p.is_agent), [profiles])
  const counts = useMemo(() => checkCounts(list, me.id), [list, me.id])
  const { first, rest } = useMemo(() => splitFirst(list, me.id), [list, me.id])
  const firstLeft = first.filter(c => c.status === '대기' || c.status === '안 됨').length
  // 나머지는 접어 둠 — 알림 · 할 일에서 나머지 항목으로 들어왔거나, 먼저 확인할 것이 정해지지 않았으면 펼침
  const [restOpen, setRestOpen] = useState(false)
  const openRest = restOpen || (!first.length && !(loading && !list.length))
  const shown = useMemo(() => filterChecks(rest, { view, device, me: me.id }), [rest, view, device, me.id])
  const groups = useMemo(() => groupChecks(shown), [shown])
  const restCounts = useMemo(() => checkCounts(rest, me.id), [rest, me.id])
  const devices = useMemo(() => deviceCounts(rest), [rest])

  // 이 기기에 남은 확인이 없으면 기기 거르기를 풂 (빈 화면으로 시작하지 않게)
  useEffect(() => {
    if (device && rest.length && !filterChecks(rest, { view: 'left', device, me: me.id }).length && view === 'left') setDevice(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length])
  // 알림 · 할 일에서 ?id= 로 들어오면 그 항목으로
  useEffect(() => {
    if (!wantId || !list.length) return
    setOpen(wantId)
    if (rest.some(c => c.id === wantId)) setRestOpen(true)
    requestAnimationFrame(() => document.getElementById(`uck-${wantId}`)?.scrollIntoView({ block: 'center' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantId, list.length])

  const mark = (c: UsageCheck, status: CheckStatus, text?: string) =>
    run(() => api.markUsageCheck(c.id, status, text ?? null),
      status === '됨' ? "'됨'으로 적었습니다." : status === '안 됨' ? "'안 됨'으로 적었습니다. 다음 개발 때 먼저 봅니다." : status === '해당 없음' ? "'해당 없음'으로 적었습니다." : '대기로 되돌렸습니다.')
  const saveFail = async (c: UsageCheck) => {
    if (await mark(c, '안 됨', note)) { setFailing(null); setNote('') }
  }
  const assign = (c: UsageCheck, userId: string) =>
    run(() => api.assignUsageCheck(c.id, userId, due || null), userId === me.id ? '내 할 일에 넣었습니다.' : `${profileName(userId)}님 할 일로 맡겼습니다.`)
  const toggle = (id: string) => { setOpen(o => (o === id ? null : id)); setFailing(null); setNote('') }

  const VIEWS: [CheckView, string, number][] = [
    ['left', '남은 것', restCounts.left],
    ['mine', '내가 맡은 것', restCounts.mine],
    ['fail', '안 됨', restCounts.fail],
    ['done', '끝난 것', restCounts.ok + restCounts.na],
    ['all', '전체', restCounts.all],
  ]

  const item = (c: UsageCheck) => {
    const Mark = MARK[c.status] ?? Circle
    const isOpen = open === c.id
    const steps = stepsOf(c.steps)
    return (
      <li key={c.id} id={`uck-${c.id}`} className={`uck-item st-${c.status === '안 됨' ? 'fail' : c.status === '대기' ? 'left' : 'done'}${isOpen ? ' open' : ''}`}>
        <button type="button" className="uck-row" aria-expanded={isOpen} onClick={() => toggle(c.id)} title={isOpen ? '순서 접기' : '순서 보기'}>
          <Mark size={16} className="uck-mark" aria-hidden="true" />
          <span className="uck-text">
            <b>{c.title}</b>
            <span className="uck-meta">
              <span>{c.device}</span>
              {c.who !== '누구나' && <span>{c.who}</span>}
              {c.status === '대기' && c.assignee_id && <span>담당 {profileName(c.assignee_id)}</span>}
              {c.status !== '대기' && <span>{c.status}{c.checked_at ? ` · ${shortDate(c.checked_at.slice(0, 10))}` : ''}{c.checked_by ? ` ${profileName(c.checked_by)}` : byRecord(c) ? ' 기록으로 확인' : ''}</span>}
            </span>
          </span>
          {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
        </button>
        <span className="uck-acts">
          {c.status === '대기' ? (
            <>
              <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={() => void mark(c, '됨')} title="해 보니 됩니다">됨</button>
              <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => { setOpen(c.id); setFailing(c.id); setNote('') }} title="해 보니 안 됩니다 — 무엇이 안 됐는지 한 줄 적습니다">안 됨</button>
            </>
          ) : (
            <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void mark(c, '대기')} title="결과를 지우고 다시 확인할 것으로 되돌립니다">되돌리기</button>
          )}
        </span>
        {isOpen && (
          <div className="uck-body">
            <ol className="uck-steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
            <p className="uck-expect"><b>이렇게 되면 됨</b>{c.expect}</p>
            {c.note && <p className={`uck-note${c.status === '안 됨' ? '' : ' ok'}`}><b>{c.status === '안 됨' ? '안 된 내용' : '적힌 내용'}</b>{c.note}</p>}
            {failing === c.id && (
              <div className="uck-fail">
                <textarea className="textarea" rows={2} value={note} autoFocus maxLength={600} onChange={e => setNote(e.target.value)}
                  placeholder="무엇이 안 됐는지 한 줄 (어느 기기 · 어떤 파일 · 화면에 뜬 글)" aria-label="안 된 내용" />
                <div className="uck-fail-btns">
                  <button type="button" className="btn btn-sm btn-blue" disabled={busy || !failNoteOk(note)} onClick={() => void saveFail(c)}>‘안 됨’으로 저장</button>
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => { setFailing(null); setNote('') }}>취소</button>
                </div>
              </div>
            )}
            <div className="uck-tools">
              {c.path && <Link className="btn btn-sm btn-outline" to={c.path} title="이 확인을 시작할 화면으로 갑니다">시작할 화면 열기</Link>}
              {c.status === '대기' && (admin ? (
                <span className="uck-assign">
                  <select value={who} onChange={e => setWho(e.target.value)} aria-label="맡길 팀원">
                    <option value="">맡길 팀원</option>
                    {people.map(p => <option key={p.id} value={p.id}>{p.name}{p.id === me.id ? ' (나)' : ''}</option>)}
                  </select>
                  <input type="date" value={due} min={today} onChange={e => setDue(e.target.value)} aria-label="마감일" />
                  <button type="button" className="btn btn-sm btn-outline" disabled={busy || !who} onClick={() => void assign(c, who)} title="그 사람 할 일로 만들고 알림을 보냅니다">맡기기</button>
                </span>
              ) : !(c.assignee_id === me.id && c.task_id) && (
                <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void assign(c, me.id)} title="내 할 일에 넣어 두고 나중에 합니다">내 할 일에 넣기</button>
              ))}
              {c.status === '대기' && <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void mark(c, '해당 없음')} title="우리 회사에서는 쓰지 않는 기능 · 기기일 때">해당 없음</button>}
            </div>
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="col gap-12 uck" data-no-fold>
      <div className="uck-head">
        <Link to={admin ? '/admin' : '/my'} className="btn btn-outline btn-sm" title={admin ? '관리로 돌아가기' : '개인 업무로 돌아가기'}><ArrowLeft size={12} /> {admin ? '관리' : '개인 업무'}</Link>
        <h1><ClipboardCheck size={16} /> 실사용 확인</h1>
        <span className="uck-sum">남은 {counts.left} · 됨 {counts.ok} · 안 됨 {counts.fail}{counts.na ? ` · 해당 없음 ${counts.na}` : ''}</span>
      </div>
      <p className="uck-lead">
        만들 때 실제 휴대폰 · 회사 계정 · 바깥 프로그램으로는 해 볼 수 없어 남겨 둔 확인입니다. 한 건에 2분 안팎 — 순서대로 해 보고 <b>됨</b> / <b>안 됨</b>만 눌러 주세요.
        ‘안 됨’은 다음 개발 때 가장 먼저 고칩니다. 실제로 쓴 기록이 남은 것은 하루 한 번 저절로 ‘됨’이 됩니다.
      </p>
      {loading && !list.length && <p className="tx-sub">불러오는 중…</p>}
      {first.length > 0 && (
        <section className="uck-group" aria-label="먼저 확인할 것">
          <h2>먼저 확인할 {first.length}가지 <span className="tx-sub">{firstLeft ? `남은 ${firstLeft}건` : '모두 확인했습니다'}</span></h2>
          <ul>{first.map(item)}</ul>
        </section>
      )}
      {first.length > 0 && rest.length > 0 && (
        <button type="button" className="uck-rest" aria-expanded={openRest} onClick={() => setRestOpen(o => !o)} title={openRest ? '나머지 접기' : '나머지 펼치기'}>
          {openRest ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
          <b>나머지 {rest.length}개</b>
          <span className="tx-sub">남은 {restCounts.left} · 끝난 {restCounts.ok + restCounts.na}{restCounts.fail ? ` · 안 됨 ${restCounts.fail}` : ''}</span>
        </button>
      )}
      {openRest && (
        <>
          <div className="uck-chips" role="tablist" aria-label="보기">
            {VIEWS.map(([k, l, n]) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} className={`chip${view === k ? ' active' : ''}`} onClick={() => setView(k)}>{l} {n}</button>
            ))}
          </div>
          <div className="uck-chips" role="tablist" aria-label="기기">
            <button type="button" role="tab" aria-selected={!device} className={`chip${!device ? ' active' : ''}`} onClick={() => setDevice(null)}>모든 기기</button>
            {devices.map(d => (
              <button key={d.device} type="button" role="tab" aria-selected={device === d.device} className={`chip${device === d.device ? ' active' : ''}`} onClick={() => setDevice(d.device)} title={`${d.device}로 해 보는 확인 · 남은 ${d.left}건`}>{d.device} {d.left}</button>
            ))}
          </div>

          {!shown.length ? (
            <p className="uck-empty">{view === 'left' ? (device ? `${device}로 해 볼 확인은 모두 끝났습니다.` : '남은 확인이 없습니다. 👍') : view === 'mine' ? '나에게 맡겨진 확인이 없습니다.' : view === 'fail' ? '‘안 됨’으로 적힌 것이 없습니다.' : '여기에 해당하는 확인이 없습니다.'}</p>
          ) : groups.map(g => (
            <section key={g.area} className="uck-group" aria-label={g.area}>
              <h2>{g.area} <span className="tx-sub">{g.left ? `남은 ${g.left}건` : `${g.items.length}건`}</span></h2>
              <ul>{g.items.map(item)}</ul>
            </section>
          ))}
        </>
      )}
    </div>
  )
}

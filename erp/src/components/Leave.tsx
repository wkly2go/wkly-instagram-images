import { useEffect, useRef, useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { shortDate, todayKey } from '../lib/date'
import { DEDUCTS, leaveBalance, weekdaysBetween } from '../lib/leave'
import { useRouter } from '../lib/router'
import { scrollToFocus } from '../lib/focusRow'
import { LEAVE_KINDS, type HrRecord, type LeaveKind, type LeaveRecord } from '../lib/types'
import { Badge, Button, Field, SectionHead } from './ui'
import { PersonName } from './Person'
import { ask } from './Ask'

const fullDate = (k: string) => k.replace(/-/g, '.')
const days = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}일`

/** 연차 · 휴가: 입사일 기준 연차 자동 계산 · 휴가 신청 · 관리자 승인 */
export function LeaveSection() {
  const { api, me, profiles, version } = useApp()
  const { query } = useRouter()
  const admin = me.role === 'admin'
  const today = todayKey()
  const ref = useRef<HTMLDivElement>(null)
  const { data } = useAsync(
    async () => {
      const [leaves, hr] = await Promise.all([api.listLeave(), api.listHrRecords()])
      return { leaves, hr }
    },
    [version],
    { leaves: [] as LeaveRecord[], hr: [] as HrRecord[] },
  )
  // 알림 · 결재 링크 '/team?tab=leave&leave=<id>' 는 그 신청 한 건으로 바로 (2026-12-17 대표 '결재를 올리면 해당 페이지로 바로 연결')
  const focusId = query.get('leave')
  const focus = focusId ? data.leaves.find(l => l.id === focusId) ?? null : null
  const found = !!focus
  useEffect(() => {
    if (focusId) {
      if (found) scrollToFocus('leave', focusId)
      return
    }
    if (query.get('view') === 'leave') ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [query, focusId, found])

  const joinedOf = (id: string) => data.hr.find(h => h.profile_id === id)?.joined_on ?? null
  // 인사기록의 연차 조정 일수도 같이 (2026-11-06)
  const adjOf = (id: string) => Number(data.hr.find(h => h.profile_id === id)?.leave_adjust ?? 0)
  const mine = data.leaves.filter(l => l.profile_id === me.id)
  const myJoined = joinedOf(me.id)
  const bal = myJoined ? leaveBalance(myJoined, today, mine, adjOf(me.id)) : null
  const pending = data.leaves.filter(l => l.status === '신청' && (admin || l.profile_id === me.id))
  const upcoming = data.leaves.filter(l => l.status === '승인' && l.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const people = profiles.filter(p => p.active && !p.is_agent)

  return (
    <div ref={ref} className="col gap-10" id="leave">
      <SectionHead title="연차 · 휴가" right={<span className="t-cap">근로기준법 기준 자동 계산 · 입사일 기준</span>} />
      {bal ? (
        <div className="leave-card">
          <div className="leave-nums">
            <span>
              <b>{days(bal.granted)}</b>발생
            </span>
            <span>
              <b>{days(bal.used)}</b>사용
            </span>
            {bal.pending > 0 && (
              <span>
                <b>{days(bal.pending)}</b>승인 대기
              </span>
            )}
            <span className={bal.remaining < 0 ? 'neg' : 'left'}>
              <b>{days(bal.remaining)}</b>남음
            </span>
          </div>
          <span className="t-cap">
            {fullDate(myJoined!)} 입사 · 이번 연차 기간 {fullDate(bal.periodStart)} ~ {fullDate(bal.periodEnd)}
          </span>
          <span className="t-cap">{bal.rule}</span>
        </div>
      ) : (
        <span className="note">인사기록에 입사일이 없어 연차를 계산할 수 없습니다. {admin ? '이름을 눌러 인사기록 › 수정에서 입사일을 넣어 주세요.' : '관리자에게 입사일 입력을 요청하세요.'}</span>
      )}
      {focus && !pending.includes(focus) && !upcoming.includes(focus) && (
        <div className="col gap-2">
          <span className="t-bodyb">알림에서 연 신청</span>
          <LeaveRow l={focus} focused />
        </div>
      )}
      {focusId && !focus && data.leaves.length > 0 && <span className="note">알림의 휴가 신청을 찾을 수 없습니다. 취소 · 삭제되었거나 볼 권한이 없습니다.</span>}
      <LeaveForm profileIds={admin ? people.map(p => p.id) : [me.id]} />

      {pending.length > 0 && (
        <div className="col gap-2">
          <span className="t-bodyb">승인 대기 {pending.length}건</span>
          {pending.map(l => (
            <LeaveRow key={l.id} l={l} focused={l.id === focusId} />
          ))}
        </div>
      )}
      <div className="col gap-2">
        <span className="t-bodyb">다가오는 휴가</span>
        {upcoming.length ? upcoming.map(l => <LeaveRow key={l.id} l={l} focused={l.id === focusId} />) : <span className="t-cap">예정된 휴가가 없습니다.</span>}
      </div>

      {admin && (
        <div className="col gap-6">
          <span className="t-bodyb">팀원 연차 현황</span>
          <div className="table-wrap" style={{ flexShrink: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>입사일</th>
                  <th className="num">근속</th>
                  <th className="num">발생</th>
                  <th className="num">사용</th>
                  <th className="num">대기</th>
                  <th className="num">남음</th>
                  <th>이번 연차 기간</th>
                </tr>
              </thead>
              <tbody>
                {people.map(p => {
                  const j = joinedOf(p.id)
                  const b = j ? leaveBalance(j, today, data.leaves.filter(l => l.profile_id === p.id), adjOf(p.id)) : null
                  return (
                    <tr key={p.id}>
                      <td>
                        <PersonName id={p.id} />
                      </td>
                      <td className="nowrap">{j ? fullDate(j) : <span className="t-red">입사일 없음</span>}</td>
                      <td className="num">{b ? (b.years ? `${b.years}년` : '1년 미만') : '–'}</td>
                      <td className="num">{b ? days(b.granted) : '–'}</td>
                      <td className="num">{b ? days(b.used) : '–'}</td>
                      <td className="num">{b?.pending ? days(b.pending) : '–'}</td>
                      <td className={`num ${b && b.remaining < 0 ? 'red' : ''}`}>{b ? days(b.remaining) : '–'}</td>
                      <td className="nowrap t-cap">{b ? `${shortDate(b.periodStart)}~${shortDate(b.periodEnd)}` : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <span className="t-cap">
            1년 미만은 1개월 개근마다 1일(최대 11일), 1년 이상은 15일에 최초 1년을 넘는 2년마다 1일 가산(최대 25일). 출근율 80% 미만·결근은 반영하지 않으니 해당자는 직접 조정하세요. 병가·경조사·기타는 연차에서 차감하지 않습니다.
          </span>
        </div>
      )}
    </div>
  )
}

export function LeaveForm({ profileIds }: { profileIds: string[] }) {
  const { api, me, profileName } = useApp()
  const { busy, run } = useAction()
  const admin = me.role === 'admin'
  const [who, setWho] = useState(me.id)
  const [kind, setKind] = useState<LeaveKind>('연차')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [n, setN] = useState('')
  const [reason, setReason] = useState('')
  const half = kind === '반차'
  const auto = start ? (half ? 0.5 : weekdaysBetween(start, end || start)) : 0
  const count = half ? 0.5 : Number(n || auto)
  const today = todayKey()
  const last = half ? start : end || start
  // 이미 지난 휴가는 바로 '완료'로 기록 (대표 지시 2026-11-09 "이전 기록도 완료로 기록할 수 있게")
  const past = !!start && last < today
  // 앞으로의 연차 · 반차는 전날까지 신청 (관리자 · 병가 · 경조사 · 지난 기록은 예외)
  const tooLate = !!start && !past && !admin && DEDUCTS(kind) && start <= today
  const bad = !start || (!half && !!end && end < start) || !(count > 0) || (half ? false : count > 60) || tooLate
  const submit = async () => {
    if (bad) return
    const self = who === me.id
    const done = past || (admin && !self)
    const ok = await run(
      () => api.createLeave({ profile_id: who, kind, start_date: start, end_date: last, days: count, reason: reason.trim() || null, status: done ? '승인' : undefined }),
      past ? `${self ? '' : `${profileName(who)}님 `}지난 ${kind}를 완료로 기록했습니다.` : admin && !self ? `${profileName(who)}님 휴가를 승인 상태로 등록했습니다.` : '휴가를 신청했습니다. 관리자 승인 후 연차에서 차감됩니다.',
    )
    if (ok) {
      setStart('')
      setEnd('')
      setN('')
      setReason('')
    }
  }
  return (
    <div className="box col gap-6">
      <div className="form-grid">
        {admin && profileIds.length > 1 && (
          <Field label="누구">
            <select className="select" value={who} onChange={e => setWho(e.target.value)}>
              {profileIds.map(id => (
                <option key={id} value={id}>
                  {profileName(id)}
                  {id === me.id ? ' (나)' : ''}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="종류">
          <select className="select" value={kind} onChange={e => setKind(e.target.value as LeaveKind)}>
            {LEAVE_KINDS.map(k => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        <Field label={half ? '날짜' : '시작일'}>
          <input className="input" type="date" value={start} onChange={e => setStart(e.target.value)} />
        </Field>
        {!half && (
          <Field label="종료일">
            <input className="input" type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} />
          </Field>
        )}
        {!half && (
          <Field label={`일수 (평일 ${auto}일 자동, 공휴일은 직접)`}>
            <input className="input" type="number" min={0.5} step={0.5} max={60} value={n} placeholder={String(auto || '')} onChange={e => setN(e.target.value)} />
          </Field>
        )}
        <Field label="사유 (선택)" className="full">
          <input className="input" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} />
        </Field>
        <span className="t-cap full">연차 · 반차는 전날까지 신청해야 인정됩니다. 병가 · 경조사는 당일 신청 가능. 이미 지난 날짜를 고르면 '완료'로 바로 기록됩니다.</span>
      </div>
      <div className="row">
        <span className={`t-cap grow${tooLate ? ' t-red' : ''}`}>
          {!start ? '날짜를 고르세요.' : tooLate ? '연차 · 반차는 전날까지 신청해야 합니다. 이미 쓴 휴가면 지난 날짜로 기록하세요.' : `${days(count)} · ${DEDUCTS(kind) ? '연차에서 차감' : '연차 차감 없음'}${past ? ' · 지난 기록 → 완료로 저장' : ''}`}
        </span>
        <Button onClick={submit} disabled={busy || bad}>
          {past ? '지난 기록 저장 (완료)' : admin && who !== me.id ? '등록 (승인)' : '휴가 신청'}
        </Button>
      </div>
    </div>
  )
}

export function LeaveRow({ l, focused = false }: { l: LeaveRecord; focused?: boolean }) {
  const { api, me } = useApp()
  const { busy, run } = useAction()
  const admin = me.role === 'admin'
  const mine = l.profile_id === me.id
  return (
    <div className={`item-row${focused ? ' leave-focus' : ''}`} data-focus={`leave:${l.id}`}>
      <PersonName id={l.profile_id} />
      <Badge tone={l.kind === '연차' || l.kind === '반차' ? 'blue' : 'outline'}>{l.masked ? (l.kind === '반차' ? '반차' : '휴가') : l.kind}</Badge>
      <span className="t-cap grow truncate">
        {shortDate(l.start_date)}
        {l.end_date !== l.start_date ? `~${shortDate(l.end_date)}` : ''}
        {l.masked ? '' : ` · ${days(Number(l.days))}`}
        {l.reason ? ` · ${l.reason}` : ''}
      </span>
      <Badge tone={l.status === '승인' ? 'acid' : l.status === '반려' ? 'red' : 'yellow'}>{l.status === '승인' && l.end_date < todayKey() ? '완료' : l.status}</Badge>
      {admin && l.status === '신청' && (
        <>
          <Button size="sm" disabled={busy} onClick={() => run(() => api.decideLeave(l.id, '승인'), '승인했습니다.')}>
            승인
          </Button>
          <Button size="sm" kind="outline" disabled={busy} onClick={() => run(() => api.decideLeave(l.id, '반려'), '반려했습니다.')}>
            반려
          </Button>
        </>
      )}
      {(admin || (mine && (l.status === '신청' || (l.created_by === me.id && l.end_date < todayKey())))) && (
        <Button size="sm" kind="ghost" disabled={busy} onClick={async () => (await ask('이 휴가 기록을 지울까요?')) && run(() => api.deleteLeave(l.id), '지웠습니다.')}>
          {mine && l.status === '신청' ? '취소' : '삭제'}
        </Button>
      )}
    </div>
  )
}


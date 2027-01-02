import { useState } from 'react'
import { useApp, useAsync } from '../lib/app'
import { presenceOf, useAccessLog, useAttendance, useDesktopOnly, type Presence } from '../lib/attendance'
import { addDays, timeLabel, todayKey } from '../lib/date'
import { SOURCE_LABEL } from '../lib/desktop'
import { Link } from '../lib/router'
import { CheckinTag, useCheckins } from './CheckIn'
import { PersonName } from './Person'
import { SectionHead, TodayBadge } from './ui'

/** 근태 관리 (업무·근태와 인사관리가 같이 씀): 하루 첫 접속 = 출근. 그날 접속 기록이 없으면 미출근 */
export function AttendanceDay() {
  const { api, profiles, version } = useApp()
  const today = todayKey()
  const [day, setDay] = useState(today)
  const rows = useAttendance(day)
  const access = useAccessLog(day)
  const { data: desktopOnly } = useDesktopOnly()
  const checkins = useCheckins(day)
  const { data: rules } = useAsync(() => api.getAttendanceRules(), [version], { workStart: '10:00', planDeadline: '18:00' })
  const hm = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(11, 16)
  const people = profiles.filter(p => p.active && !p.is_agent)
  const absent = people.filter(p => !rows.has(p.id)).length
  return (
    <>
      <SectionHead
        title="근태 관리"
        count={`출근 ${people.length - absent} · 미출근 ${absent}`}
        right={
          <span className="row gap-6">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDay(addDays(day, -1))} aria-label="전날">
              ‹
            </button>
            <input type="date" className="input" style={{ width: 150 }} value={day} max={today} onChange={e => e.target.value && setDay(e.target.value)} aria-label="날짜" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="다음 날">
              ›
            </button>
          </span>
        }
      />
      <div className="table-wrap" style={{ flexShrink: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>이름</th>
              <th>상태</th>
              <th className="num">출근 (첫 접속)</th>
              <th className="num">마지막 접속</th>
              <th>외부 접속 (휴대폰 · 브라우저)</th>
            </tr>
          </thead>
          <tbody>
            {people.map(p => {
              const a = rows.get(p.id)
              const status: Presence = day === today ? presenceOf(p, a) : a ? '출근' : '미출근'
              return (
                <tr key={p.id} className={a ? '' : 'absent'}>
                  <td>
                    <PersonName id={p.id} />
                  </td>
                  <td>
                    <TodayBadge status={status} />
                  </td>
                  <td className="num">
                    {a ? timeLabel(a.first_at) : '–'}
                    {a && hm(a.first_at) > rules.workStart && checkins.get(p.id)?.status !== '승인' && <span className="t-red t-meta"> 지각</span>}
                  </td>
                  <td className="num">{a ? timeLabel(a.last_at) : '–'}</td>
                  <td>
                    <span className="row wrap" style={{ gap: 4 }}>
                      <CheckinTag c={checkins.get(p.id)} />
                      {(access.get(p.id) ?? [])
                        .filter(x => x.source !== 'desktop')
                        .sort((x, y) => x.first_at.localeCompare(y.first_at))
                        .map(x => (
                          <span key={x.source} className="away-tag" title={`처음 ${timeLabel(x.first_at)} · 마지막 ${timeLabel(x.last_at)}`}>
                            {SOURCE_LABEL[x.source]} {timeLabel(x.first_at)}
                          </span>
                        ))}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <span className="t-cap">
        {desktopOnly ? (
          <>
            <b>회사 인터넷</b>에서 <b>각자 등록된 회사 PC의 PC 프로그램</b>으로 그날 처음 접속한 시각이 출근 시각입니다. 휴대폰 · 브라우저 · 회사 밖 접속은 '외부 접속'에만 남고, 외근 · 재택은 <b>승인된 날만</b> 위 칸에서 노트북 · 휴대폰으로 출근 체크합니다 (승인이 없으면 긴급 신청 → 대표 승인).{' '}
          </>
        ) : (
          <>그날 처음 로그인 · 접속한 시각이 출근 시각입니다 (PC 프로그램 · 브라우저 · 휴대폰 모두). </>
        )}
        접속 기록이 없으면 미출근입니다. <Link to="/download">PC 프로그램 내려받기 ›</Link>
      </span>
    </>
  )
}

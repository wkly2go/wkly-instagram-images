// 현장 일보 모아 보기 (현장 실측 › 현장 사진 탭 안 · 열 때만 불러옴)
//  이미 있는 자료를 고른 하루로 묶어 보여 주기만 한다 — 그날 현장 사진 묶음 · 노무(인원 · 이름) · 할 일 · 실측.
//  읽기 전용: 저장 · PDF · 드라이브 쓰기 · 자동 요약 없음. 화면을 열 때 계산한다.
//  (사진 칸은 현장 사진 탭과 같은 부품이라 사람이 누르는 '돌리기'는 여기서도 됨 — 머리글에 적어 둠)
//  현장 사진은 이 프로젝트로 찍어 올린 것만(현장 사진 탭과 같은 묶음) — 팝업 취재 자료는 여기 넣지 않는다.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../lib/app'
import { todayKey, weekday } from '../lib/date'
import { dayGroups, fieldCountLabel, siteFolders, type FieldFile, type SiteFolder } from '../lib/fieldPhotos'
import { rowsOfPayment } from '../lib/laborPay'
import { dailyLog, dayLabel, recordDays, stepDay, workerHead, type DailySource } from '../lib/siteDaily'
import type { FieldUpload, Payment, SiteShot, Task } from '../lib/types'
import ProjectFieldPhotos, { FieldPhotoGrid } from './FieldPhotos'
import { Button, Chip } from './ui'
import './SiteDayLog.css'

/** 일보에 먼저 보여 줄 사진 수 (나머지는 '사진 · 영상'에서) */
const FIRST = 8
const dot = (day: string) => `${day.slice(2).replace(/-/g, '.')} (${weekday(day)})`

type View = 'photos' | 'daily'

/** 현장 사진 탭: 사진 · 영상 | 현장 일보 */
export default function SiteFieldTab({ projectId }: { projectId: string }) {
  const [view, setView] = useState<View>('photos')
  return (
    <>
      <div className="sdl-pick" role="group" aria-label="현장 사진 보기 방식">
        <Chip active={view === 'photos'} onClick={() => setView('photos')}>사진 · 영상</Chip>
        <Chip active={view === 'daily'} onClick={() => setView('daily')}>현장 일보</Chip>
      </div>
      {view === 'photos' ? <ProjectFieldPhotos projectId={projectId} always /> : <SiteDayLog projectId={projectId} />}
    </>
  )
}

function SiteDayLog({ projectId }: { projectId: string }) {
  const { api, profileName, version } = useApp()
  const [src, setSrc] = useState<DailySource<FieldFile, Task> | null>(null)
  const [day, setDay] = useState(todayKey())
  // 가장 최근 기록 있는 날로 옮기는 것은 처음 불러올 때 한 번만 (다시 읽을 때마다 고른 날이 바뀌지 않게)
  const first = useRef(true)
  useEffect(() => {
    let alive = true
    void Promise.all([
      api.listFieldUploads(30, projectId).catch(() => [] as FieldUpload[]),
      api.listSiteFolders(projectId).then(siteFolders).catch(() => [] as SiteFolder[]),
      api.listPayments({ projectId }).catch(() => [] as Payment[]),
      api.listTasks({ projectId }).catch(() => [] as Task[]),
      api.listSitePhotos(projectId).catch(() => [] as SiteShot[]),
    ]).then(([uploads, folders, payments, tasks, shots]) => {
      if (!alive) return
      const labor = payments
        .filter(p => p.category === '노무비' && p.direction === '지급' && p.status !== '취소' && !p.is_estimate)
        .flatMap(rowsOfPayment)
        .map(r => ({ key: r.key, name: r.name, job: r.info?.job ?? '', dates: r.info?.dates ?? '', days: r.info?.days ?? 0, date: r.date, agency: r.agency, paid: r.paid }))
      const next: DailySource<FieldFile, Task> = { photos: dayGroups(uploads, folders).days, labor, tasks, shots }
      setSrc(next)
      // 오늘 기록이 없으면 가장 최근 기록이 있는 날부터
      if (first.current) {
        first.current = false
        setDay(d => (d === todayKey() && dailyLog(next, d).empty ? recordDays(next)[0]?.day ?? d : d))
      }
    })
    return () => {
      alive = false
    }
  }, [api, projectId, version])
  const days = useMemo(() => (src ? recordDays(src) : []), [src])
  const log = useMemo(() => (src ? dailyLog(src, day) : null), [src, day])
  if (!src || !log)
    return (
      <section className="section">
        <span className="t-cap">불러오는 중…</span>
      </section>
    )
  const today = todayKey()
  const tasksN = log.done.length + log.doing.length
  return (
    <section className="section sdl" aria-label="현장 일보">
      <div className="section-h sdl-top">
        <span className="t-bodyb">현장 일보</span>
        <span className="t-cap">이미 있는 기록을 하루로 묶어 봅니다 · 저장 · 인쇄 · 드라이브 쓰기 없음 (사진 돌리기는 됨)</span>
      </div>
      <div className="sdl-step">
        <Button kind="ghost" size="sm" onClick={() => setDay(d => stepDay(d, -1))}>이전</Button>
        <Button kind="ghost" size="sm" disabled={day === today} onClick={() => setDay(today)}>오늘</Button>
        <Button kind="ghost" size="sm" disabled={day >= today} onClick={() => setDay(d => stepDay(d, 1))}>다음</Button>
        <strong className="sdl-day">{dot(day)}</strong>
      </div>
      <div className="sdl-body">
        <div className="sdl-log">
          {log.empty && <p className="t-cap sdl-none">이 날은 기록이 없습니다.</p>}

          <div className="sdl-block">
            <div className="sdl-h">
              <b>현장 사진</b>
              <span className="t-cap">{log.photo.files.length ? [log.photo.place, log.photo.who.map(profileName).join(' · '), fieldCountLabel(log.photo.files)].filter(Boolean).join(' · ') : '없음'}</span>
            </div>
            {log.photo.files.length > 0 && (
              <>
                <FieldPhotoGrid key={day} list={log.photo.files.slice(0, FIRST)} />
                {log.photo.files.length > FIRST && <span className="t-cap">앞 {FIRST}개만 보입니다 · 나머지 {log.photo.files.length - FIRST}개는 '사진 · 영상'에서</span>}
              </>
            )}
          </div>

          <div className="sdl-block">
            <div className="sdl-h">
              <b>노무</b>
              <span className="t-cap">{log.workers.length ? workerHead(log.workers) : '없음'}</span>
            </div>
            {log.workers.length > 0 && (
              <ul className="sdl-list">
                {log.workers.map(w => (
                  <li key={w.key}>
                    <span className="sdl-tag">{w.job || '업무 미정'}</span>
                    <span className="sdl-name">{w.name}</span>
                    <span className="t-cap">{[w.agency && `${w.agency} 대행`, w.loose && `기간 중 ${w.days}일 · 날짜 미확정`, w.byPaidDate && '근무일자 없음 · 집행일 기준'].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="sdl-block">
            <div className="sdl-h">
              <b>할 일</b>
              <span className="t-cap">{tasksN ? [log.done.length && `끝낸 일 ${log.done.length}`, log.doing.length && `진행한 일 ${log.doing.length}`].filter(Boolean).join(' · ') : '없음'}</span>
            </div>
            {tasksN > 0 && (
              <ul className="sdl-list">
                {log.done.map(t => (
                  <li key={t.id}>
                    <span className="sdl-tag">완료</span>
                    <span className="sdl-name">{t.title}</span>
                    <span className="t-cap">{[t.phase, t.assignee_id && profileName(t.assignee_id)].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
                {log.doing.map(t => (
                  <li key={t.id}>
                    <span className="sdl-tag">진행</span>
                    <span className="sdl-name">{t.title}</span>
                    <span className="t-cap">{[t.phase, t.assignee_id && profileName(t.assignee_id)].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="sdl-block">
            <div className="sdl-h">
              <b>실측</b>
              <span className="t-cap">{log.shots.length ? `사진 ${log.shots.length}장 · 치수 ${log.shots.reduce((n, s) => n + s.values.length, 0)}개` : '없음'}</span>
            </div>
            {log.shots.length > 0 && (
              <ul className="sdl-list">
                {log.shots.map((s, i) => (
                  <li key={s.id}>
                    <span className="sdl-tag">{i + 1}</span>
                    <span className="sdl-name">{s.memo || '메모 없음'}</span>
                    <span className="t-cap">{s.values.length ? s.values.join(' · ') : '치수 없음'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <aside className="sdl-days" aria-label="기록이 있는 날">
          <div className="sdl-h">
            <b>기록이 있는 날</b>
            <span className="t-cap">{days.length}일</span>
          </div>
          {days.length === 0 ? (
            <span className="t-cap">아직 기록이 없습니다.</span>
          ) : (
            <ul className="sdl-daylist">
              {days.map(d => (
                <li key={d.day}>
                  <button type="button" className={d.day === day ? 'on' : ''} aria-pressed={d.day === day} onClick={() => setDay(d.day)}>
                    <span className="sdl-d">{dot(d.day)}</span>
                    <span className="t-cap">{dayLabel(d)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </section>
  )
}

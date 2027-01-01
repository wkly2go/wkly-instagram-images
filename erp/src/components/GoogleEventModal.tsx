import { useEffect, useRef, useState } from 'react'
import { useAction, useApp } from '../lib/app'
import { friendlyError } from '../lib/api'
import { DAY_MAX, DAY_MIN, formProblem, moveStart, newEventId, newForm, sameForm, setAllDay, spanOf, swapText } from '../lib/googleEvents'
import { CalendarError, type EventDetail, type EventForm, type EventRef, type WriteCalendar } from '../lib/personalAccountsApi'
import { ask } from './Ask'
import { ListTextarea } from './ListTextarea'
import { Button, Chip, Field, Modal } from './ui'
import './GoogleEventModal.css'

const LAST_KEY = 'wkly-gcal-last'
const keyOf = (c: WriteCalendar) => `${c.account}|${c.calendar}`
const lastUsed = (me: string) => { try { return localStorage.getItem(`${LAST_KEY}:${me}`) } catch { return null } }

/** 내 구글 일정 만들기 · 고치기 · 지우기 (2027-01-01 대표 '연결된 본인 구글 캘린더의 일정을 조회 · 생성 · 수정 · 삭제')
 *  누를 때만 구글에 바로 저장되고 인트라넷에는 남기지 않음. 내가 연 뒤 구글에서 바뀐 일정은 덮지 않고 멈춤 */
export function GoogleEventModal({ target, day, onDone, onClose }: { /** 고칠 일정 — 없으면 새 일정 */ target?: EventRef; day?: string; onDone: () => void; onClose: () => void }) {
  const { api, me } = useApp()
  const { busy, run } = useAction()
  const [f, setF] = useState<EventForm | null>(target ? null : newForm(day ?? ''))
  const [was, setWas] = useState<EventDetail | null>(null)
  const [cals, setCals] = useState<WriteCalendar[] | null>(null)
  const [cal, setCal] = useState('')
  const [all, setAll] = useState(false)
  const [err, setErr] = useState('')
  const [stale, setStale] = useState(false)
  // 저장됐는지 모르는 동안은 캘린더를 못 바꾸게 — 번호는 캘린더마다 따로라 다른 곳에 또 들어감
  const [held, setHeld] = useState(false)
  const id = useRef(newEventId())
  const turn = useRef(0)
  // 저장하는 사이에 다른 일정을 열었으면 그 창을 닫지 않게
  const open = useRef(true)
  const span = useRef(0), times = useRef<{ start: string; end: string } | null>(null)
  useEffect(() => {
    if (!f) return
    span.current = spanOf(f) ?? span.current
    if (f.start && f.end) times.current = { start: f.start, end: f.end }
  }, [f])

  const load = async () => {
    const n = ++turn.current
    setErr('')
    try {
      if (target) {
        const d = await api.myGoogleEvent(target)
        if (n !== turn.current) return
        setWas(d); setF(d.form); setStale(false)
        // 폼은 이 날의 글로 채워지므로 범위도 '이 날만'으로 (그날 글이 반복 전체로 퍼지지 않게)
        setAll(false)
      } else {
        const r = await api.myGoogleCalendars()
        if (n !== turn.current) return
        const last = lastUsed(me.id)
        setCals(r.calendars)
        // 전에 쓰던 캘린더를 못 읽었으면 다른 계정으로 바꿔 넣지 않고 직접 고르게
        const pick = r.calendars.find(x => keyOf(x) === last) ?? (last && r.errors.length ? null : r.calendars.find(x => !x.shared))
        setCal(c => c || (pick ? keyOf(pick) : ''))
        if (r.errors.length) setErr(r.errors.map(x => `${x.account}: ${x.error}`).join('\n'))
        else if (!r.calendars.length) setErr( "일정을 저장할 수 있는 구글 계정이 없습니다. '구글 추가'에서 회사 계정으로 다시 로그인하고 일정 수정을 허용해 주세요.")
      }
    } catch (e) {
      if (n !== turn.current) return
      setErr(friendlyError(e))
      // 달력에 남아 있는 옛 모습을 새로 읽음
      if (e instanceof CalendarError && ['gone', 'locked', 'not_found'].includes(e.code)) onDone()
    }
  }
  useEffect(() => { open.current = true; void load(); return () => { open.current = false; turn.current++ } }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** 실패한 까닭은 창 안에 남김 — 알림은 사라져서 무엇을 해야 하는지 놓치기 쉬움 */
  const go = async (job: () => Promise<unknown>, ok: string) => {
    setErr('')
    const done = await run(async () => {
      try { await job() } catch (e) {
        setErr(friendlyError(e))
        const code = e instanceof CalendarError ? e.code : ''
        setStale(code === 'conflict')
        setHeld(h => code === 'unsure' || (h && code !== 'exists'))
        // 이미 저장된 번호면 새 번호로 — 다음에 누르는 것은 새 일정
        if (code === 'exists') { id.current = newEventId(); onDone() }
        if (code === 'gone' || code === 'unsure') onDone()
        throw e
      }
    }, ok)
    if (done) { onDone(); if (open.current) onClose() }
  }
  // 반복 전체를 고를 때의 글은 그 반복의 원본 (연 날만 다르게 적어 두었을 수 있음)
  const base: EventForm | undefined = was ? (all && was.series ? { ...was.form, title: was.series.title, place: was.series.place, memo: was.series.memo } : was.form) : undefined
  const rich = all ? was?.series?.rich : was?.rich
  const picked = cals?.find(c => keyOf(c) === cal)
  const shared = target ? was?.shared : picked?.shared
  const problem = f && formProblem(f, base)
  const ready = !!f && !problem && !stale && (target ? !!base && !sameForm(f, base) : !!picked)
  const save = () => {
    if (!f || !ready || busy) return
    if (target && was) return void go(() => api.updateGoogleEvent(target, was, f, all), all ? '반복 일정을 모두 고쳤습니다.' : '구글 일정을 고쳤습니다.')
    const to = picked
    if (to) void go(async () => {
      await api.createGoogleEvent(to, id.current, f)
      // 공유받은 캘린더는 기억하지 않음 — 다음에 모르고 남에게 보이는 곳에 넣지 않게
      if (!to.shared) try { localStorage.setItem(`${LAST_KEY}:${me.id}`, cal) } catch { /* 저장 못 해도 일정은 들어감 */ }
    }, '구글 캘린더에 넣었습니다.')
  }
  const del = async () => {
    if (!target || !was) return
    const name = base?.title || '(제목 없음)'
    const q = all ? `'${name}' 반복 일정을 모두 지울까요?\n지난 날의 일정까지 구글 캘린더에서 함께 지워집니다.` : `'${name}' 일정을 지울까요?\n구글 캘린더에서도 지워집니다.${was.series ? '\n반복 가운데 이 날만 지웁니다.' : ''}`
    if (await ask(q)) void go(() => api.deleteGoogleEvent(target, was, all), all ? '반복 일정을 모두 지웠습니다.' : '구글 일정을 지웠습니다.')
  }
  const again = async () => {
    if (busy) return
    if (f && base && !sameForm(f, base) && !(await ask('최신 내용을 불러올까요?\n여기에 적은 내용은 사라집니다.'))) return
    void load()
  }
  const set = (p: Partial<EventForm>) => setF(x => x && { ...x, ...p })
  const scope = (v: boolean) => {
    if (!was?.series || v === all) return
    const { series: s, form } = was
    setAll(v)
    setF(x => x && { ...swapText(x, v ? form : s, v ? s : form), ...((v ? s.rich : was.rich) ? { memo: v ? s.memo : form.memo } : {}), ...(v ? { from: form.from, to: form.to, start: form.start, end: form.end } : {}) })
  }
  const timed = f?.start !== null
  return (
    <Modal title={target ? '구글 일정 고치기' : '새 구글 일정'} onClose={onClose}>
      <div className="col gap-10 gev">
        <span className="t-cap">🔒 인트라넷에서는 나만 봅니다. 저장하면 구글 캘린더에 바로 반영되고, 인트라넷에는 따로 남지 않습니다.</span>
        {shared && <span className="t-cap t-red">나에게 공유된 캘린더입니다. 이 캘린더를 함께 보는 사람들에게도 보입니다.</span>}
        {!f ? !err && <div className="empty">불러오는 중…</div> : (
          <>
            {target ? was && <span className="t-cap">캘린더: {was.calendar}{was.zone ? ` · 이 일정은 ${was.zone} 시간대이고, 아래는 한국 시간입니다.` : ''}</span> : (
              <Field label="저장할 캘린더">
                <select className="input" value={cal} disabled={!cals?.length || held} onChange={e => setCal(e.target.value)}>
                  {(!cals || !picked) && <option value="">{cals ? '캘린더를 골라 주세요' : '불러오는 중…'}</option>}
                  {cals?.map(c => <option key={keyOf(c)} value={keyOf(c)}>{c.name === c.email ? c.email : `${c.name} · ${c.email}`}{c.shared ? ' (공유받음)' : ''}</option>)}
                </select>
              </Field>
            )}
            {was?.series && (
              <div className="chips" role="group" aria-label="고칠 범위">
                <Chip active={!all} onClick={() => scope(false)}>이 날만</Chip>
                <Chip active={all} onClick={() => scope(true)}>반복 전체</Chip>
              </div>
            )}
            {was?.repeats && !was.series && <span className="t-cap">반복 일정 가운데 이 날만 고칩니다. 반복 전체는 구글 캘린더에서 고쳐 주세요.</span>}
            <Field label="제목">
              <input className="input" value={f.title} maxLength={1000} autoFocus={!target} onChange={e => set({ title: e.target.value })} />
            </Field>
            <label className="row gev-day">
              <input type="checkbox" checked={!timed} disabled={all} onChange={e => { const on = e.target.checked; setF(x => x && setAllDay(x, on, times.current)) }} /> 하루 종일
            </label>
            <div className={`gev-when${timed ? ' timed' : ''}`}>
              <Field label="시작일"><input className="input" type="date" value={f.from} disabled={all} min={DAY_MIN} max={DAY_MAX} onChange={e => { const v = e.target.value; setF(x => x && moveStart(x, v, x.start, span.current)) }} /></Field>
              {timed && <Field label="시작 시각"><input className="input" type="time" value={f.start ?? ''} disabled={all} onChange={e => { const v = e.target.value; setF(x => x && moveStart(x, x.from, v, span.current)) }} /></Field>}
              <Field label="종료일"><input className="input" type="date" value={f.to} min={f.from > DAY_MIN ? f.from : DAY_MIN} max={DAY_MAX} disabled={all} onChange={e => set({ to: e.target.value })} /></Field>
              {timed && <Field label="종료 시각"><input className="input" type="time" value={f.end ?? ''} disabled={all} onChange={e => set({ end: e.target.value })} /></Field>}
            </div>
            {all && <span className="t-cap">반복 전체의 날짜와 시각은 구글 캘린더에서 고칩니다. 여기서는 제목 · 장소 · 메모를 고치거나 모두 지울 수 있습니다. 하루만 따로 고친 날은 그대로 남을 수 있습니다.</span>}
            <Field label="장소 (선택)">
              <input className="input" value={f.place} maxLength={1000} onChange={e => set({ place: e.target.value })} />
            </Field>
            <Field label="메모 (선택)">
              {rich ? <textarea className="input" rows={3} value={f.memo} readOnly /> : <ListTextarea className="input" rows={3} maxLength={8000} value={f.memo} onValue={memo => set({ memo })} />}
            </Field>
            {rich && <span className="t-cap">구글에서 꾸민 메모라 여기서는 고치지 않습니다.</span>}
            {problem && (target || f.title.trim()) && <span className="t-cap t-red">{problem}</span>}
          </>
        )}
        {err && <div className="err" role="alert">{err}</div>}
        {(stale || (err && (!f || (!target && !picked)))) && <div className="row"><Button kind="outline" size="sm" disabled={busy} onClick={() => void again()}>{stale ? '최신 내용 불러오기' : '다시 불러오기'}</Button></div>}
        <div className="row pf-foot wrap" style={{ justifyContent: 'flex-end' }}>
          {was?.link && <a className="btn btn-ghost" href={was.link} target="_blank" rel="noreferrer">구글에서 열기 ↗</a>}
          <Button kind="ghost" onClick={onClose}>취소</Button>
          {target && was && <Button kind="outline" className="pf-del" disabled={busy || stale} onClick={() => void del()}>삭제</Button>}
          <Button disabled={busy || !ready} onClick={save}>{busy ? '저장 중…' : '저장'}</Button>
        </div>
      </div>
    </Modal>
  )
}

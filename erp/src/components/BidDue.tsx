// 제출 마감 (2026-12-31) — '제출 · 계약 자료' 맨 위 한 줄. 넣으면 할 일 네 가지가 업무일로 거꾸로 계산돼 생기고, 자료를 올리고 확정하면 저절로 끝남
import { useState } from 'react'
import { useRouter } from '../lib/router'
import { Check } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { BID_STEPS, BID_TIME, bidInput, bidIso, bidLeft, bidReady, bidWhen } from '../lib/bidDue'
import { todayKey } from '../lib/date'
import type { ProjectBid } from '../lib/docConfirm'
import type { Project } from '../lib/types'
import { ask } from './Ask'
import './BidDue.css'

export default function BidDue({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const { api, me, profiles, toast, version } = useApp()
  const { navigate } = useRouter()
  const [tick, setTick] = useState(0)
  const { data: bid, loading, error } = useAsync(() => api.getProjectBid(project.id), [api, project.id, version, tick], null as ProjectBid | null)
  const [form, setForm] = useState<{ day: string; time: string; owner: string; place: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const people = profiles.filter(p => p.active && !p.is_agent)
  const sent = bid?.steps.find(s => s.step === 'submit')?.status === '완료'

  const open = (fresh: boolean) => {
    const owner = [bid?.owner_id, project.owner_id, me.id].find(id => people.some(p => p.id === id)) ?? me.id
    setForm({ day: '', time: BID_TIME, owner, place: bid?.place ?? '', ...(bid && !fresh ? bidInput(bid.due_at) : {}) })
  }
  const run = async (due: string | null, msg: string) => {
    if (busy) return
    setBusy(true)
    try {
      await api.saveProjectBid(project.id, { due, owner_id: form?.owner ?? null, place: form?.place.trim() || null })
      toast(msg)
      setForm(null)
      setTick(t => t + 1)
      onChanged()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }
  /** 제출은 사람만 앎 — 여기서 한 번에 (잘못 눌렀으면 안내 글의 '되돌리기') */
  const mark = async (task: string, status: '완료' | '할 일') => {
    if (busy) return
    setBusy(true)
    try {
      await api.saveTask({ id: task, status })
      if (status === '완료') toast('제출한 것으로 표시했습니다.', () => void mark(task, '할 일'))
      else toast('제출 전으로 되돌렸습니다.')
      setTick(t => t + 1)
      onChanged()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }
  const save = () => {
    if (!form) return
    const due = bidIso(form.day, form.time)
    if (!due) return toast('마감 날짜를 골라 주세요.')
    // 같은 시각이면 받은 값 그대로 (초까지 같아야 '마감을 옮김'으로 보지 않음)
    const same = !!bid && Date.parse(bid.due_at) === Date.parse(due)
    if (same && sent) return toast('이미 제출한 마감과 같습니다. 다음 마감을 골라 주세요.')
    if (!same && Date.parse(due) <= Date.now()) return toast('이미 지난 시각입니다. 앞으로 올 마감을 골라 주세요.')
    void run(same ? bid.due_at : due, bid && !sent ? '제출 마감을 고쳤습니다.' : '제출 마감을 넣고 준비할 일을 만들었습니다.')
  }
  const clear = async () => {
    if (await ask('제출 마감을 지울까요?\n시작하지 않은 준비 할 일은 함께 지워지고, 하고 있거나 끝낸 것은 남습니다.')) void run(null, '제출 마감을 지웠습니다.')
  }

  if (loading && !bid) return null
  if (error && !bid) return <div className="bd"><span className="bd-sub">제출 마감을 읽지 못했습니다.</span><button type="button" className="link-btn" onClick={() => setTick(t => t + 1)}>다시 읽기</button></div>
  const left = bid && bidLeft(bid)
  const ready = bid && bidReady(bid)
  return (
    <div className="bd">
      {!bid && !form && <button type="button" className="btn btn-outline btn-sm" onClick={() => open(false)}>제출 마감 넣기</button>}
      {bid && left && (
        <>
          <span className="bd-when">제출 마감 <b>{bidWhen(bid.due_at)}</b></span>
          <span className={left.soon ? 'bd-left soon' : 'bd-left'}>{left.text}</span>
          <span className="bd-steps">
            {BID_STEPS.map(({ step, label }) => {
              const s = bid.steps.find(x => x.step === step)
              if (!s) return null
              const done = s.status === '완료'
              return (
                <button key={step} type="button" className={done ? 'bd-step done' : 'bd-step'} title={`${label} 할 일 열기`} aria-label={`${label} ${done ? '끝남' : s.status}`} onClick={() => navigate(`/projects?id=${project.id}&task=${s.task_id}`)}>
                  {label}{done && <Check size={13} aria-hidden />}
                </button>
              )
            })}
          </span>
          {ready && !form && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void mark(ready.task_id, '완료')}>제출했습니다</button>}
          {bid.place && <span className="bd-sub bd-place">{bid.place}</span>}
          {!form && <button type="button" className="link-btn bd-edit" onClick={() => open(sent)}>{sent ? '다음 마감 넣기' : '고치기'}</button>}
        </>
      )}
      {form && (
        <div className="bd-form">
          <label><span>마감 날짜</span><input className="input" type="date" min={bid && !sent ? undefined : todayKey()} value={form.day} onChange={e => setForm({ ...form, day: e.target.value })} /></label>
          <label><span>시각</span><input className="input" type="time" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} /></label>
          <label><span>담당</span><select className="select" value={form.owner} onChange={e => setForm({ ...form, owner: e.target.value })}>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="bd-wide"><span>제출 방법 (안 적어도 됩니다)</span><input className="input" maxLength={200} value={form.place} placeholder="예: 전자입찰, 방문 제출" onChange={e => setForm({ ...form, place: e.target.value })} /></label>
          <div className="bd-acts">
            {bid && !sent && <button type="button" className="link-btn bd-clear" disabled={busy} onClick={() => void clear()}>마감 지우기</button>}
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setForm(null)}>닫기</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>{busy ? '저장 중' : '저장'}</button>
          </div>
          {(!bid || sent) && <p className="bd-sub bd-wide">저장하면 제안서, 견적서, 대표 확인, 제출 할 일이 마감에 맞춰 생깁니다.</p>}
        </div>
      )}
    </div>
  )
}

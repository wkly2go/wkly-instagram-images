// 보낸 견적 한 줄 (2026-12-31) — 언제 보냈고 며칠째 답이 없는지 · 확인 메일 · 수주/실주와 이유. 보낸 것도 결과도 없으면 아무것도 없음
import { useState } from 'react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import type { DealResult, QuoteFollow as Quote } from '../lib/followApi'
import { openCompose } from '../lib/mailCompose'
import { REASONS, quoteLine, quoteOpen } from '../lib/quoteFollow'
import type { Project } from '../lib/types'
import './QuoteFollow.css'

const HINT: Record<DealResult, string> = { 수주: "프로젝트 상태가 '진행'으로 바뀝니다", 실주: "프로젝트 상태가 'NIC'로 바뀌고 목록의 NIC 묶음으로 갑니다" }

export default function QuoteFollow({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const { api, toast, version } = useApp()
  const waits = quoteOpen(project.status)
  const { data: quote, error, reload } = useAsync(async () => (waits ? api.projectQuoteFollow(project.id) : null), [api, project.id, waits, version], null as Quote | null)
  const [form, setForm] = useState<{ result: DealResult; reason: string | null; note: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const done = project.deal_result ?? null
  const why = [project.deal_reason, project.deal_note].filter(Boolean).join(' · ')

  const work = async (fn: () => Promise<unknown>, msg: string, undo?: () => void) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
      setForm(null)
      toast(msg, undo)
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusy(false)
      onChanged()
    }
  }
  const save = () => {
    if (!form) return
    const old = project
    void work(
      () => api.saveDeal(old.id, form.result, form.reason, form.note.trim() || null),
      done ? '이유를 고쳤습니다.' : form.result === '수주' ? '수주로 적고 상태를 진행으로 바꿨습니다.' : '실주로 적고 상태를 NIC로 바꿨습니다.',
      () => void work(
        // 앞 상태로 되돌리면 결과는 서버가 비움 (체험 모드에는 그 규칙이 없어 함께 비움)
        () => (done ? api.saveDeal(old.id, done, old.deal_reason ?? null, old.deal_note ?? null) : api.saveProject({ id: old.id, status: old.status, deal_result: null, deal_reason: null, deal_note: null, deal_at: null })),
        '되돌렸습니다.',
      ),
    )
  }

  if (!done && !quote) return waits && error ? <div className="qf" role="alert"><span className="qf-t">보낸 견적을 불러오지 못했습니다.</span><button type="button" className="link-btn qf-edit" onClick={reload}>다시 불러오기</button></div> : null
  const line = quote && quoteLine(quote, todayKey())
  return (
    <div className="qf">
      {done ? (
        <>
          <span className="qf-t"><b>{done}</b>{why && ` · ${why}`}</span>
          {!form && <button type="button" className="link-btn qf-edit" onClick={() => setForm({ result: done, reason: project.deal_reason ?? null, note: project.deal_note ?? '' })}>{why ? '고치기' : '이유 적기'}</button>}
        </>
      ) : quote && line && (
        <>
          <span className="qf-t">{line.sent}</span>
          {line.again && <span className="qf-t">{line.again}</span>}
          <b className={line.hot ? 'qf-n hot' : 'qf-n'}>{line.state}</b>
          <span className="qf-acts">
            {!quote.answered && <button type="button" className="btn btn-outline btn-sm" onClick={() => openCompose({ projectId: project.id, start: '보낸 자료 확인', ...(quote.mail_id ? { replyMail: quote.mail_id, to: [] } : {}) })} title={`${quote.who ? `${quote.who}에게 ` : ''}확인 메일을 씁니다. 보내기 전에 한 번 더 확인합니다.`}>확인 메일</button>}
            {(['수주', '실주'] as const).map(r => <button key={r} type="button" className="btn btn-outline btn-sm" aria-pressed={form?.result === r} title={HINT[r]} onClick={() => setForm(form?.result === r ? null : { result: r, reason: null, note: form?.note ?? '' })}>{r}</button>)}
          </span>
        </>
      )}
      {form && (
        <form className="qf-form" onSubmit={e => { e.preventDefault(); save() }}>
          <span className="qf-sub">{form.result} 이유 (안 골라도 됩니다)</span>
          <div className="qf-row" role="group" aria-label={`${form.result} 이유`}>
            {REASONS[form.result].map(r => <button key={r} type="button" className={`chip${form.reason === r ? ' active' : ''}`} aria-pressed={form.reason === r} onClick={() => setForm({ ...form, reason: form.reason === r ? null : r })}>{r}</button>)}
          </div>
          <div className="qf-row">
            <input className="input" maxLength={500} value={form.note} placeholder="메모" aria-label="메모" onChange={e => setForm({ ...form, note: e.target.value })} />
            <span className="qf-acts">
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setForm(null)}>닫기</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? '저장 중' : '저장'}</button>
            </span>
          </div>
          {!done && <span className="qf-sub">저장하면 {HINT[form.result]}.</span>}
        </form>
      )}
    </div>
  )
}

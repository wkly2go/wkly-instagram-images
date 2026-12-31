// 대표 확인 받기 (2026-12-31) — 작은 창: 언제까지 · 한마디 · '요청 보내기'. 기한은 제출 마감에서 저절로 채워 두 번 누르면 끝
//  읽은 금액을 아직 확인하지 않았으면 함께 보여 줌 (안 눌러도 요청은 됨 · 저절로 공급가에 넣지 않음)
import { useEffect, useRef, useState } from 'react'
import { friendlyError } from '../lib/api'
import { useApp } from '../lib/app'
import { breakName } from '../lib/breakName'
import { manwon } from '../lib/date'
import { defaultDue, dueLabel, dueUrgent } from '../lib/docConfirm'
import { koreaDateTimeInput } from '../lib/growth'
import type { DocVersion } from '../lib/submitDocs'
import { Button, Field, Modal } from './ui'

/** '마감 01.05 14:00' — 하루 안이면 빨강 */
export const DueText = ({ due }: { due: string }) => <span className={`sd-due${dueUrgent(due) ? ' soon' : ''}`}>마감 {dueLabel(due)}</span>

export function DocConfirmAsk({ doc, label, saving, onAmount, onClose, onDone }: { doc: DocVersion; label: string; /** 금액을 저장하는 중 */ saving: boolean; onAmount: () => void; onClose: () => void; onDone: () => void }) {
  const { api, me, toast } = useApp()
  /** null = 아직 고치지 않음 (제출 마감을 읽으면 그 기본값으로) */
  const [when, setWhen] = useState<{ day: string; time: string } | null>(null)
  const touched = useRef(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    void Promise.all([api.getProjectBid(doc.project_id).catch(() => null), api.listAcctHolidays().catch(() => [])]).then(([bid, off]) => {
      if (!alive || touched.current) return
      const k = koreaDateTimeInput(defaultDue(bid?.due_at, Date.now(), new Set(off.map(h => h.day))))
      setWhen({ day: k.slice(0, 10), time: k.slice(11, 16) })
    })
    return () => {
      alive = false
    }
  }, [api, doc.project_id])
  const edit = (p: Partial<{ day: string; time: string }>) => {
    touched.current = true
    setWhen(w => ({ day: w?.day ?? '', time: w?.time ?? '18:00', ...p }))
  }
  const send = async () => {
    if (busy || !when) return
    // 날짜를 비우면 기한 없이
    const due = when.day ? new Date(`${when.day}T${when.time || '18:00'}:00+09:00`).toISOString() : null
    if (due && Date.parse(due) < Date.now()) return toast('이미 지난 시각입니다. 언제까지인지 다시 골라 주세요.')
    setBusy(true)
    try {
      const id = await api.requestDocConfirm(doc.id, { due, note: note.trim(), label })
      // 그사이 다른 팀원이 먼저 올린 요청이 있으면 DB 가 그 요청을 그대로 둠 (관리자는 고친 것)
      const got = (await api.listDocConfirms(doc.project_id).catch(() => [])).find(c => c.id === id)
      toast(!got || got.requested_by === me.id || me.role === 'admin' ? '확인 요청을 보냈습니다. 결과는 알림으로 옵니다.' : '다른 팀원이 이미 이 파일로 확인을 요청해 두었습니다.')
      onDone()
    } catch (e) {
      toast(friendlyError(e))
      setBusy(false)
    }
  }
  return (
    <Modal
      over
      title="대표 확인 받기"
      onClose={onClose}
      actions={
        <>
          <Button kind="ghost" onClick={onClose}>닫기</Button>
          <Button kind="primary" disabled={busy || !when} onClick={() => void send()}>{busy ? '보내는 중' : '요청 보내기'}</Button>
        </>
      }
    >
      <div><b>{doc.kind} {label}</b> · {breakName(doc.title)}</div>
      {doc.kind !== '제안서' && (
        <div className="dca-read">
          {doc.amount_supply != null ? (
            <span>공급가 <b>{manwon(doc.amount_supply)}</b></span>
          ) : doc.amount_read != null ? (
            <>
              <span>읽은 금액 <b>{manwon(doc.amount_read)}</b></span>
              <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={onAmount}>맞음</button>
            </>
          ) : (
            <span>금액 확인 안 됨</span>
          )}
        </div>
      )}
      <div className="dca-when">
        <Field label="언제까지"><input className="input" type="date" value={when?.day ?? ''} onChange={e => edit({ day: e.target.value })} /></Field>
        <Field label="시각"><input className="input" type="time" value={when?.time ?? ''} disabled={!when?.day} onChange={e => edit({ time: e.target.value })} /></Field>
      </div>
      <Field label="한마디 (안 적어도 됩니다)"><textarea className="textarea" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder="예: 2층 집기를 뺀 금액입니다" /></Field>
    </Modal>
  )
}

// 외부인 초대 · 링크 · 상태 줄 — 프로젝트 화면의 외부 협업방과 위클리 보드 '외부인과 공유' 창이 같이 씀 (2026-12-31)
//  인트라넷은 메일 · 카카오톡을 보내지 않음. 링크와 안내 글을 사람이 복사해 보냄. 링크는 만들 때 한 번만 보임(서버에는 해시만)
import { useEffect, useRef, useState } from 'react'
import { Link2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { collabInviteUrl } from '../lib/collabApi'
import { guestOnline, guestState, inviteText, withNim } from '../lib/collabStaff'
import { COLLAB_ROLES, type CollabGuest, type CollabLink, type CollabRole } from '../lib/types'
import { OnlineDot } from './CollabChat'
import { Button, Field } from './ui'
import './CollabInvite.css'

export async function copyTo(text: string, toast: (m: string) => void, ok: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(ok)
  } catch {
    toast('자동 복사가 막혀 있습니다. 글자를 길게 눌러 직접 복사해 주세요.')
  }
}

export interface InviteValue { name: string; org: string; role: CollabRole; days: number; can_upload: boolean }
export const EMPTY_INVITE: InviteValue = { name: '', org: '', role: '발주처', days: 60, can_upload: true }

export function InviteFields({ value: v, onChange, autoFocus = false, onEnter }: { value: InviteValue; onChange: (v: InviteValue) => void; autoFocus?: boolean; onEnter?: () => void }) {
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && onEnter) { e.preventDefault(); onEnter() } }
  return (
    <>
      <div className="cli-two">
        <Field label="이름">
          <input className="input" value={v.name} maxLength={40} onChange={e => onChange({ ...v, name: e.target.value })} onKeyDown={enter} placeholder="예: 나예시 과장" autoFocus={autoFocus} />
        </Field>
        <Field label="회사 (선택)">
          <input className="input" value={v.org} maxLength={60} onChange={e => onChange({ ...v, org: e.target.value })} onKeyDown={enter} placeholder="예: 예시상점" />
        </Field>
      </div>
      <div className="cli-chips" role="group" aria-label="구분">
        <span>구분</span>
        {COLLAB_ROLES.map(r => <button key={r} type="button" className={`chip ${v.role === r ? 'active' : ''}`} aria-pressed={v.role === r} onClick={() => onChange({ ...v, role: r })}>{r}</button>)}
      </div>
      <div className="cli-chips" role="group" aria-label="볼 수 있는 기간">
        <span>기간</span>
        {[30, 60, 90, 180].map(d => <button key={d} type="button" className={`chip ${v.days === d ? 'active' : ''}`} aria-pressed={v.days === d} onClick={() => onChange({ ...v, days: d })}>{d}일</button>)}
      </div>
    </>
  )
}

/** 만든 링크 + 보낼 안내 글 */
export function LinkBox({ guest, token, company, room, board }: { guest: string; token: string; company: string; room: string; board?: string }) {
  const { me, toast } = useApp()
  const url = collabInviteUrl(token)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { void box.current?.scrollIntoView({ block: 'nearest' }) }, [token])
  const text = inviteText({ guest, company, from: me.name, room, board, url })
  return (
    <div className="cli-link" ref={box}>
      <p className="cli-say"><b>{withNim(guest)} 링크를 만들었습니다.</b> 카카오톡이나 메일에 붙여 보내 주세요. 창을 닫으면 다시 볼 수 없습니다.</p>
      <div className="cli-url">
        <input className="input" readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label="초대 링크" />
        <Button kind="primary" onClick={() => void copyTo(url, toast, '링크를 복사했습니다.')}>링크 복사</Button>
      </div>
      <Field label="보낼 안내 글">
        <textarea className="textarea" rows={7} readOnly value={text} onFocus={e => e.currentTarget.select()} />
      </Field>
      <div className="cli-row">
        <Button kind="outline" size="sm" onClick={() => void copyTo(text, toast, '안내 글을 복사했습니다.')}>안내 글 복사</Button>
        <span className="cli-dim">먼저 눌러 보지 마세요. 연결할 수 있는 기기 수가 줄어듭니다.</span>
      </div>
    </div>
  )
}

/** 외부인 한 줄: 이름 · 상태 · 새 링크. more = 뒤에 더 붙일 단추 */
export function GuestLine({ guest: g, links, onRelink, more }: { guest: CollabGuest; links: CollabLink[] | null; onRelink: (g: CollabGuest) => Promise<void>; more?: React.ReactNode }) {
  const [busy, setBusy] = useState(false)
  const st = guestState(g, links)
  const go = async () => {
    setBusy(true)
    try { await onRelink(g) } finally { setBusy(false) }
  }
  return (
    <div className={`cli-guest ${st.tone}`}>
      <span className="cli-who">
        <b>{g.name}</b>
        <span className="cli-dim">{[g.org, g.role].filter(Boolean).join(' · ')}</span>
        {g.invited_name && g.invited_name !== g.name && <span className="cli-dim">초대 때 이름 {g.invited_name}</span>}
      </span>
      <span className="cli-state">{guestOnline(g) ? <><OnlineDot /> · {st.label}</> : st.label}</span>
      <span className="cli-acts">
        {!g.revoked_at && <button type="button" className={`cl-mini${st.needLink ? ' need' : ''}`} disabled={busy} onClick={() => void go()} title="새 초대 링크 — 링크를 잃어버렸거나 기간이 지났을 때"><Link2 size={12} /> {busy ? '만드는 중' : '새 링크'}</button>}
        {more}
      </span>
    </div>
  )
}

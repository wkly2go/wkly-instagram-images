// 프로젝트 메일 칸 (2026-12-31): 손볼 메일(보냈는지 모름 · 보내지 못함)과 최근 대화의 '답장'
import { useState } from 'react'
import { Reply } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { breakAddr } from '../lib/breakName'
import { shortDate } from '../lib/date'
import { openCompose } from '../lib/mailCompose'
import { hhmm, mailState, mmdd, replyGuess, type MailOut } from '../lib/mailRules'
import { gmailThreadUrl, type MailItem } from '../lib/types'
import { openLink } from './WebSearch'
import { Badge } from './ui'
import './MailCompose.css'

/** 손볼 것이 없으면 아무것도 보이지 않음 · 프로젝트도 거래처도 주지 않으면 내가 보낸 것 가운데 갔는지 모르는 것 (프로젝트 없는 메일도 여기서 찾음) */
export function MailOutbox({ projectId, clientId }: { projectId?: string; clientId?: string }) {
  const { api, me, version, profileName, bump, toast } = useApp()
  const { data, reload } = useAsync(() => api.listMailOutbox(projectId ? { projectId } : clientId ? { clientId } : 'mine'), [api, projectId, clientId, version], [] as MailOut[])
  const [busy, setBusy] = useState<string | null>(null)
  // 방금 누른 '보내는 중'은 아직 손볼 것이 아님
  const rows = data.map(r => ({ r, state: mailState(r) })).filter(x => x.state === '확인 필요' || x.state === '보내지 못함')
  if (!rows.length) return null
  const look = async (r: MailOut) => {
    setBusy(r.id)
    const got = await api.checkSentMail(r.id)
    setBusy(null)
    toast(got.status === 'sent' ? '보낸 메일입니다. 받는 분에게 나갔습니다.' : got.status === 'rejected' ? '나가지 않은 메일입니다. 이어서 쓰기로 다시 보낼 수 있습니다.' : got.error ?? '아직 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
    if (got.status === 'unknown') reload()
    else bump() // 나가지 않은 것은 '임시 저장한 메일'로 옮겨 감
  }
  return (
    <>
      <b className="mcp-pick-t">인트라넷에서 보낸 메일</b>
      <ul className="mob" aria-label="확인할 보낸 메일">
        {rows.map(({ r, state }) => (
          <li key={r.id}>
            <span className="mob-t">
              <span className="mob-s">{r.subject || '(제목 없음)'}</span>
              <span><Badge tone="yellow">{state}</Badge><span>{mmdd(r.asked_at ?? r.updated_at)} {hhmm(r.asked_at ?? r.updated_at)}</span><span>{breakAddr(r.to_addrs[0] ?? '')}</span>{r.author_id !== me.id && <span>보낸 사람 {profileName(r.author_id)}</span>}</span>
              {state === '보내지 못함' && r.error && <span>{r.error}</span>}
            </span>
            {state === '확인 필요' ? <button type="button" className="btn btn-outline btn-sm" disabled={busy === r.id} onClick={() => void look(r)}>{busy === r.id ? '확인 중' : '보냈는지 확인'}</button>
              : r.author_id === me.id && <button type="button" className="btn btn-outline btn-sm" onClick={() => openCompose({ draftId: r.id })}>이어서 쓰기</button>}
          </li>
        ))}
      </ul>
    </>
  )
}

/** 네이버 메일함에서 가져온 대화도 회사 메일로 답장함 (새 대화로 나감) */
const ReplyButton = ({ mail: m, projectId }: { mail: MailItem; projectId: string }) => (
  <button type="button" className="btn btn-outline btn-sm" aria-label={`${m.subject || '메일'} 답장`} onClick={() => openCompose({ projectId, replyMail: m.id, to: replyGuess(m), subject: m.subject || '' })}><Reply size={12} /> 답장</button>
)

export function RecentThreads({ threads, projectId }: { threads: MailItem[]; projectId: string }) {
  const [all, setAll] = useState(false)
  if (!threads.length) return null
  return (
    <>
      <b className="mcp-pick-t">최근 메일 대화</b>
      <ul className="mob" aria-label="최근 메일 대화">
        {threads.slice(0, all ? 20 : 4).map(m => (
          <li key={m.id}>
            <span className="mob-t">
              <button type="button" className="link-btn mob-s" onClick={() => openLink(gmailThreadUrl(m.thread_id))} title="메일함에서 대화 열기">{m.subject || '(제목 없음)'}</button>
              {/* 마지막이 우리가 보낸 메일이면 우리 이름 말고 받은 사람 */}
              <span><span>{m.labels?.includes('SENT') && m.to_addr ? `보냄 · ${m.to_addr}` : m.from_name || m.from_addr}</span>{m.sent_at && <span>{shortDate(m.sent_at.slice(0, 10))}</span>}</span>
            </span>
            <ReplyButton mail={m} projectId={projectId} />
          </li>
        ))}
      </ul>
      {threads.length > 4 && <button type="button" className="link-btn t-cap" onClick={() => setAll(v => !v)}>{all ? '접기' : `대화 ${Math.min(threads.length, 20) - 4}개 더 보기`}</button>}
    </>
  )
}

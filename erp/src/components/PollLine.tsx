// 홈 · 개인 업무 맨 위 투표 한 줄 (2026-12-22) — 투표가 없으면 아무것도 안 보임
import { Vote } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { Link } from '../lib/router'
import { pollLine, type Poll } from '../lib/polls'
import './PollLine.css'

export function PollLine() {
  const { api, version } = useApp()
  const poll = useAsync(() => api.currentPoll(true).catch(() => null), [api, version], null as Poll | null).data
  const line = pollLine(poll, Date.now())
  if (!line) return null
  return (
    <section className="poll-line" aria-label="팀 투표" data-no-fold>
      <Vote size={18} aria-hidden="true" />
      <span className="poll-line-t"><b>{line.text}</b><span>{line.sub}</span></span>
      <Link to="/vote" className={`btn btn-sm ${line.main ? 'btn-primary' : 'btn-outline'}`}>{line.action}</Link>
    </section>
  )
}

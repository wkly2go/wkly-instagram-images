// 홈 · 개인 업무 맨 위 '검수 대기' 한 줄 (2026-12-22 검수함) — 내가 할 것이 없으면 아무것도 안 보임
import { BadgeCheck } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { reviewLine } from '../lib/contentReview'
import { Link } from '../lib/router'
import './PollLine.css'

export function ReviewLine() {
  const { api, me, version } = useApp()
  const line = useAsync(
    async () => {
      const list = await api.openReviews()
      return list.length ? reviewLine(list, me, await api.reviewRoles()) : null
    },
    [api, version, me.id, me.role],
    null as ReturnType<typeof reviewLine>,
  ).data
  if (!line) return null
  return (
    <section className="poll-line" aria-label="확인할 콘텐츠" data-no-fold>
      <BadgeCheck size={18} aria-hidden="true" />
      <span className="poll-line-t"><b>{line.text}</b><span>{line.sub}</span></span>
      <Link to={line.to} className="btn btn-sm btn-primary">열기</Link>
    </section>
  )
}

import { useState } from 'react'
import { useApp, useAsync } from '../lib/app'
import { dateTimeLabel } from '../lib/date'

export function AiArchive() {
  const [open, setOpen] = useState(false)
  return <details className="section" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>이전 대화 기록 · 읽기 전용</summary>
    {open && <History />}
  </details>
}

function History() {
  const { api } = useApp()
  const { data, loading, error } = useAsync(async () => {
    const [asks, talks] = await Promise.all([api.listAiAsks(), api.listAiTalks()])
    return [
      ...asks.map(a => ({ id: a.id, at: a.created_at, title: a.question, parts: [a.merged?.answer, ...a.answers.flatMap(q => [q.first, q.second])] })),
      ...talks.map(t => ({ id: t.id, at: t.created_at, title: t.goal, parts: [...t.reports.map(r => r.result), ...t.turns.map(q => q.text)] })),
    ].sort((a,b) => b.at.localeCompare(a.at))
  }, [api], [])
  if (loading || error || !data.length) return <p>{error || (loading ? '불러오는 중' : '이전 대화가 없습니다.')}</p>
  return <div className="pair-history"><p>유형별 최근 20건</p>{data.map(a => <details key={a.id}>
    <summary>{dateTimeLabel(a.at)} · {a.title}</summary>
    {a.parts.filter(Boolean).map((value, i) => <p key={i}>{value}</p>)}
  </details>)}</div>
}

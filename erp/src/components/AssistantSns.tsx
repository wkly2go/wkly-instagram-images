// SNS popular videos inside the assistant window (2026-11-30 대표 '아이폰 삭제하고 내비서와 통합해'):
// the same Korea popular list the iPhone panel showed, one portrait player at a time, no phone frame.
// Plays only through each platform's own embed player in the sandbox; nothing opens a new window.
import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useApp } from '../lib/app'
import { EMBED_SANDBOX, mergePopular, mixedFeed, phoneFeed, PLATFORM_LABEL, viewsLabel, type Media, type Platform } from '../lib/mediaEmbed'

type Feed = 'hot' | Platform
const FEEDS: { key: Feed; label: string }[] = [
  { key: 'hot', label: '인기 모음' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'tiktok', label: 'TikTok' },
]

export default function AssistantSns() {
  const { api } = useApp()
  const [all, setAll] = useState<Media[] | null>(null)
  const [feed, setFeed] = useState<Feed>('hot')
  const [at, setAt] = useState(0)
  useEffect(() => {
    let alive = true
    api.listPopularMedia().then(rows => { if (alive) setAll(mergePopular(rows, '', 120)) }).catch(() => { if (alive) setAll([]) })
    return () => { alive = false }
  }, [api])
  const feedOf = (f: Feed) => (f === 'hot' ? mixedFeed(all ?? []) : phoneFeed(all ?? [], f))
  const shown = FEEDS.filter(f => feedOf(f.key).length > 0)
  const items = feedOf(feed)
  const now = items[Math.min(at, items.length - 1)] ?? null
  const move = (d: number) => setAt(i => Math.max(0, Math.min(items.length - 1, i + d)))
  const src = now ? (now.platform === 'youtube' ? `${now.embed}&autoplay=1&loop=1&playlist=${now.id}` : now.embed) : ''
  if (all === null) return <p className="t-cap ast-sns-empty">인기 영상을 불러오는 중…</p>
  if (!shown.length) return <p className="t-cap ast-sns-empty">지금 보여 드릴 인기 영상이 없습니다.</p>
  return (
    <div className="ast-sns" tabIndex={0} onKeyDown={e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
      if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
    }}>
      <div className="ast-sns-feeds" role="group" aria-label="영상 고르기">
        {shown.map(f => (
          <button key={f.key} type="button" className={`chip${feed === f.key ? ' active' : ''}`} aria-pressed={feed === f.key} onClick={() => { setFeed(f.key); setAt(0) }}>{f.label}</button>
        ))}
      </div>
      {now ? (
        <div className="ast-sns-stage">
          <div className="ast-sns-player">
            <iframe
              key={`${now.platform}:${now.id}`}
              src={src}
              title={`${PLATFORM_LABEL[now.platform]} 인기 영상 ${at + 1}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
              allowFullScreen
              sandbox={EMBED_SANDBOX}
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          <div className="ast-sns-side">
            <button type="button" className="icon-btn" onClick={() => move(-1)} disabled={at <= 0} title="이전 영상" aria-label="이전 영상"><ChevronUp size={16} /></button>
            <span className="t-cap">{Math.min(at, items.length - 1) + 1} / {items.length}</span>
            <button type="button" className="icon-btn" onClick={() => move(1)} disabled={at >= items.length - 1} title="다음 영상" aria-label="다음 영상"><ChevronDown size={16} /></button>
          </div>
          <div className="ast-sns-cap">
            {now.channel && <b className="truncate">@{now.channel}</b>}
            {now.title && <span className="truncate">{now.title}</span>}
            {now.views != null && <span className="t-cap">조회 {viewsLabel(now.views)}</span>}
          </div>
        </div>
      ) : (
        <p className="t-cap ast-sns-empty">이 목록에는 영상이 없습니다.</p>
      )}
    </div>
  )
}

// SNS popular videos inside the assistant window (2026-11-30 대표 '아이폰 삭제하고 내비서와 통합해'):
// the Korea popular list, one portrait player at a time, no phone frame.
// 2026-11-30 대표 '마우스 스크롤로 이동 · 최신영상으로 실시간 변경': the mouse wheel moves between videos (a clear layer over
// the player catches it; one click lifts the layer so the player's own controls work), and the list is read again every
// 3 minutes while visible — newest collection first — keeping the video being watched in place.
// Plays only through each platform's own embed player in the sandbox; nothing opens a new window.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../lib/app'
import { EMBED_SANDBOX, mergePopular, mixedFeed, phoneFeed, PLATFORM_LABEL, viewsLabel, type Media, type Platform } from '../lib/mediaEmbed'

type Feed = 'hot' | Platform
const FEEDS: { key: Feed; label: string }[] = [
  { key: 'hot', label: '인기 모음' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'tiktok', label: 'TikTok' },
]
const REFRESH_MS = 3 * 60_000
const keyOf = (m: Media | null | undefined) => (m ? `${m.platform}:${m.id}` : '')
const clock = () => new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })

export default function AssistantSns() {
  const { api } = useApp()
  const [all, setAll] = useState<Media[] | null>(null)
  const [feed, setFeed] = useState<Feed>('hot')
  const [at, setAt] = useState(0)
  const [checked, setChecked] = useState('')
  const [hands, setHands] = useState(false)
  const nowKey = useRef('')
  const wheelAt = useRef(0)

  const feedOf = (list: Media[] | null, f: Feed) => (f === 'hot' ? mixedFeed(list ?? []) : phoneFeed(list ?? [], f))
  const feedRef = useRef(feed)
  feedRef.current = feed

  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.hidden) return
      api.listPopularMedia().then(rows => {
        if (!alive) return
        const next = mergePopular(rows, '', 120)
        setAll(next)
        setChecked(clock())
        // keep the video being watched; if it dropped out of the list, start from the newest
        const i = feedOf(next, feedRef.current).findIndex(m => keyOf(m) === nowKey.current)
        setAt(i >= 0 ? i : 0)
      }).catch(() => { if (alive) setAll(prev => prev ?? []) })
    }
    load()
    const t = window.setInterval(load, REFRESH_MS)
    const onShow = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', onShow)
    return () => { alive = false; window.clearInterval(t); document.removeEventListener('visibilitychange', onShow) }
  }, [api])

  const shown = FEEDS.filter(f => feedOf(all, f.key).length > 0)
  const items = feedOf(all, feed)
  const now = items[Math.min(at, items.length - 1)] ?? null
  nowKey.current = keyOf(now)
  const move = (d: number) => { setHands(false); setAt(i => Math.max(0, Math.min(items.length - 1, i + d))) }
  const onWheel = (e: React.WheelEvent) => {
    const t = Date.now()
    if (t - wheelAt.current < 350 || Math.abs(e.deltaY) < 8) return
    wheelAt.current = t
    move(e.deltaY > 0 ? 1 : -1)
  }
  const src = now ? (now.platform === 'youtube' ? `${now.embed}&autoplay=1&loop=1&playlist=${now.id}` : now.embed) : ''
  if (all === null) return <p className="t-cap ast-sns-empty">인기 영상을 불러오는 중…</p>
  if (!shown.length) return <p className="t-cap ast-sns-empty">지금 보여 드릴 인기 영상이 없습니다.</p>
  return (
    <div className="ast-sns" tabIndex={0} onWheel={onWheel} onMouseLeave={() => setHands(false)} onKeyDown={e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
      if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
    }}>
      <div className="ast-sns-feeds" role="group" aria-label="영상 고르기">
        {shown.map(f => (
          <button key={f.key} type="button" className={`chip${feed === f.key ? ' active' : ''}`} aria-pressed={feed === f.key} onClick={() => { setFeed(f.key); setAt(0); setHands(false) }}>{f.label}</button>
        ))}
      </div>
      {now ? (
        <div className="ast-sns-stage">
          <div className="ast-sns-player">
            <iframe
              key={keyOf(now)}
              src={src}
              title={`${PLATFORM_LABEL[now.platform]} 인기 영상 ${at + 1}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
              allowFullScreen
              sandbox={EMBED_SANDBOX}
              referrerPolicy="strict-origin-when-cross-origin"
            />
            {!hands && (
              <button type="button" className="ast-sns-wheel" onClick={() => setHands(true)} title="마우스 휠로 다음 · 이전 영상 · 누르면 재생 단추를 쓸 수 있습니다" aria-label="영상 조작하기" />
            )}
          </div>
          <div className="ast-sns-cap">
            {now.channel && <b className="truncate">@{now.channel}</b>}
            {now.title && <span className="truncate">{now.title}</span>}
            <span className="ast-sns-meta t-cap">
              <span>{Math.min(at, items.length - 1) + 1} / {items.length}{now.views != null ? ` · 조회 ${viewsLabel(now.views)}` : ''} · 휠로 넘기기</span>
              <span title="3분마다 새 목록을 확인합니다">최신 목록 {checked}</span>
            </span>
          </div>
        </div>
      ) : (
        <p className="t-cap ast-sns-empty">이 목록에는 영상이 없습니다.</p>
      )}
    </div>
  )
}

// 영상 보기 칸 (2026-11-28 대표 지시 '채팅방 자리에 유튜브와 인스타그램 틱톡을 볼 수 있는 첨부 파일과 같은 디자인의 화면 ·
// 화면 크기는 아이폰 · 아이패드 크기와 맥북 13인치로 변경할 수 있는 스위치'). The look follows the reference device the CEO sent:
// white body, dark screen with a status line, speaker grille, and a key pad (two large keys, two small).
// Videos play only through each platform's own embed player. Nothing is saved on the server; recent links stay in this browser.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Wifi } from 'lucide-react'
import './MediaDeck.css'
import { useApp } from '../lib/app'
import { DEVICES, fitScale, mediaInText, parseMedia, PLATFORM_LABEL, type Device, type Media } from '../lib/mediaEmbed'

const RECENT_KEY = 'wkly-media-recent'

const load = <T,>(k: string, d: T): T => {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? 'null')
    return v ?? d
  } catch {
    return d
  }
}
const store = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* 저장 못 해도 화면은 그대로 */
  }
}

const GO = [
  { key: 'youtube', label: 'YouTube', mark: '▶', url: 'https://www.youtube.com/' },
  { key: 'instagram', label: 'Instagram', mark: '◎', url: 'https://www.instagram.com/' },
  { key: 'tiktok', label: 'TikTok', mark: '♪', url: 'https://www.tiktok.com/' },
] as const

const clock = () => new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })

export default function MediaDeck() {
  const { api, toast } = useApp()
  // 2026-11-28 대표 '아이패드와 맥북은 삭제해': iPhone only
  const device: Device = 'iphone'
  const [now, setNow] = useState<Media | null>(null)
  const [recent, setRecent] = useState<Media[]>(() => load<Media[]>(RECENT_KEY, []).filter(m => m && m.embed))
  const [trend, setTrend] = useState<Media[] | null>(null)
  const [text, setText] = useState('')
  const [tab, setTab] = useState<Media['platform'] | null>(null)
  const [reload, setReload] = useState(0)
  const [time, setTime] = useState(clock())
  const area = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 300, h: 500 })

  useEffect(() => {
    const t = window.setInterval(() => setTime(clock()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  // screen space = whatever the dock leaves above the key pad
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // '지금 뜨는 영상': links in the two newest trend reports (YouTube ranking + TikTok · Instagram picks)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const list = (await api.listResearch()).filter(r => ['트렌드·밈', '트렌드'].includes(String(r.kind))).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 2)
        const bodies = await Promise.all(list.map(r => api.getResearch(r.id)))
        if (alive) setTrend(mediaInText(bodies.map(b => `${b?.source_url ?? ''}\n${b?.body ?? ''}`).join('\n'), 24))
      } catch {
        if (alive) setTrend([])
      }
    })()
    return () => {
      alive = false
    }
  }, [api])

  const play = (m: Media) => {
    setNow(m)
    setReload(0)
    setRecent(prev => {
      const next = [m, ...prev.filter(x => !(x.platform === m.platform && x.id === m.id))].slice(0, 12)
      store(RECENT_KEY, next)
      return next
    })
  }
  const open = (raw: string) => {
    const m = parseMedia(raw)
    if (!m) return toast('유튜브 · 인스타그램 · 틱톡 게시물 주소를 넣어 주세요.')
    setText('')
    play(m)
  }
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText()
      if (t) return open(t)
    } catch {
      /* 클립보드 권한이 없으면 입력 칸으로 */
    }
    setNow(null)
    window.setTimeout(() => document.querySelector<HTMLInputElement>('.md-input')?.focus(), 0)
  }

  const spec = DEVICES[device]
  const goSite = (url: string) => {
    const w = Math.min(spec.w, window.screen.availWidth - 40)
    const h = Math.min(spec.h, window.screen.availHeight - 60)
    const win = window.open(url, 'wkly-media-site', `popup=yes,width=${w},height=${h},left=${Math.max(0, window.screenX + 80)},top=${Math.max(0, window.screenY + 60)}`)
    if (!win) window.open(url, '_blank', 'noopener')
  }
  // 2026-11-28 대표 '각 기기의 사이즈에 맞게 화면이 반응하도록': the screen keeps the chosen device's shape, as large as the
  // space allows, and everything inside is laid out at that device's real size, then scaled down to fit
  const scale = fitScale(device, box.w, box.h)
  // tell the dock the widest this screen can be at the height available (the dock never needs to be wider)
  useEffect(() => {
    if (box.h <= 0) return
    window.dispatchEvent(new CustomEvent('wkly-media-fit', { detail: Math.round(Math.min(spec.w, (box.h * spec.w) / spec.h)) }))
  }, [box.h, spec.w, spec.h])
  const sw = Math.round(spec.w * scale)
  const sh = Math.round(spec.h * scale)

  return (
    <div className="md-deck" data-device={device}>
      <div className="md-body">
        <div className="md-area" ref={area}>
          <div className="md-screen" style={{ width: sw, height: sh }}>
            <div className="md-inner" style={{ width: spec.w, height: spec.h, transform: `scale(${scale})` }}>
            <div className="md-status">
              <span>{time}</span>
              <span className="md-live">
                <i aria-hidden="true" />
                {now ? PLATFORM_LABEL[now.platform] : '영상 보기'}
              </span>
              <span className="grow" />
              <span className="md-size">{spec.label}</span>
              <Wifi size={12} aria-hidden="true" />
            </div>
            {now ? (
              <div className="md-frame">
                <iframe
                  key={`${now.platform}:${now.id}:${reload}`}
                  src={now.embed}
                  title={`${PLATFORM_LABEL[now.platform]} 영상`}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : (
              <div className="md-home">
                <form
                  className="md-form"
                  onSubmit={e => {
                    e.preventDefault()
                    open(text)
                  }}
                >
                  <input className="md-input" value={text} onChange={e => setText(e.target.value)} placeholder="유튜브 · 인스타그램 · 틱톡 주소 붙여 넣기" aria-label="영상 주소" />
                  <button type="submit">열기</button>
                </form>
                {tab ? (
                  <>
                    <MediaList title={`${PLATFORM_LABEL[tab]} · 지금 뜨는 것`} items={(trend ?? []).filter(m => m.platform === tab)} onPlay={play} empty={trend === null ? '불러오는 중…' : `트렌드 · 밈 리서치에 ${PLATFORM_LABEL[tab]} 주소가 아직 없습니다. 게시물 주소를 붙여 넣으면 여기서 바로 봅니다.`} />
                    {recent.some(m => m.platform === tab) && <MediaList title="최근 본 것" items={recent.filter(m => m.platform === tab)} onPlay={play} />}
                    <button type="button" className="md-site" onClick={() => goSite(GO.find(g => g.key === tab)!.url)}>{PLATFORM_LABEL[tab]} 사이트 전체는 새 창으로 열기</button>
                  </>
                ) : (
                  <>
                    {recent.length > 0 && <MediaList title="최근 본 것" items={recent} onPlay={play} />}
                    <MediaList title="지금 뜨는 영상" items={trend ?? []} onPlay={play} empty={trend === null ? '불러오는 중…' : '트렌드 · 밈 리서치에 영상 주소가 아직 없습니다.'} />
                  </>
                )}
              </div>
            )}
            </div>
          </div>
        </div>
        <div className="md-mid">
          <span className="md-grille" aria-hidden="true" />
        </div>
        {/* 2026-11-28 대표 '틱톡 · 유튜브 · 인스타그램 아이콘을 아래에 · 인트라넷에서 화면을 볼 수 있도록': platform keys open that
            platform's videos inside the intranet screen (the sites' own home pages refuse to be shown inside another site) */}
        <div className="md-keys">
          {GO.map(g => (
            <button key={g.key} type="button" className={`md-key big md-plat ${g.key}${tab === g.key && !now ? ' on' : ''}`} onClick={() => { setNow(null); setTab(g.key) }} title={`${g.label} 영상을 이 화면에서 보기`}>
              <span className="md-cap"><span className="md-go-mark" aria-hidden="true">{g.mark}</span></span>
              <small>{g.label}</small>
            </button>
          ))}
          <button type="button" className="md-key" onClick={() => void paste()} title="복사한 주소를 바로 열기">
            <span className="md-cap sm"><i className="md-rec" /></span>
          </button>
          <button type="button" className="md-key" onClick={() => { setNow(null); setTab(null) }} title="멈추고 처음 화면으로" disabled={!now && !tab}>
            <span className="md-cap sm"><i className="md-stop" /></span>
          </button>
        </div>
      </div>
    </div>
  )
}

function MediaList({ title, items, onPlay, empty }: { title: string; items: Media[]; onPlay: (m: Media) => void; empty?: string }) {
  return (
    <section className="md-list">
      <h4>{title}</h4>
      {items.length === 0 && empty && <p className="md-empty">{empty}</p>}
      <div className="md-grid">
        {items.map(m => (
          <button key={`${m.platform}:${m.id}`} type="button" className="md-item" onClick={() => onPlay(m)} title={m.url}>
            {m.thumb ? <img src={m.thumb} alt="" loading="lazy" /> : <span className={`md-ph ${m.platform}`}>{PLATFORM_LABEL[m.platform]}</span>}
            <span className="md-tag">{PLATFORM_LABEL[m.platform]}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

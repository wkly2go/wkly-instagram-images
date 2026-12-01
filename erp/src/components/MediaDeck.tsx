// 영상 보기 칸 (2026-11-28 대표 지시 '채팅방 자리에 유튜브와 인스타그램 틱톡을 볼 수 있는 첨부 파일과 같은 디자인의 화면 ·
// 화면 크기는 아이폰 · 아이패드 크기와 맥북 13인치로 변경할 수 있는 스위치'). The look follows the reference device the CEO sent:
// white body, dark screen with a status line, speaker grille, and a key pad (two large keys, two small).
// Videos play only through each platform's own embed player. Nothing is saved on the server; recent links stay in this browser.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BatteryFull, CalendarDays, Camera, ClipboardCheck, FolderKanban, ListChecks, ChevronDown, ChevronLeft, ChevronUp, Flame, Maximize2, MessageCircle, Music2, PanelLeftClose, Play, Signal, UserRound, Wifi } from 'lucide-react'
import './MediaDeck.css'
import { useApp } from '../lib/app'
import { PhoneBrief } from './PhoneBrief'
import { Link } from '../lib/router'
import { QUICK_OPEN_ROOM } from '../lib/chat'
import { DEVICES, fitScale, EMBED_SANDBOX, mergePopular, mixedFeed, OUR_ACCOUNTS, oursBlocked, oursFeed, phoneFeed, PLATFORM_LABEL, viewsLabel, type Device, type Media, type Platform } from '../lib/mediaEmbed'

const KEYS: Platform[] = ['youtube', 'instagram', 'tiktok']
const TAB_KEY = 'wkly-media-tab'
const FEED_NAME: Record<Platform, string> = { youtube: 'Shorts', instagram: 'Reels', tiktok: 'TikTok' }
// 아이폰처럼: 홈 화면의 앱을 눌러 열고, 아래 홈 막대를 누르거나 위로 밀면 홈으로 (2026-11-29 대표 '실제 아이폰을 사용하는 것 같은 화면 구성과 기능')
type PhoneApp = 'home' | 'chat' | 'hot' | Platform
const APP_KEY = 'wkly-phone-app'
const APPS: { key: Exclude<PhoneApp, 'home'>; label: string; icon: ReactNode }[] = [
  { key: 'chat', label: '채팅', icon: <MessageCircle size={30} /> },
  { key: 'hot', label: '인기 모음', icon: <Flame size={30} /> },
  { key: 'youtube', label: 'YouTube', icon: <Play size={30} /> },
  { key: 'instagram', label: 'Instagram', icon: <Camera size={30} /> },
  { key: 'tiktok', label: 'TikTok', icon: <Music2 size={30} /> },
]
/** 일반 기능 — 늘 보임 (영상 앱이 빠져도 홈 화면이 비지 않게) */
const GENERAL: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/my', label: '내 업무', icon: <ListChecks size={26} /> },
  { to: '/projects', label: '프로젝트', icon: <FolderKanban size={26} /> },
  { to: '/approvals', label: '보고서', icon: <ClipboardCheck size={26} /> },
  { to: '/projects?view=calendar', label: '일정', icon: <CalendarDays size={26} /> },
]
const today = () => new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })
const clock = () => new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })

/**
 * 2026-11-28 대표 '모든 sns는 우리 인트라넷에서 볼 수 있도록 · 다른 크롬에서 열리게 만들지 마 · 최고 인기 있는 컨텐츠만 ·
 * 릴스와 쇼츠를 핸드폰으로 보는 것 같은 구성': one video fills the phone screen; ▲ ▼ (or the arrow keys · mouse wheel on the
 * rail) move through the popular list like swiping a shorts feed. Nothing opens a new window. The list is the popular
 * videos already collected in the 트렌드 · 밈 research (YouTube popular ranking · TikTok / Instagram picks).
 */
export default function MediaDeck({ chat, unread = 0, settings, fullTo, onFold }: { chat?: ReactNode; unread?: number; settings?: ReactNode; fullTo?: string; onFold?: () => void }) {
  const { api } = useApp()
  const [app, setApp] = useState<PhoneApp>(() => { try { const v = localStorage.getItem(APP_KEY) as PhoneApp | null; return v && (v === 'home' || APPS.some(a => a.key === v)) ? v : 'home' } catch { return 'home' } })
  const dragY = useRef<number | null>(null)
  const device: Device = 'iphone'
  const [all, setAll] = useState<Media[] | null>(null)
  const [tab, setTab] = useState<Platform>(() => {
    try {
      const v = localStorage.getItem(TAB_KEY) as Platform | null
      return v && KEYS.includes(v) ? v : 'youtube'
    } catch {
      return 'youtube'
    }
  })
  const [at, setAt] = useState(0)
  const [mine, setMine] = useState(false)
  const [slide, setSlide] = useState(0)
  const [time, setTime] = useState(clock())
  const area = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 300, h: 500 })

  useEffect(() => {
    const t = window.setInterval(() => setTime(clock()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // videos are fetched only once a video app is opened — the dock is always the phone now, so home · chat must stay free
  const wantVideos = app !== 'home' && app !== 'chat'
  const asked = useRef(false)
  useEffect(() => {
    if (!wantVideos || asked.current) return
    asked.current = true
    let alive = true
    void (async () => {
      try {
        // 2026-11-28 대표 '우리 리서치만 보여주는 게 아니고 우리나라에서 인기 있는 것들로': the Korea popular list first
        // (YouTube chart · weekly Korean shorts · Instagram / TikTok picks), then links found in our trend research.
        const [popular, research] = await Promise.all([
          api.listPopularMedia().catch(() => []),
          (async () => {
            const list = (await api.listResearch()).filter(r => ['트렌드·밈', '트렌드'].includes(String(r.kind))).sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 4)
            const bodies = await Promise.all(list.map(r => api.getResearch(r.id)))
            return bodies.map(body => `${body?.source_url ?? ''}\n${body?.body ?? ''}`).join('\n')
          })().catch(() => ''),
        ])
        if (alive) setAll(mergePopular(popular, research, 120))
      } catch {
        if (alive) setAll([])
      }
    })()
    return () => {
      alive = false
      asked.current = false
    }
  }, [api, wantVideos])

  // 2026-11-29 대표 '인기컨텐츠를 못 불러오면 제외시키고 채팅과 일반 기능을 노출시켜': the home screen asks once for
  // the popular list (one read) and shows a video app only when it has something to play.
  const [light, setLight] = useState<Media[] | null>(null)
  useEffect(() => {
    let alive = true
    api.listPopularMedia().then(list => { if (alive) setLight(mergePopular(list, '', 120)) }).catch(() => { if (alive) setLight([]) })
    return () => { alive = false }
  }, [api])
  const known = all ?? light
  const has = (k: PhoneApp) => k === 'chat' ? !!chat : !known ? false : k === 'hot' ? mixedFeed(known).length > 0 : phoneFeed(known, k as Platform).length > 0 || oursFeed(known, k as Platform).length > 0
  const apps = APPS.filter(a => has(a.key))
  useEffect(() => {
    if (known && app !== 'home' && app !== 'chat' && !has(app)) setApp('home')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, app])

  const hot = app === 'hot'
  const items = hot ? mixedFeed(all ?? []) : mine ? oursFeed(all ?? [], tab) : phoneFeed(all ?? [], tab)
  const now = items[Math.min(at, items.length - 1)] ?? null
  const move = (d: number) => { setSlide(0); setAt(i => Math.max(0, Math.min(items.length - 1, i + d))) }
  const slides = now?.slides ?? null
  const shown = slides ? slides[Math.min(slide, slides.length - 1)] : null
  const blocked = mine ? oursBlocked(all ?? [], tab) : 0
  const pick = (p: Platform) => {
    setTab(p)
    setAt(0)
    setSlide(0)
    setMine(false)
    try {
      localStorage.setItem(TAB_KEY, p)
    } catch {
      /* 저장 못 해도 화면은 그대로 */
    }
  }
  // 2026-11-29 대표 '전단계로 돌아가기가 없어 만들고': the steps taken so far, so the back button returns one step
  const trail = useRef<PhoneApp[]>([])
  const show = (a: PhoneApp) => {
    if (a === 'hot') { setAt(0); setSlide(0); setMine(false) } else if (a !== 'home' && a !== 'chat') pick(a)
    setApp(a)
    try { localStorage.setItem(APP_KEY, a) } catch { /* 저장 못 해도 화면은 그대로 */ }
  }
  const open = (a: PhoneApp) => {
    if (a === app) return
    if (a === 'home') trail.current = []
    else trail.current = [...trail.current.filter(x => x !== a), app].slice(-8)
    show(a)
  }
  const back = () => show(trail.current.pop() ?? 'home')
  // '내 비서' 등 바깥에서 방을 열어 달라고 하면 채팅 앱을 띄운다 (방 고르기는 QuickChat 이 받음)
  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => {
    if (!chat) return
    const on = () => openRef.current('chat')
    window.addEventListener(QUICK_OPEN_ROOM, on)
    return () => window.removeEventListener(QUICK_OPEN_ROOM, on)
  }, [!!chat])
  const video = app !== 'home' && app !== 'chat'
  const wheelAt = useRef(0)
  const ours = OUR_ACCOUNTS[tab]

  const spec = DEVICES[device]
  const scale = fitScale(device, box.w, box.h)
  useEffect(() => {
    if (box.h <= 0) return
    window.dispatchEvent(new CustomEvent('wkly-media-fit', { detail: Math.round(Math.min(spec.w, (box.h * spec.w) / spec.h)) }))
  }, [box.h, spec.w, spec.h])
  const sw = Math.round(spec.w * scale)
  const sh = Math.round(spec.h * scale)
  // shorts-style playback: start by itself; YouTube needs these flags, the other players start on their own or on a tap
  const src = now ? (now.platform === 'youtube' ? `${now.embed}&autoplay=1&loop=1&playlist=${now.id}` : now.embed) : ''

  return (
    <div
      className="md-deck"
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
        if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
      }}
    >
      <div className="md-body">
        <div className="md-area" ref={area}>
          <div className="md-screen" style={{ width: sw, height: sh, borderRadius: Math.round(52 * scale) }}>
            <div className={`md-inner md-app-${video ? 'video' : app}`} style={{ width: spec.w, height: spec.h, transform: `scale(${scale})` }}>
              <div className="md-status" aria-hidden="true">
                <span className="md-time">{time}</span>
                <span className="md-island" />
                <span className="md-sys">
                  <Signal size={17} />
                  <Wifi size={17} />
                  <BatteryFull size={24} />
                </span>
              </div>
              {/* 2026-11-30 대표 '창 축소하는 버튼을 넣어줘': always-visible fold button (top right, every app) */}
              {onFold && (
                <button type="button" className="md-fold" onClick={onFold} title="아이폰 칸 접기" aria-label="아이폰 칸 접기">
                  <PanelLeftClose size={18} />
                </button>
              )}
              {app !== 'home' && (
                <button type="button" className="md-back" onClick={back} title="전 단계로 돌아가기" aria-label="전 단계로 돌아가기">
                  <ChevronLeft size={20} />
                </button>
              )}
              {app === 'home' && (
                <div className="md-springboard">
                  <div className="md-widget" aria-hidden="true"><span>{today()}</span><b>{time}</b></div>
                  {/* 2026-11-29 대표 '아이폰에 오늘의 날씨와 오늘의 일정을 브리핑 자료로 노출시켜' */}
                  <PhoneBrief />
                  {/* 2026-11-29 대표 '아이폰 상단의 아이템들을 삭제하고 아이폰 안에 넣어': what used to sit above the phone */}
                  <div className="md-tools" role="group" aria-label="도구">
                    {GENERAL.map(g => (
                      <Link key={g.to} to={g.to} className="md-appicon md-tool" title={`${g.label} 열기`}><span className="md-appglyph">{g.icon}</span><em>{g.label}</em></Link>
                    ))}
                    {settings && <span className="md-appicon md-tool">{settings}<em>비서 설정</em></span>}
                    {fullTo && <Link to={fullTo} className="md-appicon md-tool" title="방 만들기 · 나중에 보기 · 스레드는 전체 화면에서"><span className="md-appglyph"><Maximize2 size={24} /></span><em>채팅 크게</em></Link>}
                    {onFold && <button type="button" className="md-appicon md-tool" onClick={onFold} title="아이폰 칸 접기" aria-label="아이폰 칸 접기"><span className="md-appglyph"><PanelLeftClose size={24} /></span><em>접기</em></button>}
                  </div>
                  <div className="md-dock" role="group" aria-label="앱">
                    {apps.map(a => (
                      <button key={a.key} type="button" className="md-appicon" onClick={() => open(a.key)} title={`${a.label} 열기`}>
                        <span className="md-appglyph">{a.icon}{a.key === 'chat' && unread > 0 && <i className="md-badge">{unread > 99 ? '99+' : unread}</i>}</span>
                        <em>{a.label}</em>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {app === 'chat' && <div className="md-chatapp quick q2">{chat}</div>}
              {video && !hot && <button type="button" className={`md-ours${mine ? ' on' : ''}`} onClick={() => { setMine(v => !v); setAt(0); setSlide(0) }} aria-pressed={mine} title={mine ? `${PLATFORM_LABEL[tab]} 한국 인기 영상으로` : `우리 ${PLATFORM_LABEL[tab]} 계정 보기${ours ? ` — ${ours.name}` : ''}`}>
                {mine ? <Flame size={20} /> : <UserRound size={20} />}
              </button>}
              {!video ? null : now ? (
                <div className="md-frame">
                  {shown && slides ? (
                    <div className="md-native">
                      {shown.kind === 'video' ? (
                        <video key={shown.url} src={shown.url} autoPlay loop playsInline controls controlsList="nodownload noremoteplayback" disablePictureInPicture />
                      ) : (
                        <img className="md-photo" key={shown.url} src={shown.url} alt={now.title ?? ''} referrerPolicy="no-referrer" draggable={false} />
                      )}
                      {slides.length > 1 && (
                        <>
                          <button type="button" className="md-side prev" onClick={() => setSlide(i => Math.max(0, i - 1))} disabled={slide <= 0} title="앞 장" aria-label="앞 장" />
                          <button type="button" className="md-side next" onClick={() => setSlide(i => Math.min(slides.length - 1, i + 1))} disabled={slide >= slides.length - 1} title="다음 장" aria-label="다음 장" />
                          <span className="md-dots" aria-hidden="true">{slides.map((_, i) => <i key={i} className={i === Math.min(slide, slides.length - 1) ? 'on' : ''} />)}</span>
                        </>
                      )}
                    </div>
                  ) : (
                  <iframe
                    key={`${now.platform}:${now.id}`}
                    src={src}
                    title={`${PLATFORM_LABEL[now.platform]} 인기 영상 ${at + 1}`}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
                    allowFullScreen
                    sandbox={EMBED_SANDBOX}
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                  )}
                  <div className="md-cap-top">
                    <b>{hot ? `인기 모음 · ${FEED_NAME[now.platform]}` : FEED_NAME[tab]}</b>
                    <span>{hot ? '한국 인기' : mine ? `우리 계정${ours ? ` ${ours.name}` : ''}` : '한국 인기'} · {Math.min(at, items.length - 1) + 1} / {items.length}</span>
                    {blocked > 0 && <span>릴스 {blocked}편은 음원 때문에 인스타그램 밖에서 재생이 막혀 뺐습니다</span>}
                  </div>
                  {(now.title || now.channel) && (
                    <div className="md-cap-bottom">
                      {now.channel && <b>@{now.channel}</b>}
                      {now.title && <p>{now.title}</p>}
                      {now.views != null && <span>조회 {viewsLabel(now.views)}</span>}
                    </div>
                  )}
                  <div
                    className="md-rail"
                    onWheel={e => {
                      const t = Date.now()
                      if (t - wheelAt.current < 350 || Math.abs(e.deltaY) < 8) return
                      wheelAt.current = t
                      move(e.deltaY > 0 ? 1 : -1)
                    }}
                  >
                    <button type="button" onClick={() => move(-1)} disabled={at <= 0} title="이전 영상" aria-label="이전 영상"><ChevronUp size={22} /></button>
                    <button type="button" onClick={() => move(1)} disabled={at >= items.length - 1} title="다음 영상" aria-label="다음 영상"><ChevronDown size={22} /></button>
                  </div>
                </div>
              ) : (
                <div className="md-home">
                  <p className="md-empty">{all === null ? '영상을 불러오는 중…' : mine ? (ours ? `우리 ${PLATFORM_LABEL[tab]} 게시물을 아직 받지 못했습니다. 3시간마다 자동으로 채워집니다.` : `우리 ${PLATFORM_LABEL[tab]} 계정이 아직 등록되지 않았습니다. 계정 이름을 알려 주시면 연결합니다.`) : `${PLATFORM_LABEL[tab]} 한국 인기 영상을 아직 받지 못했습니다. 하루 두 번 자동으로 채워집니다.`}</p>
                </div>
              )}
              <button type="button" className="md-homebar" disabled={app === 'home'} onClick={() => open('home')} title="홈 화면으로 (누르거나 위로 밀기)" aria-label="홈 화면으로"
                onPointerDown={e => { dragY.current = e.clientY; (e.target as HTMLElement).setPointerCapture?.(e.pointerId) }}
                onPointerUp={e => { if (dragY.current !== null && dragY.current - e.clientY > 24) open('home'); dragY.current = null }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

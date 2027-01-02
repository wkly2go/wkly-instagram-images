// 릴스 편집: 왼쪽 장면 · 가운데 화면과 시간표 · 오른쪽 고칠 것 (2026-12-23 대표 '켄바와 같은 기능의 컨텐츠 제작소를 만들어' · '릴스를 포함하고')
//  - 고치면 저절로 저장. '이대로 만들기'를 눌러야 맥이 영상을 새로 만들고, 앞 완성본은 그대로 남는다
//  - 흔들림 잡기 · 색 맞추기 · 얼굴 흐리기는 완성본에서만 보인다
import { GUIDE, isGuide, MANUAL_NOTE } from '../../../supabase/functions/video-worker/manual.ts'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Clapperboard, Mic, MousePointer2, Pause, Play, Plus, Redo2, Trash2, Type, Undo2 } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp } from '../../lib/app'
import { useRouter } from '../../lib/router'
import { photosOf, pickCover } from '../../lib/studio/reelCovers'
import { blockAt, cutAt, drawCover, drawReel, loadReelArt, seconds, type Item } from '../../lib/studio/reelDraw'
import { ICONS, isTwo, topOf } from '../../lib/studio/reelTwo'
import { STITLE } from '../../lib/studio/reelSeries'
import { addBlock, addShot, canDrop, canMove, CARDS, clipSeconds, clock, dropBlock, filmAt, FPS, fresh, HITS, homeSpot, MAX_BLOCKS, MAX_SHOTS, MAX_TEXTS, moveBlock, MUTES, newCard, openPlan, planProblem, resetSpot, ROLE, setBlock, setSay, setSeconds, setShot, setSpot, setTop, showAll, shown, spotOf, spreadSpot, timeline, toRecord, trimShot, type CoverPhoto, type HitSound, type ItemId, type ReelCard, type ReelPlan, type ReelStep, type Spot } from '../../lib/studio/reelEdit'
import { FrameStrip, ReelPlayer } from '../../lib/studio/reelPlayer'
import { reelBody } from '../../lib/studio/templates'
import { FACT_NAMES, roleLabel, type VideoEditJob } from '../../lib/videoEditsApi'
import { Button, Empty, ViewTabs } from '../ui'
import { CoverFields, CoverPicker, useCoverPhotos } from './CoverPicker'
import { ReelCanvas, type Typing } from './ReelCanvas'
import { ReelCuts, ReelTrim } from './ReelCuts'
import { useWide } from './desk/wide'
import { SaveTemplate } from './SaveTemplate'
import './ReelEditor.css'

/** 질문으로 여는 릴스의 두 줄 제목 자리 (reelTwo.ts TITLE_Y) */
const TITLES = [{ key: 'title', y: 275, h: 124 }, { key: 'place', y: 401, h: 124 }]
const SERIES_TITLES = STITLE.map((t, i) => ({ key: i ? 'place' : 'title', ...t }))
const LIST = '/review?m=video'

export function ReelEditor({ id }: { id: string }) {
  const { api, version, bump } = useApp()
  const { navigate } = useRouter()
  const [job, setJob] = useState<VideoEditJob | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const open = useRef('')
  useEffect(() => {
    let live = true
    api.videoJobs().then(list => {
      if (!live) return
      const j = list.find(x => x.id === id)
      if (!j) { setError('지웠거나 찾을 수 없는 영상입니다.'); return }
      setError(null)
      // 고치는 동안에는 뒤에서 새로 읽은 것으로 바꾸지 않는다
      if (open.current !== `${id}-${round}`) { setJob(j); if (j.status === '멘트 확인') open.current = `${id}-${round}` }
    }).catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, id, version, round])
  const waiting = job?.status === '대기' || job?.status === '편집 중'
  useEffect(() => {
    if (!waiting) return
    const t = window.setInterval(() => { if (!document.hidden) bump() }, 20_000)
    return () => window.clearInterval(t)
  }, [waiting, bump])
  const back = <Button kind="outline" size="sm" onClick={() => navigate(LIST)}>목록으로</Button>
  if (error) return <Empty>{error} {back}</Empty>
  if (!job) return <Empty>불러오는 중</Empty>
  if (waiting) return <Empty>{job.script_ok_at ? '맥이 영상을 만들고 있습니다. 끝나면 알림이 옵니다.' : '맥이 편집할 화면을 준비하고 있습니다. 준비되면 여기에 열립니다.'} {back}</Empty>
  const plan = job.status === '멘트 확인' ? openPlan(job.plan) : null
  if (!plan) return <Empty>{job.status === '멘트 확인' ? '예전 방식으로 만든 요청이라 화면에서 고칠 수 없습니다.' : `'${job.status}' 상태라 고칠 수 없습니다.`} {back}</Empty>
  return <Editor key={`${id}-${round}`} job={job} start={plan} onReload={() => setRound(round + 1)} />
}

type Saved = '저장됨' | '저장 중' | '저장 전' | '겹침' | '실패'
type Side = '장면' | '모양과 소리' | '커버'

function Editor({ job, start, onReload }: { job: VideoEditJob; start: ReelPlan; onReload: () => void }) {
  const { api, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [plan, setPlanState] = useState(start)
  const [saved, setSaved] = useState<Saved>('저장됨')
  const [side, setSide] = useState<Side>('장면')
  const [n, setN] = useState(0)
  const [cut, setCut] = useState(0)
  const [picked, setPicked] = useState<ItemId | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [playing, setPlaying] = useState(false)
  const { wide, button, over } = useWide()
  const [placing, setPlacing] = useState(false)
  const [shelf, setShelf] = useState<'swap' | 'add' | 'block' | null>(null)
  const [sending, setSending] = useState(false)
  const [film, setFilm] = useState<'없음' | '받는 중' | '준비됨' | '실패'>(start.proxy?.path ? '받는 중' : '없음')
  const [sound, setSound] = useState<'받는 중' | '준비됨' | '실패'>('받는 중')
  const [strip, setStrip] = useState<FrameStrip | null>(null)
  const timing = useMemo(() => timeline(plan), [plan])
  const block = plan.blocks[n], time = timing.blocks[n], two = isTwo(plan), series = plan.series, titlesAt = series ? SERIES_TITLES : TITLES, problem = planProblem(plan), record = toRecord(plan)

  // ── 저절로 저장: 마지막으로 고친 뒤 1초. 저장 중에 또 고치면 이어서 한 번 더
  const now = useRef({ plan: start, rev: job.rev ?? 0 })
  const dirty = useRef(false), stuck = useRef(false), going = useRef<Promise<boolean> | null>(null), timer = useRef(0)
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    going.current ??= (async () => {
      await Promise.resolve()
      try {
        while (dirty.current && !stuck.current) {
          dirty.current = false
          setSaved('저장 중')
          now.current.rev = await api.videoPlanSave(job.id, now.current.rev, now.current.plan, false)
        }
        if (!stuck.current) setSaved('저장됨')
        return !stuck.current
      } catch (e) {
        dirty.current = true
        const msg = friendlyError(e)
        if (/먼저 고쳤|고칠 수 있는 요청이 아/.test(msg)) { stuck.current = true; setSaved('겹침') } else { setSaved('실패'); toast(msg) }
        return false
      } finally { going.current = null }
    })()
    return going.current
  }, [api, job.id, toast])
  // ── 되돌리기: 한 번 끄는 동안과 이어서 적는 글은 한 번으로 묶음
  const past = useRef<ReelPlan[]>([]), ahead = useRef<ReelPlan[]>([]), last = useRef({ tag: '', t: 0 })
  const put = (p: ReelPlan) => { now.current.plan = p; setPlanState(p); dirty.current = true; if (!stuck.current) setSaved('저장 전'); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 1000) }
  const change = (fn: (p: ReelPlan) => ReelPlan, tag = '') => {
    const was = now.current.plan, next = fn(was), t = Date.now()
    if (next === was || sending) return
    if (!tag || last.current.tag !== tag || (!tag.startsWith('drag') && t - last.current.t > 800)) past.current = [...past.current.slice(-59), was]
    last.current = { tag, t }
    ahead.current = []
    put(next)
  }
  const step = (from: typeof past, to: typeof past) => {
    const p = from.current.at(-1)
    if (!p || sending) return
    from.current = from.current.slice(0, -1)
    to.current = [...to.current, now.current.plan]
    last.current = { tag: '', t: 0 }
    setPicked(null); setCut(0)
    setN(i => Math.min(i, p.blocks.length - 1))
    put(p)
  }
  const undo = () => step(past, ahead), redo = () => step(ahead, past)
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { void flush(); e.preventDefault() } }
    window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('beforeunload', warn); if (dirty.current) void flush() }
  }, [flush])

  // ── 화면
  const canvas = useRef<HTMLCanvasElement>(null), head = useRef<HTMLElement>(null), told = useRef<HTMLSpanElement>(null), spot = useRef<HTMLElement>(null), bar = useRef<HTMLDivElement>(null)
  const view = useRef({ timing, n: 0, cover: false, shots: [] as (ImageBitmap | null)[] })
  view.current.timing = timing
  view.current.cover = side === '커버'
  const player = useRef<ReelPlayer | null>(null), drawn = useRef(false)
  const paint = useCallback((f: number, source: CanvasImageSource | null) => {
    const x = canvas.current?.getContext('2d'), v = view.current
    if (!x || !drawn.current) return
    x.setTransform(2 / 3, 0, 0, 2 / 3, 0, 0)
    if (v.cover) { drawCover(x, now.current.plan, v.shots); setItems([]); return }
    const list = drawReel(x, now.current.plan, v.timing, f, source)
    if (now.current.plan.series && f < 3) drawCover(x, now.current.plan, v.shots) // 맨 앞 세 프레임은 썸네일이 될 커버
    if (head.current) head.current.style.left = `${f / v.timing.total * 100}%`
    if (spot.current) { const t = v.timing.blocks[v.n], k = t ? (f - t.start) / (t.end - t.start) : -1; spot.current.style.left = `${k * 100}%`; spot.current.hidden = k < 0 || k > 1 }
    if (told.current) told.current.textContent = `${clock(f)} / ${clock(v.timing.total)}`
    const p = player.current, b = blockAt(v.timing, f)
    if (p?.playing) { if (b >= 0 && b !== v.n) { v.n = b; setN(b); setCut(0) } } else setItems(list)
  }, [])
  useEffect(() => {
    const p = new ReelPlayer(now.current.plan, timeline(now.current.plan), paint, () => setPlaying(false)), gone = new AbortController()
    player.current = p
    let made: FrameStrip | null = null, url = ''
    loadReelArt().then(() => { if (gone.signal.aborted) return; drawn.current = true; const first = timeline(now.current.plan).blocks[0], at = first.intro ? first.intro.end + 12 : first.start + 4; p.seek(at); setCut(cutAt(first, at).index) }).catch(() => toast('글꼴과 로고를 불러오지 못했습니다. 새로 고쳐 주세요.'))
    const get = async (path: string) => { const r = await fetch(path, { signal: gone.signal }); if (!r.ok) throw new Error(String(r.status)); return r }
    const { proxy, voice_track: track } = now.current.plan
    if (proxy?.path) void (async () => {
      try {
        const blob = await (await get(await api.videoPreviewUrl(proxy.path))).blob()
        if (gone.signal.aborted) return
        url = URL.createObjectURL(blob)
        p.open(url); made = new FrameStrip(url); setStrip(made); setFilm('준비됨')
      } catch { if (!gone.signal.aborted) setFilm('실패') }
    })()
    void (async () => {
      try {
        const [voice, hits] = await Promise.all([track ? api.videoPreviewUrl(track).then(get).then(r => r.arrayBuffer()) : null, get('/studio/reel/sounds.m4a?v=2').then(r => r.arrayBuffer())])
        if (gone.signal.aborted) return
        await p.hear(voice, hits)
        if (!gone.signal.aborted) setSound('준비됨')
      } catch { if (!gone.signal.aborted) setSound('실패') }
    })()
    return () => { gone.abort(); p.close(); made?.close(); player.current = null; if (url) URL.revokeObjectURL(url) }
  }, [api, paint, toast])
  useEffect(() => { player.current?.set(plan, timing) }, [plan, timing, side, wide])
  // 커버 사진: 함께 온 사진 묶음에 있으면 그것으로, 없으면 편집용 영상에서
  const photoOf = useCoverPhotos(plan.photos), [big, setBig] = useState<Map<string, ImageBitmap>>(new Map()), [cell, setCell] = useState(0)
  const faces = photosOf(plan.cover), spots = faces.map(p => `${p.clip}:${p.start}`).join(' ')
  const faceOf = (p: CoverPhoto) => big.get(`${p.clip}:${p.start}`) ?? photoOf(p)
  view.current.shots = faces.map(faceOf)
  useEffect(() => {
    if (!strip || side !== '커버') return
    let live = true
    for (const spot of spots.split(' ')) { const [clip, at] = spot.split(':').map(Number); void strip.get(filmAt(now.current.plan, clip, at), true).then(b => { if (live && b) setBig(m => (m.has(spot) ? m : new Map(m).set(spot, b))) }) }
    return () => { live = false }
  }, [strip, side, spots])
  useEffect(() => { if (side === '커버') player.current?.set(now.current.plan, view.current.timing) }, [side, big, photoOf])

  const seek = (f: number) => {
    const p = player.current
    if (!p) return
    p.seek(f)
    const b = blockAt(view.current.timing, p.frame), c = b < 0 ? 0 : cutAt(view.current.timing.blocks[b], p.frame).index
    if (b >= 0) { view.current.n = b; setN(b); setCut(c) }
  }
  /** 장면으로 가기: 이름과 자막이 함께 보이는 때로 */
  const go = (i: number, c = -1) => {
    const t = timeline(now.current.plan).blocks[i], from = c > 0 ? t.cuts[Math.min(c, t.cuts.length - 1)].at + 2 : c === 0 ? t.start + 2 : Math.min(t.end - 12, Math.max(t.note?.at ?? 0, t.says[0]?.at ?? 0, t.intro?.end ?? t.start) + 10)
    view.current.n = i
    setN(i); setCut(cutAt(t, from).index); setPicked(null); setPlacing(false); setShelf(null)
    if (side === '커버') setSide('장면')
    requestAnimationFrame(() => player.current?.seek(from))
  }
  const play = () => { const p = player.current; if (!p || side === '커버') return; if (p.playing) p.pause(); else { setPicked(null); setPlacing(false); setPlaying(true); void p.play() } }
  const slide = (e: { clientX: number }) => { const r = bar.current!.getBoundingClientRect(); setPicked(null); seek((e.clientX - r.left) / r.width * timing.total) }

  // ── 고치기
  /** 왼쪽 목록에서 끌고 있는 장면 (아이템 장면끼리만 순서를 바꾼다) */
  const [haul, setHaul] = useState<{ from: number; to: number } | null>(null), lift = useRef<{ i: number; x: number; y: number } | null>(null), skip = useRef(false)
  const field = useRef<Record<string, HTMLElement | null>>({})
  const keep = (key: string) => (el: HTMLElement | null) => { field.current[key] = el }
  const pick = (id: ItemId | null) => { if (playing) player.current?.pause(); setPicked(id); if (id) setSide('장면') }
  // 화면 위에서 바로 적기: 어느 글인지와 처음 누른 자리만 기억하고, 값은 늘 지시서에서
  const [typing, setTyping] = useState<{ key: string; box: Typing['box'] } | null>(null)
  /** 직접 쓰는 릴스의 안내 글은 칸에 넣지 않고 흐린 안내로만 (그대로 두면 만들지 못함) */
  const wrote = (s: string) => (isGuide(s) ? '' : s), hint = (s: string) => (isGuide(s) ? s.replace(GUIDE, '').trim() : undefined)
  const words = (key: string): Omit<Typing, 'box'> | null => {
    if (key === 'title') return { key, name: two ? '제목 첫 줄' : '제목', value: two ? topOf(plan, block)[0] : plan.title, max: 18 }
    if (key === 'place') return { key, name: '제목 둘째 줄', value: topOf(plan, block)[1], max: 18 }
    if (key === 'sub') return { key, name: '멘트', value: wrote(block.say), max: 90, long: true }
    if (key === 'label') return { key, name: '이름', value: block.label, max: 14 }
    const t = key.startsWith('text') ? block.texts?.[Number(key.slice(4))] : undefined
    return t ? { key, name: '더한 글', value: t.s, max: 40 } : null
  }
  const type = (v: string) => {
    const key = typing!.key
    if (key === 'title' || key === 'place') change(p => setTop(p, n, key === 'place' ? 1 : 0, v), `${key}${n}`)
    else if (key === 'sub') change(p => setSay(p, n, v), `say${n}`)
    else if (key === 'label') change(p => setBlock(p, n, { label: v }), `label${n}`)
    else change(p => setBlock(p, n, { texts: p.blocks[n].texts!.map((x, j) => (`text${j}` === key ? { ...x, s: v } : x)) }), `${key}-${n}`)
  }
  const edit = (id: ItemId) => {
    if (id === 'here') return
    const key = id === 'note' ? (two || block.role === 'space' ? 'label' : block.role === 'close' ? '' : 'title') : id, item = items.find(i => i.id === id)
    setSide('장면')
    if (key && item && words(key)) setTyping({ key, box: item })
    else requestAnimationFrame(() => field.current[id === 'note' ? 'label' : id]?.focus())
  }
  const move = (id: ItemId, part: Spot, tag: string) => change(p => setSpot(p, n, id, part), tag)
  const hide = (id: ItemId) => {
    setPicked(null)
    if (id === 'point') change(p => setBlock(p, n, { nopoint: true }))
    else if (id === 'here') change(p => setBlock(p, n, { here: undefined }))
    else if (id.startsWith('text')) change(p => setBlock(p, n, { texts: p.blocks[n].texts?.filter((_, i) => i !== Number(id.slice(4))) }))
    else change(p => setSpot(p, n, id, { off: true }))
  }
  const addText = () => {
    const i = block.texts?.length ?? 0
    change(p => setBlock(p, n, { texts: [...(p.blocks[n].texts ?? []), { s: '새 글', x: 58, y: 1060 + i * 110 }] }))
    setSide('장면'); setPicked(`text${i}`)
    requestAnimationFrame(() => { const el = field.current[`text${i}`] as HTMLInputElement | null; el?.focus(); el?.select() })
    if (blockAt(timing, player.current?.frame ?? 0) !== n) go(n)
  }
  const point = (x: number, y: number) => {
    const shot = cutAt(time, player.current?.frame ?? time.start).index
    change(p => setBlock(p, n, { nopoint: undefined, point: { shot, x: Math.min(0.97, Math.max(0.03, x)), y: Math.min(0.93, Math.max(0.05, y)), hand: true } }))
    setPlacing(false)
    requestAnimationFrame(() => { const t = timeline(now.current.plan).blocks[n]; if (t.click != null) { seek(t.click + 4); setPicked('point') } else toast('이 컷이 짧아 포인터가 나오지 않습니다. 컷을 1초보다 길게 해 주세요.') })
  }
  const choose = (clip: number) => {
    if (shelf === 'block') { const r = addBlock(now.current.plan, clip); change(() => r.plan); go(r.at); requestAnimationFrame(() => field.current.label?.focus()) }
    else if (shelf === 'add') { change(p => showAll(addShot(p, n, clip), n)); go(n, Math.min(block.shots.length, MAX_SHOTS - 1)) }
    else { change(p => setShot(p, n, cut, { clip, start: 0.3, people: true, focus: undefined })); go(n, cut) }
    setShelf(null)
  }
  const make = async () => {
    if (problem) { toast(problem.text); if (problem.block < 0) setSide('커버'); else go(problem.block); return }
    player.current?.pause()
    setSending(true)
    if (!(await flush())) { setSending(false); return }
    try {
      await api.videoPlanSave(job.id, now.current.rev, now.current.plan, true)
      toast('이대로 만듭니다. 끝나면 알림이 옵니다.'); bump(); navigate(LIST)
    } catch (e) { toast(friendlyError(e)); setSending(false) }
  }

  const name = (i: number) => (two ? roleLabel(plan.blocks, i, true) : plan.blocks[i].role === 'space' ? plan.blocks[i].label || '이름 없음' : ROLE[plan.blocks[i].role])
  const thumb = (clip: number, at: number, label = '') => <Thumb strip={strip} at={filmAt(plan, clip, at)} label={label} />
  const shot = block.shots[Math.min(cut, block.shots.length - 1)], c = Math.min(cut, block.shots.length - 1), length = clipSeconds(plan, shot.clip), here = time.cuts[c]
  const long = here ? shown(time, c) : shot.seconds
  const inside = block.role === 'brand' || block.role === 'space', mark = inside && !two
  const setCover = (part: Partial<ReelPlan['cover']>, tag: string) => change(p => ({ ...p, cover: { ...p.cover, ...part } }), tag)
  /** 네 칸 커버는 고른 칸의 사진만 바꾼다 */
  const setFace = (photo: CoverPhoto) => { const i = Math.min(cell, faces.length - 1); setCover(i ? { more: plan.cover.more!.map((p, j) => (j === i - 1 ? photo : p)) } : { photo }, '') }
  const face = faces[Math.min(cell, faces.length - 1)]
  const setCard = (part: Partial<ReelCard>, tag: string) => change(p => setBlock(p, n, { card: { ...p.blocks[n].card, ...part } as ReelCard }), tag && `card${n}${tag}`)
  const steps = block.card?.kind === 'steps' ? block.card.steps : []
  const setStep = (i: number, part: Partial<ReelStep>, tag: string) => setCard({ steps: steps.map((s, j) => (j === i ? { ...s, ...part } : s)) }, tag)
  const cardText = (label: string, key: string, max: number, type = 'text') => <label key={key}>{label}<input className="input" type={type} maxLength={max} value={(block.card as unknown as Record<string, string>)?.[key] ?? ''} onChange={e => setCard({ [key]: e.target.value || undefined } as Partial<ReelCard>, key)} /></label>

  return over(
    <div className="st re">
      <header className="st-ehead">
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => navigate(LIST)}><ArrowLeft size={18} /></button>
        <h2 className="st-title">{job.title}</h2>
        <span className="rv-sub st-saved" role="status">{saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved}</span>
        {button}
        <Button kind="primary" size="sm" disabled={sending || saved === '겹침'} onClick={() => void make()}><Clapperboard size={13} /> {sending ? '보내는 중' : '이대로 만들기'}</Button>
      </header>
      {job.look?.manual && <p className="st-note">{MANUAL_NOTE} 이름, 동네, 마지막 날은 팝업 스케줄에 있는 것만 채웠습니다. 장면은 순서대로 골랐습니다. 바꾸려면 화면을 누르세요.</p>}
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 고쳤거나 만들기를 시작했습니다. 덮어쓰지 않도록 저장을 멈췄습니다. <Button kind="outline" size="sm" onClick={() => { dirty.current = false; onReload() }}>새로 불러오기</Button></p>}
      {saved === '실패' && <p className="st-note" role="alert">저장하지 못했습니다. 인터넷 연결을 확인해 주세요. <Button kind="outline" size="sm" onClick={() => void flush()}>다시 저장</Button></p>}
      {film !== '준비됨' && <p className="st-note" role="status">{film === '받는 중' ? '촬영 화면을 받고 있습니다. 글은 먼저 고칠 수 있습니다.' : film === '실패' ? '촬영 화면을 열지 못했습니다. 글과 자리만 고칠 수 있습니다.' : '이 요청에는 편집용 화면이 없어 글과 자리만 고칠 수 있습니다.'}</p>}
      {sound === '실패' && <p className="st-note" role="status">소리를 받지 못해 소리 없이 재생합니다.</p>}
      <div className="st-edit">
        <ol className={`st-pages re-scenes${plan.blocks.length > 7 ? ' many' : ''}`} aria-label="장면 목록">
          {plan.blocks.map((b, i) => <li key={i} data-scene={i} className={haul?.to === i && haul.to !== haul.from ? (haul.to > haul.from ? 'after' : 'before') : undefined}><button type="button" className={i === n && side !== '커버' ? 'on' : ''} aria-current={(i === n && side !== '커버') || undefined} aria-label={`${i + 1}번째 장면 ${name(i)}`} title={b.role === 'space' ? `${name(i)} · 끌어서 순서 바꾸기` : name(i)}
            onPointerDown={e => { if (!e.button && e.pointerType !== 'touch' && b.role === 'space') { lift.current = { i, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId) } }}
            onPointerMove={e => { const d = lift.current; if (!d || (!haul && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8)) return; const over = Number(document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest<HTMLElement>('[data-scene]')).find(Boolean)?.dataset.scene ?? d.i); setHaul({ from: d.i, to: plan.blocks[over].role === 'space' ? over : d.i }) }}
            onPointerUp={() => { lift.current = null; if (!haul) return; const { from, to } = haul; setHaul(null); skip.current = true; window.setTimeout(() => { skip.current = false }); if (from !== to) { change(p => moveBlock(p, from, to - from)); go(to) } }} onPointerCancel={() => { lift.current = null; setHaul(null) }}
            onClick={() => { if (!skip.current) go(i) }}>{thumb(b.shots[0].clip, b.shots[0].start)}<span>{i + 1}</span></button></li>)}
        </ol>
        <div className={`st-canvas tall${side === '커버' ? ' face' : ''}`}>
          <div className="ce-bar">
            <span className="ce-tools"><button type="button" className="ce-tool" aria-label="되돌리기" title="되돌리기 (Ctrl Z)" disabled={!past.current.length} onClick={undo}><Undo2 size={16} /></button><button type="button" className="ce-tool" aria-label="다시 하기" title="다시 하기 (Ctrl Shift Z)" disabled={!ahead.current.length} onClick={redo}><Redo2 size={16} /></button></span>
            <Button kind="outline" size="sm" disabled={(block.texts?.length ?? 0) >= MAX_TEXTS || side === '커버'} onClick={addText}><Type size={13} /> 글 더하기</Button>
            {mark && side !== '커버' && <button type="button" className="btn btn-outline btn-sm" aria-pressed={placing} onClick={() => { player.current?.pause(); setPicked(null); setPlacing(!placing) }}><MousePointer2 size={13} /> {placing ? '찍기 그만두기' : '포인터 찍기'}</button>}
          </div>
          <ReelCanvas canvas={canvas} items={playing || side === '커버' ? [] : items} picked={picked} spot={id => spotOf(plan, n, id)} homeOf={id => homeSpot(plan, id)} centred={id => id === 'sub' || id === 'here' || (two && id === 'note')} placing={placing} locked={sending}
            titles={two ? titlesAt : undefined} typing={typing && words(typing.key) ? { ...words(typing.key)!, box: typing.box } : null} onType={type} onTyped={() => setTyping(null)} onTitle={key => { setSide('장면'); setTyping({ key, box: { x: 60, w: 960, ...titlesAt.find(t => t.key === key)! } }) }}
            onPick={pick} onMove={move} onPoint={point} onEdit={edit} onUndo={undo} onRedo={redo} onPlay={play} onDelete={hide} />
          {placing && <p className="rv-sub">화면에서 가리킬 물건을 누르세요.</p>}
          {side !== '커버' && <>
            <div className="re-play">
              <button type="button" className="ce-tool" aria-label={playing ? '멈추기' : '재생'} title="재생 (스페이스)" onClick={play}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
              <span ref={told} className="re-clock" />
              <span className="rv-sub">{name(n)}</span>
            </div>
            <div ref={bar} className="re-bar" role="slider" tabIndex={0} aria-label="시간표" aria-valuemin={0} aria-valuemax={Math.round(timing.total / FPS)} aria-valuenow={Math.round(time.start / FPS)} aria-valuetext={name(n)}
              onPointerDown={e => { player.current?.pause(); e.currentTarget.setPointerCapture(e.pointerId); slide(e) }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) slide(e) }}
              onKeyDown={e => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); seek((player.current?.frame ?? 0) + by * (e.shiftKey ? 30 : 3)) } else if (e.key === ' ') { e.preventDefault(); play() } }}>
              {timing.blocks.map((b, i) => <div key={i} className={`re-block${i === n ? ' on' : ''}`} style={{ flexGrow: b.end - b.start }}>{b.cuts.map((x, j) => <span key={j} className={i === n && j === c ? 'on' : ''} style={{ flexGrow: x.frames }}>{thumb(x.shot.clip, x.shot.start)}</span>)}</div>)}
              {timing.total > time.end && plan.outro !== false && <div className="re-block re-end" style={{ flexGrow: timing.total - timing.blocks[timing.blocks.length - 1].end }} />}
              <i ref={head} className="re-head" />
            </div>
            <ReelCuts plan={plan} n={n} time={time} picked={c} head={spot} frame={() => player.current?.frame ?? time.start} thumb={thumb} change={change} onSeek={f => { setPicked(null); seek(f) }}
              onPick={i => { player.current?.pause(); setSide('장면'); setCut(i); setShelf(null) }} onAdd={() => { setSide('장면'); setShelf('add') }} onSwap={() => { setSide('장면'); setShelf('swap') }} />
          </>}
        </div>
        <div className="st-panel">
          <ViewTabs<Side> label="고칠 곳" active={side} onPick={s => { player.current?.pause(); setPicked(null); setPlacing(false); setShelf(null); setSide(s) }} items={[{ key: '장면', label: '장면' }, { key: '모양과 소리', label: '모양과 소리' }, { key: '커버', label: '커버' }]} />
          {shelf ? <section className="re-shelf" aria-label="촬영 영상 고르기">
            <header><b>{shelf === 'block' ? '새 장면에 쓸 영상' : shelf === 'add' ? '더할 영상' : '바꿀 영상'}</b><Button kind="outline" size="sm" onClick={() => setShelf(null)}>닫기</Button></header>
            <ul>{plan.clips.map((_, i) => <li key={i}><button type="button" aria-label={`${i + 1}번 촬영 영상 고르기`} onClick={() => choose(i + 1)}>{thumb(i + 1, Math.min(1, clipSeconds(plan, i + 1) / 2))}<span>{i + 1}번</span></button></li>)}</ul>
          </section> : side === '장면' ? <>
            {picked && picked !== 'point' && <Element id={picked} spot={spotOf(plan, n, picked)} title={items.find(i => i.id === picked)?.name ?? '글'} onChange={(part, tag) => move(picked, part, tag)} onHide={() => hide(picked)}
              onAll={picked === 'note' || picked === 'sub' ? () => { change(p => spreadSpot(p, n, picked)); toast('모든 장면에 같은 자리로 맞췄습니다.') } : undefined}
              onReset={picked === 'logo' || picked === 'note' || picked === 'sub' ? () => change(p => resetSpot(p, n, picked)) : undefined} />}
            <h3>{n + 1}. {name(n)} <span className="rv-sub">{seconds(time.end - time.start)}</span></h3>
            {block.role === 'open' && <><label>{two ? '제목 첫 줄' : '제목'}<input ref={keep('label')} className="input" maxLength={18} value={plan.title} onChange={e => { const v = e.target.value; change(p => ({ ...p, title: v }), 'title') }} /></label>
              <label>{two ? '제목 둘째 줄' : '제목 윗줄'}<input className="input" maxLength={two ? 18 : 32} value={plan.place} onChange={e => { const v = e.target.value; change(p => ({ ...p, place: v }), 'place') }} /></label></>}
            {two && block.role !== 'open' && <>
              <label>위 제목 첫 줄<input className="input" maxLength={18} value={topOf(plan, block)[0]} onChange={e => { const v = e.target.value; change(p => setTop(p, n, 0, v), `title${n}`) }} /></label>
              <label>위 제목 둘째 줄<input className="input" maxLength={18} value={topOf(plan, block)[1]} onChange={e => { const v = e.target.value; change(p => setTop(p, n, 1, v), `place${n}`) }} /></label>
            </>}
            {two && (inside || series) && <label>움직이는 그림<select className="select" value={block.card?.kind ?? ''} onChange={e => { const v = e.target.value as ReelCard['kind'] | ''; change(p => setBlock(p, n, { card: !v ? undefined : v === 'steps' && series ? { kind: 'steps', steps: [{ label: '' }] } : newCard(v) })) }}><option value="">{series ? '없음' : '없음 (이름만)'}</option>{CARDS.map(k => <option key={k.key} value={k.key}>{k.name}</option>)}</select></label>}
            {two && block.card?.kind === 'number' && <>{cardText('숫자', 'value', 8)}{cardText('단위', 'unit', 5)}{cardText('무엇의 숫자', 'name', 16)}</>}
            {two && block.card?.kind === 'news' && <>{cardText('매체', 'press', 14)}{cardText('날짜', 'date', 12)}{cardText('기사 제목', 'head', 90)}{cardText('형광펜 칠할 말 (제목에 있는 그대로)', 'mark', 60)}{/^https?:\/\//.test(block.card.url ?? '') && <a href={block.card.url} target="_blank" rel="noreferrer">기사 열기</a>}</>}
            {two && block.card?.kind === 'turn' && <>{cardText('앞', 'from', 8)}{cardText('뒤', 'to', 8)}</>}
            {two && block.card?.kind === 'steps' && <>
              {series && <label>첫 번호<select className="select" value={block.card.from ?? 1} onChange={e => { const v = Number(e.target.value); setCard({ from: v > 1 ? v : undefined }, '') }}>{[1, 2, 3, 4, 5, 6].map(v => <option key={v} value={v}>{v}</option>)}</select></label>}
              {block.card.steps.map((s, i) => <div key={i} className="re-text">
                <label>{(series && block.card?.kind === 'steps' && block.card.from || 1) + i}단계 이름<input className="input" maxLength={8} value={wrote(s.label)} placeholder={hint(s.label) && '예: 예약하기'} onChange={e => setStep(i, { label: e.target.value }, `step${i}`)} /></label>
                {!series && <label>그림<select className="select" value={s.icon ?? ''} onChange={e => setStep(i, { icon: e.target.value || undefined }, '')}><option value="">숫자</option>{Object.entries(ICONS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>}
                {i === steps.length - 1 && i > (series ? 0 : 1) && <button type="button" className="icon-btn" aria-label={`${i + 1}번째 단계 빼기`} onClick={() => setCard({ steps: steps.slice(0, i) }, '')}><Trash2 size={16} /></button>}
              </div>)}
              <p className="rv-sub">멘트에 나오는 낱말로 이름을 시작하면 그 말을 할 때 그림이 나옵니다.</p>
              {steps.length < 3 && <Button kind="outline" size="sm" onClick={() => setCard({ steps: [...steps, { label: '' }] }, '')}><Plus size={13} /> 단계 더하기</Button>}
            </>}
            {two && block.card?.kind === 'when' && <>{cardText('여는 날', 'open', 10, 'date')}{cardText('끝나는 날', 'until', 10, 'date')}{cardText('시간', 'hours', 24)}{cardText('예약 방법', 'book', 16)}</>}
            {series && <label>자리 표시<select className="select" value={!block.here ? '' : block.here.frame ? 'frame' : 'stand'} onChange={e => { const v = e.target.value; setPicked(v ? 'here' : null); change(p => setBlock(p, n, { here: v ? { ...p.blocks[n].here, k: p.blocks[n].here?.k ?? 1, frame: v === 'frame' ? true : undefined } : undefined })) }}><option value="">없음</option><option value="stand">여기 서세요</option><option value="frame">담을 자리 (점선)</option></select></label>}
            {series && block.here && <p className="rv-sub">화면에서 끌어 자리를 맞추고, 모서리를 끌어 크기를 바꿉니다.</p>}
            {(two ? !series && inside && !block.card : block.role === 'space') && <label>화면에 적을 이름<input ref={keep('label')} className="input" maxLength={14} value={block.label} onChange={e => { const v = e.target.value; change(p => setBlock(p, n, { label: v }), `label${n}`) }} /></label>}
            {two && !series && inside && !block.card && <label>이름 옆 짧은 설명<input className="input" maxLength={18} value={block.about ?? ''} onChange={e => { const v = e.target.value; change(p => setBlock(p, n, { about: v || undefined }), `about${n}`) }} /></label>}
            {two && inside && <label>출처<input className="input" maxLength={40} value={block.source ?? ''} placeholder="예: 출처 : 매체 이름" onChange={e => { const v = e.target.value; change(p => setBlock(p, n, { source: v || undefined }), `source${n}`) }} /></label>}
            <label><span className="re-between">멘트<span>{wrote(block.say).length} / 90</span></span><textarea ref={keep('say')} className="input" rows={3} maxLength={90} value={wrote(block.say)} placeholder={hint(block.say)} onChange={e => { const v = e.target.value; change(p => setSay(p, n, v), `say${n}`) }} /></label>
            <div className="re-voice"><span className="rv-sub">{fresh(block) ? '녹음된 목소리입니다.' : '만들 때 새로 녹음합니다. 지금은 자막만 나옵니다.'}</span>
              {fresh(block) && <Button kind="outline" size="sm" onClick={() => change(p => setBlock(p, n, { take: (p.blocks[n].take ?? 0) + 1 }))}><Mic size={13} /> 다시 녹음</Button>}</div>
            <details><summary>읽는 소리 고치기</summary><label>소리 나는 대로<input className="input" maxLength={160} value={wrote(block.read ?? '')} placeholder="비워 두면 멘트대로 읽습니다" onChange={e => { const v = e.target.value; change(p => setBlock(p, n, { read: v, ...(fresh(p.blocks[n]) ? { take: (p.blocks[n].take ?? 0) + 1 } : {}) }), `read${n}`) }} /></label></details>
            {!two && block.role === 'close' && FACT_NAMES.map(k => <label key={k}>{k}<input ref={k === FACT_NAMES[0] ? keep('label') : undefined} className="input" maxLength={26} value={block.facts?.find(f => f[0] === k)?.[1] ?? ''} onChange={e => { const v = e.target.value; change(p => setBlock(p, n, { facts: FACT_NAMES.map((x): [string, string] => [x, x === k ? v : p.blocks[n].facts?.find(f => f[0] === x)?.[1] ?? '']).filter(f => f[1]) }), `fact${k}`) }} /></label>)}
            {block.texts?.map((t, i) => <div key={i} className="re-text"><label>더한 글 {i + 1}<input ref={keep(`text${i}`)} className="input" maxLength={40} value={t.s} onFocus={() => setPicked(`text${i}`)} onChange={e => { const v = e.target.value; change(p => setBlock(p, n, { texts: p.blocks[n].texts!.map((x, j) => (j === i ? { ...x, s: v } : x)) }), `text${n}-${i}`) }} /></label><button type="button" className="icon-btn" aria-label={`더한 글 ${i + 1} 빼기`} onClick={() => hide(`text${i}`)}><Trash2 size={16} /></button></div>)}

            <section className="re-cuts">
              <h3>{c + 1}번 컷 <span className="rv-sub">{seconds(Math.round(long * FPS))}</span></h3>
              {length > 0 && <ReelTrim length={length} start={here ? here.start : shot.start} used={here ? here.frames / FPS * here.speed : long} thumb={at => thumb(shot.clip, at)} onChange={v => { change(p => trimShot(p, n, c, v), `start${n}-${c}`); if (here && player.current) player.current.frame = here.at + 2 }} />}
              <label className="ce-range"><span className="re-between">길이<span>{long.toFixed(1)}초</span></span><input type="range" min={0.5} max={8} step={0.1} value={long} onChange={e => { const v = Number(e.target.value); change(p => setSeconds(p, n, c, v, time), `long${n}-${c}`) }} /></label>
              {block.hold && <Button kind="outline" size="sm" onClick={() => change(p => setBlock(p, n, { hold: undefined }))}>길이를 멘트에 맞추기</Button>}
              <label className="st-check"><input type="checkbox" checked={shot.people} onChange={e => { const v = e.target.checked; change(p => setShot(p, n, c, { people: v })) }} /> 얼굴 흐리게 (완성본에서 보입니다)</label>
              <label>이 컷이 나올 때 소리<select className="select" value={shot.sound ?? ''} onChange={e => { const v = e.target.value as HitSound | ''; change(p => setShot(p, n, c, { sound: v || undefined })) }}><option value="">없음</option>{HITS.map(h => <option key={h.key} value={h.key}>{h.name}</option>)}</select></label>
            </section>
            {mark && <div className="re-voice"><span className="rv-sub">{block.nopoint ? '이 장면에는 포인터가 없습니다.' : block.point ? '포인터를 끌어 옮길 수 있습니다. 완성본에서는 카메라가 움직이면 그 물건을 따라갑니다.' : '포인터 자리는 만들 때 저절로 정합니다.'}</span>
              {(block.nopoint || block.point) && <Button kind="outline" size="sm" onClick={() => change(p => setBlock(p, n, { nopoint: undefined, point: undefined }))}>저절로 정하기</Button>}
              {!block.nopoint && <Button kind="outline" size="sm" onClick={() => hide('point')}>포인터 빼기</Button>}</div>}
            <label className="st-check"><input type="checkbox" checked={!block.quiet} onChange={e => { const v = e.target.checked; change(p => setBlock(p, n, { quiet: v ? undefined : true })) }} /> 이 장면의 효과음</label>
            {(['note', 'sub'] as const).filter(id => spotOf(plan, n, id).off).map(id => <Button key={id} kind="outline" size="sm" onClick={() => change(p => setSpot(p, n, id, { off: undefined }))}>{id === 'sub' ? '자막' : two || block.role === 'space' ? '이름' : '제목'} 다시 보이기</Button>)}
            <span className="rv-more st-foot">
              {block.role === 'space' && <>
                <Button kind="outline" size="sm" disabled={!canMove(plan, n, -1)} onClick={() => { change(p => moveBlock(p, n, -1)); go(n - 1) }}><ArrowUp size={13} /> 앞으로</Button>
                <Button kind="outline" size="sm" disabled={!canMove(plan, n, 1)} onClick={() => { change(p => moveBlock(p, n, 1)); go(n + 1) }}><ArrowDown size={13} /> 뒤로</Button>
                <Button kind="outline" size="sm" disabled={!canDrop(plan, n)} onClick={() => { change(p => dropBlock(p, n)); go(Math.max(0, n - 1)) }}><Trash2 size={13} /> 장면 빼기</Button></>}
              <Button kind="outline" size="sm" disabled={plan.blocks.length >= MAX_BLOCKS} onClick={() => setShelf('block')}><Plus size={13} /> 아이템 장면 더하기</Button>
            </span>
          </> : side === '모양과 소리' ? <>
            <p className="rv-sub">모든 장면에 함께 적용됩니다. 장면마다 따로 옮긴 글은 그대로 있습니다.</p>
            {(['logo', 'note', 'sub'] as const).filter(id => !series || id !== 'note').map(id => { const s = plan.look?.[id] ?? {}; const set = (part: Spot, tag = '') => change(p => ({ ...p, look: { ...p.look, [id]: { ...p.look?.[id], ...part } } }), tag); return <section key={id} className="re-look">
              <label className="st-check"><input type="checkbox" checked={!s.off} onChange={e => set({ off: e.target.checked ? undefined : true })} /> <b>{{ logo: '로고', note: two ? '아이템 이름' : '제목과 아이템 이름', sub: '자막' }[id]}</b></label>
              <Size value={s.k || 1} onChange={k => set({ k }, `size-${id}`)} />
              {plan.look?.[id] && <Button kind="outline" size="sm" onClick={() => change(p => { const look = { ...p.look }; delete look[id]; return { ...p, look } })}>늘 쓰는 자리로</Button>}
            </section> })}
            <section className="re-look"><h3>효과음</h3>{MUTES.filter(m => !two || (m.key !== 'click' && !(plan.corner && m.key === 'logo'))).map(m => <label key={m.key} className="st-check"><input type="checkbox" checked={!plan.look?.mute?.includes(m.key)} onChange={e => { const on = e.target.checked; change(p => { const mute = (p.look?.mute ?? []).filter(k => k !== m.key); if (!on) mute.push(m.key); return { ...p, look: { ...p.look, mute: mute.length ? mute : undefined } } }) }} /> {m.name}</label>)}</section>
            <SaveTemplate kind="reel" series={null} label="이 모양을 템플릿으로 저장" hint="글자와 로고의 자리, 크기, 효과음, 구성과 길이를 저장합니다. 이 팝업에만 쓰는 글과 촬영 영상은 담지 않습니다." make={title => ({ kind: 'reel', series: null, name: title, body: reelBody({ title: '', source_folder: '', template: job.template, target_seconds: job.target_seconds, review_script: true, instructions: '', look: series ? { ...now.current.plan.look, series } : now.current.plan.look }) })} />
          </> : <>
            {(plan.covers?.length ?? 0) > 1 && <><p className="rv-sub">쓸 커버를 고르세요. 모양마다 문구가 따로 있습니다.</p><CoverPicker plan={plan} photoOf={faceOf} onPick={style => { setCell(0); change(p => pickCover(p, style)) }} /></>}
            <CoverFields cover={plan.cover} onChange={setCover} />
            {(strip || plan.photos) && <section className="re-cuts"><h3>커버 사진</h3>
              {faces.length > 1 && <ViewTabs<string> label="바꿀 칸" active={String(Math.min(cell, faces.length - 1))} onPick={k => setCell(Number(k))} items={faces.map((_, i) => ({ key: String(i), label: `${i + 1}번 칸` }))} />}
              {strip && <ol>{plan.blocks.flatMap((b, i) => b.shots.slice(0, 2).map((s, j) => <li key={`${i}-${j}`}><button type="button" className={face.clip === s.clip && face.start === s.start ? 'on' : ''} aria-pressed={face.clip === s.clip && face.start === s.start} aria-label={`${i + 1}번 장면 ${j + 1}번 컷을 커버로`} onClick={() => setFace({ clip: s.clip, start: s.start, people: s.people })}>{thumb(s.clip, s.start)}</button></li>))}</ol>}</section>}
          </>}
          <p className="rv-sub re-foot">{record ? `새로 녹음할 멘트 ${record}개. ` : ''}약 {Math.round(timing.total / FPS)}초. '이대로 만들기'를 누르면 새 완성본이 나오고 앞 완성본은 그대로 있습니다.</p>
        </div>
      </div>
    </div>
  )
}

function Size({ value, onChange }: { value: number; onChange: (k: number) => void }) {
  return <label className="ce-range"><span className="re-between">크기<span>{Math.round(value * 100)}%</span></span><input type="range" min={0.5} max={2} step={0.05} value={value} onChange={e => onChange(Number(e.target.value))} /></label>
}
function Element({ id, title, spot, onChange, onHide, onAll, onReset }: { id: ItemId; title: string; spot: Spot; onChange: (part: Spot, tag: string) => void; onHide: () => void; onAll?: () => void; onReset?: () => void }): ReactNode {
  return <section className="ce-panel" aria-label={`고른 것: ${title}`}><header><b>{title}</b>{id === 'logo' && <span className="rv-sub">모든 장면</span>}</header>
    <Size value={spot.k || 1} onChange={k => onChange({ k }, `size-${id}`)} />
    <span className="rv-more">{onAll && <Button kind="outline" size="sm" onClick={onAll}>모든 장면에 같게</Button>}{onReset && <Button kind="outline" size="sm" onClick={onReset}>원래 자리로</Button>}<Button kind="outline" size="sm" onClick={onHide}>{id.startsWith('text') ? '빼기' : '숨기기'}</Button></span>
  </section>
}
function Thumb({ strip, at, label }: { strip: FrameStrip | null; at: number; label: string }) {
  const el = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true
    // 시작할 곳을 끄는 동안에는 멈춘 뒤에 한 번만 뽑는다
    const t = window.setTimeout(() => void strip?.get(at).then(b => { if (live && b) el.current?.getContext('2d')!.drawImage(b, 0, 0, 90, 160) }), 150)
    return () => { live = false; window.clearTimeout(t) }
  }, [strip, at])
  return <canvas ref={el} width={90} height={160} aria-hidden={!label || undefined} aria-label={label || undefined} />
}

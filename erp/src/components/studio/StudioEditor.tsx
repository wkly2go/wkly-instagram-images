// 제작실 편집: 왼쪽 장 목록 · 가운데 완성 모습 · 오른쪽 글과 사진 (2026-12-22)
//  - 고치면 저절로 저장. 그사이 다른 사람이 고쳤으면 덮지 않고 알려 줌
//  - '검수 보내기'가 완성본(JPG · 릴스 MP4)을 만들어 검수함에 올림. 게시와 광고는 승인 뒤
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Copy, Download, Eye, Film, History, ImagePlus, Images, ListChecks, MapPin, Music, Redo2, Send, Trash2, Undo2 } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useAction, useApp } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { imagesToPdf } from '../../lib/imagePdf'
import { useRouter } from '../../lib/router'
import { shrunk } from '../../lib/studio/brush'
import { layersOf, relaid } from '../../lib/studio/classic'
import { addPage, fixable, fixKey, templateDoc, unfix, type ClassicKey, classicPreview, copyPage, movePageTo, newSlot, pinsOf, removePage } from '../../lib/studio/classicModel'
import { freeOf, hiddenLines, NEW, patch, refit, SIZES, sizeOf, textOf, typeInto, withFree, type Layer } from '../../lib/studio/layers'
import { CARDS, CARRY, allSlots, autoCaption, captionOf, CUTS, defaultTitle, fieldsOf, hasLead, isReel, missing, pageCount, pageName, PROPOSALS, seriesOf, setField, slotName, slotsOf, tourPages, usable, weekOf, type StudioDoc } from '../../lib/studio/model'
import { addPicture, deckPage, loadPictures, pageFile, PHOTO_ACCEPT, photoProblem, type Pictures } from '../../lib/studio/pictures'
import { addCell, CELL_MAX, cellsOf, dropCell, isZone, moveCell, setAllTints, setTint, tintOf } from '../../lib/studio/proposalModel'
import type { StudioRow } from '../../lib/studio/studioApi'
import { ask } from '../Ask'
import { Badge, Button, Empty, ViewTabs } from '../ui'
import { useLayers } from './CanvasEdit'
import { CellPicker, CellTools, ColorField, TintPanel } from './DeckTools'
import { Pop, Tool } from './desk/bits'
import { Desk, type Landing, type Tab } from './desk/Desk'
import { Preview } from './desk/Preview'
import { Versions } from './desk/Versions'
import { PageCanvas } from './PageCanvas'
import { SaveTemplate } from './SaveTemplate'
import { stateOf } from './StudioMake'

export function StudioEditor({ id, reviews }: { id: string; reviews: Review[] }) {
  const { api, me } = useApp()
  const { navigate } = useRouter()
  const [item, setItem] = useState<StudioRow | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    setItem(null)
    api.studioItem(id).then(x => { if (live) { if (x && (usable(x.doc) || me.role === 'admin')) setItem(x); else setError('지웠거나 찾을 수 없는 콘텐츠입니다.') } }).catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, id, round, me.role])
  if (error) return <Empty>{error} <Button kind="outline" size="sm" onClick={() => navigate(CARDS)}>목록으로</Button></Empty>
  if (!item) return <Empty>불러오는 중</Empty>
  return <Editor key={`${item.id}-${round}`} start={item} reviews={reviews} onReload={() => setRound(round + 1)} />
}

type Saved = '저장됨' | '저장 중' | '저장 전' | '겹침' | '실패'
const NONE: Pictures = {}

function Editor({ start, reviews, onReload }: { start: StudioRow; reviews: Review[]; onReload: () => void }) {
  const { api, me, bump, toast } = useApp()
  const { run, busy } = useAction()
  const { navigate } = useRouter()
  const [doc, setDocState] = useState(start.doc)
  const [title, setTitleState] = useState(start.title)
  const [saved, setSaved] = useState<Saved>('저장됨')
  const [page, setPage] = useState(0)
  const [side, setSide] = useState<'장' | '게시글'>('장')
  const [pics, setPics] = useState<Pictures>(NONE)
  const [work, setWork] = useState<string | null>(null)
  const [holes, setHoles] = useState<ReturnType<typeof missing>>([])
  const key = start.series, reel = isReel(key), count = pageCount(key, doc), ready = usable(doc), deck = key === 'proposal', back = deck ? PROPOSALS : doc.classic ? CARRY : CARDS
  const [pin, setPin] = useState(0)
  const [placing, setPlacing] = useState(() => !!start.doc.classic && key === 'tour' && pinsOf(start.doc).some(p => !p.at))
  // ── 직접 편집: 고른 요소
  const [picked, setPicked] = useState<string[]>([])
  const [tab, setTab] = useState<Tab | null>('내용'), [look, setLook] = useState<'미리 보기' | '이전 버전' | null>(null)
  const layers = useLayers(key, doc, page), layersNow = useRef(layers)
  layersNow.current = layers
  const names = useMemo(() => (doc.classic ? classicPreview(key, doc) : doc), [key, doc])
  const review = reviews.find(r => r.id === start.review_id && r.status !== '내림') ?? null
  const locked = review?.status === '승인' || review?.status === '게시함'
  const state = stateOf(start, reviews)

  // ── 저절로 저장: 마지막으로 고친 뒤 1초. 저장 중에 또 고치면 이어서 한 번 더
  const now = useRef({ doc: start.doc, title: start.title, revision: start.revision })
  const dirty = useRef(false), stuck = useRef(false), going = useRef<Promise<boolean> | null>(null), timer = useRef(0)
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    going.current ??= (async () => {
      await Promise.resolve() // 고친 것이 없으면 바로 끝나 finally 가 먼저 돌고, 끝난 약속이 남아 다음 저장이 막힌다
      try {
        while (dirty.current && !stuck.current) {
          dirty.current = false
          setSaved('저장 중')
          const x = now.current
          now.current.revision = await api.saveStudio({ id: start.id, series: key, week: start.week, revision: x.revision, doc: x.doc, title: x.title.trim() || seriesOf(key).name })
        }
        if (!stuck.current) setSaved('저장됨')
        return !stuck.current
      } catch (e) {
        dirty.current = true
        const msg = friendlyError(e)
        if (msg.includes('그사이 다른 사람이')) { stuck.current = true; setSaved('겹침') } else { setSaved('실패'); toast(msg) }
        return false
      } finally { going.current = null }
    })()
    return going.current
  }, [api, key, start.id, start.week, toast])
  const touch = () => { dirty.current = true; if (!stuck.current) setSaved('저장 전'); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 1000) }
  // ── 되돌리기: 같은 것을 이어서 고치는 동안(tag 가 같고 0.8초 안)은 한 번으로 묶음
  const past = useRef<StudioDoc[]>([]), ahead = useRef<StudioDoc[]>([]), last = useRef({ tag: '', t: 0 })
  const put = (d: StudioDoc) => {
    // 제안서 제목은 표지의 한글 제목을 따라감 (직접 고친 뒤에는 그대로)
    if (deck && now.current.title === defaultTitle(key, now.current.doc)) { now.current.title = defaultTitle(key, d); setTitleState(now.current.title) }
    now.current.doc = d; setDocState(d); setHoles([]); touch()
  }
  const setDoc = (fn: (d: StudioDoc) => StudioDoc, tag = '') => {
    const was = now.current.doc, t = Date.now()
    if (!tag || last.current.tag !== tag || t - last.current.t > 800) past.current = [...past.current.slice(-59), was]
    last.current = { tag, t }
    ahead.current = []
    put(fn(was))
  }
  const step = (from: typeof past, to: typeof past) => {
    const d = from.current.at(-1)
    if (!d || locked) return
    from.current = from.current.slice(0, -1)
    to.current = [...to.current, now.current.doc]
    last.current = { tag: '', t: 0 }
    setPicked([])
    setPage(p => Math.min(p, pageCount(key, d) - 1))
    put(d)
  }
  const undo = () => step(past, ahead), redo = () => step(ahead, past)
  const setTitle = (v: string) => { now.current.title = v; setTitleState(v); touch() }
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { void flush(); e.preventDefault() } }
    window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('beforeunload', warn); if (dirty.current) void flush() }
  }, [flush])

  // ── 사진
  const slots = useMemo(() => allSlots(key, doc), [key, doc])
  const photoKey = JSON.stringify(doc.photos)
  useEffect(() => {
    let live = true
    loadPictures(api, now.current.doc, allSlots(key, now.current.doc)).then(p => { if (live) setPics(p) }).catch(e => { if (live) toast(friendlyError(e)) })
    return () => { live = false }
  }, [api, key, photoKey, toast])
  /** 사진이 바뀐 구역 장이 직접 편집한 장이면 사진 자리만 새로 나눔 */
  const reflow = (d: StudioDoc, slot: string) => { const n = deck ? d.pages.findIndex(p => p[0] === 'zone' && cellsOf(p).includes(slot)) : -1; return n < 0 ? d : relaid(d, n) }
  const uploadCells = async (all: File[], n: number) => {
    const bad = all.map(photoProblem).find(Boolean), room = CELL_MAX - cellsOf(now.current.doc.pages[n]).length, files = all.slice(0, room)
    if (bad) { toast(bad); return }
    try {
      for (let i = 0; i < files.length; i++) {
        setWork(`사진 올리는 중 ${i + 1} / ${files.length}`)
        let ratio = 1
        const photo = await addPicture(api, start.id, files[i], !deck, (w, h) => { ratio = w / h })
        setDoc(d => relaid(addCell(d, n, newSlot(d), photo, ratio), n))
      }
      if (all.length > room) toast(`한 장에 사진은 ${CELL_MAX}장까지라 ${room}장만 넣었습니다.`)
    } catch (e) { toast(friendlyError(e)) } finally { setWork(null) }
  }
  const upload = async (files: File[], to: string[]) => {
    const bad = files.map(photoProblem).find(Boolean)
    if (bad) { toast(bad); return }
    try {
      for (let i = 0; i < Math.min(files.length, to.length); i++) {
        setWork(`사진 올리는 중 ${i + 1} / ${Math.min(files.length, to.length)}`)
        let ratio = 1
        const photo = await addPicture(api, start.id, files[i], !deck, (w, h) => { ratio = w / h })
        setDoc(d => {
          const adjust = { ...d.adjust }
          delete adjust[to[i]]
          return reflow({ ...d, adjust, photos: { ...d.photos, [to[i]]: photo }, ...(deck ? { ratio: { ...d.ratio, [to[i]]: ratio } } : {}) }, to[i])
        })
      }
      if (files.length > to.length) toast(`빈자리가 ${to.length}곳이라 ${to.length}장만 넣었습니다.`)
    } catch (e) { toast(friendlyError(e)) } finally { setWork(null) }
  }
  const empty = slots.filter(s => !doc.photos[s]), left = useMemo(() => (doc.classic ? missing(key, doc) : []), [key, doc])

  // ── 릴스
  const [music, setMusic] = useState<File | null>(null)
  const [film, setFilm] = useState<{ file: File; url: string; of: string } | null>(null)
  const stop = useRef<AbortController | null>(null)
  const same = JSON.stringify([doc, music?.name, music?.size])
  useEffect(() => () => { if (film) URL.revokeObjectURL(film.url) }, [film])
  useEffect(() => () => stop.current?.abort(), [])
  const makeFilm = async (): Promise<File> => {
    const abort = stop.current = new AbortController()
    try {
      const { makeReel } = await import('../../lib/studio/reel')
      const blob = await makeReel(key, now.current.doc, await loadPictures(api, now.current.doc, slots), music, r => setWork(`영상 만드는 중 ${Math.round(r * 100)}%`), abort.signal)
      const file = new File([blob], '릴스.mp4', { type: 'video/mp4' })
      setFilm({ file, url: URL.createObjectURL(blob), of: JSON.stringify([now.current.doc, music?.name, music?.size]) })
      return file
    } finally { stop.current = null }
  }
  const full = (): boolean => {
    const m = missing(key, now.current.doc)
    setHoles(m)
    if (m.length) { toast("아직 빈 곳이 있습니다. '남은 것'을 눌러 채워 주세요."); if (doc.classic) toHole(m[0].page) }
    return !m.length
  }
  const job = async (fn: () => Promise<void>) => {
    try { await fn() } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) toast(friendlyError(e)) } finally { setWork(null) }
  }

  // ── 검수 보내기
  const send = () => job(async () => {
    if (!ready) return
    if (!full()) return
    setWork('저장하는 중')
    if (!(await flush())) return
    const d = now.current.doc, p = await loadPictures(api, d, slots), files: File[] = []
    if (reel) {
      files.push(film?.of === same ? film.file : await makeFilm())
      files.push(await pageFile(key, d, p, 0, '표지.jpg'))
    } else for (let n = 0; n < count; n++) { setWork(`그림 만드는 중 ${n + 1} / ${count}`); files.push(await pageFile(key, d, p, n, `${n + 1}.jpg`)) }
    const rid = review?.id ?? crypto.randomUUID()
    await api.submitReview({ id: rid, version: (review?.version ?? 0) + 1, title: now.current.title.trim(), kind: reel ? '릴스' : doc.size === 'story' ? '스토리' : '피드', caption: captionOf(key, d), files }, (a, b) => setWork(`올리는 중 ${a + 1} / ${b}`))
    // 올리기는 끝났는데 잇기만 끊기면 다시 보낼 때 같은 것이 둘 생김 → 한 번 더
    await api.linkStudio(start.id, rid).catch(() => new Promise(ok => window.setTimeout(ok, 1500)).then(() => api.linkStudio(start.id, rid)))
    bump()
    toast('검수에 보냈습니다.')
    navigate(`/review?id=${rid}`)
  })
  const copy = async () => {
    const to = crypto.randomUUID()
    if (await run(async () => { await flush(); await api.saveStudio({ id: to, revision: 0, series: key, week: weekOf(), doc: now.current.doc, title: `${now.current.title.slice(0, 75)} 복사` }) }, '이번 주에 복사했습니다.')) navigate(`/review?edit=${to}`)
  }
  const remove = async () => {
    if (!(await ask(`'${title}'을 드랍할까요? 일주일 뒤 삭제되고, 그전에는 '드랍한 게시물'에서 되살릴 수 있습니다. ${deck ? '드라이브에 올린 사진은' : '검수함과 드라이브에 올린 것은'} 그대로 있습니다.`))) return
    if (await run(() => api.removeStudio(start.id), '드랍했습니다. 일주일 뒤 삭제됩니다.')) { dirty.current = false; navigate(back) }
  }
  const map = async (schedule: boolean) => {
    if (schedule === !!doc.schedule) return
    if (doc.pages.slice(1, 5).some(r => r.slice(3).some(v => v.trim())) && !(await ask('형식을 바꾸면 지금 적은 장 내용이 비워집니다. 바꿀까요?'))) return
    setDoc(d => ({ ...d, schedule, pages: tourPages(schedule, new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)), photos: {}, adjust: {} }))
    setPage(0)
  }

  // ── 기존 디자인: 장 더하기 · 빼기 · 옮기기, 팝업 순례 지도에 자리 찍기
  const pins = doc.classic && key === 'tour' && page === 0 ? pinsOf(doc) : []
  const shift = (from: number, to: number) => { const r = movePageTo(key, now.current.doc, from, to); if (r.at !== from) { setDoc(() => r.doc); go(r.at) } }
  /** 남은 것이 있는 장으로 */
  const toHole = (n: number) => { if (n < 0) setTab('게시글'); else { go(n); setTab('내용') } }
  const drop = async () => {
    const used = layers.some(l => l.slot && doc.photos[l.slot]) || !!freeOf(doc, page) || doc.pages[page].slice(1).some((v, i) => (i ? v.trim() : v.split(',').some(s => doc.photos[s])))
    if (used && !(await ask(`${page + 1}번째 장을 뺄까요? 이 장에 적은 글과 넣은 사진도 함께 빠집니다.`))) return
    go(Math.max(0, page - 1))
    setDoc(d => removePage(d, page))
  }
  const point = (x: number, y: number) => {
    const m = layers.find(l => l.name === 'map'), to = pins[pin]
    if (!m || !to) return
    const at = [(x - m.x) / m.w, (y - m.y) / m.h]
    if ( at.some(v => v < 0 || v > 1)) return
    setDoc(d => ({ ...d, adjust: { ...d.adjust, [to.key]: [1, at[0], at[1]] } }))
    const next = pins.findIndex((p, i) => i !== pin && !p.at)
    if (next >= 0) setPin(next); else if (!to.at) setPlacing(false)
  }

  // ── 직접 편집: 처음 고치면 그 장만 요소로 적어 둠
  const go = (n: number) => { setPage(n); setPicked([]) }
  const change = (list: Layer[], tag = '') => setDoc(d => withFree(d, page, list), tag && `${tag}:${picked.join()}`)
  const tint = (k: string, c: string | null) => setDoc(d => setTint(d, page, k, c), `tint:${k}`)
  const type = (lid: string, v: string) => setDoc(d => typeInto(d, page, layers, lid, v), `type:${lid}`)
  /** 사진을 이 장에 넣기: 놓은 자리 · 고른 사진 · 이 장의 빈자리 차례로 보고, 없으면 새로 */
  const putPhoto = (photo: string, w: number, h: number, to: Landing = {}) => {
    const d = now.current.doc, list = layersNow.current, one = picked.length === 1 ? list.find(l => l.id === picked[0] && l.t === 'photo') : undefined
    // 구역 장: 자리를 따로 고르지 않았으면 사진 목록에 더하고 저절로 나눔
    if (isZone(d, page) && !(to.frame ?? (to.fresh ? undefined : one))?.slot) {
      if (cellsOf(d.pages[page]).length >= CELL_MAX) { toast(`한 장에 사진은 ${CELL_MAX}장까지입니다.`); return }
      setDoc(x => relaid(addCell(x, page, newSlot(x), photo, w / h), page))
      return
    }
    const frame = to.frame ?? (to.fresh ? undefined : one ?? list.find(l => l.t === 'photo' && !(l.slot && d.photos[l.slot])))
    const slot = frame?.slot || newSlot(d), l = frame ? null : NEW.photo(slot, sizeOf(d).w, sizeOf(d).h, h / w)
    if (l && to.at) { l.x = Math.round(to.at.x - l.w / 2); l.y = Math.round(to.at.y - l.h / 2) }
    setDoc(x => {
      const adjust = { ...x.adjust }
      delete adjust[slot]
      const next = reflow({ ...x, adjust, photos: { ...x.photos, [slot]: photo }, ...(deck ? { ratio: { ...x.ratio, [slot]: w / h } } : {}) }, slot)
      return l ? withFree(next, page, [...list, l]) : frame!.slot ? next : withFree(next, page, patch(list, [frame!.id], () => ({ slot })))
    })
    setPicked([(l ?? frame)!.id])
  }
  const sizeUp = async (b: Blob, name: string) => { const pic = await createImageBitmap(b, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${name}: 이 사진을 읽지 못했습니다.`) }), { width, height } = pic; pic.close(); return { width, height } }
  /** 올린 파일: 한 장이면 고른 곳에, 여러 장이면 이 장부터 빈자리를 채우고 남으면 이 장에 새로 */
  const files = (list: File[], to?: Landing) => job(async () => {
    const bad = list.map(photoProblem).find(Boolean)
    if (bad) { toast(bad); return }
    if (isZone(doc, page) && list.length > 1) { await uploadCells(list, page); return }
    const at = list.length > 1 ? [...here.filter(s => !doc.photos[s]), ...empty.filter(s => !here.includes(s))].slice(0, list.length) : []
    if (at.length) await upload(list.slice(0, at.length), at)
    for (const [i, f] of list.slice(at.length).entries()) {
      setWork(list.length > 1 ? `사진 올리는 중 ${at.length + i + 1} / ${list.length}` : '사진 올리는 중')
      const { width, height } = await sizeUp(f, f.name), id = await addPicture(api, start.id, f, !deck)
      const step = { x: sizeOf(doc).w / 2 + (i % 5) * 40, y: sizeOf(doc).h / 2 + (i % 5) * 40 }
      putPhoto(id, width, height, list.length > 1 ? { fresh: true, at: step } : to)
    }
  })
  const reuse = (id: string, to?: Landing) => job(async () => { const [p] = await api.studioPhotos([id]); if (!p) return; const { width, height } = await sizeUp(await api.studioPhotoFile(p), p.name); putPhoto(p.id, width, height, to) })
  const resize = (size: string) => setDoc(d => {
    const next = { ...d, size: size === 'feed' ? undefined : size }
    return { ...next, free: d.free?.map(l => l && refit(l, sizeOf(d), sizeOf(next))) }
  })
  const reset = async () => {
    if (await ask('이 장에서 옮기거나 바꾼 모양을 버리고 원래 디자인으로 되돌릴까요? 칸에 적은 글은 그대로 남습니다.')) { setPicked([]); setDoc(d => withFree(d, page, null)) }
  }
  const give = (out: Blob, name: string) => {
    const a = document.createElement('a'), url = URL.createObjectURL(out)
    a.href = url
    a.download = name
    a.style.display = 'none'
    document.body.append(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  // ── 제안서: 장마다 그려 PDF 한 부로
  /** 칸보다 글이 길어 눈에 띄게 작아졌거나(85% 아래) 화면에 안 나오는 글이 있는 장 */
  const tight = (d: StudioDoc, n: number, list: Layer[]) => ({ small: list.flatMap(l => { const s = shrunk(l, d, n); return s && s[1] < s[0] * 0.85 ? [{ id: l.id, text: textOf(l, d, n).replaceAll('**', '').slice(0, 20), size: s }] : [] }), hidden: hiddenLines(d, n) })
  const warn = useMemo(() => (deck && layers.length ? tight(doc, page, layers) : null), [deck, doc, page, layers])
  const savePdf = () => job(async () => {
    const d = now.current.doc, blank = missing(key, d), bad = d.pages.flatMap((_, n) => { const t = tight(d, n, layersOf(key, d, n)); return t.small.length || t.hidden.length ? [n + 1] : [] })
    if (blank.length && !(await ask(`아직 빈 곳이 ${blank.length}장에 있습니다. 빈 사진 자리는 회색으로 나옵니다. 그대로 저장할까요?`))) return
    if (bad.length && !(await ask(`글이 칸보다 길어 작아졌거나 안 보이는 장이 있습니다: ${bad.join(', ')}장. 그대로 저장할까요?`))) return
    const made: { jpeg: Uint8Array; width: number; height: number }[] = []
    for (let n = 0; n < d.pages.length; n++) {
      setWork(`PDF 만드는 중 ${n + 1} / ${d.pages.length}`)
      const one = await deckPage(api, d, n, slotsOf(key, d, n))
      made.push({ ...one, jpeg: new Uint8Array(await one.jpeg.arrayBuffer()) })
    }
    const name = now.current.title.trim() || '제안서'
    give(new Blob([imagesToPdf(made, name) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${name}.pdf`)
    toast('PDF를 저장했습니다.')
  })
  const save = (all: boolean, ext: 'jpg' | 'png') => job(async () => {
    if (deck) { setWork('그림 만드는 중'); give((await deckPage(api, now.current.doc, page, slotsOf(key, now.current.doc, page))).jpeg, `${title.trim() || '제안서'} ${page + 1}.jpg`); return }
    const d = now.current.doc, p = await loadPictures(api, d, slots), files: File[] = []
    for (const n of all ? doc.pages.keys() : [page]) { setWork(`그림 만드는 중 ${n + 1} / ${count}`); files.push(await pageFile(key, d, p, n, `${n + 1}.${ext}`)) }
    let out: Blob = files[0]
    if (all) {
      const { zipSync } = await import('fflate')
      const box: Record<string, Uint8Array> = {}
      for (const f of files) box[f.name] = new Uint8Array(await f.arrayBuffer())
      out = new Blob([zipSync(box, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' })
    }
    give(out, `${title.trim() || '콘텐츠'}${all ? '.zip' : ` ${page + 1}.${ext}`}`)
  })
  // 화면 어디서든 되돌리기 (글을 적는 칸 안에서는 그 칸의 되돌리기)
  const keysNow = useRef({ undo, redo })
  keysNow.current = { undo, redo }
  useEffect(() => {
    if (!doc.classic) return
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return
      const k = e.key.toLowerCase()
      if (k !== 'z' && k !== 'y') return
      e.preventDefault()
      if (k === 'y' || e.shiftKey) keysNow.current.redo(); else keysNow.current.undo()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [doc.classic])

  const all = fieldsOf(key, doc, page), isFixed = (f: (typeof all)[number]) => !!doc.fixed?.includes(fixKey(f.at))
  const fields = all.filter(f => !isFixed(f)), fixed = all.filter(isFixed), here = slotsOf(key, doc, page)
  const off = busy || !!work
  // ── 화면 조각: 캐러셀 편집 화면과 예전 화면이 같이 씀
  const notes = <>
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 이 콘텐츠를 고쳤습니다. 덮어쓰지 않도록 저장을 멈췄습니다. 여기서 고친 내용이 필요하면 먼저 '복사'를 누르세요. <Button kind="outline" size="sm" onClick={onReload}>새로 불러오기</Button> <Button kind="outline" size="sm" disabled={off} onClick={() => { stuck.current = false; dirty.current = false; void copy() }}>복사</Button></p>}
      {saved === '실패' && <p className="st-note" role="alert">저장하지 못했습니다. 인터넷 연결을 확인해 주세요. <Button kind="outline" size="sm" onClick={() => void flush()}>다시 저장</Button></p>}
      {!ready && <p className="st-note">새 디자인은 확정 전이라 미리 보기만 됩니다. 검수로 보낼 수 없습니다.</p>}
      {locked && <p className="st-note">이미 {review!.status === '승인' ? '승인한' : '게시한'} 콘텐츠입니다. 고쳐서 다시 쓰려면 복사해 주세요. <Button kind="outline" size="sm" disabled={off} onClick={() => void copy()}><Copy size={13} /> 복사</Button></p>}
      {review?.status === '수정 요청' && <p className="st-note"><b>고칠 점</b> {[...review.notes].reverse().find(n => n.kind === '수정 요청')?.body}</p>}
  </>
  const cells = <>
            {warn && (warn.small.length > 0 || warn.hidden.length > 0) && <div className="st-note" role="status">
              {warn.small.length > 0 && <span>글이 칸보다 길어 글자가 작아졌습니다. 글을 줄이거나 장을 나눠 주세요.</span>}
              {warn.small.map(s => <button key={s.id} type="button" className="rv-spot" onClick={() => setPicked([s.id])}>{s.text}</button>)}
              {warn.hidden.length > 0 && <span>직접 편집한 장이라 새로 더한 줄이 화면에 안 나옵니다: {warn.hidden.join(', ')}. '글자'에서 따로 넣거나 원래 디자인으로 되돌려 주세요.</span>}
            </div>}
            {pins.length > 0 && <fieldset className="st-pins"><legend>지도에 표시할 자리</legend>
              <span className="rv-sub">글자를 고르고 왼쪽 지도에서 그 팝업 자리를 누르세요.</span>
              {pins.map((p, i) => <button key={p.key} type="button" aria-pressed={placing && i === pin} onClick={() => { setPin(i); setPlacing(true); setPicked([]) }}>{p.letter} {p.name || '이름 없음'}{p.at ? '' : ' (아직)'}</button>)}
              {placing && <Button kind="outline" size="sm" onClick={() => setPlacing(false)}><MapPin size={13} /> 자리 찍기 끝내기</Button>}
            </fieldset>}
            {key === 'tour' && page === 0 && !doc.classic && <label>형식<select className="select" value={doc.schedule ? '1' : '0'} onChange={e => void map(e.target.value === '1')}><option value="1">지역별 일정 (지도)</option><option value="0">현장 사진</option></select></label>}
            {deck && layers.length > 0 && <TintPanel doc={doc} names={names} page={page} layers={layers} off={off || locked} onOne={tint} onAll={c => setDoc(d => setAllTints(d, c), 'tint:all')} />}
            {fields.map(f => (
              <label key={f.at.join('-')}>{f.head && <b>{f.head}</b>}{f.label}
                {f.color ? <ColorField bare label={f.label} value={tintOf(doc, page, [`@${f.at[2]}`, ''])} off={off || locked} onPick={c => setDoc(d => setField(d, f.at, c), `f:${f.at.join()}`)} /> : f.options ? <select className="select" value={f.value} onChange={e => { const v = e.target.value; setDoc(d => setField(d, f.at, v), `f:${f.at.join()}`) }}>{f.options.map(o => <option key={o}>{o}</option>)}</select> : f.long ? <textarea className="input" rows={3} maxLength={f.max ?? 600} placeholder={f.hint} value={f.value} onChange={e => { const v = e.target.value; setDoc(d => setField(d, f.at, v), `f:${f.at.join()}`) }} /> : <input className="input" maxLength={120} placeholder={f.hint} value={f.value} onChange={e => { const v = e.target.value; setDoc(d => setField(d, f.at, v), `f:${f.at.join()}`) }} />}
              </label>
            ))}
            {fixed.length > 0 && <details className="st-fixed"><summary>템플릿에서 고정한 글 {fixed.length}칸</summary>
              {fixed.map(f => <div key={f.at.join('-')}><span><b>{f.label}</b><span>{f.value}</span></span><Button kind="outline" size="sm" disabled={off} aria-label={`${f.label} 고치기`} onClick={() => setDoc(d => unfix(d, fixKey(f.at)))}>고치기</Button></div>)}
            </details>}
            {deck && isZone(doc, page) && <CellPicker page={doc.pages[page]} off={off} onAdd={f => void uploadCells(f, page)} />}
            {here.map(s => <Photo key={s} tools={deck && isZone(doc, page) && cellsOf(doc.pages[page]).includes(s) ? <CellTools page={doc.pages[page]} slot={s} off={off} onMove={by => setDoc(d => relaid(moveCell(d, page, s, by), page))} onDrop={() => setDoc(d => relaid(dropCell(d, page, s), page))} /> : undefined} name={slotName(key, s, doc)} pic={pics[s]} adjust={doc.adjust[s] ?? [1, 0.5, 0.5]} busy={off} onPick={f => void upload([f], [s])} onAdjust={a => setDoc(d => ({ ...d, adjust: { ...d.adjust, [s]: a } }), `adjust:${s}`)} />)}
            {empty.length > 1 && <label className="btn btn-outline btn-sm st-pick"><Images size={13} /> 빈자리 {empty.length}곳에 {deck ? '' : '사진 '}한꺼번에 넣기<input type="file" multiple accept={PHOTO_ACCEPT} disabled={off} onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void upload(f, empty) }} /></label>}
  </>
  const caption = <>
            {hasLead(key, doc) && doc.caption == null && <label>첫 문장<textarea className="input" rows={3} maxLength={500} value={doc.lead} onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, lead: v }), 'lead') }} /></label>}
            <label>게시글<textarea className="input" rows={16} maxLength={5000} value={captionOf(key, doc)} readOnly={doc.caption == null} onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, caption: v }), 'caption') }} /></label>
            {doc.caption == null ? <span className="rv-sub">장에 적은 글로 저절로 만듭니다.</span> : null}
            <span className="rv-more">{doc.caption == null ? <Button kind="outline" size="sm" onClick={() => setDoc(d => ({ ...d, caption: autoCaption(key, d) }))}>직접 고치기</Button> : <Button kind="outline" size="sm" onClick={() => void ask('직접 고친 게시글을 버리고 장에 적은 글로 다시 만들까요?').then(ok => { if (ok) setDoc(d => ({ ...d, caption: null })) })}>자동으로 되돌리기</Button>}</span>
  </>
  const foot = <>
    <Button kind="outline" size="sm" disabled={off} onClick={() => void copy()}><Copy size={13} /> 복사</Button>
    {doc.classic && !deck && <SaveTemplate kind="carousel" series={key as ClassicKey} hint="장 순서와 제목 자리, 고정할 글을 저장합니다. 사진은 담지 않습니다." texts={fixable(key as ClassicKey, doc)} picked={doc.fixed} make={(name, keep) => ({ kind: 'carousel', series: key as ClassicKey, name, body: templateDoc(key as ClassicKey, now.current.doc, keep) })} />}
    {(me.role === 'admin' || start.created_by === me.id) && <Button kind="outline" size="sm" disabled={off} onClick={() => void remove()}><Trash2 size={13} /> 드랍</Button>}
  </>
  const head = (wide?: ReactNode) => (
    <header className="st-ehead">
      <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => navigate(start.week === weekOf() ? back : `${back}&week=${start.week}`)}><ArrowLeft size={18} /></button>
      <input className="input st-title" value={title} maxLength={80} aria-label="제목" onChange={e => setTitle(e.target.value)} />
      {!deck && <Badge tone={state.tone}>{state.text}</Badge>}
      <span className="rv-sub st-saved" role="status">{work ?? (saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved)}</span>
      {doc.classic && <span className="ce-tools dk-headtools">
        <Tool label="되돌리기 (Ctrl Z)" off={locked || !past.current.length} onClick={undo}><Undo2 size={16} /></Tool>
        <Tool label="다시 하기 (Ctrl Shift Z)" off={locked || !ahead.current.length} onClick={redo}><Redo2 size={16} /></Tool>
        {!locked && (left.length ? <Pop wide right label="남은 것 보기" face={<><ListChecks size={15} /> 남은 것 {left.length}</>}>{shut => <ul className="dk-list">{left.map((h, i) => <li key={i}><button type="button" onClick={() => { shut(); toHole(h.page) }}><b>{h.page < 0 ? '게시글' : `${h.page + 1}번째 장`}</b> {h.text}</button></li>)}</ul>}</Pop> : <span className="rv-sub dk-full">다 채웠습니다</span>)}
        {!deck && <Tool wide label="인스타그램 미리 보기" onClick={() => setLook('미리 보기')}><Eye size={15} /> 미리 보기</Tool>}
        <Pop wide right label="그림으로 받기" off={off} face={<><Download size={15} /> 받기</>}>{shut => <ul className="dk-list">{([[false, 'jpg', '이 장 JPG'], ...(deck ? [] : [...(count > 1 ? [[true, 'jpg', '모든 장 JPG']] : []), [false, 'png', '이 장 PNG (더 또렷함)'], ...(count > 1 ? [[true, 'png', '모든 장 PNG']] : [])])] as [boolean, 'jpg' | 'png', string][]).map(([a, ext, name]) => <li key={name}><button type="button" onClick={() => { shut(); void save(a, ext) }}>{name}</button></li>)}</ul>}</Pop>
        {wide}
      </span>}
      {work?.startsWith('영상') ? <Button kind="outline" size="sm" onClick={() => stop.current?.abort()}>멈추기</Button>
        : deck ? <Button kind="primary" size="sm" disabled={off || !layers.length} onClick={() => void savePdf()}><Download size={13} /> PDF 저장</Button>
        : <Button kind="primary" size="sm" disabled={off || locked || saved === '겹침' || !ready} onClick={() => void send()}><Send size={13} /> {review ? '고친 버전 보내기' : '검수 보내기'}</Button>}
    </header>
  )
  if (doc.classic) return (
    <div className="st st-edit-wrap" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
      onDrop={e => { const f = [...e.dataTransfer.files]; if (!f.length) return; e.preventDefault(); if (!off && !locked) void files(f) }}>
      <Desk series={key} doc={doc} names={names} pics={pics} page={page} layers={layers} picked={picked} off={off} locked={locked} holes={locked ? [] : left} blank={empty.length} tab={tab}
        header={head} notes={notes} fields={<>
          {freeOf(doc, page) && key !== 'free' && <Button kind="outline" size="sm" disabled={off || locked} onClick={() => void reset()}><Undo2 size={13} /> 이 장을 원래 디자인으로</Button>}
          {cells}
        </>} caption={<fieldset className="dk-plain" disabled={locked}>{caption}</fieldset>} settings={<>
          {!deck && <><label>화면 크기<select className="select" disabled={off || locked} value={sizeOf(doc).key} onChange={e => { setPicked([]); resize(e.target.value) }}>{SIZES.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
          <span className="rv-sub">크기를 바꾸면 넣은 것을 새 크기에 맞춰 옮깁니다.</span></>}
          <h3>이전 버전</h3>
          <span className="rv-sub">고치는 동안 10분마다 저절로 남긴 것을 보고 되돌릴 수 있습니다.</span>
          <Button kind="outline" size="sm" onClick={() => setLook('이전 버전')}><History size={13} /> 이전 버전 보기</Button>
          <h3>{deck ? '이 제안서' : '이 콘텐츠'}</h3>
          <span className="rv-more">{foot}</span>
        </>}
        onTab={setTab} onPick={setPicked} onGo={n => { if (n !== page) go(n) }} onChange={change} onType={type} onTint={(keys, c) => setDoc(d => keys.reduce((a, k) => setTint(a, page, k, c), d), `tint:${keys.join()}`)} onAdjust={(s, a) => setDoc(d => ({ ...d, adjust: { ...d.adjust, [s]: a } }), `adjust:${s}`)} onUndo={undo} onRedo={redo} onPoint={placing && pins.length && !locked ? point : undefined}
        onFiles={(f, to) => void files(f, to)} onPhoto={(p, to) => void reuse(p, to)} onMove={shift} onRemove={() => void drop()}
        onCopy={() => { setDoc(d => copyPage(key, d, page)); go(page + 1) }} onAddPage={kind => { const r = addPage(key, now.current.doc, kind, page); setDoc(() => r.doc); go(r.at) }} />
      {look === '미리 보기' && <Preview series={key} doc={doc} pics={pics} caption={captionOf(key, doc)} start={page} onClose={() => setLook(null)} />}
      {look === '이전 버전' && <Versions id={start.id} series={key} locked={locked} onBack={d => { setPicked([]); setPage(p => Math.min(p, pageCount(key, d) - 1)); setDoc(() => d) }} onClose={() => setLook(null)} />}
    </div>
  )
  return (
    <div className="st st-edit-wrap" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
      onDrop={e => {
        // 사진을 화면에 끌어다 놓기: 한 장이면 지금 장에, 여러 장이면 빈자리에 차례로
        const f = [...e.dataTransfer.files]
        if (!f.length) return
        e.preventDefault()
        if (off || locked) return
        const to = f.length === 1 && here.length ? [here.find(s => !doc.photos[s]) ?? here[0]] : empty
        if (to.length) void upload(f, to); else toast('사진을 넣을 빈자리가 없습니다. 바꿀 장을 고른 뒤 한 장씩 놓아 주세요.')
      }}>
      {head()}
      {notes}
      {holes.length > 0 && <div className="st-note" role="alert"><b>남은 것</b>{holes.map(h => <button key={h.page} type="button" className="rv-spot" onClick={() => { if (h.page < 0) setSide('게시글'); else { setSide('장'); go(h.page) } }}>{h.page < 0 ? '게시글' : `${h.page + 1}. ${pageName(key, doc, h.page)}`}: {h.text}</button>)}</div>}
      <div className="st-edit">
        <ol className={`st-pages${count > 7 ? ' many' : ''}`} aria-label="장 목록">
          {Array.from({ length: count }, (_, n) => <li key={n}><button type="button" className={n === page ? 'on' : ''} aria-current={n === page || undefined} aria-label={`${n + 1}번째 ${pageName(key, doc, n)}`} onClick={() => { if (n !== page) go(n); setSide('장') }}><PageCanvas series={key} doc={doc} pics={pics} page={n} width={160} wait={600} label="" /><span>{n + 1}</span></button></li>)}
        </ol>
        <div className={`st-canvas${reel ? ' tall' : ''}`}>
          <PageCanvas series={key} doc={doc} pics={pics} page={page} width={720} wait={80} label={`${page + 1}번째 장 미리보기`} />
          <p className="rv-sub">{page + 1} / {count} {pageName(key, doc, page)}</p>
        </div>
        <div className="st-panel">
          <ViewTabs label="고칠 곳" active={side} onPick={setSide} items={[{ key: '장', label: '이 장' }, { key: '게시글', label: '게시글' }]} />
          {side === '장' ? cells : caption}
          {reel && <section className="st-film">
            <h3>릴스 영상 <span className="rv-sub">{CUTS[key]!.at(-1)! / 30}초</span></h3>
            <span className="rv-more">
              <label className="btn btn-outline btn-sm st-pick"><Music size={13} /> {music ? '음악 바꾸기' : '음악 넣기'}<input type="file" accept="audio/*" disabled={off} onChange={e => { setMusic(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>
              {music && <Button kind="outline" size="sm" disabled={off} onClick={() => setMusic(null)}>음악 빼기</Button>}
              <Button kind="outline" size="sm" disabled={off} onClick={() => void job(async () => { if (full()) await makeFilm() })}><Film size={13} /> 릴스 만들기</Button>
            </span>
            <span className="rv-sub">{music ? music.name : '음악을 안 넣으면 소리 없는 영상이 됩니다. 게시할 때 인스타그램에서 고를 수 있습니다.'}</span>
            {music && <span className="rv-sub">광고로도 쓸 영상이면 광고 사용이 허락된 음악만 넣어 주세요.</span>}
            {film && <><video src={film.url} controls playsInline aria-label="만든 릴스" />{film.of === same ? <a className="btn btn-outline btn-sm st-pick" href={film.url} download={`${title}.mp4`}><Download size={13} /> 영상 받기</a> : <span className="rv-sub">그 뒤로 고친 내용이 있습니다. 검수에 보낼 때 새로 만듭니다.</span>}</>}
          </section>}
          <span className="rv-more st-foot">{foot}</span>
        </div>
      </div>
    </div>
  )
}

function Photo({ name, pic, adjust: [zoom, x, y], busy, tools, onPick, onAdjust }: { name: string; tools?: ReactNode; pic: ImageBitmap | undefined; adjust: [number, number, number]; busy: boolean; onPick: (f: File) => void; onAdjust: (a: [number, number, number]) => void }) {
  const at = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = at.current
    if (!c || !pic) return
    const k = Math.max(c.width / pic.width, c.height / pic.height)
    c.getContext('2d')!.drawImage(pic, (c.width - pic.width * k) / 2, (c.height - pic.height * k) / 2, pic.width * k, pic.height * k)
  }, [pic])
  return (
    <div className="st-photo">
      {pic ? <canvas ref={at} width={176} height={176} role="img" aria-label={`${name} 사진`} /> : <span className="st-blank"><ImagePlus size={18} aria-hidden="true" /></span>}
      <div>
        <b>{name}</b>
        <label className="btn btn-outline btn-sm st-pick"><ImagePlus size={13} /> {pic ? '사진 바꾸기' : '사진 넣기'}<input type="file" accept={PHOTO_ACCEPT} disabled={busy} aria-label={`${name} 사진 고르기`} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }} /></label>
        {pic && <details><summary>크기와 위치</summary>
          <label>크기<input type="range" min={1} max={2.5} step={0.01} value={zoom} onChange={e => onAdjust([Number(e.target.value), x, y])} /></label>
          <label>좌우<input type="range" min={0} max={1} step={0.01} value={x} onChange={e => onAdjust([zoom, Number(e.target.value), y])} /></label>
          <label>위아래<input type="range" min={0} max={1} step={0.01} value={y} onChange={e => onAdjust([zoom, x, Number(e.target.value)])} /></label>
        </details>}
        {tools}
      </div>
    </div>
  )
}

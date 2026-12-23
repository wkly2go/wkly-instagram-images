// 제작실 편집: 왼쪽 장 목록 · 가운데 완성 모습 · 오른쪽 글과 사진 (2026-12-22)
//  - 고치면 저절로 저장. 그사이 다른 사람이 고쳤으면 덮지 않고 알려 줌
//  - '검수 보내기'가 완성본(JPG · 릴스 MP4)을 만들어 검수함에 올림. 게시와 광고는 승인 뒤
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Download, Film, ImagePlus, Images, Music, Plus, Send, Trash2 } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useAction, useApp } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { useRouter } from '../../lib/router'
import { addable, addPage, fixable, fixKey, templateDoc, unfix, type ClassicKey, canMove, MAP, movePage, pinsOf, removable, removePage } from '../../lib/studio/classicModel'
import { CARDS, CARRY, allSlots, autoCaption, captionOf, CUTS, fieldsOf, hasLead, isReel, missing, pageCount, pageName, seriesOf, setField, slotName, slotsOf, tourPages, usable, weekOf, type StudioDoc } from '../../lib/studio/model'
import { addPicture, loadPictures, pageFile, PHOTO_ACCEPT, photoProblem, type Pictures } from '../../lib/studio/pictures'
import type { StudioRow } from '../../lib/studio/studioApi'
import { ask } from '../Ask'
import { Badge, Button, Empty, ViewTabs } from '../ui'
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
  const key = start.series, reel = isReel(key), count = pageCount(key, doc), ready = usable(doc), back = doc.classic ? CARRY : CARDS
  const [pin, setPin] = useState(0)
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
  const setDoc = (fn: (d: StudioDoc) => StudioDoc) => { now.current.doc = fn(now.current.doc); setDocState(now.current.doc); setHoles([]); touch() }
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
  const upload = async (files: File[], to: string[]) => {
    const bad = files.map(photoProblem).find(Boolean)
    if (bad) { toast(bad); return }
    try {
      for (let i = 0; i < Math.min(files.length, to.length); i++) {
        setWork(`사진 올리는 중 ${i + 1} / ${Math.min(files.length, to.length)}`)
        const photo = await addPicture(api, start.id, files[i])
        setDoc(d => { const adjust = { ...d.adjust }; delete adjust[to[i]]; return { ...d, adjust, photos: { ...d.photos, [to[i]]: photo } } })
      }
      if (files.length > to.length) toast(`빈자리가 ${to.length}곳이라 ${to.length}장만 넣었습니다.`)
    } catch (e) { toast(friendlyError(e)) } finally { setWork(null) }
  }
  const empty = slots.filter(s => !doc.photos[s])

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
    if (m.length) toast("아직 빈 곳이 있습니다. '남은 것'을 눌러 채워 주세요.")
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
    await api.submitReview({ id: rid, version: (review?.version ?? 0) + 1, title: now.current.title.trim(), kind: reel ? '릴스' : '피드', caption: captionOf(key, d), files }, (a, b) => setWork(`올리는 중 ${a + 1} / ${b}`))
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
    if (!(await ask(`'${title}'을 지울까요? 검수함과 드라이브에 올린 것은 그대로 있고, '지운 자료'에서 되돌릴 수 있습니다.`))) return
    if (await run(() => api.removeStudio(start.id), '지웠습니다.')) { dirty.current = false; navigate(back) }
  }
  const map = async (schedule: boolean) => {
    if (schedule === !!doc.schedule) return
    if (doc.pages.slice(1, 5).some(r => r.slice(3).some(v => v.trim())) && !(await ask('형식을 바꾸면 지금 적은 장 내용이 비워집니다. 바꿀까요?'))) return
    setDoc(d => ({ ...d, schedule, pages: tourPages(schedule, new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)), photos: {}, adjust: {} }))
    setPage(0)
  }

  // ── 기존 디자인: 장 더하기 · 빼기 · 옮기기, 팝업 순례 지도에 자리 찍기
  const more = addable(key, doc), pins = doc.classic && key === 'tour' && page === 0 ? pinsOf(doc) : []
  const shift = (by: -1 | 1) => { setDoc(d => movePage(key, d, page, by)); setPage(page + by) }
  const drop = async () => {
    const used = doc.pages[page].slice(1).some((v, i) => (i ? v.trim() : v.split(',').some(s => doc.photos[s])))
    if (used && !(await ask(`${page + 1}번째 장을 뺄까요? 이 장에 적은 글과 넣은 사진도 함께 빠집니다.`))) return
    setPage(page - 1)
    setDoc(d => removePage(d, page))
  }
  const point = (x: number, y: number) => {
    const at = [(x * 1080 - MAP.x) / MAP.w, (y * 1440 - MAP.y) / MAP.h], to = pins[pin]
    if (!to || at.some(v => v < 0 || v > 1)) return
    setDoc(d => ({ ...d, adjust: { ...d.adjust, [to.key]: [1, at[0], at[1]] } }))
    const next = pins.findIndex((p, i) => i !== pin && !p.at)
    if (next >= 0) setPin(next)
  }

  const all = fieldsOf(key, doc, page), isFixed = (f: (typeof all)[number]) => !!doc.fixed?.includes(fixKey(f.at))
  const fields = all.filter(f => !isFixed(f)), fixed = all.filter(isFixed), here = slotsOf(key, doc, page)
  const off = busy || !!work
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
      <header className="st-ehead">
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => navigate(start.week === weekOf() ? back : `${back}&week=${start.week}`)}><ArrowLeft size={18} /></button>
        <input className="input st-title" value={title} maxLength={80} aria-label="제목" onChange={e => setTitle(e.target.value)} />
        <Badge tone={state.tone}>{state.text}</Badge>
        <span className="rv-sub st-saved" role="status">{work ?? (saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved)}</span>
        {work?.startsWith('영상') ? <Button kind="outline" size="sm" onClick={() => stop.current?.abort()}>멈추기</Button>
          : <Button kind="primary" size="sm" disabled={off || locked || saved === '겹침' || !ready} onClick={() => void send()}><Send size={13} /> {review ? '고친 버전 보내기' : '검수 보내기'}</Button>}
      </header>
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 이 콘텐츠를 고쳤습니다. 덮어쓰지 않도록 저장을 멈췄습니다. 여기서 고친 내용이 필요하면 먼저 '복사'를 누르세요. <Button kind="outline" size="sm" onClick={onReload}>새로 불러오기</Button> <Button kind="outline" size="sm" disabled={off} onClick={() => { stuck.current = false; dirty.current = false; void copy() }}>복사</Button></p>}
      {saved === '실패' && <p className="st-note" role="alert">저장하지 못했습니다. 인터넷 연결을 확인해 주세요. <Button kind="outline" size="sm" onClick={() => void flush()}>다시 저장</Button></p>}
      {!ready && <p className="st-note">새 디자인은 확정 전이라 미리 보기만 됩니다. 검수로 보낼 수 없습니다.</p>}
      {locked && <p className="st-note">이미 {review!.status === '승인' ? '승인한' : '게시한'} 콘텐츠입니다. 고쳐서 다시 쓰려면 복사해 주세요. <Button kind="outline" size="sm" disabled={off} onClick={() => void copy()}><Copy size={13} /> 복사</Button></p>}
      {review?.status === '수정 요청' && <p className="st-note"><b>고칠 점</b> {[...review.notes].reverse().find(n => n.kind === '수정 요청')?.body}</p>}
      {holes.length > 0 && <div className="st-note" role="alert"><b>남은 것</b>{holes.map(h => <button key={h.page} type="button" className="rv-spot" onClick={() => { if (h.page < 0) setSide('게시글'); else { setSide('장'); setPage(h.page) } }}>{h.page < 0 ? '게시글' : `${h.page + 1}. ${pageName(key, doc, h.page)}`}: {h.text}</button>)}</div>}
      <div className="st-edit">
        <ol className={`st-pages${count > 7 ? ' many' : ''}`} aria-label="장 목록">
          {Array.from({ length: count }, (_, n) => <li key={n}><button type="button" className={n === page ? 'on' : ''} aria-current={n === page || undefined} aria-label={`${n + 1}번째 ${pageName(key, doc, n)}`} onClick={() => { setPage(n); setSide('장') }}><PageCanvas series={key} doc={doc} pics={pics} page={n} width={160} wait={600} label="" /><span>{n + 1}</span></button></li>)}
        </ol>
        <div className={`st-canvas${reel ? ' tall' : ''}`}><PageCanvas series={key} doc={doc} pics={pics} page={page} width={720} wait={80} label={`${page + 1}번째 장 미리보기`} onPoint={pins.length && !locked ? point : undefined} /><p className="rv-sub">{page + 1} / {count} {pageName(key, doc, page)}</p></div>
        <div className="st-panel">
          <ViewTabs label="고칠 곳" active={side} onPick={setSide} items={[{ key: '장', label: '이 장' }, { key: '게시글', label: '게시글' }]} />
          {side === '장' ? <>
            {removable(key, doc, page) && <span className="rv-more">
              <Button kind="outline" size="sm" disabled={off || !canMove(key, doc, page, -1)} onClick={() => shift(-1)}><ArrowUp size={13} /> 앞으로</Button>
              <Button kind="outline" size="sm" disabled={off || !canMove(key, doc, page, 1)} onClick={() => shift(1)}><ArrowDown size={13} /> 뒤로</Button>
              <Button kind="outline" size="sm" disabled={off} onClick={() => void drop()}><Trash2 size={13} /> 이 장 빼기</Button>
            </span>}
            {pins.length > 0 && <fieldset className="st-pins"><legend>지도에 표시할 자리</legend>
              <span className="rv-sub">글자를 고르고 왼쪽 지도에서 그 팝업 자리를 누르세요.</span>
              {pins.map((p, i) => <button key={p.key} type="button" aria-pressed={i === pin} onClick={() => setPin(i)}>{p.letter} {p.name || '이름 없음'}{p.at ? '' : ' (아직)'}</button>)}
            </fieldset>}
            {key === 'tour' && page === 0 && !doc.classic && <label>형식<select className="select" value={doc.schedule ? '1' : '0'} onChange={e => void map(e.target.value === '1')}><option value="1">지역별 일정 (지도)</option><option value="0">현장 사진</option></select></label>}
            {fields.map(f => (
              <label key={f.at.join('-')}>{f.head && <b>{f.head}</b>}{f.label}
                {f.options ? <select className="select" value={f.value} onChange={e => { const v = e.target.value; setDoc(d => setField(d, f.at, v)) }}>{f.options.map(o => <option key={o}>{o}</option>)}</select> : f.long ? <textarea className="input" rows={3} maxLength={f.max ?? 600} value={f.value} onChange={e => { const v = e.target.value; setDoc(d => setField(d, f.at, v)) }} /> : <input className="input" maxLength={120} value={f.value} onChange={e => { const v = e.target.value; setDoc(d => setField(d, f.at, v)) }} />}
              </label>
            ))}
            {fixed.length > 0 && <details className="st-fixed"><summary>템플릿에서 고정한 글 {fixed.length}칸</summary>
              {fixed.map(f => <div key={f.at.join('-')}><span><b>{f.label}</b><span>{f.value}</span></span><Button kind="outline" size="sm" disabled={off} aria-label={`${f.label} 고치기`} onClick={() => setDoc(d => unfix(d, fixKey(f.at)))}>고치기</Button></div>)}
            </details>}
            {here.map(s => <Photo key={s} name={slotName(key, s, doc)} pic={pics[s]} adjust={doc.adjust[s] ?? [1, 0.5, 0.5]} busy={off} onPick={f => void upload([f], [s])} onAdjust={a => setDoc(d => ({ ...d, adjust: { ...d.adjust, [s]: a } }))} />)}
            {more.length > 0 && <span className="rv-more">{more.map(m => <Button key={m.kind} kind="outline" size="sm" disabled={off || count >= 20} onClick={() => { const r = addPage(key, now.current.doc, m.kind, page); setDoc(() => r.doc); setPage(r.at) }}><Plus size={13} /> {m.name} 장 넣기</Button>)}</span>}
            {empty.length > 1 && <label className="btn btn-outline btn-sm st-pick"><Images size={13} /> 빈자리 {empty.length}곳에 사진 한꺼번에 넣기<input type="file" multiple accept={PHOTO_ACCEPT} disabled={off} onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void upload(f, empty) }} /></label>}
          </> : <>
            {hasLead(key, doc) && doc.caption == null && <label>첫 문장<textarea className="input" rows={3} maxLength={500} value={doc.lead} onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, lead: v })) }} /></label>}
            <label>게시글<textarea className="input" rows={16} maxLength={5000} value={captionOf(key, doc)} readOnly={doc.caption == null} onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, caption: v })) }} /></label>
            {doc.caption == null ? <span className="rv-sub">장에 적은 글로 저절로 만듭니다.</span> : null}
            <span className="rv-more">{doc.caption == null ? <Button kind="outline" size="sm" onClick={() => setDoc(d => ({ ...d, caption: autoCaption(key, d) }))}>직접 고치기</Button> : <Button kind="outline" size="sm" onClick={() => void ask('직접 고친 게시글을 버리고 장에 적은 글로 다시 만들까요?').then(ok => { if (ok) setDoc(d => ({ ...d, caption: null })) })}>자동으로 되돌리기</Button>}</span>
          </>}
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
          <span className="rv-more st-foot">
            <Button kind="outline" size="sm" disabled={off} onClick={() => void copy()}><Copy size={13} /> 복사</Button>
            {doc.classic && <SaveTemplate kind="carousel" series={key as ClassicKey} hint="장 순서와 제목 자리, 고정할 글을 저장합니다. 사진은 담지 않습니다." texts={fixable(key as ClassicKey, doc)} picked={doc.fixed} make={(name, keep) => ({ kind: 'carousel', series: key as ClassicKey, name, body: templateDoc(key as ClassicKey, now.current.doc, keep) })} />}
            {(me.role === 'admin' || start.created_by === me.id) && <Button kind="outline" size="sm" disabled={off} onClick={() => void remove()}><Trash2 size={13} /> 지우기</Button>}
          </span>
        </div>
      </div>
    </div>
  )
}

function Photo({ name, pic, adjust: [zoom, x, y], busy, onPick, onAdjust }: { name: string; pic: ImageBitmap | undefined; adjust: [number, number, number]; busy: boolean; onPick: (f: File) => void; onAdjust: (a: [number, number, number]) => void }) {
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
      </div>
    </div>
  )
}

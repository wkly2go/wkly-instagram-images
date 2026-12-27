// 제작 첫 화면: 대분류 네 줄에 한 주치가 저절로 채워지고, 보고 한 번 누르면 적힌 시각에 올라간다
//  (2026-12-26 대표 '제작소에 있는 제작형식은 모두 삭제하고 현재 대분류에 맞게 만들어 … 클릭한번에 제작하고 배포할 수 있도록' · '목적은 제작하는게 아니고 자동 생성이야')
//  만들기는 서버(auto-make), 올리기는 검수자가 누른 것만(auto_slot_approve). 보지 않은 것까지 한꺼번에 승인하는 단추를 두지 말 것
import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Film, Images, Pencil, Send } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useAction, useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { shortDate, weekday } from '../../lib/date'
import { publishProblem, SERVICE_NAME, SERVICES, type Service } from '../../lib/reelPublish'
import { Link, useRouter } from '../../lib/router'
import { mealIssue, type Meal } from '../../lib/studio/autoMake'
import type { AutoDesk, AutoPopup, AutoSlot } from '../../lib/studio/autoWeekApi'
import { addWeeks, allSlots, captionOf, missing, pageCount, slotsOf, weekLabel, weekOf } from '../../lib/studio/model'
import { addPicture, loadPictures, pageFile, PHOTO_ACCEPT, photoProblem, type Pictures } from '../../lib/studio/pictures'
import { GROUPS, inSeries, isReelLine, lineName, outlets, SERIES, WEEK, type Group } from '../../lib/studio/weekPlan'
import { emptyPhotos, filmNotes, openWeek, waiting, weekTodo } from '../../lib/studio/weekTodo'
import { Badge, Button, Empty, Modal, ViewTabs, type Tone } from '../ui'
import { PageCanvas } from './PageCanvas'
import './AutoWeek.css'

const NONE: Pictures = {}
const TONE: Partial<Record<AutoSlot['status'], Tone>> = { '확인 대기': 'yellow', 승인: 'green', 올림: 'gray', 실패: 'red', '확인 필요': 'red' }
const when = (s: Pick<AutoSlot, 'day' | 'hm'>) => `${shortDate(s.day)}(${weekday(s.day)}) ${s.hm}`
const day = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
/** 맨 위 한 줄: 저절로 채우는 편성 밖의 것 (2026-12-26 대표 '다른매체는 위로 올라가야하는거 아냐?') */
const MORE: { name: string; text: string; to: string }[] = [
  { name: '기획', text: '만들 목록', to: '/review?m=list' }, { name: '섭외', text: '이미지 허락 · 인터뷰 · 취재 요청', to: '/review?m=outreach' },
  { name: '원고', text: '저절로 쓴 글', to: '/review?m=draft' }, { name: '트렌드', text: '트렌드 나우 원고', to: '/review?m=trend' }, { name: '홈페이지', text: '인터뷰 답변과 기사', to: '/review?m=interview' },
  { name: '홈페이지', text: '팝업 스케줄', to: '/review?m=popup' }, { name: '홈페이지', text: '팝업 아이템', to: '/review?m=item' },
  { name: '기고', text: '외부 매체 8곳에 보낼 글', to: '/review?m=backlink' }, { name: '레터', text: '목요일 더위클리 레터', to: '/review?m=letter' }, { name: '광고', text: '다음 주 광고 소재', to: '/review?m=creative' },
]

export function AutoWeek({ reviews }: { reviews: Review[] }) {
  const { api, version, bump } = useApp()
  const { query, navigate } = useRouter()
  const { run, busy } = useAction()
  const here = weekOf(), next = weekOf(new Date(Date.now() + 2 * 86400_000)), today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), asked = query.get('of') ?? ''
  const left = useAsync(async () => (here === next ? [] : api.autoSlots(here, day(here, 6)).catch(() => [])), [api, version, here, next], null as AutoSlot[] | null)
  const first = openWeek(here, next, left.data, today)
  const week = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? weekOf(new Date(`${asked}T03:00:00Z`)) : first
  const to = day(week, 6)
  const desk = useAsync(() => api.autoDesk(), [api, version], null as AutoDesk | null)
  const { data, loading, error, reload } = useAsync(() => api.autoSlots(week, to), [api, version, week], [] as AutoSlot[])
  const popups = useAsync(() => api.autoPopups(week, to), [api, version, week], [] as AutoPopup[])
  const [pick, setPick] = useState<Group | 'all'>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [permits, setPermits] = useState(false)
  const ready = waiting(data, today), working = data.some(s => s.status === '만드는 중' || s.status === '올리는 중')
  useEffect(() => {
    if (!working) return
    const t = window.setInterval(reload, 20_000)
    return () => window.clearInterval(t)
  }, [working, reload])
  const go = (w: string) => { setOpen(null); navigate(w === first ? '/review?s=make' : `/review?s=make&of=${w}`) }
  const now = data.find(s => s.id === open) ?? null, d = desk.data
  const flip = (make: boolean, publish: boolean, said: string) => void run(async () => { await api.switchAuto(make, publish); desk.reload() }, said)
  const count = (st: AutoSlot['status'][]) => data.filter(s => st.includes(s.status)).length
  const todo = weekTodo(data, today), at = now ? ready.findIndex(s => s.id === now.id) : -1
  const after = (s: AutoSlot) => ready.find(x => x.id !== s.id && x.day + x.hm >= s.day + s.hm) ?? ready.find(x => x.id !== s.id)
  return (
    <section className="aw" aria-label="한 주 콘텐츠">
      <section className="aw-more" aria-label="다른 매체"><h3>다른 매체</h3><ul>{MORE.map(m => <li key={m.to}><Link to={m.to}><b>{m.name}</b><span>{m.text}</span></Link></li>)}</ul></section>
      <header>
        <button type="button" className="icon-btn" aria-label="지난주" onClick={() => go(addWeeks(week, -1))}><ChevronLeft size={18} /></button>
        <h2>{weekLabel(week)}</h2>
        <button type="button" className="icon-btn" aria-label="다음 주" onClick={() => go(addWeeks(week, 1))}><ChevronRight size={18} /></button>
        <span className="aw-sum"><span>한 주 <b>{WEEK.length}편</b></span><span>확인 대기 <b>{ready.length}</b></span><span>배포 예약 <b>{count(['승인', '올리는 중'])}</b></span><span>올림 <b>{count(['올림'])}</b></span><span>자료 기다림 <b>{count(['자료 기다림'])}</b></span></span>
        <span className="aw-btns">
          <Button kind="primary" size="sm" disabled={!ready.length} onClick={() => setOpen(ready[0].id)}><Send size={13} /> 준비된 {ready.length}편 확인하고 배포</Button>
        </span>
      </header>
      {todo.length > 0 && <section className="aw-todo" aria-label="채워 주시면 만들어지는 것"><h3>채워 주시면 만들어지는 것<span>{todo.length}가지</span></h3><ul>{todo.map(t => <li key={t.key}>
        <span><b>{t.name}</b><span>{t.text}{t.slot && ` · ${when(t.slot)}`}</span></span>
        {t.what === 'permit' ? <Button kind="outline" size="sm" onClick={() => setPermits(true)}>허락 확인</Button>
          : t.what === 'photo' ? <PhotoFill s={t.slot!} onDone={reload} />
          : t.what === 'meal' ? <Button kind="outline" size="sm" onClick={() => setOpen(t.slot!.id)}>맛집 적기</Button>
          : <Link className="btn btn-outline btn-sm" to="/review?m=interview">답변 보기</Link>}
      </li>)}</ul></section>}
      {d && (d.admin || !d.make || !d.publish) && <details className="aw-auto" open={!d.make || !d.publish}>
        <summary>{d.make ? '15분마다 자료를 찾아 저절로 만듭니다.' : '자동 만들기가 꺼져 있습니다.'} {d.publish ? '확인한 것은 적힌 시각에 올라갑니다.' : '정한 시각 배포가 꺼져 있습니다.'}</summary>
        <span className="aw-btns"><Button kind="outline" size="sm" onClick={() => setPermits(true)}>팝업 이미지 허락</Button></span>
        {d.admin && <span className="aw-btns">
          <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(async () => { await api.makeAuto(); reload() }, '비어 있는 자리를 채우고 있습니다. 몇 분 걸립니다.')}>지금 채우기</Button>
          <Button kind="outline" size="sm" disabled={busy} onClick={() => flip(!d.make, d.publish, d.make ? '자동 만들기를 껐습니다.' : '이제 저절로 만듭니다.')}>{d.make ? '자동 만들기 끄기' : '자동 만들기 켜기'}</Button>
          <Button kind="outline" size="sm" disabled={busy} onClick={() => flip(d.make, !d.publish, d.publish ? '정한 시각 배포를 껐습니다.' : '확인한 것은 적힌 시각에 올라갑니다.')}>{d.publish ? '정한 시각 배포 끄기' : '정한 시각 배포 켜기'}</Button>
        </span>}
      </details>}
      <ViewTabs label="대분류" active={pick} onPick={setPick} items={[{ key: 'all' as Group | 'all', label: '전체' }, ...GROUPS.map(g => ({ key: g.key as Group | 'all', label: g.name }))]} />
      {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
        : !data.length ? <Empty>{loading ? '불러오는 중' : week < weekOf() ? '이 주에는 저절로 만든 것이 없습니다.' : d?.make ? '15분 안에 이 주의 자리가 채워지기 시작합니다.' : '관리자가 자동 만들기를 켜면 이 주의 콘텐츠가 여기에 채워집니다.'}</Empty>
        : GROUPS.filter(g => pick === 'all' || g.key === pick).map(g => {
          const mine = data.filter(s => g.lines.includes(s.line))
          const cards = (list: AutoSlot[], inside = false) => <ul>{list.map(s => <li key={s.id}><Card s={s} inside={inside} onOpen={() => setOpen(s.id)} /></li>)}</ul>
          return <section key={g.key} className="aw-group"><h3>{g.name}<span>{mine.length}편</span></h3>
            {!SERIES[g.key] ? cards(mine) : <div className="aw-sets">{SERIES[g.key]!.map(x => {
              const list = mine.filter(s => inSeries(x, s))
              return list.length > 0 && <section key={x.name} className={`aw-set w${x.wide} n${Math.min(list.length, x.wide)}`}><h4>{x.name}<span>{x.about}</span><span>{list.length}편</span></h4>{cards(list, true)}</section>
            })}</div>}
          </section>
        })}
      {now && <Look key={now.id} s={now} reviews={reviews} may={!!d?.reviewer} live={!!d?.publish} place={at < 0 ? '' : `${at + 1} / ${ready.length}`} onSkip={at >= 0 && after(now) ? () => setOpen(after(now)!.id) : null} onClose={() => setOpen(null)} onFill={reload} onDone={() => { setOpen(after(now)?.id ?? null); reload(); bump() }} />}
      {permits && <Permits list={popups.data} onChange={popups.reload} onClose={() => setPermits(false)} />}
    </section>
  )
}

function useCover(s: AutoSlot, pages: number) {
  const { api } = useApp()
  const [pics, setPics] = useState<Pictures>(NONE), doc = s.studio?.doc, series = s.studio?.series
  useEffect(() => {
    if (!doc || !series) return
    let live = true
    const slots = Array.from({ length: Math.min(pages, pageCount(series, doc)) }, (_, n) => slotsOf(series, doc, n)).flat()
    loadPictures(api, doc, slots).then(p => { if (live) setPics(p) }).catch(() => undefined)
    return () => { live = false }
  }, [api, doc, series, pages])
  return pics
}
/** 카드 이름: 시리즈 제목 아래에서는 시리즈 이름 대신 그 편의 내용 */
function cardText(s: AutoSlot, inside: boolean): [string, string] {
  const name = lineName(s.line, s.form), own = s.title.replace(name, '').replace(/^WHAT’S \w+ /, '').replace(/^\s*\d{1,2}월 \d{1,2}일$/, '').trim()
  if (!inside) return [name, own]
  const p = s.line === 'howto' ? s.studio?.doc.pages[0] : undefined, flat = (t = '', by = ' ') => t.replaceAll('**', '').split('\n').filter(Boolean).join(by)
  return p?.[4] ? [flat(p[4]), flat(p[5], ', ')] : [own || s.form || '아직 정해지지 않음', '']
}
function Card({ s, inside, onOpen }: { s: AutoSlot; inside: boolean; onOpen: () => void }) {
  const pics = useCover(s, 1), bare = !s.studio && !s.job, [name, own] = cardText(s, inside)
  return (
    <button type="button" className={`aw-card${bare ? ' is-bare' : ''}${s.status === '쉼' ? ' is-off' : ''}`} onClick={onOpen}>
      {!bare && <span className="aw-cover">{s.studio ? <PageCanvas series={s.studio.series} doc={s.studio.doc} pics={pics} page={0} width={240} label={`${s.title} 표지`} /> : <Film size={20} aria-hidden="true" />}</span>}
      <span className="aw-info">
        <span className="aw-when">{when(s)}<span>{isReelLine(s.line) ? '릴스' : '캐러셀'}</span></span>
        <b>{name}</b>
        {own && <span className="aw-own">{own}</span>}
        <span><Badge tone={TONE[s.status] ?? 'outline'}>{s.status}</Badge></span>
        {s.wait[0] && s.status !== '쉼' && <span className="aw-wait">{s.wait[0]}{s.wait.length > 1 && ` 외 ${s.wait.length - 1}`}</span>}
      </span>
    </button>
  )
}

/** 완성본을 끝까지 보고 한 번에 배포 */
function Look({ s, reviews, may, live, place, onSkip, onClose, onFill, onDone }: { s: AutoSlot; reviews: Review[]; may: boolean; live: boolean; place: string; onSkip: (() => void) | null; onClose: () => void; onFill: () => void; onDone: () => void }) {
  const { api, toast } = useApp()
  const { navigate } = useRouter()
  const { run, busy: acting } = useAction()
  const reel = isReelLine(s.line), st = s.studio, pics = useCover(s, 99), job = s.job_id
  const film = useAsync(async () => (s.job?.preview_path ? api.videoPreviewUrl(s.job.preview_path) : null), [api, s.job?.preview_path], null as string | null)
  const had = reviews.find(r => r.id === (s.review_id ?? st?.review_id) && r.status !== '내림')
  // 릴스의 게시글은 완성본에서 뽑음 (검수 항목이 이미 있으면 그 글)
  const draft = useAsync(async () => {
    if (!reel) return { caption: had?.caption || (st ? captionOf(st.series, st.doc) : ''), title: '', notes: [] }
    const j = job && s.status === '확인 대기' ? (await api.videoJobs()).find(x => x.id === job) : null
    const { draftPost } = await import('../../lib/reelPublish'), d = draftPost(j?.plan as never, s.title)
    return { caption: had?.caption || d.caption, title: d.title, notes: filmNotes(j?.plan) }
  }, [api, s.id], null as { caption: string; title: string; notes: string[] } | null)
  const [text, setText] = useState<string | null>(null), [head, setHead] = useState<string | null>(null)
  const [off, setOff] = useState<Service[]>([]), [step, setStep] = useState('')
  const caption = text ?? draft.data?.caption ?? '', title = head ?? draft.data?.title ?? ''
  const services: Service[] = reel ? SERVICES.filter(v => !off.includes(v)) : ['instagram']
  const can = may && s.status === '확인 대기', problem = draft.data ? publishProblem(caption, title, services) : null
  const pages = useMemo(() => (st ? Array.from({ length: pageCount(st.series, st.doc) }, (_, n) => n) : []), [st])
  const send = async () => {
    try {
      setStep('준비하는 중')
      let id = had?.id ?? '', v = had?.version ?? 1, ok = had?.status === '승인'
      if (reel) { if (!id) id = await api.reelToReview(job!) }
      else if (st && had?.status !== '승인') {
        const p = await loadPictures(api, st.doc, pages.flatMap(n => slotsOf(st.series, st.doc, n))), files: File[] = []
        for (const n of pages) { setStep(`그림 만드는 중 ${n + 1} / ${pages.length}`); files.push(await pageFile(st.series, st.doc, p, n, `${n + 1}.jpg`)) }
        id = had?.id ?? crypto.randomUUID(); v = (had?.version ?? 0) + 1; ok = false
        await api.submitReview({ id, version: v, title: s.title, kind: '피드', caption, files }, (a, b) => setStep(`올리는 중 ${a + 1} / ${b}`))
        await api.linkStudio(s.studio_id!, id)
      }
      if (!ok) await api.decideReview(id, v, true, '')
      await api.approveAuto(s.id, id, { caption, title, services })
      toast(`${when(s)}에 올라갑니다.`)
      onDone()
    } catch (e) { toast(friendlyError(e)); setStep('') }
  }
  const set = (to: '멈춤' | '쉼' | '다시', said: string) => void run(async () => { await api.setAuto(s.id, to); onDone() }, said)
  const busy = !!step || acting
  return (
    <Modal wide title={`${lineName(s.line, s.form)} · ${when(s)}`} onClose={onClose} actions={<>
      {may && ['자료 기다림', '확인 대기', '실패'].includes(s.status) && <Button kind="outline" disabled={busy} onClick={() => set('쉼', '이 자리를 비웠습니다.')}>이 자리 쉬기</Button>}
      {may && ['쉼', '실패'].includes(s.status) && <Button kind="outline" disabled={busy} onClick={() => set('다시', '다시 만듭니다.')}>다시 하기</Button>}
      {may && s.status === '승인' && <Button kind="outline" disabled={busy} onClick={() => set('멈춤', '배포를 멈췄습니다.')}>배포 멈추기</Button>}
      {(s.studio_id || job) && !['올리는 중', '올림', '승인'].includes(s.status) && <Button kind="outline" disabled={busy} onClick={() => navigate(s.studio_id ? `/review?edit=${s.studio_id}` : `/review?m=video&reel=${job}`)}><Pencil size={14} /> 고치기</Button>}
      {onSkip && <Button kind="outline" disabled={busy} onClick={onSkip}>다음 편 {place} <ChevronRight size={14} /></Button>}
      {can && <Button kind="primary" disabled={busy || !draft.data || !!problem} onClick={() => void send()}><Send size={15} /> {step || `확인하고 ${when(s)} 배포`}</Button>}
    </>}>
      <div className="aw-look">
        {s.wait.length > 0 && <ul className="aw-need">{s.wait.map(w => <li key={w}>{w}</li>)}</ul>}
        {s.status === '자료 기다림' && emptyPhotos(s).length > 0 && <PhotoFill s={s} onDone={onFill} />}
        {s.line === 'route' && ['자료 기다림', '실패'].includes(s.status) && <MealForm s={s} onDone={onDone} />}
        {st && <ol className="aw-pages">{pages.map(n => <li key={n}><PageCanvas series={st.series} doc={st.doc} pics={pics} page={n} width={540} label={`${n + 1}장`} /></li>)}</ol>}
        {can && !!draft.data?.notes.length && <ul className="aw-need" aria-label="올리기 전에 볼 것">{draft.data.notes.map(n => <li key={n}>{n}</li>)}</ul>}
        {reel && (film.data ? <video src={film.data} controls playsInline preload="metadata" /> : <Empty>{s.status === '만드는 중' ? '촬영 영상으로 릴스를 만들고 있습니다.' : '아직 완성본이 없습니다.'}</Empty>)}
        {!st && !reel && !s.wait.length && <Empty>아직 만들기 전입니다.</Empty>}
        {can && draft.data && <div className="aw-form">
          {reel ? <fieldset><legend>올릴 채널</legend>{SERVICES.map(v => <label key={v}><input type="checkbox" checked={!off.includes(v)} onChange={e => setOff(o => (e.target.checked ? o.filter(x => x !== v) : [...o, v]))} /> {SERVICE_NAME[v]}</label>)}</fieldset> : <p className="rv-sub">{outlets(s.line).join(', ')}에 사진 {pages.length}장이 한 게시물로 올라갑니다.</p>}
          <label><span>게시 글</span><textarea className="input" rows={7} maxLength={5000} value={caption} onChange={e => setText(e.target.value)} /></label>
          {services.includes('youtube') && <label><span>유튜브 제목</span><input className="input" maxLength={100} value={title} onChange={e => setHead(e.target.value)} /></label>}
          {problem && <p className="rp-bad" role="status">{problem}</p>}
          {!live && <p className="rp-bad" role="status">정한 시각 배포가 꺼져 있어, 관리자가 켜야 올라갑니다.</p>}
        </div>}
        {!may && s.status === '확인 대기' && <p className="rv-sub">검수자의 확인을 기다립니다.</p>}
      </div>
    </Modal>
  )
}

/** 모자란 사진을 여러 장 한 번에. 앞 장부터 빈자리를 채우고, 다 차면 바로 확인 대기 */
function PhotoFill({ s, onDone }: { s: AutoSlot; onDone: () => void }) {
  const { api, toast } = useApp()
  const [step, setStep] = useState('')
  const fill = async (files: File[]) => {
    const bad = files.map(photoProblem).find(Boolean)
    if (bad) { toast(bad); return }
    try {
      setStep('여는 중')
      // 지금 저장된 것에 이어 넣음 (다른 화면에서 고친 것을 덮지 않게)
      const x = await api.studioItem(s.studio_id!)
      if (!x) throw new Error('지워진 콘텐츠입니다. 새로고침해 주세요.')
      const free = allSlots(x.series, x.doc).filter(k => !x.doc.photos[k]), n = Math.min(files.length, free.length), doc = { ...x.doc, photos: { ...x.doc.photos }, adjust: { ...x.doc.adjust } }
      for (let i = 0; i < n; i++) { setStep(`올리는 중 ${i + 1} / ${n}`); doc.photos[free[i]] = await addPicture(api, x.id, files[i]); delete doc.adjust[free[i]] }
      if (n) await api.saveStudio({ id: x.id, series: x.series, week: x.week, revision: x.revision, doc, title: x.title })
      const left = free.length - n
      if (!left && !missing(x.series, doc).length) toast(await api.readyAuto(s.id) ? '다 채웠습니다. 이제 확인하고 배포할 수 있습니다.' : '다 채웠습니다. 자동 만들기가 다시 살펴본 뒤 확인할 수 있습니다.')
      else toast(left ? `${n}장을 넣었습니다. ${left}장이 더 필요합니다.` : '사진을 넣었습니다. 남은 글은 고치기에서 채워 주세요.')
      onDone()
    } catch (e) { toast(friendlyError(e)) } finally { setStep('') }
  }
  return <label className="btn btn-outline btn-sm aw-fill" aria-disabled={!!step}><Images size={13} /> {step || '사진 넣기'}<input type="file" multiple accept={PHOTO_ACCEPT} disabled={!!step} onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void fill(f) }} /></label>
}

/** ROUTE 가운데에 들르는 맛집. 다녀온 사람만 적는다 (AI · 검색으로 채우지 않음) */
function MealForm({ s, onDone }: { s: AutoSlot; onDone: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [m, setM] = useState<Meal>(s.meal ?? { name: '', dish: '', taste: '', ad: false }), bad = mealIssue(m), put = (part: Partial<Meal>) => setM(x => ({ ...x, ...part }))
  return <form className="aw-form" onSubmit={e => { e.preventDefault(); void run(async () => { await api.saveMeal(s.id, m); onDone() }, '적어 두었습니다. 촬영 폴더가 모이면 릴스를 만듭니다.') }}>
    <p className="rv-sub">{s.form}에서 다녀온 맛집을 적으면, 그날 찍은 팝업 서너 곳과 이어 릴스 한 편을 만듭니다.</p>
    <div className="aw-pair"><label><span>가게 이름</span><input className="input" maxLength={20} value={m.name} onChange={e => put({ name: e.target.value })} /></label>
      <label><span>먹은 음식</span><input className="input" maxLength={30} value={m.dish} onChange={e => put({ dish: e.target.value })} /></label></div>
    <label><span>맛 한마디</span><input className="input" maxLength={60} value={m.taste} placeholder="예: 국물이 맑고 면이 쫄깃했어요" onChange={e => put({ taste: e.target.value })} /></label>
    <label className="aw-check"><input type="checkbox" checked={m.ad} onChange={e => put({ ad: e.target.checked })} /> 음식을 제공받았습니다 (영상과 게시 글에 표시)</label>
    <span className="aw-btns"><Button kind="primary" size="sm" type="submit" disabled={busy || !!bad}>맛집 저장</Button>{bad && (m.name || m.dish || m.taste) && <span className="rp-bad" role="status">{bad}</span>}</span>
  </form>
}

/** 브랜드의 답을 받은 곳만 누름. 누른 곳의 키비주얼만 팝업순례에 쓴다 */
function Permits({ list, onChange, onClose }: { list: AutoPopup[]; onChange: () => void; onClose: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const set = (p: AutoPopup, ok: boolean) => void run(async () => { await api.setPermit(p, ok); onChange() })
  return (
    <Modal wide title="팝업 이미지 사용 허락" onClose={onClose}>
      <div className="aw-look"><p className="rv-sub">브랜드가 써도 된다고 답한 곳만 '허락 받음'을 눌러 주세요. 지역마다 세 곳부터 팝업순례가 만들어집니다.</p>
      {!list.length ? <Empty>이 주에 볼 수 있는 팝업을 아직 찾지 못했습니다.</Empty> : <div className="aw-permits">{['성수', '여의도', '홍대'].map(r => {
        const mine = list.filter(p => p.region.startsWith(r))
        return <section key={r}><h3>{r}<span>{mine.filter(p => p.ok).length} / {mine.length}곳</span></h3><ul>{mine.map(p => <li key={p.slug}><span><b>{p.title}</b><span>{shortDate(p.end_on)}까지</span></span>
          <span className="aw-btns"><Button size="sm" kind={p.ok ? 'primary' : 'outline'} disabled={busy} aria-pressed={p.ok === true} onClick={() => set(p, true)}>허락 받음</Button><Button size="sm" kind={p.ok === false ? 'primary' : 'outline'} disabled={busy} aria-pressed={p.ok === false} onClick={() => set(p, false)}>쓰지 않음</Button></span></li>)}</ul></section>
      })}</div>}</div>
    </Modal>
  )
}

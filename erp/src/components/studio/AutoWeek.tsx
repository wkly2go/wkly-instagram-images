// 제작 첫 화면: 대분류 네 줄에 한 주치가 저절로 채워지고, 보고 한 번 누르면 적힌 시각에 올라간다
//  (2026-12-26 대표 '제작소에 있는 제작형식은 모두 삭제하고 현재 대분류에 맞게 만들어 … 클릭한번에 제작하고 배포할 수 있도록' · '목적은 제작하는게 아니고 자동 생성이야')
//  만들기는 서버(auto-make), 올리기는 검수자가 누른 것만(auto_slot_approve). 보지 않은 것까지 한꺼번에 승인하는 단추를 두지 말 것
import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Film, Images, Pencil, Send, Sparkles } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useAction, useApp, useAsync } from '../../lib/app'
import type { Review, ReviewFile } from '../../lib/contentReview'
import { shortDate, weekday } from '../../lib/date'
import { facesOpen, publishProblem, SERVICE_NAME, SERVICES, type Service } from '../../lib/reelPublish'
import { Link, useRouter } from '../../lib/router'
import { mealIssue, type Meal } from '../../lib/studio/autoMake'
import type { AutoDesk, AutoPopup, AutoSlot } from '../../lib/studio/autoWeekApi'
import { grow } from '../../lib/studio/growth'
import { addWeeks, allSlots, captionOf, missing, pageCount, slotsOf, weekLabel, weekOf } from '../../lib/studio/model'
import { canFilm, FILM_ACCEPT, FILM_PAGE, filmFile, filmPage, putFilm } from '../../lib/studio/film'
import { addPicture, loadPictures, pageFile, PHOTO_ACCEPT, photoProblem, type Pictures } from '../../lib/studio/pictures'
import { LabNote } from './LabNote'
import { offRule } from '../../lib/studio/makeRules'
import { isRoundup, rounds, roundStatus, roundText, type Round } from '../../lib/studio/roundup'
import { GROUPS, inSeries, isReelLine, lineName, LINKED, outlets, SERIES, shelf, type Group } from '../../lib/studio/weekPlan'
import { dayBoard, editedAfterOk, emptyPhotos, filled, filmNotes, gathering, openWeek, steps, weekTodo } from '../../lib/studio/weekTodo'
import { nextReady, type Ready } from '../../lib/studio/readyLine'
import { ask } from '../Ask'
import { Badge, Button, Empty, Modal, ViewTabs, type Tone } from '../ui'
import { homeText } from '../../lib/studio/legalRules'
import { FacesCheck } from './FacesCheck'
import { LegalResult } from './LegalResult'
import { CommentField } from './FirstComment'
import { PageCanvas } from './PageCanvas'
import { ReadyCounts, useReadyLine } from './ReadyLine'
import './AutoWeek.css'

import type { HomeWith } from './HomePart'
const ReadyWindow = lazy(() => import('./ReadyWindow'))
const HomePart = lazy(() => import('./HomePart'))
const HomeLine = lazy(() => import('./HomeLine'))

type Tab = Group | 'all' | 'round'

const NONE: Pictures = {}
interface Run<T> { name: string; about: string; list: T[] }
/** 이름 띠를 어디서 시작할지 붙여 가로로 이어 놓는다 */
const inRow = <T,>(all: Run<T>[]) => {
  let at = 0
  return shelf(all.map(r => r.list.length), 7).map(i => { const r = { ...all[i], at }; at += r.list.length; return r })
}
/** 한 주를 시리즈마다 가로로 잇는다: WHAT’S 는 시리즈별로, 나머지는 대분류 하나가 한 묶음. 결산은 어느 자리에 있든 '결산' 묶음으로 */
const runsOf = (week: AutoSlot[], pick: Tab) => {
  const data = week.filter(s => !isRoundup(s)), sum = pick === 'all' ? week.filter(isRoundup) : []
  const all = GROUPS.filter(g => pick === 'all' || g.key === pick).flatMap(g => {
    const mine = data.filter(s => g.lines.includes(s.line))
    return g.key === 'whats' ? SERIES.whats!.map(x => ({ name: x.name, about: x.about, list: mine.filter(s => inSeries(x, s)) })) : [{ name: g.name, about: '', list: mine }]
  }).concat({ name: '결산', about: '', list: sum }).filter(r => r.list.length)
  return inRow(all)
}
/** 결산 단추: 고른 주와 상관없이 인스타그램 것과 홈페이지 것을 나눠 이어 놓음 */
const roundRuns = (list: Round[]) => inRow((['인스타그램', '홈페이지'] as const).map(name => ({ name: `결산 ${name}`, about: '', list: list.filter(x => x.place === name) })).filter(r => r.list.length))
/** 이름 줄이 쓸 수 있는 칸 수: 그 줄에 남은 칸과 편수 가운데 작은 것 */
const room = (at: number, n: number, cols: number) => Math.min(n, cols - (at % cols))
const TONE: Partial<Record<AutoSlot['status'], Tone>> = { '확인 대기': 'yellow', 승인: 'green', 올림: 'gray', 실패: 'red', '확인 필요': 'red' }
/** 편성에 자리가 없는 결산은 검수 상태로 보임 */
const ROUND_TONE: Record<string, Tone> = { '확인할 것': 'yellow', 배포완료: 'gray', '수정 요청': 'red' }
const when = (s: Pick<AutoSlot, 'day' | 'hm'>) => `${shortDate(s.day)}(${weekday(s.day)}) ${s.hm}`
const day = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)

export function AutoWeek({ reviews }: { reviews: Review[] }) {
  const { api, me, version, bump } = useApp()
  const { query, navigate } = useRouter()
  const { run, busy } = useAction()
  const here = weekOf(), next = weekOf(new Date(Date.now() + 2 * 86400_000)), today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), asked = query.get('of') ?? ''
  const left = useAsync(async () => (here === next ? [] : api.autoSlots(here, day(here, 6)).catch(() => [])), [api, version, here, next], null as AutoSlot[] | null)
  const first = openWeek(here, next, left.data, today)
  const week = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? weekOf(new Date(`${asked}T03:00:00Z`)) : first
  const to = day(week, 6)
  const desk = useAsync(() => api.autoDesk(), [api, version], null as AutoDesk | null)
  const { data, loading, error, reload } = useAsync(() => api.autoSlots(week, to), [api, version, week], [] as AutoSlot[])
  const kept = useAsync(() => api.autoRoundups(), [api, version], [] as AutoSlot[]), sums = useMemo(() => rounds(kept.data, reviews), [kept.data, reviews])
  const popups = useAsync(() => api.autoPopups(week, to), [api, version, week], [] as AutoPopup[])
  const [pick, setPick] = useState<Tab>('all'), [date, setDate] = useState('')
  // 검수 확인 알림에서 온 주소(&open=편)는 그 편의 확인 창을 바로 연다
  const linked = query.get('open')
  const [open, setOpen] = useState<string | null>(linked)
  useEffect(() => { if (linked) setOpen(linked) }, [linked])
  const [permits, setPermits] = useState(false)
  const ready = useReadyLine(data, reviews, today, me.role === 'admin' && !me.is_agent), line = ready.line, [other, setOther] = useState<Exclude<Ready, { kind: 'sns' }> | null>(null)
  const working = data.some(s => s.status === '만드는 중' || s.status === '올리는 중')
  useEffect(() => {
    if (!working) return
    const t = window.setInterval(reload, 20_000)
    return () => window.clearInterval(t)
  }, [working, reload])
  // 고치기에서 번호 자리를 다 누르고 돌아왔으면 바로 확인 대기로
  useEffect(() => {
    const done = data.filter(filled)
    if (done.length) void Promise.all(done.map(s => api.readyAuto(s.id).catch(() => false))).then(r => { if (r.some(Boolean)) reload() })
  }, [data, api, reload])
  const go = (w: string) => { setOpen(null); setDate(''); navigate(w === first ? '/review?s=make' : `/review?s=make&of=${w}`) }
  const now = [...data, ...kept.data, ...ready.slots].find(s => s.id === open) ?? null, d = desk.data
  const flip = (make: boolean, publish: boolean, said: string) => void run(async () => { await api.switchAuto(make, publish); desk.reload() }, said)
  const todo = weekTodo(data, today), at = now ? line.findIndex(x => x.key === now.id) : -1
  // 승인만 남은 것은 종류가 달라도 한 줄로 이어 연다. 편성에 없는 것(홈페이지 글 · 레터 · 메일)은 ReadyWindow
  const show = (x: Ready | null) => { setOpen(x?.kind === 'sns' ? x.slot.id : null); setOther(x && x.kind !== 'sns' ? x : null) }
  const after = (key: string) => nextReady(line, key)
  const finish = (key: string) => { show(pick === 'round' ? null : after(key)); ready.hide(key); reload(); ready.reload(); bump() }
  return (
    <section className="aw" aria-label="한 주 콘텐츠">
      <header>
        <button type="button" className="icon-btn" aria-label="지난주" onClick={() => go(addWeeks(week, -1))}><ChevronLeft size={18} /></button>
        <h2>{weekLabel(week)}</h2>
        <button type="button" className="icon-btn" aria-label="다음 주" onClick={() => go(addWeeks(week, 1))}><ChevronRight size={18} /></button>
        <span className="aw-sum">{steps(data).map(x => <span key={x.name}>{x.name} <b>{x.n}</b></span>)}</span>
        <span className="aw-btns">
          <Button kind="primary" size="sm" disabled={!line.length} onClick={() => show(line[0])}><Send size={13} /> 준비된 {line.length}건 확인하고 배포</Button>
        </span>
      </header>
      <ReadyCounts line={line} onOpen={show} />
      <Suspense fallback={null}><HomeLine /></Suspense>
      {data.length > 0 && <div className="aw-days" role="group" aria-label="요일 고르기">{dayBoard(week, data).map(x => <button key={x.day} type="button" aria-pressed={date === x.day} className={x.day === today ? 'is-today' : undefined} onClick={() => setDate(date === x.day ? '' : x.day)}>
        <b>{weekday(x.day)} <span>{shortDate(x.day)}</span>{x.day === today && <em>오늘</em>}</b><span>{x.n}편</span><span>{x.say}</span>
      </button>)}</div>}
      {todo.length + (ready.letter ? 1 : 0) > 0 && <section className="aw-todo" aria-label="채워 주시면 만들어지는 것"><h3>채워 주시면 만들어지는 것<span>{todo.length + (ready.letter ? 1 : 0)}가지</span></h3><ul>{todo.map(t => <li key={t.key}>
        <span><b>{t.name}</b><span>{t.text}{t.slot && ` · ${when(t.slot)}`}</span></span>
        {t.what === 'photo' ? <PhotoFill s={t.slot!} onDone={reload} />
          : t.what === 'meal' ? <Button kind="outline" size="sm" onClick={() => setOpen(t.slot!.id)}>맛집 적기</Button>
          : t.what === 'pins' ? <Link className="btn btn-outline btn-sm" to={`/review?edit=${t.slot!.studio_id}`}>번호 누르기</Link>
          : t.what === 'script' ? <Link className="btn btn-outline btn-sm" to={`/review?m=video&reel=${t.slot!.job_id}`}>멘트 보기</Link>
          : t.what === 'draft' ? <Link className="btn btn-outline btn-sm" to="/review?m=draft&dt=trend">원고 정하기</Link>
          : <Link className="btn btn-outline btn-sm" to="/review?m=interview">답변 보기</Link>}
      </li>)}{ready.letter && <li><span><b>더위클리 레터</b><span>빠진 곳 {ready.letter.block.length}곳 채우기 · {shortDate(ready.letter.issue)}({weekday(ready.letter.issue)}) 10:00</span></span><Link className="btn btn-outline btn-sm" to={`/review?m=letter&letter=${ready.letter.issue}`}>레터 채우기</Link></li>}</ul></section>}
      {d && (d.admin || !d.make || !d.publish) && <details className="aw-auto" open={!d.make || !d.publish}>
        <summary>{d.make ? '15분마다 자료를 찾아 저절로 만듭니다.' : '자동 만들기가 꺼져 있습니다.'} {d.publish ? '확인한 것은 적힌 시각에 올라갑니다.' : '정한 시각 배포가 꺼져 있습니다.'}</summary>
        <span className="aw-btns"><Button kind="outline" size="sm" onClick={() => setPermits(true)}>팝업 이미지 허락</Button></span>
        {d.admin && <span className="aw-btns">
          <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(async () => { await api.makeAuto(); reload() }, '비어 있는 자리를 채우고 있습니다. 몇 분 걸립니다.')}>지금 채우기</Button>
          <Button kind="outline" size="sm" disabled={busy} onClick={() => flip(!d.make, d.publish, d.make ? '자동 만들기를 껐습니다.' : '이제 저절로 만듭니다.')}>{d.make ? '자동 만들기 끄기' : '자동 만들기 켜기'}</Button>
          <Button kind="outline" size="sm" disabled={busy} onClick={() => flip(d.make, !d.publish, d.publish ? '정한 시각 배포를 껐습니다.' : '확인한 것은 적힌 시각에 올라갑니다.')}>{d.publish ? '정한 시각 배포 끄기' : '정한 시각 배포 켜기'}</Button>
        </span>}
      </details>}
      {!date && <ViewTabs label="대분류" active={pick} onPick={setPick} items={[{ key: 'all' as Tab, label: '전체' }, ...GROUPS.map(g => ({ key: g.key as Tab, label: g.name })), { key: 'round' as Tab, label: '결산' }]} />}
      {pick === 'round' && !date ? kept.error ? <p className="rv-sub">{kept.error} <Button kind="outline" size="sm" onClick={kept.reload}>다시 불러오기</Button></p>
        : !sums.length ? <Empty>{kept.loading ? '불러오는 중' : '아직 만든 결산이 없습니다.'}</Empty>
        : <Shelf runs={roundRuns(sums)} idOf={x => x.key} card={x => <Card s={x.slot} round={x} reviews={reviews} today={today} inside onOpen={() => (x.slot ? setOpen(x.slot.id) : navigate(`/review?id=${x.review!.id}`))} />} />
        : error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
        : !data.length ? <Empty>{loading ? '불러오는 중' : week < weekOf() ? '이 주에는 저절로 만든 것이 없습니다.' : d?.make ? '15분 안에 이 주의 자리가 채워지기 시작합니다.' : '관리자가 자동 만들기를 켜면 이 주의 콘텐츠가 여기에 채워집니다.'}</Empty>
        : date ? <div className="aw-week"><section className="aw-group"><h3>{weekday(date)}요일 {shortDate(date)}<span>{data.filter(s => s.day === date).length}편</span><Button kind="outline" size="sm" onClick={() => setDate('')}>한 주 모두 보기</Button></h3>
          <ul className="aw-cards">{data.filter(s => s.day === date).map(s => <li key={s.id}><Card s={s} reviews={reviews} today={today} onOpen={() => setOpen(s.id)} /></li>)}</ul></section></div>
        : <Shelf runs={runsOf(data, pick)} idOf={s => s.id} card={s => <Card s={s} reviews={reviews} today={today} inside onOpen={() => setOpen(s.id)} />} />}
      {now && <Look key={now.id} s={now} reviews={reviews} may={!!d?.reviewer} live={!!d?.publish} place={at < 0 ? '' : `${at + 1} / ${line.length}`} onSkip={at >= 0 && after(now.id) ? () => show(after(now.id)) : null} onClose={() => setOpen(null)} onFill={() => { reload(); kept.reload() }} onDone={() => finish(now.id)} />}
      {other && <Suspense fallback={null}><ReadyWindow key={other.key} now={other} line={line} mails={ready.mails} today={today} may={!!d?.reviewer} go={show} done={x => finish(x.key)} close={() => setOther(null)} /></Suspense>}
      {permits && <Permits list={popups.data} onChange={popups.reload} onClose={() => setPermits(false)} />}
    </section>
  )
}

/** 묶음마다 이름 띠를 얹어 같은 크기 카드를 가로로 이어 놓음 */
function Shelf<T>({ runs, idOf, card }: { runs: (Run<T> & { at: number })[]; idOf: (x: T) => string; card: (x: T) => ReactNode }) {
  return <ul className="aw-week aw-shelf">{runs.flatMap(r => r.list.map((x, i) => <li key={idOf(x)} className={i === r.list.length - 1 ? 'is-end' : undefined}>
    <div className="aw-name">{i ? <span className="aw-more" aria-hidden="true">{r.name}</span>
      : <div style={{ '--s7': room(r.at, r.list.length, 7), '--s4': room(r.at, r.list.length, 4), '--s2': room(r.at, r.list.length, 2) } as CSSProperties}><h3>{r.name}</h3><span>{r.list.length}편</span>{r.about && <span>{r.about}</span>}</div>}</div>
    {card(x)}
  </li>))}</ul>
}

function useCover(s: AutoSlot | null, pages: number) {
  const { api } = useApp()
  const [pics, setPics] = useState<Pictures>(NONE), doc = s?.studio?.doc, series = s?.studio?.series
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
  if (isRoundup(s)) return roundText(s.title || s.form)
  const name = lineName(s.line, s.form), rest = s.title.replace(name, '').replace(/^WHAT’S \w+ /, '').replace(/^\s*\d{1,2}월 \d{1,2}일$/, '').trim()
  // 트렌드 글 제목은 '질문: 주제' 꼴이라 주제를 앞에 (좁은 칸에서도 무슨 편인지 보이게)
  const [ask, topic] = s.line === 'trend' ? rest.split(/:\s+/, 2) : [], own = topic ? `${topic}, ${ask}` : rest
  if (!inside) return [name, own]
  if (s.line === 'tour') return [s.form, own.replace(s.form, '').trim()]
  if (topic) return [topic, ask]
  const p = s.line === 'howto' ? s.studio?.doc.pages[0] : undefined, flat = (t = '', by = ' ') => t.replaceAll('**', '').split('\n').filter(Boolean).join(by)
  // HOW TO 는 한 줄로 이어 놓으니 무엇을 다룬 편인지(참여 코너 · 포토존 …)를 이름으로
  const kind = SERIES.howto!.find(x => inSeries(x, s))?.about
  if (p?.[4] && kind) return [kind, flat(p[4]).startsWith(kind) ? flat(p[5], ', ') : flat(p[4])]
  return p?.[4] ? [flat(p[4]), flat(p[5], ', ')] : kind ? [kind, own] : [own || (s.form === LINKED ? '' : s.form) || '아직 정해지지 않음', '']
}
/** 릴스는 완성본의 커버 그림 */
function FilmCover({ path }: { path: string | null }) {
  const { api } = useApp()
  const { data } = useAsync(async () => (path ? api.videoPreviewUrl(path).catch(() => null) : null), [api, path], null as string | null)
  return data ? <img src={data} alt="" loading="lazy" /> : <Film size={20} aria-hidden="true" />
}
/** 제작실 밖에서 만들어 검수 건으로만 이어 둔 편 (2026-12-30 확정된 인터뷰를 편성에): 그림 · 글 · 첫 댓글은 그 검수 건의 지금 판 */
const linkedReview = (s: AutoSlot, reviews: Review[]) => (!s.studio_id && !s.job_id && s.review_id ? reviews.find(r => r.id === s.review_id) : undefined)
const shotsOf = (r?: Review) => (r ? r.files.filter(f => f.version === r.version).sort((a, b) => a.sort - b.sort) : [])
/** 검수 건의 완성 그림 한 장 */
function Shot({ file, label }: { file: ReviewFile; label: string }) {
  const { api } = useApp()
  const { data } = useAsync(async () => (file.path ? api.reviewFileUrl(file).catch(() => null) : null), [api, file.id], null as string | null)
  return data ? file.mime.startsWith('video/') ? <video src={data} controls playsInline preload="metadata" aria-label={label} /> : <img src={data} alt={label} loading="lazy" /> : <span className="aw-shot">{label}</span>
}
/** 결산(round)은 편성에 자리가 없는 검수 건도 같은 카드로 보이고, 누르면 언제 올라가는지를 그림 아래에 적음 */
function Card({ s, reviews, round, inside = false, today, onOpen }: { s: AutoSlot | null; reviews: Review[]; round?: Round; inside?: boolean; today: string; onOpen: () => void }) {
  const item = s ? linkedReview(s, reviews) : round?.review ?? undefined, title = s?.title ?? item?.title ?? '', status = s?.status ?? (round ? roundStatus(round) : '')
  const shot = shotsOf(item)[0], pics = useCover(s, 1), bare = !s?.studio && !s?.job && !shot, [name, own] = s ? cardText(s, inside) : roundText(title)
  const wait = (s && s.status !== '쉼' && s.wait[0]) || round?.how, more = s && s.status !== '쉼' ? s.wait.length : 0
  const off = status === '쉼', done = round ? round.done : status === '올림'
  const at = s ?? (round?.at ? { day: round.at.slice(0, 10), hm: round.at.slice(11) } : null)
  return (
    <button type="button" className={`aw-card${off ? ' is-off' : done ? ' is-done' : ''}`} title={[name, own].filter(Boolean).join(' · ')} onClick={onOpen}>
      <span className="aw-cover">{s?.studio ? <PageCanvas series={s.studio.series} doc={s.studio.doc} pics={pics} page={0} width={240} label={`${title} 표지`} /> : shot ? <Shot file={shot} label={`${title} 표지`} /> : s?.job ? <FilmCover path={s.job.cover ?? null} /> : !wait && <Film size={20} aria-hidden="true" />}
        {wait && <span className={`aw-wait${bare ? '' : ' is-over'}`}>{wait}{more > 1 && ` 외 ${more - 1}`}</span>}</span>
      <span className="aw-info">
        <span className="aw-when">{!at ? '날짜 정하기 전' : at.day === today ? `오늘 ${at.hm}` : when(at)}</span>
        <span className="aw-text"><b>{name}</b>{own && <span>{own}</span>}</span>
        <span className="aw-foot"><Badge tone={TONE[status as AutoSlot['status']] ?? ROUND_TONE[status] ?? 'outline'}>{status}</Badge><span>{round ? (round.place === '홈페이지' ? '홈페이지' : '인스타') : isReelLine(s!.line) ? '릴스' : '캐러셀'}</span></span>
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
  const linked = linkedReview(s, reviews), shots = shotsOf(linked)
  // 릴스의 게시글은 완성본에서 뽑음 (검수 항목이 이미 있으면 그 글)
  const draft = useAsync(async () => {
    if (!reel) return { caption: had?.caption || (st ? grow(s.line, captionOf(st.series, st.doc)) : ''), title: '', notes: [], plan: null, sec: null, faces: false }
    const j = job && s.status === '확인 대기' ? (await api.videoJobs()).find(x => x.id === job) : null
    const { draftPost } = await import('../../lib/reelPublish'), d = draftPost(j?.plan as never, s.title)
    const until = (j?.plan as { blocks?: { card?: { until?: string } }[] } | undefined)?.blocks?.find(b => b.card?.until)?.card?.until
    return { caption: had?.caption || grow(s.line, d.caption, !!until && until < s.day), title: d.title, notes: filmNotes(j?.plan), plan: j?.plan ?? null, sec: j?.duration_seconds ?? null, faces: !!j && facesOpen(j) }
  }, [api, s.id], null as { caption: string; title: string; notes: string[]; plan: unknown; sec: number | null; faces: boolean } | null)
  // AI 가 얼굴을 다시 보지 않은 릴스는 영상을 보고 눌러야 배포할 수 있다
  const [legal, setLegal] = useState(false)
  const [seen, setSeen] = useState(false), unseen = !!draft.data?.faces && !seen
  const [text, setText] = useState<string | null>(null), [head, setHead] = useState<string | null>(null)
  const [off, setOff] = useState<Service[]>([]), [step, setStep] = useState('')
  // 첫 댓글(해시태그)은 본문과 함께 여기서 확인하고, 인스타그램에 올라간 직후 한 번 답니다
  const [note, setNote] = useState<string | null>(null), first = note ?? had?.comment?.body ?? st?.doc.comment ?? ''
  const caption = text ?? draft.data?.caption ?? '', title = head ?? draft.data?.title ?? ''
  const services: Service[] = reel ? SERVICES.filter(v => !off.includes(v)) : ['instagram']
  const can = may && s.status === '확인 대기' && (!linked || ['검수 대기', '승인'].includes(linked.status) && shots.length > 0), problem = draft.data ? publishProblem(caption, title, services) : null
  const pages = useMemo(() => (st ? Array.from({ length: pageCount(st.series, st.doc) }, (_, n) => n) : []), [st])
  // 같은 편의 홈페이지 글도 이 창에서 함께 보고 함께 배포 (인터뷰와 결산도)
  const withHome = s.status !== '쉼', [home, setHome] = useState<HomeWith>({ pack: null, busy: withHome })
  const clip = filmPage(st?.doc), odd = offRule(s.line, { pages: reel ? undefined : st ? pages.length : shots.length, caption })
  const send = async () => {
    try {
      setStep('준비하는 중')
      // 화면이 들고 있던 것이 아니라 지금 검수 상태로: 앞서 누르다 멈춘 편을 다시 눌러도 같은 검수 건을 이어 씀
      const open = s.review_id ?? (reel ? await api.reelToReview(job!) : (await api.studioItem(s.studio_id!))?.review_id)
      const had = open ? (await api.listReviews()).find(r => r.id === open) : undefined
      if (!st && !reel && (!had || had.version !== linked?.version || had.caption !== linked.caption)) throw new Error('그 사이 새 판이 올라왔습니다. 창을 닫고 새로고침해 다시 확인해 주세요.')
      const redo = editedAfterOk(st?.updated_at, had)
      let id = had?.id ?? open ?? '', v = had?.version ?? 1, ok = had?.status === '승인'
      if (st && !reel && (redo || had?.status !== '승인')) {
        const p = await loadPictures(api, st.doc, pages.flatMap(n => slotsOf(st.series, st.doc, n))), files: File[] = []
        for (const n of pages) { setStep(`그림 만드는 중 ${n + 1} / ${pages.length}`); files.push(await filmFile(api, st.doc, n) ?? await pageFile(st.series, st.doc, p, n, `${n + 1}.jpg`)) }
        if (redo) await api.decideReview(had!.id, had!.version, false, '승인한 뒤에 고친 내용으로 다시 만듭니다.')
        id = had?.id ?? crypto.randomUUID(); v = (had?.version ?? 0) + 1; ok = false
        await api.submitReview({ id, version: v, title: s.title, kind: '피드', caption, files }, (a, b) => setStep(`올리는 중 ${a + 1} / ${b}`))
        await api.linkStudio(s.studio_id!, id)
      }
      if (first.trim() !== (had?.comment?.body ?? '')) await api.saveFirstComment(id, first.trim())
      if (draft.data?.faces) await api.videoFacesOk(job!)
      if (!ok) { await api.legalOk(id, v, `slot:${s.id}`); await api.decideReview(id, v, true, '') }
      await api.approveAuto(s.id, id, { caption, title, services })
      // SNS 는 이미 승인됐으니 홈페이지 글만 안 되면 그렇게 알림. 글은 '준비된 N건'에 그대로 남아 다시 누를 수 있음
      let also = ''
      if (home.pack) try { await (await import('../../lib/studio/homeSend')).sendHome(api, home.pack, setStep, `slot:${s.id}`); also = ' 홈페이지 글도 함께 보냈습니다.' } catch (e) { also = ` 홈페이지 글은 보내지 못했습니다. ${friendlyError(e)}` }
      toast(`${when(s)}에 올라갑니다.${also}`)
      onDone()
    } catch (e) { toast(friendlyError(e)); setStep('') }
  }
  const set = (to: '멈춤' | '쉼' | '다시', said: string) => void run(async () => { await api.setAuto(s.id, to); onDone() }, said)
  const busy = !!step || acting
  const rewrite = async () => {
    if (!(await ask('AI로 다시 쓸까요? 지금 글과 눌러 둔 번호 자리는 새것으로 바뀝니다.'))) return
    setStep('AI가 쓰는 중')
    await run(async () => { await api.rewriteHowto(s.id); onFill() }, 'AI가 사진을 보고 글과 번호 자리를 다시 썼습니다.')
    setStep('')
  }
  return (
    <Modal wide title={`${isRoundup(s) ? '결산' : lineName(s.line, s.form)} · ${when(s)}`} onClose={onClose} actions={<>
      {may && ['자료 기다림', '확인 대기', '실패'].includes(s.status) && <Button kind="outline" disabled={busy} onClick={() => set('쉼', '이 자리를 비웠습니다.')}>이 자리 쉬기</Button>}
      {may && ['쉼', '실패'].includes(s.status) && <Button kind="outline" disabled={busy} onClick={() => set('다시', '다시 만듭니다.')}>다시 하기</Button>}
      {may && s.status === '승인' && <Button kind="outline" disabled={busy} onClick={() => set('멈춤', '배포를 멈췄습니다.')}>배포 멈추기</Button>}
      {(s.studio_id || job) && !['올리는 중', '올림', '승인'].includes(s.status) && <Button kind="outline" disabled={busy} onClick={() => navigate(s.studio_id ? `/review?edit=${s.studio_id}` : `/review?m=video&reel=${job}`)}><Pencil size={14} /> 고치기</Button>}
      {linked && <Button kind="outline" disabled={busy} onClick={() => navigate(`/review?id=${linked.id}`)}>검수 화면 열기</Button>}
      {onSkip && <Button kind="outline" disabled={busy} onClick={onSkip}>다음 {place} <ChevronRight size={14} /></Button>}
      {can && <Button kind="primary" disabled={busy || !draft.data || !!problem || unseen || home.busy || !legal} onClick={() => void send()}><Send size={15} /> {step || `확인하고 ${when(s)} 배포`}</Button>}
    </>}>
      <div className="aw-look">
        {s.wait.length > 0 && <ul className="aw-need">{s.wait.map(w => <li key={w}>{w}</li>)}</ul>}
        {s.status === '자료 기다림' && emptyPhotos(s).length > 0 && <PhotoFill s={s} onDone={onFill} />}
        {may && s.line === 'howto' && st && !/^(week|month)$/.test(st.doc.pages[0]?.[0] ?? '') && !gathering(s) && ['자료 기다림', '확인 대기'].includes(s.status) && <Button kind="outline" size="sm" className="aw-ai" disabled={busy} onClick={() => void rewrite()}><Sparkles size={13} /> {step || 'AI로 다시 쓰기'}</Button>}
        {s.line === 'route' && ['자료 기다림', '실패'].includes(s.status) && <MealForm s={s} onDone={onDone} />}
        {st && <ol className="aw-pages">{pages.map(n => <li key={n}>{n === clip ? <Clip path={st.doc.film!.path} /> : <PageCanvas series={st.series} doc={st.doc} pics={pics} page={n} width={540} label={`${n + 1}장`} />}</li>)}</ol>}
        {shots.length > 0 && <ol className="aw-pages">{shots.map((f, n) => <li key={f.id}><Shot file={f} label={`${n + 1}장`} /></li>)}</ol>}
        {linked?.status === '수정 요청' && <p className="rp-bad" role="status">수정 요청을 보낸 편입니다. 새 판이 올라오면 다시 확인할 수 있습니다.</p>}
        {st && may && ['자료 기다림', '확인 대기', '실패'].includes(s.status) && canFilm(st.series, st.doc) && <FilmPut s={s} on={clip >= 0} onDone={onFill} />}
        {can && !!draft.data?.notes.length && <ul className="aw-need" aria-label="올리기 전에 볼 것">{draft.data.notes.map(n => <li key={n}>{n}</li>)}</ul>}
        {can && reel && draft.data && <LabNote plan={draft.data.plan} sec={draft.data.sec} caption={caption} />}
        {can && draft.data && odd.length > 0 && <ul className="aw-need" aria-label="제작 규칙과 다른 점">{odd.map(n => <li key={n}>{n}</li>)}</ul>}
        {reel && (film.data ? <video src={film.data} controls playsInline preload="metadata" /> : <Empty>{s.job?.status === '멘트 확인' ? "장면을 나눠 두었습니다. '고치기'에서 멘트를 확인해 주세요." : s.status === '만드는 중' ? '촬영 영상으로 릴스를 만들고 있습니다.' : '아직 완성본이 없습니다.'}</Empty>)}
        {can && draft.data?.faces && <FacesCheck checked={seen} disabled={busy} onChange={setSeen} />}
        {!st && !reel && !shots.length && !s.wait.length && <Empty>아직 만들기 전입니다.</Empty>}
        {can && draft.data && <div className="aw-form">
          {reel ? <fieldset><legend>올릴 채널</legend>{SERVICES.map(v => <label key={v}><input type="checkbox" checked={!off.includes(v)} onChange={e => setOff(o => (e.target.checked ? o.filter(x => x !== v) : [...o, v]))} /> {SERVICE_NAME[v]}</label>)}</fieldset> : <p className="rv-sub">{outlets(s.line).join(', ')}에 사진 {st ? pages.length : shots.length}장이 한 게시물로 올라갑니다.</p>}
          <label><span>게시 글</span><textarea className="input" rows={7} maxLength={5000} value={caption} onChange={e => setText(e.target.value)} /></label>
          {services.includes('instagram') && <CommentField value={first} caption={caption} onChange={setNote} />}
          {services.includes('youtube') && <label><span>유튜브 제목</span><input className="input" maxLength={100} value={title} onChange={e => setHead(e.target.value)} /></label>}
          {problem && <p className="rp-bad" role="status">{problem}</p>}
          {!live && <p className="rp-bad" role="status">정한 시각 배포가 꺼져 있어, 관리자가 켜야 올라갑니다.</p>}
        </div>}
        {linked && s.status !== '쉼' && !can && linked.caption && <p className="rv-cap">{linked.caption}</p>}
        {withHome && <Suspense fallback={null}><HomePart s={s} may={may} along={can} onPack={setHome} onDone={onDone} /></Suspense>}
        {can && draft.data && !home.busy && <LegalResult target={`slot:${s.id}`} text={homeText(home.pack)} later={s.line === 'tour'} stamp={st?.updated_at ?? ''} onReady={setLegal} />}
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

/** 영상으로 올라가는 장 */
function Clip({ path }: { path: string }) {
  const { api } = useApp(), [src, setSrc] = useState('')
  useEffect(() => {
    let live = true, url = ''
    api.studioFilm(path).then(b => { if (live) setSrc(url = URL.createObjectURL(b)) }).catch(() => undefined)
    return () => { live = false; if (url) URL.revokeObjectURL(url) }
  }, [api, path])
  return <video src={src || undefined} controls playsInline muted preload="metadata" aria-label={`${FILM_PAGE + 1}장 영상`} />
}
/** TREND NOW 2번째 장을 밈 영상으로 */
function FilmPut({ s, on, onDone }: { s: AutoSlot; on: boolean; onDone: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const put = (f: File | null) => void run(async () => { await putFilm(api, s.studio_id!, f); onDone() }, f ? '2번째 장에 영상을 넣었습니다.' : '영상을 뺐습니다. 2번째 장은 그림으로 올라갑니다.')
  return <div className="aw-film">
    <label className="btn btn-outline btn-sm aw-fill" aria-disabled={busy}><Film size={13} /> {busy ? '올리는 중' : on ? '2번째 장 영상 바꾸기' : '2번째 장에 밈 영상 넣기'}<input type="file" accept={FILM_ACCEPT} disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) put(f) }} /></label>
    {on && <Button kind="outline" size="sm" disabled={busy} onClick={() => put(null)}>영상 빼기</Button>}
    <span className="rv-sub">세로 3:4 MP4, 3초부터 60초까지</span>
  </div>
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

/** 브랜드의 답. '쓰지 않음'은 팝업순례에서 뺀다(순례는 답을 기다리지 않음) */
function Permits({ list, onChange, onClose }: { list: AutoPopup[]; onChange: () => void; onClose: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const set = (p: AutoPopup, ok: boolean) => void run(async () => { await api.setPermit(p, ok); onChange() })
  return (
    <Modal wide title="팝업 이미지 사용 허락" onClose={onClose}>
      <div className="aw-look"><p className="rv-sub">팝업순례는 답을 기다리지 않고 만들고, 허락 메일은 올린 뒤 섭외 화면에 준비됩니다. 답이 온 곳을 적어 주세요. '쓰지 않음'을 누른 곳은 순례에서 빠집니다.</p>
      {!list.length ? <Empty>이 주에 볼 수 있는 팝업을 아직 찾지 못했습니다.</Empty> : <div className="aw-permits">{['성수', '여의도', '홍대'].map(r => {
        const mine = list.filter(p => p.region.startsWith(r))
        return <section key={r}><h3>{r}<span>{mine.filter(p => p.ok).length} / {mine.length}곳</span></h3><ul>{mine.map(p => <li key={p.slug}><span><b>{p.title}</b><span>{shortDate(p.end_on)}까지</span></span>
          <span className="aw-btns"><Button size="sm" kind={p.ok ? 'primary' : 'outline'} disabled={busy} aria-pressed={p.ok === true} onClick={() => set(p, true)}>허락 받음</Button><Button size="sm" kind={p.ok === false ? 'primary' : 'outline'} disabled={busy} aria-pressed={p.ok === false} onClick={() => set(p, false)}>쓰지 않음</Button></span></li>)}</ul></section>
      })}</div>}</div>
    </Modal>
  )
}

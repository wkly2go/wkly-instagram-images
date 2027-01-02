// 제작실 첫 화면: 주마다 여섯 시리즈 (2026-12-22)
import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, CircleHelp, LayoutTemplate, ListChecks, Plus, Upload } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { statusLabel, type Review } from '../../lib/contentReview'
import { Link, useRouter } from '../../lib/router'
import { MAKE_NAMES, MAKE_NAV, makeKind, makePath, type MakeKind } from '../../lib/studio/makeTabs'
import { addWeeks, CARDS, CARRY, CLASSIC, defaultTitle, DESIGN_OPEN, emptyDoc, ENGINE, seriesOf, slotsOf, weekLabel, weekOf, type SeriesKey } from '../../lib/studio/model'
import { loadPictures, type Pictures } from '../../lib/studio/pictures'
import { canSend, outreachTab } from '../../lib/studio/outreachApi'
import type { StudioRow } from '../../lib/studio/studioApi'
import { Badge, Button, Empty, type Tone } from '../ui'
import { PostedLinks } from './PostedLinks'
import { AutoWeek } from './AutoWeek'
import { PageCanvas } from './PageCanvas'
import { RecentResults } from './RecentResults'
import { StudioEditor } from './StudioEditor'
import { TemplatePick } from './TemplatePick'
import './Studio.css'

const Texts = lazy(() => import('../GrowthWorkspace').then(m => ({ default: () => <m.GrowthWorkspace kind="content" embedded /> })))
const Letters = lazy(() => import('./LetterDesk').then(m => ({ default: m.LetterDesk })))
const Trends = lazy(() => import('./TrendDesk').then(m => ({ default: m.TrendDesk })))
const TrendEdit = lazy(() => import('./TrendEditor').then(m => ({ default: m.TrendEditor })))
const Popups = lazy(() => import('./PopupDesk').then(m => ({ default: m.PopupDesk })))
const PopupEdit = lazy(() => import('./PopupEditor').then(m => ({ default: m.PopupEditor })))
const HomeDesk = lazy(() => import('./HomeDesk'))
const Drafts = lazy(() => import('./DraftDesk'))
const Backlinks = lazy(() => import('./BacklinkDesk'))
const Outreaches = lazy(() => import('./OutreachDesk'))
const Interviews = lazy(() => import('./InterviewDesk').then(m => ({ default: m.InterviewDesk })))
const InterviewEdit = lazy(() => import('./InterviewEditor').then(m => ({ default: m.InterviewEditor })))
const MakeList = lazy(() => import('./MakeList').then(m => ({ default: m.MakeList })))
const CreativeDesk = lazy(() => import('./CreativeDesk').then(m => ({ default: m.CreativeDesk })))
const Videos = lazy(() => import('../VideoEdits').then(m => ({ default: m.VideoEdits })))
const Guide = lazy(() => import('./StudioGuide'))
const Rules = lazy(() => import('./MakeRules'))
const Legal = lazy(() => import('./LegalGuide'))
const Design = lazy(() => import('./DesignGuide'))
const Reel = lazy(() => import('./ReelEditor').then(m => ({ default: m.ReelEditor })))
const Stories = lazy(() => import('./StoryDesk').then(m => ({ default: m.StoryDesk })))
const StoryEdit = lazy(() => import('./StoryEditor').then(m => ({ default: m.StoryEditor })))
export const stateOf = (item: Pick<StudioRow, 'review_id'>, reviews: Review[]): { text: string; tone: Tone } => {
  const r = reviews.find(x => x.id === item.review_id)
  return r ? { text: statusLabel(r), tone: ({ '검수 대기': 'yellow', '수정 요청': 'red', 승인: 'green', 게시함: 'gray', 내림: 'gray' } as const)[r.status] } : { text: '작성 중', tone: 'outline' }
}

export default function StudioMake({ reviews, onUpload }: { reviews: Review[]; onUpload: () => void }) {
  const { query, navigate } = useRouter()
  const kind = makeKind(query, DESIGN_OPEN)
  const edit = query.get('edit')
  const iv = kind === 'interview' ? query.get('iv') : null
  if (iv) return <Suspense fallback={<Empty>불러오는 중</Empty>}><InterviewEdit key={iv} id={iv} reviews={reviews} /></Suspense>
  if (kind === 'letter' && query.get('letter')) return <Suspense fallback={<Empty>불러오는 중</Empty>}><Letters reviews={reviews} /></Suspense>
  const trend = kind === 'trend' ? query.get('trend') : null
  if (trend) return <Suspense fallback={<Empty>불러오는 중</Empty>}><TrendEdit key={trend} id={trend} reviews={reviews} /></Suspense>
  const story = kind === 'article' ? query.get('story') : null
  if (story) return <Suspense fallback={<Empty>불러오는 중</Empty>}><StoryEdit key={story} id={story} reviews={reviews} /></Suspense>
  const popup = kind === 'popup' || kind === 'item' ? query.get('popup') : null
  if (popup) return <Suspense fallback={<Empty>불러오는 중</Empty>}><PopupEdit key={popup} id={popup} part={kind === 'item' ? 'item' : 'home'} reviews={reviews} /></Suspense>
  const film = kind === 'video' ? query.get('reel') : null
  if (film) return <Suspense fallback={<Empty>불러오는 중</Empty>}><Reel key={film} id={film} /></Suspense>
  if (edit) return <StudioEditor key={edit} id={edit} reviews={reviews} />
  if (kind === 'auto') return <><MakeNav kind={kind} /><AutoWeek reviews={reviews} /></>
  return (
    <div className="st">
      <MakeNav kind={kind} />
      {!MAKE_NAV.some(g => g.items.some(i => i.key === kind)) && <div className="st-back"><Button kind="outline" size="sm" onClick={() => navigate('/review?s=make')}><ArrowLeft size={13} /> 한 주 콘텐츠</Button><h2>{MAKE_NAMES[kind]}</h2></div>}
      {kind === 'carousel' && <p className="st-note">12월 26일에 확정한 디자인으로 만듭니다. 글과 사진을 넣고 '배포로 보내기'를 누르세요. 다른 곳에서 만든 것은 <Button kind="outline" size="sm" onClick={onUpload}><Upload size={13} /> 완성본 올리기</Button></p>}
      {kind === 'six' || kind === 'carousel' ? <Week key={kind} classic={kind === 'carousel'} reviews={reviews} /> : <Suspense fallback={<Empty>불러오는 중</Empty>}>{kind === 'home' ? <section className="aw"><HomeDesk reviews={reviews} /></section> : kind === 'draft' ? <Drafts /> : kind === 'legal' ? <Legal /> : kind === 'design' ? <Design reviews={reviews} /> : kind === 'list' ? <MakeList reviews={reviews} /> : kind === 'popup' || kind === 'item' ? <Popups key={kind} part={kind === 'item' ? 'item' : 'home'} reviews={reviews} /> : kind === 'creative' ? <CreativeDesk reviews={reviews} onUpload={onUpload} /> : kind === 'text' ? <Texts /> : kind === 'letter' ? <Letters reviews={reviews} /> : kind === 'trend' ? <Trends reviews={reviews} /> : kind === 'article' ? <Stories reviews={reviews} /> : kind === 'backlink' ? <Backlinks /> : kind === 'outreach' ? <Outreaches /> : kind === 'interview' ? <Interviews reviews={reviews} /> : <Videos reviews={reviews} />}</Suspense>}
    </div>
  )
}

/** 제작 메뉴 한 줄: 준비 · SNS · 홈페이지. 어느 화면에서나 같은 자리에 있음 */
function MakeNav({ kind }: { kind: MakeKind }) {
  const { api, version } = useApp()
  // 사람이 볼 섭외 건수. 못 받아도 화면은 그대로 열림
  const calls = useAsync(async () => (await api.listOutreach().catch(() => [])).filter(o => canSend(o) || outreachTab(o) === 'todo').length, [api, version], 0).data
  const [help, setHelp] = useState(false), [rules, setRules] = useState(false)
  return <><nav className="mk" aria-label="제작 메뉴">{MAKE_NAV.map(g => <section key={g.name} className={`n${g.items.length}`}><h3>{g.name}</h3><ul>
    {g.items.map(i => <li key={i.key}><Link to={makePath(i.key)} aria-current={i.key === kind ? 'page' : undefined}>{i.label}{i.key === 'outreach' && calls > 0 && <b aria-label={`${calls}건 확인`}>{calls}</b>}</Link></li>)}
  </ul></section>)}<div className="mk-side"><button type="button" className="mk-help" onClick={() => setRules(true)}><ListChecks size={14} aria-hidden /> 제작 규칙</button><button type="button" className="mk-help" onClick={() => setHelp(true)}><CircleHelp size={14} aria-hidden /> 사용법 보기</button></div></nav>
    {help && <Suspense fallback={null}><Guide kind={kind} onClose={() => setHelp(false)} /></Suspense>}
    {rules && <Suspense fallback={null}><Rules onClose={() => setRules(false)} /></Suspense>}</>
}

function Week({ classic, reviews }: { classic: boolean; reviews: Review[] }) {
  const list = classic ? CLASSIC : ENGINE, home = classic ? CARRY : CARDS
  const { api, version } = useApp()
  const { query, navigate } = useRouter()
  const { run, busy } = useAction()
  const asked = query.get('week') ?? ''
  const week = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? weekOf(new Date(`${asked}T03:00:00Z`)) : weekOf()
  const { data: all, loading, error, reload } = useAsync(() => api.studioWeek(week), [api, version, week], [] as StudioRow[])
  const items = all.filter(i => !!i.doc.classic === classic)
  const [more, setMore] = useState<SeriesKey>('interview')
  const to = (w: string) => navigate(w === weekOf() ? home : `${home}&week=${w}`)
  const make = async (series: SeriesKey) => {
    const doc = emptyDoc(series, new Date(), classic), id = crypto.randomUUID()
    if (await run(() => api.saveStudio({ id, revision: 0, series, week, doc, title: defaultTitle(series, doc) }))) navigate(`/review?edit=${id}`)
  }
  const sentOf = (i: StudioRow) => reviews.find(r => r.id === i.review_id && r.status === '게시함')
  if (classic && query.get('pick')) return <TemplatePick week={week} back={week === weekOf() ? home : `${home}&week=${week}`} />
  const cards = list.flatMap((s): { s: typeof s; i: StudioRow | null }[] => { const mine = items.filter(i => i.series === s.key); return mine.length ? mine.map(i => ({ s, i })) : [{ s, i: null }] })
  return (
    <section className="st-week">
      <header>
        <button type="button" className="icon-btn" aria-label="지난주" onClick={() => to(addWeeks(week, -1))}><ChevronLeft size={18} /></button>
        <h2>{weekLabel(week)}</h2>
        <button type="button" className="icon-btn" aria-label="다음 주" onClick={() => to(addWeeks(week, 1))}><ChevronRight size={18} /></button>
        {week !== weekOf() && <Button kind="outline" size="sm" onClick={() => to(weekOf())}>이번 주</Button>}
        <span className="st-more">{classic ? <Button kind="primary" size="sm" onClick={() => navigate(`${CARRY}&pick=1${week === weekOf() ? '' : `&week=${week}`}`)}><LayoutTemplate size={13} /> 템플릿 고르기</Button> : <>
          <select className="select" aria-label="더 만들 시리즈" value={more} onChange={e => setMore(e.target.value as SeriesKey)}>{list.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select>
          <Button kind="outline" size="sm" disabled={busy || loading} onClick={() => void make(more)}><Plus size={13} /> 하나 더</Button></>}
        </span>
      </header>
      {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p> : (
        <ul className="st-grid">
          {cards.map(({ s, i }) => (
            <li key={i?.id ?? s.key}>
              {i ? <><Card item={i} reviews={reviews} onOpen={() => navigate(`/review?edit=${i.id}`)} />{sentOf(i) && <PostedLinks item={sentOf(i)!} onMore={() => navigate(`/review?id=${i.review_id}`)} />}</>
                : <button type="button" className="st-card none" disabled={busy || loading} onClick={() => void make(s.key)}>{classic ? <span className="st-cover"><PageCanvas series={s.key} doc={sample(s.key)} pics={NONE} page={0} width={480} label={`${s.name} 디자인`} /></span> : <span className="st-blank"><Plus size={22} aria-hidden="true" /></span>}<span className="st-info"><b>{s.name}</b><span className="rv-sub">{s.form} {s.pages}{s.form === '릴스' ? '장면' : '장'}</span><span className="rv-sub">{loading ? '불러오는 중' : '새로 만들기'}</span></span></button>}
            </li>
          ))}
        </ul>
      )}
      {classic && <RecentResults kind="feed" reviews={reviews} count={8} />}
    </section>
  )
}

const NONE: Pictures = {}
/** 아직 안 만든 칸에 보일 디자인 견본 (다시 그리지 않게 한 번만 만듦) */
const samples: Partial<Record<SeriesKey, ReturnType<typeof emptyDoc>>> = {}
const sample = (key: SeriesKey) => samples[key] ??= emptyDoc(key, new Date(), true)
function Card({ item, reviews, onOpen }: { item: StudioRow; reviews: Review[]; onOpen: () => void }) {
  const { api } = useApp()
  const [pics, setPics] = useState<Pictures>(NONE)
  useEffect(() => {
    let live = true
    loadPictures(api, item.doc, slotsOf(item.series, item.doc, 0)).then(p => { if (live) setPics(p) }).catch(() => undefined)
    return () => { live = false }
  }, [api, item])
  const s = seriesOf(item.series), st = stateOf(item, reviews)
  const own = item.title.startsWith(s.name) ? item.title.slice(s.name.length).trim() : item.title
  return (
    <button type="button" className="st-card" onClick={onOpen}>
      <span className="st-cover"><PageCanvas series={item.series} doc={item.doc} pics={pics} page={0} width={480} label={`${item.title} 표지`} /></span>
      <span className="st-info"><b>{s.name}</b><span>{own}</span><span className="rv-sub">{s.form}</span><span><Badge tone={st.tone}>{st.text}</Badge></span></span>
    </button>
  )
}

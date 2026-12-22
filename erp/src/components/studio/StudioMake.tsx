// 제작실 첫 화면: 주마다 여섯 시리즈 (2026-12-22)
import { lazy, Suspense, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { useRouter } from '../../lib/router'
import { addWeeks, defaultTitle, emptyDoc, SERIES, seriesOf, slotsOf, weekLabel, weekOf, type SeriesKey } from '../../lib/studio/model'
import { loadPictures, type Pictures } from '../../lib/studio/pictures'
import type { StudioRow } from '../../lib/studio/studioApi'
import { Badge, Button, Empty, ViewTabs, type Tone } from '../ui'
import { PageCanvas } from './PageCanvas'
import { StudioEditor } from './StudioEditor'
import './Studio.css'

const Texts = lazy(() => import('../GrowthWorkspace').then(m => ({ default: () => <m.GrowthWorkspace kind="content" embedded /> })))
const Videos = lazy(() => import('../VideoEdits').then(m => ({ default: m.VideoEdits })))
const KINDS = [{ key: 'six', label: '캐러셀과 릴스' }, { key: 'text', label: '글' }, { key: 'video', label: '촬영 영상 편집' }] as const
type Kind = (typeof KINDS)[number]['key']

export const stateOf = (item: Pick<StudioRow, 'review_id'>, reviews: Review[]): { text: string; tone: Tone } => {
  const r = reviews.find(x => x.id === item.review_id)
  return r ? { text: r.status, tone: ({ '검수 대기': 'yellow', '수정 요청': 'red', 승인: 'green', 게시함: 'gray', 내림: 'gray' } as const)[r.status] } : { text: '작성 중', tone: 'outline' }
}

export default function StudioMake({ reviews }: { reviews: Review[] }) {
  const { query, navigate } = useRouter()
  const edit = query.get('edit')
  const kind: Kind = KINDS.find(k => k.key === query.get('m'))?.key ?? 'six'
  if (edit) return <StudioEditor key={edit} id={edit} reviews={reviews} />
  return (
    <div className="st">
      <ViewTabs label="만들 것" active={kind} onPick={k => navigate(k === 'six' ? '/review' : `/review?m=${k}`)} items={[...KINDS]} />
      {kind === 'six' ? <Week reviews={reviews} /> : <Suspense fallback={<Empty>불러오는 중</Empty>}>{kind === 'text' ? <Texts /> : <Videos />}</Suspense>}
    </div>
  )
}

function Week({ reviews }: { reviews: Review[] }) {
  const { api, version } = useApp()
  const { query, navigate } = useRouter()
  const { run, busy } = useAction()
  const asked = query.get('week') ?? ''
  const week = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? weekOf(new Date(`${asked}T03:00:00Z`)) : weekOf()
  const { data: items, loading, error, reload } = useAsync(() => api.studioWeek(week), [api, version, week], [] as StudioRow[])
  const [more, setMore] = useState<SeriesKey>('interview')
  const to = (w: string) => navigate(w === weekOf() ? '/review' : `/review?week=${w}`)
  const make = async (series: SeriesKey) => {
    const doc = emptyDoc(series), id = crypto.randomUUID()
    if (await run(() => api.saveStudio({ id, revision: 0, series, week, doc, title: defaultTitle(series, doc) }))) navigate(`/review?edit=${id}`)
  }
  const cards = SERIES.flatMap((s): { s: typeof s; i: StudioRow | null }[] => { const mine = items.filter(i => i.series === s.key); return mine.length ? mine.map(i => ({ s, i })) : [{ s, i: null }] })
  return (
    <section className="st-week">
      <header>
        <button type="button" className="icon-btn" aria-label="지난주" onClick={() => to(addWeeks(week, -1))}><ChevronLeft size={18} /></button>
        <h2>{weekLabel(week)}</h2>
        <button type="button" className="icon-btn" aria-label="다음 주" onClick={() => to(addWeeks(week, 1))}><ChevronRight size={18} /></button>
        {week !== weekOf() && <Button kind="outline" size="sm" onClick={() => to(weekOf())}>이번 주</Button>}
        <span className="st-more">
          <select className="select" aria-label="더 만들 시리즈" value={more} onChange={e => setMore(e.target.value as SeriesKey)}>{SERIES.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select>
          <Button kind="outline" size="sm" disabled={busy || loading} onClick={() => void make(more)}><Plus size={13} /> 하나 더</Button>
        </span>
      </header>
      {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p> : (
        <ul className="st-grid">
          {cards.map(({ s, i }) => (
            <li key={i?.id ?? s.key}>
              {i ? <Card item={i} reviews={reviews} onOpen={() => navigate(`/review?edit=${i.id}`)} />
                : <button type="button" className="st-card none" disabled={busy || loading} onClick={() => void make(s.key)}><span className="st-blank"><Plus size={22} aria-hidden="true" /></span><span className="st-info"><b>{s.name}</b><span className="rv-sub">{s.form} {s.pages}{s.form === '릴스' ? '장면' : '장'}</span><span className="rv-sub">{loading ? '불러오는 중' : '새로 만들기'}</span></span></button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const NONE: Pictures = {}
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

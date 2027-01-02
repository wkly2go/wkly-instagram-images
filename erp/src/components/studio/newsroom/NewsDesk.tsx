import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { friendlyError } from '../../../lib/api'
import { useApp, useAsync } from '../../../lib/app'
import { dateTimeLabel } from '../../../lib/date'
import type { Review, ReviewRoles } from '../../../lib/contentReview'
import { useRouter } from '../../../lib/router'
import { emptyStory } from '../../../lib/studio/story'
import { readPlan, type NewsApi } from '../../../lib/studio/newsApi'
import { mergeNewsEvents, newsSeed, type NewsEvent } from '../../../lib/studio/newsSchedule'
import { stages, type Head } from '../../../lib/studio/newsDesk'
import { Button, Empty, ViewTabs } from '../../ui'
import NewsSchedule from './NewsSchedule'
import ArticleDesk from './ArticleDesk'
import './desk.css'

const StarDesk = lazy(() => import('./StarDesk'))

interface Props { reviews: Review[]; roles: ReviewRoles }
type Board = { news: NewsApi; articles: Head[]; events: NewsEvent[] }
const path = '/review?s=news'
export default function NewsDesk({ reviews, roles }: Props) {
  const { api, toast } = useApp()
  const { query, navigate } = useRouter()
  const article = query.get('article'), view = query.get('view'), section = view === 'articles' || view === 'artists' ? view : 'calendar'
  const { data, error, reload, setData } = useAsync<Board | null>(async () => {
    const news = await api.newsroom()
    return { news, ...await news.list() }
  }, [api], null)
  const [seed, setSeed] = useState<NewsEvent[]>([])
  const [plan, setPlan] = useState('편집안을 확인하고 있습니다.')
  const [refresh, setRefresh] = useState(0)
  const ready = !!data, latest = useRef(data)
  latest.current = data
  useEffect(() => {
    if (!ready) return
    if (api.mode === 'demo') { setSeed(newsSeed); setPlan('체험용 일정입니다. 새로 고침하면 초기화되며 실제 발행은 하지 않습니다.'); return }
    let active = true
    readPlan(api).then(rows => {
      if (active) { setSeed(rows); setPlan('자료실의 편집안에서 제안 일정 ' + rows.length + '건을 불러왔습니다.') }
    }).catch(e => { if (active) { setSeed([]); setPlan(friendlyError(e)) } })
    return () => { active = false }
  }, [api, ready, refresh])
  const events = useMemo(() => mergeNewsEvents(data?.events ?? [], seed), [data, seed])
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [find, setFind] = useState('')
  const [pick, setPick] = useState(false)
  const stories = useAsync(async () => pick ? api.listStories() : [], [api, pick], [])
  const open = (id: string) => navigate(path + '&article=' + encodeURIComponent(id))
  const create = async (e?: NewsEvent, existing?: string) => {
    if (busy || !data) return
    setBusy(true)
    try {
      const id = await data.news.create(existing ?? crypto.randomUUID(), existing ? null : { ...emptyStory(), title: e?.title || '새 특집기사' }, e ?? null)
      setPick(false); reload(); open(id)
    } catch (err) { toast(friendlyError(err)) } finally { setBusy(false) }
  }
  if (error) return <Empty>{error} <Button kind="outline" onClick={reload}>다시 불러오기</Button></Empty>
  if (!data) return <Empty>취재 일정을 불러오는 중</Empty>
  const saveEvent = async (e: NewsEvent) => {
    const next = await data.news.saveEvent(e)
    // 여러 건을 이어서 넣을 때 앞의 것을 잃지 않게 지금 값에 더한다
    const d = latest.current ?? data
    setData(latest.current = { ...d, events: [next, ...d.events.filter(v => v.id !== e.id)] })
  }
  const articles = data.articles, n = articles.filter(a => a.status === 'review').length
  const shown = articles.filter(a => (!filter || a.status === filter) && a.title.toLowerCase().includes(find.trim().toLowerCase()))
  const untouched = stories.data.filter(s => !articles.some(a => a.story_id === s.id) && !reviews.some(r => r.id === s.home_review_id && ['승인', '게시함'].includes(r.status)))
  if (article) return <ArticleDesk key={article} id={article} events={events.filter(e => e.article_id === article)}
    news={data.news} reviews={reviews} roles={roles} onRefresh={reload} />
  return <div className="nd">
    <div className="nd-line">
      <div><h2>취재 데스크</h2><p className="nd-quiet">{plan}</p></div>
      <div className="nd-actions">
        <Button size="sm" kind="outline" aria-label="목록 새로 고침" onClick={() => { reload(); setRefresh(x => x + 1) }}><RefreshCw size={14}/></Button>
        <Button size="sm" kind="outline" onClick={() => setPick(!pick)}>기존 기사 연결</Button>
        <Button size="sm" kind="primary" disabled={busy} onClick={() => void create()}><Plus size={14}/> 새 기사</Button>
      </div>
    </div>
    {pick && <div className="nd-box">
      <h3>작성 중인 특집기사</h3>
      {stories.error || (stories.loading ? '불러오는 중' : !untouched.length ? '연결 가능한 원고가 없습니다.' :
        untouched.map(s => <button key={s.id} type="button" className="nd-choice" disabled={busy} onClick={() => void create(undefined, s.id)}>{s.title || '제목 없음'} · {dateTimeLabel(s.updated_at)}</button>))}
    </div>}
    <ViewTabs<string> label="취재 업무" active={section} onPick={k => navigate(path + '&view=' + k)}
      items={[{ key: 'calendar', label: '취재 일정' }, { key: 'artists', label: '아티스트 일정' }, { key: 'articles', label: api.mode === 'demo' ? '기사·발행·성과' : '기사·검수', count: articles.length || undefined }]} />
    {section === 'calendar' ? <>
      {n > 0 && <button className="nd-choice" onClick={() => { setFilter('review'); navigate(path + '&view=articles') }}>검수 요청 {n}건 보기 →</button>}
      <NewsSchedule events={events} articles={articles} selectedId={query.get('event')} readOnly={busy}
        onSelectArticle={open} onCreateArticle={e => create(e)}
        onSave={async e => { await saveEvent(e) }} />
    </> : section === 'artists' ? <Suspense fallback={<Empty>아티스트 일정을 불러오는 중</Empty>}><StarDesk events={events} saved={data.events} onSave={saveEvent} /></Suspense> : <>
      <div className="nd-actions nd-form">
        <select aria-label="진행 단계" value={filter} onChange={e => setFilter(e.target.value)}><option value="">모든 단계</option>
          {Object.entries(stages).map(([k, v]) => <option key={k} value={k}>{v} ({articles.filter(a => a.status === k).length})</option>)}
        </select>
        <input aria-label="기사 검색" type="search" placeholder="기사 제목 검색" value={find} onChange={e => setFind(e.target.value)} />
      </div>
      {shown.length ? <div className="nd-rows">{shown.map(a => <button type="button" className="nd-row" key={a.id} onClick={() => open(a.id)}>
        <strong>{stages[a.status]}</strong><b>{a.title}</b>
        <span>일정 {events.filter(e => e.article_id === a.id).length}건</span>
        <span>{a.publish_at ? '발행 예정 ' + dateTimeLabel(a.publish_at) : '시각 미정'}</span><span>{a.revision}판 →</span>
      </button>)}</div> : <Empty>해당 기사가 없습니다. 일정에서 취재할 항목을 선택하거나 새 기사를 만드세요.</Empty>}
    </>}
  </div>
}

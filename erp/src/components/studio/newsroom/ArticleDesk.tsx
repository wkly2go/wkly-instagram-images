import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Save } from 'lucide-react'
import { useApp, useAsync } from '../../../lib/app'
import { friendlyError } from '../../../lib/api'
import { isReviewer, type Review, type ReviewRoles } from '../../../lib/contentReview'
import { dateTimeLabel, todayKey } from '../../../lib/date'
import { registerDraftNavigation } from '../../../lib/navigationGuard'
import { useRouter } from '../../../lib/router'
import { KEYS } from '../../../lib/studio/story'
import type { StoryRow } from '../../../lib/studio/storyApi'
import type { NewsEvent } from '../../../lib/studio/newsSchedule'
import type { NewsApi } from '../../../lib/studio/newsApi'
import { emptyBrief, exactVersion, stages, submission, visitFact, type Article, type Draft, type NewsLog } from '../../../lib/studio/newsDesk'
import { ask } from '../../Ask'
import { Badge, Button, Empty, ViewTabs } from '../../ui'
import { StoryEditor } from '../StoryEditor'
import FieldNotes from './FieldNotes'
import Proof, { Settings } from './Proof'
import Results from './Results'

type Props = { id: string; events: NewsEvent[]; news: NewsApi; reviews: Review[]; roles: ReviewRoles; onRefresh: () => void }
type Detail = { article: Article; log: NewsLog[]; story: StoryRow }
const root = '/review?s=news'
const views = { field: '현장 수첩', write: '기사 작성', settings: '근거·채널', proof: '검수·승인', results: '발행·성과' }
type View = keyof typeof views
export default function ArticleDesk(props: Props) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const resume = useRef<View>('field')
  const { data, error, reload } = useAsync<Detail | null>(async () => {
    const detail = await props.news.get(props.id)
    const story = await api.story(detail.article.story_id)
    if (!story) throw Error('원고를 찾지 못했습니다. 드랍한 게시물에서 복원을 확인하세요.')
    return { ...detail, story }
  }, [api, props.id, props.news], null)
  if (error) return <Empty>{error} <Button kind="outline" onClick={reload}>재시도</Button> <Button kind="outline" onClick={() => navigate(root)}>목록</Button></Empty>
  if (!data) return <Empty>기사와 취재 기록을 불러오는 중</Empty>
  return <Work resume={resume} key={data.article.revision + data.article.status} {...props} {...data} reload={reload}/>
}

function Work({ resume, article: a, story, log, news, reviews, roles, events, reload, onRefresh }: Props & Detail & { resume: { current: View }; reload: () => void }) {
  const { api, toast, bump, me, profileName } = useApp()
  const { navigate } = useRouter()
  const editable = a.status === 'draft' || a.status === 'returned'
  const reviewer = isReviewer(me, roles)
  const [panel, setPanel] = useState<View>(a.status === 'released' ? 'results' : editable ? resume.current : 'proof')
  const [work, setWork] = useState<Draft>({ brief: { ...emptyBrief, ...a.brief }, visits: a.visits, rights_until: a.rights_until, publish_at: a.publish_at, social: a.social })
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [independent, setIndependent] = useState(false)
  const canDecide = reviewer && ![a.created_by, a.updated_by, a.brief.business_id, reviews.find(r => r.id === a.home_review_id)?.created_by].includes(me.id)
  const exact = !editable && a.status !== 'released' && exactVersion(a, story, reviews)
  const change = (d: Draft) => { setWork(d); setDirty(true); setErr('') }
  const refresh = () => { reload(); onRefresh(); bump() }
  const run = async (fn: () => Promise<void>, msg: string) => {
    if (busy) return
    setBusy(true); setErr('')
    try { await fn(); setDirty(false); setNote(''); setIndependent(false); toast(msg); refresh() }
    catch (e) { const message = friendlyError(e); setErr(message); toast(message) }
    finally { setBusy(false) }
  }
  useEffect(() => registerDraftNavigation(window, () => ({ dirty, busy }), () => {
    toast('먼저 취재 내용을 저장하거나 변경을 취소해 주세요.'); return false
  }), [dirty, busy, toast])
  const go = (k: View) => {
    if (busy) return
    if (k === 'write' && dirty) { toast('취재 내용을 먼저 저장해 주세요.'); return }
    if (k === 'settings' || k === 'field') resume.current = k
    setPanel(k); setErr('')
  }
  const fact = (() => { try { return visitFact(work.visits) } catch { return null } })()
  const insert = async () => {
    if (!fact) return
    if (dirty) throw Error('수첩을 저장한 뒤 본문에 넣어 주세요.')
    const d = story.doc, existing = d.key.findIndex(k => k.from === fact.from && k.text.startsWith('방문 ') && k.text.includes('비교 조건에 맞았다.'))
    if (existing < 0 && d.key.length >= KEYS) throw Error('핵심 정보를 한 칸 비워 주세요.')
    const key = existing < 0 ? [...d.key, fact] : d.key.map((k, i) => i === existing ? fact : k)
    await api.saveStory(story.id, story.revision, story.publish_on, { ...d, key })
  }
  const returnToDesk = () => { resume.current = 'settings'; setPanel('settings'); refresh() }
  if (panel === 'write' && editable) return <StoryEditor key={story.id} id={story.id} reviews={reviews} desk={{ onBack: returnToDesk, onSent: returnToDesk }} />
  const list = (Object.keys(views) as View[]).filter(k => (k !== 'write' || editable) && (k !== 'results' || a.status === 'released'))
  return <div className="nd">
    <div className="nd-line">
      <div className="nd-actions"><Button kind="outline" size="sm" onClick={() => navigate(root + '&view=articles')}><ArrowLeft size={14}/> 기사 목록</Button>
        <Badge tone={a.status === 'returned' ? 'red' : 'gray'}>{stages[a.status]} · {a.revision}판</Badge>
        <span className="nd-quiet">{profileName(a.created_by)} · {dateTimeLabel(a.updated_at)}</span></div>
      {editable && <div className="nd-actions">
        {dirty && <Button size="sm" kind="outline" disabled={busy} onClick={() => { setWork({ ...work, visits: a.visits, brief: { ...emptyBrief, ...a.brief }, social: a.social, publish_at: a.publish_at, rights_until: a.rights_until }); setDirty(false); setErr('') }}>변경 취소</Button>}
        <Button size="sm" kind="primary" disabled={busy || !dirty} onClick={() => void run(() => news.change(a, 'save', work), '저장했습니다.')}><Save size={14}/> 취재 저장</Button>
      </div>}
    </div>
    <h2>{story.doc.title || a.title}</h2>
    {!!events.length && <div className="nd-actions">{events.map(e => <button className="nd-link" key={e.id} onClick={() => navigate(root + '&event=' + e.id)}>{dateTimeLabel(e.starts_at)} · {e.title} ↗</button>)}</div>}
    {a.status === 'returned' && <p className="nd-alert">수정 요청 · {log.find(l => l.action === '수정 요청')?.note}</p>}
    {err && <p className="nd-alert" role="alert">{err}</p>}
    <ViewTabs<View> label="기사 작업" active={panel} onPick={go} items={list.map(key => ({ key, label: views[key] }))}/>
    {panel === 'field' && <>
      <div className="nd-box nd-form">
        <h3>취재 질문과 메모</h3>
        <textarea rows={2} aria-label="취재 질문" placeholder="현장에서 확인할 질문" value={work.brief.question} disabled={!editable || busy} maxLength={500} onChange={e => change({ ...work, brief: { ...work.brief, question: e.target.value } })} />
        <textarea aria-label="현장 메모" rows={3} placeholder="관찰한 사실, 인터뷰 인용, 상충하는 내용과 확인 시각을 구분해 적으세요. 개인 연락처는 제외하세요." disabled={!editable || busy} maxLength={5000} value={work.brief.memo} onChange={e => change({ ...work, brief: { ...work.brief, memo: e.target.value } })} />
        {fact && <><p>{fact.text}</p>{editable && <div><Button kind="outline" disabled={busy || dirty} onClick={() => void run(insert, '기사 핵심 정보에 관찰 집계를 넣었습니다.')}>검증된 집계만 기사에 넣기</Button></div>}</>}
      </div>
      <FieldNotes key={a.id} value={work.visits} readOnly={!editable || busy} onChange={visits => change({ ...work, visits })}/>
      {dirty && <Button kind="primary" disabled={busy} onClick={() => void run(() => news.change(a, 'save', work), '저장했습니다.')}>취재 내용 저장</Button>}
    </>}
    {panel === 'settings' && <Settings value={work} story={story} reviews={reviews} onChange={change} disabled={!editable || busy} />}
    {panel === 'proof' && <>
      <Proof article={a} draft={work} story={story} reviews={reviews}/>
      {editable ? <div className="nd-box">
        <p>검수를 요청하면 취재 기록, 원고, 사진, 발행 시각, 채널 문구를 한 판으로 묶습니다. 수정 요청을 받으면 고칠 수 있습니다.</p>
        <div><Button kind="primary" disabled={busy} onClick={() => void run(async () => {
          const pkg = submission(work, story, reviews, todayKey())
          await news.change(a, 'submit', pkg)
        }, '독립 검수자에게 검수를 요청했습니다.')}>검수 요청</Button></div>
      </div> : a.status !== 'released' && <div className="nd-box nd-form">
        {!exact && <p className="nd-alert">검수 자료나 채널 버전이 다릅니다. 새로 불러와도 같으면 수정 요청을 해 주세요.</p>}
        {!canDecide && <p>작성자와 이해관계가 없는 검수자가 확인합니다.</p>}
        {reviewer && <>
          <textarea rows={2} placeholder="검수 의견 · 수정 요청 시 사유 필수" aria-label="검수 의견" value={note} maxLength={2000} onChange={e => setNote(e.target.value)}/>
          {a.status === 'review' && canDecide && <label className="nd-check"><input type="checkbox" checked={independent} onChange={e => setIndependent(e.target.checked)}/>작성·영업 당사자가 아니며 원문, 근거, 사진, 채널별 공개 내용을 확인했습니다.</label>}
          <div className="nd-actions">
            <Button kind="outline" disabled={busy || !note.trim()} onClick={() => void run(() => news.change(a, 'return', { note, independent: false }), '수정 요청을 보냈습니다.')}>수정 요청</Button>
            {canDecide && (a.status === 'review' ? <Button kind="primary" disabled={!exact || busy || !independent} onClick={() => void run(() => news.change(a, 'approve', { note, independent }), '승인했습니다. 발행 전까지 수정 요청으로 되돌릴 수 있습니다.')}>이 판본 승인</Button>
              : api.mode !== 'demo' ? <span className="nd-quiet">사내 승인 완료 · 외부 발행 꺼짐</span>
              : <Button kind="primary" disabled={!exact || busy} onClick={async () => {
                if (await ask('승인한 판본을 실제 홈페이지 발행 대기열에 넣을까요? SNS는 홈페이지 게시 확인 뒤에만 시작합니다.')) void run(() => news.release(a), '홈페이지 발행 대기열에 넣었습니다.')
              }}>승인본 발행 예약</Button>)}
          </div>
        </>}
      </div>}
    </>}
    {panel === 'results' && <Results news={news} article={a} reviewer={reviewer} refresh={refresh}/>}
    <details className="nd-box"><summary>기사 이력 · 최근 {log.length}건</summary>
      {log.map(l => <p key={l.id} className="nd-log"><b>{l.action} · {l.revision}판</b>　{profileName(l.actor)} · {dateTimeLabel(l.at)}{l.note && <span>{l.note}</span>}</p>)}
    </details>
  </div>
}

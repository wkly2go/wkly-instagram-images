// 제작 › 홈페이지: 확인하고 배포를 누르면 홈페이지에 저절로 올라감 (2026-12-27 대표 '홈페이지에는 자동으로 업데이트 할 수 있는 구조를 만들고')
//  올리는 일은 회사 PC 의 크롬이 함(/home-post). 여기서는 고르고 · 확인하고 · 어디까지 됐는지 봄
import { useEffect, useState } from 'react'
import { ExternalLink, Monitor, RotateCcw, Send, X } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { Link } from '../../lib/router'
import { BOARD_NAME, type HomeStatus } from '../../lib/studio/homePost'
import { runnerState, type HomePost } from '../../lib/studio/homePostApi'
import { homeTodo, type HomeHeads, type HomeTodo } from '../../lib/studio/readyLine'
import { Badge, Button, Empty, type Tone } from '../ui'
import { HomeCheck } from './HomeCheck'
import './HomeDesk.css'

const sender = () => import('../../lib/studio/homeSend')
const at = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
const LOOK: Record<HomeStatus, [string, Tone]> = { 승인: ['대기', 'outline'], '올리는 중': ['올리는 중', 'blue'], 올림: ['배포완료', 'green'], '확인 필요': ['확인 필요', 'yellow'], 실패: ['실패', 'red'], 취소: ['취소', 'gray'] }

export default function HomeDesk({ reviews }: { reviews: Review[] }) {
  const { api, version, bump } = useApp()
  const may = useAsync(async () => !!(await api.autoDesk())?.reviewer, [api], false).data
  const { run, busy } = useAction()
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const [again, setAgain] = useState(0), [open, setOpen] = useState<HomeTodo | null>(null)
  const posts = useAsync(() => api.listHomePosts(), [api, version, again], [] as HomePost[])
  const itemPosts = useAsync(() => api.listItemPosts(), [api, version, again], null as HomePost[] | null), queue = itemPosts.data ?? []
  const runner = useAsync(() => api.homeRunner(), [api, version, again], null as Awaited<ReturnType<typeof api.homeRunner>>)
  const heads = useAsync(async () => { const [popups, trends, stories, drafts] = await Promise.all([api.listPopups(), api.listTrends(), api.listStories(), api.listDrafts()]); return { popups, trends, stories, drafts } }, [api, version], null as HomeHeads | null)
  // 올릴 것이 남아 있는 동안만 30초마다 다시 봄
  const moving = posts.data.some(p => p.status === '승인' || p.status === '올리는 중')
  useEffect(() => {
    if (!moving) return
    const t = setInterval(() => { if (!document.hidden) setAgain(n => n + 1) }, 30_000)
    return () => clearInterval(t)
  }, [moving])
  const todo = heads.data ? homeTodo(heads.data, reviews, itemPosts.data, today) : []
  const approved = posts.loading || posts.error || !itemPosts.data ? [] : reviews.filter(r => r.kind === '홈페이지' && r.status === '승인' && ![...posts.data, ...queue].some(p => p.review_id === r.id))
  const state = runnerState(runner.data), done = () => { setOpen(null); setAgain(n => n + 1); bump() }
  return (
    <div className="hd">
      <section className="hd-pc">
        <Monitor size={16} aria-hidden="true" />
        <span><b>{state === 'on' ? '올리는 PC가 켜져 있습니다.' : state === 'no-ext' ? '올리는 PC에 확장 프로그램이 없습니다.' : '올리는 PC가 꺼져 있습니다.'}</b> {state === 'on' ? '배포한 글은 오전 10시부터 밤 9시 사이에 차례로 올라갑니다. 팝업 아이템은 금요일과 토요일에만 올라갑니다.' : '배포를 눌러 두면 켜진 뒤에 차례로 올라갑니다.'}</span>
        <a className="btn btn-outline btn-sm" href="/home-post" target="_blank" rel="noreferrer">{state === 'on' ? '올리는 화면 보기' : '이 PC에서 켜기'}</a>
      </section>
      <section className="aw-group"><h3>확인하고 배포할 글<span>{todo.length + approved.length}건</span></h3>
        {heads.error ? <p className="rv-sub">{heads.error} <Button kind="outline" size="sm" onClick={heads.reload}>다시 불러오기</Button></p>
          : !todo.length && !approved.length ? <Empty>{heads.loading ? '불러오는 중' : '홈페이지에 올릴 새 글이 없습니다. 새 팝업이나 트렌드 원고가 생기면 여기에 나옵니다.'}</Empty>
          : <ul className="hd-cards">
            {approved.map(r => <li key={r.id}><div className="hd-card"><span className="hd-kind">확인한 글</span><b>{r.title}</b><span className="rv-sub">확인은 끝났고 홈페이지에는 아직 없습니다.</span>
              <span className="hd-btns"><Link className="btn btn-outline btn-sm" to={`/review?s=post&id=${r.id}`}>글 보기</Link>{may && <Button kind="primary" size="sm" disabled={busy} onClick={() => void run(async () => { await (await sender()).queueHome(api, r.id); done() }, '홈페이지에 올릴 줄에 넣었습니다.')}><Send size={13} /> 배포</Button>}</span></div></li>)}
            {todo.map(t => <li key={t.key}><button type="button" className="hd-card" onClick={() => setOpen(t)}><span className="hd-kind">{t.kind}</span><b>{t.title}</b><span className="rv-sub">{t.text}</span></button></li>)}
          </ul>}
      </section>
      {(posts.data.length > 0 || posts.error) && <section className="aw-group"><h3>배포한 글<span>{posts.data.length}건</span></h3>
        {posts.error && <p className="rv-sub">{posts.error} <Button kind="outline" size="sm" onClick={posts.reload}>다시 불러오기</Button></p>}
        <ul className="hd-list">{posts.data.map(p => <PostLine key={p.id} p={p} may={may} onDone={done} />)}</ul>
      </section>}
      {open && <HomeCheck key={open.key} todo={open} today={today} may={may} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  )
}

function PostLine({ p, may, onDone }: { p: HomePost; may: boolean; onDone: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [url, setUrl] = useState(''), [word, tone] = LOOK[p.status], stuck = p.status === '확인 필요' || p.status === '실패'
  const set = (act: 'retry' | 'cancel' | 'url', said: string) => void run(async () => { await api.setHomePost(p.id, act, act === 'url' ? url.trim() : undefined); onDone() }, said)
  return <li className="hd-line">
    <Badge tone={tone}>{word}</Badge>
    <span className="hd-name"><b>{p.title}</b><span className="rv-sub">{BOARD_NAME[p.board]} · {p.category} · {p.posted_at ? at(p.posted_at) : Date.parse(p.publish_at) > Date.now() ? `${at(p.publish_at)} 예정` : `${at(p.approved_at)} 확인`}</span>{stuck && p.error && <span className="hd-why">{p.error}</span>}</span>
    <span className="hd-btns">
      {p.url && <a className="btn btn-outline btn-sm" href={p.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 글 열기</a>}
      {may && stuck && <Button kind="outline" size="sm" disabled={busy} onClick={() => set('retry', '다시 올릴 줄에 넣었습니다.')}><RotateCcw size={13} /> 다시 올리기</Button>}
      {may && (stuck || p.status === '승인') && <Button kind="outline" size="sm" disabled={busy} onClick={() => set('cancel', '올리지 않습니다.')}><X size={13} /> 취소</Button>}
    </span>
    {may && stuck && <span className="hd-url"><input className="input" type="url" inputMode="url" value={url} placeholder="이미 올라갔으면 그 글 주소" aria-label={`${p.title} 주소`} onChange={e => setUrl(e.target.value)} /><Button kind="outline" size="sm" disabled={busy || !url.trim()} onClick={() => set('url', '배포완료로 적었습니다.')}>주소 저장</Button></span>}
  </li>
}

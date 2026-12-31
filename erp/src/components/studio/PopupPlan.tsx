// 제작 › 팝업 아이템의 배포 일정: 날짜마다 무엇이 올라가고 어디까지 됐는지 (2026-12-31 대표 '팝업 아이템 배포에 관한것은 인트라넷에 만들어')
import { ExternalLink } from 'lucide-react'
import { useApp, useAsync } from '../../lib/app'
import { Link } from '../../lib/router'
import { runnerState, type HomePost } from '../../lib/studio/homePostApi'
import { DAY_MAX, planItems, stateCounts, type ItemState, type PlanDay } from '../../lib/studio/itemPlan'
import { shownName } from '../../lib/studio/popup'
import type { PopupHead } from '../../lib/studio/popupApi'
import { Badge, Button, type Tone } from '../ui'
import './PopupPlan.css'

const TONE: Record<ItemState, Tone> = { '확인 전': 'outline', 대기: 'outline', '올리는 중': 'blue', 올림: 'green', '확인 필요': 'yellow', 실패: 'red' }
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`
const PC = { on: '지금 켜져 있습니다.', 'no-ext': '지금 확장 프로그램이 없습니다.', off: '지금 꺼져 있습니다.' }

export function PopupPlan({ rows }: { rows: PopupHead[] }) {
  const { api, version } = useApp()
  const posts = useAsync(() => api.listItemPosts(), [api, version], [] as HomePost[]), runner = useAsync(() => api.homeRunner(), [api, version], null as Awaited<ReturnType<typeof api.homeRunner>>)
  const days = planItems(rows, posts.data), ask = days.flatMap(d => d.groups).flatMap(g => g.lines).filter(l => l.state === '확인 전').length
  return <section className="pp" aria-label="배포 일정">
    <header><h2>배포 일정</h2><span className="rv-sub">매주 금요일과 토요일, 오전 10시부터</span>
      {ask > 0 && <Link className="btn btn-primary btn-sm" to="/review?m=home">{ask}건 확인하고 배포</Link>}</header>
    {posts.error ? <p className="rv-sub" role="alert">{posts.error} <Button kind="outline" size="sm" onClick={posts.reload}>다시 불러오기</Button></p>
      : <div className="pp-days">{days.map(d => <DayCard key={d.day} d={d} />)}</div>}
    <dl className="pp-rules">
      <div><dt>올리는 날</dt><dd>금요일과 토요일 오전 10시부터 밤 9시까지. 하루 {DAY_MAX}건까지, 먼저 끝나는 팝업부터.</dd></div>
      <div><dt>확인</dt><dd>&apos;확인하고 배포&apos;를 누른 글만 올라갑니다. 저절로 올라가지 않습니다.</dd></div>
      <div><dt>올리는 PC</dt><dd>맥미니의 크롬이 켜져 있어야 올라갑니다. {runner.loading ? '' : PC[runnerState(runner.data)]}</dd></div>
      <div><dt>사진과 출처</dt><dd>방문객 얼굴은 흐리게 합니다. 팝플리와 팝가는 인용하지 않습니다.</dd></div>
    </dl>
  </section>
}

function DayCard({ d }: { d: PlanDay }) {
  const n = d.groups.reduce((a, g) => a + g.lines.length, 0)
  return <article className="pp-day">
    <h3>{md(d.day)} {'일월화수목금토'[new Date(`${d.day}T00:00:00Z`).getUTCDay()]}요일<span>{n ? `${n}건` : d.past ? '' : '비어 있음'}</span></h3>
    {!n && <p className="rv-sub">확인한 아이템이 생기면 이 날에 들어갑니다.</p>}
    {d.groups.map(g => <details key={`${g.popup}-${g.hand}`}>
      <summary><span className="pp-name"><b>{shownName(g.title)}</b><span className="rv-sub">{[g.ends && `${md(g.ends)}까지`, g.hand && '개발실에서 직접 올림'].filter(Boolean).join(' · ')}</span></span>
        <span className="pp-state">{stateCounts(g.lines).map(([s, c]) => <span key={s}><Badge tone={TONE[s]}>{s}</Badge> {c}건</span>)}</span></summary>
      <ol>{g.lines.map(l => <li key={l.id}><span className="pp-name"><span>{l.heading}</span>{l.why && <span className="rv-sub">{l.why}</span>}</span>
        {l.url ? <a href={l.url} target="_blank" rel="noreferrer" aria-label={`${l.heading} 글 열기`}><ExternalLink size={13} aria-hidden="true" /> 글 열기</a> : <span className="rv-sub">{l.state}</span>}</li>)}</ol>
    </details>)}
  </article>
}

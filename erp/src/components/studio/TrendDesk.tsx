// 제작실 › 트렌드 나우: 원고 목록과 새로 만들기 (2026-12-25 대표 '모든 컨텐츠는 인트라넷에서 제작하는 거야')
//  원고 한 편에서 홈페이지 글과 인스타그램 캐러셀이 함께 나온다. 저절로 만들거나 올리는 것은 없음
import { useState } from 'react'
import { ChevronRight, FileUp, Plus } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { mdWithDay, todayKst } from '../../lib/interviews'
import { useRouter } from '../../lib/router'
import { emptyTrend, parseManuscript, splitManuscripts, type TrendDoc } from '../../lib/studio/trendArticle'
import type { TrendHead } from '../../lib/studio/trendApi'
import { Badge, Button, Empty } from '../ui'
import { RecentResults } from './RecentResults'
import { stateOf } from './StudioMake'
import './Interview.css'
import './Trend.css'

export function TrendDesk({ reviews }: { reviews: Review[] }) {
  const { api, version, toast } = useApp()
  const { navigate } = useRouter()
  const { data, loading, error, reload } = useAsync(() => api.listTrends(), [api, version], [] as TrendHead[])
  const [text, setText] = useState(''), [busy, setBusy] = useState(false)
  const found = splitManuscripts(text)
  const start = async (doc: TrendDoc) => {
    setBusy(true)
    try { const id = crypto.randomUUID(); await api.saveTrend(id, 0, null, doc); navigate(`/review?m=trend&trend=${id}`) } catch (e) { toast(friendlyError(e)); setBusy(false) }
  }
  return (
    <div className="iva-cols">
      <section className="iva">
        <h2>트렌드 나우 원고</h2>
        {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
          : data.length ? <ul className="iva-list trd-list">{data.map(t => { const s = stateOf({ review_id: t.home_review_id }, reviews); return (
            <li key={t.id}><button type="button" className="rv-row" onClick={() => navigate(`/review?m=trend&trend=${t.id}`)}>
              <span className="iva-name"><b>{t.title || '제목 없음'}</b></span>
              <span className="iva-when"><span>{t.publish_on ? `${mdWithDay(t.publish_on)} 공개` : '공개일 미정'}</span></span>
              <span className="iva-places"><Badge tone={s.tone}>{s.text}</Badge>{t.studio_id && <span className="iva-place">캐러셀 있음</span>}</span><ChevronRight size={16} aria-hidden="true" />
            </button></li>) })}</ul>
          : <Empty>{loading ? '불러오는 중' : '아직 만든 원고가 없습니다.'}</Empty>}
        <RecentResults kind="feed" reviews={reviews} count={6} />
      </section>
      <aside className="iva-side">
        <section>
          <h3>새로 만들기</h3>
          <p className="rv-sub">원고 하나로 홈페이지 글과 캐러셀 9장을 함께 만듭니다.</p>
          <Button kind="primary" disabled={busy} onClick={() => void start(emptyTrend(todayKst()))}><Plus size={14} /> 빈 원고로 시작</Button>
        </section>
        <section className="iva-form">
          <h3>써 둔 원고로 시작</h3>
          <label className="btn btn-outline btn-sm st-pick"><FileUp size={13} /> 원고 파일 고르기<input type="file" accept=".md,.txt,text/markdown,text/plain" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(setText).catch(() => toast('파일을 읽지 못했습니다.')) }} /></label>
          <label>또는 원고 붙여 넣기<textarea className="input trd-paste" rows={5} value={text} placeholder="**게시물 제목** 으로 시작하는 원고" onChange={e => setText(e.target.value)} /></label>
          {text.trim() && !found.length && <p className="iva-warn">&apos;게시물 제목&apos; 칸을 찾지 못했습니다. 빈 원고로 시작해 직접 넣어 주세요.</p>}
          {found.length > 0 && <><p className="rv-sub">{found.length > 1 ? `원고 ${found.length}편이 들어 있습니다. 만들 것을 고르세요.` : '이 원고로 시작합니다.'}</p>
            <ul className="trd-found">{found.map((m, i) => <li key={i}><button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void start(parseManuscript(m.body, todayKst()))}>{m.title || `${i + 1}번째 원고`}</button></li>)}</ul></>}
        </section>
      </aside>
    </div>
  )
}

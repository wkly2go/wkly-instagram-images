// 제작실 › 팝업 기사: 목록과 새로 만들기 (2026-12-28 대표 '별도의 기사형식으로 만들어' · '홧이나 하우 시리즈들을 팝업스케줄에 넣어')
//  팝업 한 줄, 하우투 캐러셀, 빈 글 가운데 하나에서 시작한다. 저절로 만들거나 올리는 것은 없음
import { useState } from 'react'
import { ChevronRight, ExternalLink, Link2, Plus } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { mdWithDay } from '../../lib/interviews'
import { useRouter } from '../../lib/router'
import { emptyStory, fromHowTo, fromPopup, type StoryDoc } from '../../lib/studio/story'
import type { ChannelOpen, HowTo, StoryHead } from '../../lib/studio/storyApi'
import { Badge, Button, Empty } from '../ui'
import { stateOf } from './StudioMake'
import './Interview.css'
import './Story.css'

const NAME = { instagram: '인스타그램', youtube: '유튜브', tiktok: '틱톡' } as const
const href = (id: string) => `/review?m=article&story=${id}`

export function StoryDesk({ reviews }: { reviews: Review[] }) {
  const { api, version, toast } = useApp()
  const { navigate } = useRouter()
  const { data, loading, error, reload } = useAsync(() => api.listStories(), [api, version], [] as StoryHead[])
  const popups = useAsync(() => api.listPopups(), [api, version], [] as Awaited<ReturnType<typeof api.listPopups>>).data
  const howtos = useAsync(() => api.howtoList(), [api, version], [] as HowTo[]).data
  const [popup, setPopup] = useState(''), [howto, setHowto] = useState(''), [busy, setBusy] = useState(false)
  const start = async (make: () => Promise<StoryDoc> | StoryDoc) => {
    setBusy(true)
    try { const id = crypto.randomUUID(); await api.saveStory(id, 0, null, await make()); navigate(href(id)) } catch (e) { toast(friendlyError(e)); setBusy(false) }
  }
  return (
    <div className="iva-cols">
      <div className="stry-main">
        <section className="iva">
          <h2>팝업 기사</h2>
          {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
            : data.length ? <ul className="iva-list stry-list">{data.map(t => { const s = stateOf({ review_id: t.home_review_id }, reviews); return (
              <li key={t.id}><button type="button" className="rv-row" onClick={() => navigate(href(t.id))}>
                <span className="iva-name"><b>{t.title || '제목 없음'}</b><span className="rv-sub">{[t.series, t.region].filter(Boolean).join(' · ')}</span></span>
                <span className="iva-when"><span>{t.publish_on ? `${mdWithDay(t.publish_on)} 공개` : '공개일 미정'}</span></span>
                <span className="iva-places"><Badge tone={s.tone}>{s.text}</Badge></span><ChevronRight size={16} aria-hidden="true" />
              </button></li>) })}</ul>
            : <Empty>{loading ? '불러오는 중' : '아직 쓴 기사가 없습니다. 팝업이나 하우투를 골라 시작해 주세요.'}</Empty>}
        </section>
        <Channels />
      </div>
      <aside className="iva-side">
        <section className="iva-form">
          <h3>새로 쓰기</h3>
          <p className="rv-sub">고른 자료의 기간, 장소, 사진이 채워진 채로 시작합니다.</p>
          <label>팝업에서 시작<select className="select" value={popup} onChange={e => setPopup(e.target.value)}><option value="">팝업 고르기</option>{popups.map(p => <option key={p.id} value={p.id}>{p.title || '제목 없음'}</option>)}</select></label>
          <Button kind="primary" disabled={busy || !popup} onClick={() => void start(async () => { const r = await api.popup(popup); if (!r) throw new Error('지워진 팝업입니다.'); return fromPopup(r.doc) })}><Plus size={14} /> 이 팝업으로 쓰기</Button>
          <label>하우투 캐러셀에서 시작<select className="select" value={howto} onChange={e => setHowto(e.target.value)}><option value="">캐러셀 고르기</option>{howtos.map(h => <option key={h.id} value={h.id}>{h.title}</option>)}</select></label>
          <Button kind="outline" disabled={busy || !howto} onClick={() => void start(async () => { const r = await api.studioItem(howto); if (!r) throw new Error('지워진 캐러셀입니다.'); return fromHowTo(r.doc, r.title, r.review_id) })}><Plus size={14} /> 이 캐러셀로 쓰기</Button>
          <Button kind="outline" disabled={busy} onClick={() => void start(emptyStory)}><Plus size={14} /> 빈 글로 시작</Button>
        </section>
      </aside>
    </div>
  )
}

/** 배포한 영상 가운데 홈페이지 글과 저절로 이어지지 않은 것 */
function Channels() {
  const { api, version, bump } = useApp()
  const { data, error } = useAsync(() => api.channelOpen(), [api, version], [] as ChannelOpen[])
  if (error || !data.length) return null
  return <section className="iva">
    <h2>홈페이지 글에 이을 영상 <span className="rv-sub">{data.length}건</span></h2>
    <p className="rv-sub">홈페이지 글 주소를 넣으면 10분 안에 그 글에 인스타그램, 유튜브, 틱톡 단추가 보입니다.</p>
    <ul className="stry-open">{data.map(c => <Open key={c.review_id} c={c} onDone={bump} />)}</ul>
  </section>
}
function Open({ c, onDone }: { c: ChannelOpen; onDone: () => void }) {
  const { api, toast } = useApp()
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); try { await api.linkChannel(c.review_id, url.trim()); toast('이었습니다. 10분 안에 홈페이지에 보입니다.'); onDone() } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) } }
  return <li>
    <span className="stry-name"><b>{c.title}</b><span>{(Object.keys(NAME) as (keyof typeof NAME)[]).filter(k => c.urls[k]).map(k => <a key={k} href={c.urls[k]} target="_blank" rel="noreferrer">{NAME[k]} <ExternalLink size={12} aria-hidden /></a>)}</span></span>
    <input className="input" type="url" inputMode="url" value={url} placeholder="https://www.thewklyn.com/…idx=번호" aria-label={`${c.title} 홈페이지 글 주소`} onChange={e => setUrl(e.target.value)} />
    <Button kind="outline" size="sm" disabled={busy || !url.trim()} onClick={() => void save()}><Link2 size={13} /> 잇기</Button>
  </li>
}

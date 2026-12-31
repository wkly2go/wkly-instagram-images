// 제작실 › 팝업 스케줄 · 팝업 아이템: 팝업 목록과 새로 만들기 (2026-12-25)
//  팝업 하나를 두 탭이 같이 씀. 새 팝업 찾기와 허락 · 인터뷰 · 취재 요청은 섭외(OutreachDesk)가 저절로, 홈페이지 게시는 사람이 함
import { useState } from 'react'
import { ChevronRight, FileUp, Plus } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { todayKst } from '../../lib/interviews'
import { Link, useRouter } from '../../lib/router'
import { emptyPopup, ITEM_CATS, openItems, readPopups, shortRange, shownName, type Found } from '../../lib/studio/popup'
import type { PopupHead, PopupPart } from '../../lib/studio/popupApi'
import { Badge, Button, Empty, SectionHead } from '../ui'
import { PopupPlan } from './PopupPlan'
import { RecentResults } from './RecentResults'
import { stateOf } from './StudioMake'
import './Interview.css'
import './Popup.css'

const SHORT = 24
export function PopupDesk({ part, reviews }: { part: PopupPart; reviews: Review[] }) {
  const { api, version, bump, toast } = useApp()
  const { navigate } = useRouter()
  const { data, loading, error, reload } = useAsync(() => api.listPopups(), [api, version], [] as PopupHead[])
  const [busy, setBusy] = useState(false), [all, setAll] = useState(false)
  const today = todayKst(), open = (id: string) => navigate(`/review?m=${part === 'item' ? 'item' : 'popup'}&popup=${id}`)
  const blank = async () => {
    setBusy(true)
    try { const id = crypto.randomUUID(); await api.savePopup(id, 0, emptyPopup()); open(id) } catch (e) { toast(friendlyError(e)); setBusy(false) }
  }
  const bring = async (file: File) => {
    setBusy(true)
    try {
      const found = readPopups(await file.text()), key = (title: string, start: string | null) => `${title.replace(/\s/g, '')}|${start ?? ''}`, had = new Set(data.map(p => key(p.title, p.starts)))
      let put = 0
      for (const f of found) {
        const k = key(f.doc.title, f.doc.start || null)
        if (had.has(k)) continue
        had.add(k)
        await save(f)
        put++
      }
      bump()
      toast(`${put ? `팝업 ${put}개를 넣었습니다.` : '새로 넣은 팝업이 없습니다.'}${put < found.length ? ` 이미 있는 ${found.length - put}개는 건너뛰었습니다.` : ''}`)
    } catch (e) { toast(friendlyError(e)); bump() } finally { setBusy(false) }
  }
  const save = async (f: Found) => {
    const id = crypto.randomUUID()
    await api.savePopup(id, 0, f.doc)
    if (f.permit !== '요청 전') await api.setPopupPermit(id, f.permit, f.permitNote)
    if (Object.keys(f.links).length) await api.postPopup(id, f.links)
  }
  const made = (p: PopupHead) => (part === 'item' ? p.items.length > 0 : !!p.intro.trim() || !!p.links.home || !!p.home_review_id), full = data.filter(made), bare = data.filter(p => !made(p))
  const ended = (p: PopupHead) => !!p.ends && p.ends < today
  return <>
    {part === 'item' && !loading && !error && <PopupPlan rows={data} />}
    <div className="iva-cols">
      <section className="iva">
        <h2>{part === 'item' ? '팝업마다 만든 아이템' : '팝업 스케줄 글'}</h2>
        {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
          : data.length ? <ul className="iva-list pop-list">{(all || !full.length ? [...full, ...bare] : full).map(p => {
            const s = part === 'home' ? (p.links.home ? { text: '배포완료', tone: 'gray' as const } : stateOf({ review_id: p.home_review_id }, reviews)) : stateOf({ review_id: p.item_review_id }, reviews), rest = openItems(p.items, p.links), hand = rest.filter(i => p.item_hand[i.id]).length, left = rest.length - hand, sent = p.items.length - rest.length
            return <li key={p.id}><button type="button" className="rv-row" onClick={() => open(p.id)}>
              <span className="iva-name"><b>{shownName(p.title) || '이름 없는 팝업'}</b><span className="rv-sub">{[p.region, p.venue].filter(Boolean).join(' · ')}</span></span>
              <span className="iva-when"><span>{p.starts && p.ends ? shortRange(p.starts, p.ends) : '기간 미정'}</span>{ended(p) && <span>끝남</span>}</span>
              <span className="iva-places">{part === 'home' ? !p.intro.trim() && !p.links.home && !p.home_review_id ? <span className="iva-place">스케줄 글 없음</span> : <><Badge tone={s.tone}>{s.text}</Badge>{/* 올린 뒤에 허락을 받으니, 올린 글도 허락 전이면 보임 */}{(!p.links.home || (!ended(p) && p.permit !== '허락' && p.permit !== '필요 없음')) && <span className="iva-place">이미지 허락: {p.permit}</span>}</>
                : <>{sent > 0 && <Badge tone="gray">배포완료 {sent}</Badge>}{left > 0 ? <Badge tone={s.text === '배포완료' ? 'outline' : s.tone}>{s.text === '배포완료' ? '작성 중' : s.text} {left}</Badge> : !sent && !hand && <span className="iva-place">아이템 없음</span>}{hand > 0 && <Badge tone="outline">배포 대기 {hand}</Badge>}</>}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button></li>
          })}</ul>
          : <Empty>{loading ? '불러오는 중' : '아직 만든 팝업이 없습니다.'}</Empty>}
        {full.length > 0 && bare.length > 0 && <Button kind="outline" size="sm" onClick={() => setAll(!all)}>{all ? '줄여 보기' : `${part === 'item' ? '아이템' : '스케줄 글'} 없는 팝업 ${bare.length}개 보기`}</Button>}
        {part === 'item' ? <Posted rows={data} /> : <RecentResults kind="feed" reviews={reviews} count={6} />}
      </section>
      <aside className="iva-side">
        {part === 'home' && <section>
          <h3>자동 섭외</h3>
          <p className="rv-sub">새 팝업 찾기와 이미지 허락, 인터뷰, 현장 취재 요청은 인트라넷이 합니다.</p>
          <Link className="btn btn-primary" to="/review?m=outreach">섭외 열기</Link>
        </section>}
        <section>
          <h3>만드는 순서</h3>
          {part === 'item'
            ? <ol className="iva-steps"><li>팝업 정보를 채웁니다.</li><li>현장 사진을 한꺼번에 넣고 자르기와 밝기를 맞춥니다.</li><li>사진마다 분류, 소제목, 설명을 적습니다.</li><li>배포로 보내고, 승인되면 금요일과 토요일에 올라갑니다.</li></ol>
            : <ol className="iva-steps"><li>인트라넷이 매일 새 팝업을 찾아 이름, 장소, 기간을 채웁니다.</li><li>글과 공식 이미지를 원본 그대로 넣고, 이미지 출처를 적어 배포로 보냅니다.</li><li>&apos;확인하고 배포&apos;를 누르면 홈페이지에 올라갑니다. 이미지 허락을 기다리지 않습니다.</li><li>올린 뒤 이미지 허락을 받습니다. 거절하면 바로 내립니다.</li></ol>}
        </section>
        <details className="pop-manual" open={part === 'item' || undefined}><summary>직접 넣기</summary>
        <section>
          <h3>새로 만들기</h3>
          <p className="rv-sub">이름, 장소, 기간은 한 번만 적으면 팝업 스케줄과 팝업 아이템에 함께 들어갑니다.</p>
          <Button kind="primary" disabled={busy} onClick={() => void blank()}><Plus size={14} /> 빈 팝업으로 시작</Button>
        </section>
        <section>
          <h3>목록 파일로 넣기</h3>
          <p className="rv-sub">조사한 팝업 목록이나 아이템 글 목록(JSON)을 고르면 팝업마다 나누어 넣습니다. 이미 있는 팝업은 건너뜁니다.</p>
          <label className={`btn btn-outline btn-sm st-pick${busy ? ' is-off' : ''}`}><FileUp size={13} /> {busy ? '넣는 중' : '목록 파일 고르기'}<input type="file" accept=".json,application/json" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void bring(f) }} /></label>
        </section>
        </details>
      </aside>
    </div>
  </>
}

/** 홈페이지에 올라간 아이템 모두 */
function Posted({ rows }: { rows: PopupHead[] }) {
  const [cat, setCat] = useState(''), [more, setMore] = useState(false)
  const all = rows.flatMap(p => p.items.filter(i => p.links[i.id]).map(i => ({ ...i, popup: p.title, url: p.links[i.id] })))
  if (!all.length) return null
  const list = cat ? all.filter(i => i.cat === cat) : all, shown = more ? list : list.slice(0, SHORT)
  return <section className="card pop-posted">
    <SectionHead title="홈페이지에 올린 팝업 아이템" count={all.length} />
    <div className="pop-cats" role="group" aria-label="분류로 보기">
      <button type="button" aria-pressed={!cat} onClick={() => setCat('')}>전체 {all.length}</button>
      {ITEM_CATS.map(c => [c, all.filter(i => i.cat === c).length] as const).filter(([, n]) => n).map(([c, n]) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}>{c} {n}</button>)}
    </div>
    <ul className="pop-grid">{shown.map(i => <li key={i.url}><a href={i.url} target="_blank" rel="noreferrer">
      {i.img ? <img src={i.img} alt="" loading="lazy" decoding="async" width={504} height={630} /> : <span className="pop-none">{i.cat}</span>}
      <b>{i.heading}</b><span className="rv-sub">{i.popup}</span></a></li>)}</ul>
    {list.length > SHORT && <Button kind="outline" size="sm" onClick={() => setMore(!more)}>{more ? '줄여 보기' : `전체 ${list.length}건 보기`}</Button>}
  </section>
}

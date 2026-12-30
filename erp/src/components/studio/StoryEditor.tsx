// 제작실 › 특집기사 쓰기 (2026-12-28) — 글 · 사진 · 핵심 정보 · 미리 보기. 규칙과 모양은 lib/studio/story.ts
//  사진은 팝업에 올려 둔 것이나 하우투 캐러셀에 쓴 것에서 고름(여기서 올리면 그 팝업의 사진으로 들어가 드라이브에도 저장됨)
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ImagePlus, Plus, Send, Trash2, TriangleAlert, X } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { linksOf, uploadProblem, type Review } from '../../lib/contentReview'
import { todayKst } from '../../lib/interviews'
import { useRouter } from '../../lib/router'
import { preview, storyRow } from '../../lib/studio/homePost'
import { PHOTO_ACCEPT, photoProblem } from '../../lib/studio/pictures'
import { addPopupPicture } from '../../lib/studio/popupPhoto'
import { COVER_AT, KEYS, LEAST, MORE, MOST, newPart, PARTS, SERIES, storyIssues, storyLength, storyPhotos, storyText, WIDE_LEAST, wideCrop, type Series, type StoryDoc, type StoryKey, type StoryPart, type StoryPhoto, formOf } from '../../lib/studio/story'
import { storyBlobs, type StoryRow } from '../../lib/studio/storyApi'
import { storyFiles } from '../../lib/studio/storyFiles'
import { ask } from '../Ask'
import { Badge, Button, Empty, Modal, ViewTabs } from '../ui'
import { stateOf } from './StudioMake'
import { useAutosave } from './useAutosave'
import './Interview.css'
import './Story.css'

const BACK = '/review?m=article'
type Tab = 'write' | 'view'
type Work = { doc: StoryDoc; on: string | null }
type SetDoc = (fn: (d: StoryDoc) => StoryDoc) => void
const twice = (fn: () => Promise<void>) => fn().catch(() => new Promise(ok => window.setTimeout(ok, 1500)).then(fn))
const keyOf = (p: StoryPhoto) => `${p.from}:${p.id}`

type Desk = { onBack: () => void; onSent: () => void }
export function StoryEditor({ id, reviews, desk }: { id: string; reviews: Review[]; desk?: Desk }) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const [round, setRound] = useState(0)
  const [got, setGot] = useState<{ row: StoryRow; round: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    api.story(id).then(row => { if (!live) return; if (row) setGot({ row, round }); else setError('지웠거나 없는 기사입니다.') }).catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, id, round])
  if (error) return <Empty>{error} <Button kind="outline" size="sm" onClick={() => navigate(BACK)}>목록으로</Button></Empty>
  if (got?.round !== round) return <Empty>불러오는 중</Empty>
  return <Editor desk={desk} key={round} row={got.row} reviews={reviews} onReload={() => setRound(round + 1)} />
}

/** 고른 사진의 화면 주소 */
function useUrls(photos: StoryPhoto[]): Record<string, string> {
  const { api } = useApp()
  const [urls, setUrls] = useState<Record<string, string>>({})
  const want = [...new Set(photos.map(keyOf))].join(',')
  useEffect(() => {
    let live = true
    const made: string[] = []
    void Promise.all(want.split(',').filter(Boolean).map(async k => {
      const i = k.indexOf(':'), [b] = await storyBlobs(api, [{ from: k.slice(0, i) as StoryPhoto['from'], id: k.slice(i + 1), cap: '' }])
      const u = URL.createObjectURL(b); made.push(u); return [k, u] as const
    }).map(p => p.catch(() => null))).then(all => { if (live) setUrls(Object.fromEntries(all.filter(x => !!x))); else made.forEach(u => URL.revokeObjectURL(u)) })
    return () => { live = false; made.forEach(u => URL.revokeObjectURL(u)) }
  }, [api, want])
  return urls
}

/** 대표 사진에서 가로 사진을 잘라 낼 수 없을 만큼 작은지 */
function useSmall(url: string | undefined): boolean {
  const [small, setSmall] = useState('')
  useEffect(() => {
    if (!url) return
    const im = new Image()
    im.onload = () => setSmall(wideCrop(im.naturalWidth, im.naturalHeight) ? '' : url)
    im.src = url
    return () => { im.onload = null }
  }, [url])
  return !!url && small === url
}

function Editor({ row, reviews, onReload, desk }: { desk?: Desk; row: StoryRow; reviews: Review[]; onReload: () => void }) {
  const { api, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [tab, setTab] = useState<Tab>('write')
  const [work, setWork] = useState<string | null>(null)
  const { doc: state, setDoc: setState, saved, flush, settle, drop, latest } = useAutosave<Work>({ doc: { doc: row.doc, on: row.publish_on }, revision: row.revision }, (rev, w) => api.saveStory(row.id, rev, w.on, w.doc), toast)
  const doc = state.doc, setDoc: SetDoc = fn => setState(w => ({ ...w, doc: fn(w.doc) }))
  const home = reviews.find(r => r.id === row.home_review_id && r.status !== '내림') ?? null
  const locked = home?.status === '승인' || home?.status === '게시함'
  const long = storyLength(doc), photos = storyPhotos(doc), urls = useUrls(photos), front = doc.cover ? urls[keyOf(doc.cover)] : undefined, small = useSmall(front)
  const issues = useMemo(() => [...(small ? [{ text: `대표 사진이 작습니다. 가로 ${WIDE_LEAST.toLocaleString()}px이 넘는 사진이어야 구글 디스커버에 크게 나올 수 있습니다.`, block: true }] : []), ...storyIssues(doc)], [doc, small])
  const doing = async (label: string, fn: () => Promise<void>) => { setWork(label); try { await fn() } catch (e) { toast(friendlyError(e)) } finally { setWork(null) } }
  const send = async () => {
    const bad = issues.find(x => x.block)
    if (bad) { toast(bad.text); return }
    await doing('저장하는 중', async () => {
      if (!(await settle())) return
      const d = latest().doc, title = d.title.trim().slice(0, 80)
      setWork('사진을 준비하는 중')
      const files = await storyFiles(api, d), problem = uploadProblem(title, files)
      if (problem) { toast(problem); return }
      const rid = home?.id ?? crypto.randomUUID()
      await api.submitReview({ id: rid, version: (home?.version ?? 0) + 1, title, kind: '홈페이지', caption: storyText(d), files }, (a, b) => setWork(`올리는 중 ${a + 1} / ${b}`))
      await twice(() => api.linkStoryHome(row.id, rid, d))
      bump()
      if (desk) { desk.onSent(); return }
      toast('배포로 보냈습니다.')
      onReload()
    })
  }
  const remove = async () => {
    if (!(await ask("이 기사를 지울까요? '드랍한 게시물'에서 되살릴 수 있습니다."))) return
    await doing('지우는 중', async () => { drop(); await api.removeStory(row.id); bump(); navigate(BACK) })
  }
  const s = stateOf({ review_id: home?.id ?? null }, reviews), off = locked || !!work || saved === '겹침'
  const asked = home?.status === '수정 요청' ? [...home.notes].reverse().find(n => n.kind === '수정 요청')?.body : undefined
  const moved = home?.status === '검수 대기' && !!row.home_doc && storyText(row.home_doc) !== storyText(doc)
  return (
    <div className="iva-edit">
      <header className="st-ehead">
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => void flush().then(ok => { if (ok) { if (desk) desk.onBack(); else navigate(BACK) } })}><ArrowLeft size={18} /></button>
        <h2>{doc.title || '새 특집기사'}</h2>
        <span className="rv-sub st-saved iva-state" role="status">{work ?? (saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved)}</span>
      </header>
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 고쳤습니다. 지금 화면의 글을 따로 복사해 둔 뒤 새로 불러와 주세요. <Button kind="outline" size="sm" onClick={onReload}>새로 불러오기</Button></p>}
      <ViewTabs label="특집기사 쓰기" active={tab} onPick={setTab} items={[{ key: 'write' as Tab, label: '글과 사진' }, { key: 'view' as Tab, label: '홈페이지 미리 보기' }]} />
      <div className="iva-cols">
        {tab === 'view' ? <article className="stry-view">
          {/* storyHtml 은 글을 모두 이스케이프한 뒤 정해진 태그만 붙임 */}
          <div dangerouslySetInnerHTML={{ __html: preview(storyRow(row.id, doc, []).html, [...photos.slice(0, doc.cover ? 1 : 0), ...photos].map(p => urls[keyOf(p)] ?? '')) }} />
        </article> : <fieldset className="iva-form" disabled={off}><Write doc={doc} setDoc={setDoc} on={state.on} setOn={on => setState(w => ({ ...w, on }))} urls={urls} reviews={reviews} /></fieldset>}
        <aside className="iva-side">
          <section>
            <h3>홈페이지 글 <Badge tone={s.tone}>{s.text}</Badge></h3>
            {asked && <p className="rv-asked"><b>수정 요청</b> {asked}</p>}
            {locked && <p className="rv-sub">{home?.status === '승인' ? '승인된 글입니다. 고치려면 배포 화면에서 수정 요청을 해 주세요.' : '배포한 글이라 고칠 수 없습니다.'}</p>}
            {moved && <p className="rv-sub">배포로 보낸 뒤 고친 내용이 있습니다. 다시 보내야 반영됩니다.</p>}
            <div className="iva-btns">
              {!locked && <Button kind="primary" disabled={off} onClick={() => void send()}><Send size={14} /> {desk ? '검수함에 원고 저장' : home ? '고친 버전 보내기' : '배포로 보내기'}</Button>}
              {desk && <Button kind="outline" disabled={!!work} onClick={() => void flush().then(ok => { if (ok) desk.onBack() })}>취재로 돌아가기</Button>}
              {!desk && home && <Button kind="outline" onClick={() => navigate(`/review?id=${home.id}`)}>배포 화면 보기</Button>}
            </div>
          </section>
          {!locked && <section>
            <h3>보내기 전 확인</h3>
            <p className="stry-len"><b>본문 {long.toLocaleString()}자</b><span>알맞은 분량 {LEAST.toLocaleString()} ~ {MOST.toLocaleString()}자</span></p>
            {issues.length ? <ul className="iva-issues">{issues.map(x => <li key={x.text} className={x.block ? 'block' : undefined}><TriangleAlert size={14} aria-hidden /> {x.text}</li>)}</ul> : <p className="rv-sub">빠진 것이 없습니다.</p>}
          </section>}
          <section>
            <h3>만드는 순서</h3>
            <ol className="iva-steps"><li>주제 하나를 신문 기사처럼 쓰고 사진을 고릅니다.</li><li>핵심 정보에 기준일과 출처를 적습니다.</li><li>미리 보기로 읽어 봅니다.</li><li>{desk ? '검수함에 원고를 저장한 뒤 채널과 시각을 정해 검수를 요청합니다.' : '배포로 보내면 검수자가 확인하고 올립니다.'}</li></ol>
            {!desk && !home && <div className="iva-btns"><Button kind="ghost" size="sm" disabled={!!work} onClick={() => void remove()}><Trash2 size={13} /> 기사 지우기</Button></div>}
          </section>
        </aside>
      </div>
    </div>
  )
}

type TextKey = { [K in keyof StoryDoc]-?: StoryDoc[K] extends string ? K : never }[keyof StoryDoc]
function Write({ doc, setDoc, on, setOn, urls, reviews }: { doc: StoryDoc; setDoc: SetDoc; on: string | null; setOn: (v: string | null) => void; urls: Record<string, string>; reviews: Review[] }) {
  const [pick, setPick] = useState<((p: StoryPhoto) => void) | null>(null)
  const box = (k: TextKey, label: string, rows = 1, hint = '') => <label>{label}<textarea className="input" rows={rows} value={doc[k]} placeholder={hint} onChange={e => { const v = rows > 1 ? e.target.value : e.target.value.replace(/\n/g, ' '); setDoc(d => ({ ...d, [k]: v })) }} /></label>
  const part = (i: number, v: Partial<StoryPart>) => setDoc(d => ({ ...d, parts: d.parts.map((p, n) => n === i ? { ...p, ...v } : p) }))
  const key = (i: number, v: Partial<StoryKey>) => setDoc(d => ({ ...d, key: d.key.map((k, n) => n === i ? { ...k, ...v } : k) }))
  const more = (v: Partial<StoryDoc['more']>) => setDoc(d => ({ ...d, more: { ...d.more, ...v } }))
  const photo = (p: StoryPhoto | null, put: (p: StoryPhoto | null) => void, name: string, cap = true) => <div className="stry-photo">
    {p && urls[keyOf(p)] ? <img src={urls[keyOf(p)]} alt={p.cap || name} /> : <span>{p ? '불러오는 중' : '사진 없음'}</span>}
    <div><Button kind="outline" size="sm" onClick={() => setPick(() => (x: StoryPhoto) => put({ ...x, cap: p?.cap ?? '' }))}><ImagePlus size={13} /> {p ? '바꾸기' : '사진 고르기'}</Button>{p && <Button kind="ghost" size="sm" aria-label={`${name} 빼기`} onClick={() => put(null)}><X size={13} /></Button>}</div>
    {p && cap && <label>사진 설명<input className="input" value={p.cap} placeholder="무엇을 찍은 사진인지" onChange={e => put({ ...p, cap: e.target.value })} /></label>}
  </div>
  const form = formOf(doc.series)
  const shown = reviews.filter(r => r.status === '게시함' && r.kind !== '홈페이지' && linksOf(r).some(l => l.media && l.media !== 'homepage'))
  return <>
    <section>
      <h3>제목과 첫 문단</h3>
      <div className="stry-meta">
        <label>시리즈<select className="select" value={doc.series} onChange={e => { const v = e.target.value as Series; setDoc(d => ({ ...d, series: v })) }}>{SERIES.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>지역<input className="input" value={doc.region} placeholder="성수" onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, region: v })) }} /></label>
        <label>올릴 날<input className="input" type="date" value={on ?? ''} onChange={e => setOn(e.target.value || null)} /></label>
      </div>
      <div className="stry-with">{photo(doc.cover, p => setDoc(d => ({ ...d, cover: p })), '대표 사진', false)}
        <div>{box('title', '제목', 2, '팝업 이름과 지역이 앞에 오게. … 앞은 첫 화면에서 크게 보입니다')}
          <label>첫 화면에서 보일 자리<select className="select" value={doc.coverAt ?? 50} onChange={e => { const v = Number(e.target.value); setDoc(d => ({ ...d, coverAt: v })) }}>{COVER_AT.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
          <p className="rv-sub">글자나 로고가 없는 현장 사진을 고릅니다. 가로 사진은 고른 자리를 남기고 저절로 만들어져 PC 첫 화면과 구글 디스커버에 쓰입니다.</p>{box('lead', '첫 문단', 4, '무엇이 언제까지 어디서 열리는지 두 문장으로')}</div></div>
    </section>
    <section>
      <h3>핵심 정보</h3>
      <p className="rv-sub">다른 매체가 그대로 옮겨 쓰는 사실입니다. 한 줄에 한 가지를 적고 기준일과 출처를 붙입니다.</p>
      {doc.key.map((k, i) => <div className="stry-key" key={i}>
        <label className="wide">내용<input className="input" value={k.text} onChange={e => key(i, { text: e.target.value })} /></label>
        <label>기준일<input className="input" type="date" value={k.asof} onChange={e => key(i, { asof: e.target.value })} /></label>
        <label>출처<input className="input" value={k.from} placeholder="공식 안내, 더위클리 현장 확인" onChange={e => key(i, { from: e.target.value })} /></label>
        <label>출처 주소<input className="input" type="url" value={k.url} placeholder="https://" onChange={e => key(i, { url: e.target.value })} /></label>
        <button type="button" className="icon-btn" aria-label={`핵심 정보 ${i + 1} 빼기`} onClick={() => setDoc(d => ({ ...d, key: d.key.filter((_, n) => n !== i) }))}><X size={15} /></button>
      </div>)}
      {doc.key.length < KEYS && <Button kind="outline" size="sm" onClick={() => setDoc(d => ({ ...d, key: [...d.key, { text: '', asof: todayKst(), from: '', url: '' }] }))}><Plus size={13} /> 핵심 정보 더하기</Button>}
    </section>
    <section>
      <h3>방문 정보</h3>
      <div className="iva-two">{box('facts', '한 줄에 하나씩', 4, '기간: 2027년 1월 5일 ~ 1월 31일\n운영 시간: 매일 11:00 ~ 20:00\n장소: \n입장: ')}
        <div className="iva-form"><label>단추 이름<input className="input" value={doc.act.label} placeholder="예약하기" onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, act: { ...d.act, label: v } })) }} /></label><label>단추 주소<input className="input" type="url" value={doc.act.url} placeholder="https://" onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, act: { ...d.act, url: v } })) }} /></label></div></div>
    </section>
    {doc.parts.map((p, i) => <section key={i}>
      <h3>{form === 'route' ? '들르는 곳' : form === 'spot' ? '찍는 자리' : '단락'} {i + 1}{doc.parts.length > 2 && <Button kind="ghost" size="sm" onClick={() => setDoc(d => ({ ...d, parts: d.parts.filter((_, n) => n !== i) }))}><X size={13} /> 빼기</Button>}</h3>
      <div className="stry-with">{photo(p.photo, x => part(i, { photo: x }), `단락 ${i + 1} 사진`)}
        <div><label>제목<input className="input" value={p.h} placeholder="자리: 무엇을 어떻게 했는지" onChange={e => part(i, { h: e.target.value })} /></label>
          <label>글<textarea className="input" rows={8} value={p.body} placeholder="한 줄이 한 문단입니다. 사진을 가리킬 때는 (사진 2)처럼 적습니다." onChange={e => part(i, { body: e.target.value })} /></label>
          <label>{form === 'route' ? '다음 곳으로 가는 길 (마지막 곳은 비움)' : form === 'spot' ? '서는 자리' : '차례나 요점 (없으면 비움)'}<textarea className="input" rows={2} value={p.steps} placeholder={form === 'route' ? '같은 길을 따라 65번지까지 걷는다.' : form === 'spot' ? '어디에 서면 무엇이 한 장에 들어오는지' : '한 줄에 하나씩'} onChange={e => part(i, { steps: e.target.value })} /></label>
          <label>표 (없으면 비움)<textarea className="input" rows={2} value={p.table ?? ''} placeholder={form === 'route' ? '주소: …\n기간: …\n시간: …\n입장: …' : '이름: 값. 가격이나 메뉴를 한 줄에 하나씩'} onChange={e => part(i, { table: e.target.value })} /></label></div></div>
    </section>)}
    {doc.parts.length < PARTS && <Button kind="outline" size="sm" onClick={() => setDoc(d => ({ ...d, parts: [...d.parts, newPart()] }))}><Plus size={13} /> 단락 더하기</Button>}
    <section>
      <h3>마지막 단락과 더할 사진</h3>
      <p className="rv-sub">사진은 {MORE}장까지 더합니다. 대표 사진은 첫 화면에, 나머지는 옆으로 넘겨 보는 칸에 들어갑니다. 제목을 비우면 싣지 않습니다.</p>
      <div className="iva-two"><label>제목<input className="input" value={doc.more.h} onChange={e => more({ h: e.target.value })} /></label><label>글<textarea className="input" rows={6} value={doc.more.body} onChange={e => more({ body: e.target.value })} /></label></div>
      <div className="stry-row">{Array.from({ length: Math.min(MORE, doc.more.photos.length + 1) }, (_, i) => <div key={i}>{photo(doc.more.photos[i] ?? null, x => setDoc(d => { const l = [...d.more.photos]; if (x) l[i] = x; else l.splice(i, 1); return { ...d, more: { ...d.more, photos: l } } }), `더할 사진 ${i + 1}`)}</div>)}</div>
    </section>
    <section>
      <h3>마무리</h3>
      {box('see', '공간에서 볼 점', 6, '이 공간에서 무엇을 배우거나 볼 수 있는지')}
      <div className="iva-two">{box('writer', '글쓴이')}{box('photoBy', '사진')}</div>
      {box('sources', '출처', 3, '이름 https://주소. 한 줄에 하나씩')}
    </section>
    <section>
      <h3>이을 영상과 캐러셀</h3>
      <p className="rv-sub">고른 게시물의 인스타그램, 유튜브, 틱톡 단추가 홈페이지 글에 보입니다.</p>
      <ul className="stry-reels">{doc.reels.map(id => <li key={id}><span>{reviews.find(r => r.id === id)?.title ?? '지운 게시물'}</span><button type="button" className="icon-btn" aria-label="빼기" onClick={() => setDoc(d => ({ ...d, reels: d.reels.filter(x => x !== id) }))}><X size={15} /></button></li>)}</ul>
      {doc.reels.length < 4 && <select className="select" aria-label="이을 게시물 고르기" value="" onChange={e => { const v = e.target.value; if (v) setDoc(d => ({ ...d, reels: [...d.reels, v] })) }}><option value="">배포한 게시물 고르기</option>{shown.filter(r => !doc.reels.includes(r.id)).map(r => <option key={r.id} value={r.id}>{r.title}</option>)}</select>}
    </section>
    {pick && <Picker onClose={() => setPick(null)} onPick={p => { pick(p); setPick(null) }} />}
  </>
}

/** 팝업에 올려 둔 사진에서 고르기 */
function Picker({ onPick, onClose }: { onPick: (p: StoryPhoto) => void; onClose: () => void }) {
  const { api, toast } = useApp()
  const popups = useAsync(() => api.listPopups(), [api], [] as Awaited<ReturnType<typeof api.listPopups>>)
  const [popup, setPopup] = useState(''), [round, setRound] = useState(0), [busy, setBusy] = useState(false)
  const now = popup || popups.data[0]?.id || ''
  const list = useAsync(async () => (now ? (await api.photosOfPopup(now)).map(p => ({ from: 'popup' as const, id: p.id, cap: '' })) : []), [api, now, round], [] as StoryPhoto[])
  const urls = useUrls(list.data)
  const add = async (files: File[]) => {
    const why = files.map(photoProblem).find(Boolean)
    if (why) { toast(why); return }
    setBusy(true)
    try { for (const f of files) await addPopupPicture(api, now, f) } catch (e) { toast(friendlyError(e)) }
    setBusy(false); setRound(n => n + 1)
  }
  return <Modal wide title="사진 고르기" onClose={onClose}>
    <div className="stry-pick">
      <div className="stry-bar"><select className="select" aria-label="팝업" value={now} onChange={e => setPopup(e.target.value)}>{popups.data.map(p => <option key={p.id} value={p.id}>{p.title || '제목 없음'}</option>)}</select>
        <label className="btn btn-outline btn-sm st-pick"><ImagePlus size={13} /> {busy ? '올리는 중' : '이 팝업에 사진 올리기'}<input type="file" multiple accept={PHOTO_ACCEPT} disabled={busy || !now} onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void add(f) }} /></label></div>
      {list.data.length ? <ul className="iva-pics">{list.data.map((p, i) => <li key={p.id}><button type="button" onClick={() => onPick(p)} aria-label={`사진 ${i + 1} 고르기`}>{urls[keyOf(p)] ? <img src={urls[keyOf(p)]} alt="" /> : <span />}</button></li>)}</ul>
        : <Empty>{list.loading || popups.loading ? '불러오는 중' : list.error ?? '이 팝업에 올려 둔 사진이 없습니다.'}</Empty>}
    </div>
  </Modal>
}

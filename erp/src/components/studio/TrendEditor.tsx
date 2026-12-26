// 제작실 › 트렌드 나우 쓰기 (2026-12-25) — 원고 · 캐러셀 · 미리 보기. 규칙과 모양은 lib/studio/trendArticle.ts
//  - 캐러셀은 제작실 캐러셀(studio_items) 그대로 만들어 이어 둠. 사진은 그 편집 화면에서 넣고, 홈페이지 사진 세 장도 거기서 가져옴
//  - AI 는 단추를 누를 때만 카드 글을 씀. 검수 · 승인 · 배포는 사람이
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Images, Send, Sparkles, Trash2, TriangleAlert } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp } from '../../lib/app'
import { uploadProblem, type Review } from '../../lib/contentReview'
import { todayKst } from '../../lib/interviews'
import { useRouter } from '../../lib/router'
import { defaultTitle, weekOf, type StudioDoc } from '../../lib/studio/model'
import { loadPictures, widePhoto, type Pictures } from '../../lib/studio/pictures'
import type { StudioRow } from '../../lib/studio/studioApi'
import { articleHtml, articleText, cardProblems, hasCards, HOME_PHOTOS, homeIssues, homePhotoIds, PAGE_NAMES, trendCarousel, type TrendDoc, type TrendPhoto } from '../../lib/studio/trendArticle'
import type { TrendRow } from '../../lib/studio/trendApi'
import { ask } from '../Ask'
import { Badge, Button, Empty, ViewTabs } from '../ui'
import { PageCanvas } from './PageCanvas'
import { stateOf } from './StudioMake'
import { useAutosave } from './useAutosave'
import './Interview.css'
import './Trend.css'

const BACK = '/review?m=trend'
const SPOTS = ['대표', '본문 1', '본문 2']
type Tab = 'write' | 'cards' | 'view'
type Work = { doc: TrendDoc; on: string | null }
/** 잇기만 끊기면 같은 것이 둘 생김. 한 번 더 */
const twice = (fn: () => Promise<void>) => fn().catch(() => new Promise(ok => window.setTimeout(ok, 1500)).then(fn))

export function TrendEditor({ id, reviews }: { id: string; reviews: Review[] }) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const [round, setRound] = useState(0)
  const [got, setGot] = useState<{ row: TrendRow; studio: StudioRow | null; round: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void (async () => {
      const row = await api.trend(id)
      if (!row) throw new Error('지웠거나 없는 원고입니다.')
      const studio = row.studio_id ? await api.studioItem(row.studio_id) : null
      if (live) setGot({ row, studio, round })
    })().catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, id, round])
  if (error) return <Empty>{error} <Button kind="outline" size="sm" onClick={() => navigate(BACK)}>목록으로</Button></Empty>
  if (got?.round !== round) return <Empty>불러오는 중</Empty>
  return <Editor key={round} {...got} reviews={reviews} onReload={() => setRound(round + 1)} />
}

function Editor({ row, studio, reviews, onReload }: { row: TrendRow; studio: StudioRow | null; reviews: Review[]; onReload: () => void }) {
  const { api, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [tab, setTab] = useState<Tab>('write')
  const [work, setWork] = useState<string | null>(null)
  const { doc: state, setDoc: setState, saved, flush, settle, drop, latest } = useAutosave<Work>({ doc: { doc: row.doc, on: row.publish_on }, revision: row.revision }, (rev, w) => api.saveTrend(row.id, rev, w.on, w.doc), toast)
  const doc = state.doc
  const setDoc = (fn: (d: TrendDoc) => TrendDoc) => setState(w => ({ ...w, doc: fn(w.doc) }))
  const home = reviews.find(r => r.id === row.home_review_id && r.status !== '내림') ?? null
  const feed = reviews.find(r => r.id === studio?.review_id && r.status !== '내림') ?? null
  const shut = (r: Review | null) => r?.status === '승인' || r?.status === '게시함'
  const cards = useMemo(() => trendCarousel(doc, state.on ?? todayKst(), studio?.doc), [doc, state.on, studio])
  const [pics, setPics] = useState<Pictures>({})
  useEffect(() => {
    let live = true
    if (studio) loadPictures(api, studio.doc, Object.keys(studio.doc.photos)).then(p => { if (live) setPics(p) }).catch(() => undefined)
    return () => { live = false }
  }, [api, studio])
  const photoIds = homePhotoIds(studio?.doc), missing = photoIds.findIndex(x => !x)
  const found = useMemo(() => [...homeIssues(doc), ...(missing >= 0 ? [{ text: studio ? `캐러셀 ${HOME_PHOTOS[missing] + 1}장에 사진이 없습니다. 홈페이지 ${SPOTS[missing]} 사진으로 씁니다.` : '캐러셀을 먼저 만들고 사진을 넣어 주세요. 홈페이지 사진도 거기서 가져옵니다.', block: true }] : [])], [doc, missing, studio])
  const wrong = useMemo(() => cardProblems(doc), [doc])
  const texts = (d: StudioDoc) => JSON.stringify([d.pages, d.caption])
  const differs = !!studio && texts(cards) !== texts(studio.doc)

  const doing = async (label: string, fn: () => Promise<void>) => { setWork(label); try { await fn() } catch (e) { toast(friendlyError(e)) } finally { setWork(null) } }
  const writeCards = async () => {
    if (hasCards(latest().doc.cards) && !(await ask('지금 카드 글과 인스타그램 글을 지우고 원고로 다시 쓸까요?'))) return
    await doing('AI가 카드 글을 쓰는 중 (1분쯤 걸립니다)', async () => {
      const next = await api.writeTrendCards(articleText(latest().doc))
      setDoc(d => ({ ...d, cards: next }))
      toast('카드 글을 썼습니다. 사실이 맞는지 읽고 고쳐 주세요.')
    })
  }
  /** 캐러셀을 만들거나, 이미 있으면 사진을 두고 글만 다시 채움 */
  const fill = async (open: boolean) => {
    if (studio && !open && !(await ask('캐러셀의 글을 여기 적힌 글로 바꿀까요? 사진은 그대로 두고, 편집 화면에서 고친 글은 지워집니다.'))) return
    await doing(studio ? '캐러셀에 글을 채우는 중' : '캐러셀을 만드는 중', async () => {
      if (!(await settle())) return
      const w = latest(), day = w.on ?? todayKst(), old = studio ? await api.studioItem(studio.id) : null
      const next = trendCarousel(w.doc, day, old?.doc), sid = old?.id ?? crypto.randomUUID()
      await api.saveStudio({ id: sid, revision: old?.revision ?? 0, series: 'trend', week: old?.week ?? weekOf(new Date(`${day}T03:00:00Z`)), doc: next, title: defaultTitle('trend', next).replaceAll('*', '') })
      if (!old) await twice(() => api.linkTrendStudio(row.id, sid))
      bump()
      if (open) navigate(`/review?edit=${sid}&trend=${row.id}`)
      else { toast('캐러셀에 글을 채웠습니다.'); onReload() }
    })
  }
  const send = async () => {
    const bad = found.find(x => x.block)
    if (bad) { toast(bad.text); return }
    await doing('저장하는 중', async () => {
      if (!(await settle())) return
      const d = latest().doc, title = d.title.trim().slice(0, 80)
      setWork('사진을 준비하는 중')
      const list = await api.studioPhotos(photoIds as string[])
      const files = await Promise.all(photoIds.map(async (pid, i) => {
        const p = list.find(x => x.id === pid)
        if (!p) throw new Error(`홈페이지 ${SPOTS[i]} 사진을 찾지 못했습니다.`)
        return widePhoto(await api.studioPhotoFile(p), `0${i + 1}_${SPOTS[i].replace(' ', '')}.jpg`)
      }))
      const problem = uploadProblem(title, files)
      if (problem) { toast(problem); return }
      const rid = home?.id ?? crypto.randomUUID()
      await api.submitReview({ id: rid, version: (home?.version ?? 0) + 1, title, kind: '홈페이지', caption: articleText(d), files }, (a, b) => setWork(`올리는 중 ${a + 1} / ${b}`))
      await twice(() => api.linkTrendHome(row.id, rid, d))
      bump()
      toast('배포로 보냈습니다.')
      onReload()
    })
  }
  const remove = async () => {
    if (!(await ask("이 원고를 지울까요? '드랍한 게시물'에서 되살릴 수 있고, 만든 캐러셀은 그대로 있습니다."))) return
    await doing('지우는 중', async () => { drop(); await api.removeTrend(row.id); bump(); navigate(BACK) })
  }

  const r = tab === 'cards' ? feed : home, locked = shut(r), s = stateOf({ review_id: r?.id ?? null }, reviews)
  const asked = r?.status === '수정 요청' ? [...r.notes].reverse().find(n => n.kind === '수정 요청')?.body : undefined
  const moved = home?.status === '검수 대기' && !!row.home_doc && articleText(row.home_doc) !== articleText(doc)
  const issues = tab === 'cards' ? wrong.map(text => ({ text, block: false })) : found
  const off = locked || !!work || saved === '겹침'
  return (
    <div className="iva-edit">
      <header className="st-ehead">
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => void flush().then(ok => { if (ok) navigate(BACK) })}><ArrowLeft size={18} /></button>
        <h2>{doc.title || '새 트렌드 나우'}</h2>
        <span className="rv-sub st-saved iva-state" role="status">{work ?? (saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved)}</span>
      </header>
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 고쳤습니다. 지금 화면의 글을 따로 복사해 둔 뒤 새로 불러와 주세요. <Button kind="outline" size="sm" onClick={onReload}>새로 불러오기</Button></p>}
      <ViewTabs label="트렌드 나우 쓰기" active={tab} onPick={setTab} items={[{ key: 'write' as Tab, label: '원고' }, { key: 'cards' as Tab, label: '캐러셀' }, { key: 'view' as Tab, label: '홈페이지 미리 보기' }]} />
      <div className="iva-cols">
        {tab === 'view' ? <Preview doc={doc} ids={photoIds} /> : <fieldset className="iva-form" disabled={off}>
          {tab === 'write' ? <WriteForm doc={doc} on={state.on} setOn={on => setState(w => ({ ...w, on }))} setDoc={setDoc} /> : <CardsForm doc={doc} cards={cards} pics={pics} setDoc={setDoc} />}
        </fieldset>}
        <aside className="iva-side">
          <section>
            <h3>{tab === 'cards' ? '캐러셀' : '홈페이지 글'} <Badge tone={s.tone}>{tab === 'cards' && !studio ? '만들기 전' : s.text}</Badge></h3>
            {asked && <p className="rv-asked"><b>수정 요청</b> {asked}</p>}
            {locked && <p className="rv-sub">{r?.status === '승인' ? '승인된 글입니다. 고치려면 배포 화면에서 수정 요청을 해 주세요.' : '배포한 글이라 고칠 수 없습니다.'}</p>}
            {tab !== 'cards' ? <>
              {moved && <p className="rv-sub">배포로 보낸 뒤 고친 내용이 있습니다. 다시 보내야 반영됩니다.</p>}
              <div className="iva-btns">
                {!locked && <Button kind="primary" disabled={off} onClick={() => void send()}><Send size={14} /> {home ? '고친 버전 보내기' : '배포로 보내기'}</Button>}
                {home && <Button kind="outline" onClick={() => navigate(`/review?id=${home.id}`)}>배포 화면 보기</Button>}
              </div>
            </> : <>
              {differs && !locked && <p className="rv-sub">여기 적힌 글과 만든 캐러셀의 글이 다릅니다.</p>}
              <div className="iva-btns">
                {!locked && <Button kind={hasCards(doc.cards) ? 'outline' : 'primary'} disabled={off} onClick={() => void writeCards()}><Sparkles size={14} /> AI로 카드 글 쓰기</Button>}
                {!studio && <Button kind={hasCards(doc.cards) ? 'primary' : 'outline'} disabled={off || !hasCards(doc.cards)} onClick={() => void fill(true)}><Images size={14} /> 캐러셀 만들고 사진 넣기</Button>}
                {studio && differs && !locked && <Button kind="outline" disabled={off} onClick={() => void fill(false)}>글 다시 채우기</Button>}
                {studio && <Button kind="primary" disabled={!!work} onClick={() => void flush().then(ok => { if (ok) navigate(`/review?edit=${studio.id}&trend=${row.id}`) })}><Images size={14} /> 사진 넣고 편집하기</Button>}
                {feed && <Button kind="outline" onClick={() => navigate(`/review?id=${feed.id}`)}>배포 화면 보기</Button>}
              </div>
              <p className="rv-sub">캐러셀 검수는 편집 화면에서 보냅니다.</p>
            </>}
          </section>
          {!locked && <section>
            <h3>{tab === 'cards' ? '카드 글 확인' : '보내기 전 확인'}</h3>
            {tab === 'cards' && !hasCards(doc.cards) ? <p className="rv-sub">카드 글이 아직 없습니다.</p> : issues.length ? <ul className="iva-issues">{issues.map(x => <li key={x.text} className={x.block ? 'block' : undefined}><TriangleAlert size={14} aria-hidden="true" /><span>{x.text}</span></li>)}</ul> : <p className="rv-sub">걸리는 것이 없습니다.</p>}
          </section>}
          <section>
            <h3>만드는 순서</h3>
            <ol className="iva-steps"><li>원고를 채웁니다.</li><li>&apos;캐러셀&apos;에서 카드 글을 쓰고 캐러셀을 만듭니다.</li><li>편집 화면에서 사진을 넣고 캐러셀을 배포로 보냅니다.</li><li>여기로 돌아와 홈페이지 글을 배포로 보냅니다.</li></ol>
            {!home && <div className="iva-btns"><Button kind="ghost" size="sm" disabled={!!work} onClick={() => void remove()}><Trash2 size={13} /> 원고 지우기</Button></div>}
          </section>
        </aside>
      </div>
    </div>
  )
}

type TextKey = { [K in keyof TrendDoc]: TrendDoc[K] extends string ? K : never }[keyof TrendDoc]
function WriteForm({ doc, on, setOn, setDoc }: { doc: TrendDoc; on: string | null; setOn: (v: string | null) => void; setDoc: (fn: (d: TrendDoc) => TrendDoc) => void }) {
  const box = (k: TextKey, label: string, rows = 1, hint = '') => <label>{label}<textarea className="input" rows={rows} value={doc[k]} placeholder={hint} onChange={e => { const v = rows > 1 ? e.target.value : e.target.value.replace(/\n/g, ' '); setDoc(d => ({ ...d, [k]: v })) }} /></label>
  const part = (i: number, v: Partial<TrendDoc['parts'][number]>) => setDoc(d => ({ ...d, parts: d.parts.map((p, n) => n === i ? { ...p, ...v } : p) }))
  const space = (v: Partial<TrendDoc['space']>) => setDoc(d => ({ ...d, space: { ...d.space, ...v } }))
  const each = '한 줄에 하나씩'
  return <>
    <section>
      <h3>제목과 첫머리</h3>
      <div className="trd-meta">{box('title', '게시물 제목', 1, '부제: 현상 이름')}
        <label>올릴 날<input className="input" type="date" value={on ?? ''} onChange={e => setOn(e.target.value || null)} /></label>
        <label>자료 확인일<input className="input" type="date" value={doc.checked} onChange={e => { const v = e.target.value; if (v) setDoc(d => ({ ...d, checked: v })) }} /></label></div>
      <div className="iva-two">{box('h2', '작은 제목')}{box('h1', '큰 제목')}</div>
      {box('what', 'What?', 2)}{box('lead', '현장에서', 3)}{box('nut', '이 기사가 말하려는 것', 3)}
      <div className="iva-two">{box('readers', '꼭 읽어야 하는 분', 2, each)}{box('tags', '해시태그')}</div>
    </section>
    <section>
      <h3>흐름</h3>
      {box('now', '지금 주목하는 이유', 3, each)}{box('flow', '날짜로 보는 흐름', 3, '2026.12.05 있었던 일. 한 줄에 하나씩')}{box('theme', '사례 셋을 묶는 말')}
    </section>
    {doc.parts.map((p, i) => <section key={i}>
      <h3>사례 {i + 1}</h3>
      <label>제목<input className="input" value={p.title} onChange={e => part(i, { title: e.target.value })} /></label>
      <div className="iva-two">{([['did', '무엇을 했나'], ['why', '더위클리의 해석'], ['detail', '눈여겨볼 장치'], ['result', '공개된 수치']] as const).map(([k, name]) => <label key={k}>{name}<textarea className="input" rows={3} value={p[k]} placeholder={k === 'detail' || k === 'result' ? '비우면 싣지 않습니다' : ''} onChange={e => part(i, { [k]: e.target.value })} /></label>)}</div>
    </section>)}
    <section>
      <h3>지금 가 볼 공간</h3>
      <p className="rv-sub">더위클리의 트렌드 글은 늘 공간 소개로 끝납니다. 독자가 직접 가 볼 수 있는 곳을 적어 주세요.</p>
      <div className="iva-two"><label>공간 이름<input className="input" value={doc.space.name} onChange={e => space({ name: e.target.value })} /></label><label>위치와 기간<input className="input" value={doc.space.when} onChange={e => space({ when: e.target.value })} /></label></div>
      <label>왜 이 공간을 봐야 하는지<textarea className="input" rows={3} value={doc.space.why} onChange={e => space({ why: e.target.value })} /></label>
    </section>
    <section>
      <h3>마무리</h3>
      {box('limits', '한계와 반대편', 2, '한 줄에 하나씩. 비우면 싣지 않습니다')}
      <div className="iva-two">{box('insight', 'WKLY Insight', 3, each)}{box('points', '읽어둘 포인트 3', 3, each)}{box('summary', 'Summary', 3, each)}{box('slogan', '마무리 한 줄', 2)}</div>
      {box('sources', '출처', 3, '매체와 날짜 https://주소. 한 줄에 하나씩')}
    </section>
  </>
}

function CardsForm({ doc, cards, pics, setDoc }: { doc: TrendDoc; cards: StudioDoc; pics: Pictures; setDoc: (fn: (d: TrendDoc) => TrendDoc) => void }) {
  const c = doc.cards, set = (v: Partial<TrendDoc['cards']>) => setDoc(d => ({ ...d, cards: { ...d.cards, ...v } }))
  const cover = (v: Partial<typeof c.cover>) => set({ cover: { ...c.cover, ...v } }), page = (i: number, v: Partial<typeof c.pages[number]>) => set({ pages: c.pages.map((p, n) => n === i ? { ...p, ...v } : p) })
  const photo = (n: number, v: Partial<TrendPhoto>) => setDoc(d => ({ ...d, photos: d.photos.map((p, i) => i === n ? { ...p, ...v } : p) }))
  const one = (label: string, value: string, put: (v: string) => void, rows = 1, hint = '') => <label>{label}<textarea className="input" rows={rows} value={value} placeholder={hint} onChange={e => put(rows > 1 ? e.target.value : e.target.value.replace(/\n/g, ' '))} /></label>
  const card = (n: number, name: string, fields: React.ReactNode) => <div className="trd-page" key={n}>
    <PageCanvas series="trend" doc={cards} pics={pics} page={n} width={440} wait={300} label={`${n + 1}장 ${name}`} />
    <div><h3>{n + 1}장 {name}</h3>{fields}
      <div className="trd-photo">{one('사진 설명', doc.photos[n].alt, v => photo(n, { alt: v }))}{one('사진 매체', doc.photos[n].credit, v => photo(n, { credit: v }))}{one('사진 주소', doc.photos[n].url, v => photo(n, { url: v.trim() }), 1, 'https://')}</div></div>
  </div>
  return <>
    <section>
      <p className="rv-sub">2장부터는 강조할 말을 **별표 두 개**로 감싸면 노란색이 됩니다. 마지막 9장은 늘 같은 화면입니다.</p>
      {card(0, '표지', <><div className="iva-two">{one('검색어', c.cover.title, v => cover({ title: v }))}{one('질문', c.cover.sub, v => cover({ sub: v }))}</div>{one('아래 한 줄', c.cover.lines, v => cover({ lines: v }))}</>)}
      {PAGE_NAMES.map((name, i) => card(i + 1, name, <><div className="iva-two">{one('제목 (두 줄)', c.pages[i].title, v => page(i, { title: v }), 2)}{one('내용 (세 줄)', c.pages[i].lines, v => page(i, { lines: v }), 3)}</div><div className="iva-two">{one('큰 숫자', c.pages[i].big, v => page(i, { big: v }), 1, '비우면 싣지 않습니다')}{one('숫자 설명', c.pages[i].label, v => page(i, { label: v }))}</div></>))}
      {card(7, '인사이트', <>{one('작은 제목', c.insight.sub, v => set({ insight: { ...c.insight, sub: v } }))}{one('내용 (세 줄)', c.insight.lines, v => set({ insight: { ...c.insight, lines: v } }), 3)}</>)}
    </section>
    <section><h3>인스타그램 글</h3>{one('사진 아래에 올라가는 글', c.caption, v => set({ caption: v }), 8)}</section>
  </>
}

function Preview({ doc, ids }: { doc: TrendDoc; ids: (string | undefined)[] }) {
  const { api } = useApp()
  const [urls, setUrls] = useState<string[]>([])
  const key = ids.join(',')
  useEffect(() => {
    let live = true
    const made: string[] = [], want = key.split(',')
    void (async () => {
      const list = await api.studioPhotos(want.filter(Boolean))
      const out = await Promise.all(want.map(async id => { const p = list.find(x => x.id === id); if (!p) return ''; const u = URL.createObjectURL(await widePhoto(await api.studioPhotoFile(p), 'a.jpg')); made.push(u); return u }))
      if (live) setUrls(out); else made.forEach(u => URL.revokeObjectURL(u))
    })().catch(() => undefined)
    return () => { live = false; made.forEach(u => URL.revokeObjectURL(u)) }
  }, [api, key])
  const html = useMemo(() => SPOTS.reduce((h, name, i) => (urls[i] ? h.replace(`[사진 넣기: ${name}]`, `<img src="${urls[i]}" alt="">`) : h), articleHtml(doc)), [doc, urls])
  return <div className="trd-view"><article className="iva-view">
    <p className="rv-sub">글의 순서와 내용을 보는 화면입니다. 글꼴과 간격은 홈페이지 디자인을 따릅니다.</p>
    <h1>{doc.title || '제목 없음'}</h1>
    {/* articleHtml 은 글을 모두 이스케이프한 뒤 정해진 태그만 붙임 */}
    <div dangerouslySetInnerHTML={{ __html: html }} />
  </article></div>
}

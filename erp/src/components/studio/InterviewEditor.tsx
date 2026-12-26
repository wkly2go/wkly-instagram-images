// 인터뷰 기사 쓰기: 홈페이지 기사 · 인스타그램 · 미리 보기 (2026-12-22)
//  - 답변 원문을 옆에 두고 고친다. 원문과 달라진 문장과 답이 없는 질문을 보여 준다. 저절로 저장.
//  - '배포로 보내기'는 홈페이지와 인스타그램을 따로 올린다. 게시는 승인 뒤 게시 탭에서 사람이 한다.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, ImagePlus, Plus, Send, TriangleAlert, Undo2, X } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { filesOf, uploadProblem, type Review, type ReviewFile } from '../../lib/contentReview'
import { inquiryMailUrl } from '../../lib/inquiryThreads'
import { mdWithDay } from '../../lib/interviews'
import { Link, useRouter } from '../../lib/router'
import { ARTICLE_CATEGORIES, articleHtml, articleText, CAPTION_MAX, changed, draftCaption, emptyArticle, issues, putBack, questionLabel, unanswered, unused, type ArticleDoc, type ArticleQa, type Place } from '../../lib/studio/interviewArticle'
import type { ArticleRow } from '../../lib/studio/interviewArticleApi'
import type { MailFile, SalesInterview } from '../../lib/types'
import { ask } from '../Ask'
import { InterviewFiles } from '../InterviewFiles'
import { Badge, Button, Empty, ViewTabs } from '../ui'
import { stateOf } from './StudioMake'
import './Interview.css'

const BACK = '/review?m=interview'
type Tab = Place | 'view'

/** 한 줄 값(제목 · 장소 · 질문) — 길면 칸이 아래로 늘어나 잘리지 않게 textarea 를 쓰고 줄 바꿈만 막음 */
const oneLine = (v: string) => v.replace(/\s*\n\s*/g, ' ')

export function InterviewEditor({ id, reviews }: { id: string; reviews: Review[] }) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const [got, setGot] = useState<{ iv: SalesInterview; row: ArticleRow | null; round: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    Promise.all([api.listInterviews(), api.article(id)]).then(([all, row]) => {
      if (!live) return
      const iv = all.find(r => r.id === id)
      if (iv) setGot({ iv, row, round }); else setError('찾을 수 없는 인터뷰입니다.')
    }).catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, id, round])
  if (error) return <Empty>{error} <Button kind="outline" size="sm" onClick={() => navigate(BACK)}>목록으로</Button></Empty>
  if (got?.round !== round) return <Empty>불러오는 중</Empty>
  return <Editor key={`${id}-${round}`} iv={got.iv} row={got.row} reviews={reviews} onReload={() => setRound(round + 1)} />
}

type Saved = '저장됨' | '저장 중' | '저장 전' | '겹침' | '실패' | '시작 전'

function Editor({ iv, row, reviews, onReload }: { iv: SalesInterview; row: ArticleRow | null; reviews: Review[]; onReload: () => void }) {
  const { api, bump, toast } = useApp()
  const { query, navigate } = useRouter()
  const [tab, setTab] = useState<Tab>(query.get('t') === 'feed' ? 'feed' : 'home')
  const [doc, setDocState] = useState<ArticleDoc>(() => row?.doc ?? emptyArticle(iv))
  const [saved, setSaved] = useState<Saved>(row ? '저장됨' : '시작 전')
  const [work, setWork] = useState<string | null>(null)
  const [picks, setPicks] = useState<Record<Place, File[] | null>>({ home: null, feed: null })
  const reviewOf = (p: Place) => reviews.find(r => r.id === (p === 'home' ? row?.home_review_id : row?.feed_review_id) && r.status !== '내림') ?? null

  // ── 저절로 저장 (제작실 편집과 같은 방식: 겹치면 덮지 않고 멈춤)
  const now = useRef({ doc, revision: row?.revision ?? 0 })
  const dirty = useRef(false), stuck = useRef(false), going = useRef<Promise<boolean> | null>(null), timer = useRef(0)
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    going.current ??= (async () => {
      // 고친 것이 없으면 바로 끝나 아래 비우기가 먼저 돌고, 그 뒤로는 저장이 멈춤 → 한 박자 쉬고 시작
      await Promise.resolve()
      try {
        while (dirty.current && !stuck.current) {
          dirty.current = false
          setSaved('저장 중')
          now.current.revision = await api.saveArticle(iv.id, now.current.revision, now.current.doc)
        }
        if (!stuck.current) setSaved('저장됨')
        return !stuck.current
      } catch (e) {
        dirty.current = true
        const msg = friendlyError(e)
        if (msg.includes('그사이 다른 사람이')) { stuck.current = true; setSaved('겹침') } else { setSaved('실패'); toast(msg) }
        return false
      } finally { going.current = null }
    })()
    return going.current
  }, [api, iv.id, toast])
  const setDoc = (fn: (d: ArticleDoc) => ArticleDoc) => {
    now.current.doc = fn(now.current.doc); setDocState(now.current.doc)
    dirty.current = true
    if (!stuck.current) setSaved('저장 전')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 1000)
  }
  const put = (k: Exclude<keyof ArticleDoc, 'parts'>) => (v: string) => setDoc(d => ({ ...d, [k]: v }))
  const unsent = !!(picks.home || picks.feed)
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) void flush(); if (dirty.current || unsent) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [flush, unsent])
  useEffect(() => () => { if (dirty.current) void flush() }, [flush])
  const leave = async () => { if (!unsent || await ask('고른 사진은 아직 보내지 않아 사라집니다. 나갈까요?')) navigate(BACK) }

  // ── 배포로 보내기
  const send = async (place: Place) => {
    const review = reviewOf(place), bad = issues(now.current.doc, iv, place).find(x => x.block)
    if (bad) { toast(bad.text); return }
    setWork('저장하는 중')
    try {
      if (!now.current.revision) dirty.current = true
      if (!(await flush())) return
      const d = now.current.doc
      let files = picks[place]
      if (!files && review) {
        setWork('지난 사진을 가져오는 중')
        files = []
        for (const f of filesOf(review, review.version)) {
          const res = await fetch(await api.reviewFileUrl(f))
          if (!res.ok) throw new Error('지난 사진을 가져오지 못했습니다. 사진을 다시 골라 주세요.')
          files.push(new File([await res.blob()], f.name, { type: f.mime }))
        }
      }
      const title = place === 'home' ? d.title.trim() : `${iv.brand} 인터뷰${iv.event_name ? ` ${iv.event_name}` : ''}`.slice(0, 80)
      const problem = uploadProblem(title, files ?? [])
      if (problem) { toast(problem); return }
      const rid = review?.id ?? crypto.randomUUID()
      await api.submitReview({ id: rid, version: (review?.version ?? 0) + 1, title, kind: place === 'home' ? '홈페이지' : '피드', caption: place === 'home' ? articleText(d) : d.caption.trim(), files: files! }, (a, b) => setWork(`올리는 중 ${a + 1} / ${b}`))
      // 올리기는 끝났는데 잇기만 끊기면 다시 보낼 때 같은 것이 둘 생김 → 한 번 더
      await api.linkArticle(iv.id, place, rid, d).catch(() => new Promise(ok => window.setTimeout(ok, 1500)).then(() => api.linkArticle(iv.id, place, rid, d)))
      bump()
      toast('배포로 보냈습니다.')
      setPicks(p => ({ ...p, [place]: null }))
      onReload()
    } catch (e) { toast(friendlyError(e)) } finally { setWork(null) }
  }

  const place: Place = tab === 'feed' ? 'feed' : 'home'
  const review = reviewOf(place), locked = review?.status === '승인' || review?.status === '게시함'
  const found = useMemo(() => issues(doc, iv, place), [doc, iv, place])
  const holes = unanswered(iv), left = unused(doc, iv)
  const state = stateOf({ review_id: review?.id ?? null }, reviews)
  const moved = review?.status === '검수 대기' && (place === 'home' ? !!row?.home_doc && articleText(row.home_doc) !== articleText(doc) : review.caption.trim() !== doc.caption.trim())
  const asked = review?.status === '수정 요청' ? [...review.notes].reverse().find(n => n.kind === '수정 요청')?.body : undefined

  return (
    <div className="iva-edit">
      <header className="st-ehead">
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => void leave()}><ArrowLeft size={18} /></button>
        <h2>{iv.brand}{iv.event_name ? ` ${iv.event_name}` : ''}</h2>
        {iv.upload_on && <span className="rv-sub st-saved">업로드 {mdWithDay(iv.upload_on)}</span>}
        <span className="rv-sub st-saved iva-state" role="status">{work ?? (saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved)}</span>
      </header>
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 고쳤습니다. 지금 화면의 글을 따로 복사해 둔 뒤 새로 불러와 주세요. <Button kind="outline" size="sm" onClick={onReload}>새로 불러오기</Button></p>}
      <ViewTabs label="기사 쓰기" active={tab} onPick={setTab} items={[{ key: 'home' as Tab, label: '홈페이지 기사' }, { key: 'feed' as Tab, label: '인스타그램' }, { key: 'view' as Tab, label: '미리 보기' }]} />
      {tab === 'view' ? <Preview doc={doc} files={picks.home} review={reviewOf('home')} /> : (
        <div className="iva-cols">
          <fieldset className="iva-form" disabled={locked || !!work}>
            {tab === 'home' ? <HomeForm doc={doc} iv={iv} put={put} setDoc={setDoc} /> : <>
              <label>인스타그램 글<textarea className="input" rows={22} value={doc.caption} onChange={e => put('caption')(e.target.value)} /></label>
              <div className="iva-under"><span className={`rv-sub${doc.caption.length > CAPTION_MAX ? ' over' : ''}`}>{doc.caption.length.toLocaleString('ko-KR')} / {CAPTION_MAX.toLocaleString('ko-KR')}자</span>
                <Button kind="outline" size="sm" onClick={() => void ask('지금 글을 지우고 기본 틀로 다시 채울까요?').then(ok => { if (ok) put('caption')(draftCaption(now.current.doc, iv.brand)) })}><Undo2 size={13} /> 기본 틀로</Button></div>
            </>}
            <Photos key={place} place={place} files={picks[place]} review={review} onChange={f => setPicks(p => ({ ...p, [place]: f }))} />
          </fieldset>
          <aside className="iva-side">
            <section>
              <h3>{place === 'home' ? '홈페이지 배포' : '인스타그램 배포'} <Badge tone={state.tone}>{state.text}</Badge></h3>
              {asked && <p className="rv-asked"><b>수정 요청</b> {asked}</p>}
              {locked && <p className="rv-sub">{review?.status === '승인' ? '승인된 글입니다. 고치려면 배포 화면에서 수정 요청을 해 주세요.' : '게시한 글이라 고칠 수 없습니다.'}</p>}
              {moved && <p className="rv-sub">배포로 보낸 뒤 고친 내용이 있습니다. 다시 보내야 반영됩니다.</p>}
              <div className="iva-btns">
                {!locked && <Button kind="primary" disabled={!!work || saved === '겹침'} onClick={() => void send(place)}><Send size={14} /> {review ? '고친 버전 보내기' : '배포로 보내기'}</Button>}
                {review && <Button kind="outline" onClick={() => navigate(`/review?id=${review.id}`)}>배포 화면 보기</Button>}
              </div>
            </section>
            {!locked && <section>
              <h3>보내기 전 확인</h3>
              {found.length ? <ul className="iva-issues">{found.map(x => <li key={x.text} className={x.block ? 'block' : undefined}><TriangleAlert size={14} aria-hidden="true" /><span>{x.text}</span></li>)}</ul> : <p className="rv-sub">글에서 걸리는 것이 없습니다.</p>}
            </section>}
            <section>
              <h3>답변</h3>
              {holes.length > 0 && <div><p className="rv-sub">답이 없어 싣지 않는 질문</p><ul className="iva-dots">{holes.map(q => <li key={q.no}>{q.label}</li>)}</ul></div>}
              {tab === 'home' && left.length > 0 && <div><p className="rv-sub">답은 있지만 기사에서 뺀 질문</p><ul className="iva-dots">{left.map(q => <li key={q.no}>{q.label} {!locked && <button type="button" className="link-btn" onClick={() => setDoc(d => putBack(d, iv, q.no))}>다시 넣기</button>}</li>)}</ul></div>}
              <p className="rv-sub">예산과 향후 계획 답은 내부 참고용이라 여기에 보이지 않습니다.</p>
              <Link className="btn btn-outline btn-sm" to={`/sales?interview=${iv.id}`}>답변 원본 보기</Link>
            </section>
            <Received iv={iv} />
          </aside>
        </div>
      )}
    </div>
  )
}

function HomeForm({ doc, iv, put, setDoc }: { doc: ArticleDoc; iv: SalesInterview; put: (k: Exclude<keyof ArticleDoc, 'parts'>) => (v: string) => void; setDoc: (fn: (d: ArticleDoc) => ArticleDoc) => void }) {
  const text = (k: Exclude<keyof ArticleDoc, 'parts'>, label: string, hint = '', max = 200) => <label>{label}<textarea className="input" rows={1} value={doc[k]} maxLength={max} placeholder={hint} onChange={e => put(k)(oneLine(e.target.value))} /></label>
  const many = (k: Exclude<keyof ArticleDoc, 'parts'>, label: string, rows = 3, hint = '한 줄에 하나씩') => <label>{label}<textarea className="input" rows={rows} value={doc[k]} placeholder={hint} onChange={e => put(k)(e.target.value)} /></label>
  const qa = (p: number, i: number, v: Partial<ArticleQa> | null) => setDoc(d => ({ ...d, parts: d.parts.map((x, n) => n !== p ? x : { ...x, qa: v ? x.qa.map((y, m) => m === i ? { ...y, ...v } : y) : x.qa.filter((_, m) => m !== i) }) }))
  const quoteOff = doc.quote.trim() && changed(doc.quote, iv).length > 0
  return <>
    <section>
      <h3>제목과 요약</h3>
      {text('title', '제목', '[장소] 브랜드 팝업 [주제]', 80)}
      {text('seo', '검색용 제목', '브랜드 팝업 기획 인터뷰, 장소와 주제')}
      <label>분류<select className="select" value={doc.category} onChange={e => put('category')(e.target.value)}><option value="">고르기</option>{ARTICLE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>담당자의 한 마디<textarea className="input" rows={2} value={doc.quote} placeholder="답변에 있는 말 그대로" onChange={e => put('quote')(e.target.value)} />{quoteOff && <span className="iva-warn">답변에 없는 문장입니다.</span>}</label>
      {text('who', '누구의 인터뷰인지')}
      <div className="iva-two">{many('target', 'CORE TARGET')}{many('format', 'EXPERIENCE FORMAT')}</div>
    </section>
    {doc.parts.map((p, n) => (
      <section key={n}>
        <h3>질문과 답변 {n + 1}</h3>
        <label>묶음 제목<input className="input" value={p.title} maxLength={80} onChange={e => setDoc(d => ({ ...d, parts: d.parts.map((x, m) => m === n ? { ...x, title: e.target.value } : x) }))} /></label>
        {p.qa.map((x, i) => <Qa key={`${x.no}-${i}`} x={x} iv={iv} onChange={v => qa(n, i, v)} onRemove={() => qa(n, i, null)} />)}
        <Button kind="outline" size="sm" onClick={() => setDoc(d => ({ ...d, parts: d.parts.map((y, m) => m === n ? { ...y, qa: [...y.qa, { no: '', q: '', a: '' }] } : y) }))}><Plus size={13} /> 질문 더하기</Button>
      </section>
    ))}
    {!doc.parts.length && <Empty>받은 답변이 없습니다. 영업·수주 &apos;서면 인터뷰&apos;에 답변을 넣으면 여기서 이어 쓸 수 있습니다.</Empty>}
    <section>
      <h3>마무리</h3>
      {many('forecast', '편집부의 5년 후 예측', 3, '한 줄에 하나씩. 비우면 싣지 않습니다')}
      {many('main', '주요 콘텐츠', 4)}
      <div className="iva-two">{text('name', '행사 이름')}{text('date', '기간', '2026.12.21 - 2026.12.30')}{text('location', '장소')}{text('photo', '사진 출처')}</div>
      {text('tags', '해시태그')}
    </section>
  </>
}

function Qa({ x, iv, onChange, onRemove }: { x: ArticleQa; iv: SalesInterview; onChange: (v: Partial<ArticleQa>) => void; onRemove: () => void }) {
  const source = x.no ? (iv.answers[x.no] ?? '').trim() : ''
  const diff = useMemo(() => changed(x.a, iv), [x.a, iv])
  return (
    <div className="iva-qa">
      <div className="iva-q"><label>질문<textarea className="input" rows={1} value={x.q} maxLength={200} onChange={e => onChange({ q: oneLine(e.target.value) })} /></label><button type="button" className="icon-btn" aria-label="이 질문 빼기" onClick={() => void (x.a.trim() ? ask('이 질문과 답을 기사에서 뺄까요? 답변 원문은 그대로 있습니다.') : Promise.resolve(true)).then(ok => { if (ok) onRemove() })}><X size={16} /></button></div>
      <div className={source ? 'iva-pair' : undefined}>
        {source && <details className="iva-src" open><summary>답변 원문 <span className="rv-sub">{questionLabel(x.no)}</span></summary><p>{source}</p></details>}
        <label>실을 답변<textarea className="input" rows={Math.min(18, Math.max(5, Math.ceil(x.a.length / 34)))} value={x.a} placeholder="굵게 할 말은 **별표 두 개**로 감쌉니다" onChange={e => onChange({ a: e.target.value })} /></label>
      </div>
      {diff.length > 0 && <details className="iva-diff"><summary>원문과 다른 문장 {diff.length}개</summary><ul className="iva-dots">{diff.map((s, i) => <li key={i}>{s}</li>)}</ul></details>}
      {source && x.a.trim() !== source && <Button kind="outline" size="sm" onClick={() => void ask('실을 답변을 원문으로 되돌릴까요?').then(ok => { if (ok) onChange({ a: source }) })}><Undo2 size={13} /> 원문으로</Button>}
    </div>
  )
}

/** 고른 사진이 없으면 지난번에 검수로 보낸 사진을 그대로 씀 */
function Photos({ place, files, review, onChange }: { place: Place; files: File[] | null; review: Review | null; onChange: (f: File[]) => void }) {
  const old = review ? filesOf(review, review.version) : []
  const move = (i: number, by: number) => { const f = [...files!]; [f[i], f[i + by]] = [f[i + by], f[i]]; onChange(f) }
  const add = (more: File[]) => { if (more.length) onChange([...(files ?? []), ...more.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))]) }
  return (
    <section onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }} onDrop={e => { e.preventDefault(); add([...e.dataTransfer.files]) }}>
      <h3>{place === 'home' ? '홈페이지 사진' : '인스타그램 카드'} <label className="btn btn-outline btn-sm st-pick"><ImagePlus size={13} /> {files ? '더 넣기' : old.length ? '새로 고르기' : '사진 넣기'}<input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; add(f) }} /></label></h3>
      <p className="rv-sub">{place === 'home' ? '첫 사진이 대표 이미지입니다. 공식 이미지나 허락받은 사진만 넣어 주세요.' : '지금 인스타그램에 올라가는 노란 카드 디자인으로 만든 완성본을 순서대로 넣습니다.'}</p>
      {files ? <ol className="iva-pics">{files.map((f, i) => (
        <li key={`${f.name}-${f.lastModified}-${i}`}><LocalPic file={f} /><span className="iva-picbar">
          <button type="button" className="icon-btn" aria-label={`${i + 1}번째 사진 앞으로`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronLeft size={14} /></button><span>{i + 1}</span>
          <button type="button" className="icon-btn" aria-label={`${i + 1}번째 사진 뒤로`} disabled={i === files.length - 1} onClick={() => move(i, 1)}><ChevronRight size={14} /></button>
          <button type="button" className="icon-btn" aria-label={`${i + 1}번째 사진 빼기`} onClick={() => onChange(files.filter((_, n) => n !== i))}><X size={14} /></button>
        </span></li>
      ))}</ol> : old.length ? <ol className="iva-pics">{old.map((f, i) => <li key={f.id}><OldPic file={f} /><span className="iva-picbar"><span>{i + 1}</span></span></li>)}</ol> : null}
      {files && <p className="rv-sub">고른 사진은 배포로 보낼 때 저장됩니다.</p>}
    </section>
  )
}
function LocalPic({ file }: { file: File }) {
  const [src, setSrc] = useState('')
  useEffect(() => { const u = URL.createObjectURL(file); setSrc(u); return () => URL.revokeObjectURL(u) }, [file])
  return src ? <img src={src} alt={file.name} /> : <span />
}
function OldPic({ file }: { file: ReviewFile }) {
  const { api } = useApp()
  const src = useAsync(() => (file.path ? api.reviewFileUrl(file) : Promise.resolve('')), [api, file.id], '').data
  return src ? <img src={src} alt={file.name} loading="lazy" /> : <span />
}

function Preview({ doc, files, review }: { doc: ArticleDoc; files: File[] | null; review: Review | null }) {
  const html = useMemo(() => articleHtml(doc), [doc])
  const old = review ? filesOf(review, review.version) : []
  return (
    <article className="iva-view">
      <p className="rv-sub">글의 순서와 내용을 보는 화면입니다. 글꼴과 간격은 홈페이지 디자인을 따릅니다.</p>
      <h1>{doc.title || '제목 없음'}</h1>
      {(files?.length || old.length) ? <div className="iva-pics">{files ? files.map((f, i) => <LocalPic key={i} file={f} />) : old.map(f => <OldPic key={f.id} file={f} />)}</div> : null}
      {/* articleHtml 은 글을 모두 이스케이프한 뒤 정해진 태그만 붙임 */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  )
}

/** 브랜드가 인터뷰지와 메일로 보낸 자료 */
function Received({ iv }: { iv: SalesInterview }) {
  const { api } = useApp()
  const files = useAsync(() => (iv.mail_threads.length ? api.listMailFilesByThreads(iv.mail_threads) : Promise.resolve([])), [api, iv.id], [] as Pick<MailFile, 'id' | 'name' | 'drive_url'>[]).data
  return (
    <section>
      <h3>받은 자료</h3>
      <p className="rv-sub">이미지 사용: {iv.image_use?.trim() || '미확인. 게시 전에 확인해 주세요.'}</p>
      {iv.note && <p className="rv-sub">비고: {iv.note}</p>}
      <ul className="iva-dots">{files.map(f => f.drive_url && <li key={f.id}><a href={f.drive_url} target="_blank" rel="noreferrer">{f.name}</a></li>)}{iv.mail_threads.slice(0, 6).map((t, i) => <li key={t}><a href={inquiryMailUrl(t)} target="_blank" rel="noreferrer">메일 대화 {i + 1}</a></li>)}</ul>
      <InterviewFiles interviewId={iv.id} />
      {iv.content_id && <Link className="btn btn-outline btn-sm" to={`/review?m=text&item=${iv.content_id}`}>예전 초안 열기</Link>}
    </section>
  )
}

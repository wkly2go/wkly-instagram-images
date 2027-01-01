// 제작실 › 뉴스레터 '더위클리 레터' (2026-12-25 대표 '인트라넷에 뉴스레터 제작도 넣고' · '주간 뉴스레터니깐 주간 새소식만 담아')
//  - 보내는 날은 늘 월요일 오전 10시(2026-12-31 대표 규칙) → 날짜를 고르면 그 뒤 첫 월요일로 맞춘다.
//  - 고른 날의 앞 이레 동안 홈페이지에 새로 올라온 글로 칸이 채워진다. 사람은 제목을 쓰고 문장을 다듬는다.
//  - 검수는 검수함 그대로. 발송은 관리자가 배포 화면에서 '확인하고 월요일 10시에 보내기'를 누른 호만(LetterFrame.tsx LetterPost). AI 호출 없음.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, Copy, Plus, RefreshCw, Send, TriangleAlert, X } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { copyText } from '../../lib/board'
import { uploadProblem, type Review } from '../../lib/contentReview'
import { mdWithDay, todayKst } from '../../lib/interviews'
import { useRouter } from '../../lib/router'
import { CHANNELS, CORNERS, cornerFrom, emptyLetter, fill, fits, letterIssues, letterText, LISTS, md, mondayFrom, rangeOf, retell, SEND_AT, sourceName, talkFrom, type LetterDoc, type LetterLine, type LetterWeek, type ListKey, type WeekPost } from '../../lib/studio/letter'
import type { LetterHead, LetterRow } from '../../lib/studio/letterApi'
import { ask } from '../Ask'
import { Badge, Button, Empty, ViewTabs } from '../ui'
import { LetterFrame } from './LetterFrame'
import { letterCover } from './letterCover'
import { stateOf } from './StudioMake'
import './Interview.css'
import './Letter.css'

const BACK = '/review?m=letter'
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

export function LetterDesk({ reviews }: { reviews: Review[] }) {
  const { query } = useRouter()
  const id = query.get('letter') ?? ''
  return isDay(id) ? <Open key={id} id={id} reviews={reviews} /> : <List reviews={reviews} />
}

function List({ reviews }: { reviews: Review[] }) {
  const { api, version } = useApp()
  const { navigate } = useRouter()
  const { data, loading, error, reload } = useAsync(() => api.listLetters(), [api, version], [] as LetterHead[])
  const [day, setDay] = useState(() => mondayFrom(todayKst()))
  const range = isDay(day) ? rangeOf(day) : null, had = data.some(l => l.id === day)
  return (
    <section className="iva ltr">
      <div className="ltr-new">
        <label>보내는 날<input className="input" type="date" value={day} min="2027-01-04" step={7} onChange={e => setDay(isDay(e.target.value) ? mondayFrom(e.target.value) : e.target.value)} /></label>
        <Button kind="primary" disabled={!range || loading} onClick={() => navigate(`${BACK}&letter=${day}`)}>{had ? '이어서 쓰기' : <><Plus size={14} /> 이번 호 만들기</>}</Button>
        {range && <p className="rv-sub">{md(range.from)}~{md(range.to)}에 홈페이지에 새로 올라온 글로 채웁니다. 레터는 매주 {SEND_AT}에 보내고, 그날 이미 끝난 팝업은 저절로 빠집니다. 관리자가 배포 화면에서 확인한 호만 나갑니다.</p>}
      </div>
      <h2>만든 뉴스레터</h2>
      {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
        : data.length ? <ul className="iva-list ltr-list">{data.map(l => { const s = stateOf(l, reviews); return (
          <li key={l.id}><button type="button" className="rv-row" onClick={() => navigate(`${BACK}&letter=${l.id}`)}>
            <span className="iva-name"><b>{l.subject || '제목 없음'}</b></span><span className="iva-when"><span>{mdWithDay(l.id)} 발행</span></span><span className="iva-places"><Badge tone={s.tone}>{s.text}</Badge></span><ChevronRight size={16} aria-hidden="true" />
          </button></li>) })}</ul>
        : <Empty>{loading ? '불러오는 중' : '아직 만든 뉴스레터가 없습니다.'}</Empty>}
      <Readers />
    </section>
  )
}

/** 구독 신청이 어디서 왔는지, 채널마다 넣을 주소와 글 */
function Readers() {
  const { api, version, toast } = useApp()
  const range = rangeOf(todayKst())
  const { data, loading, error } = useAsync(() => api.letterWeek(range.from, range.to), [api, version, range.from], null as LetterWeek | null)
  const copy = (what: string, v: string) => void copyText(v).then(ok => toast(ok ? `${what} 복사했습니다.` : '복사하지 못했습니다. 글을 직접 선택해 주세요.'))
  return <>
    <h2>구독자가 신청한 자리</h2>
    {error ? <p className="rv-sub">{error}</p> : data?.sources.length ? <table className="ltr-table"><thead><tr><th>자리</th><th>구독자</th><th>광고 동의</th><th>최근 7일</th></tr></thead><tbody>{data.sources.map(s => <tr key={s.source}><td>{sourceName(s.source)}</td><td>{s.n}</td><td>{s.ok}</td><td>{s.week}</td></tr>)}</tbody></table> : <Empty>{loading ? '불러오는 중' : '구독자가 없습니다.'}</Empty>}
    <p className="rv-sub">뉴스레터에는 광고가 들어 있어 광고 메일까지 동의한 구독자에게만 보냅니다.</p>
    <h2>채널에 넣을 주소와 글</h2>
    <ul className="ltr-chan">{CHANNELS.map(c => <li key={c.key}><b>{c.name}</b><span className="rv-sub">{c.where}</span><p>{c.text}</p><span className="iva-btns"><Button kind="outline" size="sm" onClick={() => copy(`${c.name} 주소를`, c.url)}><Copy size={13} /> 주소 복사</Button><Button kind="outline" size="sm" onClick={() => copy('글을', c.text)}><Copy size={13} /> 글 복사</Button></span></li>)}</ul>
  </>
}

function Open({ id, reviews }: { id: string; reviews: Review[] }) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const [round, setRound] = useState(0)
  const [got, setGot] = useState<{ row: LetterRow | null; round: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    api.letter(id).then(row => {
      if (!live) return
      // 새 호는 월요일에만. 전에 만든 다른 요일의 호는 그대로 연다
      if (!row && mondayFrom(id) !== id) navigate(`${BACK}&letter=${mondayFrom(id)}`)
      else setGot({ row, round })
    }).catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, id, round, navigate])
  if (error) return <Empty>{error} <Button kind="outline" size="sm" onClick={() => navigate(BACK)}>목록으로</Button></Empty>
  if (got?.round !== round) return <Empty>불러오는 중</Empty>
  return <Editor key={round} id={id} row={got.row} reviews={reviews} onReload={() => setRound(round + 1)} />
}

type Saved = '저장됨' | '저장 중' | '저장 전' | '겹침' | '실패' | '시작 전'
type Tab = 'write' | 'pc' | 'phone'

function Editor({ id, row, reviews, onReload }: { id: string; row: LetterRow | null; reviews: Review[]; onReload: () => void }) {
  const { api, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [tab, setTab] = useState<Tab>('write')
  const [doc, setDocState] = useState<LetterDoc>(() => row?.doc ?? emptyLetter(id))
  const [saved, setSaved] = useState<Saved>(row ? '저장됨' : '시작 전')
  const [work, setWork] = useState<string | null>(null)
  const [week, setWeek] = useState<LetterWeek | null>(null)
  const [weekError, setWeekError] = useState<string | null>(null)
  const review = reviews.find(r => r.id === row?.review_id && r.status !== '내림') ?? null
  const locked = review?.status === '승인' || review?.status === '게시함'

  // ── 저절로 저장 (인터뷰 기사와 같은 방식: 겹치면 덮지 않고 멈춤)
  const now = useRef({ doc, revision: row?.revision ?? 0 })
  const dirty = useRef(false), stuck = useRef(false), going = useRef<Promise<boolean> | null>(null), timer = useRef(0)
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    going.current ??= (async () => {
      await Promise.resolve()
      try {
        while (dirty.current && !stuck.current) {
          dirty.current = false
          setSaved('저장 중')
          now.current.revision = await api.saveLetter(id, now.current.revision, now.current.doc)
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
  }, [api, id, toast])
  const setDoc = useCallback((fn: (d: LetterDoc) => LetterDoc) => {
    now.current.doc = fn(now.current.doc); setDocState(now.current.doc)
    dirty.current = true
    if (!stuck.current) setSaved('저장 전')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 1000)
  }, [flush])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { void flush(); e.preventDefault() } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [flush])
  useEffect(() => () => { if (dirty.current) void flush() }, [flush])

  // ── 그 주에 새로 올라온 글. 처음 여는 호는 바로 채운다
  const { from, to } = doc, fresh = !row
  const load = useCallback(async (apply: boolean) => {
    setWeekError(null)
    try { const w = await api.letterWeek(from, to); setWeek(w); if (apply) setDoc(d => fill(d, w)); return true }
    catch (e) { setWeekError(friendlyError(e)); return false }
  }, [api, from, to, setDoc])
  useEffect(() => { void load(fresh) }, [load, fresh])
  const refill = async () => { setWork('새 글을 찾는 중'); const ok = await load(true); setWork(null); if (ok) toast('새로 올라온 글을 더했습니다. 고친 글은 그대로입니다.') }

  const send = async () => {
    const bad = letterIssues(now.current.doc).find(x => x.block)
    if (bad) { toast(bad.text); return }
    setWork('저장하는 중')
    try {
      if (!now.current.revision) dirty.current = true
      if (!(await flush())) return
      const d = now.current.doc, title = `더위클리 레터 ${id.replaceAll('-', '.')}`
      const files = [await letterCover(d, id)], problem = uploadProblem(title, files)
      if (problem) { toast(problem); return }
      const rid = review?.id ?? crypto.randomUUID()
      await api.submitReview({ id: rid, version: (review?.version ?? 0) + 1, title, kind: '뉴스레터', caption: letterText(d), files }, () => setWork('올리는 중'))
      await api.linkLetter(id, rid, d).catch(() => new Promise(ok => window.setTimeout(ok, 1500)).then(() => api.linkLetter(id, rid, d)))
      bump()
      toast('배포로 보냈습니다.')
      onReload()
    } catch (e) { toast(friendlyError(e)) } finally { setWork(null) }
  }

  const found = useMemo(() => letterIssues(doc), [doc])
  const state = stateOf({ review_id: review?.id ?? null }, reviews)
  const moved = review?.status === '검수 대기' && !!row?.sent_doc && letterText(row.sent_doc) !== letterText(doc)
  const asked = review?.status === '수정 요청' ? [...review.notes].reverse().find(n => n.kind === '수정 요청')?.body : undefined
  return (
    <div className="iva-edit ltr">
      <header className="st-ehead">
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => navigate(BACK)}><ArrowLeft size={18} /></button>
        <h2>더위클리 레터</h2>
        <span className="rv-sub st-saved">{mdWithDay(id)}{mondayFrom(id) === id ? ' 오전 10시 발송' : ' 발행'}</span>
        <span className="rv-sub st-saved iva-state" role="status">{work ?? (saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved)}</span>
      </header>
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 고쳤습니다. 지금 화면의 글을 따로 복사해 둔 뒤 새로 불러와 주세요. <Button kind="outline" size="sm" onClick={onReload}>새로 불러오기</Button></p>}
      <ViewTabs label="뉴스레터 쓰기" active={tab} onPick={setTab} items={[{ key: 'write' as Tab, label: '쓰기' }, { key: 'pc' as Tab, label: '미리 보기 (PC)' }, { key: 'phone' as Tab, label: '미리 보기 (휴대폰)' }]} />
      <div className="iva-cols">
        {tab === 'write'
          ? <fieldset className="iva-form" disabled={locked || !!work}><Form doc={doc} posts={week?.posts ?? []} setDoc={setDoc} /></fieldset>
          : <LetterFrame doc={doc} issue={id} phone={tab === 'phone'} />}
        <aside className="iva-side">
          <section>
            <h3>검수 <Badge tone={state.tone}>{state.text}</Badge></h3>
            {asked && <p className="rv-asked"><b>수정 요청</b> {asked}</p>}
            {locked && <p className="rv-sub">승인된 글이라 고칠 수 없습니다. 고치려면 배포 화면에서 수정 요청을 해 주세요.</p>}
            {moved && <p className="rv-sub">배포로 보낸 뒤 고친 내용이 있습니다. 다시 보내야 반영됩니다.</p>}
            <div className="iva-btns">
              {!locked && <Button kind="primary" disabled={!!work || saved === '겹침'} onClick={() => void send()}><Send size={14} /> {review ? '고친 버전 보내기' : '배포로 보내기'}</Button>}
              {review && <Button kind="outline" onClick={() => navigate(`/review?id=${review.id}`)}>배포 화면 보기</Button>}
            </div>
          </section>
          {!locked && <section>
            <h3>새로 올라온 글</h3>
            {weekError ? <p className="rv-sub" role="alert">{weekError}</p> : week ? <Counts week={week} doc={doc} /> : <p className="rv-sub">불러오는 중</p>}
            <div className="iva-btns"><Button kind="outline" size="sm" disabled={!!work} onClick={() => void refill()}><RefreshCw size={13} /> 새 글 더하기</Button></div>
          </section>}
          {!locked && <section>
            <h3>보내기 전 확인</h3>
            {found.length ? <ul className="iva-issues">{found.map(x => <li key={x.text} className={x.block ? 'block' : undefined}><TriangleAlert size={14} aria-hidden="true" /><span>{x.text}</span></li>)}</ul> : <p className="rv-sub">걸리는 것이 없습니다.</p>}
          </section>}
        </aside>
      </div>
    </div>
  )
}

function Counts({ week, doc }: { week: LetterWeek; doc: LetterDoc }) {
  const n = (k: WeekPost['kind']) => week.posts.filter(p => p.kind === k).length
  const all: [string, number][] = [['인터뷰', n('interview')], ['팝업 아이템', n('item')], ['트렌드', n('trend')], ['대관 공간', n('space')], ['작업 사례 · 크루', n('portfolio')], ['열고 닫는 팝업', week.popups.length]]
  return <><p className="rv-sub">{md(doc.from)}~{md(doc.to)}, 홈페이지 기준</p><ul className="ltr-counts">{all.map(([name, c]) => <li key={name}><span>{name}</span><b>{c}</b></li>)}</ul><p className="rv-sub">광고 메일까지 동의한 구독자 {week.readers}명</p></>
}

function Form({ doc, posts, setDoc: write }: { doc: LetterDoc; posts: WeekPost[]; setDoc: (fn: (d: LetterDoc) => LetterDoc) => void }) {
  // 고른 글이 바뀌면 손대지 않은 제목 · 미리보기 · 여는 글이 따라 바뀐다
  const setDoc = (fn: (d: LetterDoc) => LetterDoc) => write(d => retell(d, fn(d)))
  const put = (k: 'subject' | 'preview' | 'lead' | 'heroCap' | 'hero') => (v: string) => setDoc(d => ({ ...d, [k]: v }))
  const corner = (i: number, v: Partial<LetterDoc['corners'][number]>) => setDoc(d => ({ ...d, corners: d.corners.map((c, n) => n === i ? { ...c, ...v } : c) }))
  const talk = (v: Partial<LetterDoc['talk']>) => setDoc(d => ({ ...d, talk: { ...d.talk, ...v } }))
  const line = (k: ListKey, i: number, v: Partial<LetterLine> | null) => setDoc(d => ({ ...d, lists: { ...d.lists, [k]: v ? d.lists[k].map((l, n) => n === i ? { ...l, ...v } : l) : d.lists[k].filter((_, n) => n !== i) } }))
  const pick = async (i: number, idx: string) => {
    const c = doc.corners[i], p = posts.find(x => x.idx === idx)
    if (!p || ((c.title.trim() || c.tips.trim()) && !(await ask(`'${c.key}'에 쓴 글을 지우고 고른 글로 바꿀까요?`)))) return
    corner(i, cornerFrom(c.key, p, posts))
  }
  const pickTalk = async (idx: string) => {
    const p = posts.find(x => x.idx === idx)
    if (!p || (doc.talk.qa.some(x => x.a.trim()) && !(await ask('쓴 문답을 지우고 고른 인터뷰로 바꿀까요?')))) return
    setDoc(d => ({ ...d, talk: talkFrom(p, d.corners.find(c => c.idx === p.idx)?.title), lists: { ...d.lists, interview: d.lists.interview.map(l => l.idx === idx ? { ...l, on: false } : l) } }))
  }
  return <>
    <section>
      <h3>제목과 여는 글</h3>
      <label>메일 제목<input className="input" maxLength={80} value={doc.subject} onChange={e => put('subject')(e.target.value)} /><span className="rv-sub">앞에 (광고) 표시가 저절로 붙습니다.</span></label>
      <label>미리보기 글<input className="input" maxLength={120} value={doc.preview} placeholder="받은 편지함에서 제목 옆에 보이는 글" onChange={e => put('preview')(e.target.value)} /></label>
      <label>여는 글<textarea className="input" rows={3} maxLength={1000} value={doc.lead} placeholder="이번 주에 새로 올라온 것을 두세 문장으로" onChange={e => put('lead')(e.target.value)} /></label>
      <Photo label="맨 위 사진" value={doc.hero} posts={posts} onPick={p => setDoc(d => ({ ...d, hero: p?.photo ?? '', heroCap: p ? p.title : '' }))} />
      <label>맨 위 사진 설명<input className="input" maxLength={120} value={doc.heroCap} onChange={e => put('heroCap')(e.target.value)} /></label>
    </section>
    {doc.corners.map((c, i) => {
      const good = fits(c.key, posts), rest = posts.filter(p => p.kind !== 'space' && !good.includes(p))
      return <section key={c.key}>
        <h3>{CORNERS[i]} {c.date && <span className="rv-sub">{md(c.date)}</span>}</h3>
        <label>이번 주 새 글에서 고르기<select className="select" value={posts.some(p => p.idx === c.idx) ? c.idx : ''} onChange={e => void pick(i, e.target.value)}>
          <option value="">{c.idx ? '지금 글 그대로' : '고르기'}</option>
          {good.length > 0 && <optgroup label={`${c.key}에 어울리는 글`}>{good.map(p => <option key={p.idx} value={p.idx}>{md(p.at)} {p.title}{p.kind === 'item' && p.category ? ` · ${p.category}` : ''}</option>)}</optgroup>}
          {rest.length > 0 && <optgroup label="다른 새 글">{rest.map(p => <option key={p.idx} value={p.idx}>{md(p.at)} {p.title}{p.kind === 'item' && p.category ? ` · ${p.category}` : ''}</option>)}</optgroup>}
        </select></label>
        <label>제목<input className="input" maxLength={80} value={c.title} placeholder="무엇을 어떻게 했는지 한 줄로" onChange={e => corner(i, { title: e.target.value })} /></label>
        <label>글<textarea className="input" rows={4} maxLength={2000} value={c.body} onChange={e => corner(i, { body: e.target.value })} /></label>
        <label>준비할 때<textarea className="input" rows={3} maxLength={800} value={c.tips} placeholder="한 줄에 하나씩. 비우면 싣지 않습니다" onChange={e => corner(i, { tips: e.target.value })} /></label>
        <Photo label="사진" value={c.photo} posts={posts} onPick={p => corner(i, { photo: p?.photo ?? '', cap: p ? p.title : '' })} />
        <label>사진 설명<input className="input" maxLength={120} value={c.cap} onChange={e => corner(i, { cap: e.target.value })} /></label>
      </section>
    })}
    <section>
      <h3>이번 주 인터뷰 {doc.talk.date && <span className="rv-sub">{md(doc.talk.date)}</span>}</h3>
      <label>크게 실을 인터뷰<select className="select" value={posts.some(p => p.idx === doc.talk.idx) ? doc.talk.idx : ''} onChange={e => void pickTalk(e.target.value)}><option value="">{doc.talk.idx ? '지금 인터뷰 그대로' : '고르기'}</option>{posts.filter(p => p.kind === 'interview').map(p => <option key={p.idx} value={p.idx}>{md(p.at)} {p.title}</option>)}</select></label>
      <label>담당자의 한 마디<textarea className="input" rows={2} maxLength={300} value={doc.talk.quote} placeholder="기사에 있는 말 그대로" onChange={e => talk({ quote: e.target.value })} /></label>
      <label>누구의 인터뷰인지<input className="input" maxLength={120} value={doc.talk.brand} onChange={e => talk({ brand: e.target.value })} /></label>
      {doc.talk.url && <a className="btn btn-outline btn-sm" href={doc.talk.url} target="_blank" rel="noreferrer">홈페이지 기사 열기</a>}
      {doc.talk.qa.map((x, i) => <div key={i} className="iva-qa">
        <div className="iva-q"><label>질문<input className="input" maxLength={200} value={x.q} onChange={e => talk({ qa: doc.talk.qa.map((y, n) => n === i ? { ...y, q: e.target.value } : y) })} /></label><button type="button" className="icon-btn" aria-label="이 질문 빼기" onClick={() => talk({ qa: doc.talk.qa.filter((_, n) => n !== i) })}><X size={16} /></button></div>
        <label>답변<textarea className="input" rows={3} maxLength={1500} value={x.a} placeholder="예산과 향후 계획 답은 싣지 않습니다" onChange={e => talk({ qa: doc.talk.qa.map((y, n) => n === i ? { ...y, a: e.target.value } : y) })} /></label>
      </div>)}
      {doc.talk.qa.length < 4 && <Button kind="outline" size="sm" onClick={() => talk({ qa: [...doc.talk.qa, { q: '', a: '' }] })}><Plus size={13} /> 질문 더하기</Button>}
      <Lines name="함께 소개할 인터뷰" rows={doc.lists.interview} onLine={(i, v) => line('interview', i, v)} />
    </section>
    <section>
      <h3>곧 열고 닫는 팝업</h3>
      <Picks rows={doc.popups} none="이번 주에 열거나 닫는 팝업이 없습니다." render={(p, i) => <div className="ltr-row" key={p.idx}>
        <label className="ltr-on"><input type="checkbox" checked={p.on} onChange={e => setDoc(d => ({ ...d, popups: d.popups.map((x, n) => n === i ? { ...x, on: e.target.checked } : x) }))} /><span>{p.tag} {p.title}</span></label>
        {p.on ? <div className="iva-two"><label>기간<input className="input" maxLength={60} value={p.when} onChange={e => setDoc(d => ({ ...d, popups: d.popups.map((x, n) => n === i ? { ...x, when: e.target.value } : x) }))} /></label><label>장소<input className="input" maxLength={100} value={p.place} onChange={e => setDoc(d => ({ ...d, popups: d.popups.map((x, n) => n === i ? { ...x, place: e.target.value } : x) }))} /></label></div> : <span className="rv-sub">{p.when} {p.place}</span>}
      </div>} />
    </section>
    {LISTS.map(l => <section key={l.key}>
      <h3>{l.name}</h3>
      {l.key === 'data' ? <>
        <p className="rv-sub">이번 주에 새로 나온 시장조사 리포트, 기획서, 대관 자료만 적습니다. 없으면 이 칸은 메일에 나오지 않습니다.</p>
        {doc.lists.data.map((x, i) => <div key={i} className="iva-qa">
          <div className="iva-q"><label>자료 이름<input className="input" maxLength={80} value={x.title} onChange={e => line('data', i, { title: e.target.value })} /></label><button type="button" className="icon-btn" aria-label="이 자료 빼기" onClick={() => line('data', i, null)}><X size={16} /></button></div>
          <label>한 줄 설명<input className="input" maxLength={200} value={x.line} onChange={e => line('data', i, { line: e.target.value })} /></label>
          <label>주소<input className="input" type="url" value={x.url} placeholder="https://" onChange={e => line('data', i, { url: e.target.value.trim() })} /></label>
        </div>)}
        <Button kind="outline" size="sm" onClick={() => setDoc(d => ({ ...d, lists: { ...d.lists, data: [...d.lists.data, { idx: '', on: true, date: '', title: '', line: '', url: '', photo: '' }] } }))}><Plus size={13} /> 자료 더하기</Button>
      </> : <Lines rows={doc.lists[l.key]} onLine={(i, v) => line(l.key, i, v)} />}
    </section>)}
  </>
}

/** 고른 것은 바로, 고르지 않은 것은 접어서 */
function Picks<T extends { on: boolean }>({ rows, none, render }: { rows: T[]; none: string; render: (row: T, i: number) => React.ReactNode }) {
  const at = rows.map((r, i) => ({ r, i })), off = at.filter(x => !x.r.on)
  if (!rows.length) return <p className="rv-sub">{none}</p>
  return <div className="ltr-picks">{at.filter(x => x.r.on).map(x => render(x.r, x.i))}{off.length > 0 && <details><summary>싣지 않은 것 {off.length}개</summary><div className="ltr-picks">{off.map(x => render(x.r, x.i))}</div></details>}</div>
}
function Lines({ name, rows, onLine }: { name?: string; rows: LetterLine[]; onLine: (i: number, v: Partial<LetterLine>) => void }) {
  return <>{name && rows.length > 0 && <b className="ltr-name">{name}</b>}<Picks rows={rows} none={name ? '함께 소개할 새 글이 없습니다.' : '이번 주에 새로 올라온 것이 없어 메일에 나오지 않습니다.'} render={(l, i) => <div className="ltr-row" key={l.idx}>
    <label className="ltr-on"><input type="checkbox" checked={l.on} onChange={e => onLine(i, { on: e.target.checked })} /><span>{md(l.date)} {l.title}</span></label>
    {l.on && <><label>제목<input className="input" maxLength={80} value={l.title} onChange={e => onLine(i, { title: e.target.value })} /></label><label>한 줄 설명<textarea className="input" rows={1} maxLength={200} value={l.line} placeholder="비우면 제목만 나옵니다" onChange={e => onLine(i, { line: e.target.value })} /></label></>}
  </div>} /></>
}
function Photo({ label, value, posts, onPick }: { label: string; value: string; posts: WeekPost[]; onPick: (p: WeekPost | null) => void }) {
  const list = posts.filter(p => p.photo)
  return <div className="ltr-photo">{value ? <img src={value} alt="" loading="lazy" /> : <span className="rv-sub">사진 없음</span>}
    <label>{label}<select className="select" value={list.find(p => p.photo === value)?.idx ?? (value ? 'now' : '')} onChange={e => { if (e.target.value !== 'now') onPick(list.find(p => p.idx === e.target.value) ?? null) }}><option value="">사진 없음</option>{value && !list.some(p => p.photo === value) && <option value="now">지금 사진</option>}{list.map(p => <option key={p.idx} value={p.idx}>{md(p.at)} {p.title}{p.category ? ` · ${p.category}` : ''}</option>)}</select></label></div>
}

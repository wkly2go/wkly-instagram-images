// 홈페이지 색인 (2026-12-25 대표 '인트라넷에서 색인작업까지 모두 완료할 수 있도록 만들오' · '이건 어떻게 사용하는 거야? 의미없이 공간 낭비하지마')
//  펼쳐 두는 것은 오늘 누를 것(다섯 건까지)과 막힌 글뿐. 나머지는 한 줄 숫자와 접힌 '글 찾아보기'에 — 할 일이 없는 글을 다시 펼쳐 두지 말 것
//  새 글 찾기 · 빙과 네이버에 알리기 · 구글 결과 확인은 서버가 매시간 한다. 구글의 개별 요청만 사람이 누른다. 네이버는 알리지 못했을 때만 남는다
//  IndexLine 은 게시물 자리에 한 줄로 — 화면을 옮길 때 이 두 부품을 그대로 옮기면 된다
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Copy, ExternalLink, RefreshCw } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { dateTimeLabel, shortDate, toDateKey, todayKey } from '../lib/date'
import { askToday, bingSay, googleSay, groupPages, indexCounts, KIND, LANG, naverAt, naverSay, pageTitle, pick, toAsk, type AskEngine, type IndexFilter, type IndexInfo, type IndexKind, type IndexPage } from '../lib/searchIndex'
import { Button, Empty } from './ui'
import './SearchIndex.css'

const NAVER = 'https://searchadvisor.naver.com/console/board', GOOGLE = 'https://search.google.com/search-console'
const num = (n: number) => n.toLocaleString('ko-KR')
const day = (t: string | null) => (t ? shortDate(toDateKey(t)) : '')
const STATES: [IndexFilter, string][] = [['all', '구글 상태 모두'], ['indexed', '검색에 나옴'], ['waiting', '아직 안 읽음'], ['skipped', '읽고 넣지 않음'], ['problem', '막힘']]
const FIRST = 5, PAGE = 20

function useIndexActions(reload: () => void) {
  const { api, toast } = useApp()
  const [busy, setBusy] = useState('')
  const run = async (key: string, work: () => Promise<string>) => {
    setBusy(key)
    try { toast(await work()); reload() } catch (e) { toast(friendlyError(e)) } finally { setBusy('') }
  }
  return {
    busy,
    resend: (p: IndexPage) => run(p.url, async () => { const e = await api.checkIndexPage(p.url, true); return e.length ? e.join(' ') : '빙과 네이버에 다시 보냈습니다.' }),
    asked: (p: IndexPage, engine: AskEngine, done = true) => run(p.url, async () => { await api.markIndexAsked(p.url, engine, done); return done ? '요청한 것으로 적었습니다.' : '되돌렸습니다.' }),
    copy: async (p: IndexPage) => { try { await navigator.clipboard.writeText(p.url); toast('주소를 복사했습니다. 열린 화면에 붙여 넣으세요.') } catch { toast('복사하지 못했습니다. 표의 글 제목을 열어 주소를 복사해 주세요.') } },
  }
}
type Act = ReturnType<typeof useIndexActions>

export function SearchIndex() {
  const { api, version } = useApp()
  const list = useAsync(() => api.listIndexPages(), [api, version], [] as IndexPage[])
  const info = useAsync(() => api.indexInfo(), [api, version], null as IndexInfo | null)
  const act = useIndexActions(list.reload)
  const pages = list.data, n = useMemo(() => indexCounts(pages), [pages]), today = useMemo(() => askToday(pages, todayKey(), toDateKey), [pages])
  const blocked = pages.filter(p => p.google_state === 'problem'), naver = info.data && !info.data.naver?.ok ? toAsk(pages, 'naver') : []
  const errors = [info.data?.home?.error, info.data?.google?.error, info.data?.bing?.error, info.data?.naver?.error].filter(Boolean)
  return (
    <section className="si" aria-label="홈페이지 색인">
      <header><h2>홈페이지 색인</h2><span className="si-sub">{info.data ? `매시간 자동 · ${dateTimeLabel(info.data.ran_at)} 확인` : '매시간 자동'}</span></header>
      {list.error && !list.loading ? <p role="alert">색인 목록을 불러오지 못했습니다. <Button kind="outline" size="sm" onClick={list.reload}>다시 불러오기</Button></p>
        : !pages.length ? <Empty>{list.loading ? '불러오는 중' : '아직 확인한 글이 없습니다. 다음 매시 41분에 채워집니다.'}</Empty> : <>
        <p className="si-sum"><span>구글 검색에 나옴 <b>{num(n.indexed)}</b> / 확인한 {num(n.checked)}건</span><span>빙이 읽어 감 <b>{num(n.bingRead)}</b></span><span>네이버에 알림 <b>{num(n.naverSent)}</b></span></p>
        {errors.length > 0 && <ul className="si-err" role="alert">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
        <Ask engine="google" pages={today.list} done={today.done} act={act} />
        {naver.length > 0 && <Ask engine="naver" pages={naver} act={act} />}
        {blocked.length > 0 && <div className="si-ask">
          <h3>검색이 막힌 글 <span className="si-sub">{num(blocked.length)}건 · 일부러 막은 글이면 그대로 두세요</span></h3>
          <ul>{blocked.slice(0, FIRST).map(p => <li key={p.url}><Name p={p} /><span className="bad">{googleSay(p)}</span></li>)}</ul>
          {blocked.length > FIRST && <p className="si-sub">나머지 {num(blocked.length - FIRST)}건은 아래 ‘글 찾아보기’에서 ‘막힘’으로 고르세요.</p>}
        </div>}
        <Finder pages={pages} act={act} />
      </>}
    </section>
  )
}

const Meta = ({ p }: { p: IndexPage }) => <span className="si-sub">{[p.kind !== 'page' && KIND[p.kind], LANG[p.lang], day(p.published_at)].filter(Boolean).map(t => <span key={String(t)}>{t}</span>)}</span>
const Name = ({ p }: { p: IndexPage }) => <span className="si-name"><a href={p.url} target="_blank" rel="noreferrer">{pageTitle(p)}</a><Meta p={p} /></span>

function Ask({ engine, pages, done = 0, act }: { engine: AskEngine; pages: IndexPage[]; done?: number; act: Act }) {
  const [more, setMore] = useState(FIRST), google = engine === 'google'
  return (
    <div className="si-ask">
      <h3>{google ? '오늘 구글에서 누를 것' : '네이버에서 누를 것'} <span className="si-sub">{num(pages.length)}건{done > 0 && ` · 오늘 요청함 ${num(done)}건`}</span></h3>
      {pages.length === 0 ? <p className="si-sub">{done > 0 ? '오늘 몫은 끝났습니다.' : '없습니다. 새 글은 저절로 알립니다.'}</p> : <>
        <p className="si-sub">{google ? '‘구글 열기’ → 열린 화면에서 ‘색인 생성 요청’ → 돌아와 ‘요청함’. 급하지 않으면 건너뛰어도 구글이 차례로 읽어 갑니다.'
          : '저절로 알리지 못한 글입니다. 열린 화면에서 홈페이지를 고르고 요청 › 웹 페이지 수집에 주소를 붙여 넣으세요.'}</p>
        <ul>{pages.slice(0, more).map(p => (
          <li key={p.url}><Name p={p} />
            <span className="si-btns">
              {google ? <a className="btn btn-outline btn-sm" href={p.google_link ?? GOOGLE} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 구글 열기</a>
                : <a className="btn btn-outline btn-sm" href={NAVER} target="_blank" rel="noreferrer" onClick={() => void act.copy(p)}><Copy size={13} /> 주소 복사하고 열기</a>}
              <Button kind="outline" size="sm" disabled={act.busy === p.url} onClick={() => void act.asked(p, engine)}><Check size={13} /> 요청함</Button>
            </span></li>))}</ul>
      </>}
      {pages.length > more && <Button kind="ghost" size="sm" onClick={() => setMore(more + PAGE)}>{num(pages.length - more)}건 더 보기</Button>}
    </div>
  )
}

/** 접어 두는 전체 목록. 이름이 같은 글은 한 줄로 묶고 누르면 펼친다 */
function Finder({ pages, act }: { pages: IndexPage[]; act: Act }) {
  const [open, setOpen] = useState(false), [more, setMore] = useState(PAGE), [wide, setWide] = useState('')
  const [f, setF] = useState<{ state: IndexFilter; kind: IndexKind | ''; lang: string; text: string }>({ state: 'all', kind: '', lang: '', text: '' })
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setMore(PAGE) }
  const shown = useMemo(() => (open ? pick(pages, f) : []), [open, pages, f]), groups = useMemo(() => groupPages(shown), [shown])
  return <>
    <button type="button" className="si-open" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRight size={14} /> 글 찾아보기 <span className="si-sub">최근 45일 {num(pages.length)}건</span></button>
    {open && <>
      <div className="si-tools">
        <input type="search" value={f.text} placeholder="제목이나 주소로 찾기" aria-label="글 찾기" onChange={e => set({ text: e.target.value })} />
        <select aria-label="구글 상태" value={f.state} onChange={e => set({ state: e.target.value as IndexFilter })}>{STATES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <select aria-label="게시판" value={f.kind} onChange={e => set({ kind: e.target.value as IndexKind | '' })}><option value="">모든 게시판</option>{(Object.keys(KIND) as IndexKind[]).map(k => <option key={k} value={k}>{k === 'page' ? '첫 화면 · 모음' : KIND[k]}</option>)}</select>
        <select aria-label="언어" value={f.lang} onChange={e => set({ lang: e.target.value })}><option value="">모든 언어</option>{Object.entries(LANG).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      </div>
      {!groups.length ? <Empty>조건에 맞는 글이 없습니다.</Empty> : <div className="si-table" role="table" aria-label="글마다 색인 상태">
        <div className="si-row si-head" role="row">{['글', '구글', '빙', '네이버', ''].map((t, i) => <span key={i} role="columnheader">{t}</span>)}</div>
        {groups.slice(0, more).map(g => {
          if (g.length === 1) return <Row key={g[0].url} p={g[0]} act={act} />
          const key = `${g[0].kind} ${pageTitle(g[0])}`, on = wide === key, n = indexCounts(g), of = (x: number) => `${num(x)} / ${num(g.length)}`
          return <Fragment key={key}>
            <div className="si-row" role="row">
              <span role="cell" className="si-name"><button type="button" className="si-open" aria-expanded={on} onClick={() => setWide(on ? '' : key)}><ChevronRight size={14} /> {pageTitle(g[0])}</button><span className="si-sub">{g[0].kind !== 'page' && <span>{KIND[g[0].kind]}</span>}<span>{num(g.length)}건</span></span></span>
              <Cell name="구글">{n.problem ? <span className="bad">막힘 {num(n.problem)}</span> : `나옴 ${of(n.indexed)}`}</Cell>
              <Cell name="빙">{of(n.bingRead + n.bingSent)}</Cell>
              <Cell name="네이버">{of(g.filter(naverAt).length)}</Cell>
              <span role="cell" />
            </div>
            {on && g.map(p => <Row key={p.url} p={p} act={act} inner />)}
          </Fragment>
        })}
      </div>}
      {groups.length > more && <Button kind="outline" size="sm" onClick={() => setMore(more + PAGE)}>더 보기</Button>}
    </>}
  </>
}
const Cell = ({ name, children }: { name: string; children: ReactNode }) => <span role="cell"><span className="si-m">{name}</span><span className="si-v">{children}</span></span>

function Row({ p, act, inner = false }: { p: IndexPage; act: Act; inner?: boolean }) {
  const busy = act.busy === p.url
  return (
    <div className={`si-row${inner ? ' si-in' : ''}`} role="row">
      <span role="cell" className="si-name">{inner ? <a href={p.url} target="_blank" rel="noreferrer">{LANG[p.lang] ?? p.lang}{day(p.published_at) && ` · ${day(p.published_at)}`}</a> : <Name p={p} />}</span>
      <Cell name="구글"><span className={p.google_state === 'problem' ? 'bad' : p.google_state === 'indexed' ? 'on' : ''}>{googleSay(p)}</span>{p.google_asked_at && <span className="si-sub">요청함 {day(p.google_asked_at)} <Undo busy={busy} onClick={() => void act.asked(p, 'google', false)} /></span>}</Cell>
      <Cell name="빙">{bingSay(p)} {day(p.bing_crawled_at ?? p.bing_sent_at)}</Cell>
      <Cell name="네이버">{naverSay(p)} {day(naverAt(p))}{!p.naver_sent_at && p.naver_asked_at && <> <Undo busy={busy} onClick={() => void act.asked(p, 'naver', false)} /></>}</Cell>
      <span role="cell" className="si-btns"><Button kind="ghost" size="sm" disabled={busy} title="글을 고친 뒤에 누르면 빙과 네이버에 다시 알리고 구글 상태를 새로 확인합니다" onClick={() => void act.resend(p)}><RefreshCw size={13} /> {busy ? '보내는 중' : '다시 보내기'}</Button></span>
    </div>
  )
}
const Undo = ({ busy, onClick }: { busy: boolean; onClick: () => void }) => <button type="button" className="si-undo" disabled={busy} onClick={onClick}>되돌리기</button>

/** 게시물 자리에 보이는 한 줄. 아직 목록에 없으면(매시간 채움) 아무것도 보이지 않는다 */
export function IndexLine({ url }: { url: string }) {
  const { api, version } = useApp()
  const { data: p } = useAsync(() => api.indexPage(url), [api, version, url], null as IndexPage | null)
  if (!p) return null
  return <p className="si-line"><b>색인</b><span>구글 {googleSay(p)}</span><span>빙 {bingSay(p)}</span><span>네이버 {naverSay(p)} {day(naverAt(p))}</span>
    {p.google_state === 'waiting' && !p.google_asked_at && <a href={p.google_link ?? GOOGLE} target="_blank" rel="noreferrer">구글에서 요청하기</a>}</p>
}

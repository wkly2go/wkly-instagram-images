// 홈페이지 색인 (2026-12-25 대표 '인트라넷에서 색인작업까지 모두 완료할 수 있도록 만들오')
//  새 글 찾기 · 빙과 네이버에 알리기 · 구글 결과 확인은 서버가 매시간 한다. 구글의 개별 요청만 사람이 눌러야 해 '눌러야 할 것'에 남긴다. 네이버는 알리지 못했을 때만 남는다
//  IndexLine 은 게시물 자리에 한 줄로 — 화면을 옮길 때 이 두 부품을 그대로 옮기면 된다
import { useMemo, useState } from 'react'
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { dateTimeLabel, shortDate, toDateKey } from '../lib/date'
import { bingSay, googleSay, indexCounts, KIND, LANG, naverAt, naverSay, pageTitle, pick, toAsk, type AskEngine, type IndexFilter, type IndexInfo, type IndexKind, type IndexPage } from '../lib/searchIndex'
import { Button, Empty } from './ui'
import './SearchIndex.css'

const NAVER = 'https://searchadvisor.naver.com/console/board', GOOGLE = 'https://search.google.com/search-console'
const num = (n: number) => n.toLocaleString('ko-KR')
const day = (t: string | null) => (t ? shortDate(toDateKey(t)) : '')
const STATES: [IndexFilter, string][] = [['all', '구글 상태 모두'], ['indexed', '검색에 나옴'], ['waiting', '아직 안 읽음'], ['skipped', '읽고 넣지 않음'], ['problem', '막힘']]
const FIRST = 5, PAGE = 30

function useIndexActions(reload: () => void) {
  const { api, toast } = useApp()
  const [busy, setBusy] = useState('')
  const run = async (key: string, work: () => Promise<string>) => {
    setBusy(key)
    try { toast(await work()); reload() } catch (e) { toast(friendlyError(e)) } finally { setBusy('') }
  }
  return {
    busy,
    check: (p: IndexPage, send = false) => run(p.url, async () => { const e = await api.checkIndexPage(p.url, send); return e.length ? e.join(' ') : send ? '빙과 네이버에 다시 보냈습니다.' : '다시 확인했습니다.' }),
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
  const [f, setF] = useState<{ state: IndexFilter; kind: IndexKind | ''; lang: string; text: string }>({ state: 'all', kind: '', lang: '', text: '' })
  const [more, setMore] = useState(PAGE)
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setMore(PAGE) }
  const pages = list.data, n = useMemo(() => indexCounts(pages), [pages]), shown = useMemo(() => pick(pages, f), [pages, f])
  const map = info.data?.google?.maps?.filter(m => m.read_at).sort((a, b) => b.read_at!.localeCompare(a.read_at!))[0]
  const errors = [info.data?.home?.error, info.data?.google?.error, info.data?.bing?.error, info.data?.naver?.error].filter(Boolean)
  return (
    <section className="si" aria-label="홈페이지 색인">
      <header><h2>홈페이지 색인</h2><span className="si-sub">{info.data ? `${dateTimeLabel(info.data.ran_at)} 확인 · 매시간 자동` : '매시간 자동으로 확인'}</span></header>
      {list.error && !list.loading ? <p role="alert">색인 목록을 불러오지 못했습니다. <Button kind="outline" size="sm" onClick={list.reload}>다시 불러오기</Button></p>
        : !pages.length ? <Empty>{list.loading ? '불러오는 중' : '아직 확인한 글이 없습니다. 다음 매시 41분에 채워집니다.'}</Empty> : <>
        <dl className="si-sum">
          <div><dt>구글 검색에 나옴</dt><dd><b>{num(n.indexed)}</b> <span>확인한 {num(n.checked)}건 중</span></dd></div>
          <div><dt>구글이 아직 안 읽음</dt><dd><b>{num(n.waiting)}</b></dd></div>
          <div><dt>구글이 읽고 넣지 않음</dt><dd><b>{num(n.skipped)}</b>{n.problem > 0 && <span className="bad">막힘 {num(n.problem)}</span>}</dd></div>
          <div><dt>빙이 읽어 감</dt><dd><b>{num(n.bingRead)}</b> <span>보내고 기다림 {num(n.bingSent)}</span></dd></div>
          <div><dt>네이버에 알림</dt><dd><b>{num(n.naverSent)}</b></dd></div>
          {map && <div><dt>구글이 사이트맵을 읽은 날</dt><dd><b>{day(map.read_at)}</b>{map.errors > 0 && <span className="bad">오류 {num(map.errors)}</span>}</dd></div>}
        </dl>
        <p className="si-sub">최근 45일에 올린 글과 게시판 첫 화면 {num(n.all)}건입니다. 새 글은 저절로 들어오고, 빙과 네이버에는 저절로 알립니다. 네이버는 색인 결과를 알려 주지 않습니다. 야후 검색은 빙의 색인을 씁니다.</p>
        {errors.length > 0 && <ul className="si-err" role="alert">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
        <div className="si-ask">
          <Ask engine="google" pages={toAsk(pages, 'google')} act={act} />
          {info.data && !info.data.naver?.ok && <Ask engine="naver" pages={toAsk(pages, 'naver')} act={act} />}
        </div>
        <div className="si-tools">
          <h3>글마다 상태 <span className="si-sub">{num(shown.length)}건</span></h3>
          <input type="search" value={f.text} placeholder="제목이나 주소로 찾기" aria-label="글 찾기" onChange={e => set({ text: e.target.value })} />
          <select aria-label="구글 상태" value={f.state} onChange={e => set({ state: e.target.value as IndexFilter })}>{STATES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          <select aria-label="게시판" value={f.kind} onChange={e => set({ kind: e.target.value as IndexKind | '' })}><option value="">모든 게시판</option>{(Object.keys(KIND) as IndexKind[]).map(k => <option key={k} value={k}>{k === 'page' ? '첫 화면' : KIND[k]}</option>)}</select>
          <select aria-label="언어" value={f.lang} onChange={e => set({ lang: e.target.value })}><option value="">모든 언어</option>{Object.entries(LANG).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </div>
        {shown.length === 0 ? <Empty>조건에 맞는 글이 없습니다.</Empty> : <div className="si-table" role="table" aria-label="글마다 색인 상태">
          <div className="si-row si-head" role="row">{['글', '구글', '빙', '네이버', ''].map((t, i) => <span key={i} role="columnheader">{t}</span>)}</div>
          {shown.slice(0, more).map(p => <Row key={p.url} p={p} act={act} />)}
        </div>}
        {shown.length > more && <Button kind="outline" size="sm" onClick={() => setMore(more + PAGE)}>{num(shown.length - more)}건 더 보기</Button>}
      </>}
    </section>
  )
}

const Meta = ({ p }: { p: IndexPage }) => <span className="si-sub">{[KIND[p.kind], LANG[p.lang], day(p.published_at)].filter(Boolean).map(t => <span key={t}>{t}</span>)}</span>

function Ask({ engine, pages, act }: { engine: AskEngine; pages: IndexPage[]; act: Act }) {
  const [more, setMore] = useState(FIRST), google = engine === 'google'
  return (
    <section>
      <h3>{google ? '구글에서 눌러야 할 것' : '네이버에서 눌러야 할 것'} <span className="si-sub">{num(pages.length)}건</span></h3>
      <p className="si-sub">{google ? '구글은 색인 요청을 사람이 누르게만 합니다. 열린 화면에서 ‘색인 생성 요청’을 누르고 돌아와 ‘요청함’을 누르세요. 급한 글만 하루 몇 건이면 됩니다. 나머지는 사이트맵으로 읽어 갑니다.'
        : '네이버에 저절로 알리지 못한 글입니다. 열린 화면에서 홈페이지를 고르고 요청 › 웹 페이지 수집에 주소를 붙여 넣으세요.'}</p>
      {pages.length === 0 ? <p>지금은 없습니다.</p> : <ul>{pages.slice(0, more).map(p => (
        <li key={p.url}><div><b>{pageTitle(p)}</b><Meta p={p} /></div>
          <div className="si-btns">
            {google ? <a className="btn btn-outline btn-sm" href={p.google_link ?? GOOGLE} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 구글 열기</a>
              : <a className="btn btn-outline btn-sm" href={NAVER} target="_blank" rel="noreferrer" onClick={() => void act.copy(p)}><Copy size={13} /> 주소 복사하고 열기</a>}
            <Button kind="outline" size="sm" disabled={act.busy === p.url} onClick={() => void act.asked(p, engine)}><Check size={13} /> 요청함</Button>
          </div></li>))}</ul>}
      {pages.length > more && <Button kind="ghost" size="sm" onClick={() => setMore(more + PAGE)}>{num(pages.length - more)}건 더 보기</Button>}
    </section>
  )
}

function Row({ p, act }: { p: IndexPage; act: Act }) {
  const busy = act.busy === p.url
  return (
    <div className="si-row" role="row">
      <span role="cell" className="si-name"><a href={p.url} target="_blank" rel="noreferrer">{pageTitle(p)}</a><Meta p={p} /></span>
      <span role="cell"><span className="si-m">구글</span><span><span className={p.google_state === 'problem' ? 'bad' : p.google_state === 'indexed' ? 'on' : ''}>{googleSay(p)}</span>
        <span className="si-sub">{p.google_crawled_at && <span>읽은 날 {day(p.google_crawled_at)}</span>}{p.google_asked_at && <span>요청함 {day(p.google_asked_at)} <Undo busy={busy} onClick={() => void act.asked(p, 'google', false)} /></span>}</span></span></span>
      <span role="cell"><span className="si-m">빙</span><span><span className={p.bing_crawled_at ? 'on' : ''}>{bingSay(p)}</span><span className="si-sub">{day(p.bing_crawled_at ?? p.bing_sent_at)}</span></span></span>
      <span role="cell"><span className="si-m">네이버</span><span><span>{naverSay(p)}</span><span className="si-sub">{day(naverAt(p))}{!p.naver_sent_at && p.naver_asked_at && <Undo busy={busy} onClick={() => void act.asked(p, 'naver', false)} />}</span></span></span>
      <span role="cell" className="si-btns">
        <Button kind="ghost" size="sm" disabled={busy} onClick={() => void act.check(p)}><RefreshCw size={13} /> {busy ? '확인하는 중' : '지금 확인'}</Button>
        <Button kind="ghost" size="sm" disabled={busy} title="제목이나 내용을 고친 뒤에 누르면 빙과 네이버에 다시 알립니다" onClick={() => void act.check(p, true)}>다시 보내기</Button>
      </span>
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

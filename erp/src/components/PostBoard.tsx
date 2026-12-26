// 광고·콘텐츠 › 대시보드 (2026-12-25 대표 '게시물 배포 자료를 한곳에서 확인할 수 있도록 만들어' · '한페이지에서 모두 파악 가능하도록 대시보드 형태로 만들어')
//  위에 광고 집행안과 계정 숫자(한 줄씩), 아래에 개선할 것과 보고 · 게시물 · 유입과 광고. 새 숫자도 이 한 페이지에 더하고 화면을 나누지 않는다.
//  넓은 창에서는 세 칸이 창 높이에 맞아 스크롤 없이 한 화면(대표 '한화면에서 모두 볼 수 있게 만들어' · lib/useOneScreen), 좁으면 위아래로.
//  대표 '정말 중요한곳에 많은정보와 공간을 배당하고 여백은 최재한 줄여': 승인 칸은 한 줄, 자리는 숫자에 쓴다.
//  어디에서 올렸든(제작실 · 개발실 · 앱) 한 줄에 한 콘텐츠, 매체마다 조회와 링크. 매체끼리 조회를 더하지 않고, 못 잰 값은 '확인 안 됨'(올린 지 얼마 안 됐으면 '집계 전').
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ExternalLink, Megaphone } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { boardRows, channelLatest, filterRows, fitRows, groupRows, latest, measuredAt, mediaViews, noViews, sinceLabel, titleIn, type BoardPost, type BoardRow, type ChannelMedia, type ChannelMetric, type ContentReport, type PerfKey, type PostCat, type PostPerf } from '../lib/contentPerf'
import { canAdvertise, MEDIA_NAME, type PostMedia, type Review } from '../lib/contentReview'
import { addDays, manwon, shortDate, timeLabel, todayKey, toDateKey } from '../lib/date'
import { Link } from '../lib/router'
import { adLines, trafficLines, trafficTotal, type TrafficLine, type TrafficRow } from '../lib/traffic'
import type { AdDaily } from '../lib/types'
import { useOneScreen } from '../lib/useOneScreen'
import { AdChanges, AdPlanCard } from './AdPlanCard'
import { Improvements } from './Improvements'
import { IndexLine } from './SearchIndex'
import { Button, Empty } from './ui'
import './PostBoard.css'

const MEDIA: PostMedia[] = ['instagram', 'youtube', 'tiktok', 'homepage']
const num = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 1 })
const up = (n: number | null) => (n == null ? '' : n === 0 ? '변화 없음' : `${n > 0 ? '+' : '−'}${num(Math.abs(n))}`)
/** 묶음마다 먼저 보이는 줄 수(한 화면일 때는 높이에 맞춤) · '더 보기' 한 번에 느는 줄 수 · 한 화면일 때 한 줄 높이 */
const FIRST = 4, PAGE = 12, LINE = 27
const FACTS: [PerfKey, string][] = [['views', '조회'], ['ad_views', '광고로 나온 조회'], ['reach', '본 사람'], ['likes', '좋아요'], ['comments', '댓글'], ['saves', '저장'], ['shares', '공유'], ['watch', '평균 시청(초)']]
const ACCOUNT: [ChannelMedia, string, string][] = [['instagram', 'followers', '인스타그램 팔로워'], ['youtube', 'subscribers', '유튜브 구독자'], ['tiktok', 'followers', '틱톡 팔로워'], ['pinterest', 'impressions', '핀터레스트 노출'], ['homepage', 'active_users', '홈페이지 방문자']]

export function PostBoard() {
  const { api, version } = useApp()
  const [days, setDays] = useState<number | null>(7)
  const [media, setMedia] = useState<PostMedia | null>(null)
  const [text, setText] = useState('')
  const [sort, setSort] = useState<'new' | 'views'>('new')
  const [open, setOpen] = useState<string | null>(null)
  const [cat, setCat] = useState<PostCat | null>(null)
  const [more, setMore] = useState<Partial<Record<PostCat, number>>>({})
  const reviews = useAsync(() => api.listReviews(), [api, version], [] as Review[])
  // 숫자를 못 받아도 올린 목록은 그대로 보인다
  const perf = useAsync(() => api.postPerformance(90), [api, version], [] as PostPerf[])
  const accounts = useAsync(() => api.channelMetrics(14), [api, version], [] as ChannelMetric[])
  const reports = useAsync(() => api.contentReports(), [api, version], [] as ContentReport[])
  const traffic = useAsync(() => api.trafficMetrics(12), [api, version], [] as TrafficRow[])
  const ads = useAsync(() => api.listAdDaily(addDays(todayKey(), -30), todayKey()), [api, version], [] as AdDaily[])
  const rows = useMemo(() => boardRows(reviews.data, perf.data), [reviews.data, perf.data])
  const shown = filterRows(rows, { days, media, text, sort })
  const groups = groupRows(shown), picked = groups.filter(g => g.cat === cat), seen = picked.length ? picked : groups
  const strip = ACCOUNT.flatMap(([m, k, label]) => { const v = channelLatest(accounts.data, m, k); return v ? [{ label, ...v }] : [] })
  // 홈페이지 방문자는 구글 애널리틱스 값만. 우리 방문 기록의 전체에는 자동 프로그램이 섞여 몇 배로 부풀어(12/24 5,104 대 933) 머리 숫자로 쓰지 않는다
  const ga = trafficTotal(traffic.data, 'ga4'), at = strip.findIndex(x => x.label === '홈페이지 방문자')
  if (ga?.now.visitors != null && (at < 0 || ga.day >= strip[at].day)) strip.splice(at < 0 ? strip.length : at, 1, { label: '홈페이지 방문자', value: ga.now.visitors, day: ga.day, up: ga.before?.visitors != null ? ga.now.visitors - ga.before.visitors : null })
  const { ref, height } = useOneScreen<HTMLDivElement>()
  const table = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0)
  useLayoutEffect(() => { if (height && table.current) setRoom(table.current.clientHeight) }, [height, groups.length > 0, strip.length > 0])
  const fit = height && room ? fitRows(groups.map(g => g.rows.length), Math.floor(room / LINE) - 1) : null
  const measured = measuredAt(perf.data)
  const loading = (reviews.loading && !reviews.data.length) || (perf.loading && !perf.data.length)
  const reset = () => setMore({})
  return (
    <div className={`pb${height ? ' one' : ''}`} ref={ref} style={height ? { height } : undefined}>
      <AdPlanCard />
      {strip.length > 0 && <dl className="pb-strip">{strip.map(s => <div key={s.label}><dt>{s.label}</dt><dd><b>{num(s.value)}</b> <span>{shortDate(s.day)}{s.up != null && ` ${up(s.up)}`}</span></dd></div>)}</dl>}
      <div className="pb-main">
      <Improvements reports={reports.data} />
      <section className="pb-posts" aria-label="게시물">
      <div className="pb-tools">
        <h2 className="pb-h">게시물 <span className="pb-sub">{shown.length}건</span></h2>
        <input type="search" value={text} placeholder="찾기" aria-label="게시물 찾기" onChange={e => { setText(e.target.value); reset() }} />
        <select aria-label="카테고리" value={picked.length ? cat! : ''} onChange={e => { setCat((e.target.value || null) as PostCat | null); reset() }}><option value="">모든 카테고리</option>{groups.map(g => <option key={g.cat} value={g.cat}>{g.cat} {g.rows.length}건</option>)}</select>
        <select aria-label="올린 기간" value={days ?? ''} onChange={e => { setDays(Number(e.target.value) || null); reset() }}><option value="7">최근 7일</option><option value="30">최근 30일</option><option value="">전체 기간</option></select>
        <select aria-label="매체" value={media ?? ''} onChange={e => { const m = (e.target.value || null) as PostMedia | null; setMedia(m); if (!m) setSort('new'); reset() }}><option value="">모든 매체</option>{MEDIA.map(m => <option key={m} value={m}>{MEDIA_NAME[m]}</option>)}</select>
        {media && <select aria-label="순서" value={sort} onChange={e => setSort(e.target.value as 'new' | 'views')}><option value="new">최근 순</option><option value="views">조회 많은 순</option></select>}
      </div>
      {reviews.error && <p className="pb-sub" role="alert">배포 기록을 불러오지 못했습니다. {friendlyError(reviews.error)} <Button kind="outline" size="sm" onClick={reviews.reload}>다시 불러오기</Button></p>}
      {perf.error && !perf.loading && <p className="pb-sub" role="alert">조회 숫자를 불러오지 못해 올린 목록만 보입니다. <Button kind="outline" size="sm" onClick={perf.reload}>다시 불러오기</Button></p>}
      {shown.length === 0 ? <Empty>{loading ? '불러오는 중' : rows.length ? '조건에 맞는 게시물이 없습니다.' : '배포한 게시물이 없습니다.'}</Empty> : <>
        <div className="pb-table" ref={table} role="table" aria-label="게시물 현황">
          <div className="pb-row pb-head" role="row"><span role="columnheader">게시물</span>{MEDIA.map(m => <span key={m} role="columnheader">{m === 'youtube' ? <>유튜브<span className="tm"> 쇼츠</span></> : MEDIA_NAME[m]}</span>)}</div>
          {seen.map((g, i) => { const n = (picked.length ? Math.max(PAGE, fit ? Math.floor(room / LINE) - 3 : 0) : fit ? fit[i] : FIRST) + (more[g.cat] ?? 0); return (
            <section key={g.cat} className="pb-group" aria-label={g.cat}>
              <GroupHead cat={g.cat} rows={g.rows} />
              {g.rows.slice(0, n).map(r => <Row key={r.key} row={r} title={titleIn(g.cat, r.title)} open={open === r.key} onOpen={() => setOpen(open === r.key ? null : r.key)} />)}
              {g.rows.length > n && <button type="button" className="pb-rest" onClick={() => setMore({ ...more, [g.cat]: (more[g.cat] ?? 0) + PAGE })}>{g.cat} {g.rows.length - n}건 더 보기</button>}
            </section>) })}
        </div>
        <p className="pb-sub">{measured && <>{shortDate(toDateKey(measured))} {timeLabel(measured)}에 잰 조회입니다(세 시간마다 · 틱톡은 하루 한 번). </>}매체끼리는 세는 방법이 달라 더하지 않습니다.</p>
      </>}
      </section>
      <Insights traffic={traffic.data} trafficError={!!traffic.error && !traffic.loading} ads={ads.data} />
      </div>
    </div>
  )
}

/** 유입 · 광고 · 검색. 자료마다 날짜가 달라 칸마다 그 값의 날짜를 적음 */
function Insights({ traffic, trafficError, ads }: { traffic: TrafficRow[]; trafficError: boolean; ads: AdDaily[] }) {
  const portal = trafficLines(traffic, 'home', 'portal', 'visitors'), channel = trafficLines(traffic.filter(x => x.name !== '홈페이지 안 이동'), 'home', 'channel', 'visitors')
  const words = trafficLines(traffic, 'gsc', 'query', 'clicks', 4), langs = trafficLines(traffic, 'gsc', 'lang', 'clicks', 5), tube = trafficLines(traffic, 'youtube', 'source', 'views', 6)
  const engines = ([['구글', trafficTotal(traffic, 'gsc')], ['빙', trafficTotal(traffic, 'bing')]] as const).filter(e => e[1])
  const spend = adLines(ads), late = addDays(todayKey(), -2)
  return (
    <div className="pb-cards">
      <Card title="홈페이지 유입" day={portal.day ?? channel.day}>{portal.lines.length || channel.lines.length ? <>
        <table><thead><tr><th>들어온 곳</th><th>방문자</th><th title="앞날보다">증감</th><th>7일 합</th></tr></thead><tbody>{portal.lines.length > 0 && <Rows lines={portal.lines} />}</tbody>{channel.lines.length > 0 && <tbody className="next"><Rows lines={channel.lines} /></tbody>}</table>
        {channel.lines.length > 0 && <p className="pb-sub">직접 방문에는 자동 프로그램이 섞였을 수 있음</p>}</> : <p className="pb-sub">{trafficError ? '유입 자료를 불러오지 못했습니다.' : '아직 받은 유입 자료가 없습니다.'}</p>}</Card>
      <Card title="광고">{spend.length ? <table className="pb-spend"><thead><tr><th>매체</th><th>하루</th><th>7일 비용</th><th>7일 클릭</th></tr></thead><tbody>{spend.map(a => <tr key={`${a.company}|${a.platform}`}><td>{a.company === '아트리어' && '아트리어 '}{a.platform} <span className={a.day < late ? 'late' : 'pb-sub'}>{shortDate(a.day)}</span></td><td>{manwon(a.cost)}</td><td>{manwon(a.weekCost)}</td><td>{num(a.weekClicks)}</td></tr>)}</tbody></table> : <p className="pb-sub">최근 30일에 받은 광고 수치가 없습니다.</p>}</Card>
      {engines.length > 0 && <Card title="검색 성적" day={engines[0][1]!.day}>
        <table><thead><tr><th>검색 사이트</th><th>클릭</th><th>노출</th><th>평균 순위</th></tr></thead><tbody>{engines.map(([name, t]) => <tr key={name}><td>{name}{t!.day !== engines[0][1]!.day && <span className="pb-sub"> {shortDate(t!.day)}</span>}</td>{['clicks', 'impressions', 'position'].map(k => <Num key={k}>{t!.now[k] == null ? null : num(t!.now[k]!)}</Num>)}</tr>)}</tbody></table>
        {words.lines.length > 0 && <Lines name="구글 검색어" unit="클릭" lines={words.lines} />}
        {langs.lines.length > 0 && <Lines name="외국어 페이지" unit="클릭" lines={langs.lines} />}
      </Card>}
      {tube.lines.length > 0 && <Card title="유튜브를 본 길" day={tube.day}><Lines name="본 곳" unit="조회" lines={tube.lines} /></Card>}
      <AdChanges />
    </div>
  )
}
function Card({ title, day, children }: { title: string; day?: string; children: ReactNode }) {
  return <section className="pb-card"><h2>{title}{day && <span className="pb-sub">{shortDate(day)}</span>}</h2>{children}</section>
}
function Lines({ name, unit, lines }: { name: string; unit: string; lines: TrafficLine[] }) {
  return <table><thead><tr><th>{name}</th><th>{unit}</th><th title="앞날보다">증감</th><th>7일 합</th></tr></thead><tbody><Rows lines={lines} /></tbody></table>
}
const Num = ({ children }: { children: string | null }) => <td className={children == null ? 'none' : undefined}>{children ?? '–'}</td>
const Rows = ({ lines }: { lines: TrafficLine[] }) => <>{lines.map(l => <tr key={l.name}><td>{l.name || '알 수 없음'}</td><Num>{l.value == null ? null : num(l.value)}</Num><Num>{l.up == null ? null : l.up === 0 ? '0' : up(l.up)}</Num><td>{num(l.week)}</td></tr>)}</>

/** 묶음 이름 · 건수 · 매체마다 조회 합 (같은 매체끼리만 더함) */
function GroupHead({ cat, rows }: { cat: PostCat; rows: BoardRow[] }) {
  const posts = rows.flatMap(r => r.posts)
  return <div className="pb-row pb-cat" role="row"><h3 role="rowheader">{cat} <span className="pb-sub">{rows.length}건</span></h3>{MEDIA.map(m => { const v = mediaViews({ posts }, m).views; return <span key={m} role="cell" className={v == null ? 'none' : undefined}>{v != null && <><span className="pb-m">{MEDIA_NAME[m]} 합</span><span>{num(v)}</span></>}</span> })}</div>
}

function Row({ row, title, open, onOpen }: { row: BoardRow; title: string; open: boolean; onOpen: () => void }) {
  // 맨 아래 줄을 열면 펼친 내용이 칸 밖에 숨던 것 → 보이는 데까지 옮김
  const box = useRef<HTMLDivElement>(null), was = useRef(open)
  useEffect(() => { if (open && !was.current) box.current?.scrollIntoView({ block: 'nearest' }); was.current = open }, [open])
  return (
    <div ref={box} className={`pb-item${open ? ' on' : ''}`} role="rowgroup">
      <div className="pb-row" role="row">
        <span role="cell"><button type="button" className="pb-title" aria-expanded={open} onClick={onOpen}><ChevronDown size={16} aria-hidden="true" /><span><b>{title}</b><span className="pb-sub">{row.at && <span>{shortDate(toDateKey(row.at))}<span className="tm"> {timeLabel(row.at)}</span></span>} {row.at && <span>{sinceLabel(row.at)}</span>} {!row.review && <span>제작실 밖에서 올림</span>}</span><Reaction row={row} /></span></button></span>
        {MEDIA.map(m => <Cell key={m} row={row} media={m} onOpen={onOpen} />)}
      </div>
      {open && <Details row={row} />}
    </div>
  )
}

/** 줄을 열지 않아도 보이는 반응: 인스타그램부터 차례로, 값이 있는 첫 매체 하나만 (매체끼리 더하지 않음) */
function Reaction({ row }: { row: BoardRow }) {
  const post = MEDIA.flatMap(m => row.posts.filter(p => p.media === m)).find(p => latest(p.perf, 'likes'))
  if (!post) return null
  const got = ([['likes', '좋아요'], ['saves', '저장'], ['shares', '공유'], ['watch', '평균 시청(초)']] as [PerfKey, string][]).flatMap(([k, label]) => { const v = latest(post.perf, k); return v ? [`${label} ${num(v.value)}`] : [] })
  return <span className="pb-sub"><span>{MEDIA_NAME[post.media]}</span>{got.map(g => <span key={g}>{g}</span>)}</span>
}

function Cell({ row, media, onOpen }: { row: BoardRow; media: PostMedia; onOpen: () => void }) {
  const v = mediaViews(row, media), first = row.posts.find(p => p.media === media && !p.perf?.gone)
  const gone = !first && row.posts.some(p => p.media === media)
  if (!first) return <span role="cell" className="pb-cell none"><span className="pb-m">{MEDIA_NAME[media]}</span>{gone ? <span>내려감</span> : <span aria-label="올리지 않음">–</span>}</span>
  const text = v.views == null ? noViews(row.at) : num(v.views)
  return (
    <span role="cell" className="pb-cell">
      <span className="pb-m">{MEDIA_NAME[media]}</span>
      {v.count > 1 ? <button type="button" className={`pb-num${v.views == null ? ' no' : ''}`} onClick={onOpen}>{v.views == null ? `${v.count}건` : text}</button>
        : <a className={`pb-num${v.views == null ? ' no' : ''}`} href={first.url} target="_blank" rel="noreferrer" aria-label={`${row.title} ${MEDIA_NAME[media]} 게시물 열기, 조회 ${text}`}>{text} <ExternalLink size={13} aria-hidden="true" /></a>}
      {(v.up != null || (v.count > 1 && v.views != null)) && <span className="pb-sub">{v.count > 1 && `${v.count}건 `}{up(v.up)}</span>}
    </span>
  )
}

function Details({ row }: { row: BoardRow }) {
  const measured = row.posts.filter(p => p.perf), links = row.posts.filter(p => !p.perf)
  return (
    <div className="pb-more">
      {measured.map(p => <Post key={p.ref} post={p} />)}
      {row.posts.filter(p => p.media === 'homepage').map(p => <IndexLine key={p.ref} url={p.url} />)}
      {links.length > 0 && <ul className="pb-links">{links.map(p => <li key={p.ref}><a href={p.url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> {MEDIA_NAME[p.media]}{p.label && ` ${p.label}`}</a> <span className="pb-sub">조회 {noViews(row.at)}</span></li>)}</ul>}
      {row.review && <div className="pb-btns">
        <Link className="btn btn-outline btn-sm" to={`/review?id=${row.review.id}`}>제작실에서 열기</Link>
        {canAdvertise(row.review) && <Link className="btn btn-outline btn-sm" to={`/review?s=ads&new=${row.review.id}`}><Megaphone size={13} /> 광고 만들기</Link>}
      </div>}
    </div>
  )
}

/** 게시물 하나: 마지막으로 잰 값 모두와 날짜별 조회 */
function Post({ post }: { post: BoardPost }) {
  const p = post.perf!, days = p.days.filter(d => d.views != null).slice(-7), last = p.days[p.days.length - 1]
  return (
    <section className="pb-post">
      <h3><a href={post.url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> {MEDIA_NAME[post.media]}{post.label && ` ${post.label}`}</a>{last && <span className="pb-sub">{shortDate(last.d)} {timeLabel(last.at)}에 잼{p.gone && ' · 지금은 내려간 게시물'}</span>}</h3>
      <dl className="pb-facts">{FACTS.map(([k, label]) => { const v = latest(p, k); return v ? <div key={k}><dt>{label}</dt><dd>{num(v.value)}</dd></div> : null })}</dl>
      {days.length > 1 && <ol className="pb-days" aria-label="날짜별 조회">{days.map((d, i) => <li key={d.d}><span className="pb-sub">{shortDate(d.d)}</span><b>{num(d.views!)}</b><span className="pb-sub">{i ? up(d.views! - days[i - 1].views!) : ''}</span></li>)}</ol>}
    </section>
  )
}

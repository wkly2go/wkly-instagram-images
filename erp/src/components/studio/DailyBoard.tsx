// 대시보드 › 일일 보고 (2026-12-27 대표 '일일보고 최대한 간단하게 만들고 대시보드 형대로 만들어')
//  어제의 핵심 숫자 · 잘된 것 · 안된 것 · 오늘 할 일만 보인다. 숫자는 저절로 쌓이는 표에서, 글은 매일 10시 보고(content_reports)에서 옴.
//  긴 글은 '자세히'에 접고, 예전 광고 점검(ad_reports)은 요약만 — 원문에는 작업 메모와 계정 정보가 있어 화면에 내지 않는다(저장은 그대로).
import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { IMPROVE_DONE, type ContentReport, type Improvement } from '../../lib/contentPerf'
import { dailyTiles, firstSentence, publicSummary, type DailyInput, type DailyTile } from '../../lib/dailyBoard'
import { addDays, shortDate, todayKey } from '../../lib/date'
import { useRouter } from '../../lib/router'
import type { AdReport } from '../../lib/types'
import { SummaryLines } from '../SummaryLines'
import { Button, Empty } from '../ui'
import './DailyBoard.css'

const DAYS = 40
const num = (n: number) => n.toLocaleString('ko-KR')

function Tile({ t }: { t: DailyTile }) {
  const max = Math.max(1, ...t.bars.map(b => b.v ?? 0)), diff = t.value != null && t.prev != null ? t.value - t.prev : null
  return (
    <li className="dr-tile">
      <span className="dr-label"><b>{t.label}</b>{t.day && <span>{shortDate(t.day)}</span>}</span>
      <strong className={t.value == null ? 'none' : ''}>{t.value == null ? '확인 안 됨' : num(t.value)}</strong>
      <span className="dr-diff">{t.value == null ? '아직 받은 값이 없습니다' : diff == null ? '전날 값 없음' : diff === 0 ? '전날과 같음' : `전날보다 ${diff > 0 ? '▲' : '▼'} ${num(Math.abs(diff))}`}{t.note && <span>{t.note}</span>}</span>
      <span className="dr-bars" role="img" aria-label={`최근 7일 ${t.bars.map(b => `${shortDate(b.d)} ${b.v == null ? '값 없음' : num(b.v)}`).join(', ')}`}>
        {t.bars.map(b => <i key={b.d} title={`${shortDate(b.d)} ${b.v == null ? '값 없음' : num(b.v)}`} className={b.v == null ? 'none' : b.d === t.day ? 'now' : ''} style={b.v == null ? undefined : { height: b.v ? `${Math.max(4, (b.v / max) * 100)}%` : 2 }} />)}
      </span>
    </li>
  )
}

export function DailyBoard() {
  const { api, version } = useApp()
  const { query } = useRouter()
  const { run, busy } = useAction()
  const [picked, setPicked] = useState<string | null>(null)
  const reports = useAsync(() => api.contentReports(), [api, version], [] as ContentReport[])
  const tips = useAsync(() => api.improvements(), [api, version], [] as Improvement[])
  const old = useAsync(() => api.listAdReports(), [api, version], [] as AdReport[])
  const nums = useAsync(async () => {
    const today = todayKey(), failed: string[] = []
    const get = <T, D>(name: string, p: Promise<T>, empty: D) => p.catch(() => { failed.push(name); return empty })
    const [posts, traffic, ads, inquiries] = await Promise.all([
      get('게시물 조회', api.postPerformance(DAYS), []), get('홈페이지와 검색', api.trafficMetrics(DAYS), []),
      get('광고비', api.listAdDaily(addDays(today, -DAYS), today), []), get('문의', api.listWebInquiries(), null),
    ])
    return { input: { posts, traffic, ads, inquiries } as DailyInput, failed }
  }, [api, version], { input: { posts: [], traffic: [], ads: [], inquiries: null } as DailyInput, failed: [] as string[] })

  const at = Math.max(0, reports.data.findIndex(r => r.day === picked)), report = reports.data[at], day = report?.day ?? todayKey()
  const boards = useMemo(() => dailyTiles(day, nums.data.input), [day, nums.data])
  // 가장 새 보고에서는 아직 정하지 않은 것, 지난 보고에서는 그날 나온 것
  const todo = tips.data.filter(x => (at === 0 ? x.status === '제안' : x.day === day)).slice(0, 2)
  const set = async (x: Improvement, to: Improvement['status']) => { if (await run(() => api.improve(x.id, to), to === '반영' ? IMPROVE_DONE[x.action] : '넘겼습니다')) tips.reload() }
  const reload = () => { reports.reload(); tips.reload(); nums.reload(); old.reload() }
  const loading = reports.loading || nums.loading
  const step = (n: number) => setPicked(reports.data[at + n].day)

  return (
    <div className="dr">
      <header className="dr-top">
        <h2>일일 보고</h2>
        <div className="dr-pick">
          {reports.data.length > 0 && <>
            <button type="button" className="btn" aria-label="전날 보고" disabled={at >= reports.data.length - 1} onClick={() => step(1)}><ChevronLeft size={16} aria-hidden="true" /></button>
            <select aria-label="보고 날짜" value={day} onChange={e => setPicked(e.target.value)}>{reports.data.map(r => <option key={r.day} value={r.day}>{shortDate(r.day)}</option>)}</select>
            <button type="button" className="btn" aria-label="다음 날 보고" disabled={at === 0} onClick={() => step(-1)}><ChevronRight size={16} aria-hidden="true" /></button>
          </>}
          <button type="button" className="btn" aria-label="새로고침" disabled={loading} onClick={reload}><RefreshCw size={14} aria-hidden="true" /></button>
        </div>
      </header>

      {nums.loading && !nums.data.input.posts.length && !nums.data.input.traffic.length ? <Empty>숫자를 불러오는 중입니다</Empty> : <div className="dr-cos">
        {boards.map(b => <section key={b.company} className="dr-co" aria-label={`${b.company} 핵심 숫자`}><h3>{b.company}</h3><ul>{b.tiles.map(t => <Tile key={t.key} t={t} />)}</ul></section>)}
      </div>}
      {(nums.data.failed.length > 0 || reports.error || tips.error) && <p className="dr-fail" role="status">불러오지 못한 것: {[...nums.data.failed, ...(reports.error ? ['보고 글'] : []), ...(tips.error ? ['할 일'] : [])].join(', ')} <button type="button" className="link-btn" onClick={reload}>다시 불러오기</button></p>}

      <div className="dr-says">
        <section><h3>잘된 것</h3><p>{report?.good ? firstSentence(report.good) : '적힌 내용이 없습니다.'}</p></section>
        <section><h3>안된 것</h3><p>{report?.bad ? firstSentence(report.bad) : '적힌 내용이 없습니다.'}</p></section>
        <section><h3>오늘 할 일</h3>
          {todo.length > 0 ? <ul>{todo.map(x => <li key={x.id}><p>{x.title}</p>{x.status === '제안' ? <span className="dr-btns"><Button className="primary" size="sm" disabled={busy} onClick={() => void set(x, '반영')}>반영</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => void set(x, '넘김')}>넘기기</Button></span> : <span className="dr-state">{x.status === '반영' ? '반영함' : '넘김'}</span>}</li>)}</ul>
            : <p>{report?.next ? firstSentence(report.next) : '지금 정할 것이 없습니다.'}</p>}
        </section>
      </div>

      {report && <details className="dr-more"><summary>보고 글 자세히</summary><div>
        <SummaryLines fold={false} text={publicSummary([report.good && `잘된 것: ${report.good}`, report.bad && `안된 것: ${report.bad}`, report.next && `할 일: ${report.next}`, report.body].filter(Boolean).join('\n'))} />
      </div></details>}
      <OldChecks list={old.data} asked={query.get('report')} />
    </div>
  )
}

/** 12/21 까지 쓰던 광고 점검 보고의 요약. 광고 요약 탭과 예전 알림의 링크(report=)는 그 보고를 펼쳐서 엶 */
function OldChecks({ list, asked }: { list: AdReport[]; asked: string | null }) {
  const [id, setId] = useState<string | null>(null)
  const rows = list.filter(r => r.kind === '일일 보고').sort((a, b) => b.report_date.localeCompare(a.report_date))
  const open = rows.find(r => r.id === (id ?? asked)) ?? rows[0]
  if (!open) return null
  return (
    <details className="dr-more" key={asked ?? ''} open={rows.some(r => r.id === asked)}>
      <summary>지난 광고 점검 {rows.length}건</summary>
      <div>
        <select aria-label="지난 광고 점검 고르기" value={open.id} onChange={e => setId(e.target.value)}>{rows.map(r => <option key={r.id} value={r.id}>{shortDate(r.report_date)} {r.title}</option>)}</select>
        <SummaryLines fold={false} text={publicSummary(open.summary ?? '') || '요약이 없습니다.'} />
      </div>
    </details>
  )
}

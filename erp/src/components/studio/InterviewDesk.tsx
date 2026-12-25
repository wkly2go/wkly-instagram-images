// 제작실 › 인터뷰 기사 (2026-12-22 대표 '컨텐츠 제작소에서 담당해') — 예전 광고 › 인터뷰 피드가 여기로 옮겨 옴
// 영업·수주 '서면 인터뷰'에서 자료를 받은 브랜드가 저절로 나타난다(같은 표 · 복사 없음). 고르면 기사 쓰기로.
import { useMemo } from 'react'
import { ChevronRight, ExternalLink } from 'lucide-react'
import { useApp, useAsync } from '../../lib/app'
import { linksOf as postLinks, MEDIA_NAME, mediaOf, type Review } from '../../lib/contentReview'
import { byUpload, daysBetween, INTERVIEW_QUESTIONS, mdWithDay, todayKst, uploadConflicts } from '../../lib/interviews'
import { Link, useRouter } from '../../lib/router'
import type { ArticleLinks } from '../../lib/studio/interviewArticleApi'
import type { SalesInterview } from '../../lib/types'
import { InterviewSchedule } from '../SalesInterviews'
import { Badge, Button, Empty } from '../ui'
import { stateOf } from './StudioMake'
import './Interview.css'

export const articlePath = (id: string, place?: string) => `/review?m=interview&iv=${id}${place ? `&t=${place}` : ''}`

export function InterviewDesk({ reviews }: { reviews: Review[] }) {
  const { api, version } = useApp()
  const { navigate } = useRouter()
  const { data, loading, error, reload } = useAsync(() => Promise.all([api.listInterviews(), api.listArticles()]), [api, version], [[], []] as [SalesInterview[], ArticleLinks[]])
  const [rows, articles] = data
  const today = todayKst()
  const clash = useMemo(() => uploadConflicts(rows), [rows])
  const now = rows.filter(r => r.stage === '자료 수령' || r.stage === '제작').sort(byUpload)
  const soon = rows.filter(r => r.stage === '답변' || r.stage === '인터뷰지 발송').sort(byUpload)
  const done = rows.filter(r => r.stage === '업로드 완료').sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 12)
  const linksOf = (id: string) => articles.find(a => a.interview_id === id)
  if (error) return <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
  if (loading) return <Empty>불러오는 중</Empty>

  const when = (r: SalesInterview) => {
    if (!r.upload_on) return <span className="rv-sub">업로드 미정</span>
    const d = daysBetween(today, r.upload_on), many = clash.get(r.upload_on)?.length ?? 0
    return <><span>{mdWithDay(r.upload_on)}</span>{d === 0 ? <Badge tone="yellow">오늘</Badge> : d < 0 ? <Badge tone="red">지남</Badge> : null}{many > 1 && <span className="rv-sub">같은 날 {many}곳</span>}</>
  }
  const place = (label: string, review: string | null | undefined) => {
    const s = stateOf({ review_id: review ?? null }, reviews)
    return <span className="iva-place"><span className="rv-sub">{label}</span><Badge tone={s.tone}>{s.text}</Badge></span>
  }
  return (
    <section className="iva">
      <h2>쓸 기사 {now.length}편</h2>
      {now.length ? (
        <ul className="iva-list">
          {now.map(r => {
            const a = linksOf(r.id), n = INTERVIEW_QUESTIONS.filter(q => q.use === '콘텐츠' && r.answers[q.no]?.trim()).length
            return (
              <li key={r.id}>
                <button type="button" className="rv-row" onClick={() => navigate(articlePath(r.id))}>
                  <span className="iva-name"><b>{r.brand}</b>{r.event_name && <span>{r.event_name}</span>}</span>
                  <span className="iva-when">{when(r)}</span>
                  <span className="iva-facts rv-sub"><span>답변 {n}개</span><span>{r.image_use?.trim() ? `이미지 ${r.image_use}` : '이미지 사용 미확인'}</span></span>
                  <span className="iva-places">{a ? <>{place('홈페이지', a.home_review_id)}{place('인스타그램', a.feed_review_id)}</> : <Badge>시작 전</Badge>}</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : <Empty>자료를 받은 인터뷰가 없습니다. 영업·수주 &apos;서면 인터뷰&apos;에서 &apos;자료 수령&apos;이 되면 여기에 나타납니다.</Empty>}

      <h2>답변을 기다리는 곳 {soon.length}곳</h2>
      {soon.length ? (
        <ul className="iva-list">
          {soon.map(r => <li key={r.id}><Link to={`/sales?interview=${r.id}`} className="rv-row"><span className="iva-name"><b>{r.brand}</b>{r.event_name && <span>{r.event_name}</span>}</span><span className="iva-when">{when(r)}</span><span className="iva-facts rv-sub"><span>{r.stage}</span>{r.material_due && <span>자료 예정 {mdWithDay(r.material_due)}</span>}</span><span className="iva-places" /><ChevronRight size={16} aria-hidden="true" /></Link></li>)}
        </ul>
      ) : <Empty>기다리는 곳이 없습니다.</Empty>}

      {done.length > 0 && <>
        <h2>최근에 올린 인터뷰</h2>
        <ul className="iva-list">
          {done.map(r => {
            const a = linksOf(r.id), sent = reviews.filter(x => x.status === '게시함' && (x.id === a?.home_review_id || x.id === a?.feed_review_id))
            const places = [...(r.post_url ? [{ media: mediaOf(r.post_url), url: r.post_url }] : []), ...sent.flatMap(postLinks)].filter((x, i, all) => all.findIndex(y => y.url === x.url) === i)
            return <li key={r.id}><div className="rv-row iva-done"><span className="iva-name"><b>{r.brand}</b>{r.event_name && <span>{r.event_name}</span>}</span><span className="iva-links">
              {places.map(x => <a key={x.url} className="btn btn-outline btn-sm" href={x.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> {x.media ? MEDIA_NAME[x.media] : '게시물'}</a>)}
              {r.content_id && <Link className="btn btn-outline btn-sm" to={`/review?m=text&item=${r.content_id}`}>예전 초안</Link>}
              <Button kind="outline" size="sm" onClick={() => navigate(articlePath(r.id))}>기사</Button>
            </span></div></li>
          })}
        </ul>
      </>}
      <details className="iva-cal"><summary>업로드 일정</summary><InterviewSchedule rows={rows} today={today} onPick={id => navigate(now.some(r => r.id === id) ? articlePath(id) : `/sales?interview=${id}`)} /></details>
    </section>
  )
}

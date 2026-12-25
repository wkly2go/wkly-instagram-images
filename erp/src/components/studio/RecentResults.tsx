// 제작 화면의 '최근 배포 성과' (2026-12-25 대표 '여백을 만들지 마 다른 컨템츠 넣어') — 새로 만들 때 앞의 것이 어땠는지 옆에서 보게
//  숫자는 대시보드(PostBoard)와 같은 자료 · 같은 규칙: 매체끼리 더하지 않고, 못 잰 값은 '확인 안 됨'
import { useMemo } from 'react'
import { useApp, useAsync } from '../../lib/app'
import { boardRows, categoryOf, latest, mediaViews, noViews, type PostPerf } from '../../lib/contentPerf'
import { MEDIA_NAME, type PostMedia, type Review } from '../../lib/contentReview'
import { shortDate, toDateKey } from '../../lib/date'
import { Link } from '../../lib/router'
import { SectionHead } from '../ui'
import './RecentResults.css'

const REEL: PostMedia[] = ['instagram', 'youtube', 'tiktok'], FEED: PostMedia[] = ['instagram', 'homepage']
const num = (n: number) => n.toLocaleString('ko-KR')

export function RecentResults({ kind, reviews, count = 6 }: { kind: 'reel' | 'feed'; reviews: Review[]; count?: number }) {
  const { api, version } = useApp()
  const perf = useAsync(() => api.postPerformance(90), [api, version], [] as PostPerf[])
  const media = kind === 'reel' ? REEL : FEED
  const rows = useMemo(() => boardRows(reviews, perf.data).filter(r => (categoryOf(r) === '릴스 · 쇼츠') === (kind === 'reel') && r.posts.some(p => media.includes(p.media))).slice(0, count), [reviews, perf.data, kind, media, count])
  return (
    <section className="card rr">
      <SectionHead title={kind === 'reel' ? '최근 배포한 릴스 조회' : '최근 배포한 게시물 조회'} right={<Link className="rr-more" to="/review?s=board">대시보드</Link>} />
      {perf.error && !perf.loading && <p className="rr-sub" role="alert">조회 숫자를 불러오지 못했습니다.</p>}
      {!rows.length ? <p className="rr-sub">{perf.loading ? '불러오는 중' : '배포한 것이 아직 없습니다.'}</p> : (
        <table>
          <thead><tr><th>제목</th>{media.map(m => <th key={m}>{m === 'instagram' ? '인스타' : MEDIA_NAME[m].replace(' 쇼츠', '')}</th>)}</tr></thead>
          <tbody>{rows.map(r => {
            const insta = r.posts.find(p => p.media === 'instagram'), saves = latest(insta?.perf ?? null, 'saves'), shares = latest(insta?.perf ?? null, 'shares')
            return (
              <tr key={r.key}>
                <td><b>{r.title}</b><span className="rr-sub">{r.at && <span>{shortDate(toDateKey(r.at))}</span>}{saves && <span>저장 {num(saves.value)}</span>}{shares && <span>공유 {num(shares.value)}</span>}</span></td>
                {media.map(m => {
                  const v = mediaViews(r, m), url = r.posts.find(p => p.media === m)?.url
                  return <td key={m}>{!v.count ? <span className="rr-sub">–</span> : <a href={url} target="_blank" rel="noreferrer" aria-label={`${r.title} ${MEDIA_NAME[m]} 게시물 열기`}>{v.views == null ? noViews(r.at) : num(v.views)}</a>}</td>
                })}
              </tr>
            )
          })}</tbody>
        </table>
      )}
    </section>
  )
}

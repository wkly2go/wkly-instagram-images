// 배포완료 콘텐츠의 매체와 링크 (2026-12-24 대표 '어떤 매체애 배포했는지 링크와함께 표기하고') — 목록 · 제작 카드 · 영상 기록이 같이 씀
import { ExternalLink } from 'lucide-react'
import { postedGroups, type Review } from '../../lib/contentReview'

/** 매체마다 하나씩. 같은 매체에 여러 글이면 '홈페이지 12건'으로 묶어 모두 보기(onMore) */
export function PostedLinks({ item, onMore }: { item: Review; onMore: () => void }) {
  const groups = postedGroups(item)
  if (!groups.length) return <p className="rv-out rv-sub">주소가 적혀 있지 않습니다.</p>
  return (
    <p className="rv-out">
      {groups.map(g => g.links.length > 1 ? <button key={g.name} type="button" className="rv-link" onClick={onMore}>{g.name} {g.links.length}건</button>
        : g.links.length ? <a key={g.name} className="rv-link" href={g.links[0].url} target="_blank" rel="noreferrer" aria-label={`${item.title} ${g.name} 게시물 열기`}><ExternalLink size={13} aria-hidden="true" /> {g.name}</a>
        : <span key={g.name}>{g.name}</span>)}
    </p>
  )
}

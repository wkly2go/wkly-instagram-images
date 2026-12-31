// 백링크 기사 목록 셈 — 화면과 시험이 같이 씀
import type { BacklinkArticle, BacklinkStatus } from './backlinkApi'

/** 먼저 볼 것부터 */
export const sortBacklinks = (list: BacklinkArticle[]) => {
  const rank: Record<BacklinkStatus, number> = { '확인 대기': 0, '고칠 것': 1, 승인: 2, '쓰는 중': 3, 실패: 4, 게시함: 5, 내림: 6 }
  return [...list].sort((a, b) => rank[a.status] - rank[b.status] || b.created_at.localeCompare(a.created_at))
}

/** 매체마다 지금 준비하는 글 하나와 가장 최근에 실린 글 하나 */
export function outletPosts(key: string, list: BacklinkArticle[]): { draft?: BacklinkArticle; posted?: BacklinkArticle } {
  const mine = list.filter(a => a.outlet === key)
  return {
    draft: sortBacklinks(mine.filter(a => !['게시함', '내림', '실패'].includes(a.status)))[0],
    posted: mine.filter(a => a.status === '게시함' && a.posted_url).sort((a, b) => (b.posted_at ?? '').localeCompare(a.posted_at ?? ''))[0],
  }
}

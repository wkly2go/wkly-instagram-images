// 콘텐츠 제작실 › 드랍 규칙 (2026-12-23 대표 '인트라넷의 자료 삭제 가능하게만들어' · 2026-12-24 '드랍된 게시물은 별도로 표시하고 일주일지나면 삭제해' · 서버 content_trash_* 가 같은 기준으로 다시 확인)
export type TrashKind = 'video' | 'text' | 'studio' | 'review' | 'ad' | 'template' | 'trend' | 'popup' | 'story'
export interface TrashItem { kind: TrashKind; id: string; title: string; removed_at: string; removed_by: string | null; can: boolean; /** 저절로 지우는 때. 광고 · 템플릿은 없음 */ drop_at: string | null }
export const TRASH_LABEL: Record<TrashKind, string> = { video: '촬영 영상', text: '글', studio: '캐러셀과 릴스', review: '완성본', ad: '광고', template: '템플릿', trend: '트렌드 나우', popup: '팝업', story: '팝업 기사' }

type Me = { id: string; role: string }
const STUCK_MS = 40 * 60_000
/** 영상 요청: 요청한 사람과 관리자. 편집하는 중이면 안 됨 (40분 넘게 멈춘 것은 됨) */
export const canRemoveVideo = (me: Me, j: { created_by: string | null; status: string; claimed_at: string | null }, now = Date.now()) =>
  (me.role === 'admin' || j.created_by === me.id) && !(j.status === '편집 중' && !!j.claimed_at && now - new Date(j.claimed_at).getTime() < STUCK_MS)

/** 글: 발행한 것 · 광고 캠페인과 연결된 것은 지우지 않음 (이유를 돌려줌 · 지울 수 있으면 null) */
export function textKeepReason(g: { status: string; campaign_id: string | null; document: { versions?: { status: string; publication_url: string; external_id: string }[] } }): string | null {
  if (g.status === '발행 기록' || g.document.versions?.some(v => v.status === '발행' || v.publication_url || v.external_id)) return '발행한 글은 기록으로 남겨 지울 수 없습니다.'
  return g.campaign_id ? "광고 캠페인과 연결된 글입니다. 연결을 '미연결'로 저장한 뒤 지워 주세요." : null
}

/** 되돌린 뒤 어디에 있는지 */
export const restoredText = (k: TrashKind) => k === 'video' ? "되살렸습니다. 제작 › '릴스'에 있습니다." : k === 'text' ? "되살렸습니다. 제작 › '글'에 있습니다." : k === 'studio' ? '되살렸습니다. 만든 주의 제작 목록에 있습니다.' : k === 'trend' ? "되살렸습니다. 제작 › '트렌드 나우'에 있습니다." : k === 'popup' ? "되살렸습니다. 제작 › '팝업 스케줄'과 '팝업 아이템'에 있습니다." : k === 'ad' ? "되살렸습니다. '광고'에 있습니다." : k === 'template' ? "되살렸습니다. 제작 › '캐러셀'이나 '촬영 영상 편집'의 템플릿 목록에 있습니다." : '되살렸습니다. 드랍하기 전 단계에 있습니다.'

export const DROP_DAYS = 7
/** '12월 31일 삭제 (6일 남음)' — 한국 날짜 */
export function dropLabel(at: string, now = Date.now()): string {
  const day = (t: number) => Math.floor((t + 9 * 3600_000) / 86_400_000), t = Date.parse(at), left = day(t) - day(now), k = new Date(t + 9 * 3600_000)
  return t <= now ? '곧 삭제' : `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 삭제 (${left > 0 ? `${left}일 남음` : '오늘'})`
}

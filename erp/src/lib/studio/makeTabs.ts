// 제작 단계의 화면 (2026-12-26 대표 '제작형식은 모두 삭제하고 현재 대분류에 맞게 만들어' · '목적은 제작하는게 아니고 자동 생성이야')
//  첫 화면은 auto(한 주 자동 생성) 하나. 형식마다 있던 탭 줄은 없앴고, 나머지는 첫 화면의 '다른 매체'나 카드에서 들어가는 안쪽 화면이다
//  예전 주소(m=…)는 알림과 다른 화면의 링크가 쓰니 계속 열리게 둘 것. text(예전 글), six(확정 전 새 디자인 · 관리자)
export type MakeKind = 'auto' | 'list' | 'video' | 'carousel' | 'trend' | 'popup' | 'item' | 'interview' | 'letter' | 'backlink' | 'creative' | 'text' | 'six'
export const MAKE_NAMES: Record<Exclude<MakeKind, 'auto'>, string> = { list: '만들 목록', video: '릴스 작업', carousel: '캐러셀 작업', trend: '트렌드 원고', popup: '팝업 스케줄', item: '팝업 아이템', interview: '인터뷰 기사', letter: '더위클리 레터', backlink: '외부 기고', creative: '광고 소재', text: '예전 글', six: '확정 전 새 디자인' }
export const makePath = (k: MakeKind) => (k === 'auto' ? '/review?s=make' : `/review?m=${k}`)
/** 주소의 m 으로 화면을 정함. six 는 관리자만(디자인이 확정되면 모두) */
export function makeKind(query: URLSearchParams, six: boolean): MakeKind {
  const m = query.get('m')
  if (m && m in MAKE_NAMES && (m !== 'six' || six)) return m as MakeKind
  return query.get('week') || query.get('pick') ? 'carousel' : 'auto'
}
/** 광고 단계로 옮긴 '광고 기획 · 소재'(m=plan)의 새 주소. 캠페인과 주제는 그대로 넘김 */
export function planMoved(query: URLSearchParams): string {
  const q = new URLSearchParams(query)
  q.delete('m'); q.delete('s')
  return `/review?s=ads&tab=plan${q.size ? `&${q}` : ''}`
}

// 제작 단계의 화면 (2026-12-26 대표 '제작형식은 모두 삭제하고 현재 대분류에 맞게 만들어' · '목적은 제작하는게 아니고 자동 생성이야')
//  첫 화면은 auto(한 주 자동 생성) 하나. 형식마다 있던 탭 줄은 없앴고, 나머지는 맨 위 MAKE_NAV 나 카드에서 들어가는 화면이다
//  예전 주소(m=…)는 알림과 다른 화면의 링크가 쓰니 계속 열리게 둘 것. text(예전 글), six(확정하지 않은 여섯 디자인 · 닫음 — 2026-12-26 대표 '모든 디자인은 오늘 완성한 디자인으로')
export type MakeKind = 'auto' | 'home' | 'draft' | 'list' | 'legal' | 'design' | 'video' | 'carousel' | 'trend' | 'popup' | 'item' | 'article' | 'outreach' | 'interview' | 'letter' | 'backlink' | 'creative' | 'text' | 'six'
export const MAKE_NAMES: Record<Exclude<MakeKind, 'auto'>, string> = { home: '홈페이지 배포 상태', draft: '저절로 쓴 원고', list: '만들 목록', legal: '법률 검토', design: '디자인 가이드', video: '릴스 작업', carousel: '캐러셀 작업', trend: '트렌드 원고', popup: '팝업 스케줄', item: '팝업 아이템', article: '특집기사', outreach: '섭외', interview: '인터뷰 기사', letter: '더위클리 레터', backlink: '외부 기고', creative: '광고 소재', text: '예전 글', six: '확정 전 새 디자인' }
/** 제작 메뉴는 여기 한 곳. 준비와 콘텐츠 둘로만 나눔 (2027-01-01 대표 'Sns에 배포하는 콘텐츠는 모두 홈페이지에 더 디테일하게 작성해서 올라가야 상간에 홈페이를
 *  별도로 뺄 필요가 없어 모든 콘텐츠는 한곳에서 제작헌다' — 12월 27일의 SNS · 홈페이지 나누기는 이것으로 바뀜). 홈페이지 글은 편과 함께 나가고,
 *  올리는 상태(m=home)는 한 주 편성의 '배포 상태 보기'에서. 4 · 9 칸이라 수를 바꾸면 AutoWeek.css .mk 도 볼 것 */
export const MAKE_NAV: { name: string; items: { key: MakeKind; label: string }[] }[] = [
  { name: '준비', items: [{ key: 'outreach', label: '섭외' }, { key: 'list', label: '기획 목록' }, { key: 'legal', label: '법률 검토' }, { key: 'design', label: '디자인 가이드' }] },
  { name: '콘텐츠', items: [{ key: 'auto', label: '한 주 편성' }, { key: 'trend', label: '트렌드 원고' }, { key: 'interview', label: '인터뷰' }, { key: 'popup', label: '팝업 스케줄' }, { key: 'item', label: '팝업 아이템' }, { key: 'article', label: '특집기사' }, { key: 'letter', label: '뉴스레터' }, { key: 'backlink', label: '외부 기고' }, { key: 'creative', label: '광고 소재' }] },
]
export const makePath = (k: MakeKind) => (k === 'auto' ? '/review?s=make' : `/review?m=${k}`)
/** 주소의 m 으로 화면을 정함. six 는 확정(DESIGN_OPEN)하기 전에는 첫 화면으로 보냄 */
export function makeKind(query: URLSearchParams, six: boolean): MakeKind {
  const m = query.get('m')
  if (m && m in MAKE_NAMES && (m !== 'six' || six)) return m as MakeKind
  const p = query.get('p')   // 12월 27일 오전에 쓰던 주소 (s=make&p=home)
  if (p === 'home' || p === 'backlink' || p === 'letter') return p
  return query.get('week') || query.get('pick') ? 'carousel' : 'auto'
}
/** 광고 단계로 옮긴 '광고 기획 · 소재'(m=plan)의 새 주소. 캠페인과 주제는 그대로 넘김 */
export function planMoved(query: URLSearchParams): string {
  const q = new URLSearchParams(query)
  q.delete('m'); q.delete('s')
  return `/review?s=ads&tab=plan${q.size ? `&${q}` : ''}`
}

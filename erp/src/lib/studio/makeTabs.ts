// 제작 단계의 탭 (2026-12-25 대표 '여기에는 실제 집행하는 소재를 제작하는 실제 집행 제작실로 만들어 릴스를 제작하는 것을 포함해서' · '광고기획 소재는 삭제해')
//  실제로 나가는 콘텐츠 종류마다 하나씩만. 화면이 없는 종류는 넣지 말 것. 순서: 만들 목록 · 릴스 · 캐러셀 · 트렌드 나우 · 팝업 스케줄 · 팝업 아이템 · 인터뷰 기사 · 뉴스레터 · 백링크 기사 · 광고 소재
//  줄에 없는 화면도 예전 주소로는 열림: text(예전 글), six(확정 전 새 디자인 · 관리자)
export type MakeKind = 'list' | 'video' | 'carousel' | 'trend' | 'popup' | 'item' | 'interview' | 'letter' | 'backlink' | 'creative' | 'text' | 'six'
export const MAKE_TABS: { key: MakeKind; label: string }[] = [
  { key: 'list', label: '만들 목록' }, { key: 'video', label: '릴스' }, { key: 'carousel', label: '캐러셀' }, { key: 'trend', label: '트렌드 나우' }, { key: 'popup', label: '팝업 스케줄' }, { key: 'item', label: '팝업 아이템' }, { key: 'interview', label: '인터뷰 기사' }, { key: 'letter', label: '뉴스레터' }, { key: 'backlink', label: '백링크 기사' }, { key: 'creative', label: '광고 소재' },
]
export const makePath = (k: MakeKind) => (k === 'list' ? '/review?s=make' : `/review?m=${k}`)
/** 주소의 m 으로 화면을 정함. six 는 관리자만(디자인이 확정되면 모두) */
export function makeKind(query: URLSearchParams, six: boolean): MakeKind {
  const m = query.get('m')
  if (m === 'text' || (m === 'six' && six)) return m
  return MAKE_TABS.find(t => t.key === m)?.key ?? (query.get('week') || query.get('pick') ? 'carousel' : 'list')
}
/** 광고 단계로 옮긴 '광고 기획 · 소재'(m=plan)의 새 주소. 캠페인과 주제는 그대로 넘김 */
export function planMoved(query: URLSearchParams): string {
  const q = new URLSearchParams(query)
  q.delete('m'); q.delete('s')
  return `/review?s=ads&tab=plan${q.size ? `&${q}` : ''}`
}

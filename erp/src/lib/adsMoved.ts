// 광고·콘텐츠(/ads)는 콘텐츠 제작실로 합쳐짐 (2026-12-25 대표 '광고 콘텐츠를 제작실과 합치고 겹치는 내용은 삭제해' · '대시보드와 성과를 합치고, 리서치를 포함해 광고준비는 삭제한다')
//  예전 알림 · 즐겨찾기 · 저장된 링크가 /ads 를 계속 쓰므로 지우지 말 것. 탭마다 제작실의 새 자리로 잇는다.
export type AdsTab = 'posts' | 'summary' | 'platform' | 'charts' | 'daily-table' | 'daily' | 'boost' | 'tests' | 'autopilot' | 'team' | 'plan' | 'seo' | 'cite' | 'competitors' | 'overseas' | 'flow'
/** 제작실 단계마다의 안쪽 탭 (맨 앞이 처음 보이는 것) */
export const STAGE_TABS: Record<'board' | 'ads' | 'research', [AdsTab, string][]> = {
  board: [['posts', '한눈에'], ['summary', '광고 요약'], ['platform', '매체별'], ['charts', '추이'], ['daily-table', '일별 수치'], ['daily', '일일 보고']],
  ads: [['boost', '콘텐츠 광고'], ['tests', 'A/B 테스트'], ['autopilot', '자동 운영'], ['team', '운영팀 결재'], ['plan', '기획 자료']],
  research: [['seo', '검색 노출'], ['cite', '매체 인용 늘리기'], ['competitors', '경쟁사'], ['overseas', '해외 사례'], ['flow', '자동화 흐름']],
}
export type AdsStage = keyof typeof STAGE_TABS
export const stageOfTab = (tab: string | null) => (Object.keys(STAGE_TABS) as AdsStage[]).find(s => STAGE_TABS[s].some(([k]) => k === tab)) ?? null
/** 안쪽 탭의 주소. 단계의 첫 탭은 tab 을 적지 않음 */
export const stagePath = (tab: AdsTab) => { const s = stageOfTab(tab)!; return `/review?s=${s}${STAGE_TABS[s][0][0] === tab ? '' : `&tab=${tab}`}` }

/** 예전 /ads 주소를 새 자리로. 그 밖의 값(기간 · 매체 · 주제)은 그대로 넘김 */
export function adsMoved(query: URLSearchParams): string {
  const q = new URLSearchParams(query), old = q.get('tab'), id = q.get('id')
  q.delete('tab'); q.delete('id')
  const to = (path: string) => (q.size ? `${path}${path.includes('?') ? '&' : '?'}${q}` : path)
  if (old === 'content') return to('/review?m=text')
  if (old === 'video' || old === 'interview') return to(`/review?m=${old}`)
  if (old === 'studio') { if (id) q.set('plan', id); return to(stagePath('plan')) }
  const tab = stageOfTab(old) ? (old as AdsTab) : q.get('period') || q.get('platform') ? 'summary' : 'posts'
  return to(stagePath(tab))
}

/** 인사관리 탭 (주소 /hr?tab=…) — 모르는 값이면 첫 탭 */
export const HR_TABS = [['members', '팀원'], ['leave', '휴가 · 연차'], ['attendance', '근태'], ['intern', '인턴'], ['docs', '서류'], ['pay', '급여명세서'], ['duty', '법정 의무']] as const
export type HrTab = (typeof HR_TABS)[number][0]
export const hrTab = (v: string | null): HrTab => HR_TABS.find(([k]) => k === v)?.[0] ?? 'members'
/** 월간 근태를 열던 예전 주소(/team?tab=attendance&month=2026-12)의 새 자리 · 아니면 null */
export const monthMoved = (q: URLSearchParams): string | null => {
  const m = q.get('month')
  return q.get('tab') === 'attendance' && m && /^\d{4}-\d{2}$/.test(m) ? `/hr?tab=attendance&month=${m}` : null
}

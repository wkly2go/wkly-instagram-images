// 한 주 편성표: 저절로 만들 30편의 자리와 촬영한 지역만큼의 ROUTE (2026-12-26 대표 '내가 원하는 제작소의 목적은 제작하는게 아니고 자동 생성이야' · 17:47 '배포는 오전 10시 이후에 진행해' · 17:43 '트랜드 나우는 매일 업로드해')
//  - DB auto_slots 에 요일마다 이 자리가 생기고 서버 함수 auto-make 가 자료를 찾아 채움. 자리를 바꾸면 다음 주부터 새 자리로 만들어짐
//  - 10시보다 이른 시각을 넣지 말 것
export type Line = 'trend' | 'tour' | 'interview' | 'venue' | 'curation' | 'howto' | 'route' | 'tips' | 'spot'
export type Group = 'trend' | 'tour' | 'whats' | 'howto'
export interface Plan { /** 0 = 월요일 */ d: number; hm: string; line: Line; /** 같은 시리즈 안의 갈래 */ form: string }
export interface AutoSpot extends Omit<Plan, 'd'> { day: string }

export const GROUPS: { key: Group; name: string; lines: Line[] }[] = [
  { key: 'trend', name: 'TREND NOW', lines: ['trend'] },
  { key: 'tour', name: '팝업순례', lines: ['tour'] },
  { key: 'whats', name: 'WHAT’S', lines: ['curation', 'tips', 'spot', 'route', 'interview', 'venue'] },
  { key: 'howto', name: 'HOW TO', lines: ['howto'] },
]
export const isReelLine = (l: Line) => l === 'curation' || l === 'route' || l === 'tips' || l === 'spot'
/** 화면에 적는 이름. 대분류를 늘 함께 적음 */
export function lineName(line: Line, form = ''): string {
  const g = GROUPS.find(x => x.lines.includes(line))!
  return [g.name, g.key === 'whats' ? line.toUpperCase() : '', form === LINKED ? '' : form].filter(Boolean).join(' ')
}
/** 같은 시각에 쉬는 편이 있어 옆에 이어 둔 완성본의 form (DB private.auto_slot_link). 이름에는 적지 않음 */
export const LINKED = '완성본'
/** 매달 마지막 날의 월말 결산 (2026-12-31 대표 '1월부터는 월말 결산자료도 만들어'). 다른 편이 없는 14시 */
export const MONTHLY = '월말 결산'
const FIRST_MONTHLY = '2027-01-31'
/** WHAT’S 와 HOW TO 안의 시리즈 (2026-12-27 대표 '왓츠와 하우투의 콘텐츠들을 제작소에서 구분해줘') */
export interface Series { line: Line; form: string; name: string; about: string }
const one = (line: Line, about: string, form = ''): Series => ({ line, form, name: lineName(line, form), about })
export const SERIES: Partial<Record<Group, Series[]>> = {
  whats: [
    one('interview', '브랜드 인터뷰'), one('tips', '현장에서 배우는 방법'),
    one('venue', '새로 소개하는 대관 공간'), one('spot', '이번 주 포토 스팟'),
    one('route', '찍은 지역을 걷는 코스와 맛집'), one('curation', '고른 팝업 한 곳'),
  ],
  howto: [one('howto', '이벤트존·굿즈&기프트', 'PLAY'), one('howto', '포토스팟', 'PHOTO ZONE'), one('howto', 'VMD·인포데스크', 'DISPLAY'), one('howto', '외부파사드·사인물·옥외광고', 'ENTRANCE'), one('howto', '한 달 팝업 아이템 결산', MONTHLY)],
}
/** 한 주 화면에서 시리즈를 늘어놓는 순서 (2026-12-31 대표 '콘텐츠 가로로 배치해'): 카드는 가로로 이어 놓고, 남은 칸에 꼭 맞는 시리즈를 먼저 두어 빈칸이 마지막 줄에만 남게. 맨 앞 시리즈는 늘 그대로 */
export function shelf(counts: number[], cols: number): number[] {
  const rest = counts.map((_, i) => i), out: number[] = []
  for (let left = cols; rest.length;) {
    const hit = out.length ? [rest.findIndex(i => counts[i] === left), rest.findIndex(i => counts[i] < left), 0].find(x => x >= 0)! : 0
    const [i] = rest.splice(hit, 1)
    out.push(i); left = cols - ((cols - left + counts[i]) % cols)
  }
  return out
}
export const inSeries = (x: Series, s: { line: Line; form: string }) => s.line === x.line && (!x.form || s.form === x.form)
const days = (list: number[], hm: string, line: Line, form = ''): Plan[] => list.map(d => ({ d, hm, line, form }))
export const WEEK: Plan[] = [
  ...days([0, 1, 2, 3, 4, 5, 6], '10:00', 'trend'),
  ...['성수', '여의도', '홍대'].flatMap(r => days([0], '15:00', 'tour', r)),
  ...days([2, 3, 4], '15:00', 'interview'),
  ...days([1, 3], '12:00', 'venue'), ...days([2], '17:00', 'venue'),
  ...days([1], '15:00', 'howto', 'PLAY'), ...days([2], '12:00', 'howto', 'PHOTO ZONE'), ...days([3], '17:00', 'howto', 'DISPLAY'), ...days([4], '12:00', 'howto', 'ENTRANCE'),
  // ROUTE 는 여기에 없음: 금요일 21시 고정이고, 지난 금요일부터 팝업 두 곳 이상 찍은 지역마다 자리가 생김 (autoMake.ts routeAreas · DB auto_routes_sync · 2026-12-31 대표 '성수 뿐만아니라 홍대 여의 잠실등을 취재분이 있으면 제작하고')
  // 금요일 21시를 ROUTE 에 내준 CURATION 한 편은 토요일 15시로 (ROUTE 가 쓰던 자리)
  ...days([0, 1, 2, 3, 6], '21:00', 'curation'), ...days([4, 6], '18:00', 'curation'), ...days([5], '15:00', 'curation'),
  ...days([5], '12:00', 'tips'), ...days([5], '21:00', 'spot'),
]
const dayAfter = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
/** 월요일 날짜를 받아 그 주의 자리를 시각 순으로. 달의 마지막 날이 든 주에는 월말 결산이 하나 더 있음 */
export function weekSpots(monday: string): AutoSpot[] {
  const last = [0, 1, 2, 3, 4, 5, 6].map(n => dayAfter(monday, n)).find(d => dayAfter(d, 1).endsWith('-01') && d >= FIRST_MONTHLY)
  return [...WEEK.map(({ d, ...p }) => ({ ...p, day: dayAfter(monday, d) })), ...(last ? [{ day: last, hm: '14:00', line: 'howto' as const, form: MONTHLY }] : [])].sort((a, b) => `${a.day}${a.hm}`.localeCompare(`${b.day}${b.hm}`))
}
/** 올라가는 매체. 피드는 인스타그램만(reelPublish.ts publishTo 와 같음) */
export const outlets = (l: Line) => (isReelLine(l) ? ['인스타그램', '유튜브 쇼츠', '틱톡'] : ['인스타그램'])

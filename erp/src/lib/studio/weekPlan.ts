// 한 주 편성표: 저절로 만들 31편의 자리 (2026-12-26 대표 '내가 원하는 제작소의 목적은 제작하는게 아니고 자동 생성이야' · 17:47 '배포는 오전 10시 이후에 진행해' · 17:43 '트랜드 나우는 매일 업로드해')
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
export const isReelLine = (l: Line) => l === 'curation' || l === 'tips' || l === 'spot'
/** 화면에 적는 이름. 대분류를 늘 함께 적음 */
export function lineName(line: Line, form = ''): string {
  const g = GROUPS.find(x => x.lines.includes(line))!
  return [g.name, g.key === 'whats' ? line.toUpperCase() : '', form].filter(Boolean).join(' ')
}
const days = (list: number[], hm: string, line: Line, form = ''): Plan[] => list.map(d => ({ d, hm, line, form }))
export const WEEK: Plan[] = [
  ...days([0, 1, 2, 3, 4, 5, 6], '10:00', 'trend'),
  ...['성수', '여의도', '홍대'].flatMap(r => days([0], '15:00', 'tour', r)),
  ...days([2, 3, 4], '15:00', 'interview'),
  ...days([1, 3], '12:00', 'venue'), ...days([2], '17:00', 'venue'),
  ...days([1], '15:00', 'howto', 'PLAY'), ...days([2], '12:00', 'howto', 'PHOTO ZONE'), ...days([3], '17:00', 'howto', 'DISPLAY'), ...days([4], '12:00', 'howto', 'ENTRANCE'),
  ...days([6], '12:00', 'route'),
  ...days([0, 1, 2, 3, 4, 6], '21:00', 'curation'), ...days([4, 6], '18:00', 'curation'),
  ...days([5], '12:00', 'tips'), ...days([5], '21:00', 'spot'),
]
/** ROUTE 가 걷는 동네: 홍대와 성수를 한 주씩 번갈아 (2027-01-04 주가 홍대 · 2026-12-26 대표 '루트에는 성수와 홍대 팝업 순례를 하는 코스로') */
export const routeArea = (monday: string) => (Math.round((Date.parse(`${monday}T00:00:00Z`) - Date.parse('2027-01-04T00:00:00Z')) / (7 * 86400_000)) % 2 ? '성수' : '홍대')
/** 월요일 날짜를 받아 그 주의 자리를 시각 순으로 */
export const weekSpots = (monday: string): AutoSpot[] => WEEK.map(({ d, ...p }) => ({ ...p, form: p.line === 'route' ? routeArea(monday) : p.form, day: new Date(Date.parse(`${monday}T00:00:00Z`) + d * 86400_000).toISOString().slice(0, 10) }))
  .sort((a, b) => `${a.day}${a.hm}`.localeCompare(`${b.day}${b.hm}`))
/** 올라가는 매체. 피드는 인스타그램만(reelPublish.ts publishTo 와 같음) */
export const outlets = (l: Line) => (isReelLine(l) ? ['인스타그램', '유튜브 쇼츠', '틱톡'] : ['인스타그램'])

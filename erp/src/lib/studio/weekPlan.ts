// 한 주 편성표: 저절로 만들 32편의 자리 (2026-12-26 대표 '내가 원하는 제작소의 목적은 제작하는게 아니고 자동 생성이야' · 17:47 '배포는 오전 10시 이후에 진행해' · 17:43 '트랜드 나우는 매일 업로드해')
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
/** WHAT’S 와 HOW TO 안의 시리즈 (2026-12-27 대표 '왓츠와 하우투의 콘텐츠들을 제작소에서 구분해줘'). 네 칸씩 채워지는 순서라 바꿀 때는 wide 의 합을 볼 것 */
export interface Series { line: Line; form: string; name: string; about: string; /** 넓은 화면의 네 칸 가운데 몇 칸 */ wide: 1 | 3 | 4 }
const one = (line: Line, about: string, wide: Series['wide'], form = ''): Series => ({ line, form, name: lineName(line, form), about, wide })
export const SERIES: Partial<Record<Group, Series[]>> = {
  whats: [
    one('interview', '브랜드 인터뷰', 3), one('tips', '현장에서 배우는 방법', 1),
    one('venue', '새로 소개하는 대관 공간', 3), one('spot', '이번 주 포토 스팟', 1),
    one('route', '성수와 홍대를 걷는 코스와 맛집', 4), one('curation', '고른 팝업 한 곳', 4),
  ],
  howto: [one('howto', '참여 코너', 1, 'PLAY'), one('howto', '포토존', 1, 'PHOTO ZONE'), one('howto', '진열', 1, 'DISPLAY'), one('howto', '입구와 간판', 1, 'ENTRANCE')],
}
export const inSeries = (x: Series, s: { line: Line; form: string }) => s.line === x.line && (!x.form || s.form === x.form)
const days = (list: number[], hm: string, line: Line, form = ''): Plan[] => list.map(d => ({ d, hm, line, form }))
export const WEEK: Plan[] = [
  ...days([0, 1, 2, 3, 4, 5, 6], '10:00', 'trend'),
  ...['성수', '여의도', '홍대'].flatMap(r => days([0], '15:00', 'tour', r)),
  ...days([2, 3, 4], '15:00', 'interview'),
  ...days([1, 3], '12:00', 'venue'), ...days([2], '17:00', 'venue'),
  ...days([1], '15:00', 'howto', 'PLAY'), ...days([2], '12:00', 'howto', 'PHOTO ZONE'), ...days([3], '17:00', 'howto', 'DISPLAY'), ...days([4], '12:00', 'howto', 'ENTRANCE'),
  // ROUTE 는 두 동네를 매주 한 편씩, 릴스로 (2026-12-26 대표 '루트는 홍대와 성수 두군데 촬영을 하면 2개로 만들 수 있어' · 카드에서 '릴스 두 편'). 금요일에 찍어 토요일에 두 편 다 (2026-12-27 대표 '금요일 촬영본을 제작해서 토요일에 두편 배포해')
  ...days([5], '15:00', 'route', '성수'), ...days([5], '18:00', 'route', '홍대'),
  ...days([0, 1, 2, 3, 4, 6], '21:00', 'curation'), ...days([4, 6], '18:00', 'curation'),
  ...days([5], '12:00', 'tips'), ...days([5], '21:00', 'spot'),
]
/** 월요일 날짜를 받아 그 주의 자리를 시각 순으로 */
export const weekSpots = (monday: string): AutoSpot[] => WEEK.map(({ d, ...p }) => ({ ...p, day: new Date(Date.parse(`${monday}T00:00:00Z`) + d * 86400_000).toISOString().slice(0, 10) }))
  .sort((a, b) => `${a.day}${a.hm}`.localeCompare(`${b.day}${b.hm}`))
/** 올라가는 매체. 피드는 인스타그램만(reelPublish.ts publishTo 와 같음) */
export const outlets = (l: Line) => (isReelLine(l) ? ['인스타그램', '유튜브 쇼츠', '틱톡'] : ['인스타그램'])

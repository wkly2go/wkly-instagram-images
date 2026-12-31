// 종류마다의 제작 규칙 한 곳 (2026-12-31 대표 '최종 배포하는 것들을 모두 규칙으로 저장해서 인트라넷에서 바로 제작 가능하게만들어')
//  - 실제로 올린 편에서 뽑은 장수 · 길이 · 글 · 태그. 저절로 만드는 코드(autoMake.ts) · 릴스 요청(VideoEdits) · 배포 앞 확인(AutoWeek) · '제작 규칙' 창이 모두 여기를 읽는다
//  - 올리는 시각과 매체는 weekPlan.ts, 디자인은 classicModel.ts · reelSeries.ts 에 있으니 여기에 겹쳐 적지 말 것
//  - 새 형식은 대표가 확정한 뒤에만 RULES 로 옮긴다 (그 전에는 WAITING). 서버 함수도 읽으니 화면 부품을 끌어오지 말 것
import { BODY_TAGS } from './tags.ts'
import type { Line } from './weekPlan.ts'

/** 완성본의 빠르기와 배경음악. 맥 처리기 reel/make.py 가 지시서 look 에서 읽음 (편집 화면의 시간표는 원래 빠르기) */
export interface Pace { speed?: number; music?: 'arpent' }
export interface MakeRule {
  line: Line
  /** 캐러셀 장수 [적어도, 많아도] · 릴스 길이는 seconds */ pages?: [number, number]; /** 바로 만들기로 열 때의 장 차례 */ kinds?: string[]
  /** 릴스 요청 길이 */ seconds?: 20 | 30 | 45
  order: string; /** 게시 글 길이 (글자) */ text?: [number, number]; words: string
  /** 규칙을 뽑은 근거 */ from: string
}
const reps = (k: string, n: number) => Array.from({ length: n }, () => k)
/** 모든 릴스의 빠르기와 음악: 12월 31일 홍대 · 영등포 편을 그대로 (같은 날 대표 '이렇게 제작되도록 규칙으로 저장해' · '다음 릴스도 동일한 퀄리티로 만들어') */
export const PACE: Pace = { speed: 1.15, music: 'arpent' }
export const PACE_NOTE = `나레이션과 화면을 ${PACE.speed}배 빠르게, 신나는 음악을 말소리보다 훨씬 작게`
export const RULES: MakeRule[] = [
  { line: 'trend', pages: [9, 9], kinds: ['search2', ...reps('tall2', 6), 'insight2', 'end2'], order: '검색창 표지, 사례 여섯 장, 인사이트, 끝 장', text: [280, 460], words: '무엇이 뜨는지, 가 볼 공간, 출처', from: '12월 27일부터 올린 편' },
  { line: 'tour', pages: [6, 10], kinds: ['map2', 'crowd2', ...reps('popup2', 7), 'end2'], order: '지도 표지, 혼잡도, 팝업 일곱 곳까지, 끝 장', text: [1100, 1320], words: '팝업마다 기간, 시간, 장소', from: '12월 28일 세 편' },
  { line: 'interview', pages: [8, 13], kinds: ['cover2', ...reps('photo2', 3), ...reps('qa2', 4), 'end2'], order: '표지, 브랜드 사진, 질문과 답 넷, 끝 장', text: [630, 1070], words: '답변은 받은 글 그대로, 사진은 겹치지 않게', from: '12월 31일 텐바이텐, 쿵야' },
  { line: 'venue', pages: [5, 9], kinds: ['cover2', ...reps('spec2', 3), 'end2'], order: '표지, 공간 사진과 설명 세 장, 끝 장', text: [340, 380], words: '위치, 크기, 어울리는 행사', from: '12월 29일부터 세 편' },
  // 장 차례는 제작실이 새로 여는 기본 판을 그대로 따름 (주간 결산 판은 classicModel.ts START.howto 가 정함)
  { line: 'howto', pages: [8, 10], order: '표지(배포하는 월과 주), 한 주 결산 숫자, 한눈에 보기, 아이템 여섯, 끝 장', words: '앞 주에 홈페이지에 올린 팝업 아이템을 여덟 분류에서 골라 소개. 글과 사진 출처는 홈페이지 글 그대로. 홈페이지 글은 그 주 아이템 전체를 견줘 더 자세하게', from: '12월 31일 대표 확정, 1월 1일부터' },
  { line: 'curation', seconds: 30, order: '커버, 여는 말, 이름과 입구, 볼 것 셋, 가는 정보, 닫는 말', text: [210, 260], words: '고른 까닭, 기간, 장소', from: '12월 27일부터 올린 편' },
  { line: 'route', seconds: 45, order: '커버(그 코스를 한마디로 묶는 문구와 끝나는 날), 한 동네의 팝업 두 곳에서 네 곳까지 걷는 순서대로, 중간에 맛집', text: [200, 230], words: '걷는 순서와 곳마다 한 줄', from: '12월 31일 홍대 · 영등포' },
  { line: 'tips', seconds: 20, order: '커버, 따라 할 단계 셋 (한 장면에 하나)', words: '단계마다 한 줄', from: '12월 26일 확정 디자인' },
  { line: 'spot', seconds: 20, order: '커버, 서는 자리, 찍는 방향, 찍은 모습', words: '서는 자리와 시간대', from: '12월 26일 확정 디자인' },
]
export const ruleOf = (line: Line) => RULES.find(r => r.line === line)!
/** 매달 트렌드 결산 (12월호). 매달 1일에 저절로 올리는 것은 아직 정하지 않음: 여기서 만들고 검수자가 배포 */
export const MONTHLY = {
  name: '월간 트렌드 결산', pages: [10, 10] as [number, number], kinds: ['search2', ...reps('tall2', 7), 'insight2', 'end2'],
  order: '검색창 표지, 전체 편수, 흐름 여섯 장, 인사이트, 끝 장', words: '질문 한 줄, 기간과 편수, 여섯 흐름, 홈페이지 결산 안내',
  source: '그달 홈페이지에 공개한 트렌드 글만. 여섯 흐름의 편수를 더하면 전체와 같게', when: '12월호는 1월 1일 15시, 인스타그램. 홈페이지는 같은 날 10시 이후', from: '12월호',
}
/** 인스타그램과 홈페이지에 함께 올리는 모든 콘텐츠. 짧은 글은 auto-writer/rules.ts postIssues 가 막음 (2026-12-31 대표 '인스타그램보다 홈페이지의 내용이 더 디테일하고 인싸이트가 있어야해'). 인스타그램 글을 그대로 옮기지 않음 */
export const HOMEPAGE = {
  name: '홈페이지 글', rule: '인스타그램보다 더 자세하고 인사이트가 있게',
  more: ['인스타그램에서 줄인 사실, 숫자, 사례', '왜 그런지, 무엇이 다른지 견주어 본 내용', '내 기획에 옮기는 방법', '방문 정보와 출처'],
  never: '인스타그램 글을 그대로 옮기지 않기. 자료에 없는 내용은 지어내지 않기',
}
/** 아직 확정하지 않아 규칙에 넣지 않은 것. 확정하면 RULES 로 옮김 */
export const WAITING = ['HOW TO 월말 결산 (1월부터)', '브랜드 인터뷰 결산', '상반기 · 하반기 결산', '월별 상권 분석', '유튜브 가로 영상']

export const tagsIn = (caption: string) => (caption.match(/(^|\s)#[^\s#]+/g) ?? []).length
/** 배포하기 전에 규칙과 다른 점. 막지는 않고 알리기만 함 */
export function offRule(line: Line, made: { pages?: number; caption: string }): string[] {
  const r = ruleOf(line), out: string[] = [], n = made.pages, tags = tagsIn(made.caption)
  if (r.pages && n && (n < r.pages[0] || n > r.pages[1]) && !(line === 'trend' && n === MONTHLY.pages[0])) out.push(`${n}장입니다. 제작 규칙은 ${pagesText(r.pages)}입니다.`)
  if (tags > BODY_TAGS) out.push(`해시태그가 ${tags}개입니다. 제작 규칙은 본문에 ${BODY_TAGS}개까지입니다.`)
  return out
}
export const pagesText = ([a, b]: [number, number]) => (a === b ? `${a}장` : `${a}~${b}장`)

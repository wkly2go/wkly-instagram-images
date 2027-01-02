// 제작소 '디자인 가이드'에 보이는 글과 값 (2027-01-02 대표 '제작소에 디자인사용가이드라인을 만들어 디자인 시스템 내용을 포함시켜')
//  - 디자인은 2026-12-26 대표 '전체 확정'과 그 뒤의 지시(12-31 HOW TO · 인터뷰 · ROUTE 표지, 2027-01-02 릴스 로고)를 모은 것. 나중 지시가 우선
//  - 값은 그리는 코드(series.ts · brush.ts · reelSeries.ts)와 같아야 함: tests/design-guide.test.ts 가 견줌
//  - 장 수와 차례는 makeRules.ts, 올리는 때는 weekPlan.ts, 사진을 써도 되는지는 legal.ts 에 있으니 여기에 겹쳐 적지 말 것 · 실제 팝업 이름을 적지 말 것
import type { ClassicKey } from './classicModel.ts'

/** 1080 × 1440 피드의 높이와 여백 */
export const GRID = { w: 1080, h: 1440, side: 66, logo: 110, title: 206, titleEnd: 550, end: 1330, check: 24, edge: 12, drop: 12 }
export const COLORS: { name: string; value: string; use: string }[] = [
  { name: '노랑', value: '#ffff00', use: '시리즈 낱말, 끝 장, 인터뷰 바탕' },
  { name: '진한 노랑', value: '#ffeb00', use: '안쪽 장의 강조, 테두리와 체크' },
  { name: '라임', value: '#ccff00', use: '팝업순례의 글, 판, 체크' },
  { name: '검정', value: '#000000', use: '글자, 상자 테두리' },
  { name: '흰색', value: '#ffffff', use: '상자, 사진 위 글자' },
  { name: '성수 파랑', value: '#1d44f2', use: '팝업순례 성수 바탕' },
  { name: '여의도 초록', value: '#23833f', use: '팝업순례 여의도 바탕' },
  { name: '홍대 분홍', value: '#ff39b9', use: '팝업순례 홍대 바탕' },
]
export const TYPE: { where: string; size: string; font: string }[] = [
  { where: '표지 큰 제목', size: '92 ~ 112', font: '프리텐다드 굵게' },
  { where: '안쪽 장 큰 제목', size: '80 ~ 96', font: '프리텐다드 굵게, 두 줄까지' },
  { where: '상자 안 본문', size: '34 ~ 43', font: '프리텐다드 굵게 (인터뷰 답변은 노토 산스)' },
  { where: '출처와 사진 설명', size: '22 ~ 30', font: '프리텐다드' },
  { where: '맨 위 작은 줄', size: '19 ~ 21', font: '스페이스 모노, 제트브레인스 모노' },
]
export const SPACE: { name: string; value: string; note: string }[] = [
  { name: '크기', value: '1080 × 1440', note: '피드. 릴스는 1080 × 1920' },
  { name: '좌우 여백', value: `${GRID.side}`, note: '글, 상자, 지도의 그림자까지 이 안에' },
  { name: '로고', value: `위에서 ${GRID.logo}`, note: '가운데. 왼쪽은 THE WEEKLY DATA, 오른쪽은 올리는 날짜' },
  { name: '제목', value: `${GRID.title} ~ ${GRID.titleEnd}`, note: '모든 시리즈가 같은 높이' },
  { name: '마지막 글과 상자', value: `${GRID.end} 까지`, note: '아래 110은 늘 비움' },
  { name: '체크', value: `한 칸 ${GRID.check}, 두 줄`, note: '안쪽 장의 맨 아래에만' },
  { name: '테두리', value: `${GRID.edge}`, note: '안쪽 장에만. 인터뷰는 테두리 없이 검정 체크만' },
  { name: '겹친 상자', value: '두 겹까지', note: '그림자는 오른쪽 아래. 성수 순례만 왼쪽 아래' },
]

/** 안 되는 예에 덧그리는 것. check 표지에 체크 · low 아래 여백에 글 · blur 순례에 흐림 · stack 세 겹 상자 · wide 여백 밖 상자 */
export type Flaw = 'check' | 'low' | 'blur' | 'stack' | 'wide'
export interface Pair { page: number; flaw: Flaw; ok: string; no: string }
export interface Part { key: 'common' | Exclude<ClassicKey, 'free' | 'route'> | 'reel'; name: string; line: string; rules: [string, string][]; pair?: Pair; ok: string[]; no: string[] }
export const PARTS: Part[] = [
  { key: 'common', name: '공통', line: '모든 게시물이 지키는 것입니다. 제작실에서 만들면 저절로 들어갑니다.', rules: [
    ['표지', '맨 위 줄, 시리즈 이름, 제목. 체크는 넣지 않음'],
    ['안쪽 장', '제목은 위, 내용은 아래 흰 상자. 맨 아래에 체크 두 줄'],
    ['끝 장', '시리즈 색 바탕에 글 두 줄, 가운데 로고, 맨 아래 홈페이지와 계정. 모두 가운데 맞춤'],
    ['사진', '화면 가득. 위아래 끝만 옅게 어둡게'],
  ], ok: ['글을 짧게 줄여 칸 안에 넣기', '사진의 주인공이 제목과 상자 사이에 오게 자리 옮기기', '강조는 한 장에 한 곳만'], no: ['글자를 줄여 가며 길게 쓰기', '정해진 색 밖의 색을 쓰기', '로고의 색, 비율, 자리를 바꾸기', '키비주얼을 자르거나 글자를 얹기'] },
  { key: 'trend', name: 'TREND NOW', line: '무엇이 뜨는지 검색하듯 여는 시리즈입니다.', rules: [
    ['표지', '노란 테두리 검색창에 검색어, 그 아래 질문 한 줄. 오른쪽 아래 TREND NOW'],
    ['안쪽 장', '가득 찬 사진, 위에 제목 두 줄, 아래 흰 상자에 세 줄'],
    ['자료 줄', '기사를 낸 외부 매체 이름만'],
  ], pair: { page: 0, flaw: 'check', ok: '표지는 사진과 글만', no: '표지 아래에 체크 띠 넣기' }, ok: ['검색어는 열 자 안팎으로', '숫자가 있으면 큰 숫자 장으로'], no: ["자료 줄에 '더위클리'를 적기", 'TREND NOW 낱말을 기울이기'] },
  { key: 'tour', name: '팝업순례', line: '동네마다 바탕색이 다른 지도 시리즈입니다.', rules: [
    ['표지', '동네 색 바탕에 라임 제목판과 지도. 핀과 이름표는 지도 안에'],
    ['안쪽 장', '브랜드 키비주얼을 그대로, 아래에 기간과 장소 표'],
    ['색', '성수 파랑, 여의도 초록, 홍대 분홍. 글과 체크는 라임'],
  ], pair: { page: 2, flaw: 'blur', ok: '키비주얼을 또렷하게 그대로', no: '위아래를 흐리거나 어둡게 하기' }, ok: ['키비주얼 옆에 출처 계정 적기', '혼잡도는 올리는 날 아침 것으로'], no: ['바탕 전체를 체크로 채우기', '키비주얼을 자르거나 색을 바꾸기'] },
  { key: 'interview', name: 'INTERVIEW', line: '브랜드가 보낸 사진과 답변만 쓰는 시리즈입니다.', rules: [
    ['표지', "What's 상자와 브랜드 이름, 아래 흰 상자에 답변에서 뽑은 말. 담당 부서와 이름은 오른쪽 위에 작게"],
    ['안쪽 장', '노란 바탕. 사진은 둥근 틀, 답변은 흰 상자, 한 장에 문답 하나'],
    ['체크', '검정 체크만. 테두리는 없음'],
  ], pair: { page: 0, flaw: 'stack', ok: '아래 상자는 두 겹까지', no: '상자를 세 겹으로 쌓기' }, ok: ['중요한 문장 하나만 굵게', '답이 길면 장을 나누기', '캐릭터가 잘리지 않게 줄이기'], no: ['답변을 줄이거나 고쳐 쓰기', '같은 사진을 두 번 쓰기', '양 끝 맞춤으로 자간을 벌리기'] },
  { key: 'venue', name: 'VENUE', line: '새로 연 공간 한 곳만 소개하는 시리즈입니다.', rules: [
    ['표지', "What's 상자와 공간 이름, 노란 이름표에 넓이나 인원"],
    ['안쪽 장', '제목 두 줄과 아래 흰 상자에 항목 표 (다섯 줄까지)'],
    ['도면', '흰 상자 안에 나란히 두 장까지'],
  ], pair: { page: 1, flaw: 'low', ok: '마지막 상자가 아래 여백 위에서 끝남', no: '아래 여백에 글을 더 적기' }, ok: ['넓이, 층고, 전기처럼 확인한 숫자만', '공간이 넓게 보이는 사진을 표지로'], no: ['대관료를 적기', '한 편에 여러 공간을 모으기'] },
  { key: 'howto', name: 'HOW TO', line: '한 주의 팝업 아이템을 열 장으로 모으는 시리즈입니다.', rules: [
    ['표지', "사진 한 장과 '몇 월 몇째주 팝업하우투'. 흰 칸에 아이템 셋"],
    ['안쪽 장', '한 주 결산 숫자, 한눈에 보기, 아이템 한 곳씩'],
    ['아이템 장', '노란 이름표에 홈페이지 분류, 아래 흰 상자에 설명과 출처'],
  ], pair: { page: 3, flaw: 'wide', ok: '상자가 좌우 여백 안에', no: '상자를 화면 끝까지 넓히기' }, ok: ['사진 출처는 홈페이지 글에 적힌 그대로', '분류 이름은 홈페이지와 똑같이'], no: ["출처를 모르는 사진에 '사진 더위클리' 적기", '번호로 만드는 방법을 나열하던 예전 모양'] },
  { key: 'reel', name: '릴스', line: 'CURATION, ROUTE, TIPS, SPOT이 같은 틀을 씁니다.', rules: [
    ['차례', '커버, 움직이는 장면과 질문, 본문, 노란 끝 화면'],
    ['로고', '장면 위에 작게만. 로고만 나오는 화면은 없음'],
    ['글자', '장면마다 다른 제목 두 줄. 자리는 늘 같은 곳, 자막은 그 아래'],
    ['소리', '나레이션 1.15배, 음악은 말소리보다 훨씬 작게'],
  ], ok: ['방문객 얼굴은 모두 가리기', 'ROUTE 커버 상자에는 그 코스를 한마디로 묶는 말', 'TIPS는 한 장면에 단계 하나'], no: ['본문 영상의 위아래를 흐리기 (커버에만)', '가격이 보이는 장면', "'최초', '유일' 같은 말"] },
]
/** 가이드에 그리는 장 (지금 모양의 견본에서 몇 번째 장인지) */
export const SHOW: Record<'trend' | 'tour' | 'interview' | 'venue' | 'howto', number[]> = { trend: [0, 1, 7, 8], tour: [0, 1, 2, 9], interview: [0, 1, 5, 9], venue: [0, 1, 6, 8], howto: [0, 1, 2, 3, 9] }
/** 릴스 커버 견본의 글. 어느 팝업도 아닌 예시 */
export const REEL_SAMPLES = [
  { style: 'curation', name: '팝업 이름', tags: [], lines: ['고른 까닭 한 줄', '기간과 장소', '볼 것 한 가지'] },
  { style: 'route', name: '성수 한 바퀴', tags: ['첫째 팝업', '둘째 팝업', '맛집', '넷째 팝업'], lines: ['코스를 묶는 한마디', '끝나는 날'] },
  { style: 'tips', name: '얻는 것', tags: ['먼저 할 것', '다음 할 것', '마지막'], lines: ['한 줄 약속', '기간과 장소'] },
  { style: 'spot', name: '이번 주 자리', tags: ['자리 이름'], lines: ['여기 서세요', '찍는 방향', '좋은 시간대'] },
] as const
/** 사람이 쓰는 차례 */
export const USE = ['제작 › 한 주 편성에서 편을 엽니다. 디자인은 이미 입혀져 있습니다.', '글과 사진만 바꿉니다. 칸이 넘치면 글을 줄입니다.', '사진은 끌어서 자리를 맞춥니다. 제목과 상자에 얼굴이나 제품이 가리지 않게 합니다.', "장을 직접 옮기거나 새로 그렸으면 이 가이드의 여백과 색에 맞는지 봅니다."]

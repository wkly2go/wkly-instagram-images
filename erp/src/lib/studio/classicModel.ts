// 지금 인스타그램에 올라가는 캐러셀 의 자료 모양 (2026-12-23 대표 '너가 인트라넷에 코드작업으로 업데이트해')
//  - 디자인 원본은 회사 피그마의 최근 게시물(인터뷰 듀오마트 · 공간 대관 서울브루어리 · 팝업 순례 12월 4주차 · 트렌드 리포트 주황). 그림은 classic.ts
//  - pages[장] = [장 종류, 사진 자리(쉼표로), ...글]. 칸 순서를 바꾸면 저장한 글이 어긋나니 새 칸은 맨 뒤에만 더할 것
//  - 이름이 2 로 끝나는 장과 CURATION · 하우투는 2026-12-26 대표가 '전체 확정'한 디자인(그림은 series.ts). 새로 만드는 것은 모두 이 디자인이고, 그 전의 장은 예전에 만든 것을 열 때만 씀. 한 콘텐츠 안에서 둘을 섞지 않음
//  - **두 별표** 로 감싼 말은 강조: 인터뷰는 굵게, 공간 대관은 분홍 칠, 트렌드 리포트는 노란 글자
import { boundIn, freeOf, freeSlots, withFree, type Layer } from './layers.ts'
import type { Field, SeriesKey, StudioDoc } from './model.ts'
import { bodyTags } from './tags.ts'

export type ClassicKey = Exclude<SeriesKey, 'brand' | 'items'>
interface Text { label: string; long?: boolean; /** 비워도 되는 칸 */ free?: boolean; options?: string[]; max?: number; start?: string; /** 미리보기에 보일 예시 (여러 줄로 나뉘는 칸) */ show?: string }
interface Kind { name: string; slots: string[]; texts: Text[]; /** 더하거나 지울 수 있는 장. 숫자는 가장 많은 장 수 */ many?: number }

const reps = (kind: string, n: number) => Array<string>(n).fill(kind)
const t = (label: string, more: Omit<Text, 'label'> = {}): Text => ({ label, ...more })
const LONG = { long: true }, FREE = { free: true }
const UNDER = '**노란 밑칠**', DM = '기사 문의는 DM으로 보내 주세요'
const EMPH = '**굵게**', PINK = '**분홍**', GOLD = '**노랑**'
export const LEVELS = ['여유', '보통', '약간 붐빔', '붐빔']
export const HOURS = Array.from({ length: 12 }, (_, i) => i + 10)
export const REGIONS = ['성수', '여의도', '홍대']

export const KINDS: Record<ClassicKey, Record<string, Kind>> = {
  interview: {
    cover: { name: '표지', slots: ['표지 사진'], texts: [t('브랜드 이름'), t('from. 뒤에 적을 이름', FREE), t('제목'), t('제목 아래 작은 글', FREE), t(`소개 글 (세 줄까지 · 강조 ${EMPH})`, LONG)] },
    photo: { name: '사진', slots: ['사진'], many: 12, texts: [t('제목 첫 줄'), t('제목 둘째 줄', FREE), t('말풍선 (두 줄까지)', { long: true, free: true }), t('제목 자리', { options: ['아래', '위'] })] },
    qa: { name: '질문과 답', slots: [], many: 8, texts: [t('질문'), t(`답변 (문단 사이는 빈 줄 · 강조 ${EMPH})`, { long: true, max: 900 })] },
    end: { name: '마지막', slots: [], texts: [] },
    cover2: { name: '표지', slots: ['표지 사진'], texts: [t('담당 부서', FREE), t('from. 뒤에 적을 이름', FREE), t('브랜드 이름'), t('브랜드 한 줄 설명'), t(`인터뷰에서 뽑은 말 (두 줄까지 · 강조 ${UNDER})`, { long: true, show: '“인터뷰에서 뽑은 말을\n두 줄까지 적습니다”' })] },
    photo2: { name: '사진', slots: ['사진'], many: 12, texts: [t('제목 첫 줄'), t('제목 둘째 줄', FREE), t('말풍선 (세 줄까지)', { long: true, free: true }), t('제목 자리', { options: ['아래', '위'] })] },
    qa2: { name: '질문과 답', slots: [], many: 12, texts: [t('질문 1'), t(`답변 1 (문단 사이는 빈 줄 · 강조 ${EMPH})`, { long: true, max: 900 }), t('질문 2', FREE), t('답변 2', { long: true, max: 900, free: true })] },
    end2: { name: '마지막', slots: [], texts: [t('첫 줄', { start: '우리 브랜드도 인터뷰하고 싶다면' }), t('둘째 줄', { start: DM })] },
    // 2026-12-30 하루 쓴 디자인. 2026-12-31 대표가 '12월 26일 전체 확정 디자인'을 다시 골라 새로 만들지 않고, 전에 만든 것을 여는 데만 남김
    cover3: { name: '표지', slots: ['표지 사진'], texts: [t('브랜드 이름'), t('from. 뒤에 적을 이름', FREE), t('팝업 제목 (두 줄까지)', { long: true, show: '팝업 제목을\n두 줄까지' }), t('소개 세 줄 (담당자 말투로)', { long: true, show: '어떤 콘셉트로 기획했어요\n공간을 이렇게 나눴어요\n여기에서 이것을 해 볼 수 있어요' })] },
    photo3: { name: '사진', slots: ['사진'], many: 4, texts: [t('제목 첫 줄'), t('제목 둘째 줄', FREE), t('말풍선 (두 줄까지)', { long: true, free: true }), t('제목 자리', { options: ['위', '아래'] })] },
    qa3: { name: '질문과 답', slots: [], many: 12, texts: [t('질문 (짧게 한 줄)'), t(`답변 (받은 그대로 · 문단 사이는 빈 줄 · 중요한 문장만 ${EMPH})`, { long: true, max: 900 })] },
    end3: { name: '마지막', slots: [], texts: [] },
  },
  venue: {
    cover: { name: '표지', slots: ['표지 사진'], texts: [t('작은 글 첫 줄', { start: '공간 큐레이션' }), t('작은 글 둘째 줄 (동네)'), t('공간 이름'), t('소개 글 (두 줄까지)', LONG), t('영문 주소')] },
    size: { name: '크기', slots: ['넓은 사진'], texts: [t('제목 (두 줄까지)', LONG), t('항목 1', { start: '대관 면적' }), t('값 1'), t('항목 2', { start: '층고' }), t('값 2'), t('항목 3', { start: '최대 인원' }), t('값 3'), t('설명 한 줄'), t('자료 기준', FREE)] },
    two: { name: '두 공간', slots: ['왼쪽 사진', '오른쪽 사진'], texts: [t('제목 (두 줄까지)', LONG), t(`왼쪽 이름 (강조 ${PINK})`), t('왼쪽 설명', LONG), t('오른쪽 이름'), t('오른쪽 설명', LONG), t('자료 기준', FREE)] },
    plan: { name: '도면', slots: ['도면 그림'], texts: [t('제목 (두 줄까지)', LONG), t('검은 이름표', { start: 'PLAN' }), t(`설명 (강조 ${PINK})`, LONG), t('자료 기준', FREE)] },
    use: { name: '활용', slots: ['넓은 사진'], texts: [t('제목 (두 줄까지)', LONG), t('검은 띠 글', { start: 'USE | 더위클리 활용 제안 · 개최 사례 아님' }), t('분류 1', { start: 'F&B' }), t('활용 1 (두 줄까지)', LONG), t('분류 2', { start: 'LIFESTYLE' }), t('활용 2 (두 줄까지)', LONG), t('분류 3', { start: 'EVENT' }), t('활용 3 (두 줄까지)', LONG), t('자료 기준', FREE)] },
    four: { name: '공간 네 곳', slots: ['왼쪽 위 사진', '오른쪽 위 사진', '왼쪽 아래 사진', '오른쪽 아래 사진'], texts: [t('제목 (두 줄까지)', LONG), ...['왼쪽 위', '오른쪽 위', '왼쪽 아래', '오른쪽 아래'].flatMap(s => [t(`${s} 이름`), t(`${s} 정보`)]), t('자료 기준', FREE)] },
    keys: { name: '키워드', slots: [], texts: [t('제목 (두 줄까지)', LONG), ...[1, 2, 3].flatMap(i => [t(`키워드 ${i} (강조 ${PINK})`), t(`설명 ${i} (두 줄까지)`, LONG)]), t('검은 띠 글'), t('자료 기준', FREE)] },
    brands: { name: '브랜드 제안', slots: ['사진 1', '사진 2', '사진 3'], texts: [t('제목 (두 줄까지)', LONG), ...[1, 2, 3].flatMap(i => [t(`브랜드 ${i}`), t(`구성 ${i}`), t(`근거 ${i} (두 줄까지)`, LONG)]), t('자료 기준', FREE)] },
    save: { name: '저장', slots: ['세로 사진'], texts: [t('제목 (두 줄까지)', { long: true, start: '다음 팝업 공간으로\n저장해 두세요' }), t('주소'), t('요약 (세 줄까지)', LONG), t('마지막 한 줄'), t('자료 기준', FREE)] },
    end: { name: '마지막', slots: [], texts: [] },
    cover2: { name: '표지', slots: ['표지 사진'], texts: [t('노란 이름표 (넓이나 인원)', FREE), t('아래 첫 줄'), t('공간 이름'), t(`안내 (두 줄까지 · 강조 ${UNDER})`, { long: true, show: '언제 열었는지\n무엇을 빌릴 수 있는지' })] },
    spec2: { name: '공간 정보', slots: ['사진'], many: 10, texts: [t('제목 첫 줄'), t('제목 둘째 줄'), t('항목 (다섯 줄까지)', { long: true, show: '위치\n규모\n층고\n전기' }), t(`내용 (항목과 같은 줄 수 · 강조 ${UNDER})`, { long: true, show: '주소와 가까운 역\n층과 넓이\n높이\n쓸 수 있는 전력' })] },
    plan2: { name: '도면', slots: ['뒤에 깔 사진', '왼쪽 도면', '오른쪽 도면'], many: 2, texts: [t('제목 첫 줄'), t('제목 둘째 줄'), t('왼쪽 이름', { start: '1층' }), t('오른쪽 이름', { start: '2층' }), t(`설명 (두 줄까지 · 강조 ${UNDER})`, LONG)] },
    end2: { name: '마지막', slots: [], texts: [t('첫 줄', { start: '새로 연 공간을 소개하고 싶다면' }), t('둘째 줄', { start: DM })] },
  },
  tour: {
    map: { name: '지도 표지', slots: [], texts: [t('지역', { options: REGIONS }), t('주차 (예: 12월 4주차)')] },
    crowd: { name: '혼잡도', slots: [], many: 1, texts: [t('그래프 이름 (예: 성수카페거리 · 10~21시 예보)'), t('확인한 날짜 (예: 26. 12. 21. MON)'), t('확인한 시각 (예: 09:09)'), ...HOURS.map(h => t(`${h}시`, { options: LEVELS })), t('안내 한 줄'), t('요약 한 줄'), t('자료 출처')] },
    popup: { name: '팝업', slots: ['포스터 또는 사진'], many: 7, texts: [t('팝업 이름'), t('기간'), t('장소'), t('사진 출처 계정', FREE), t('지도에 적을 짧은 이름', FREE)] },
    end: { name: '마지막', slots: [], texts: [] },
    map2: { name: '지도 표지', slots: [], texts: [t('지역', { options: REGIONS }), t('주차 (예: 1월 1주차)')] },
    crowd2: { name: '혼잡도', slots: [], many: 1, texts: [t('그래프 이름 (예: 성수카페거리 · 10~21시 예보)'), t('확인한 날짜 (예: 26. 12. 21. MON)'), t('확인한 시각 (예: 09:09)'), ...HOURS.map(h => t(`${h}시`, { options: LEVELS })), t('안내 한 줄'), t('요약 한 줄'), t('자료 출처'), t('왼쪽 칸 글', { start: '팝업순례 제보하기' }), t('왼쪽 칸 작은 글', { start: '이름과 장소를 DM으로' }), t('오른쪽 칸 글', { start: '기사 요청하기' }), t('오른쪽 칸 작은 글', { start: '궁금한 주제를 DM으로' })] },
    popup2: { name: '팝업', slots: ['키비주얼'], many: 7, texts: [t('팝업 이름'), t('기간'), t('장소'), t('사진 출처 계정', FREE), t('지도에 적을 짧은 이름', FREE)] },
    end2: { name: '마지막', slots: [], texts: [t('둘째 줄', { start: DM })] },
  },
  trend: {
    cover: { name: '표지', slots: ['표지 사진'], texts: [t(`제목 (강조 ${GOLD})`), t('제목 아래 글'), t('요점 (세 줄)', LONG), t('자료', { start: '자료 · 더위클리 트렌드 리포트' }), t('사진 설명', { start: '사진 · 더위클리' })] },
    // 검색창 표지 (2026-12-25 대표 '트랜드나우 새로운 커버를 적용해서'). 새로 만드는 것은 모두 이 표지, 위의 cover 는 예전에 만든 것을 열 때만
    search: { name: '표지', slots: ['표지 사진'], texts: [t('검색어 (열 자 안팎)'), t('질문 한 줄'), t('아래 한 줄'), t('갈래', { start: '공간' }), t('사진 설명', { start: '사진 · 더위클리' })] },
    wide: { name: '사진 세 장', slots: ['왼쪽 사진', '가운데 사진', '오른쪽 사진'], many: 3, texts: [t('제목 (두 줄까지)', LONG), t('내용 (세 줄)', LONG), t('자료'), t('사진 설명', { start: '사진 · 더위클리' })] },
    tall: { name: '사례', slots: ['사진'], many: 8, texts: [t('제목 (두 줄까지)', LONG), t('내용 (세 줄)', LONG), t('팝업 이름과 기간'), t('사진 설명', { start: '사진 · 더위클리' }), t('큰 숫자 (예: 3만여 명)', FREE), t('큰 숫자 설명', FREE)] },
    insight: { name: '인사이트', slots: ['사진'], many: 2, texts: [t('제목', { start: 'WKLY Insight' }), t('작은 제목'), t('확인할 것 (세 줄)', LONG), t('자료', { start: '정리 · 더위클리' }), t('사진 설명', { start: '사진 · 더위클리' })] },
    end: { name: '마지막', slots: [], texts: [] },
    search2: { name: '표지', slots: ['표지 사진'], texts: [t('검색어 (열 자 안팎)'), t('질문 한 줄'), t('이름표 글'), t('갈래', { start: '공간' }), t('사진 설명', { start: '사진 · 더위클리' })] },
    tall2: { name: '사례', slots: ['사진'], many: 10, texts: [t('제목 (두 줄까지)', LONG), t(`내용 (세 줄 · 강조 ${UNDER})`, { long: true, show: '무엇을 했는지\n눈여겨볼 장치\n공간에서 읽을 점' }), t('팝업 이름과 기간'), t('사진 설명', { start: '사진 · 더위클리' }), t('큰 숫자 (예: 3만여 명)', FREE), t('큰 숫자 설명', FREE), t('막대 이름 (세 줄까지)', { long: true, free: true }), t('막대 값 (세 줄까지)', { long: true, free: true })] },
    insight2: { name: '인사이트', slots: ['사진'], many: 2, texts: [t('제목', { start: 'WKLY Insight' }), t('작은 제목'), t(`확인할 것 (세 줄 · 강조 ${UNDER})`, { long: true, show: '첫째로 확인할 것\n둘째로 확인할 것\n셋째로 확인할 것' }), t('자료', { start: '정리 · 더위클리' }), t('사진 설명', { start: '사진 · 더위클리' })] },
    end2: { name: '마지막', slots: [], texts: [t('첫 줄', { start: '다음 트렌드로 소개되고 싶다면' }), t('둘째 줄', { start: DM })] },
  },
  // 동네 한 곳을 걷는 팝업순례 코스. 가운데에 맛집 한 곳 (2026-12-26 대표)
  route: {
    cover: { name: '표지', slots: ['표지 사진'], texts: [t('노란 칸 위 검은 띠 글', { show: '성수 팝업순례 코스' }), t('아래 첫 줄', { show: '팝업 네 곳과 맛집 한 곳' }), t('제목', { show: '성수 한 바퀴' }), t(`안내 (두 줄까지 · 강조 ${UNDER})`, { long: true, show: '첫 팝업에서 시작해\n마지막 팝업에서 끝나요' }), t('팝업 수 (숫자만)', { show: '4' }), t('숫자 옆 큰 글', { start: '곳 돌고' }), t('숫자 옆 작은 글', { start: '맛집도 한 곳' })] },
    days: { name: '끝나는 순서', slots: ['뒤에 깔 사진'], many: 1, texts: [t('제목 첫 줄', { start: '먼저 끝나는' }), t('제목 둘째 줄', { start: '순서예요' }), t('날짜 (네 줄까지 · 예: 1/12)', { long: true, show: '1/12\n1/14\n1/17\n1/17' }), t('요일 (날짜와 같은 줄 수)', { long: true, show: '화\n목\n일\n일' }), t('팝업 이름 (날짜와 같은 줄 수)', { long: true, show: '첫째 팝업\n둘째 팝업\n셋째 팝업\n넷째 팝업' }), t('동네 (날짜와 같은 줄 수)', { long: true, show: '홍대\n영등포\n성수\n성수' })] },
    course: { name: '도는 순서', slots: ['뒤에 깔 사진'], many: 1, texts: [t('제목 첫 줄', { start: '이 순서로' }), t('제목 둘째 줄', { start: '걸어요' }), t('들르는 순서 (다섯 줄까지 · 맛집 포함)', { long: true, show: '첫째\n둘째\n맛집\n셋째\n넷째' }), t('이름 아래 글 (순서와 같은 줄 수)', { long: true, show: '1/24까지\n1/26까지\n밥 먹기\n1/31까지\n2/28까지' })] },
    meal: { name: '맛집', slots: ['음식 사진'], many: 2, texts: [t('가게 이름'), t('제목 둘째 줄', { start: '여기서 먹었어요' }), t(`먹은 음식과 맛, 자리와 여는 시간 (세 줄까지 · 강조 ${UNDER})`, { long: true, show: '먹은 음식 이름\n**먹어 보니 어땠는지**\n팝업에서 가는 길과 여는 시간' })] },
    place: { name: '팝업', slots: ['사진'], many: 8, texts: [t('팝업 이름'), t('끝나는 날 (예: 1월 12일까지)'), t(`설명 (세 줄까지 · 강조 ${UNDER})`, { long: true, show: '장소와 운영 시간\n**눈여겨볼 것**\n들어가는 방법' })] },
    compare: { name: '비교', slots: ['뒤에 깔 사진'], many: 1, texts: [t('제목 첫 줄', { start: '공간은' }), t('제목 둘째 줄', { start: '이렇게 달라요' }), t('팝업 이름 (네 줄)', { long: true, show: '첫째 팝업\n둘째 팝업\n셋째 팝업\n넷째 팝업' }), t('한 낱말 (네 줄)', { long: true, show: '집\n진열대\n무대\n테라스' }), t('짧은 설명 (네 줄)', { long: true, show: '방을 차례로 지나요\n사방에서 봐요\n가운데로 모여요\n안과 밖을 함께 써요' })] },
    end: { name: '마지막', slots: [], texts: [t('첫 줄', { start: '우리 팝업도 코스에 넣고 싶다면' }), t('둘째 줄', { start: DM })] },
  },
  howto: {
    cover: { name: '표지', slots: ['표지 사진'], texts: [t('개수 (예: 7가지)'), t('맨 아래 한 줄'), t('제목 (두 줄까지)', { long: true, show: '참여 코너,\n어떻게 만들까' }), t('번호 1 · 2 · 3 이름 (세 줄)', { long: true, show: '안내\n뚜껑\n글씨' })] },
    corner: { name: '코너', slots: ['사진'], many: 10, texts: [t('제목 (두 줄까지)', { long: true, show: '무엇으로 만든\n어떤 코너' }), t(`번호 설명 (세 줄까지 · 강조 ${UNDER})`, { long: true, show: '무엇을 썼는지\n어떻게 놓았는지\n무엇이 좋은지' }), t('팝업 이름과 사진 출처', FREE)] },
    // 한 주의 홈페이지 팝업 아이템을 모으는 판 (2026-12-31 대표 '한주간에 팝업 아이템들을 정리하는 개념' · 표지는 사진 한 장). 칸 순서는 cover 와 같게 두어 제목과 이름을 읽는 코드를 함께 씀
    week: { name: '주간 표지', slots: ['표지 사진'], texts: [t('배포하는 월과 주 (예: 12월 5째주 팝업하우투)'), t('맨 아래 한 줄', { show: '이벤트존·굿즈&기프트 여섯 가지' }), t('제목 (두 줄까지)', { long: true, show: '해 보고 받아 가는 재미,\n무엇으로 만들었을까' }), t('1 · 2 · 3번 아이템의 짧은 이름 (세 줄)', { long: true, show: '회전목마\n룰렛\n인화기' })] },
    list: { name: '한눈에 보기', slots: ['뒤에 깔 사진'], many: 1, texts: [t('제목 (두 줄까지)', { long: true, show: '이벤트존·굿즈&기프트\n여섯 가지' }), t('아이템 이름 (여섯 줄까지)', { long: true, show: '첫째 아이템\n둘째 아이템\n셋째 아이템\n넷째 아이템' }), t('팝업 이름 (아이템과 같은 줄 수)', { long: true, show: '첫째 팝업\n둘째 팝업\n셋째 팝업\n넷째 팝업' })] },
    item: { name: '아이템', slots: ['사진'], many: 10, texts: [t('아이템 이름 (두 줄까지)', { long: true, show: '무엇으로 만든\n어떤 코너' }), t(`설명 (여섯 줄까지 · 강조 ${UNDER})`, { long: true, show: '무엇을 썼는지 적어요. 어떻게 놓았는지 적어요.' }), t('팝업 이름과 사진 출처, 장소와 기간 (두 줄까지)', { long: true, free: true }), t('홈페이지 분류', { free: true })] },
    count: { name: '숫자로 결산', slots: ['뒤에 깔 사진'], many: 1, texts: [t('제목 (두 줄까지)', { long: true, show: '한 주 결산\n팝업 10곳, 아이템 109개' }), t('분류 (아홉 줄까지)', { long: true, show: 'VMD\n포토스팟\n굿즈&기프트' }), t('개수 (분류와 같은 줄 수)', { long: true, show: '30\n20\n10' }), t('무엇을 센 것인지', { show: '12월 21일 ~ 12월 27일 더위클리 홈페이지에 올린 아이템' })] },
    // 월말 결산 (2026-12-31 대표 '1월부터는 월말 결산자료도 만들어'). 표지 칸 순서는 week 와 같음
    month: { name: '월말 결산 표지', slots: Array.from({ length: 9 }, (_, i) => `사진 ${i + 1}`), texts: [t('배포하는 월 (예: 1월 팝업 결산)'), t('흰 상자 둘째 줄', { show: '분류마다 하나씩 골랐어요' }), t('제목 (두 줄까지)', { long: true, show: '1월의 팝업,\n일곱 장면으로 남겨요' }), t('흰 상자 첫 줄', { show: '팝업 30곳, 아이템 327개' })] },
    best: { name: '이달의 아이템', slots: ['사진'], many: 8, texts: [t('아이템 이름 (두 줄까지)', { long: true, show: '무엇으로 만든\n어떤 코너' }), t(`설명 (여섯 줄까지 · 강조 ${UNDER})`, { long: true, show: '무엇을 썼는지 적어요. 어떻게 놓았는지 적어요.' }), t('팝업 이름과 사진 출처, 장소와 기간 (두 줄까지)', { long: true, free: true }), t('이름표', { show: '이달의 포토스팟' })] },
    end: { name: '마지막', slots: [], texts: [t('첫 줄', { start: '우리 팝업 코너를 보여 주고 싶다면' }), t('둘째 줄', { start: DM })] },
  },
  // 빈 화면에서 직접 만드는 것 — 글 · 사진은 모두 요소(layers.ts)
  free: { page: { name: '빈', slots: [], many: 20, texts: [] } },
}
const DATE = t('날짜 (예: 26. 12. 22)')
/** 모든 장에 함께 쓰는 글 (표지 장에서 적음). 실제로 쓰는 목록은 sharedOf */
const SHARED: Record<ClassicKey, Text[]> = {
  interview: [t('영문 주소 (두 줄까지)', { long: true, free: true }), t('영문 기간 (두 줄까지)', { long: true, free: true }), t('사진 제공')],
  venue: [t('지역 영문 (예: SEONGDONG, SEOUL)'), t('공간 이름 영문'), t('동네 영문 (예: SEONGSU)'), t('사진 · 자료 출처')],
  tour: [],
  trend: [DATE],
  route: [DATE],
  howto: [DATE],
  free: [],
}
/** 표지가 확정 디자인이면 새 목록: 날짜가 모든 시리즈에 들어가고, 공간 소개는 영문 칸이 없음 */
const isNew = (d: StudioDoc) => /2$/.test(d.pages[0]?.[0] ?? '')
/** 장 이름 끝의 숫자가 디자인 판(HOW TO 의 week · count · list · item · month · best 는 주간과 월말 판). 한 콘텐츠에는 같은 판의 장만 더함 */
const edition = (kind: string) => /[23]$/.exec(kind)?.[0] ?? (/^(week|list|item|count|month|best)$/.test(kind) ? 'week' : '')
/** cover3 인터뷰의 답변 상자 높이 (전에 만든 것을 그릴 때만) */
export const QA_TALL = 868
/** 한 장에 문답 하나일 때 답변 글이 차지할 수 있는 높이. 넘으면 문단 끝에서 장을 나눔 (series.ts qa2 의 fit 과 같은 값) */
export const QA_ROOM = 768
const ONLY_POST = [t('장소 (게시 글에만)', FREE), t('기간 (게시 글에만)', FREE)]
const sharedOf = (key: ClassicKey, d: StudioDoc): Text[] => (edition(d.pages[0]?.[0] ?? '') === '3' ? [...SHARED.interview, ...ONLY_POST] : !isNew(d) ? SHARED[key] : key === 'interview' ? [...SHARED.interview, DATE, ...ONLY_POST] : [DATE])
/** 함께 쓰는 글 가운데 날짜 칸 번호 (없으면 -1). 만드는 날로 저절로 채움 */
export const dateAt = (key: ClassicKey, d: StudioDoc) => sharedOf(key, d).indexOf(DATE)
export const isDate = (key: ClassicKey, d: StudioDoc, at: Field['at']) => at[0] === 'info' && at[1] === dateAt(key, d)
const START: Record<ClassicKey, string[]> = {
  interview: ['cover2', ...reps('photo2', 4), ...reps('qa2', 4), 'end2'],
  venue: ['cover2', ...reps('spec2', 5), 'plan2', 'spec2', 'end2'],
  tour: ['map2', 'crowd2', ...reps('popup2', 7), 'end2'],
  trend: ['search2', ...reps('tall2', 6), 'insight2', 'end2'],
  route: ['cover', 'course', 'place', 'place', 'meal', 'place', 'place', 'end'],
  howto: ['week', 'count', 'list', ...reps('item', 6), 'end'],
  free: ['page'],
}
export const classicPages = (key: ClassicKey) => START[key].length
const isClassic = (key: SeriesKey): key is ClassicKey => key in KINDS
const kindOf = (key: SeriesKey, d: StudioDoc, n: number): Kind => (isClassic(key) ? KINDS[key][d.pages[n][0]] : undefined) ?? { name: '장', slots: [], texts: [] }

function newPage(key: ClassicKey, kind: string, used: string[]): string[] {
  const k = KINDS[key][kind]
  let last = Math.max(0, ...used.map(s => Number(s.slice(1)) || 0))
  return [kind, k.slots.map(() => `c${++last}`).join(','), ...k.texts.map(x => x.start ?? x.options?.[0] ?? '')]
}
/** 처음부터 있는 템플릿 (2026-12-23 대표 '여러가지 템플릿을 저장해서 제작하는 방식도 좋은거 같아'). 디자인은 확정한 그대로이고 장 구성만 다름 */
export const STARTERS: { id: string; series: ClassicKey; name: string; kinds?: string[]; region?: string; size?: string }[] = [
  { id: 'interview', series: 'interview', name: '인터뷰 기본' },
  { id: 'interview-short', series: 'interview', name: '인터뷰 짧게', kinds: ['cover2', ...reps('photo2', 2), ...reps('qa2', 4), 'end2'] },
  { id: 'interview-photo', series: 'interview', name: '인터뷰 답이 길 때', kinds: ['cover2', ...reps('photo2', 4), ...reps('qa2', 8), 'end2'] },
  { id: 'tour', series: 'tour', name: '성수 7곳', region: '성수' },
  { id: 'tour-yeouido', series: 'tour', name: '여의도 5곳', region: '여의도', kinds: ['map2', 'crowd2', ...reps('popup2', 5), 'end2'] },
  { id: 'tour-hongdae', series: 'tour', name: '홍대 7곳', region: '홍대' },
  { id: 'tour-short', series: 'tour', name: '3곳 짧게', kinds: ['map2', 'crowd2', ...reps('popup2', 3), 'end2'] },
  { id: 'route', series: 'route', name: '팝업 4곳과 맛집' },
  { id: 'route-short', series: 'route', name: '팝업 3곳과 맛집', kinds: ['cover', 'course', 'place', 'place', 'meal', 'place', 'end'] },
  { id: 'venue', series: 'venue', name: '새 공간 한 곳' },
  { id: 'venue-short', series: 'venue', name: '새 공간 짧게', kinds: ['cover2', ...reps('spec2', 3), 'end2'] },
  { id: 'howto', series: 'howto', name: '주간 결산 10장' },
  { id: 'howto-month', series: 'howto', name: '월말 결산 10장', kinds: ['month', 'count', ...reps('best', 7), 'end'] },
  { id: 'howto-short', series: 'howto', name: '주간 결산 8장', kinds: ['week', 'count', 'list', ...reps('item', 4), 'end'] },
  { id: 'trend', series: 'trend', name: '트렌드 기본' },
  { id: 'trend-short', series: 'trend', name: '트렌드 짧게', kinds: ['search2', ...reps('tall2', 3), 'insight2', 'end2'] },
  { id: 'free', series: 'free', name: '빈 화면 피드' },
  { id: 'free-story', series: 'free', name: '빈 화면 스토리', size: 'story' },
]
export function starterDoc(s: (typeof STARTERS)[number], today: string): StudioDoc {
  const doc = classicDoc(s.series, today, s.kinds)
  if (s.region) doc.pages[0][2] = s.region
  if (s.size) doc.size = s.size
  return doc
}
const usedSlots = (d: StudioDoc) => [...d.pages.flatMap(p => (p[1] ? p[1].split(',') : [])), ...(d.free ?? []).flatMap(f => (f ? freeSlots(f) : [])), ...Object.keys(d.photos)]
/** 새 사진 자리 이름 */
export const newSlot = (d: StudioDoc) => `c${Math.max(0, ...usedSlots(d).map(s => Number(s.slice(1)) || 0)) + 1}`

const dayText = (today: string) => today.slice(2).replaceAll('-', '. ')
export function classicDoc(key: ClassicKey, today: string, kinds = START[key]): StudioDoc {
  const doc: StudioDoc = { classic: true, pages: [], info: [], lead: '', caption: null, photos: {}, adjust: {} }
  for (const kind of kinds) doc.pages.push(newPage(key, kind, usedSlots(doc)))
  doc.info = sharedOf(key, doc).map(x => (x === DATE ? dayText(today) : ''))
  // 인터뷰 사진 장은 지금 게시물처럼 제목이 아래 · 위로 번갈아
  if (key === 'interview') doc.pages.filter(p => /^photo[23]?$/.test(p[0])).forEach((p, i) => { p[5] = i % 4 === 1 || i % 4 === 2 ? '위' : '아래' })
  return doc
}

// ── 고정한 글: 템플릿으로 만든 콘텐츠마다 똑같이 들어가는 글 칸 ('장.칸' 또는 함께 쓰는 글 'i.번호')
export const fixKey = (at: Field['at']) => (at[0] === 'info' ? `i.${at[1]}` : `${at[1]}.${at[2]}`)
export const unfix = (d: StudioDoc, key: string): StudioDoc => ({ ...d, fixed: d.fixed?.filter(k => k !== key) })
/** 장을 더하거나 빼거나 옮기면 고정한 칸의 장 번호도 따라감. to 가 null 이면 빠진 장 */
const refix = (d: StudioDoc, to: (n: number) => number | null): Pick<StudioDoc, 'fixed' | 'free'> => ({ ...refree(d, to), ...(d.fixed ? { fixed: d.fixed.flatMap(k => { const [n, c] = k.split('.'); if (n === 'i') return [k]; const at = to(Number(n)); return at === null ? [] : [`${at}.${c}`] }) } : {}) })
/** 직접 편집한 장도 장 번호를 따라감 */
const refree = (d: StudioDoc, to: (n: number) => number | null): Pick<StudioDoc, 'free'> => {
  if (!d.free) return {}
  const free: (Layer[] | null)[] = []
  d.free.forEach((f, n) => { const at = to(n); if (at !== null) free[at] = f })
  return { free: Array.from(free, f => f ?? null) }
}

/** 템플릿으로 저장할 모양: 장 구성과 제목 자리, 그리고 keep 에 고른 글(고정한 글). 사진 · 게시글은 늘 뺌 */
export function templateDoc(key: ClassicKey, d: StudioDoc, keep: string[]): StudioDoc {
  const has = new Set(keep)
  const pages = d.pages.map((p, n) => [p[0], p[1], ...(KINDS[key][p[0]]?.texts ?? []).map((x, i) => (x.options || has.has(`${n}.${i + 2}`) ? p[i + 2] ?? '' : x.start ?? ''))])
  return { classic: true, pages, info: sharedOf(key, d).map((_, i) => (has.has(`i.${i}`) ? d.info?.[i] ?? '' : '')), lead: '', caption: null, photos: {}, adjust: {}, fixed: keep, ...(d.free ? { free: d.free } : {}), ...(d.size ? { size: d.size } : {}) }
}
/** 고정할지 고를 수 있는 글: 적어 둔 칸만. 만드는 날로 바뀌는 날짜는 뺌 */
export function fixable(key: ClassicKey, d: StudioDoc): { key: string; label: string; value: string }[] {
  return d.pages.flatMap((_, n) => classicFields(key, d, n).filter(f => !f.options && f.value.trim() && !isDate(key, d, f.at))
    .map(f => ({ key: fixKey(f.at), label: `${f.at[0] === 'info' ? '함께 쓰는 글' : `${n + 1}. ${classicName(key, d, n)}`} · ${short(f.label)}`, value: f.value.trim() })))
}
/** 고른 템플릿으로 새 콘텐츠. 날짜는 오늘로 */
export function docFromTemplate(key: ClassicKey, body: StudioDoc, today: string): StudioDoc {
  const doc: StudioDoc = { ...structuredClone(body), photos: {}, adjust: {} }
  const day = dateAt(key, doc)
  return day < 0 ? doc : { ...doc, info: sharedOf(key, doc).map((_, i) => (i === day ? dayText(today) : doc.info?.[i] ?? '')) }
}

const field = (x: Text, at: Field['at'], value: string): Field => ({ label: x.free ? `${x.label} (없으면 비움)` : x.label, at, value, long: !!x.long, need: !x.free, options: x.options, max: x.max })
export function classicFields(key: SeriesKey, d: StudioDoc, n: number): Field[] {
  // 직접 편집하며 지운 글은 입력 칸에서도 뺌
  const free = freeOf(d, n), left = free && boundIn(free)
  const own = kindOf(key, d, n).texts.flatMap((x, i) => (left && !x.options && !left.has(String(i + 2)) ? [] : [field(x, ['pages', n, i + 2], d.pages[n][i + 2] ?? '')]))
  const shared = n || !isClassic(key) ? [] : sharedOf(key, d).map((x, i) => field(x, ['info', i], d.info?.[i] ?? ''))
  if (shared.length) shared[0].head = '모든 장에 함께 쓰는 글'
  return [...own, ...shared]
}
export const classicSlots = (d: StudioDoc, n: number) => (freeOf(d, n) ? freeSlots(freeOf(d, n)!) : d.pages[n]?.[1] ? d.pages[n][1].split(',') : [])
export function classicSlotName(key: SeriesKey, d: StudioDoc, slot: string): string {
  const n = d.pages.findIndex((_, i) => classicSlots(d, i).includes(slot))
  return n < 0 ? '사진' : kindOf(key, d, n).slots[d.pages[n][1].split(',').indexOf(slot)] ?? '사진'
}
export function classicName(key: SeriesKey, d: StudioDoc, n: number): string {
  if (key === 'free') return '장'
  const { name, many } = kindOf(key, d, n)
  const same = d.pages.filter(p => p[0] === d.pages[n][0])
  return many && many > 1 && same.length > 1 ? `${name} ${same.indexOf(d.pages[n]) + 1}` : name
}

// ── 장 더하기 · 빼기 · 옮기기. 표지와 마지막 장은 그대로. 표지와 같은 디자인의 장만 더할 수 있음
export const addable = (key: SeriesKey, d: StudioDoc) => (d.classic && isClassic(key) ? Object.entries(KINDS[key]).filter(([k, v]) => v.many && edition(k) === edition(d.pages[0]?.[0] ?? '') && d.pages.filter(p => p[0] === k).length < v.many).map(([kind, v]) => ({ kind, name: v.name })) : [])
export const removable = (key: SeriesKey, d: StudioDoc, n: number) => !!d.classic && !!kindOf(key, d, n).many && d.pages.length > 1
export function addPage(key: SeriesKey, d: StudioDoc, kind: string, after: number): { doc: StudioDoc; at: number } {
  if (!isClassic(key)) return { doc: d, at: after }
  const at = key === 'free' ? after + 1 : Math.min(after + 1, d.pages.length - 1)
  return { doc: { ...d, ...refix(d, n => (n < at ? n : n + 1)), pages: [...d.pages.slice(0, at), newPage(key, kind, usedSlots(d)), ...d.pages.slice(at)] }, at }
}
export function removePage(d: StudioDoc, n: number): StudioDoc {
  const gone = classicSlots(d, n), keep = <T,>(x: Record<string, T>) => Object.fromEntries(Object.entries(x).filter(([k]) => !gone.includes(k.replace('pin:', '').split(':')[0])))
  return { ...d, ...refix(d, i => (i === n ? null : i > n ? i - 1 : i)), pages: d.pages.filter((_, i) => i !== n), photos: keep(d.photos), adjust: keep(d.adjust) }
}
/** 이 장 복제: 사진도 같은 것으로, 바로 뒤에 */
export function copyPage(key: SeriesKey, d: StudioDoc, n: number): StudioDoc {
  const { doc, at } = addPage(key, d, d.pages[n][0], n), from = classicSlots(d, n), adjust = { ...doc.adjust }, photos = { ...doc.photos }
  let last = Number(newSlot(doc).slice(1))
  const to: Record<string, string> = Object.fromEntries(d.pages[n][1].split(',').filter(Boolean).map((s, i) => [s, doc.pages[at][1].split(',')[i]]))
  for (const s of from) { to[s] ??= `c${last++}`; if (photos[s]) photos[to[s]] = photos[s]; if (adjust[s]) adjust[to[s]] = adjust[s]; for (const i of [1, 2, 3]) if (adjust[`pin:${s}:${i}`]) adjust[`pin:${to[s]}:${i}`] = adjust[`pin:${s}:${i}`] }
  const list = freeOf(d, n), next = { ...doc, photos, adjust, pages: doc.pages.map((p, i) => (i === at ? [p[0], p[1], ...d.pages[n].slice(2)] : p)) }
  return list ? withFree(next, at, list.map(l => (l.slot ? { ...l, slot: to[l.slot] } : l))) : next
}
export function movePage(key: SeriesKey, d: StudioDoc, n: number, by: -1 | 1): StudioDoc {
  if (!canMove(key, d, n, by)) return d
  const pages = [...d.pages]
  ;[pages[n], pages[n + by]] = [pages[n + by], pages[n]]
  return { ...d, ...refix(d, i => (i === n ? n + by : i === n + by ? n : i)), pages }
}
/** 끌어 놓은 자리까지 한 칸씩. 옮길 수 없는 장(표지 · 마지막)을 만나면 그 앞에서 멈춤 */
export function movePageTo(key: SeriesKey, d: StudioDoc, from: number, to: number): { doc: StudioDoc; at: number } {
  const by = to > from ? 1 : -1
  let at = from
  while (at !== to && canMove(key, d, at, by)) { d = movePage(key, d, at, by); at += by }
  return { doc: d, at }
}
export const canMove = (key: SeriesKey, d: StudioDoc, n: number, by: -1 | 1) => removable(key, d, n) && (key === 'free' ? n + by >= 0 && n + by < d.pages.length : n + by > 0 && n + by < d.pages.length - 1)

// ── 팝업 순례 지도: 팝업마다 A, B, C … 자리는 adjust['pin:<사진 자리>'] = [1, 가로, 세로] (지도 안 0~1)
export interface Pin { letter: string; name: string; key: string; at: [number, number] | null }
export const pinsOf = (d: StudioDoc): Pin[] => d.pages.filter(p => /^popup2?$/.test(p[0])).map((p, i) => {
  const key = `pin:${p[1]}`, at = d.adjust[key]
  return { letter: 'ABCDEFG'[i] ?? '', name: p[6]?.trim() || p[2] || '', key, at: at ? [at[1], at[2]] : null }
})
export const MAP = { x: 55, y: 328, w: 973, h: 873 }
/** 확정 디자인의 지도 자리 (가로 자리는 동네마다 series.ts mapAt) */
export const MAP2 = { y: 357, w: 926, h: 956 }
// ── 하우투 사진 위 번호 1 · 2 · 3: 적은 줄 수만큼. 자리는 adjust['pin:<사진 자리>:<번호>'] = [1, 가로, 세로] (화면 전체 0~1). 찍기 전에는 가운데에 나란히
export const spotsOf = (d: StudioDoc, n: number): (Pin & { at: [number, number]; put: boolean })[] => {
  const [kind, slot, , a, , b] = d.pages[n] ?? []
  return ((kind === 'cover' ? b : kind === 'corner' ? a : '') ?? '').split('\n').filter(l => l.trim()).slice(0, 3).map((name, i) => {
    const key = `pin:${slot}:${i + 1}`, at = d.adjust[key]
    return { letter: String(i + 1), name: plain(name).trim(), key, at: at ? [at[1], at[2]] : [.3 + .2 * i, .58], put: !!at }
  })
}
/** 이 장에서 사람이 찍어야 하는 자리. 찍지 않은 것은 at 이 null. 직접 편집한 장의 번호는 요소를 끌어 옮기니 뺌 */
export const marksOf = (key: SeriesKey, d: StudioDoc, n: number): Pin[] => (!d.classic ? [] : key === 'tour' ? (n ? [] : pinsOf(d)) : key === 'howto' && !freeOf(d, n) ? spotsOf(d, n).map(s => ({ ...s, at: s.put ? s.at : null })) : [])

export const plain = (s: string) => s.replaceAll('**', '')
const one = (s: string | undefined) => plain(s ?? '').replace(/\s*\n\s*/g, ' ').trim()
const tag = (s: string | undefined) => { const v = (s ?? '').replace(/[^가-힣a-z0-9]/gi, ''); return v ? `#${v}` : '' }
/** 인터뷰 카드의 질문을 본문에 적을 주제로. 모르는 질문은 적지 않음 */
const TOPIC: [RegExp, string][] = [[/어떤 브랜드|소개/, '브랜드 소개'], [/중점|키 포인트|공간/, '공간에서 중점을 둔 요소'], [/참여|구매/, '참여와 구매를 이끄는 장치'], [/실무자|조언/, '팝업 실무자를 위한 조언']]
/** 인터뷰 게시 글: 2026-12-30 대표가 정한 기존 인터뷰 큐레이션 형식. 자료에 없는 공간 · 굿즈 설명은 지어내지 않고 비워 둠(사람이 더함) */
function interviewCaption(d: StudioDoc): string[] {
  // 칸 차례가 디자인마다 다름: cover2 는 브랜드 · 한 줄 설명 · 뽑은 말, cover3 은 브랜드 · 장소 · 제목 · 소개
  const c = d.pages[0], i = d.info ?? [], old = edition(c[0]) === '3', by = i[2], [place, term] = i.slice(old ? 3 : 4)
  const [brand, title, where, intro] = old ? [one(c[2]), one(c[4]), one(c[3]), c[5]] : [one(c[4]), one(c[5]), one(place).replace(/\s*\(.*$/, ''), c[6]]
  const topics = [...new Set(d.pages.filter(r => /^qa[23]$/.test(r[0])).flatMap(r => (r[0] === 'qa2' ? [r[2], r[4]] : [r[2]])).map(q => TOPIC.find(([re]) => re.test(q ?? ''))?.[1]).filter((x): x is string => !!x))]
  const days = one(term).replace(/(\d{4})년 (\d{1,2})월 (\d{1,2})일/g, (_, y, m, day) => `${y}.${m.padStart(2, '0')}.${day.padStart(2, '0')}`).replace(/\s*~\s*/, ' - ')
  return ['THE WEEKLY POP-UP NEWS | BRAND INTERVIEW', brand && `✨ ${where ? `${where}에 ` : ''}${brand} 팝업이 열렸다고?`, title && `이번 주 더위클리가 주목한 팝업은 바로 <${title}>! 🔥`, plain(intro ?? ''),
    topics.length > 1 ? `${topics[0]}부터 ${topics.slice(1).join(', ')}까지!` : '', brand && `더위클리가 ${brand} 담당자에게 직접 물어봤습니다. 🎤`,
    [one(place) && `📍 ${one(place)}`, days && `📅 ${days}`, title && `🏷️ ${title}`, one(by) && `📷 이미지 출처: ${one(by)}`].filter(Boolean).join('\n'),
    brand && `👉 ${brand} 담당자의 이야기가 궁금하다면? 카드뉴스를 넘겨 확인해 보세요!`, bodyTags({ brand, event: title, place: `${where} ${place ?? ''}` }).map(x => `#${x}`).join(' ')]
}
/** 장에 적은 글로 만드는 게시글. 적지 않은 말을 보태지 않음 */
export function classicCaption(key: SeriesKey, d: StudioDoc): string {
  const p = d.pages, of = (k: string) => p.filter(r => r[0] === k), c = p[0]
  let out: string[] = []
  const two = (v: string | undefined) => (v ?? '').split('\n').filter(l => l.trim()).map(one)
  if (key === 'interview' && edition(c[0])) out = interviewCaption(d)
  else if (key === 'interview') out = [[one(c[4]), 'WHAT’S INTERVIEW'].filter(Boolean).join('  /  '), plain(c[6]), of('photo').map(r => [one([r[2], r[3]].filter(Boolean).join(' ')), one(r[4])].filter(Boolean).join('\n')).filter(Boolean).join('\n\n'), of('qa').map(r => one(r[2])).filter(Boolean).map(q => `Q. ${q.replace(/^Q\.\s*/, '')}`).join('\n'), d.info?.[2] ? `사진 제공: ${one(d.info[2])}` : '', `#더위클리 #브랜드인터뷰 ${tag(c[2])} ${tag(c[4])}`]
  if (key === 'venue' && isNew(d)) out = [[one(c[4]), 'WHAT’S VENUE'].filter(Boolean).join('  /  '), [one(c[3]), ...two(c[5])].filter(Boolean).join('\n'), ...of('spec2').map(r => [one(`${r[2]} ${r[3]}`), ...two(r[4]).map((a, i) => `${a}  ${two(r[5])[i] ?? ''}`)].filter(Boolean).join('\n')), of('plan2').map(r => one(r[6])).join('\n'), `#더위클리 #공간대관 #팝업공간 ${tag(c[4])}`]
  else if (key === 'venue') {
    const size = of('size')[0], save = of('save')[0]
    out = [[one(c[4]), one(c[3])].filter(Boolean).join('  /  '), plain(c[5]), size ? [[3, 4], [5, 6], [7, 8]].filter(([, v]) => one(size[v])).map(([l, v]) => `${one(size[l])}  ${one(size[v])}`).join('\n') : '', of('keys').flatMap(r => [3, 5, 7].map(i => [one(r[i]), one(r[i + 1])].filter(Boolean).join('\n'))).filter(Boolean).join('\n\n'), save ? [one(save[3]), one(save[5])].filter(Boolean).join('\n') : '', `#더위클리 #공간대관 #팝업공간 ${tag(c[4])}`]
  }
  if (key === 'tour') out = [`${one(c[3])} ${one(c[2])} 팝업 순례`.trim(), d.lead, p.filter(r => /^popup2?$/.test(r[0])).map((r, i) => [`${'ABCDEFG'[i]}. ${one(r[2])}`, one(r[3]), one(r[4])].filter(Boolean).join('\n')).join('\n\n'), `#더위클리 #팝업순례 #팝업스토어 ${tag(c[2] ? `${c[2]}팝업` : '')}`]
  if (key === 'trend') out = [one(c[2]), one(c[3]), plain(c[4] ?? ''), ...p.filter(r => /^tall2?$/.test(r[0])).map(r => [one(r[2]), plain(r[3] ?? ''), one(r[4])].filter(Boolean).join('\n')), ...p.filter(r => /^insight2?$/.test(r[0])).map(r => [one(r[3]), plain(r[4] ?? '')].filter(Boolean).join('\n')), '#더위클리 #트렌드리포트 #팝업스토어']
  if (key === 'route') out = [one(c[4]), one(c[3]), ...of('course').map(r => { const [who, sub] = [4, 5].map(i => two(r[i])); return who.map((w, i) => `${i + 1}. ${w}${sub[i] ? `  ${sub[i]}` : ''}`).join('\n') }), ...p.filter(r => r[0] === 'place' || r[0] === 'meal').map(r => [r[0] === 'meal' ? one(r[2]) && `맛집  ${one(r[2])}` : `${one(r[2])}  ${one(r[3])}`.trim(), ...two(r[4])].filter(Boolean).join('\n')), '#더위클리 #팝업순례 #팝업코스 #맛집']
  if (key === 'howto') out = [[/^(week|month)$/.test(c[0]) && one(c[2]), one(c[4])].filter(Boolean).join('\n'), [c[0] === 'month' && one(c[5]), one(c[3])].filter(Boolean).join('\n'), ...of('corner').map((r, i) => [one(r[2]) && `${i + 1}. ${one(r[2])}`, ...two(r[3]).map(x => `· ${x}`), one(r[4])].filter(Boolean).join('\n')), ...p.filter(r => r[0] === 'item' || r[0] === 'best').map((r, i) => [r[0] === 'best' && one(r[5]), one(r[2]) && `${i + 1}. ${one(r[2])}`, one(r[3]), ...two(r[4])].filter(Boolean).join('\n')), '#더위클리 #팝업스토어 #팝업기획']
  if (key === 'free') out = [d.lead, '#더위클리 #팝업스토어']
  return out.map(s => s.trim().replace(/ {3,}/g, '  ')).filter(Boolean).join('\n\n')
}
export const classicTitle = (key: SeriesKey, d: StudioDoc) => one(key === 'free' ? '' : key === 'tour' ? `${d.pages[0][3] ?? ''} ${d.pages[0][2] ?? ''}` : key === 'trend' ? d.pages[0][2] : d.pages[0][4])

/** 미리보기: 빈 칸 자리에 칸 이름 (비워도 되는 칸은 비워 둠) */
export function classicPreview(key: SeriesKey, d: StudioDoc): StudioDoc {
  const pages = d.pages.map((row, n) => { const next = [...row]; kindOf(key, d, n).texts.forEach((x, i) => { if (!x.free && !next[i + 2]?.trim()) next[i + 2] = x.show ?? short(x.label) }); return next })
  return { ...d, pages, info: d.info?.map((v, i) => { const x = isClassic(key) ? sharedOf(key, d)[i] : undefined; return v.trim() || !x || x.free ? v : short(x.label) }) }
}
export const short = (s: string) => s.replace(/\s*\(.*\)$/, '')

// 제안서의 자료 모양 (2026-12-24 대표 '콘텐츠 제작실에 제안서 항목 넣어주고 첨부한 파일을 바탕으로 템플릿을 만들어줘') — 그림은 proposal.ts
//  - 한 장 1528 × 1080 (A4 가로 비율). pages[장] = [장 종류, 사진 자리, ...글] · 칸 순서를 바꾸지 말고 새 칸은 맨 뒤에만
//  - hint 는 비어 있을 때 미리보기에만 보이는 예시 글. 고객사 이름 · 금액 · 사진은 여기 적지 말 것 (저장소가 공개될 수 있음)
import type { Kind, Text } from './classicModel'

const t = (label: string, more: Omit<Text, 'label'> = {}): Text => ({ label, ...more })
const lines = (label: string, start: string, hint?: string): Text => t(`${label} (한 줄에 하나)`, { long: true, start, hint })
const section = (start: string) => t('오른쪽 위 장 이름', { start })
const label = (start: string) => t('작은 제목', { start })
/** 사진 왼쪽 아래 이름표 */
const tags = (n: number) => Array.from({ length: n }, (_, i) => t(`사진 ${i + 1} 이름표`, { free: true }))
const pics = (n: number) => Array.from({ length: n }, (_, i) => `사진 ${i + 1}`)
const BODY = '이 칸에는 공간의 의도와 방문객이 하는 일을 적습니다. 무엇이 어디에 놓이는지, 어떤 색과 재료를 쓰는지, 방문객이 어떤 순서로 움직이는지를 차례로 적으면 됩니다.'
export const TONES = ['베이지', '하늘']
const zone = (name: string, photos: number, plan = true): Kind => ({
  name, many: 12, slots: [...pics(photos), ...(plan ? ['위치 도면'] : [])],
  texts: [section('02  DESIGN'), label('ZONE 01'), t('구역 이름', { hint: '구역 이름' }), t('한 줄 설명', { hint: '이 구역을 한 줄로 설명하는 글' }), t('설명 제목', { start: 'SPACE POINT' }),
    t('설명', { long: true, max: 900, hint: BODY }), t('왼쪽 판 색', { options: TONES }), ...tags(photos),
    ...(plan ? [t('도면 이름', { start: 'KEY PLAN l 1F' }), t('도면 위 번호 (한 줄에 하나)', { long: true, free: true })] : [])],
})

export const PROPOSAL_KINDS: Record<string, Kind> = {
  cover: { name: '표지', slots: [], texts: [t('한글 제목', { hint: '브랜드 이름 팝업스토어 디자인 제안서' }), t('영문 제목 (두 줄까지)', { long: true, hint: 'BRAND NAME POPUP\nDESIGN PROPOSAL' })] },
  brand: { name: '브랜드 소개', many: 4, slots: ['큰 사진', '오른쪽 위 사진', '오른쪽 아래 사진'], texts: [section('01  BRAND'), label('BRAND'), t('브랜드 이름 (영문)', { hint: 'Brand Name' }), t('영문 한 줄', { hint: 'One line about the brand.' }),
    t('소개 글', { long: true, max: 900, hint: '브랜드가 언제, 누가, 어떤 생각으로 시작했는지 적습니다. 대표 제품과 다른 브랜드와 다른 점, 이번 팝업에서 보여 주려는 것을 서너 줄로 정리합니다.' }),
    lines('항목 이름', 'FOUNDER\nSIGNATURE\nPARTNER\nPOPUP'), lines('항목 내용', '', '창업자와 경력\n대표 제품\n함께하는 브랜드\n장소와 기간')] },
  site: { name: '장소', many: 4, slots: ['왼쪽 큰 사진', '오른쪽 위 사진', '오른쪽 아래 사진'], texts: [section('02  SITE'), label('SITE'), t('장소 이름', { hint: '장소 이름' }), t('한 줄 설명', { hint: '어디에 있는 어떤 공간인지 한 줄로' }), ...tags(3),
    lines('항목 이름', 'ADDRESS\nACCESS\nTYPE\nAREA\nCEILING\nPOWER\nSIGNAGE\nCONDITION'), lines('항목 내용', '', '주소\n가까운 역과 걸리는 시간\n대관 범위\n층별 면적\n층별 천장 높이\n전기 용량\n간판 크기\n시공할 때 지킬 것')] },
  analysis: { name: '입지 분석', many: 4, slots: ['지도'], texts: [section('02  SITE'), label('SITE ANALYSIS'), t('제목', { start: '입지 분석' }), t('한 줄 설명', { hint: '입지의 특징을 한 줄로' }),
    ...([['LOCATION', '역에서 걸리는 시간과 주변 매장, 유동 인구가 모이는 길과의 거리를 적습니다.'], ['STRENGTH', '- 입지에서 좋은 점\n- 공간에서 좋은 점\n- 외부에서 보이는 면'], ['WEAKNESS', '- 불리한 점\n- 수용 인원이나 전기 같은 제한\n- 시공 제한'], ['STRATEGY', '✓ 불리한 점을 푸는 방법\n✓ 지나가는 사람을 들어오게 하는 방법\n✓ 미리 알릴 것']] as const)
      .flatMap(([name, hint], i) => [t(`묶음 ${i + 1} 이름`, { start: name }), t(`묶음 ${i + 1} 내용`, { long: true, hint })])] },
  divider: { name: '간지', many: 8, slots: [], texts: [t('번호', { start: '01' }), t('영문 제목', { start: 'Concept' }), t('한글 제목', { start: '컨셉' })] },
  key: { name: '컨셉 문장', many: 4, slots: ['배경 사진'], texts: [section('01  CONCEPT'), label('CONCEPT'), t('컨셉 이름', { hint: 'Concept Name' }), t('컨셉 한 문장', { hint: '“컨셉을 설명하는 한 문장”' })] },
  scenario: { name: '컨셉 이야기', many: 4, slots: ['큰 사진', '오른쪽 위 사진', '오른쪽 가운데 사진', '왼쪽 아래 사진', '가운데 아래 사진', '오른쪽 아래 사진'], texts: [section('01  CONCEPT'), label('CONCEPT SCENARIO'), t('제목 (두 줄까지)', { long: true, hint: 'Concept Name\nPOPUP STORE' }), t('컨셉 한 문장', { hint: '“컨셉을 설명하는 한 문장”' }),
    t('본문 (강조 **굵게**)', { long: true, max: 900, hint: '컨셉이 어디에서 나왔는지, 브랜드의 어떤 생각을 공간으로 옮겼는지 적습니다. **층마다 또는 방마다 어떤 장면을 만드는지** 이어서 적고, 방문객이 어떤 순서로 경험하는지 마무리합니다.' })] },
  keywords: { name: '키워드', many: 4, slots: pics(3), texts: [section('01  CONCEPT'), label('CONCEPT KEYWORD'), t('키워드 세 개', { hint: 'Color·Material·Light' }), ...[1, 2, 3].flatMap(i => [t(`키워드 ${i}`, { hint: `키워드 ${i}` }), t(`설명 ${i}`, { long: true, hint: '이 키워드가 공간의 어디에서 어떤 색과 질감으로 보이는지 두세 줄로 적습니다.' })])] },
  space: { name: '공간 컨셉', many: 4, slots: [...pics(5), ...Array.from({ length: 6 }, (_, i) => `재료 ${i + 1}`)], texts: [section('01  CONCEPT'), label('SPACE CONCEPT'), t('제목', { hint: '공간 컨셉을 말하는 제목' }),
    t('본문', { long: true, max: 900, hint: '층과 구역을 어떻게 나누는지, 구역마다 무엇을 하는지 적습니다. 구역이 어떤 색과 재료, 조명으로 이어지는지와 설치와 철수 방법을 함께 적습니다.' }), ...tags(5), t('재료 제목', { start: 'MATERIAL' }),
    ...[1, 2, 3, 4, 5, 6].flatMap(i => [t(`재료 ${i} 이름`, { hint: `(0${i}) 재료 이름` }), t(`재료 ${i} 쓰는 곳`, { hint: '쓰는 곳' })])] },
  mood: { name: '톤앤무드', many: 6, slots: pics(5), texts: [section('01  CONCEPT'), label('TONE & MOOD'), t('제목', { hint: '1F  공간 이름' }), lines('톤 이름', 'MAIN TONE\nSUB TONE\nPOINT\nMOOD'), lines('톤 설명', '', '가장 넓게 쓰는 색과 재료\n함께 쓰는 색과 재료\n눈에 띄게 할 색과 재료\n조명과 전체 분위기'),
    ...tags(5), lines('색 이름', '', 'COLOR 1\nCOLOR 2\nCOLOR 3\nCOLOR 4\nCOLOR 5'), lines('색 번호', '', '#E8E3DC\n#D6CFC6\n#C9D3DB\n#D9C7BE\n#C9CCD0')] },
  plan: { name: '공간 구성과 동선', many: 4, slots: ['왼쪽 도면', '오른쪽 도면'], texts: [section('02  DESIGN'), label('ZONING & CIRCULATION'), t('제목', { start: '공간 구성과 동선' }), t('왼쪽 층 이름', { start: '1F' }), lines('왼쪽 구역 이름', '', '입구\n카운터\n중앙 테이블\n벽 진열\n체험\n포토존'),
    t('오른쪽 층 이름', { start: '2F' }), lines('오른쪽 구역 이름', '', '진열\n라운지\n포토존'), t('점선 화살표 설명', { start: '관람 동선', free: true })] },
  zone4: zone('구역 (사진 4장)', 4),
  zone5: zone('구역 (사진 5장)', 5),
  zone5r: zone('구역 (사진 5장, 오른쪽 크게)', 5),
  zone6: zone('구역 (사진 6장)', 6),
  zone4x: zone('구역 (사진 4장, 도면 없음)', 4, false),
  end: { name: '마지막', slots: [], texts: [
    t('회사 소개 (두 줄까지)', { long: true, start: '(주)아트리어 디자인스튜디오는 다양한 시대적 상황 속에서 단순함을 탐구하며,\n고객의 취향과 라이프스타일에 맞는 기능적 아름다운 공간을 연구하는 디자인 전문가입니다.' }),
    lines('회사 정보', '설립 연도 2018년 03월 01일\n법인 전환 2021년 07월 15일\n사업자등록번호 302-88-02334\n산업디자인전문회사 등록'),
    t('맨 아래 한 줄', { free: true, start: 'THE WKLY X ARTERIOR 공동 제안' })] },
}
/** 모든 장에 함께 쓰는 글 (표지에서 적음) */
export const PROPOSAL_SHARED: Text[] = [t('왼쪽 위 이름 (영문 · 모든 장)', { hint: 'BRAND NAME' }), t('버전 날짜')]
export const PROPOSAL_START = ['cover', 'brand', 'site', 'analysis', 'divider', 'key', 'scenario', 'keywords', 'space', 'mood', 'mood', 'divider', 'plan', 'zone5', 'zone6', 'zone6', 'zone4', 'zone5r', 'zone6', 'zone4x', 'end']
/** 처음 만들 때 장마다 다르게 넣는 값: 둘째 간지, 구역 번호, 2층 구역의 색 */
export function proposalStart(pages: string[][]) {
  let gaps = 0, zones = 0
  for (const p of pages) {
    if (p[0] === 'divider' && gaps++) { p[2] = '02'; p[3] = 'Design'; p[4] = '구역별 디자인' }
    if (p[0].startsWith('zone')) {
      zones++
      p[3] = `ZONE ${String(zones).padStart(2, '0')}`
      if (zones > 4) { p[8] = '하늘'; const at = PROPOSAL_KINDS[p[0]].texts.findIndex(x => x.label === '도면 이름'); if (at > 0) p[at + 2] = 'KEY PLAN l 2F' }
    }
  }
}

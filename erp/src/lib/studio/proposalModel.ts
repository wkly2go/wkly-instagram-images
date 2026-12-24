// 제안서의 자료 모양 (2026-12-24 대표 '콘텐츠 제작실에 제안서 항목 넣어주고 첨부한 파일을 바탕으로 템플릿을 만들어줘') — 그림은 proposal.ts
//  - 한 장 1528 × 1080 (A4 가로 비율). pages[장] = [장 종류, 사진 자리, ...글] · 칸 순서를 바꾸지 말고 새 칸은 맨 뒤에만
//  - hint 는 비어 있을 때 미리보기에만 보이는 예시 글. 고객사 이름 · 금액 · 사진은 여기 적지 말 것 (저장소가 공개될 수 있음)
import type { Kind, Text } from './classicModel'
import type { StudioDoc } from './model'

const t = (label: string, more: Omit<Text, 'label'> = {}): Text => ({ label, ...more })
const lines = (label: string, start: string, hint?: string): Text => t(`${label} (한 줄에 하나)`, { long: true, start, hint })
const section = (start: string) => t('오른쪽 위 장 이름', { start })
const label = (start: string) => t('작은 제목', { start })
/** 사진 왼쪽 아래 이름표 */
const tags = (n: number) => Array.from({ length: n }, (_, i) => t(`사진 ${i + 1} 이름표`, { free: true }))
const pics = (n: number) => Array.from({ length: n }, (_, i) => `사진 ${i + 1}`)
/** 이 장에서 따로 바꾼 글자 색 ('열쇠=#색;…'). 입력 칸으로 보이지 않고 '글자 색'에서 고름 */
const TINT = t('글자 색', { free: true, tint: true })
const BODY = '이 칸에는 공간의 의도와 방문객이 하는 일을 적습니다. 무엇이 어디에 놓이는지, 어떤 색과 재료를 쓰는지, 방문객이 어떤 순서로 움직이는지를 차례로 적으면 됩니다.'
export const TONES = ['베이지', '하늘']
const SWATCHES = ['#E8E3DC', '#D6CFC6', '#C9D3DB', '#D9C7BE', '#C9CCD0']
/** 구역 장: 사진 자리는 [위치 도면, 사진 …]. 사진은 넣은 만큼 늘어나고 자리는 tile.ts 가 정함 */
export const CELL_MAX = 12
export const ZONE = { tone: 8, plan: 9, floor: 10, marks: 11, tags: 12 }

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
    ...SWATCHES.flatMap((c, i) => [t(`색 ${i + 1} 이름`, { hint: `COLOR ${i + 1}` }), t(`색 ${i + 1}`, { start: c, color: true })]), ...tags(5)] },
  plan: { name: '공간 구성과 동선', many: 4, slots: ['왼쪽 도면', '오른쪽 도면'], texts: [section('02  DESIGN'), label('ZONING & CIRCULATION'), t('제목', { start: '공간 구성과 동선' }), t('왼쪽 층 이름', { start: '1F' }), lines('왼쪽 구역 이름', '', '입구\n카운터\n중앙 테이블\n벽 진열\n체험\n포토존'),
    t('오른쪽 층 이름', { start: '2F' }), lines('오른쪽 구역 이름', '', '진열\n라운지\n포토존'), t('점선 화살표 설명', { start: '관람 동선', free: true })] },
  zone: { name: '구역', many: 20, slots: ['위치 도면'], texts: [section('02  DESIGN'), label('ZONE 01'), t('구역 이름', { hint: '구역 이름' }), t('한 줄 설명', { hint: '이 구역을 한 줄로 설명하는 글' }), t('설명 제목', { start: 'SPACE POINT' }),
    t('설명', { long: true, max: 900, hint: BODY }), t('왼쪽 판 색', { options: TONES }), t('위치 도면', { options: ['넣기', '빼기'] }), t('도면 이름', { start: 'KEY PLAN l 1F' }), t('도면 위 번호 (한 줄에 하나)', { long: true, free: true }), ...tags(CELL_MAX)] },
  end: { name: '마지막', slots: [], texts: [
    t('회사 소개 (두 줄까지)', { long: true, start: '(주)아트리어 디자인스튜디오는 다양한 시대적 상황 속에서 단순함을 탐구하며,\n고객의 취향과 라이프스타일에 맞는 기능적 아름다운 공간을 연구하는 디자인 전문가입니다.' }),
    lines('회사 정보', '설립 연도 2018년 03월 01일\n법인 전환 2021년 07월 15일\n사업자등록번호 302-88-02334\n산업디자인전문회사 등록'),
    t('맨 아래 한 줄', { free: true, start: 'THE WKLY X ARTERIOR 공동 제안' })] },
}
// 나중에 새 글 칸을 더할 때는 이 줄 뒤에서 push 할 것(앞에 끼우면 저장된 제안서의 칸이 밀림)
for (const k of Object.values(PROPOSAL_KINDS)) k.texts.push(TINT)
/** 모든 장에 함께 쓰는 글 (표지에서 적음) */
export const PROPOSAL_SHARED: Text[] = [t('왼쪽 위 이름 (영문 · 모든 장)', { hint: 'BRAND NAME' }), t('버전 날짜')]
/** 같은 모양의 장은 한 장씩만. 더 필요하면 '다음에 장 넣기'나 '이 장 복제' (2026-12-24 대표 '완전히 같은 템플릿이니 하나로') */
export const PROPOSAL_START = ['cover', 'brand', 'site', 'analysis', 'divider', 'key', 'scenario', 'keywords', 'space', 'mood', 'divider', 'plan', 'zone', 'end']
/** 처음 만들 때 다르게 넣는 값: 둘째 간지 */
export function proposalStart(pages: string[][]) {
  const second = pages.filter(p => p[0] === 'divider')[1]
  if (second) { second[2] = '02'; second[3] = 'Design'; second[4] = '구역별 디자인' }
}

// ── 글자 색 (2026-12-24 대표 '일괄변경도 가능하고 각각 하나씩도')
//  - 요소의 tint = [열쇠, 처음 색]. 하나씩 고른 색 → 모두 바꾼 색 → 처음 색 순서로 씀
//  - 열쇠 '@14' 는 그 장의 14번 칸에 고른 색 그대로, '~14' 는 그 색 위에서 읽히는 글자 색 (색상 칸)
export type Tint = [string, string]
const HEX = /^#?[0-9a-f]{6}$/i
export const hexOf = (v: string | undefined) => (HEX.test(v?.trim() ?? '') ? `#${v!.trim().replace('#', '').toUpperCase()}` : '#E4E4E4')
/** 어두운 색 위에는 흰 글자 */
const over = (c: string) => { const v = parseInt(c.slice(1), 16); return (v >> 16) * 0.3 + (v >> 8 & 255) * 0.59 + (v & 255) * 0.11 > 140 ? '#0e0f11' : '#ffffff' }
const tintAt = (p: string[]) => (PROPOSAL_KINDS[p[0]]?.texts.indexOf(TINT) ?? -1) + 2
const tintsOf = (p: string[]): Record<string, string> => Object.fromEntries((p[tintAt(p)] ?? '').split(';').filter(Boolean).map(x => x.split('=')))
export function tintOf(d: StudioDoc, n: number, [key, base]: Tint): string {
  const p = d.pages[n]
  if (!p) return base
  if (key[0] === '@') return hexOf(p[Number(key.slice(1))])
  if (key[0] === '~') return over(hexOf(p[Number(key.slice(1))]))
  return tintsOf(p)[key] ?? d.tint ?? base
}
/** 하나만 바꿈. null 이면 처음(또는 모두 바꾼) 색으로 */
export function setTint(d: StudioDoc, n: number, key: string, color: string | null): StudioDoc {
  const p = [...d.pages[n]], at = key[0] === '@' ? Number(key.slice(1)) : tintAt(p)
  while (p.length <= at) p.push('')
  if (key[0] === '@') p[at] = hexOf(color ?? '')
  else { const all = tintsOf(p); if (color) all[key] = color; else delete all[key]; p[at] = Object.entries(all).map(x => x.join('=')).join(';') }
  return { ...d, pages: d.pages.map((q, i) => (i === n ? p : q)) }
}
/** 모든 장을 한꺼번에. 하나씩 바꾼 색도 이 색으로 맞춤. null 이면 모두 처음 색으로 */
export const setAllTints = (d: StudioDoc, color: string | null): StudioDoc => ({ ...d, tint: color ?? undefined, pages: d.pages.map(p => (p[tintAt(p)] ? p.map((v, i) => (i === tintAt(p) ? '' : v)) : p)) })
export const hasTint = (d: StudioDoc, n: number, key: string) => !!tintsOf(d.pages[n])[key]

// ── 구역 장의 사진: 넣고 빼고 옮기면 이름표도 함께
export const isZone = (d: StudioDoc, n: number) => d.pages[n]?.[0] === 'zone'
export const cellsOf = (p: string[]) => (p[1] ? p[1].split(',').slice(1) : [])
const withCells = (d: StudioDoc, n: number, cells: string[], names: string[], more: Partial<StudioDoc> = {}): StudioDoc => ({ ...d, ...more, pages: d.pages.map((p, i) => {
  if (i !== n) return p
  const q = [...p]
  q[1] = [p[1].split(',')[0], ...cells].join()
  for (let k = 0; k < CELL_MAX; k++) q[ZONE.tags + k] = names[k] ?? ''
  return q
}) })
const namesOf = (p: string[]) => cellsOf(p).map((_, i) => p[ZONE.tags + i] ?? '')
export function addCell(d: StudioDoc, n: number, slot: string, photo: string, ratio: number): StudioDoc {
  const p = d.pages[n], cells = cellsOf(p)
  return cells.length >= CELL_MAX ? d : withCells(d, n, [...cells, slot], namesOf(p), { photos: { ...d.photos, [slot]: photo }, ratio: { ...d.ratio, [slot]: ratio } })
}
export function dropCell(d: StudioDoc, n: number, slot: string): StudioDoc {
  const p = d.pages[n], at = cellsOf(p).indexOf(slot), out = <T,>(x: Record<string, T> = {}) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== slot))
  return at < 0 ? d : withCells(d, n, cellsOf(p).filter(s => s !== slot), namesOf(p).filter((_, i) => i !== at), { photos: out(d.photos), adjust: out(d.adjust), ratio: out(d.ratio) })
}
export function moveCell(d: StudioDoc, n: number, slot: string, by: -1 | 1): StudioDoc {
  const p = d.pages[n], cells = cellsOf(p), names = namesOf(p), at = cells.indexOf(slot), to = at + by
  if (at < 0 || to < 0 || to >= cells.length) return d
  for (const list of [cells, names]) [list[at], list[to]] = [list[to], list[at]]
  return withCells(d, n, cells, names)
}

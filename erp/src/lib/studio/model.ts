// 콘텐츠 제작실 자료 모양 · 규칙 (2026-12-22 · 화면 pages/Studio.tsx · 그림 engine.ts · 시험 tests/content-studio.test.ts)
// 디자인 코드(engine.ts)는 맥 편집실과 같은 배열 자리(pages[장][칸])를 쓰므로 칸 순서를 바꾸지 말 것. 0 = 장 이름 · 1 = 사진 자리 · 2부터 글.

import { freeOf, NEW, type Layer } from './layers.ts'
import { cellsOf } from './proposalModel.ts'
import { classicCaption, classicDoc, classicFields, classicName, classicPages, classicSlotName, classicSlots, classicTitle, KINDS, pinsOf, type ClassicKey } from './classicModel.ts'

export type SeriesKey = 'interview' | 'tour' | 'brand' | 'items' | 'venue' | 'trend' | 'free' | 'proposal'
export type Adjust = [zoom: number, x: number, y: number]
export interface StudioDoc {
  /** 지금 인스타그램에 올라가는 디자인(classicModel.ts). 없으면 확정 전 새 디자인 */
  classic?: boolean
  pages: string[][]
  /** 공간 대관만: 표지 글 · 장마다 [사진 자리, 분류, 제목, 세부, 설명] */
  info?: string[]
  body?: string[][]
  /** 팝업 순례만: 일정표로 만들지(지도 표지), 사진으로 만들지 */
  schedule?: boolean
  /** 게시글 첫 문장 */
  lead: string
  /** 직접 고친 게시글. null 이면 본문에서 자동으로 */
  caption: string | null
  /** 사진 자리 → 사진 id */
  photos: Record<string, string>
  adjust: Record<string, Adjust>
  /** 템플릿에서 고정한 글 칸 (classicModel.ts fixKey) */
  fixed?: string[]
  /** 직접 편집한 장 (장 순서 그대로 · null 은 지금 디자인 그대로 · layers.ts) */
  free?: (Layer[] | null)[]
  /** 제안서: 모든 장의 글자 색을 한꺼번에 바꾼 색 · 사진 자리 → 폭 / 높이 (proposalModel.ts) */
  tint?: string
  ratio?: Record<string, number>
  /** 화면 크기 (layers.ts SIZES · 없으면 피드 3:4) */
  size?: string
}
export interface StudioItem {
  id: string; series: SeriesKey; title: string; week: string; doc: StudioDoc; revision: number; review_id: string | null
  created_by: string | null; updated_by: string | null; created_at: string; updated_at: string
}
export interface StudioPhoto { id: string; item_id: string; name: string; path: string }

/** 새 디자인 여섯 시리즈를 팀원에게 열지 (2026-12-22 대표 '아직 신규 디자인 적용하지마 인스타그램에 있는 기존 디자인으로 작업해').
 *  false 인 동안: 팀원 화면에 안 보이고, 관리자는 미리 보기만 · 검수로 보내지 못함. 대표가 디자인을 확정하면 true 로 */
export const DESIGN_OPEN = false
export const CARDS = '/review?m=six'
/** 지금 디자인 캐러셀 목록 */
export const CARRY = '/review?m=carousel'
export const SERIES: { key: SeriesKey; name: string; form: '캐러셀' | '릴스'; pages: number }[] = [
  { key: 'interview', name: 'What’s 인터뷰', form: '캐러셀', pages: 6 },
  { key: 'tour', name: '팝업 순례', form: '캐러셀', pages: 6 },
  { key: 'brand', name: '팝업 브랜드 소개', form: '릴스', pages: 6 },
  { key: 'items', name: '팝업 아이템 8', form: '릴스', pages: 10 },
  { key: 'venue', name: '공간 대관', form: '캐러셀', pages: 7 },
  { key: 'trend', name: '트렌드 리포트', form: '캐러셀', pages: 7 },
  { key: 'free', name: '자유 디자인', form: '캐러셀', pages: 1 },
]
/** 지금 인스타그램 디자인으로 만드는 네 가지 — 팀원 모두 씀 */
export const CLASSIC = SERIES.filter((s): s is typeof s & { key: ClassicKey } => s.key in KINDS).map(s => ({ ...s, pages: classicPages(s.key) }))
export const usable = (d: StudioDoc) => DESIGN_OPEN || !!d.classic
/** 제안서 (2026-12-24) — 인스타그램에 올리는 것이 아니라 PDF 로 받음. 주별 목록 · 검수 · 게시 · 광고에 넣지 않으려고 SERIES 와 따로 둠 */
const PROPOSAL: (typeof SERIES)[number] = { key: 'proposal', name: '제안서', form: '캐러셀', pages: 21 }
export const PROPOSALS = '/review?m=proposal'
export const seriesOf = (k: SeriesKey) => (k === 'proposal' ? PROPOSAL : SERIES.find(s => s.key === k)!)
/** 한 콘텐츠에 넣을 수 있는 장 수 */
export const maxPages = (k: SeriesKey) => (k === 'proposal' ? 40 : 20)
export const isReel = (k: SeriesKey) => seriesOf(k).form === '릴스'
/** 릴스 장면이 바뀌는 때 (1/30초) — 맥 편집실과 같은 길이: 13초 · 19초 */
export const CUTS: Partial<Record<SeriesKey, number[]>> = { brand: [0, 45, 105, 180, 255, 330, 390], items: [0, 45, 103, 161, 219, 277, 335, 393, 451, 510, 570] }

const TAG = '@theweekly_magazine'
const kst = (now: Date) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
/** 그 주 월요일 (한국 날짜) */
export function weekOf(now = new Date()): string {
  const d = new Date(`${kst(now)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7)
  return d.toISOString().slice(0, 10)
}
export function weekLabel(week: string): string {
  const a = new Date(`${week}T00:00:00Z`), b = new Date(a.getTime() + 6 * 86400_000)
  return `${a.getUTCMonth() + 1}.${a.getUTCDate()} – ${b.getUTCMonth() + 1}.${b.getUTCDate()}`
}
export const addWeeks = (week: string, n: number) => new Date(Date.parse(`${week}T00:00:00Z`) + n * 7 * 86400_000).toISOString().slice(0, 10)

export const tourPages = (schedule: boolean, day: string): string[][] => schedule
  ? [['커버', 't0', '성수 · 여의도 · 홍대', '팝업 순례', '3개 지역  /  6곳', `${day.replaceAll('-', '.')} 기준`],
     ...['성수', '여의도', '홍대'].map((r, i) => [r, `t${i + 1}`, r, ...Array<string>(10).fill('')]),
     ['한눈에 보기', 't4', '먼저 끝나는 순서', '방문 직전 공식 채널에서 시간과 예약을 확인하세요.'],
     ['저장', 't5', '다음 순례는 어디로?', '이번 주 일정은 저장하고 다음 코스는 팔로우로 받아보세요.']]
  : [['커버', 't0', '', '팝업 순례', '', `${day.replaceAll('-', '.')} 촬영`],
     ...[1, 2, 3, 4].map(i => [`장면 ${i}`, `t${i}`, '', '', '']),
     ['저장', 't5', '다음 순례는 어디로?', '이번 주 코스는 저장하고 다음 코스는 팔로우로 받아보세요.']]

export function emptyDoc(key: SeriesKey, now = new Date(), classic = false): StudioDoc {
  const day = kst(now)
  if (classic) return classicDoc(key as ClassicKey, day)
  const doc: StudioDoc = { pages: [], lead: '', caption: null, photos: {}, adjust: {} }
  if (key === 'interview') doc.pages = [['커버', 's0', '', '현장 인터뷰', '', ''], ['현장', 's1', '', '', ''], ...[2, 3, 4].map(i => [`질문 ${i - 1}`, `s${i}`, '', '', '']), ['마무리', 's5', '', '여러분이 직접 묻고 싶은 건 무엇인가요?', '다음 인터뷰는 더위클리에서', TAG]]
  if (key === 'tour') { doc.schedule = true; doc.pages = tourPages(true, day) }
  if (key === 'brand') doc.pages = [['브랜드', '', '', '', ''], ...[1, 2, 3, 4].map(i => [`장면 ${i}`, `b${i - 1}`, '', '']), ['엔딩', '', '다음 팝업도 팔로우', TAG]]
  if (key === 'items') doc.pages = [['커버', '', '', 'THE WEEKLY   /   FIELD PICKS'], ...Array.from({ length: 8 }, (_, i) => [`아이템 ${i + 1}`, `p${i}`, '', '', '']), ['엔딩', '', '어느 번호가 제일 좋나요?', '팔로우하고 다음 주 8개도 만나세요']]
  if (key === 'venue') {
    doc.info = ['', '', '', '', '', '', '내부', '외부']
    doc.body = [['c2', 'LOCATION', '', '', ''], ['c19', 'SCALE', '', '', ''], ['c24', 'LAYOUT', '', '', ''], ['c1', 'FLOW', '', '', ''], ['c6', 'LIGHT', '', '', ''], ['c18', 'BOOKING', '대관 문의 전 저장하기', '일정 · 예상 인원 · 설치와 철수', `설치부터 철수까지 필요한 날짜를 적고, 가능한 시간과 견적을 문의하세요. 다음 공간은 ${TAG}에서 확인하세요.`]]
    doc.pages = Array.from({ length: 7 }, () => ['', '', ''])
  }
  if (key === 'trend') doc.pages = [['커버', 'tr0', '트렌드 리포트', '', `${day.replaceAll('-', '.')} 촬영`, ''], ['한눈에 보기', '', '', ''], ...[1, 2, 3].map(i => [`사례 ${i}`, `tr${i}`, '', '', '', '']), ['기획 메모', '', '도면에 먼저 표시할 세 곳', '', '', ''], ['다음 호', '', '한 곳만 바꾼다면?', '', '저장해 두고 다음 기획 회의에서 꺼내 보세요.', '팔로우하고 다음 트렌드 리포트도 만나세요.']]
  return doc
}

export interface Field { label: string; at: ['pages' | 'body', number, number] | ['info', number]; value: string; long: boolean; head?: string; need: boolean; options?: string[]; max?: number; hint?: string; color?: boolean }
const L = {
  interview: [['인터뷰 대상', '분류', '한 줄 주제', '도입 문구'], ['제목', '기간', '도입 문구'], ...Array<string[]>(3).fill(['질문', '핵심 문장', '답변 요약']), ['대상', '마무리 질문', '저장 안내', '계정']],
  brand: [['브랜드명', '지역', '시즌 또는 기간'], ...Array<string[]>(4).fill(['장면 제목', '설명 또는 주소']), ['마무리 문구', '계정 또는 링크']],
  items: [['이번 주 테마', '지역과 주차'], ...Array<string[]>(8).fill(['아이템명', '팝업명 또는 가격', '고른 이유']), ['마무리 질문', '행동 유도']],
}
const PLACE = ['팝업명', '장소', '주소', '기간', '분류']
function labels(key: SeriesKey, doc: StudioDoc, n: number): string[] {
  if (key === 'trend') {
    const last = doc.pages.length - 1
    return !n ? ['시리즈명', '이번 호 질문', '촬영일', '주제'] : n === 1 ? ['핵심 요약', '취재 범위와 관찰'] : n === last ? ['독자 질문', '참여 문구', '저장 안내', '다음 호 안내'] : n === last - 1 ? ['제목', '확인할 것 1', '확인할 것 2', '확인할 것 3'] : ['발견한 특징', '팝업명', '관찰과 해석', '짧은 분류']
  }
  if (key === 'tour') return n === 0 ? ['지역', '제목', '구성', '기준일'] : n === 5 ? ['마무리 질문', '안내'] : !doc.schedule ? ['장면', '관찰 포인트', '안내'] : n === 4 ? ['제목', '안내'] : ['지역', ...PLACE, ...PLACE]
  return L[key as keyof typeof L][n]
}
const LONG = /도입|요약|답변|설명|관찰|안내|이유|문구$|저장|주소$/
/** 이 장의 입력 칸 */
export function fieldsOf(key: SeriesKey, doc: StudioDoc, n: number): Field[] {
  if (doc.classic) return classicFields(key, doc, n)
  if (key === 'venue') {
    if (!n) return ['공간명', '지역', '면적', '특징', '가까운 역', '한 줄 소개', '왼쪽 사진 이름', '오른쪽 사진 이름'].map((label, i) => ({ label, at: ['info', i], value: doc.info![i] ?? '', long: false, need: true }))
    return ['분류', '제목', '세부 정보', '설명'].map((label, i) => ({ label, at: ['body', n - 1, i + 1], value: doc.body![n - 1][i + 1] ?? '', long: i === 3, need: true }))
  }
  const map = key === 'tour' && doc.schedule && n > 0 && n < 4
  return labels(key, doc, n).flatMap((label, i): Field[] => {
    if (map && i === 0) return [] // 지도 그림이 세 지역으로 정해져 있어 지역 이름은 고치지 않음
    const head = map && (i === 1 || i === 6) ? `${'ABCDEF'[(n - 1) * 2 + (i === 6 ? 1 : 0)]}번 팝업` : undefined
    return [{ label, at: ['pages', n, i + 2], value: doc.pages[n][i + 2] ?? '', long: LONG.test(label), head, need: true }]
  })
}
export function setField(doc: StudioDoc, at: Field['at'], value: string): StudioDoc {
  if (at[0] === 'info') return { ...doc, info: doc.info!.map((v, i) => (i === at[1] ? value : v)) }
  const [k, n, c] = at
  return { ...doc, [k]: doc[k]!.map((row, i) => { if (i !== n) return row; const next = [...row]; while (next.length <= c) next.push(''); next[c] = value; return next }) }
}
export const pageCount = (key: SeriesKey, doc: StudioDoc) => (key === 'venue' && !doc.classic ? doc.body!.length + 1 : doc.pages.length)
export function pageName(key: SeriesKey, doc: StudioDoc, n: number): string {
  if (doc.classic) return classicName(key, doc, n)
  if (key !== 'venue') return doc.pages[n][0]
  return n ? ['위치', '크기', '배치', '동선', '조명', '문의'][n - 1] : '커버'
}

/** 이 장에 들어가는 사진 자리 (여러 장에 함께 쓰는 자리는 처음 나오는 장에서 올림) */
export function slotsOf(key: SeriesKey, doc: StudioDoc, n: number): string[] {
  if (doc.classic) return classicSlots(doc, n)
  if (key === 'venue') return !n ? ['c19', 'c24'] : n === 3 ? ['c24', 'c9'] : [doc.body![n - 1][0]]
  if (key === 'tour' && doc.schedule) return []
  if (key === 'items' && (!n || n === 9)) return Array.from({ length: 8 }, (_, i) => `p${i}`)
  if (key === 'trend' && (n === 1 || n >= doc.pages.length - 2)) return doc.pages.slice(2, -2).map(r => r[1])
  return doc.pages[n][1] ? [doc.pages[n][1]] : []
}
export const allSlots = (key: SeriesKey, doc: StudioDoc) => [...new Set(Array.from({ length: pageCount(key, doc) }, (_, n) => slotsOf(key, doc, n)).flat())]
/** 자리 이름 (사람이 읽는 것) */
export function slotName(key: SeriesKey, slot: string, doc?: StudioDoc): string {
  if (doc?.classic) return classicSlotName(key, doc, slot)
  if (key === 'items') return `아이템 ${Number(slot.slice(1)) + 1}`
  if (key === 'trend') return slot === 'tr0' ? '표지' : `사례 ${slot.slice(2)}`
  if (key === 'venue') return ({ c2: '위치', c19: '내부', c24: '외부', c9: '외부 (좁은 칸)', c1: '동선', c6: '조명', c18: '문의' } as Record<string, string>)[slot] ?? slot
  return '사진'
}

/** 그림 코드에 넘길 자료. 미리보기에서는 빈 글 자리에 칸 이름을 보여 줌 */
export function drawData(key: SeriesKey, doc: StudioDoc, preview: boolean) {
  let d = doc
  if (preview) for (let n = 0; n < pageCount(key, doc); n++) for (const f of fieldsOf(key, doc, n)) if (!f.value.trim()) d = setField(d, f.at, f.label)
  const day = /(\d{4})\.(\d{1,2})/.exec(d.pages[0]?.[5] ?? '')
  return { pages: d.pages, info: d.info, body: d.body, schedule: !!d.schedule, transcript: /인터뷰/.test(d.pages[0]?.[3] ?? ''), mode: 'short', asof: day ? `${day[1]}-${day[2].padStart(2, '0')}` : kst(new Date()).slice(0, 7) }
}

const no = (n: number) => String(n).padStart(2, '0')
const hash = (s: string) => (s.replace(/[^가-힣a-z0-9]/gi, '') ? `#${s.replace(/[^가-힣a-z0-9]/gi, '')}` : '')
/** 본문에서 자동으로 쓰는 게시글 */
export function autoCaption(key: SeriesKey, d: StudioDoc): string {
  if (d.classic) return classicCaption(key, d)
  const p = d.pages
  let out: string[] = []
  if (key === 'interview') out = [`${p[0][2]}  /  What’s 인터뷰`, p[0][5], [p[1][2], p[1][3]].filter(Boolean).join('   /   '), ...p.slice(2, 5).map((r, i) => `${no(i + 1)}  ${r[2]}\n${r[4]}`), `${p[5][3]}\n${p[5][4]}  ${TAG}`, `#더위클리 #팝업스토어 ${hash(p[0][2])}`]
  if (key === 'tour') out = [`팝업 순례  /  ${d.schedule ? p[0][5] : p[0][2]}`, d.lead, ...(d.schedule
    ? [...p.slice(1, 4).map((r, n) => `[${r[2]}]\n${[3, 8].map((i, j) => `${'ABCDEF'[n * 2 + j]}.  ${r[i]}  ·  ${r[i + 3]}\n${r[i + 1]}  /  ${r[i + 2]}`).join('\n\n')}`), p[4][3]]
    : p.slice(1, 5).map((r, i) => `${no(i + 1)}  ${r[2]}  /  ${r[3]}\n${r[4]}`)), `${p[5][3]}  ${TAG}`, `#더위클리 #팝업순례 ${d.schedule ? '#성수팝업 #여의도팝업 #홍대팝업' : '#팝업스토어'}`]
  if (key === 'brand') out = [d.lead, p[0].slice(2).filter(Boolean).join('  /  '), p.slice(1, 5).map((r, i) => `${no(i + 1)}  ${r[2]}\n${r[3]}`).join('\n\n'), p[5].slice(2).join('  '), `#더위클리 #팝업브랜드 ${hash(p[0][2])}`]
  if (key === 'items') out = [d.lead, `팝업 아이템 8  /  ${p[0][2]}`, p.slice(1, 9).map((r, i) => `${no(i + 1)}  ${r[2]}  ·  ${r[3]}\n${r[4]}`).join('\n\n'), `${p[9][3]}  ${TAG}`, '#더위클리 #팝업아이템 #팝업추천']
  if (key === 'venue') out = [`${d.info![0]}  /  ${d.info![1]} 공간 대관`, d.lead, d.body![0].slice(3).join('\n'), ...d.body!.slice(1, 5).map((r, i) => `${no(i + 1)}  ${r[2]}\n${r[4]}`), d.body![5][4], '#더위클리 #공간대관 #팝업공간']
  if (key === 'trend') { const a = p[p.length - 2], b = p[p.length - 1]; out = [p[0][3], `${p[0][2]}  /  ${p[0][5]}  ·  ${p[0][4]}`, `${p[1][2]}\n${p[1][3]}`, ...p.slice(2, -2).map((r, i) => `${no(i + 1)}  ${r[3]}  ·  ${r[5]}\n${r[2]}\n${r[4]}`), `${a[2]}\n${a.slice(3).map(s => `□  ${s}`).join('\n')}`, `${b[2]}\n${b[3]}`, `${b[4]}\n${b[5]}  ${TAG}`, '#더위클리 #트렌드리포트 #팝업스토어 #공간기획 #팝업디자인'] }
  return out.map(s => s.trim()).filter(Boolean).join('\n\n')
}
export const captionOf = (key: SeriesKey, d: StudioDoc) => d.caption ?? autoCaption(key, d)
/** 게시글 첫 문장을 따로 적는 시리즈 */
export const hasLead = (key: SeriesKey, d?: StudioDoc) => (d?.classic ? key === 'tour' || key === 'free' : ['tour', 'brand', 'items', 'venue'].includes(key))

/** 검수에 보내기 전에 남은 것: 장 번호와 까닭. 없으면 빈 목록 */
/** 글을 새로 넣으면 들어 있는 예시 글 */
const SAMPLE = [true, false].map(big => NEW.text(1080, 1440, big).s!)
export function missing(key: SeriesKey, d: StudioDoc): { page: number; text: string }[] {
  const out: { page: number; text: string }[] = []
  const seen = new Set<string>()
  for (let n = 0; n < pageCount(key, d); n++) {
    const blank = fieldsOf(key, d, n).filter(f => f.need && !f.value.trim())
    const slots = slotsOf(key, d, n).filter(s => !d.photos[s] && !seen.has(s))
    slots.forEach(s => seen.add(s))
    const pins = d.classic && key === 'tour' && !n ? pinsOf(d).filter(p => !p.at) : []
    const parts = [blank.length ? (blank.length > 2 ? `글 ${blank.length}칸` : blank.map(f => f.label).join(', ')) : '', slots.length ? `사진 ${slots.length}장` : '', pins.length ? `지도 자리 ${pins.map(p => p.letter).join(', ')}` : ''].filter(Boolean)
    const kept = d.free?.[n]?.filter(l => l.t === 'text' && SAMPLE.includes(l.s!)).length
    if (kept) parts.push(`아직 안 바꾼 글 ${kept}개`)
    if (d.pages[n]?.[0] === 'zone' && key === 'proposal' && !freeOf(d, n) && !cellsOf(d.pages[n]).length) parts.push('공간 사진')
    if (key === 'free' && !d.free?.[n]?.length) parts.push('빈 장')
    if (parts.length) out.push({ page: n, text: parts.join(', ') })
  }
  if (hasLead(key, d) && d.caption == null && !d.lead.trim()) out.push({ page: -1, text: '게시글 첫 문장' })
  return out
}
export const defaultTitle = (key: SeriesKey, d: StudioDoc) => key === 'proposal' ? (classicTitle(key, d) || '새 제안서').slice(0, 80) : `${seriesOf(key).name} ${(d.classic ? classicTitle(key, d) : key === 'venue' ? d.info![0] : key === 'trend' ? d.pages[0][5] : key === 'tour' && d.schedule ? d.pages[0][5].replace(' 기준', '') : d.pages[0][2]) || '새 콘텐츠'}`.slice(0, 80)

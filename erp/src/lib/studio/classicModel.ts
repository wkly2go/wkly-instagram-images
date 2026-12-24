// 지금 인스타그램에 올라가는 캐러셀 네 가지의 자료 모양 (2026-12-23 대표 '너가 인트라넷에 코드작업으로 업데이트해')
//  - 디자인 원본은 회사 피그마의 최근 게시물(인터뷰 듀오마트 · 공간 대관 서울브루어리 · 팝업 순례 12월 4주차 · 트렌드 리포트 주황). 그림은 classic.ts
//  - pages[장] = [장 종류, 사진 자리(쉼표로), ...글]. 칸 순서를 바꾸면 저장한 글이 어긋나니 새 칸은 맨 뒤에만 더할 것
//  - **두 별표** 로 감싼 말은 강조: 인터뷰는 굵게, 공간 대관은 분홍 칠, 트렌드 리포트는 노란 글자
import { boundIn, freeOf, freeSlots, withFree, type Layer } from './layers.ts'
import type { Field, SeriesKey, StudioDoc } from './model'
import { cellsOf, isZone, PROPOSAL_KINDS, PROPOSAL_SHARED, PROPOSAL_START, proposalStart, ZONE } from './proposalModel.ts'

export type ClassicKey = Exclude<SeriesKey, 'brand' | 'items'>
export interface Text { label: string; long?: boolean; /** 비워도 되는 칸 */ free?: boolean; options?: string[]; max?: number; start?: string; /** 비어 있을 때 미리보기에 보이는 예시 글 */ hint?: string; /** 색 고르기 칸 */ color?: boolean; /** 입력 칸으로 보이지 않음 (제안서 글자 색) */ tint?: boolean }
export interface Kind { name: string; slots: string[]; texts: Text[]; /** 더하거나 지울 수 있는 장. 숫자는 가장 많은 장 수 */ many?: number }

const t = (label: string, more: Omit<Text, 'label'> = {}): Text => ({ label, ...more })
const LONG = { long: true }, FREE = { free: true }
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
  },
  tour: {
    map: { name: '지도 표지', slots: [], texts: [t('지역', { options: REGIONS }), t('주차 (예: 12월 4주차)')] },
    crowd: { name: '혼잡도', slots: [], many: 1, texts: [t('그래프 이름 (예: 성수카페거리 · 10~21시 예보)'), t('확인한 날짜 (예: 26. 12. 21. MON)'), t('확인한 시각 (예: 09:09)'), ...HOURS.map(h => t(`${h}시`, { options: LEVELS })), t('안내 한 줄'), t('요약 한 줄'), t('자료 출처')] },
    popup: { name: '팝업', slots: ['포스터 또는 사진'], many: 7, texts: [t('팝업 이름'), t('기간'), t('장소'), t('사진 출처 계정', FREE), t('지도에 적을 짧은 이름', FREE)] },
    end: { name: '마지막', slots: [], texts: [] },
  },
  trend: {
    cover: { name: '표지', slots: ['표지 사진'], texts: [t(`제목 (강조 ${GOLD})`), t('제목 아래 글'), t('요점 (세 줄)', LONG), t('자료', { start: '자료 · 더위클리 트렌드 리포트' }), t('사진 설명', { start: '사진 · 더위클리' })] },
    wide: { name: '사진 세 장', slots: ['왼쪽 사진', '가운데 사진', '오른쪽 사진'], many: 3, texts: [t('제목 (두 줄까지)', LONG), t('내용 (세 줄)', LONG), t('자료'), t('사진 설명', { start: '사진 · 더위클리' })] },
    tall: { name: '사례', slots: ['사진'], many: 8, texts: [t('제목 (두 줄까지)', LONG), t('내용 (세 줄)', LONG), t('팝업 이름과 기간'), t('사진 설명', { start: '사진 · 더위클리' })] },
    insight: { name: '인사이트', slots: ['사진'], many: 2, texts: [t('제목', { start: 'WKLY Insight' }), t('작은 제목'), t('확인할 것 (세 줄)', LONG), t('자료', { start: '정리 · 더위클리' }), t('사진 설명', { start: '사진 · 더위클리' })] },
    end: { name: '마지막', slots: [], texts: [] },
  },
  // 빈 화면에서 직접 만드는 것 — 글 · 사진은 모두 요소(layers.ts)
  free: { page: { name: '빈', slots: [], many: 20, texts: [] } },
  proposal: PROPOSAL_KINDS,
}
/** 모든 장에 함께 쓰는 글 (표지 장에서 적음) */
export const SHARED: Record<ClassicKey, Text[]> = {
  interview: [t('영문 주소 (두 줄까지)', LONG), t('영문 기간 (두 줄까지)', LONG), t('사진 제공')],
  venue: [t('지역 영문 (예: SEONGDONG, SEOUL)'), t('공간 이름 영문'), t('동네 영문 (예: SEONGSU)'), t('사진 · 자료 출처')],
  tour: [],
  trend: [t('날짜 (예: 26. 12. 22)')],
  free: [],
  proposal: PROPOSAL_SHARED,
}
const START: Record<ClassicKey, string[]> = {
  interview: ['cover', 'photo', 'photo', 'photo', 'photo', 'qa', 'qa', 'qa', 'end'],
  venue: ['cover', 'size', 'two', 'plan', 'use', 'four', 'keys', 'brands', 'save', 'end'],
  tour: ['map', 'popup', 'popup', 'popup', 'popup', 'popup', 'end'],
  trend: ['cover', 'wide', 'tall', 'tall', 'tall', 'insight', 'tall', 'end'],
  free: ['page'],
  proposal: PROPOSAL_START,
}
export const classicPages = (key: ClassicKey) => START[key].length
const isClassic = (key: SeriesKey): key is ClassicKey => key in KINDS
const kindOf = (key: SeriesKey, d: StudioDoc, n: number): Kind => (isClassic(key) ? KINDS[key][d.pages[n][0]] : undefined) ?? { name: '장', slots: [], texts: [] }

function newPage(key: ClassicKey, kind: string, used: string[]): string[] {
  const k = KINDS[key][kind]
  let last = Math.max(0, ...used.map(s => Number(s.slice(1)) || 0))
  return [kind, k.slots.map(() => `c${++last}`).join(','), ...k.texts.map(x => x.start ?? x.options?.[0] ?? '')]
}
/** 처음부터 있는 템플릿 (2026-12-23 대표 '여러가지 템플릿을 저장해서 제작하는 방식도 좋은거 같아'). 디자인은 네 가지 그대로이고 장 구성만 다름 */
const reps = (kind: string, n: number) => Array<string>(n).fill(kind)
export const STARTERS: { id: string; series: ClassicKey; name: string; kinds?: string[]; region?: string; size?: string }[] = [
  { id: 'interview', series: 'interview', name: '인터뷰 기본' },
  { id: 'interview-short', series: 'interview', name: '인터뷰 짧게', kinds: ['cover', ...reps('photo', 2), ...reps('qa', 2), 'end'] },
  { id: 'interview-photo', series: 'interview', name: '인터뷰 사진 많이', kinds: ['cover', ...reps('photo', 7), 'qa', 'end'] },
  { id: 'tour', series: 'tour', name: '성수 5곳', region: '성수' },
  { id: 'tour-yeouido', series: 'tour', name: '여의도 5곳', region: '여의도' },
  { id: 'tour-hongdae', series: 'tour', name: '홍대 5곳', region: '홍대' },
  { id: 'tour-short', series: 'tour', name: '3곳 짧게', kinds: ['map', ...reps('popup', 3), 'end'] },
  { id: 'tour-crowd', series: 'tour', name: '혼잡도와 7곳', kinds: ['map', 'crowd', ...reps('popup', 7), 'end'] },
  { id: 'venue', series: 'venue', name: '공간 대관 기본' },
  { id: 'trend', series: 'trend', name: '트렌드 기본' },
  { id: 'trend-short', series: 'trend', name: '트렌드 짧게', kinds: ['cover', 'wide', ...reps('tall', 2), 'insight', 'end'] },
  { id: 'free', series: 'free', name: '빈 화면 피드' },
  { id: 'free-story', series: 'free', name: '빈 화면 스토리', size: 'story' },
  { id: 'trend-cases', series: 'trend', name: '트렌드 사례 모음', kinds: ['cover', ...reps('tall', 6), 'insight', 'end'] },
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

export function classicDoc(key: ClassicKey, today: string, kinds = START[key]): StudioDoc {
  const doc: StudioDoc = { classic: true, pages: [], info: SHARED[key].map(() => ''), lead: '', caption: null, photos: {}, adjust: {} }
  if (key === 'trend') doc.info = [today.slice(2).replaceAll('-', '. ')]
  for (const kind of kinds) doc.pages.push(newPage(key, kind, usedSlots(doc)))
  // 인터뷰 사진 장은 지금 게시물처럼 제목이 아래 · 위로 번갈아
  if (key === 'interview') doc.pages.filter(p => p[0] === 'photo').forEach((p, i) => { p[5] = i % 4 === 1 || i % 4 === 2 ? '위' : '아래' })
  if (key === 'proposal') { doc.size = 'a4'; doc.info = ['', today.replaceAll('-', '.')]; proposalStart(doc.pages) }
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
  return { classic: true, pages, info: SHARED[key].map((_, i) => (has.has(`i.${i}`) ? d.info?.[i] ?? '' : '')), lead: '', caption: null, photos: {}, adjust: {}, fixed: keep, ...(d.free ? { free: d.free } : {}), ...(d.size ? { size: d.size } : {}) }
}
/** 고정할지 고를 수 있는 글: 적어 둔 칸만. 만드는 날로 바뀌는 트렌드 리포트 날짜는 뺌 */
export function fixable(key: ClassicKey, d: StudioDoc): { key: string; label: string; value: string }[] {
  return d.pages.flatMap((_, n) => classicFields(key, d, n).filter(f => !f.options && f.value.trim() && !(key === 'trend' && f.at[0] === 'info'))
    .map(f => ({ key: fixKey(f.at), label: `${f.at[0] === 'info' ? '함께 쓰는 글' : `${n + 1}. ${classicName(key, d, n)}`} · ${short(f.label)}`, value: f.value.trim() })))
}
/** 고른 템플릿으로 새 콘텐츠. 트렌드 리포트의 날짜는 오늘로 */
export function docFromTemplate(key: ClassicKey, body: StudioDoc, today: string): StudioDoc {
  const doc: StudioDoc = { ...structuredClone(body), photos: {}, adjust: {} }
  return key === 'trend' ? { ...doc, info: classicDoc(key, today).info } : doc
}

const field = (x: Text, at: Field['at'], value: string): Field => ({ label: x.free ? `${x.label} (없으면 비움)` : x.label, at, value, long: !!x.long, need: !x.free, options: x.options, max: x.max, hint: x.hint, color: x.color })
export function classicFields(key: SeriesKey, d: StudioDoc, n: number): Field[] {
  // 직접 편집하며 지운 글은 입력 칸에서도 뺌
  const free = freeOf(d, n), left = free && boundIn(free)
  const own = kindOf(key, d, n).texts.flatMap((x, i) => (x.tint || (left && !x.options && !x.color && !left.has(String(i + 2))) || (isZone(d, n) && (i + 2 >= ZONE.tags + cellsOf(d.pages[n]).length || (d.pages[n][ZONE.plan] === '빼기' && (i + 2 === ZONE.floor || i + 2 === ZONE.marks)))) ? [] : [field(x, ['pages', n, i + 2], d.pages[n][i + 2] ?? '')]))
  const shared = n || !isClassic(key) ? [] : SHARED[key].map((x, i) => field(x, ['info', i], d.info?.[i] ?? ''))
  if (shared.length) shared[0].head = '모든 장에 함께 쓰는 글'
  return [...own, ...shared]
}
export const classicSlots = (d: StudioDoc, n: number) => (freeOf(d, n) ? freeSlots(freeOf(d, n)!) : d.pages[n]?.[1] ? d.pages[n][1].split(',').slice(isZone(d, n) && d.pages[n][ZONE.plan] === '빼기' ? 1 : 0) : [])
export function classicSlotName(key: SeriesKey, d: StudioDoc, slot: string): string {
  const n = d.pages.findIndex((_, i) => classicSlots(d, i).includes(slot))
  if (n < 0) return '사진'
  const at = d.pages[n][1].split(',').indexOf(slot)
  return kindOf(key, d, n).slots[at] ?? (isZone(d, n) && at > 0 ? `사진 ${at}` : '사진')
}
export function classicName(key: SeriesKey, d: StudioDoc, n: number): string {
  if (key === 'free') return '장'
  const { name, many } = kindOf(key, d, n)
  const same = d.pages.filter(p => p[0] === d.pages[n][0])
  return many && many > 1 && same.length > 1 ? `${name} ${same.indexOf(d.pages[n]) + 1}` : name
}

// ── 장 더하기 · 빼기 · 옮기기. 표지와 마지막 장은 그대로
export const addable = (key: SeriesKey, d: StudioDoc) => (d.classic && isClassic(key) ? Object.entries(KINDS[key]).filter(([k, v]) => v.many && d.pages.filter(p => p[0] === k).length < v.many).map(([kind, v]) => ({ kind, name: v.name })) : [])
export const removable = (key: SeriesKey, d: StudioDoc, n: number) => !!d.classic && !!kindOf(key, d, n).many && d.pages.length > 1
export function addPage(key: SeriesKey, d: StudioDoc, kind: string, after: number): { doc: StudioDoc; at: number } {
  if (!isClassic(key)) return { doc: d, at: after }
  const at = key === 'free' ? after + 1 : Math.min(after + 1, d.pages.length - 1)
  const page = newPage(key, kind, usedSlots(d))
  // 구역 번호는 지금까지의 구역 다음 번호로
  if (key === 'proposal' && kind === 'zone') page[3] = `ZONE ${String(d.pages.filter(p => p[0] === 'zone').length + 1).padStart(2, '0')}`
  return { doc: { ...d, ...refix(d, n => (n < at ? n : n + 1)), pages: [...d.pages.slice(0, at), page, ...d.pages.slice(at)] }, at }
}
export function removePage(d: StudioDoc, n: number): StudioDoc {
  const gone = classicSlots(d, n), keep = <T,>(x: Record<string, T>) => Object.fromEntries(Object.entries(x).filter(([k]) => !gone.includes(k.replace('pin:', ''))))
  return { ...d, ...refix(d, i => (i === n ? null : i > n ? i - 1 : i)), pages: d.pages.filter((_, i) => i !== n), photos: keep(d.photos), adjust: keep(d.adjust) }
}
/** 이 장 복제: 사진도 같은 것으로, 바로 뒤에 */
export function copyPage(key: SeriesKey, d: StudioDoc, n: number): StudioDoc {
  const { doc, at } = addPage(key, d, d.pages[n][0], n), from = new Set([...d.pages[n][1].split(',').filter(Boolean), ...classicSlots(d, n)]), adjust = { ...doc.adjust }, photos = { ...doc.photos }, ratio = { ...doc.ratio }
  let last = Number(newSlot(doc).slice(1))
  const to: Record<string, string> = Object.fromEntries(d.pages[n][1].split(',').filter(Boolean).flatMap((s, i) => { const t = doc.pages[at][1].split(',')[i]; return t ? [[s, t]] : [] }))
  for (const s of from) { to[s] ??= `c${last++}`; if (photos[s]) photos[to[s]] = photos[s]; if (adjust[s]) adjust[to[s]] = adjust[s]; if (ratio[s]) ratio[to[s]] = ratio[s] }
  const list = freeOf(d, n), next = { ...doc, photos, adjust, ...(d.ratio ? { ratio } : {}), pages: doc.pages.map((p, i) => (i === at ? [p[0], d.pages[n][1].split(',').filter(Boolean).map(s => to[s]).join(), ...d.pages[n].slice(2)] : p)) }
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
export const pinsOf = (d: StudioDoc): Pin[] => d.pages.filter(p => p[0] === 'popup').map((p, i) => {
  const key = `pin:${p[1]}`, at = d.adjust[key]
  return { letter: 'ABCDEFG'[i] ?? '', name: p[6]?.trim() || p[2] || '', key, at: at ? [at[1], at[2]] : null }
})
export const MAP = { x: 55, y: 328, w: 973, h: 873 }

export const plain = (s: string) => s.replaceAll('**', '')
const one = (s: string | undefined) => plain(s ?? '').replace(/\s*\n\s*/g, ' ').trim()
const tag = (s: string | undefined) => { const v = (s ?? '').replace(/[^가-힣a-z0-9]/gi, ''); return v ? `#${v}` : '' }
/** 장에 적은 글로 만드는 게시글. 적지 않은 말을 보태지 않음 */
export function classicCaption(key: SeriesKey, d: StudioDoc): string {
  const p = d.pages, of = (k: string) => p.filter(r => r[0] === k), c = p[0]
  let out: string[] = []
  if (key === 'interview') out = [[one(c[4]), 'What’s 인터뷰'].filter(Boolean).join('  /  '), plain(c[6]), of('photo').map(r => [one([r[2], r[3]].filter(Boolean).join(' ')), one(r[4])].filter(Boolean).join('\n')).filter(Boolean).join('\n\n'), of('qa').map(r => one(r[2])).filter(Boolean).map(q => `Q. ${q.replace(/^Q\.\s*/, '')}`).join('\n'), d.info?.[2] ? `사진 제공: ${one(d.info[2])}` : '', `#더위클리 #브랜드인터뷰 ${tag(c[2])} ${tag(c[4])}`]
  if (key === 'venue') {
    const size = of('size')[0], save = of('save')[0]
    out = [[one(c[4]), one(c[3])].filter(Boolean).join('  /  '), plain(c[5]), size ? [[3, 4], [5, 6], [7, 8]].filter(([, v]) => one(size[v])).map(([l, v]) => `${one(size[l])}  ${one(size[v])}`).join('\n') : '', of('keys').flatMap(r => [3, 5, 7].map(i => [one(r[i]), one(r[i + 1])].filter(Boolean).join('\n'))).filter(Boolean).join('\n\n'), save ? [one(save[3]), one(save[5])].filter(Boolean).join('\n') : '', `#더위클리 #공간대관 #팝업공간 ${tag(c[4])}`]
  }
  if (key === 'tour') out = [`${one(c[3])} ${one(c[2])} 팝업 순례`.trim(), d.lead, of('popup').map((r, i) => [`${'ABCDEFG'[i]}. ${one(r[2])}`, one(r[3]), one(r[4])].filter(Boolean).join('\n')).join('\n\n'), `#더위클리 #팝업순례 #팝업스토어 ${tag(c[2] ? `${c[2]}팝업` : '')}`]
  if (key === 'trend') out = [one(c[2]), one(c[3]), plain(c[4]), ...of('tall').map(r => [one(r[2]), plain(r[3] ?? ''), one(r[4])].filter(Boolean).join('\n')), ...of('insight').map(r => [one(r[3]), plain(r[4] ?? '')].filter(Boolean).join('\n')), '#더위클리 #트렌드리포트 #팝업스토어']
  if (key === 'free') out = [d.lead, '#더위클리 #팝업스토어']
  return out.map(s => s.trim().replace(/ {3,}/g, '  ')).filter(Boolean).join('\n\n')
}
export const classicTitle = (key: SeriesKey, d: StudioDoc) => one(key === 'free' ? '' : key === 'proposal' ? d.pages[0][2] : key === 'tour' ? `${d.pages[0][3]} ${d.pages[0][2]}` : key === 'trend' ? d.pages[0][2] : d.pages[0][4])

/** 미리보기: 빈 칸 자리에 칸 이름 (비워도 되는 칸은 비워 둠) */
export function classicPreview(key: SeriesKey, d: StudioDoc): StudioDoc {
  const pages = d.pages.map((row, n) => { const next = [...row]; kindOf(key, d, n).texts.forEach((x, i) => { if (!x.free && !next[i + 2]?.trim()) next[i + 2] = x.hint ?? short(x.label) }); return next })
  return { ...d, pages, info: d.info?.map((v, i) => (v.trim() || !isClassic(key) || SHARED[key][i].free ? v : SHARED[key][i].hint ?? short(SHARED[key][i].label))) }
}
export const short = (s: string) => s.replace(/\s*\(.*\)$/, '')

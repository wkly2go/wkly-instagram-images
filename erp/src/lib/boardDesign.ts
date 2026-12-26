// 위클리 보드 '디자인' 칸의 규칙 (2026-12-26 대표 '위클리보드에 켄바 기능넣어')
//  - 디자인 템플릿 · 글 묶음 · 도형 · 사진 틀 · 색 조합 · 크기 바꿔 복사. 유료 캔바 연결 없이 우리 보드 요소로 만들어 넣은 뒤 하나하나 고칠 수 있음
//  - 색은 역할(바탕 · 글 · 강조 …)로 적어 두어 색 조합을 한 번에 바꿈 (요소의 customData.role)
//  - 순수 함수 (시험 tests/board-design.test.ts) · 화면은 components/BoardDesign.tsx · 보드에 넣기는 components/boardDesignActs.ts
import { BOARD_FONT } from './boardFonts.ts'
import { bgFields, type FEl } from './boardFrames.ts'
import { isClosedLine } from './boardProps.ts'
import { MASKS, PATHS, POINTS, type PathKind } from './studio/shapes.ts'

// ── 색 조합 (바탕은 늘 밝게 — 검정 · 다크 디자인 금지) ──
export type Role = 'bg' | 'ink' | 'sub' | 'accent' | 'on' | 'soft'
export type Palette = Record<Role, string>
export const PALETTES: { key: string; name: string; c: Palette }[] = [
  { key: 'wkly', name: '더위클리 노랑', c: { bg: '#ffffff', ink: '#141414', sub: '#5a5f69', accent: '#ffe100', on: '#141414', soft: '#f4f4f2' } },
  { key: 'mono', name: '흑백', c: { bg: '#ffffff', ink: '#1e1e1e', sub: '#5f6368', accent: '#1e1e1e', on: '#ffffff', soft: '#ececea' } },
  { key: 'cream', name: '크림', c: { bg: '#fbf6ec', ink: '#3b2a1a', sub: '#6d5a48', accent: '#b4532a', on: '#ffffff', soft: '#f0e6d4' } },
  { key: 'coral', name: '코랄', c: { bg: '#fff8f6', ink: '#3a1d1a', sub: '#75504a', accent: '#ff8a75', on: '#3a1d1a', soft: '#ffe5df' } },
  { key: 'sky', name: '하늘', c: { bg: '#f7fbff', ink: '#12304d', sub: '#4a647d', accent: '#1f6fb5', on: '#ffffff', soft: '#dcecfa' } },
  { key: 'forest', name: '숲', c: { bg: '#f8fbf5', ink: '#1d3324', sub: '#4c6353', accent: '#2f7048', on: '#ffffff', soft: '#e0ecdd' } },
  { key: 'violet', name: '라벤더', c: { bg: '#fbf9ff', ink: '#2d2150', sub: '#5f5480', accent: '#6b4fc4', on: '#ffffff', soft: '#e8e1fa' } },
  { key: 'rose', name: '로즈', c: { bg: '#fff9fb', ink: '#43192a', sub: '#7a4f5f', accent: '#f7a8c0', on: '#43192a', soft: '#fde6ed' } },
]

// ── 템플릿 한 장을 이루는 것. 자리는 그 장의 px ──
export type Item =
  | { k: 'rect' | 'oval'; x: number; y: number; w: number; h: number; fill?: Role; line?: Role; sw?: number; r?: number }
  | { k: 'path'; shape: BoardShape; x: number; y: number; w: number; h: number; fill?: Role; line?: Role; sw?: number }
  | { k: 'text'; x: number; y: number; w: number; t: string; fs: number; c?: Role; b?: boolean; al?: 'left' | 'center' | 'right'; lh?: number }
  | { k: 'line'; x: number; y: number; w: number; h: number; c?: Role; sw?: number; arrow?: boolean }
  | { k: 'photo'; x: number; y: number; w: number; h: number; r?: number; mask?: Mask }
/** 사진 틀 모양 ('oval' = 동그라미) */
export type Mask = PathKind | 'oval'
export const MASK_LIST: { key: Mask; name: string }[] = [{ key: 'oval', name: '동그라미' }, ...PATHS.filter(p => MASKS.includes(p.key))]

// ── 도형: 제작실 도형 + 보드에서 자주 쓰는 것 ──
export type BoardShape = PathKind | 'bubble' | 'ribbon' | 'ticket' | 'step' | 'para' | 'penta'
export const BOARD_SHAPES: { key: BoardShape; name: string }[] = [
  ...PATHS, { key: 'bubble', name: '말풍선' }, { key: 'ribbon', name: '리본' }, { key: 'ticket', name: '티켓' }, { key: 'step', name: '단계 화살' }, { key: 'para', name: '기운 네모' }, { key: 'penta', name: '오각형' },
]
type Pt = [number, number]
const EXTRA: Record<Exclude<BoardShape, PathKind>, Pt[]> = {
  bubble: [[0, 0], [1, 0], [1, 0.78], [0.42, 0.78], [0.22, 1], [0.24, 0.78], [0, 0.78]],
  ribbon: [[0, 0], [1, 0], [0.92, 0.5], [1, 1], [0, 1], [0.08, 0.5]],
  ticket: [[0, 0], [1, 0], [1, 0.36], [0.965, 0.42], [0.95, 0.5], [0.965, 0.58], [1, 0.64], [1, 1], [0, 1], [0, 0.64], [0.035, 0.58], [0.05, 0.5], [0.035, 0.42], [0, 0.36]],
  step: [[0, 0], [0.82, 0], [1, 0.5], [0.82, 1], [0, 1], [0.18, 0.5]],
  para: [[0.18, 0], [1, 0], [0.82, 1], [0, 1]],
  penta: [[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]],
}
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 14): Pt[] => Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] })
const curve = (a: Pt, b: Pt, c: Pt, d: Pt, n = 8): Pt[] => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]) as Pt })
/** 도형의 테두리 점(px · 왼쪽 위 0,0). 처음과 끝이 같은 닫힌 모양 */
export function shapePoints(k: BoardShape, w: number, h: number): Pt[] {
  const PI = Math.PI
  let p: Pt[]
  if (k === 'pill') {
    const r = Math.min(w, h) / 2
    p = w >= h ? [...arc(w - r, r, r, r, -PI / 2, PI / 2), ...arc(r, r, r, r, PI / 2, PI * 1.5)] : [...arc(r, r, r, r, PI, 2 * PI), ...arc(r, h - r, r, r, 0, PI)]
  } else if (k === 'arch') {
    const r = Math.min(w / 2, h)
    p = [[0, h], ...arc(w / 2, r, w / 2, r, PI, 2 * PI, 24), [w, h]]
  } else if (k === 'heart') {
    const s: Pt = [0.5, 1]
    p = [s, ...curve(s, [0.1, 0.72], [0, 0.5], [0, 0.3]), ...curve([0, 0.3], [0, 0.08], [0.14, 0], [0.27, 0]), ...curve([0.27, 0], [0.38, 0], [0.46, 0.06], [0.5, 0.17]),
      ...curve([0.5, 0.17], [0.54, 0.06], [0.62, 0], [0.73, 0]), ...curve([0.73, 0], [0.86, 0], [1, 0.08], [1, 0.3]), ...curve([1, 0.3], [1, 0.5], [0.9, 0.72], s)].map(([x, y]) => [x * w, y * h] as Pt)
  } else p = ((POINTS as Record<string, Pt[] | undefined>)[k] ?? EXTRA[k as keyof typeof EXTRA]).map(([x, y]) => [x * w, y * h])
  const [a, z] = [p[0], p[p.length - 1]]
  return Math.hypot(a[0] - z[0], a[1] - z[1]) < 0.01 ? [...p.slice(0, -1), [a[0], a[1]]] : [...p, [a[0], a[1]]]
}

// ── 템플릿 ──
export interface Template { id: string; group: string; name: string; w: number; h: number; items: Item[] }
const T = (x: number, y: number, w: number, t: string, fs: number, o: Partial<Extract<Item, { k: 'text' }>> = {}): Item => ({ k: 'text', x, y, w, t, fs, ...o })
const R = (x: number, y: number, w: number, h: number, fill: Role, r = 0): Item => ({ k: 'rect', x, y, w, h, fill, r })
const P = (x: number, y: number, w: number, h: number, o: { r?: number; mask?: Mask } = {}): Item => ({ k: 'photo', x, y, w, h, ...o })
const L = (x: number, y: number, w: number, h = 0, sw = 3, c: Role = 'ink'): Item => ({ k: 'line', x, y, w, h, sw, c })
const SNS = { w: 1080, h: 1350 }, STORY = { w: 1080, h: 1920 }, SLIDE = { w: 1920, h: 1080 }, A4P = { w: 794, h: 1123 }, A4L = { w: 1123, h: 794 }

export const TEMPLATES: Template[] = [
  // SNS 4:5
  { id: 'sns-title', group: 'SNS 피드 (4:5)', name: '큰 제목', ...SNS, items: [
    R(0, 0, 1080, 900, 'accent'), T(80, 90, 920, '이번 주 소식', 40, { b: true, c: 'on' }), T(80, 330, 920, '제목을 두 줄로\n적어 주세요', 128, { b: true, c: 'on', lh: 1.2 }),
    T(80, 970, 920, '설명을 한두 줄로 적어 주세요.\n언제, 어디서, 무엇을 하는지.', 44, { lh: 1.5 }), L(80, 1216, 920), T(80, 1246, 440, '브랜드 이름', 34, { b: true }), T(560, 1246, 440, '2027.00.00', 34, { al: 'right', c: 'sub' })] },
  { id: 'sns-photo', group: 'SNS 피드 (4:5)', name: '사진과 제목', ...SNS, items: [
    P(0, 0, 1080, 860), R(60, 770, 330, 90, 'accent'), T(60, 789, 330, '공간 소개', 40, { b: true, al: 'center', c: 'on' }), T(60, 910, 960, '사진을 설명하는\n제목을 적어 주세요', 84, { b: true, lh: 1.25 }), T(60, 1160, 960, '장소 · 기간 · 운영 시간', 40, { c: 'sub' })] },
  { id: 'sns-list', group: 'SNS 피드 (4:5)', name: '다섯 가지 목록', ...SNS, items: [
    T(80, 90, 920, '꼭 확인할 다섯 가지', 76, { b: true }), L(80, 220, 920, 0, 6),
    ...[0, 1, 2, 3, 4].flatMap((i): Item[] => [{ k: 'oval', x: 80, y: 280 + i * 200, w: 96, h: 96, fill: 'accent' }, T(80, 302 + i * 200, 96, String(i + 1), 40, { b: true, al: 'center', c: 'on' }), T(220, 278 + i * 200, 780, '항목 이름', 44, { b: true }), T(220, 344 + i * 200, 780, '한 줄로 설명을 적어 주세요', 34, { c: 'sub' })])] },
  { id: 'sns-quote', group: 'SNS 피드 (4:5)', name: '인터뷰 한마디', ...SNS, items: [
    R(0, 0, 1080, 1350, 'soft'), P(340, 110, 400, 400, { mask: 'oval' }), { k: 'path', shape: 'bubble', x: 80, y: 570, w: 920, h: 520, fill: 'bg' }, T(140, 650, 800, '“인터뷰에서 나온\n한마디를 적어 주세요”', 68, { b: true, al: 'center', lh: 1.4 }), T(80, 1150, 920, '이름 · 하는 일', 40, { al: 'center', c: 'sub' })] },
  { id: 'sns-before', group: 'SNS 피드 (4:5)', name: '시공 전과 후', ...SNS, items: [
    P(40, 150, 1000, 500), P(40, 690, 1000, 500), T(40, 40, 1000, '이렇게 바뀌었습니다', 60, { b: true }), R(40, 570, 170, 80, 'soft'), T(40, 588, 170, '전', 36, { b: true, al: 'center' }), R(40, 1110, 170, 80, 'accent'), T(40, 1128, 170, '후', 36, { b: true, al: 'center', c: 'on' }), T(40, 1236, 1000, '현장 이름 · 면적 · 작업 기간', 36, { c: 'sub' })] },
  // 스토리
  { id: 'story-notice', group: '스토리 (9:16)', name: '공지', ...STORY, items: [
    R(0, 0, 1080, 1920, 'soft'), R(90, 330, 900, 1260, 'bg', 48), { k: 'path', shape: 'pill', x: 390, y: 420, w: 300, h: 88, fill: 'accent' }, T(390, 440, 300, '알립니다', 38, { b: true, al: 'center', c: 'on' }), T(150, 610, 780, '공지 제목을\n적어 주세요', 100, { b: true, al: 'center', lh: 1.25 }), L(440, 940, 200, 0, 4), T(150, 1020, 780, '내용을 짧게 적어 주세요.\n날짜와 시간이 있으면 함께.', 46, { al: 'center', lh: 1.6 }), T(150, 1430, 780, '브랜드 이름', 40, { b: true, al: 'center', c: 'sub' })] },
  { id: 'story-photo', group: '스토리 (9:16)', name: '아치 사진', ...STORY, items: [
    P(140, 260, 800, 1000, { mask: 'arch' }), T(90, 1320, 900, '팝업 이름', 116, { b: true, al: 'center' }), T(90, 1480, 900, '2027.00.00 — 00.00', 52, { al: 'center' }), T(90, 1560, 900, '장소를 적어 주세요', 46, { al: 'center', c: 'sub' })] },
  // 발표
  { id: 'deck-cover', group: '발표 (16:9)', name: '표지', ...SLIDE, items: [
    R(0, 0, 760, 1080, 'accent'), P(840, 80, 1000, 920), T(90, 100, 600, '제안서', 40, { b: true, c: 'on' }), T(90, 360, 620, '프로젝트\n이름', 116, { b: true, c: 'on', lh: 1.2 }), T(90, 910, 620, '회사 이름 · 2027.00', 36, { c: 'on' })] },
  { id: 'deck-index', group: '발표 (16:9)', name: '차례', ...SLIDE, items: [
    T(120, 110, 600, '차례', 96, { b: true }), ...['개요', '공간과 동선', '일정', '예산', '운영'].flatMap((t, i): Item[] => [L(760, 130 + i * 170, 1040), T(760, 168 + i * 170, 120, `0${i + 1}`, 52, { b: true, c: 'sub' }), T(920, 168 + i * 170, 880, t, 52, { b: true })])] },
  { id: 'deck-numbers', group: '발표 (16:9)', name: '숫자 세 개', ...SLIDE, items: [
    T(120, 110, 1680, '숫자로 보는 결과', 72, { b: true }), ...[0, 1, 2].flatMap((i): Item[] => [R(120 + i * 580, 320, 520, 560, i === 1 ? 'accent' : 'soft', 32), T(150 + i * 580, 430, 460, '00', 200, { b: true, al: 'center', c: i === 1 ? 'on' : 'ink', lh: 1.1 }), T(150 + i * 580, 710, 460, '무엇의 숫자인지', 38, { al: 'center', c: i === 1 ? 'on' : 'sub' })])] },
  { id: 'deck-photo', group: '발표 (16:9)', name: '사진과 설명', ...SLIDE, items: [
    P(0, 0, 1060, 1080), T(1160, 170, 640, '장면의 제목', 76, { b: true }), L(1160, 300, 140, 0, 8), T(1160, 370, 640, '첫째 내용을 적어 주세요\n\n둘째 내용을 적어 주세요\n\n셋째 내용을 적어 주세요', 40, { lh: 1.5 }), T(1160, 930, 640, '사진 설명 · 출처', 30, { c: 'sub' })] },
  { id: 'deck-steps', group: '발표 (16:9)', name: '네 단계 일정', ...SLIDE, items: [
    T(120, 110, 1680, '진행 순서', 72, { b: true }), ...['기획', '설계', '제작', '설치'].flatMap((t, i): Item[] => [{ k: 'path', shape: 'step', x: 110 + i * 425, y: 360, w: 450, h: 190, fill: i % 2 ? 'soft' : 'accent' }, T(170 + i * 425, 423, 330, t, 50, { b: true, al: 'center', c: i % 2 ? 'ink' : 'on' }), T(150 + i * 425, 610, 370, '기간을 적어 주세요', 36, { b: true, al: 'center' }), T(150 + i * 425, 680, 370, '하는 일을\n두 줄로 적어 주세요', 32, { al: 'center', c: 'sub', lh: 1.5 })])] },
  { id: 'deck-compare', group: '발표 (16:9)', name: '두 안 비교', ...SLIDE, items: [
    T(120, 90, 1680, '두 안 비교', 72, { b: true }), ...[0, 1].flatMap((i): Item[] => [P(120 + i * 860, 240, 820, 460, { r: 24 }), R(120 + i * 860, 240, 150, 80, i ? 'soft' : 'accent'), T(120 + i * 860, 257, 150, i ? 'B안' : 'A안', 36, { b: true, al: 'center', c: i ? 'ink' : 'on' }), T(120 + i * 860, 740, 820, '안의 이름', 48, { b: true }), T(120 + i * 860, 820, 820, '· 좋은 점을 적어 주세요\n· 주의할 점을 적어 주세요', 36, { c: 'sub', lh: 1.6 })])] },
  // 인쇄
  { id: 'a4-poster', group: '포스터 · 인쇄 (A4)', name: '행사 포스터', ...A4P, items: [
    T(50, 46, 694, '행사 이름을\n크게 적어 주세요', 80, { b: true, lh: 1.18 }), P(50, 270, 694, 520), R(0, 850, 794, 273, 'accent'), T(50, 890, 694, '2027.00.00 (요일) 00:00', 40, { b: true, c: 'on' }), T(50, 956, 694, '장소와 주소를 적어 주세요', 26, { c: 'on' }), T(50, 1040, 694, '문의 · 신청 방법', 22, { c: 'on' })] },
  { id: 'a4-sign', group: '포스터 · 인쇄 (A4)', name: '현장 안내문', ...A4P, items: [
    { k: 'rect', x: 40, y: 40, w: 714, h: 1043, line: 'ink', sw: 6 }, { k: 'path', shape: 'tri', x: 317, y: 130, w: 160, h: 140, fill: 'accent', line: 'ink', sw: 4 }, T(317, 182, 160, '!', 72, { b: true, al: 'center', c: 'on', lh: 1.1 }), T(80, 340, 634, '공사 중입니다', 88, { b: true, al: 'center' }), T(80, 500, 634, '이용에 불편을 드려 죄송합니다.\n안전하게 마무리하겠습니다.', 34, { al: 'center', lh: 1.6 }), L(120, 700, 554), T(120, 740, 554, '공사 기간   2027.00.00 — 00.00\n작업 시간   00:00 — 00:00\n담당 · 연락처', 28, { lh: 1.9 })] },
  { id: 'a4-mood', group: '포스터 · 인쇄 (A4)', name: '무드보드', ...A4L, items: [
    P(40, 40, 420, 450), P(480, 40, 290, 215), P(480, 275, 290, 215), P(790, 40, 293, 450), T(40, 530, 560, '분위기 이름', 56, { b: true }), T(40, 620, 560, '재료와 색, 빛의 방향을\n두세 줄로 적어 주세요', 24, { c: 'sub', lh: 1.6 }),
    ...(['accent', 'soft', 'ink', 'sub'] as Role[]).map((c, i): Item => ({ k: 'oval', x: 640 + i * 114, y: 570, w: 100, h: 100, fill: c }))] },
  { id: 'a4-menu', group: '포스터 · 인쇄 (A4)', name: '메뉴 · 품목표', ...A4P, items: [
    R(0, 0, 794, 210, 'soft'), T(50, 62, 694, '메뉴 이름', 72, { b: true, al: 'center' }), ...[0, 1, 2, 3, 4, 5].flatMap((i): Item[] => [T(70, 270 + i * 126, 460, '품목 이름', 32, { b: true }), T(70, 316 + i * 126, 460, '짧은 설명', 22, { c: 'sub' }), T(560, 270 + i * 126, 164, '00,000', 32, { b: true, al: 'right' }), L(70, 368 + i * 126, 654, 0, 1, 'sub')]), T(50, 1056, 694, '안내 사항을 적어 주세요', 20, { al: 'center', c: 'sub' })] },
]

/** 글 묶음 — 페이지 폭 1080 기준 px. 넣을 때 페이지 크기에 맞춤 */
export const TEXT_SETS: { id: string; name: string; w: number; items: Item[] }[] = [
  { id: 'h1', name: '큰 제목', w: 860, items: [T(0, 0, 860, '큰 제목', 110, { b: true, lh: 1.2 })] },
  { id: 'h2', name: '작은 제목', w: 860, items: [T(0, 0, 860, '작은 제목', 60, { b: true })] },
  { id: 'body', name: '본문', w: 860, items: [T(0, 0, 860, '본문을 적어 주세요', 38, { lh: 1.5 })] },
  { id: 'pair', name: '제목과 설명', w: 860, items: [T(0, 0, 860, '제목을 적어 주세요', 84, { b: true }), T(0, 130, 860, '설명을 적어 주세요', 38, { c: 'sub' })] },
  { id: 'plate', name: '색 판 제목', w: 760, items: [R(0, 0, 760, 150, 'accent'), T(20, 32, 720, '제목을 적어 주세요', 64, { b: true, al: 'center', c: 'on' })] },
  { id: 'badge', name: '이름표', w: 320, items: [{ k: 'path', shape: 'pill', x: 0, y: 0, w: 320, h: 90, fill: 'accent' }, T(20, 20, 280, '새 소식', 38, { b: true, al: 'center', c: 'on' })] },
  { id: 'number', name: '큰 숫자', w: 420, items: [T(0, 0, 420, '01', 200, { b: true, lh: 1.05 }), T(0, 230, 420, '설명을 적어 주세요', 34, { c: 'sub' })] },
  { id: 'qa', name: '질문과 답', w: 860, items: [T(0, 0, 860, 'Q. 질문을 적어 주세요', 48, { b: true }), L(0, 84, 860), T(0, 108, 860, '답을 적어 주세요', 38, { lh: 1.5 })] },
  { id: 'when', name: '기간과 장소', w: 760, items: [T(0, 0, 120, '기간', 36, { b: true }), T(150, 0, 610, '날짜를 적어 주세요', 36), T(0, 66, 120, '장소', 36, { b: true }), T(150, 66, 610, '장소를 적어 주세요', 36)] },
]
/** 사진 배열 (0~1 칸) */
export const GRIDS: { id: string; name: string; at: [number, number, number, number][] }[] = [
  { id: 'g1', name: '한 장', at: [[0, 0, 1, 1]] },
  { id: 'g2', name: '두 장 나란히', at: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] },
  { id: 'g2v', name: '두 장 위아래', at: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] },
  { id: 'g3', name: '큰 것 하나와 둘', at: [[0, 0, 0.62, 1], [0.62, 0, 0.38, 0.5], [0.62, 0.5, 0.38, 0.5]] },
  { id: 'g4', name: '네 장', at: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  { id: 'g6', name: '여섯 장', at: [0, 1].flatMap(r => [0, 1, 2].map((c): [number, number, number, number] => [c / 3, r / 2, 1 / 3, 1 / 2])) },
]
export function gridItems(id: string, w: number, h: number): Item[] {
  const gap = Math.round(Math.min(w, h) * 0.02)
  return GRIDS.find(g => g.id === id)!.at.map(([x, y, cw, ch]) => P(Math.round(x * (w + gap)), Math.round(y * (h + gap)), Math.round(cw * (w + gap) - gap), Math.round(ch * (h + gap) - gap)))
}

// ── 템플릿 → 보드 요소 뼈대 ──
export interface TextFit { x: number; w: number; align: 'left' | 'center' | 'right' }
export interface Built { skeleton: Record<string, unknown>[]; texts: Record<string, TextFit>; ids: string[] }
/** 요소 뼈대. at = 놓을 자리(왼쪽 위) · k = 배율 · group 을 주면 한 묶음으로 */
export function build(items: readonly Item[], c: Palette, at: { x: number; y: number; k?: number }, id: (i: number) => string, group?: string): Built {
  const k = at.k ?? 1, skeleton: Record<string, unknown>[] = [], texts: Record<string, TextFit> = {}, ids: string[] = []
  items.forEach((it, i) => {
    const x = at.x + it.x * k, y = at.y + it.y * k, w = it.w * k
    const base = { id: id(i), x, y, roughness: 0, ...(group ? { groupIds: [group] } : {}) }
    ids.push(base.id)
    if (it.k === 'text') {
      const lh = it.lh ?? 1.35
      skeleton.push({ ...base, type: 'text', text: it.t, fontSize: Math.round(it.fs * k * 10) / 10, fontFamily: it.b ? BOARD_FONT.bold : BOARD_FONT.regular, textAlign: it.al ?? 'left', lineHeight: lh, strokeColor: c[it.c ?? 'ink'], customData: { role: { stroke: it.c ?? 'ink' } } })
      texts[base.id] = { x, w, align: it.al ?? 'left' }
      return
    }
    const h = it.h * k
    if (it.k === 'line') {
      skeleton.push({ ...base, type: it.arrow ? 'arrow' : 'line', width: w, height: h, points: [[0, 0], [w, h]], strokeColor: c[it.c ?? 'ink'], strokeWidth: Math.max(0.5, (it.sw ?? 3) * k), ...(it.arrow ? { endArrowhead: 'arrow' } : {}), customData: { role: { stroke: it.c ?? 'ink' } } })
      return
    }
    if (it.k === 'photo') {
      const look = { strokeColor: c.sub, strokeStyle: 'dashed', strokeWidth: Math.max(1, 2 * k), backgroundColor: c.soft, fillStyle: 'solid', customData: { role: { fill: 'soft', stroke: 'sub' }, photoSlot: { mask: it.mask ?? null } } }
      if (it.mask && it.mask !== 'oval') skeleton.push({ ...base, ...shapeAt(it.mask, x, y, w, h), type: 'line', ...look })
      else skeleton.push({ ...base, type: it.mask === 'oval' ? 'ellipse' : 'rectangle', width: w, height: h, roundness: it.r ? { type: 3, value: it.r * k } : null, ...look })
      return
    }
    const look = { backgroundColor: it.fill ? c[it.fill] : 'transparent', fillStyle: 'solid', strokeColor: it.line ? c[it.line] : 'transparent', strokeWidth: Math.max(0.5, (it.sw ?? 2) * k), customData: { role: { ...(it.fill ? { fill: it.fill } : {}), ...(it.line ? { stroke: it.line } : {}) } } }
    if (it.k === 'path') skeleton.push({ ...base, ...shapeAt(it.shape, x, y, w, h), type: 'line', ...look })
    else skeleton.push({ ...base, type: it.k === 'oval' ? 'ellipse' : 'rectangle', width: w, height: h, roundness: it.k === 'rect' && it.r ? { type: 3, value: it.r * k } : null, ...look })
  })
  return { skeleton, texts, ids }
}
/** 닫힌 선은 첫 점이 0,0 이어야 함 → 자리를 첫 점으로 옮김 */
function shapeAt(k: BoardShape, x: number, y: number, w: number, h: number) {
  const p = shapePoints(k, w, h), [ox, oy] = p[0]
  return { x: x + ox, y: y + oy, width: w, height: h, points: p.map(([a, b]) => [a - ox, b - oy]) }
}
/** 템플릿 한 장: 바탕 + 요소 + 프레임(맨 뒤) */
export function buildPage(t: Pick<Template, 'name' | 'w' | 'h' | 'items'>, c: Palette, at: { x: number; y: number }, tag: string): Built {
  const fid = `ds-${tag}-f`, body = build(t.items, c, at, i => `ds-${tag}-${i}`)
  const bg = { id: `ds-${tag}-bg`, type: 'rectangle', ...bgFields({ id: fid, x: at.x, y: at.y, width: t.w, height: t.h, version: 1, versionNonce: 1 } as FEl, { fill: c.bg, stroke: 'transparent' }), customData: { frameBg: true, role: { fill: 'bg' } } }
  return { ...body, skeleton: [bg, ...body.skeleton, { type: 'frame', id: fid, x: at.x, y: at.y, width: t.w, height: t.h, name: t.name, children: [bg.id, ...body.ids] }] }
}

// ── 이미 있는 페이지 고치기 ──
export { isClosedLine }
export interface DEl { id: string; type?: string; x: number; y: number; width: number; height: number; version: number; versionNonce: number; isDeleted?: boolean; frameId?: string | null; containerId?: string | null; customData?: Record<string, unknown> | null; points?: readonly (readonly [number, number])[]; [k: string]: unknown }
const bump = <E extends DEl>(e: E, patch: Partial<DEl>, now: number): E => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now })
/** 페이지에 색 조합 입히기: 역할이 적힌 것은 그 역할 색 · 역할이 없는 글은 글 색(도형 안 글은 그대로) · 바탕. 사진과 손으로 칠한 도형은 그대로 */
export function applyPalette<E extends DEl>(els: readonly E[], frameId: string, c: Palette, now = Date.now()): readonly E[] {
  let changed = false
  const next = els.map(e => {
    if (e.isDeleted || e.frameId !== frameId || e.type === 'image') return e
    const role = e.customData?.role as { fill?: Role; stroke?: Role } | undefined
    const patch: Partial<DEl> = {}
    if (e.customData?.frameBg) patch.backgroundColor = c.bg
    else if (role) { if (role.fill) patch.backgroundColor = c[role.fill]; if (role.stroke) patch.strokeColor = c[role.stroke] }
    else if (e.type === 'text' && !e.containerId) patch.strokeColor = c.ink
    if (!Object.keys(patch).some(k => e[k] !== patch[k])) return e
    changed = true
    return bump(e, patch, now)
  })
  return changed ? next : els
}

/** 다른 크기로: 복사한 페이지(frameId)를 w×h 에 맞춰 다시 놓음.
 *  전체를 같은 비율로 줄여 가운데 두고(맞춰 둔 줄 · 간격이 그대로), 종이 끝까지 닿아 있던 띠 · 바탕 · 사진만 새 종이 끝까지 늘림 */
export function refit<E extends DEl>(els: readonly E[], frameId: string, w: number, h: number, now = Date.now()): readonly E[] {
  const f = els.find(e => e.id === frameId && !e.isDeleted)
  if (!f || !f.width || !f.height) return els
  const k = Math.min(w / f.width, h / f.height), ox = f.x + (w - f.width * k) / 2, oy = f.y + (h - f.height * k) / 2
  const ex = f.width * 0.01, ey = f.height * 0.01
  return els.map(e => {
    if (e.id === frameId) return bump(e, { width: w, height: h }, now)
    if (e.isDeleted || e.frameId !== frameId) return e
    if (e.customData?.frameBg) return bump(e, { x: f.x, y: f.y, width: w, height: h }, now)
    const l = boxL(e) - f.x, t = boxT(e) - f.y
    const left = l <= ex, right = l + e.width >= f.width - ex, top = t <= ey, bottom = t + e.height >= f.height - ey
    const band = ((left && right) || (top && bottom)) && !e.angle && e.type !== 'text' && !photoInfo(e)?.mask && (e.type !== 'image' || !!natural(e))
    // 새 자리: 같은 비율 → 끝에 닿은 쪽만 종이 끝으로
    let x1 = ox + l * k, y1 = oy + t * k, x2 = x1 + e.width * k, y2 = y1 + e.height * k
    if (band) { if (left) x1 = f.x; if (right) x2 = f.x + w; if (top) y1 = f.y; if (bottom) y2 = f.y + h }
    const sx = e.width ? (x2 - x1) / e.width : k, sy = e.height ? (y2 - y1) / e.height : k
    const patch: Partial<DEl> = { x: x1 + (e.x - boxL(e)) * sx, y: y1 + (e.y - boxT(e)) * sy, width: x2 - x1, height: y2 - y1 }
    if (typeof e.fontSize === 'number') patch.fontSize = e.fontSize * k
    if (typeof e.strokeWidth === 'number' && e.type !== 'text') patch.strokeWidth = Math.max(0.5, e.strokeWidth * k)
    if (e.points) patch.points = e.points.map(([a, b]) => [a * sx, b * sy] as [number, number])
    const r = e.roundness as { type: number; value?: number } | null | undefined
    if (r?.value) patch.roundness = { ...r, value: r.value * k }
    const nat = natural(e)
    if (band && e.type === 'image' && nat) patch.crop = coverCrop(nat.w, nat.h, x2 - x1, y2 - y1, e.crop as Crop | null)
    return bump(e, patch, now)
  })
}
/** 선은 x,y 가 첫 점이라 왼쪽 위가 아님 */
const boxL = (e: DEl) => e.x + (e.points?.length ? Math.min(...e.points.map(p => p[0])) : 0)
const boxT = (e: DEl) => e.y + (e.points?.length ? Math.min(...e.points.map(p => p[1])) : 0)
export const boxOfEl = (e: DEl) => ({ x: boxL(e), y: boxT(e), w: e.width, h: e.height })

// ── 사진 ──
export interface Crop { x: number; y: number; width: number; height: number; naturalWidth: number; naturalHeight: number }
/** 칸을 꽉 채우게 자를 자리 (가운데 · 앞서 자른 것이 있으면 그 가운데와 당겨 본 크기를 지킴) */
export function coverCrop(nw: number, nh: number, w: number, h: number, old?: Crop | null): Crop {
  const max = Math.min(nw / w, nh / h), k = old ? Math.min(max, Math.max(old.width / w, old.height / h)) : max, cw = w * k, ch = h * k
  const cx = old ? old.x + old.width / 2 : nw / 2, cy = old ? old.y + old.height / 2 : nh / 2
  return { x: Math.min(nw - cw, Math.max(0, cx - cw / 2)), y: Math.min(nh - ch, Math.max(0, cy - ch / 2)), width: cw, height: ch, naturalWidth: nw, naturalHeight: nh }
}
export interface PhotoInfo { src: string; w: number; h: number; mask?: Mask | null; tone?: [number, number, number, number]; /** 모양을 씌우기 전에 자른 자리 (모양을 풀거나 보정을 바꿔도 남게) */ crop?: Crop | null }
/** 다른 해상도의 같은 사진으로 바꿀 때 자를 자리도 같은 비율로 */
export const scaleCrop = (c: Crop, nw: number, nh: number): Crop => ({ x: c.x * nw / c.naturalWidth, y: c.y * nh / c.naturalHeight, width: c.width * nw / c.naturalWidth, height: c.height * nh / c.naturalHeight, naturalWidth: nw, naturalHeight: nh })
/** 이 칸에서 넣은 사진의 원본 정보 */
export const photoInfo = (e: { customData?: Record<string, unknown> | null }) => (e.customData?.photo as PhotoInfo | undefined) ?? null
const natural = (e: DEl) => { const c = e.crop as Crop | null | undefined, p = photoInfo(e); return c ? { w: c.naturalWidth, h: c.naturalHeight } : p && !p.mask ? { w: p.w, h: p.h } : null }
export const isSlot = (e: { isDeleted?: boolean; customData?: Record<string, unknown> | null }) => !e.isDeleted && !!e.customData?.photoSlot
/** 사진을 넣을 칸: 고른 칸 → 이 페이지의 첫 빈칸(위 → 아래 · 왼쪽 → 오른쪽) → 없음 */
export function slotFor<E extends DEl>(els: readonly E[], picked: readonly string[], frameId: string | null, onlyPicked = false): E | null {
  const hit = els.find(e => picked.includes(e.id) && isSlot(e))
  if (hit || onlyPicked) return hit ?? null
  return els.filter(e => isSlot(e) && !!frameId && e.frameId === frameId && !e.locked).sort((a, b) => Math.round((boxT(a) - boxT(b)) / 20) || boxL(a) - boxL(b))[0] ?? null
}
/** 크기 목록: '이 크기로 복사' */
export const DESIGN_SIZES: { name: string; use: string; w: number; h: number }[] = [
  { name: 'SNS 피드 4:5', use: '인스타그램 게시물', w: 1080, h: 1350 }, { name: '정사각 1:1', use: '게시물 · 프로필', w: 1080, h: 1080 }, { name: '스토리 9:16', use: '스토리 · 릴스 표지', w: 1080, h: 1920 },
  { name: '발표 16:9', use: '제안서 · 화면', w: 1920, h: 1080 }, { name: 'A4 세로', use: '포스터 · 안내문', w: 794, h: 1123 }, { name: 'A4 가로', use: '무드보드 · 표', w: 1123, h: 794 },
]

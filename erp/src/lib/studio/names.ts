// 요소의 이름 (편집 화면에서만 씀). 첫 화면 묶음에 드는 layers.ts 가 아이콘 200여 개를 끌고 오지 않게 따로 둠
import { iconName } from './icons.ts'
import { textOf, type Layer, type ShapeKind } from './layers.ts'
import type { StudioDoc } from './model'
import { PATHS, type PathKind } from './shapes.ts'

const ART: Record<string, string> = { logo: '더위클리 로고', interview: 'INTERVIEW 글자', venue: 'VENUE 글자', trend: 'TREND 글자', weekly: 'THE WEEKLY 글자', 'weekly-tour': 'THE WEEKLY 글자 (순례)', cursor: '마우스 화살표', dots: '장 표시', map: '지도', pins: '지도 이름표', bars: '혼잡도 그래프', arrow: '화살표', lockup: 'THE WEEKLY 로고 (한글 · 일본어)', whats: 'What’s 글자와 화살표', 'word-interview': '기울인 INTERVIEW', 'word-curation': '기울인 CURATION', 'word-venue': '기울인 VENUE', 'word-trend': 'TREND NOW 글자', map2: '지도', pins2: '지도 이름표', search: '돋보기', spot1: '번호 1', spot2: '번호 2', spot3: '번호 3' }
export const ART_ADD = ['logo', 'interview', 'venue', 'trend', 'weekly', 'cursor', 'lockup', 'word-interview', 'word-curation', 'word-venue', 'word-trend']
const SHAPE: Record<ShapeKind, string> = { box: '네모', oval: '동그라미', tris: '세모 줄', check: '체크 띠', bubble: '말풍선', fade: '그늘', glass: '흐린 유리판', haze: '위아래 흐림', line: '선', ...Object.fromEntries(PATHS.map(p => [p.key, p.name])) as Record<PathKind, string> }
export const SHAPE_ADD: ShapeKind[] = ['box', 'oval', 'bubble', 'tris', 'check', 'glass']
export const shapeName = (k: ShapeKind) => SHAPE[k]
export const artName = (n: string) => ART[n] ?? '그림'
export function layerName(l: Layer, d: StudioDoc, n: number): string {
  if (l.t === 'text') return textOf(l, d, n).replaceAll('**', '').replace(/\s+/g, ' ').trim().slice(0, 24) || '비어 있는 글칸'
  if (l.t === 'photo') return '사진'
  if (l.t === 'art') return artName(l.name ?? '')
  if (l.t === 'icon') return iconName(l.name ?? '')
  return l.lock && l.k === 'box' && l.w > 1000 && l.h > 1000 ? '바탕' : SHAPE[l.k ?? 'box']
}

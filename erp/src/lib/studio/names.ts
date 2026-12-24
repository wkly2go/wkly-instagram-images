// 요소의 이름 (편집 화면에서만 씀). 첫 화면 묶음에 드는 layers.ts 가 아이콘 200여 개를 끌고 오지 않게 따로 둠
import { iconName } from './icons.ts'
import { textOf, type Layer, type ShapeKind } from './layers.ts'
import type { StudioDoc } from './model'
import { PATHS, type PathKind } from './shapes.ts'

const ART: Record<string, string> = { logo: '더위클리 로고', interview: 'INTERVIEW 글자', venue: 'VENUE 글자', trend: 'TREND 글자', weekly: 'THE WEEKLY 글자', 'weekly-tour': 'THE WEEKLY 글자 (순례)', cursor: '마우스 화살표', dots: '장 표시', map: '지도', pins: '지도 이름표', bars: '혼잡도 그래프', arrow: '화살표', arterior: '아트리어 로고', 'arterior-wkly': '아트리어 · 더위클리 로고' }
export const ART_ADD = ['logo', 'interview', 'venue', 'trend', 'weekly', 'cursor']
export const DECK_ART = ['arterior', 'arterior-wkly', 'logo']
const SHAPE: Record<ShapeKind, string> = { box: '네모', oval: '동그라미', tris: '세모 줄', check: '체크 띠', bubble: '말풍선', fade: '그늘', glass: '흐린 유리판', line: '선', ...Object.fromEntries(PATHS.map(p => [p.key, p.name])) as Record<PathKind, string> }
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

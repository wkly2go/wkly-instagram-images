// 화면과 서버가 같은 배정표를 쓴다. 외부에서 자유 형식의 시스템 지침은 받지 않는다.
import type { Provider, Turn } from './rules.ts'

export const TRACKS = {
  wkly: { title: '더위클리 · 콘텐츠', goal: '독자에게 필요한 정보, 취재 순서, 원고 방향을 담은 편집안', example: '성수에서 주말 이틀간 열리는 가상의 조명 팝업입니다. 첫 방문자를 위한 30초 릴스 기획안과 현장 확인 항목을 정리해 주세요.' },
  arterior: { title: '아트리어 · 공간', goal: '공간 구성, 방문 동선, 현장 확인 순서를 담은 설계 검토안', example: '가상의 12×3m 전시 부스에 신제품 체험대와 포토존을 배치합니다. 대기 줄과 관람 동선이 겹치지 않는 안을 제안해 주세요.' },
  general: { title: '공통 · 의사결정', goal: '추천안, 대안의 장단점, 먼저 할 일을 담은 의사결정안', example: '가상의 팝업에서 사전 예약과 현장 접수 중 어떤 방식을 우선할지 정하고, 첫날 확인할 지표를 제안해 주세요.' },
}
export type Track = keyof typeof TRACKS
export const DUTIES = {
  plan: { label: '기획', brief: '핵심 목표를 짚고 구체적인 구성과 진행 순서를 제안하세요.' },
  risk: { label: '위험 검토', brief: '실패할 수 있는 상황과 빠진 조건을 찾고 각각에 대응할 대안을 제시하세요.' },
  evidence: { label: '근거 검토', brief: '제공된 사실과 추론을 나누고 확인되지 않은 주장과 확인 방법을 적으세요.' },
  field: { label: '현장 운영', brief: '실행 순서와 운영에 필요한 준비물, 인력 역할과 현장 제약을 짚으세요.' },
  audience: { label: '고객 경험', brief: '처음 접하는 사람 입장에서 혼동하거나 이탈할 지점과 개선안을 제시하세요.' },
}
export type Duty = keyof typeof DUTIES
export const order: Record<Track, Duty[]> = {
  wkly: ['plan', 'evidence', 'audience', 'risk', 'field'],
  arterior: ['plan', 'field', 'risk', 'audience', 'evidence'],
  general: ['plan', 'risk', 'evidence', 'field', 'audience'],
}
export type Assignment = { track: Track; duty: Duty; lead: boolean }
export type Plan = { track: Track; duties: Partial<Record<Provider, Duty>>; lead: Provider }
export function makePlan(track: Track, who: Provider[]): Plan {
  return { track, duties: Object.fromEntries(who.map((p, i) => [p, order[track][i]])), lead: who[0] }
}
export function giveDuty(plan: Plan, p: Provider, duty: Duty): Plan {
  const duties = { ...plan.duties }
  const other = (Object.keys(duties) as Provider[]).find(k => duties[k] === duty)
  if (other) duties[other] = duties[p]
  duties[p] = duty
  return { ...plan, duties }
}
export function readPlan(raw: unknown, who: Provider[]): Plan | null {
  if (who.length < 2 || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const { track, lead, duties } = raw as Plan
  if (typeof track !== 'string' || !Object.hasOwn(TRACKS, track) || !who.includes(lead)) return null
  if (!duties || typeof duties !== 'object' || Array.isArray(duties) || Object.keys(duties).length !== who.length) return null
  if (!who.every(p => Object.hasOwn(duties, p) && typeof duties[p] === 'string' && Object.hasOwn(DUTIES, duties[p]!))) return null
  if (new Set(who.map(p => duties[p])).size !== who.length) return null
  return { track, lead, duties }
}
export function seats(who: Provider[], plan?: Plan): Turn[] {
  return who.map(provider => ({ provider, model: '', ...(plan ? { assignment: { track: plan.track, duty: plan.duties[provider]!, lead: plan.lead === provider } } : {}) }))
}

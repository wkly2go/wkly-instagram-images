// Both approved routes require a fresh reservation on every call.
import type { Provider } from './rules.ts'
export interface RouteStatus {
  provider: Provider; grant_only?: boolean; free: boolean; ready: boolean; use: boolean
  key: boolean; shared: boolean; model: string; error: string | null
}
export const FREE_ONLY = '무료로 확인된 AI만 참여할 수 있습니다. 유료 전환 없이 보류했습니다.'
export function freeRoute(m: RouteStatus) {
  return ((m?.provider === 'meta' && m.model === 'Llama 4 Scout') ||
    (m?.provider === 'openai' && m.grant_only === true && m.model === 'gpt-5.4-mini-2026-03-17')) && m.free === true &&
    m.ready === true && m.key === false && m.shared === false && m.error === null
}
export const freeActive = (m: RouteStatus) => freeRoute(m) && m.use === true
export function acceptsFreeTeam(rows: RouteStatus[], who: Provider[], divide: boolean) {
  return Array.isArray(rows) && Array.isArray(who) && who.length >= (divide ? 2 : 1) &&
    new Set(who).size === who.length && who.every(p => {
      const found = rows.filter(row => row?.provider === p)
      return found.length === 1 && freeActive(found[0])
    })
}

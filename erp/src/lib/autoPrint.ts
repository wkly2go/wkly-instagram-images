// 비서 답의 출력 표시를 받자마자 출력 (2026-12-04 대표 '출력할 때는 따로 허락 받지 말고 바로 출력해')
//  같은 답은 한 번만 · 방금 온 답만 · 짧은 시간에 너무 많이는 안 함 (기록은 이 브라우저에만)

export interface PrintLog { id: string; t: number }

export const AUTO_FRESH_MS = 90_000
export const AUTO_WINDOW_MS = 10 * 60_000
export const AUTO_MAX_IN_WINDOW = 6
const KEY = 'wkly-auto-printed'

/** 지금 저절로 출력해도 되는지 — 방금 온 답이고, 아직 안 했고, 10분에 6번을 넘지 않을 때 */
export function shouldAutoPrint(log: PrintLog[], id: string, at: number, now: number): boolean {
  if (!id || !Number.isFinite(at)) return false
  if (now - at > AUTO_FRESH_MS || at - now > AUTO_FRESH_MS) return false
  if (log.some(l => l.id === id)) return false
  return log.filter(l => now - l.t < AUTO_WINDOW_MS).length < AUTO_MAX_IN_WINDOW
}

export function addPrintLog(log: PrintLog[], id: string, now: number): PrintLog[] {
  return [...log.filter(l => l.id !== id), { id, t: now }].slice(-40)
}

export function readPrintLog(): PrintLog[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((l): l is PrintLog => !!l && typeof (l as PrintLog).id === 'string' && typeof (l as PrintLog).t === 'number') : []
  } catch { return [] }
}

/** 출력하기로 하고 기록 — 다른 비서 창이 같은 답을 또 출력하지 않게 먼저 적음. 못 적으면 출력 안 함 */
export function claimAutoPrint(id: string, at: number, now = Date.now()): boolean {
  const log = readPrintLog()
  if (!shouldAutoPrint(log, id, at, now)) return false
  try { localStorage.setItem(KEY, JSON.stringify(addPrintLog(log, id, now))) } catch { return false }
  return true
}

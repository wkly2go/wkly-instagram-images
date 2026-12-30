// API 에이전트 실행기 순수 규칙 (시험 tests/api-agents.test.ts)

export interface Usage { input: number; output: number; cacheRead: number; cacheWrite: number; web: number }

// 2026-11 Claude API 첫 번째 가격 (달러 / 100만 토큰) · 웹 검색은 1,000번에 10달러
const PRICE: Record<string, { in: number; out: number; read: number; write: number }> = {
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.1, write: 2.5 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, read: 0.01, write: 0.125 },
  'claude-opus-5-6': { in: 4, out: 20, read: 0.2, write: 5 },
  'claude-fable-5-2': { in: 8, out: 40, read: 0.2, write: 10 },
  'claude-opus-5-5': { in: 4, out: 20, read: 0.2, write: 5 },
}
const WEB_SEARCH_USD = 0.01

export function priceUsd(model: string, u: Usage): number {
  const p = PRICE[model] ?? PRICE['claude-sonnet-5-5']
  const usd = (u.input * p.in + u.output * p.out + u.cacheRead * p.read + u.cacheWrite * p.write) / 1_000_000 + u.web * WEB_SEARCH_USD
  return Math.round(usd * 10000) / 10000
}

/** 지금(한국 시각) 실행할 회차 'YYYY-MM-DD HH:MM' — 정한 시각이 지났고 30분이 안 지난 것만 (늦은 실행 · 재시작 대비) */
export function dueSlots(times: string[], weekdays: number[] | null, now: Date, graceMin = 30): string[] {
  const kst = new Date(now.getTime() + 9 * 3600_000)
  const day = kst.toISOString().slice(0, 10)
  const dow = kst.getUTCDay() === 0 ? 7 : kst.getUTCDay()
  if (weekdays?.length && !weekdays.includes(dow)) return []
  const mins = kst.getUTCHours() * 60 + kst.getUTCMinutes()
  const out: string[] = []
  for (const t of times) {
    const m = /^(\d{2}):(\d{2})$/.exec(t)
    if (!m) continue
    const at = Number(m[1]) * 60 + Number(m[2])
    if (mins >= at && mins - at < graceMin) out.push(`${day} ${t}`)
  }
  return out
}

/** 에이전트에 적힌 스킬 이름 → 세션에 붙일 스킬 목록. Console 에 아직 안 올라간 이름(번호 없음)은 건너뛰고, 같은 이름은 한 번만 */
export function skillRefs(names: string[], rows: { name: string; console_skill_id: string | null }[]): { type: 'custom'; skill_id: string; version: 'latest' }[] {
  const byName = new Map(rows.filter(r => r.console_skill_id).map(r => [r.name, String(r.console_skill_id)]))
  const seen = new Set<string>()
  const out: { type: 'custom'; skill_id: string; version: 'latest' }[] = []
  for (const n of names) {
    const id = byName.get(n)
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({ type: 'custom', skill_id: id, version: 'latest' })
  }
  return out
}

/** 저장 RPC 인지 (agent_…_save · …_save_… · …_record) — '완료' 검증에 씀 */
export const isSaveRpc = (fn: string) => /(_save|_record)(_|$)/.test(fn)

/** RPC 가 오류 없이 돌았지만 답에 실패를 적은 경우 ({ ok: false } · { error: … }) */
export function savedOk(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return true
  const d = data as Record<string, unknown>
  return d.ok !== false && !d.error
}

/** AI 를 쓰는 방법(AI 없이 · 필요할 때만)이 이 실행을 막으면 그 까닭, 아니면 null. 몫 · 한도는 api_agent_budget 이 따로 본다.
 *  저절로 도는 회차는 확인이 안 되면 쉬고(5분 뒤 다시 묻는다), 사람이 누른 것은 확인이 안 돼도 막지 않는다 */
export function useStop(state: { why?: string; say?: string } | null, asked: boolean): string | null {
  if (!state) return asked ? null : 'AI 를 쓰는 방법을 확인하지 못해 이번에는 쉽니다.'
  return state.why === 'off' || state.why === 'ask' ? state.say || 'AI 를 쓰지 않도록 정해 두었습니다.' : null
}

export interface SaveTally { ok: number; failed: string[] }

/**
 * '완료' 검증 (2026-12-19 대표 승인 — 거래처 리포트 AI 가 3주 동안 저장에 실패했는데 기록은 '완료'였던 것).
 * 저장을 시도했는데 한 번도 성공하지 못했으면 실패. 저장 도구가 있는데 한 번도 부르지 않았으면 '저장 없음' 표시만
 * (조용한 규칙 — 바뀐 것이 없으면 보고하지 않는 에이전트가 있어서 실패로 보지 않음).
 */
export function saveVerdict(rpcs: string[], t: SaveTally): { fail: string | null; note: string | null } {
  if (t.failed.length && !t.ok) return { fail: `결과를 저장하지 못했습니다 (저장 ${t.failed.length}번 모두 실패: ${t.failed.slice(0, 2).join(' / ')})`.slice(0, 600), note: null }
  if (!t.ok && rpcs.some(isSaveRpc)) return { fail: null, note: '[저장 없음] ' }
  return { fail: null, note: null }
}

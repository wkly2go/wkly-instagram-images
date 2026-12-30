// 안 붙은 메일 — 보낸 사람(상대)마다 한 번만 프로젝트 지정 (2026-12-20 대표 '제안 모두 실행해' — 제안 7번)
// 자동 규칙(연번 · 이름 · 거래처 · 같은 대화)으로 못 붙은 메일만 상대별로 모아, 사람이 '이 사람 메일은 ○○ 프로젝트' 또는 '프로젝트와 무관'을 한 번 정함.
// 정한 것은 지난 메일 · 앞으로 올 메일에 서버(private.mail_link)가 적용.

export type SenderAction = 'project' | 'ignore' | 'none'

export interface UnlinkedSender {
  addr: string
  name: string | null
  /** 고른 기간 안의 안 붙은 메일 수 */
  n: number
  /** 전체 기간의 안 붙은 메일 수 */
  n_all: number
  last_at: string | null
  /** 최근 제목 (서버가 8개까지 · 겹치는 것 포함) */
  subjects: string[] | null
  client_name: string | null
  /** 이 상대의 다른 메일이 가장 많이 붙어 있는 프로젝트 */
  suggest_project: string | null
  suggest_n: number | null
  /** 자동 규칙이 하나로 정하지 못한 후보 프로젝트 (많이 나온 것부터 · 2026-12-30) */
  maybe: string[] | null
}

export interface SenderRule {
  addr: string
  action: SenderAction
  project_id: string | null
  updated_at: string
  created_by: string | null
}

export const MAIL_PERIODS = [
  { days: 30, label: '지난 30일' },
  { days: 90, label: '지난 90일' },
  { days: 3650, label: '전체' },
] as const

const bare = (s: string) => s.replace(/^\s*((re|fw|fwd|답장|전달)\s*[:：]\s*)+/i, '').replace(/\s+/g, ' ').trim().toLowerCase()

/** 답장 · 전달 머리말만 다른 제목은 한 번만 — 가장 최근 것부터 max 개 */
export function uniqueSubjects(subjects: string[] | null | undefined, max = 3): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const s of subjects ?? []) {
    const k = bare(s)
    if (!s.trim() || seen.has(k)) continue
    seen.add(k)
    out.push(s.trim())
    if (out.length >= max) break
  }
  return out
}

export const senderTotals = (list: Pick<UnlinkedSender, 'n'>[]) => ({ senders: list.length, mails: list.reduce((a, s) => a + s.n, 0) })

export const domainOf = (addr: string) => addr.split('@')[1] ?? ''

/** 처음 골라 둘 프로젝트: 화면이 넘긴 프로젝트 → 서버 추천(아직 있는 프로젝트일 때만) → 없음 */
export function defaultProject(s: Pick<UnlinkedSender, 'suggest_project'>, known: ReadonlySet<string>, preferred?: string | null): string {
  if (preferred && known.has(preferred)) return preferred
  if (s.suggest_project && known.has(s.suggest_project)) return s.suggest_project
  return ''
}

/** 한 번 눌러 붙일 후보: 지금 있는 프로젝트만 · 셋까지 */
export const candidates = (s: Pick<UnlinkedSender, 'maybe'>, known: ReadonlySet<string>) => [...new Set(s.maybe ?? [])].filter(id => known.has(id)).slice(0, 3)

const HOW: Record<string, string> = { person: '사람이 붙임', code: '제목 · 첨부의 연번', thread: '같은 대화', form: '같은 양식의 메일', name: '이름', rule: '보낸 사람 규칙', same: '같은 상대', contact: '상대 주소' }
/** 메일이 이 프로젝트에 붙은 까닭 — 이름 · 주소처럼 근거가 있으면 함께 */
export function linkReason(m: { link_how?: string | null; link_why?: string | null }): string {
  const how = HOW[m.link_how ?? '']
  if (!how) return ''
  const why = m.link_why?.trim()
  return why && (m.link_how === 'name' || m.link_how === 'contact') ? `${how}: ${why}` : how
}

/** 찾기: 이름 · 주소 · 거래처 · 제목 */
export function searchSenders<T extends Pick<UnlinkedSender, 'addr' | 'name' | 'client_name' | 'subjects'>>(list: T[], q: string): T[] {
  const k = q.trim().toLowerCase()
  if (!k) return list
  return list.filter(s => [s.addr, s.name ?? '', s.client_name ?? '', ...(s.subjects ?? [])].some(v => v.toLowerCase().includes(k)))
}

/** 정해 둔 규칙 목록: 풀어 둔 것(none)은 빼고 최근에 정한 것부터 */
export const liveRules = (rules: SenderRule[]) =>
  rules.filter(r => r.action !== 'none').sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : a.addr.localeCompare(b.addr)))

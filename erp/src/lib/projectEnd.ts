// 프로젝트 끝나는 날 제안 (2026-12-30): 진행 프로젝트에 종료일이 비어 마감 점검 · 지연 표시가 움직이지 않던 것.
// 이름 · 설명 · 계약 자료에 적힌 기간, 할 일의 마지막 기한, 마지막 결제 날짜로 계산만 한다 · 저장은 사람이 확인할 때만 · AI 없음.

import { isSideTask } from './bidDue.ts'

export interface EndProject {
  id: string
  code?: string | null
  division?: string | null
  name: string
  status: string
  client_id: string | null
  start_date: string | null
  end_date: string | null
  description: string | null
  contract_file_name?: string | null
  open_ended?: boolean
  created_at: string
}
export interface EndTask { origin_ref?: string | null; title: string; start_date?: string | null; due_date: string | null }
export interface EndPayment { direction: string; stage: string | null; status: string; is_estimate: boolean; due_date: string | null; paid_date: string | null }
export interface EndDoc { kind: string; title: string; note: string | null; is_latest: boolean }
export interface EndHint { end: string; /** 시작일이 비어 있을 때만 */ start: string | null; reason: string }

/** 종료일을 물어볼 프로젝트: 진행 중인데 비어 있는 것 — 경영업무(연번 0000) · 공통 회사운영업무(RS) · '끝나는 날 없음'으로 표시한 것은 끝나지 않으므로 제외 */
export function needsEndDate(p: Pick<EndProject, 'code' | 'division' | 'status' | 'end_date' | 'open_ended'>): boolean {
  if (p.status !== '진행' || p.end_date || p.open_ended) return false
  return !/0000$/.test(p.code ?? '') && (p.division ?? (p.code ?? '').slice(0, 2)) !== 'RS'
}

const key = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return y >= 2020 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null
}
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

// 연도까지 적힌 날짜 / 월 · 일만 적힌 날짜('/' 나 '월 일'만 — '4.5~5.2m' 같은 치수를 날짜로 보지 않게)
const FULL = String.raw`(?<!\d)(20\d\d|\d\d)\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)\s*일?\.?`
const SHORT = String.raw`(?<![\d.,/])(\d{1,2})\s*[/월]\s*(\d{1,2})(?![\d,/])\s*일?`
const DOW = String.raw`\s*(?:\([월화수목금토일]\))?`
const SEP = String.raw`\s*(?:~|–|—|∼|〜|부터)\s*`
const FULL_FULL = new RegExp(FULL + DOW + SEP + FULL)
const FULL_SHORT = new RegExp(FULL + DOW + SEP + String.raw`(\d{1,2})\s*[./월]\s*(\d{1,2})(?![\d.,/])`)
const SHORT_SHORT = new RegExp(SHORT + DOW + SEP + SHORT)
const PACKED = /(?<!\d)(?:20)?(\d\d)(\d\d)(\d\d)\s*[~\-–]\s*(?:20)?(\d\d)(\d\d)(\d\d)(?!\d)/
// '입찰 마감' · '견적 제출 마감'은 끝나는 날이 아니라 뺌
const LAST = new RegExp(String.raw`(?<!(?:입찰|접수|제출|신청|모집|견적)\s*)(?:종료|준공|완공|철거|철수|마감|납기)(?:일|\s*예정일?)?\s*[:：]?\s*` + FULL)
const year = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s))

/** 글에 적힌 기간. 연도가 없으면 near(시작일이나 만든 날)에 가장 가까운 해로 본다 */
export function periodIn(text: string, near: string): { start: string | null; end: string } | null {
  const t = text.normalize('NFC')
  const ok = (start: string | null, end: string | null) => (start && end && end >= start && days(start, end) <= 1100 ? { start, end } : null)
  let m = FULL_FULL.exec(t)
  if (m) return ok(key(year(m[1]), +m[2], +m[3]), key(year(m[4]), +m[5], +m[6]))
  m = FULL_SHORT.exec(t)
  if (m) {
    const y = year(m[1]), s = key(y, +m[2], +m[3])
    const e = key(y, +m[4], +m[5])
    return ok(s, s && e && e < s ? key(y + 1, +m[4], +m[5]) : e)
  }
  m = PACKED.exec(t)
  if (m) return ok(key(2000 + +m[1], +m[2], +m[3]), key(2000 + +m[4], +m[5], +m[6]))
  m = SHORT_SHORT.exec(t)
  if (m) {
    const [, a, b, c, d] = m.map(Number)
    const y0 = Number(near.slice(0, 4))
    const s = [y0 - 1, y0, y0 + 1].map(y => key(y, a, b)).filter((x): x is string => !!x).sort((x, z) => Math.abs(days(near, x)) - Math.abs(days(near, z)))[0]
    if (!s) return null
    const y = Number(s.slice(0, 4)), e = key(y, c, d)
    return ok(s, e && e < s ? key(y + 1, c, d) : e)
  }
  m = LAST.exec(t)
  const end = m && key(year(m[1]), +m[2], +m[3])
  return end ? { start: null, end } : null
}

const max = (xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).sort().at(-1) ?? null
const min = (xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).sort()[0] ?? null
const short = (s: string) => (s.length > 22 ? `${s.slice(0, 21).trim()}…` : s)

/**
 * 끝나는 날 제안. 적힌 기간이 있으면 그 끝(그 뒤에도 할 일이 있으면 마지막 할 일), 없으면 마지막 할 일과 마지막 결제 가운데 늦은 날.
 * 발주처도 결제도 없는 프로젝트는 할 일만으로 짐작하지 않는다 — 채널 운영처럼 계속하는 일의 '마지막 할 일'은 끝나는 날이 아님.
 */
export function endHint(p: EndProject, src: { tasks: readonly EndTask[]; payments: readonly EndPayment[]; docs?: readonly EndDoc[] }): EndHint | null {
  const near = p.start_date ?? p.created_at.slice(0, 10)
  // 제출 준비 · 세금계산서 할 일의 기한은 프로젝트가 끝나는 날이 아님 (2026-12-31)
  const tasks = src.tasks.filter(t => !isSideTask(t.origin_ref))
  const texts: [string, string | null | undefined][] = [
    ['이름에 적힌 기간', p.name],
    ['설명에 적힌 기간', p.description],
    ['계약서 이름에 적힌 기간', p.contract_file_name],
    ...(src.docs ?? []).filter(d => d.is_latest).flatMap((d): [string, string | null][] => [[`${d.kind}에 적힌 기간`, d.title], [`${d.kind}에 적힌 기간`, d.note]]),
  ]
  const pays = src.payments.filter(x => !x.is_estimate && x.status !== '취소').map(x => ({ x, day: x.due_date ?? x.paid_date })).filter((r): r is { x: EndPayment; day: string } => !!r.day)
  const lastTask = tasks.filter(t => t.due_date).sort((a, b) => b.due_date!.localeCompare(a.due_date!))[0]
  const taskWhy = lastTask && `마지막 할 일 기한 · ${short(lastTask.title)}`
  const done = (end: string, from: string | null, reason: string): EndHint | null => {
    if (p.start_date && end < p.start_date) return null
    return { end, start: p.start_date || !from || from > end ? null : from, reason }
  }

  for (const [why, text] of texts) {
    const r = text ? periodIn(text, near) : null
    if (!r || (p.start_date && r.end < p.start_date)) continue
    return lastTask?.due_date && lastTask.due_date > r.end ? done(lastTask.due_date, r.start, taskWhy!) : done(r.end, r.start, why)
  }
  if (!p.client_id && !pays.length) return null
  const from = min([...tasks.map(t => t.start_date ?? t.due_date), ...pays.map(r => r.day)])
  const lastPay = pays.sort((a, b) => b.day.localeCompare(a.day))[0]
  const end = max([lastTask?.due_date, lastPay?.day])
  if (!end) return null
  if (lastTask?.due_date === end) return done(end, from, taskWhy!)
  return done(end, from, `마지막 ${lastPay.x.direction === '수금' ? '수금' : '결제'} 날짜${lastPay.x.stage ? ` · ${short(lastPay.x.stage)}` : ''}`)
}

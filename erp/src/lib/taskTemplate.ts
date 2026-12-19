// 지난 프로젝트의 할 일 틀 (2026-12-19 · 타사 장점 B2): 비슷한 지난 프로젝트의 할 일 제목 · 단계 · 날짜 간격을 새 프로젝트에 맞춰 옮김. AI 없음.
export interface TplProject { id: string; code?: string | null; name: string; category: string; division?: string | null; status: string; start_date: string | null; end_date: string | null; client_id?: string | null }
export interface TplTask { id: string; project_id: string | null; title: string; phase?: string | null; start_date?: string | null; due_date: string | null; origin?: string | null; origin_ref?: string | null; created_at: string }
export interface TplLine { key: string; title: string; phase: string | null; start_date: string | null; due_date: string | null }

/** 저절로 생긴 할 일 · 그 프로젝트에만 맞는 할 일은 틀에서 뺌 */
const AUTO_RE = /^\s*\[(공정|문의 답장|거래처 리포트|업무 맡김|메일|첨부)[^\]]*\]/
export function reusable(t: TplTask): boolean {
  if (t.origin || t.origin_ref) return false
  const title = t.title.trim()
  return title.length >= 2 && !AUTO_RE.test(title)
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^0-9a-z가-힣]+/g, ' ').split(' ').filter(w => w.length >= 2 && !/^\d+$/.test(w)))
const day = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** 비슷한 지난 프로젝트 (쓸 만한 할 일이 3건 이상인 것만): 같은 분류 +3 · 같은 거래처 +2 · 이름 낱말 겹침 +2씩(최대 4) · 같은 구분 +1 · 완료 +1 */
export function similarProjects<P extends TplProject>(target: TplProject, projects: readonly P[], tasks: readonly TplTask[], max = 6): { project: P; score: number; count: number }[] {
  const count = new Map<string, number>()
  for (const t of tasks) if (t.project_id && reusable(t)) count.set(t.project_id, (count.get(t.project_id) ?? 0) + 1)
  const tw = words(target.name)
  const out: { project: P; score: number; count: number }[] = []
  for (const p of projects) {
    const n = count.get(p.id) ?? 0
    if (p.id === target.id || n < 3 || /0000$/.test(p.code ?? '')) continue
    let score = 0
    if (p.category === target.category) score += 3
    if (target.client_id && p.client_id === target.client_id) score += 2
    let hit = 0
    for (const w of words(p.name)) if (tw.has(w)) hit++
    score += Math.min(4, hit * 2)
    if (p.division && p.division === target.division) score += 1
    if (p.status === '완료') score += 1
    out.push({ project: p, score, count: n })
  }
  return out.sort((a, b) => b.score - a.score || b.count - a.count || (b.project.start_date ?? '').localeCompare(a.project.start_date ?? '')).slice(0, max)
}

/** 그 프로젝트의 할 일 → 새 프로젝트 날짜에 맞춘 틀. 기준 = 원래 프로젝트 시작일(없으면 가장 이른 할 일 날짜) → 새 프로젝트 시작일(없으면 날짜 없이) */
export function templateFrom(source: TplProject, tasks: readonly TplTask[], newStart: string | null, max = 40): TplLine[] {
  const mine = tasks.filter(t => t.project_id === source.id && reusable(t))
  const dates = mine.flatMap(t => [t.start_date, t.due_date]).filter((d): d is string => !!d).sort()
  const base = source.start_date && (!dates.length || source.start_date <= dates[0]) ? source.start_date : dates[0] ?? source.start_date
  const shift = (d: string | null | undefined) => (d && base && newStart ? iso(day(newStart) + Math.max(0, day(d) - day(base))) : null)
  const seen = new Set<string>()
  const out: TplLine[] = []
  const ordered = [...mine].sort((a, b) => (a.due_date ?? a.start_date ?? '9999').localeCompare(b.due_date ?? b.start_date ?? '9999') || a.created_at.localeCompare(b.created_at))
  for (const t of ordered) {
    const title = t.title.trim().replace(/\s+/g, ' ')
    const k = title.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    const start = shift(t.start_date), due = shift(t.due_date)
    out.push({ key: t.id, title: title.slice(0, 200), phase: t.phase ?? null, start_date: start && due && start > due ? due : start, due_date: due })
    if (out.length >= max) break
  }
  return out
}

/** 이미 있는 제목은 빼고 */
export function withoutExisting(lines: readonly TplLine[], existing: readonly { title: string }[]): TplLine[] {
  const have = new Set(existing.map(t => t.title.trim().replace(/\s+/g, ' ').toLowerCase()))
  return lines.filter(l => !have.has(l.title.toLowerCase()))
}

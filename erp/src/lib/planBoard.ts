// 경영 계획 (2027-01-02 대표 '인트라넷에 실시간 사업계획 스케줄 성과표을 만들어 년간 월간 주간단위로') — 순수 규칙 · AI 없음 · 시험 tests/plan-board.test.ts
//  새로 입력받지 않고 이미 있는 프로젝트 · 할 일 · 지원사업 · 세무 일정을 읽어 기간별로 놓는다.
//  1단계에는 금액이 없다. 지원사업과 세무는 서버가 관리자에게만 주는 자료라 팀원 화면에는 부르지도 않는다.
import { addDays, addMonths, mondayOf } from './date.ts'
import { divOf } from './dashboard.ts'
import { needsEndDate } from './projectEnd.ts'
import { itemDone, itemStopped, type PlanItem } from './planMoney.ts'

export type PlanDiv = 'AR' | 'TW' | 'RS'
export type PlanView = 'year' | 'month' | 'week'
export type PlanKind = 'end' | 'start' | 'task' | 'gov' | 'tax' | 'item'
export const PLAN_KINDS: Record<PlanKind, string> = { end: '프로젝트 마감', start: '프로젝트 시작', task: '업무 마감', gov: '지원사업 마감', tax: '세무 일정', item: '계획 항목' }

export interface PlanProject { id: string; name: string; code?: string | null; status: string; division?: string | null; owner_id: string | null; start_date: string | null; end_date: string | null; open_ended?: boolean }
export interface PlanTask { id: string; title: string; project_id: string | null; assignee_id: string | null; due_date: string | null; status: string }
export interface PlanGov { id: string; title: string; org: string | null; apply_end: string | null; status: string; fit: string; fits: Record<string, { fit: string }> | null; owner_id: string | null }
export interface PlanTax { company: string; kind: string; title: string; due_date: string; done: boolean }
/** gov · tax 가 null 이면 '받지 못함'(팀원이거나 실패) — 0 건과 구분한다 */
export interface PlanData { projects: PlanProject[]; tasks: PlanTask[]; gov: PlanGov[] | null; tax: PlanTax[] | null; /** 이 메뉴에만 있는 계획(투자 · 결정은 관리자만 받음) */ items?: PlanItem[] | null }

export interface PlanEvent { key: string; kind: PlanKind; date: string; title: string; note: string; divs: PlanDiv[]; done: boolean; late: boolean; owner: string | null; to: string }

/** 끝났거나 멈춘 프로젝트는 일정에 놓지 않는다 */
const CLOSED = ['완료', 'NIC', '보류']
/** 챙길 공고: 손대고 있는 것과 아직 안 본 추천 */
export const govOn = (g: Pick<PlanGov, 'status' | 'fit'>): boolean => ['검토 중', '신청 준비', '제출'].includes(g.status) || (g.status === '신규' && g.fit === '높음')
const GOV_DIV: Record<string, PlanDiv> = { wkly: 'TW', arterior: 'AR' }
const govDivs = (g: PlanGov): PlanDiv[] => Object.entries(g.fits ?? {}).filter(([k, v]) => v.fit === '높음' && GOV_DIV[k]).map(([k]) => GOV_DIV[k])

/** 회사로 거른 자료. 프로젝트가 없는 할 일과 어느 회사에도 추천이 아닌 공고는 '전체'에서만 보인다 */
export function forDiv(d: PlanData, div: PlanDiv | null): PlanData {
  if (!div) return d
  const projects = d.projects.filter(p => divOf(p) === div), ids = new Set(projects.map(p => p.id))
  return {
    projects, tasks: d.tasks.filter(t => !!t.project_id && ids.has(t.project_id)),
    gov: d.gov && d.gov.filter(g => govDivs(g).includes(div)), tax: d.tax && d.tax.filter(t => t.company === div), items: d.items && d.items.filter(i => i.company === div),
  }
}

/** 기간 안의 일정을 날짜 순으로. 같은 날 같은 세무 일정은 두 회사를 한 줄로 */
export function planEvents(d: PlanData, from: string, to: string, today: string, taxName: (kind: string, title: string) => string = (_k, t) => t): PlanEvent[] {
  const out: PlanEvent[] = [], on = (x: string | null): x is string => !!x && x >= from && x <= to
  const proj = new Map(d.projects.map(p => [p.id, p]))
  for (const p of d.projects) {
    if (CLOSED.includes(p.status)) continue
    const base = { title: p.name, note: p.code ?? '', divs: [divOf(p)], done: false, owner: p.owner_id, to: `/projects?id=${p.id}` }
    if (on(p.start_date)) out.push({ ...base, key: `s${p.id}`, kind: 'start', date: p.start_date, late: false })
    if (on(p.end_date)) out.push({ ...base, key: `e${p.id}`, kind: 'end', date: p.end_date, late: p.status === '진행' && p.end_date < today })
  }
  for (const t of d.tasks) if (on(t.due_date)) {
    const p = t.project_id ? proj.get(t.project_id) : undefined, done = t.status === '완료'
    out.push({ key: `t${t.id}`, kind: 'task', date: t.due_date, title: t.title, note: p?.name ?? '', divs: p ? [divOf(p)] : [], done, late: !done && t.due_date < today, owner: t.assignee_id, to: `/projects?view=tasks&task=${t.id}` })
  }
  for (const g of d.gov ?? []) if (govOn(g) && on(g.apply_end)) {
    const done = g.status === '제출'
    out.push({ key: `g${g.id}`, kind: 'gov', date: g.apply_end, title: g.title.trim(), note: g.status === '신규' ? '추천' : g.status, divs: govDivs(g), done, late: !done && g.apply_end < today, owner: g.owner_id, to: '/gov' })
  }
  const tax = new Map<string, PlanEvent>()
  for (const x of d.tax ?? []) if (on(x.due_date)) {
    const key = `x${x.due_date}${x.kind}${x.title}`, had = tax.get(key)
    if (had) { had.divs.push(x.company as PlanDiv); had.done &&= x.done; had.late ||= !x.done && x.due_date < today }
    else tax.set(key, { key, kind: 'tax', date: x.due_date, title: taxName(x.kind, x.title), note: '', divs: [x.company as PlanDiv], done: x.done, late: !x.done && x.due_date < today, owner: null, to: '/ledger' })
  }
  out.push(...tax.values())
  for (const i of d.items ?? []) if (on(i.due_on) && !itemStopped(i)) {
    const done = itemDone(i)
    out.push({ key: `i${i.id}`, kind: 'item', date: i.due_on, title: i.title, note: `${i.kind} ${i.stage}`, divs: i.company ? [i.company] : [], done, late: !done && i.due_on < today, owner: i.owner_id, to: `/plan?item=${i.id}` })
  }
  const rank: Record<PlanKind, number> = { end: 0, tax: 1, gov: 2, item: 3, start: 4, task: 5 }
  return out.sort((a, b) => a.date.localeCompare(b.date) || Number(a.done) - Number(b.done) || rank[a.kind] - rank[b.kind] || a.title.localeCompare(b.title, 'ko'))
}

/** 보는 기간의 첫날 · 끝날 (주는 월요일부터) */
export function planRange(view: PlanView, day: string): [string, string] {
  if (view === 'year') return [`${day.slice(0, 4)}-01-01`, `${day.slice(0, 4)}-12-31`]
  if (view === 'week') { const m = mondayOf(day); return [m, addDays(m, 6)] }
  const m = day.slice(0, 7)
  return [`${m}-01`, addDays(`${addMonths(m, 1)}-01`, -1)]
}
/** 앞 · 뒤 기간으로 */
export function planMove(view: PlanView, day: string, n: number): string {
  if (view === 'week') return addDays(mondayOf(day), 7 * n)
  return view === 'month' ? `${addMonths(day.slice(0, 7), n)}-01` : `${Number(day.slice(0, 4)) + n}-01-01`
}
export function planTitle(view: PlanView, day: string): string {
  const [a, b] = planRange(view, day), md = (k: string) => `${Number(k.slice(5, 7))}월 ${Number(k.slice(8))}일`
  return view === 'year' ? `${a.slice(0, 4)}년` : view === 'month' ? `${a.slice(0, 4)}년 ${Number(a.slice(5, 7))}월` : `${a.slice(0, 4)}년 ${md(a)} ~ ${a.slice(0, 4) === b.slice(0, 4) ? '' : `${b.slice(0, 4)}년 `}${md(b)}`
}
/** 월요일부터 시작하는 달력 칸 (다른 달은 null) */
export function planGrid(day: string): (string | null)[] {
  const [a, b] = planRange('month', day), out: (string | null)[] = []
  for (let k = mondayOf(a); k <= b; k = addDays(k, 1)) out.push(k < a ? null : k)
  while (out.length % 7) out.push(null)
  return out
}

/** 위쪽 숫자. 지연 · 진행 · 문의는 홈 대시보드(lib/dashboard.ts dashKpis)와 같은 셈 */
export function planKpis(d: PlanData, from: string, to: string, today: string) {
  const open = d.tasks.filter(t => t.status !== '완료'), on = (x: string | null) => !!x && x >= from && x <= to
  const active = d.projects.filter(p => p.status === '진행'), gov = d.gov?.filter(g => govOn(g) && on(g.apply_end)), tax = d.tax?.filter(t => on(t.due_date))
  return {
    active: active.length, noEnd: active.filter(needsEndDate).length,
    late: open.filter(t => !!t.due_date && t.due_date < today).length, open: open.length,
    due: open.filter(t => on(t.due_date)).length, done: d.tasks.filter(t => t.status === '완료' && on(t.due_date)).length,
    quote: d.projects.filter(p => p.status === '제안 · 견적').length, inquiry: d.projects.filter(p => p.status === '문의').length,
    gov: gov ? gov.length : null, govFree: gov ? gov.filter(g => !g.owner_id).length : null,
    tax: tax ? tax.filter(t => !t.done).length : null, taxDone: tax ? tax.filter(t => t.done).length : null,
  }
}

/** 연간 표: 구분마다 열두 달의 건수 (남은 것 · 끝난 것 · 지난 것) */
export function yearRows(events: readonly PlanEvent[], kinds: readonly PlanKind[]) {
  return kinds.map(kind => ({
    kind, months: Array.from({ length: 12 }, (_, i) => {
      const mine = events.filter(e => e.kind === kind && Number(e.date.slice(5, 7)) === i + 1)
      return { n: mine.length, late: mine.filter(e => e.late).length, done: mine.filter(e => e.done).length }
    }),
  }))
}

export interface PlanRow { id: string; name: string; code: string; div: PlanDiv; owner: string | null; done: number; total: number; next: string | null; end: string | null; /** 그 해에서 막대가 놓일 달 (1~12) · 없으면 그해 밖 */ bar: [number, number] | null; openEnd: boolean }
/** 진행 프로젝트: 끝낸 할 일 / 전체 · 가장 먼저 챙길 기한(지난 것 포함) · 그해 막대 */
export function planRows(d: PlanData, year: string): PlanRow[] {
  return d.projects.filter(p => p.status === '진행').map(p => {
    const mine = d.tasks.filter(t => t.project_id === p.id), due = mine.filter(t => t.status !== '완료' && t.due_date).map(t => t.due_date!).sort()
    const a = p.start_date ?? `${year}-01-01`, b = p.end_date ?? `${year}-12-31`
    const inYear = b >= `${year}-01-01` && a <= `${year}-12-31` && a <= b
    const bar: PlanRow['bar'] = inYear ? [a < `${year}-01-01` ? 1 : Number(a.slice(5, 7)), b > `${year}-12-31` ? 12 : Number(b.slice(5, 7))] : null
    return { id: p.id, name: p.name, code: p.code ?? '', div: divOf(p), owner: p.owner_id, done: mine.filter(t => t.status === '완료').length, total: mine.length, next: due[0] ?? null, end: p.end_date, bar, openEnd: !p.end_date }
  }).sort((x, y) => (x.next ?? '9999').localeCompare(y.next ?? '9999') || x.code.localeCompare(y.code))
}

/** 확인할 것: 사람이 채우거나 정해야 풀리는 것만. 없으면 빈 목록 */
export function planChecks(d: PlanData, today: string): { key: string; text: string; n: number; to: string }[] {
  const open = d.tasks.filter(t => t.status !== '완료'), active = d.projects.filter(p => p.status === '진행'), gov = (d.gov ?? []).filter(g => govOn(g) && (!g.apply_end || g.apply_end >= today))
  const left = (d.items ?? []).filter(i => !itemDone(i) && !itemStopped(i))
  return [
    { key: 'late', text: '마감이 지난 업무', n: open.filter(t => !!t.due_date && t.due_date < today).length, to: '/overdue?scope=all' },
    { key: 'end', text: '마감일이 없는 진행 프로젝트', n: active.filter(needsEndDate).length, to: '/projects?view=list' },
    { key: 'owner', text: '담당이 없는 진행 프로젝트', n: active.filter(p => !p.owner_id).length, to: '/projects?view=list' },
    { key: 'nodue', text: '마감일이 없는 업무', n: open.filter(t => !t.due_date).length, to: '/projects?view=tasks' },
    { key: 'gov', text: '담당이 없는 추천 지원사업', n: gov.filter(g => !g.owner_id).length, to: '/gov' },
    { key: 'tax', text: '기한이 지난 세무 일정', n: (d.tax ?? []).filter(t => !t.done && t.due_date < today).length, to: '/ledger' },
    { key: 'item', text: '날짜가 지난 계획 항목', n: left.filter(i => !!i.due_on && i.due_on < today).length, to: '/plan?v=year' },
    { key: 'blocked', text: '막혀 있는 계획 항목', n: left.filter(i => !!i.blocked).length, to: '/plan?v=year' },
  ].filter(x => x.n > 0)
}

// 사업계획서 순수 규칙 (시험 tests/business-plans.test.ts) — 저장 쪽은 plansApi.ts
export interface BusinessPlan {
  key: string; title: string; team: string; company: string; summary: string; body: string; admin_only: boolean
  agent_code: string | null; agent_name: string; model: string; sort: number
  updated_by: string | null; updated_via: '직접' | '담당 AI 수정안' | '되돌리기'; updated_at: string
}
export interface PlanVersion { id: number; plan_key: string; body: string; updated_by: string | null; updated_via: string; updated_at: string }
export interface PlanEdit { op: 'replace' | 'add' | 'delete'; heading: string; before: string; after: string; reason: string }
export type PlanRequestStatus = '작성 중' | '제안' | '의견' | '반영' | '거절' | '실패'
export interface PlanRequest {
  id: string; plan_key: string; instruction: string; status: PlanRequestStatus; summary: string; edits: PlanEdit[]; picked: number[]
  requested_by: string | null; created_at: string; done_at: string | null; decided_at: string | null
}

export const OP_LABEL: Record<PlanEdit['op'], string> = { replace: '고침', add: '새로 넣음', delete: '지움' }
/** 맡길 때 바로 쓰는 말 */
export const ASK_PRESETS = [
  { label: '최신 숫자로 점검', text: '인트라넷의 지금 숫자와 문서의 숫자를 견주어 달라진 곳을 고쳐 주세요. 날짜와 출처도 맞춰 주세요.' },
  { label: '이번 분기 할 일 다시 짜기', text: '지금 상황에 맞게 이번 분기에 할 일과 순서, 담당, 확인할 날짜를 다시 짜 주세요.' },
  { label: '빠진 위험 찾기', text: '이 계획이 어긋날 수 있는 곳을 찾아 위험과 대응에 더해 주세요. 이미 적힌 것은 빼 주세요.' },
  { label: '더 짧게', text: '뜻과 숫자는 그대로 두고 겹치는 말과 없어도 되는 문장을 줄여 주세요.' },
]

export interface DiffRow { kind: 'same' | 'del' | 'add'; text: string }
/** 줄 단위 비교 (긴 공통 부분은 그대로) — 표 한 줄 · 문장 한 줄이 바뀐 곳을 보여 줌 */
export function lineDiff(before: string, after: string): DiffRow[] {
  const a = before ? before.split('\n') : [], b = after ? after.split('\n') : []
  const n = a.length, m = b.length
  const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const out: DiffRow[] = []
  let i = 0, j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++ }
    else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) out.push({ kind: 'del', text: a[i++] })
    else out.push({ kind: 'add', text: b[j++] })
  }
  return out.filter(r => r.text.trim())
}

/** 바뀐 줄과 그 앞뒤 한 줄만 (나머지는 접음) */
export function nearChanges(rows: DiffRow[], around = 1): (DiffRow | { kind: 'gap'; n: number })[] {
  const keep = rows.map((_, i) => rows.slice(Math.max(0, i - around), i + around + 1).some(r => r.kind !== 'same'))
  const out: (DiffRow | { kind: 'gap'; n: number })[] = []
  let gap = 0
  rows.forEach((r, i) => {
    if (!keep[i]) { gap++; return }
    if (gap) { out.push({ kind: 'gap', n: gap }); gap = 0 }
    out.push(r)
  })
  if (gap) out.push({ kind: 'gap', n: gap })
  return out
}

/** 10분 넘게 '작성 중'이면 멈춘 것 (DB business_plan_start 와 같은 값) */
export const isRunning = (r: Pick<PlanRequest, 'status' | 'created_at'>, now = Date.now()) => r.status === '작성 중' && now - Date.parse(r.created_at) < 600_000

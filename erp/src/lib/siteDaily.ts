// 현장 일보 모아 보기 — 이미 있는 자료를 하루 단위로 묶어 보여 주기만 한다 (읽기 전용)
//  - 현장 사진: 그 프로젝트로 찍어 올린 날짜별 묶음(lib/fieldPhotos.ts dayGroups 의 결과) — 팝업 취재 자료는 넣지 않음
//  - 노무: 노무비 결제(payments.labor)의 근무일자 — 사람 이름 · 인원 수만(금액은 묶지 않음)
//  - 할 일: 그날 끝낸 일(completed_at) · 그날 기간에 걸쳐 진행한 일
//  - 실측: 그날 올린 실측 사진과 치수
//  저장 · 요약 · 드라이브 쓰기는 하지 않는다. 날짜는 모두 한국 시간 'YYYY-MM-DD'.

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const KST_MS = 9 * 60 * 60 * 1000

/** 시각(ISO) · 날짜 글자 → 한국 시간 'YYYY-MM-DD' (읽지 못하면 '') */
export function kstDay(v: string | null | undefined): string {
  if (!v) return ''
  if (DAY_RE.test(v)) return v
  const t = Date.parse(v)
  if (!Number.isFinite(t)) return ''
  return new Date(t + KST_MS).toISOString().slice(0, 10)
}

/** 'YYYY-MM-DD' ± n일 */
export function stepDay(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

const pad = (n: number) => String(n).padStart(2, '0')
const valid = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}
const key = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

/** 한 번에 펼치는 기간 한도 (잘못 적힌 긴 기간으로 목록이 불어나지 않게) */
const MAX_SPAN = 62

/**
 * 사람이 적은 근무일자 글 → 날짜 목록.
 *  '12/7-12/17' · '12/7~9' · '12월 8일' · '12.3, 12.5' · '12/7, 8, 9' · '12/7 12/8' · '12/7(월)' · '2026-12-08' 을 읽는다.
 *  연도가 없으면 기준일(집행일)의 연도 — 근무가 집행보다 뒤 달이면(예: 1월 집행 · 12월 근무) 앞 해,
 *  12월 기준일에 적힌 1월 · 2월은 다음 해로 본다. 해를 넘기는 기간('12/30-1/2')은 끝 날짜를 다음 해로.
 *  요일 괄호 '(월)' · 일수 꼬리 '(6일)' 은 떼고 읽는다. '1.5' · '1.5일' 같은 소수(공수)는 날짜로 읽지 않는다.
 *  읽지 못하면 빈 목록(부르는 쪽이 집행일로 대신함).
 */
export function workDates(text: string | null | undefined, baseDay: string): string[] {
  const src = (text ?? '')
    // 요일 괄호 · '(6일)' 꼬리
    .replace(/\(\s*[월화수목금토일](?:요일)?\s*\)/g, ' ')
    .replace(/\(\s*\d+(?:\.\d+)?\s*일(?:간)?\s*\)/g, ' ')
    // 날짜 안 · 기간 표시 둘레의 빈칸을 없애 빈칸 하나로도 날짜를 나눌 수 있게
    .replace(/\s*([-~∼/.월년])\s*/g, '$1')
    .replace(/\s+일/g, '일')
    .trim()
  if (!src) return []
  // 한 자리.한 자리 하나만 적힌 글은 소수(1.5 공수)로 본다
  if (/^\d\.\d$/.test(src)) return []
  const baseY = Number(baseDay.slice(0, 4)) || new Date().getUTCFullYear()
  const baseM = Number(baseDay.slice(5, 7)) || 12
  const yearFor = (m: number) => (m > baseM + 1 ? baseY - 1 : m < baseM - 9 ? baseY + 1 : baseY)
  type Pt = { y: number; m: number; d: number }
  const out = new Set<string>()
  const add = (p: Pt) => valid(p.y, p.m, p.d) && out.add(key(p.y, p.m, p.d))
  const span = (a: Pt, b: Pt) => {
    if (!valid(a.y, a.m, a.d) || !valid(b.y, b.m, b.d)) return
    const from = key(a.y, a.m, a.d)
    const to = key(b.y, b.m, b.d)
    if (to < from) return void add(a)
    let cur = from
    for (let i = 0; i < MAX_SPAN && cur <= to; i++) {
      out.add(cur)
      cur = stepDay(cur, 1)
    }
  }
  // 날짜 한 개: [연-]월(/ . 월)일
  const ONE = String.raw`(?:(\d{4})[-./년])?(\d{1,2})(?:[/.]|월)(\d{1,2})일?`
  const ISO = String.raw`(\d{4})-(\d{1,2})-(\d{1,2})`
  const pt = (y: string | undefined, m: string, d: string): Pt => ({ y: y ? Number(y) : yearFor(Number(m)), m: Number(m), d: Number(d) })
  // 앞에서 읽은 날짜의 연 · 월 — 쉼표 뒤 숫자만 있는 조각('12/7, 8, 9')이 물려받음
  let last: Pt | null = null
  for (const group of src.split(/[,·;\n]+/)) {
    const tokens = group.trim().split(/\s+/).filter(Boolean)
    for (let i = 0; i < tokens.length; i++) {
      const s = tokens[i].replace(/\.+$/, '')
      if (!s) continue
      // 소수 + 일 · 공수 ('1.5일')는 날짜가 아님
      if (/^\d+\.\d+(?:일|공수|품|인)$/.test(s)) continue
      let m: RegExpExecArray | null
      // 기간: 날짜 ~ 날짜
      if ((m = new RegExp(`^${ISO}[~∼]${ISO}$`).exec(s))) {
        const b = pt(m[4], m[5], m[6])
        span(pt(m[1], m[2], m[3]), b)
        last = b
        continue
      }
      if ((m = new RegExp(`^${ISO}$`).exec(s))) {
        add((last = pt(m[1], m[2], m[3])))
        continue
      }
      if ((m = new RegExp(`^${ONE}[-~∼]${ONE}$`).exec(s))) {
        const a = pt(m[1], m[2], m[3])
        const b = pt(m[4] ?? String(a.y), m[5], m[6])
        // 끝 날짜에 연도가 없고 시작보다 앞이면 해를 넘긴 기간
        if (!m[4] && key(b.y, b.m, b.d) < key(a.y, a.m, a.d)) b.y = a.y + 1
        span(a, b)
        last = b
        continue
      }
      // 기간: 날짜 ~ 일 (같은 달 · 끝 날이 시작보다 작으면 다음 달)
      if ((m = new RegExp(`^${ONE}[-~∼](\\d{1,2})일?$`).exec(s))) {
        const a = pt(m[1], m[2], m[3])
        const b = { ...a, d: Number(m[4]) }
        if (b.d < a.d) {
          b.m = a.m === 12 ? 1 : a.m + 1
          if (a.m === 12) b.y = a.y + 1
        }
        span(a, b)
        last = b
        continue
      }
      if ((m = new RegExp(`^${ONE}$`).exec(s))) {
        add((last = pt(m[1], m[2], m[3])))
        continue
      }
      // 쉼표 바로 뒤 숫자만: 앞 날짜와 같은 달 (빈칸 뒤 '6일'은 일수일 수 있어 읽지 않음)
      if (i === 0 && last) {
        if ((m = /^(\d{1,2})일?$/.exec(s))) {
          add((last = { ...last, d: Number(m[1]) }))
          continue
        }
        if ((m = /^(\d{1,2})일?[-~∼](\d{1,2})일?$/.exec(s))) {
          const b: Pt = { ...last, d: Number(m[2]) }
          span({ ...last, d: Number(m[1]) }, b)
          last = b
        }
      }
    }
  }
  return [...out].sort()
}

// ── 묶기 ──

export interface DailyPhotoIn<F> {
  /** YYYY-MM-DD */
  day: string
  place?: string | null
  who?: string[]
  files: F[]
}
export interface DailyLaborIn {
  key: string
  name: string
  /** 업무 (목공 · 전기 …) */
  job?: string | null
  /** 사람이 적은 근무일자 글 */
  dates?: string | null
  /** 실제 일한 일수 (payments.labor.days) — 근무일자 기간보다 적으면 어느 날 일했는지 모르는 줄 */
  days?: number | null
  /** 집행일 (근무일자를 못 읽을 때 대신 씀) */
  date: string
  /** 대행 인력사무소 ('' 이면 직접) */
  agency?: string | null
  /** 지급을 마쳤는가 — 근무일자를 못 읽은 줄은 지급을 마친 것만 집행일로 넣음(예정일은 일한 날이 아님) */
  paid?: boolean
}
export interface DailyTaskIn {
  id: string
  title: string
  status: string
  start_date?: string | null
  due_date?: string | null
  completed_at?: string | null
  assignee_id?: string | null
  phase?: string | null
}
export interface DailyShotIn {
  id: string
  created_at: string
  memo?: string | null
  marks?: { value: string }[] | null
}

export interface DailyWorker {
  key: string
  name: string
  job: string
  agency: string
  /** 근무일자를 읽지 못해 집행일로 넣은 줄 */
  byPaidDate: boolean
  /** 근무일자 기간이 일한 일수보다 길어, 이 날 일했는지 확정할 수 없는 줄 */
  loose: boolean
  /** 일한 일수 (loose 일 때 '기간 중 N일' 표시용 · 모르면 0) */
  days: number
}
export interface DailyShot {
  id: string
  memo: string
  /** 적힌 치수 값 (빈 값 제외) */
  values: string[]
}
export interface DailySource<F, T extends DailyTaskIn = DailyTaskIn> {
  photos: DailyPhotoIn<F>[]
  labor: DailyLaborIn[]
  tasks: T[]
  shots: DailyShotIn[]
}
export interface DailyLog<F, T extends DailyTaskIn = DailyTaskIn> {
  day: string
  photo: { place: string | null; who: string[]; files: F[] }
  workers: DailyWorker[]
  /** 그날 끝낸 일 */
  done: T[]
  /** 그날 기간에 걸쳐 진행한 일 (끝낸 일 제외) */
  doing: T[]
  shots: DailyShot[]
  empty: boolean
}

const personOf = (name: string) => name.replace(/\s+/g, '') || '이름 없음'

/**
 * 노무 줄 하나가 걸친 날짜들 · 집행일로 대신했는지 (근무일자도 없고 아직 지급 전이면 어느 날에도 넣지 않음).
 * loose: 근무일자를 펼친 날 수가 일한 일수보다 많음('12/7-12/17' · 6일) — 그 기간의 어느 날 일했는지는 모름.
 */
export function laborDays(r: DailyLaborIn): { days: string[]; byPaidDate: boolean; loose: boolean } {
  const days = workDates(r.dates, r.date)
  if (days.length) {
    const worked = Number(r.days) || 0
    return { days, byPaidDate: false, loose: worked > 0 && days.length > worked }
  }
  const d = r.paid === false ? '' : kstDay(r.date)
  return { days: d ? [d] : [], byPaidDate: true, loose: false }
}

/** 그날 진행한 일인가 — 시작일 ~ 마감일에 그날이 들고, 그날보다 앞서 끝나지 않았으며, 손댄 일(진행 중 · 완료)만 */
function workedOn(t: DailyTaskIn, day: string): boolean {
  if (t.status === '할 일') return false
  const start = kstDay(t.start_date)
  const due = kstDay(t.due_date)
  if (!start && !due) return false
  if ((start || due) > day || (due || start) < day) return false
  const done = kstDay(t.completed_at)
  return !done || done >= day
}

/** 고른 하루의 일보 */
export function dailyLog<F, T extends DailyTaskIn = DailyTaskIn>(src: DailySource<F, T>, day: string): DailyLog<F, T> {
  const photo = { place: null as string | null, who: [] as string[], files: [] as F[] }
  for (const g of src.photos) {
    if (g.day !== day) continue
    if (!photo.place && g.place) photo.place = g.place
    for (const w of g.who ?? []) if (!photo.who.includes(w)) photo.who.push(w)
    photo.files.push(...g.files)
  }
  const seen = new Map<string, DailyWorker>()
  for (const r of src.labor) {
    const { days, byPaidDate, loose } = laborDays(r)
    if (!days.includes(day)) continue
    // 같은 사람 · 같은 업무가 두 결제에 걸쳐 있어도 그날 인원은 한 명 — 날짜가 확정된 줄이 미확정 줄보다 우선
    const k = `${personOf(r.name)}|${(r.job ?? '').trim()}`
    const had = seen.get(k)
    if (had && !(had.loose && !loose)) continue
    seen.set(k, { key: r.key, name: r.name.trim() || '이름 없음', job: (r.job ?? '').trim(), agency: (r.agency ?? '').trim(), byPaidDate, loose, days: Number(r.days) || 0 })
  }
  const workers = [...seen.values()]
  workers.sort((a, b) => a.job.localeCompare(b.job, 'ko') || a.name.localeCompare(b.name, 'ko'))
  const done = src.tasks.filter(t => kstDay(t.completed_at) === day)
  const doneIds = new Set(done.map(t => t.id))
  const doing = src.tasks.filter(t => !doneIds.has(t.id) && workedOn(t, day))
  const shots = src.shots
    .filter(s => kstDay(s.created_at) === day)
    .map(s => ({ id: s.id, memo: (s.memo ?? '').trim(), values: (s.marks ?? []).map(m => (m.value ?? '').trim()).filter(Boolean) }))
  const empty = !photo.files.length && !workers.length && !done.length && !doing.length && !shots.length
  return { day, photo, workers, done, doing, shots, empty }
}

export interface DailyDay {
  day: string
  photos: number
  /** 그날 일한 것이 확정된 인원 */
  workers: number
  /** 기간 중 어느 날 일했는지 모르는 인원 (확정 인원에 들지 않음) */
  loose: number
  done: number
  shots: number
}

/**
 * 기록이 있는 날 목록 (최근 날 먼저).
 * 사진 · 노무 · 끝낸 일 · 실측 중 하나라도 있는 날만 — 기간에 걸친 '진행한 일'은 세지 않는다(모든 날이 기록 있는 날이 되므로).
 */
export function recordDays(src: DailySource<unknown>): DailyDay[] {
  const by = new Map<string, DailyDay & { people: Set<string>; maybe: Set<string> }>()
  const at = (day: string) => {
    let d = by.get(day)
    if (!d) by.set(day, (d = { day, photos: 0, workers: 0, loose: 0, done: 0, shots: 0, people: new Set(), maybe: new Set() }))
    return d
  }
  for (const g of src.photos) if (DAY_RE.test(g.day) && g.files.length) at(g.day).photos += g.files.length
  for (const r of src.labor) {
    const { days, loose } = laborDays(r)
    const k = `${personOf(r.name)}|${(r.job ?? '').trim()}`
    for (const day of days) (loose ? at(day).maybe : at(day).people).add(k)
  }
  for (const t of src.tasks) {
    const d = kstDay(t.completed_at)
    if (d) at(d).done++
  }
  for (const s of src.shots) {
    const d = kstDay(s.created_at)
    if (d) at(d).shots++
  }
  return [...by.values()]
    .map(({ people, maybe, ...d }) => ({ ...d, workers: people.size, loose: [...maybe].filter(k => !people.has(k)).length }))
    .sort((a, b) => b.day.localeCompare(a.day))
}

/** 목록 한 줄 요약: '사진 12 · 인원 3 · 날짜 미확정 1 · 끝낸 일 2 · 실측 4' */
export function dayLabel(d: DailyDay): string {
  return [d.photos && `사진 ${d.photos}`, d.workers && `인원 ${d.workers}`, d.loose && `날짜 미확정 ${d.loose}`, d.done && `끝낸 일 ${d.done}`, d.shots && `실측 ${d.shots}`].filter(Boolean).join(' · ')
}

/** 업무별 인원: '목공 2 · 전기 1' */
export function jobCounts(workers: DailyWorker[]): string {
  const by = new Map<string, number>()
  for (const w of workers) by.set(w.job || '업무 미정', (by.get(w.job || '업무 미정') ?? 0) + 1)
  return [...by.entries()].map(([j, n]) => `${j} ${n}`).join(' · ')
}

/** 노무 머리글: '2명 · 날짜 미확정 1명 · 목공 1 · 전기 1' — 업무별 인원은 확정 인원만 */
export function workerHead(workers: DailyWorker[]): string {
  const sure = workers.filter(w => !w.loose)
  const loose = workers.length - sure.length
  return [sure.length && `${sure.length}명`, loose && `날짜 미확정 ${loose}명`, sure.length && jobCounts(sure)].filter(Boolean).join(' · ')
}

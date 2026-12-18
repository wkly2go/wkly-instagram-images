// 모든 날짜는 한국 시간(Asia/Seoul) 기준

const TZ = 'Asia/Seoul'
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const hm = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })

/** 'YYYY-MM-DD' (KST) */
export function toDateKey(d: Date | string): string {
  return ymd.format(typeof d === 'string' ? new Date(d) : d)
}

export function todayKey(): string {
  return toDateKey(new Date())
}

/** 'YYYY-MM-DD' ± n일 */
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

/** 그 날이 든 주의 월요일 (YYYY-MM-DD) */
export function mondayOf(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return addDays(key, -((dow + 6) % 7))
}

/** 차주 월요일: 월요일 요청은 7일 뒤, 일요일 요청은 다음 날 */
export function nextMonday(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0=일
  return addDays(key, dow === 0 ? 1 : 8 - dow)
}

export function weekday(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}

/** '2026.10.12 (월)' */
export function dateLabel(key: string): string {
  return `${key.replace(/-/g, '.')} (${weekday(key)})`
}

/** '10.12' */
export function shortDate(key: string | null | undefined): string {
  if (!key) return ''
  return key.slice(5).replace('-', '.')
}

/** 기간 표시: 시작 · 끝 중 비어 있는 쪽은 '미정' ('10.01 – 미정') */
export function periodLabel(start: string | null | undefined, end: string | null | undefined, empty = '-'): string {
  if (!start && !end) return empty
  if (start && end) return start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`
  return start ? `${shortDate(start)} – 미정` : `미정 – ${shortDate(end)}`
}

/** 'HH:mm' (KST) */
export function timeLabel(iso: string): string {
  // 시각이 비었거나 읽을 수 없으면 빈 글 (예전에는 화면이 통째로 멈췄음)
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : hm.format(d)
}

/** 오늘이면 'HH:mm', 어제면 '어제', 그 외 'MM.DD' */
export function relativeLabel(iso: string): string {
  const key = toDateKey(iso)
  const today = todayKey()
  if (key === today) return timeLabel(iso)
  if (key === addDays(today, -1)) return '어제'
  return shortDate(key)
}

/** '2026.10.12 10:44' */
export function dateTimeLabel(iso: string): string {
  return `${toDateKey(iso).replace(/-/g, '.')} ${timeLabel(iso)}`
}

/** 이번 주(일~토) 범위 */
export function weekRange(key: string): [string, string] {
  const [y, m, d] = key.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return [addDays(key, -dow), addDays(key, 6 - dow)]
}

/** 'YYYY-MM' 달의 달력 칸 (일요일 시작, null = 빈 칸) */
export function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1))
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const cells: (string | null)[] = Array(first.getUTCDay()).fill(null)
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`)
  while (cells.length % 7) cells.push(null)
  return cells
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1 + n, 1))
  return dt.toISOString().slice(0, 7)
}

/** 분 → '2시간 40분' */
export function minutesLabel(min: number): string {
  if (!min) return '0분'
  const h = Math.floor(min / 60)
  const m = min % 60
  return [h ? `${h}시간` : '', m ? `${m}분` : ''].filter(Boolean).join(' ')
}

/** 금액은 숫자와 콤마만 — 45,000,000 (2026-12-13 대표 지시 '금액 관련 내용은 텍스트 사용하지 말고 숫자만 사용해 · 콤마는 자동으로').
 *  예전엔 '4,500만' · '8만 6,000원' 처럼 '억 · 만 · 원' 글자를 섞었음 — 다시 글자를 섞지 말 것. 반올림 없이 끝자리까지(2026-11-06).
 *  숫자가 아닌 값(NaN · 무한대)은 빈 글 — 'NaN' 이 화면에 나오지 않게. 음수는 앞에 '−'. */
export function manwon(n: number | null | undefined): string {
  if (n == null) return ''
  const v = typeof n === 'number' ? n : Number(n) // 서버가 숫자를 글자로 줄 때도 같은 값으로
  if (!Number.isFinite(v)) return ''
  const r = Math.round(v)
  return `${r < 0 ? '−' : ''}${Math.abs(r).toLocaleString('ko-KR')}`
}

export function won(n: number | null | undefined): string {
  if (n == null) return ''
  const v = typeof n === 'number' ? n : Number(n)
  // 화면 금액은 숫자와 콤마만 (CLAUDE.md 2026-12-13 대표 지시 · '원' 글자 없이)
  return Number.isFinite(v) ? v.toLocaleString('ko-KR') : ''
}

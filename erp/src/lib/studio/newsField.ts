// 팝업 현장 수첩 01. 기사의 공개 본문에 근거 코드나 내부 메모를 섞지 않는다.
export const sites = { S1: '성수', S2: '성수', Y1: '여의도', Y2: '여의도', H1: '홍대', H2: '홍대' } as const
export const methods = { line: '현장 줄서기', remote: '원격 대기', booking: '사전 예약' }
export const results = { entered: '입장 완료', closed: '입장 마감', stopped: '관찰 중단' }
export const estimates = { none: '안내 없음', point: '단일 안내', range: '범위 안내', call: '호출까지 안내', unclear: '안내 기준 불명' }
export type Visit = {
  site: keyof typeof sites
  date: string
  holiday: boolean
  venue: string
  eventId: string
  evidence: string
  notes: string
  method: keyof typeof methods
  result: keyof typeof results
  estimate: keyof typeof estimates
  low: number | null
  high: number | null
  start: string
  end: string
}
export const siteCodes = Object.keys(sites) as Visit['site'][]
export const visitLimit = siteCodes.length * 2
const schema = 'wkly-field-notes-01-v1'

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

const day = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay()
export const dayLabel = (date: string) => '일월화수목금토'[day(date)] ?? ''
const dayGroup = (date: string) => day(date) === 0 ? 'sun' : day(date) === 6 ? 'sat' : 'weekday'
const isClock = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
const inRange = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1440
const sameEvent = (a: Visit, b: Visit) => a.venue === b.venue && a.eventId === b.eventId

function field(value: unknown, label: string, limit: number, multiline = false) {
  check(typeof value === 'string' && value.length <= limit && (multiline || value.trim())
    && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value) && (multiline || !/[\r\n\t]/.test(value)),
    label + ' 항목을 확인하세요. 최대 ' + limit + '자입니다.')
  return value.trim().normalize('NFC')
}

function option<T extends object>(map: T, key: unknown, label: string): keyof T {
  check(typeof key === 'string' && Object.hasOwn(map, key), label + ' 항목을 확인하세요.')
  return key as keyof T
}

function cleanVisit(input: unknown): Visit {
  check(input && typeof input === 'object' && !Array.isArray(input), '방문 항목을 확인하세요.')
  const r = input as Record<string, unknown>
  const { date, holiday, start, end } = r
  check(typeof date === 'string' && /^20\d\d-\d\d-\d\d$/.test(date)
    && Number.isFinite(day(date)) && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date, '방문일을 확인하세요.')
  check(typeof holiday === 'boolean', '공휴일 표시를 확인하세요.')
  const site = option(sites, r.site, '지점')
  const method = option(methods, r.method, '입장 방식')
  const result = option(results, r.result, '결과')
  const estimate = option(estimates, r.estimate, '안내 유형')
  const venue = field(r.venue, '장소명', 65)
  const eventId = field(r.eventId, '행사 ID', 65)
  const evidence = field(r.evidence, '근거 코드', 60)
  const notes = field(r.notes, '현장 메모', 600, true)
  check(isClock(start), '관찰 시작 시각을 확인하세요.')
  let entry = ''
  if (result === 'entered') {
    check(isClock(end) && minutes(end) >= minutes(start), '입장 시각은 같은 날 시작 시각과 같거나 늦어야 합니다.')
    entry = end
  }
  let low = null, high = null
  if (estimate === 'point' || estimate === 'range') {
    check(inRange(r.low), '안내 시간은 0~1,440분 사이 정수로 적으세요.')
    low = r.low
    if (estimate === 'range') {
      check(inRange(r.high) && r.high > low, '최대 시간은 최소 시간보다 크고 1,440분 이하여야 합니다.')
      high = r.high
    }
  }
  return { site, date, holiday, venue, eventId, evidence, notes, method, estimate, low, high, result, start, end: entry }
}

export function validateVisits(input: unknown): Visit[] {
  check(Array.isArray(input) && input.length <= visitLimit, '방문 기록은 최대 12건입니다.')
  const out: Visit[] = []
  for (const item of input) {
    const visit = cleanVisit(item)
    const other = out.filter(v => v.site === visit.site)
    check(other.length < 2, visit.site + ' 지점에 이미 두 건이 있습니다. 기존 기록을 확인하세요.')
    check(!other.some(v => dayGroup(v.date) === dayGroup(visit.date)), visit.site + ' 지점에 같은 요일 구분의 기록이 있습니다. 기존 기록을 확인하세요.')
    out.push(visit)
  }
  return out
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const n = sorted.length
  return n ? (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2 : null
}

export function summarizeVisits(value: Visit[]) {
  const records = validateVisits(value)
  const rows = records.map((v, index) => {
    const group = dayGroup(v.date)
    const flags: string[] = []
    const start = minutes(v.start)
    const wait = v.result === 'entered' ? minutes(v.end) - start : null
    if (records.some(other => other.site === v.site && !sameEvent(v, other))) flags.push('장소·행사 불일치')
    if (records.some(other => other.site !== v.site && sameEvent(v, other))) flags.push('다른 지점에 중복')
    if (group === 'sun') flags.push('일요일')
    if (v.holiday) flags.push('공휴일')
    if (start < 765 || start > 795) flags.push('시간대 이탈')
    if (v.method !== 'line') flags.push(methods[v.method])
    if (wait === null) flags.push(results[v.result])
    const delta = wait !== null && v.estimate === 'point' && v.low !== null ? wait - v.low : null
    const inside = wait !== null && v.low !== null && v.high !== null ? v.low <= wait && wait <= v.high : null
    return { ...v, index, group, flags, ok: !flags.length, wait, delta, inside }
  })
  const valid = rows.filter(r => r.ok)
  const pairs = siteCodes.map(site => {
    const found = rows.filter(r => r.site === site)
    const weekday = found.find(r => r.group === 'weekday')
    const sat = found.find(r => r.group === 'sat')
    // 장소·행사 불일치, 중복은 양쪽 모두 위에서 제외한다.
    const diff = weekday?.ok && sat?.ok && weekday.wait !== null && sat.wait !== null ? sat.wait - weekday.wait : null
    return { site, found, weekday, sat, diff }
  })
  const areas = [...new Set(Object.values(sites)), '전체'].map(area => {
    const set = valid.filter(r => area === '전체' || sites[r.site] === area)
    const stats = (group: 'weekday' | 'sat') => {
      const times = set.flatMap(r => r.group === group && r.wait !== null ? [r.wait] : [])
      return { count: times.length, median: median(times) }
    }
    return { area, total: set.length, weekday: stats('weekday'), sat: stats('sat') }
  })
  const errors = valid.flatMap(r => r.delta === null ? [] : [r.delta])
  const range = valid.filter(r => r.inside !== null)
  return {
    rows, pairs, areas, total: rows.length, valid: valid.length, excluded: rows.length - valid.length,
    paired: pairs.filter(p => p.diff !== null).length,
    medianError: median(errors), pointCount: errors.length, rangeCount: range.length, rangeInside: range.filter(r => r.inside).length,
    noEstimate: valid.filter(r => r.estimate === 'none').length,
    otherEstimate: valid.filter(r => r.estimate === 'call' || r.estimate === 'unclear').length,
  }
}

export function visitsJson(value: Visit[]) {
  return JSON.stringify({ schema, records: validateVisits(value) }, null, 2)
}

export function importVisits(value: Visit[], raw: string): Visit[] {
  check(raw.length < 1024 * 1024, '1MB 미만의 수첩 파일을 선택하세요.')
  let data
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch { throw new Error('JSON 형식을 확인하세요.') }
  check(data && data.schema === schema, '현장 수첩 01에서 받은 JSON 파일을 선택하세요.')
  const current = validateVisits(value)
  const incoming = validateVisits(data.records)
  // 원본의 키 순서와 관계없이 동일 기록은 한 번만 합친다. 충돌 시 전체 취소.
  const added = incoming.filter(v => !current.some(r => JSON.stringify(r) === JSON.stringify(v)))
  return validateVisits([...current, ...added])
}

function quote(value: string | number | null) {
  let text = String(value ?? '')
  if (typeof value === 'string' && /^[\s\p{Cf}\p{Cc}]*[=+@\-＝＋－＠]/u.test(text)) text = "'" + text
  return '"' + text.replace(/"/g, '""') + '"'
}

export function visitsCsv(value: Visit[]) {
  const { rows, pairs } = summarizeVisits(value)
  const matrix: (string | number | null)[][] = [
    ['지점', '지역', '방문일 KST', '요일', '공휴일 표시', '장소', '행사 ID', '방식', '안내 유형', '단일 또는 최소(분)', '최대(분)', '시작 KST', '입장 KST', '결과', '대기(분)', '실제-단일(분)', '범위 판정', '집계 대상', '제외 사유', '유효한 쌍', '토-평일 대기 차(토요일 행만, 분)', '근거 코드', '메모'],
  ]
  for (const r of rows) {
    const diff = pairs.find(p => p.site === r.site)?.diff ?? null
    matrix.push([r.site, sites[r.site], r.date, dayLabel(r.date), r.holiday ? '예' : '아니요', r.venue, r.eventId,
      methods[r.method], estimates[r.estimate], r.low, r.high, r.start, r.end, results[r.result], r.wait, r.delta,
      r.inside === null ? '' : r.inside ? '안' : '밖', r.ok ? '예' : '아니요', r.flags.join(' / '),
      diff !== null ? '예' : '아니요', r.group === 'sat' ? diff : null, r.evidence, r.notes])
  }
  return '\ufeff' + matrix.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n'
}

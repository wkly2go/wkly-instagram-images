// 실사용 확인 목록 (2026-12-20 대표 '제안 모두 실행해' — 관리자 보고서 '인트라넷 제안 (12/20)' 8번)
// 개발 환경에서는 실제 휴대폰 · 회사 계정 · 바깥 프로그램으로 해 볼 수 없어 '시험은 아직'으로 남긴 것들을
// 한 건 2분짜리 확인으로 모음. 사람은 해 보고 '됨' / '안 됨'만 누름 — '안 됨'은 개발 세션이 다음 작업 때 먼저 봄.

export const CHECK_STATUSES = ['대기', '됨', '안 됨', '해당 없음'] as const
export type CheckStatus = (typeof CHECK_STATUSES)[number]

export const CHECK_DEVICES = ['PC', '휴대폰', '아이패드', 'PC 프로그램', '바깥 프로그램'] as const
export type CheckDevice = (typeof CHECK_DEVICES)[number]

/** 화면에 보이는 묶음 순서 (목록에 없는 묶음은 뒤에 가나다순) */
export const CHECK_AREAS = [
  '휴대폰 촬영 · 현장 사진',
  '휴대폰 · 아이패드 앱',
  '드라이브 · 문서',
  '결제 · 정산',
  '위클리 보드',
  '내 비서',
  '알림 · 자동',
  'PC 프로그램',
  '바깥 연결 · 광고',
] as const

export interface UsageCheck {
  id: string
  key: string
  area: string
  title: string
  device: string
  /** 누구나 · 대표 · 두 사람 */
  who: string
  /** 줄마다 한 단계 */
  steps: string
  /** 이렇게 되면 '됨' */
  expect: string
  /** 인트라넷에서 시작할 주소 */
  path: string | null
  /** 이 기능을 만든 날 */
  since: string | null
  status: CheckStatus
  note: string | null
  checked_by: string | null
  checked_at: string | null
  assignee_id: string | null
  task_id: string | null
  sort: number
  /** 먼저 확인할 것의 순서 (1 ~ 10) · 비어 있으면 화면에서 접힌 나머지 */
  priority: number | null
}

export type CheckView = 'left' | 'mine' | 'fail' | 'done' | 'all'

export const isLeft = (c: Pick<UsageCheck, 'status'>) => c.status === '대기'

/** 순서 글을 단계 줄로 (앞의 번호 · 글머리는 뗌) */
export function stepsOf(text: string | null | undefined): string[] {
  return (text ?? '')
    .split('\n')
    .map(l => l.replace(/^\s*(?:\d+[.)]|[-·•])\s*/, '').trim())
    .filter(Boolean)
}

export function checkCounts(list: UsageCheck[], me?: string) {
  const n = { all: list.length, left: 0, ok: 0, fail: 0, na: 0, mine: 0 }
  for (const c of list) {
    if (c.status === '대기') n.left++
    else if (c.status === '됨') n.ok++
    else if (c.status === '안 됨') n.fail++
    else n.na++
    if (me && c.assignee_id === me && c.status === '대기') n.mine++
  }
  return n
}

/** 기기별 남은 수 (거르기 칩) */
export function deviceCounts(list: UsageCheck[]): { device: string; left: number }[] {
  const known = CHECK_DEVICES as readonly string[]
  const names = [...known, ...[...new Set(list.map(c => c.device))].filter(d => !known.includes(d)).sort((a, b) => a.localeCompare(b, 'ko'))]
  return names
    .map(device => ({ device, left: list.filter(c => c.device === device && isLeft(c)).length, any: list.some(c => c.device === device) }))
    .filter(x => x.any)
    .map(({ device, left }) => ({ device, left }))
}

export function filterChecks(list: UsageCheck[], opt: { view: CheckView; device?: string | null; me?: string }): UsageCheck[] {
  return list.filter(c => {
    if (opt.device && c.device !== opt.device) return false
    if (opt.view === 'left') return c.status === '대기'
    if (opt.view === 'mine') return !!opt.me && c.assignee_id === opt.me && c.status === '대기'
    if (opt.view === 'fail') return c.status === '안 됨'
    if (opt.view === 'done') return c.status === '됨' || c.status === '해당 없음'
    return true
  })
}

/** 먼저 확인할 것(내가 맡은 것 → 정한 순서, 끝난 것은 아래)과 접어 둘 나머지 */
export function splitFirst(list: UsageCheck[], me?: string): { first: UsageCheck[]; rest: UsageCheck[] } {
  const rank = (c: UsageCheck) => (c.status === '됨' || c.status === '해당 없음' ? 2 : me && c.assignee_id === me ? 0 : 1)
  return {
    first: list.filter(c => c.priority != null).sort((a, b) => rank(a) - rank(b) || a.priority! - b.priority!),
    rest: list.filter(c => c.priority == null),
  }
}

/** 서버가 운영 기록으로 적은 결과인지 (사람이 적은 것은 checked_by 가 있음) */
export const byRecord = (c: Pick<UsageCheck, 'status' | 'checked_by' | 'note'>) => c.status === '됨' && !c.checked_by && !!c.note?.startsWith('기록으로 확인')

const STATUS_RANK: Record<string, number> = { '안 됨': 0, '대기': 1, '됨': 2, '해당 없음': 3 }

/** 묶음별로 — 묶음은 정해진 순서, 묶음 안은 안 됨 → 대기 → 끝난 것, 같으면 sort */
export function groupChecks(list: UsageCheck[]): { area: string; items: UsageCheck[]; left: number }[] {
  const order = CHECK_AREAS as readonly string[]
  const areas = [...new Set(list.map(c => c.area))].sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b)
    if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    return a.localeCompare(b, 'ko')
  })
  return areas.map(area => {
    const items = list
      .filter(c => c.area === area)
      .sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) || a.sort - b.sort || a.title.localeCompare(b.title, 'ko'))
    return { area, items, left: items.filter(isLeft).length }
  })
}

/** '안 됨'은 무엇이 안 됐는지 한 줄이 있어야 저장 (서버도 같은 기준: 4자 이상) */
export const failNoteOk = (note: string) => note.trim().length >= 4

/** 지금 기기에서 할 만한 것을 먼저 보이게 — 터치 기기면 그 기기 칩을 미리 고름 */
export function deviceHere(kind: 'ipad' | 'iphone' | 'android' | 'android-tablet' | 'pc' | string, desktopApp: boolean): string | null {
  if (kind === 'ipad' || kind === 'android-tablet') return '아이패드'
  if (kind === 'iphone' || kind === 'android') return '휴대폰'
  return desktopApp ? 'PC 프로그램' : null
}

/** 맡길 때 기본 마감: 사흘 뒤 (주말이면 다음 월요일) */
export function defaultDue(today: string): string {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 3)
  const wd = d.getUTCDay()
  if (wd === 6) d.setUTCDate(d.getUTCDate() + 2)
  else if (wd === 0) d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

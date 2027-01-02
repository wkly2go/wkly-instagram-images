// 드라이브 폴더 → 인트라넷 프로젝트 자동 가져오기 규칙 (대표 지시 2026-11-25 '드라이브 폴더 자동으로 인트라넷에 넣는 기능 만들어')
// 순수 규칙만 — 시험 tests/drive-folder-import.test.ts

/** 연도 묶음 → 구분 (폴더 이름은 groupName) */
export const GROUP_DIVISION: Record<string, 'AR' | 'TW' | 'RS'> = { ARTERIOR: 'AR', WKLY: 'TW', RESEARCH: 'RS' }

/** 연도 묶음의 이름 — 아트리어는 2027년부터 '#PROJECT_연도' (2027-01-02 대표 '아트리어 폴더는 PROJECT 로 변경해'), 지난 해 것은 '#ARTERIOR_연도' 그대로 */
export const groupName = (division: string, year: number) => `#${division === 'AR' ? (year >= 2027 ? 'PROJECT' : 'ARTERIOR') : division === 'RS' ? 'RESEARCH' : 'WKLY'}_${year}`
/** 이름을 바꾸기 전의 묶음 이름 (없으면 null) — 이 이름의 폴더를 보면 새로 만들지 않고 그 폴더의 이름을 바꿔 씀 */
export const groupWas = (division: string, year: number) => (division === 'AR' && year >= 2027 ? `#ARTERIOR_${year}` : null)

/** 묶음 폴더 안의 보관 폴더(예: 'AR0000 NIC') → 그 안 프로젝트의 상태 */
export function holdingStatus(name: string): string | null {
  const t = name.normalize('NFC').trim()
  if (!/^[A-Z]{2}0000\s/.test(t)) return null
  if (/\bN\.?I\.?C\b/i.test(t)) return 'NIC'
  if (/완료/.test(t)) return '완료'
  if (/진행\s*대기|보류/.test(t)) return '보류'
  return null
}

export interface FolderPick { code: string; division: 'AR' | 'TW' | 'RS'; name: string }

/**
 * 프로젝트 폴더 이름 'PJ2701-02 성수 향수 팝업 - 케이월드미디어' → 연번 · 구분 · 이름.
 * 연번 앞 글자 PJ 는 두 회사가 함께 쓰므로 구분은 들어 있는 묶음으로 (2027-01-02 · 예전 연번은 AR · TW).
 * 연번이 두 개 붙은 이름 · 운영 칸(0000) · 이름 없는 것 · 구분이 묶음과 다른 것은 가져오지 않음.
 */
export function parseProjectFolder(title: string, division: 'AR' | 'TW' | 'RS'): FolderPick | null {
  // 팀이 앞에 붙이는 '-완료- ' · '-대기- ' 표시는 떼고 읽음 (맥의 풀어쓴 한글 이름도 같게)
  const m = /^(AR|TW|RS|PJ)(\d{4})-(\d{1,3})[\s_]+(.+)$/.exec(title.normalize('NFC').trim().replace(/^-\s*(완료|대기|진행대기|보류)\s*-\s*/, ''))
  if (!m) return null
  const [, div, ym, seq, rest] = m
  if (div === 'PJ' ? division === 'RS' : div !== division) return null
  if (ym === '0000') return null
  const mm = Number(ym.slice(2))
  if (mm < 1 || mm > 12) return null
  if (/^(AR|TW|RS|PJ)\d{4}(-\d{1,3})?[\s_]/.test(rest)) return null // 'AR2611-07 AR2611-12 …' 처럼 연번이 둘
  const name = rest.replace(/[\s_]+/g, ' ').trim()
  if (!name || name.length > 200) return null
  return { code: `${div}${ym}-${seq.padStart(2, '0')}`, division, name }
}

export const categoryOf = (name: string) => (/팝업/.test(name) ? '팝업' : '기타')

/** 지난해 묶음에서는 이번 달 · 지난달 연번만 새로 가져옴 (해가 바뀐 직후 지난해 묶음에 만든 폴더 · 예전 자료는 가져오지 않음) */
export function importable(code: string, groupYear: number, now: { year: number; month: number }): boolean {
  if (groupYear === now.year) return true
  const m = /^[A-Z]{2}(\d{2})(\d{2})-/.exec(code)
  return !!m && (now.year * 12 + now.month) - ((2000 + Number(m[1])) * 12 + Number(m[2])) <= 1
}

/** 지난번에 본 프로젝트 폴더의 이름(n)과 놓인 자리(s · '' = 묶음 바로 아래, 'NIC' · '완료' · '보류' = 보관 폴더) */
/** t · d = 그때의 인트라넷 상태와 회사 — 인트라넷에서 바뀌었는지 보는 데 씀 */
export interface Seen { n: string; s: string; t?: string; d?: string }
export interface Follow { status?: string; name?: string; ask?: boolean }

/**
 * 드라이브에서 사람이 폴더를 옮기거나 이름을 바꾼 것을 인트라넷이 따라감 (대표 지시 2026-12-29 '인트라넷과 구글 드라이브 맞춰')
 *  - 지난번에 본 것과 달라진 때만 — 처음 본 폴더는 적어 두기만 하고, 인트라넷에서 사람이 바꾼 상태를 되돌리지 않음
 *  - 보관 폴더에서 꺼낸 것은 어떤 상태인지 폴더만 보고 알 수 없어 짐작하지 않고 물음(ask)
 *  - 이름은 인트라넷 이름이 예전 폴더 이름 그대로일 때만 바꿈 (사람이 따로 지은 이름은 둠)
 */
export function followFolder(prev: Seen | undefined, now: Seen, p: { code: string | null; name: string; status: string }): Follow {
  const out: Follow = {}
  if (!prev) return out
  if (prev.s !== now.s) {
    if (now.s && p.status !== now.s) out.status = now.s
    else if (!now.s && p.status === prev.s) out.ask = true
  }
  if (prev.n !== now.n && p.code) {
    const head = p.code.slice(0, 2), div = (head === 'PJ' ? 'AR' : head) as 'AR' | 'TW' | 'RS'
    const was = parseProjectFolder(prev.n, div), is = parseProjectFolder(now.n, div)
    const mine = p.name.normalize('NFC').replace(/[\s_]+/g, ' ').trim()
    if (was && is && is.code === p.code && was.name === mine && is.name !== mine) out.name = is.name
  }
  return out
}

/** 지난 해의 세 묶음을 모아 두는 맨 위 폴더 (2027-01-01 대표 '2026년 자료들은 모두 모아서') */
export const archiveName = (year: number) => `#${year}_보관`
/** 연도 묶음이나 지난해 보관 폴더 이름인지 — 맨 위 정리(drive-tidy)가 '자료정리'로 옮기지 않게 */
export const isYearGroup = (name: string) => /^#((PROJECT|ARTERIOR|WKLY|RESEARCH)_\d{4}|\d{4}_보관)$/.test(name.normalize('NFC').trim())

const kstYear = (at: number) => new Date(at + 9 * 3600_000).getUTCFullYear()
/**
 * 드라이브 화면에서 새 폴더 · 올리기가 되는 곳인지 (2027-01-02): 올해부터의 연도 묶음(#PROJECT · #WKLY · #RESEARCH) 안.
 * 보관 폴더와 지난 해 묶음 · 그 밖의 자료는 읽기만. names = 맨 위부터 지금 폴더까지의 이름
 */
export function canAddIn(names: string[], year = kstYear(Date.now())): boolean {
  const flat = names.map(n => n.normalize('NFC').trim())
  if (flat.some(n => /^#\d{4}_보관$/.test(n))) return false
  return flat.some(n => Number(/^#(?:PROJECT|ARTERIOR|WKLY|RESEARCH)_(\d{4})$/.exec(n)?.[1] ?? 0) >= year)
}

/** 새 폴더를 만들 연도 묶음: 올해(한국 시간), 연번이 내년 것이면 그 해 */
export function folderYear(code: string | null, now = Date.now()): number {
  const m = /^[A-Z]{2}(\d{2})(\d{2})-/.exec(code ?? '')
  return Math.max(kstYear(now), m ? 2000 + Number(m[1]) : 0)
}

/** 살필 연도 묶음: 올해 · 지난해, 그리고 연번이 다음 해인 프로젝트가 있거나 11월부터는 다음 해 것도 (2027-01-02) */
export function groupYears(codes: (string | null)[], now = Date.now()): number[] {
  const year = kstYear(now), month = new Date(now + 9 * 3600_000).getUTCMonth() + 1
  return [year, year - 1, ...(month >= 11 || codes.some(c => folderYear(c, now) === year + 1) ? [year + 1] : [])]
}

/** 인트라넷 상태 → 있어야 할 자리 ('' = 묶음 바로 아래) */
export const placeOf = (status: string) => (status === 'NIC' || status === '완료' || status === '보류' ? status : '')
/** 보관 폴더 이름 (holdingStatus 의 반대) */
export const holdingName = (division: string, place: string) => `${division}0000 프로젝트-${place === '보류' ? '진행대기' : place}`

/**
 * 인트라넷에서 상태를 바꾸면 폴더를 어디로 옮길지 (2027-01-01 대표 '인트라넷과 완벽한 연동') · 옮길 것이 없으면 null
 *  - 지난번에 본 상태와 달라진 때만 — 처음 본 폴더와 상태가 그대로인 폴더는 옮기지 않음
 *  - 같은 사이에 사람이 드라이브에서 자리를 옮겼으면 드라이브가 먼저 (followFolder)
 */
export function movePlace(prev: Seen | undefined, now: Seen, status: string): string | null {
  if (!prev?.t || prev.t === status || prev.s !== now.s) return null
  const want = placeOf(status)
  return want === now.s ? null : want
}

/**
 * 인트라넷에서 회사(그룹)를 바꾸면 폴더도 그 회사의 묶음으로 옮길지 (2027-01-02 대표 '광고와 인터뷰 관련 문의는 더위클리 폴더에 넣고 나머지 실행 관련 프로젝트는 아트리어 폴더에')
 *  - 지난번에 본 회사와 달라진 때만 — 처음 본 폴더는 적어 두기만 하고, 사람이 드라이브에서 다른 묶음에 둔 것은 되돌리지 않음
 */
export const moveCompany = (prev: Seen | undefined, company: string, group: string) => !!prev?.d && prev.d !== company && group !== company

/** 연번을 새로 매긴 프로젝트: 폴더 이름의 예전 번호만 새 번호로 (앞의 '-대기- ' 같은 표시와 뒤의 이름은 그대로 · 2027-01-02) · 바꿀 것이 없으면 null */
export function renumbered(title: string, code: string | null, old: string | null | undefined): string | null {
  if (!code || !old || code === old) return null
  const at = new RegExp(`(^|[\\s_-])${old}(?=[\\s_]|$)`)
  return at.test(title) && !title.includes(code) ? title.replace(at, `$1${code}`) : null
}

/** 해가 바뀌면 새해 묶음으로 옮길 폴더인지: 상태와 자리가 맞고, 완료 · NIC 이 아닌 것 */
export const rollsOver = (status: string, place: string) => placeOf(status) === place && place !== 'NIC' && place !== '완료'

/** 지난 해 세 묶음을 '#연도_보관' 으로 모으라는 부탁 (app_settings 'drive_year_archive' · 대표가 정한 해에 한 번) — slots 는 먼저 게시가 끝나야 하는 자리 */
export interface Gather { year?: number; after?: string; slots?: string[]; done?: string }
/** 지금 모아도 되는지: 정한 시각이 지났고, 기다리는 게시가 끝났고, 올리는 중이거나 만드는 중인 영상이 없을 때만 · 모르면 기다림 */
export function gatherReady(g: Gather | null | undefined, now: number, busy: { slots: number | null; posts: number | null; jobs: number | null }): boolean {
  const y = Number(g?.year), after = Date.parse(g?.after ?? '')
  if (!g || g.done || !(y >= 2026 && y < kstYear(now)) || !(after <= now)) return false
  return busy.slots === 0 && busy.posts === 0 && busy.jobs === 0
}

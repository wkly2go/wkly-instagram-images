// 팀 투표 (2026-12-22 대표 '팀원들과 투표할 수 있게 인트라넷에 투표환경을 만들어') — 규칙만 모음, 화면은 pages/Vote.tsx
// 누가 무엇을 골랐는지는 아무에게도 보이지 않고(표만 셈), 결과는 투표한 뒤나 마감 뒤에 보임. 서버(poll_*)도 같은 기준.

export type PollStatus = '준비' | '진행' | '마감'

export interface PollOption {
  id: string
  name: string
  name_en: string | null
  note: string | null
  image: string | null
  /** 내가 낸 후보 */
  mine: boolean
  /** 관리자에게만 옴 */
  hidden: boolean
  /** 결과를 볼 수 있을 때만 숫자 */
  votes: number | null
}

/** 투표 화면에 함께 보이는 캐릭터 (고르는 후보가 아님) */
export interface PollCast { name: string; motif: string; note: string; image: string; /** 지금 이름을 투표하는 캐릭터 */ voting?: boolean }

export interface Poll {
  id: string
  title: string
  description: string | null
  image: string | null
  status: PollStatus
  /** ISO 시각 */
  closes_at: string | null
  max_choices: number
  /** 팀원 한 사람이 더할 수 있는 후보 수 */
  max_adds: number
  /** 투표한 사람 / 투표할 수 있는 사람 */
  voters: number
  eligible: number
  my_votes: string[]
  options: PollOption[]
  cast: PollCast[]
}

export interface PollOptionInput { id?: string; name: string; name_en: string; note: string; image: string | null }

/** 후보를 누름: 고른 것은 빼고, 자리가 남았으면 더함 (꽉 찼으면 그대로) */
export function togglePick(picks: string[], id: string, max: number): string[] {
  if (picks.includes(id)) return picks.filter(x => x !== id)
  return picks.length >= max ? picks : [...picks, id]
}

/** 표가 많은 순 · 같으면 원래 순서. 같은 표는 같은 등수 */
export function ranked(options: PollOption[]): (PollOption & { rank: number })[] {
  const list = options.filter(o => !o.hidden).map((o, i) => ({ o, i })).sort((a, b) => (b.o.votes ?? 0) - (a.o.votes ?? 0) || a.i - b.i).map(x => x.o)
  return list.map(o => ({ ...o, rank: 1 + list.filter(x => (x.votes ?? 0) > (o.votes ?? 0)).length }))
}

/** '12월 29일 (화) 18:00' — 늘 한국 시간 */
export function closeLabel(iso: string | null): string {
  if (!iso) return ''
  const p = Object.fromEntries(new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]))
  return `${p.month}월 ${p.day}일 (${p.weekday}) ${p.hour}:${p.minute}`
}

/** 홈 한 줄: 무엇을 보여 줄지 (없으면 null). 마감 뒤에는 7일 동안만 결과를 알림 */
export function pollLine(p: Poll | null, now: number): { text: string; sub: string; action: string; main: boolean } | null {
  if (!p) return null
  if (p.status === '준비') return { text: p.title, sub: '준비 중 · 팀원에게는 아직 안 보입니다', action: '확인하고 열기', main: false }
  if (p.status === '마감') {
    if (p.closes_at && now - Date.parse(p.closes_at) > 7 * 86400000) return null
    return { text: p.title, sub: '투표가 끝났습니다', action: '결과 보기', main: false }
  }
  const sub = `${closeLabel(p.closes_at)} 마감 · ${p.voters}명 참여`
  return p.my_votes.length ? { text: p.title, sub: `투표 완료 · ${sub}`, action: '결과 보기', main: false } : { text: p.title, sub, action: '투표하기', main: true }
}

// 외부 협업방 — 순수 규칙만 (시험: tests/collab-rules.test.ts · 2026-12-31)

/** 외부인이 고친 이름: 줄바꿈 · 보이지 않는 글자를 빼고 40자까지. 비면 null */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  // deno-lint-ignore no-control-regex
  const s = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s ? [...s].slice(0, 40).join('').trim() : null
}

/** 짧은 시간의 요청 수 (이 서버가 떠 있는 동안만 기억 · DB 를 쓰지 않음 — 자주 부르는 확인용) */
export function memoryLimit(max: number, ms: number, now: () => number = Date.now) {
  const seen = new Map<string, { n: number; since: number }>()
  return (key: string): boolean => {
    const t = now()
    const hit = seen.get(key)
    if (!hit || t - hit.since >= ms) {
      if (seen.size > 5000) for (const [k, v] of seen) if (t - v.since >= ms) seen.delete(k)
      seen.set(key, { n: 1, since: t })
      return true
    }
    return ++hit.n <= max
  }
}

/** 요청한 곳의 주소 (앞단이 새로 적는 값이 먼저 · 없으면 전달 목록의 첫 값) */
export const ipOf = (h: { get(k: string): string | null }): string => (h.get('cf-connecting-ip') || h.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 64) || 'none'

// ── 받기 표: <파일>.<방>.<끝나는 초>.<v|d>.<받는 사람> — 사람은 기기 줄 id(외부인) 또는 s(팀원). 받을 때 그 기기를 다시 확인 ──
export interface Ticket { fileId: string; roomId: string; inline: boolean; link: string | null }
export const ticketBase = (t: Ticket, until: number) => `${t.fileId}.${t.roomId}.${until}.${t.inline ? 'v' : 'd'}.${t.link ?? 's'}`
export function parseTicket(s: string, nowSec: number): { ticket: Ticket; base: string; sig: string } | null {
  const m = s.match(/^([A-Za-z0-9_-]{10,})\.([0-9a-f-]{36})\.(\d{10})\.([vd])\.(s|[0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/)
  if (!m || Number(m[3]) < nowSec) return null
  return { ticket: { fileId: m[1], roomId: m[2], inline: m[4] === 'v', link: m[5] === 's' ? null : m[5] }, base: s.slice(0, -(m[6].length + 1)), sig: m[6] }
}

/** 기기 · 사람 · 방이 지금도 들어올 수 있는지. 'bad' 는 열쇠 자체가 없을 때만 — 화면이 'bad' 일 때만 열쇠를 지움 */
export type Shut = { code: 'revoked' | 'expired' | 'closed'; message: string }
export function shutReason(link: { revoked_at: string | null }, guest: { revoked_at: string | null; expires_at: string }, room: { closed_at: string | null }, now: number): Shut | null {
  if (link.revoked_at) return { code: 'revoked', message: '이 기기는 접속이 해제됐습니다. 담당자에게 문의해 주세요.' }
  if (guest.revoked_at) return { code: 'revoked', message: '접속이 해제됐습니다. 담당자에게 문의해 주세요.' }
  if (Date.parse(guest.expires_at) < now) return { code: 'expired', message: '초대 기간이 끝났습니다. 담당자에게 문의해 주세요.' }
  if (room.closed_at) return { code: 'closed', message: '이 협업방은 닫혔습니다.' }
  return null
}

export interface Member { id: string; name: string; org: string | null; side: 'team' | 'guest'; last_seen: string | null }
export interface ReadMark { id: string; name: string; side: 'team' | 'guest'; upto: number }
interface GuestRow { id: string; name: string; org: string | null; last_seen_at: string | null; read_upto: number | string; revoked_at?: string | null }
interface StaffRow { user_id: string; upto: number | string; at: string }
/** 함께 보는 사람 · 읽은 곳. 팀원은 이 방을 연 사람만, 이름 · 회사만 (메일 · 전화 · 다른 방은 넣지 않음) */
export function roomPeople(guests: GuestRow[], staff: StaffRow[], names: Map<string, string>, company: string): { members: Member[]; reads: ReadMark[] } {
  const g = guests.filter(x => !x.revoked_at)
  const s = staff.filter(x => names.has(x.user_id))
  return {
    members: [
      ...s.map(x => ({ id: x.user_id, name: names.get(x.user_id)!, org: company, side: 'team' as const, last_seen: x.at })),
      ...g.map(x => ({ id: x.id, name: x.name, org: x.org, side: 'guest' as const, last_seen: x.last_seen_at })),
    ],
    reads: [
      ...s.map(x => ({ id: x.user_id, name: names.get(x.user_id)!, side: 'team' as const, upto: Number(x.upto) || 0 })),
      ...g.map(x => ({ id: x.id, name: x.name, side: 'guest' as const, upto: Number(x.read_upto) || 0 })),
    ],
  }
}

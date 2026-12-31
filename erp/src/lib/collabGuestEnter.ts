// 외부 협업방 — 외부인이 들어오기 전 · 화면 규칙 (2026-12-31 · 화면 없이 시험: tests/collab-guest.test.ts)
//  - 카카오톡 · 네이버 · 인스타그램처럼 앱 안에서 뜨는 브라우저는 앱을 지우거나 비우면 접속 정보가 사라짐 → 크롬 · 사파리로 여는 길을 먼저 보임
import type { CollabMessage } from './types'
import type { GuestMember, GuestPeople, GuestRead } from './collabGuest'

export interface InApp { app: string; os: 'android' | 'ios' | 'other' }
const APPS: [RegExp, string][] = [[/KAKAOTALK/i, '카카오톡'], [/NAVER\(|NAVER /i, '네이버'], [/Instagram/i, '인스타그램'], [/FBAN|FBAV|FB_IAB/i, '페이스북'], [/\bLine\//i, '라인'], [/DaumApps|DaumDevice/i, '다음'], [/BAND\//i, '밴드'], [/Slack_SSB|Slackbot|\bSlack\//i, '슬랙']]
export function inAppBrowser(ua: string): InApp | null {
  const hit = APPS.find(([re]) => re.test(ua))
  if (!hit) return null
  return { app: hit[1], os: /Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : 'other' }
}
/** 바깥 브라우저로 여는 주소. 여는 길이 없으면 null (그때는 링크 복사로) */
export function openOutside(b: InApp, url: string): string | null {
  if (!/^https:\/\//.test(url)) return null
  if (b.app === '카카오톡') return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`
  if (b.os === 'android') return `intent://${url.slice(8)}#Intent;scheme=https;package=com.android.chrome;end`
  return null
}

/** 지운 글 반영: 내용은 비우고 자리만 남김 */
export function applyGone(messages: CollabMessage[], gone: readonly number[] | undefined, now = new Date().toISOString()): CollabMessage[] {
  if (!gone?.length) return messages
  const g = new Set(gone)
  return messages.some(m => g.has(m.id) && !m.deleted_at) ? messages.map(m => (g.has(m.id) && !m.deleted_at ? { ...m, body: '', files: [], deleted_at: now } : m)) : messages
}
/** 새로 받은 글 더하기: 번호로 한 번만 · 번호 순서 */
export function addMessages(have: CollabMessage[], more: readonly CollabMessage[]): CollabMessage[] {
  const ids = new Set(have.map(m => m.id))
  const add = more.filter(m => !ids.has(m.id))
  return add.length ? [...have, ...add].sort((a, b) => a.id - b.id) : have
}
export const mergePeople = (a: GuestPeople | undefined, b: GuestPeople): GuestPeople => ({ u: { ...a?.u, ...b.u }, g: { ...a?.g, ...b.g } })

export const ONLINE_MS = 60_000
/** 지금 접속 중인 사람 (나는 뺌 · 팀원 먼저) */
export function onlineNow(members: readonly GuestMember[] | undefined, meId: string, now = Date.now()): GuestMember[] {
  return (members ?? []).filter(m => m.id !== meId && !!m.last_seen && now - Date.parse(m.last_seen) <= ONLINE_MS).sort((a, b) => (a.side === b.side ? 0 : a.side === 'team' ? -1 : 1))
}
/** '박 실장 외 2명' */
export const namesLine = (list: readonly { name: string }[]) => (list.length ? (list.length > 2 ? `${list[0].name} 외 ${list.length - 1}명` : list.map(m => m.name).join(', ')) : '')

/** 내 글 가운데 상대(팀원)가 읽은 가장 새 글 — 그 글 아래에만 '읽음' */
export function readUnder(messages: readonly CollabMessage[], meId: string, reads: readonly GuestRead[] | undefined): number {
  const top = Math.max(0, ...(reads ?? []).filter(r => r.side === 'team').map(r => r.upto))
  // 팀원이 답했으면 그 앞의 글은 읽은 것
  const replied = Math.max(0, ...messages.filter(m => !m.guest_id).map(m => m.id))
  let hit = 0
  for (const m of messages) if (m.guest_id === meId && !m.deleted_at && m.id <= Math.max(top, replied)) hit = m.id
  return hit
}

/** 다음 확인까지: 대화를 보고 있으면 3초 (3분 조용하면 8초 · 15분이면 20초), 다른 칸을 보고 있으면 8초 */
export function pollGap(chatShown: boolean, quietMs: number): number {
  if (quietMs > 15 * 60_000) return 20_000
  return chatShown && quietMs < 3 * 60_000 ? 3_000 : 8_000
}
/** 연결이 안 될 때는 천천히: 3초 → 6 → 12 → 24 → 30초 */
export const retryGap = (fails: number) => Math.min(30_000, 3_000 * 2 ** Math.max(0, fails - 1))

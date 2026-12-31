// 채팅 찾기 종류 거르기 — 전체 · 파일 · 사진 · 링크 · 나를 부른 것.
// 화면을 열 때 이미 불러온 글만 나눔(서버를 따로 부르지 않음 · 저장 없음).

import { hasWebLink } from './linkPattern.ts'

export type SearchKind = 'all' | 'file' | 'photo' | 'link' | 'mention'

export const SEARCH_KINDS: [SearchKind, string][] = [
  ['all', '전체'],
  ['file', '파일'],
  ['photo', '사진'],
  ['link', '링크'],
  ['mention', '나를 부른 것'],
]

/** 이 파일이 쓰는 칸만 (ChatMessage 가 그대로 들어감) */
export interface SearchMessage {
  id: number
  user_id: string | null
  content: string
  created_at: string
  parent_id?: number | null
  pending?: boolean
  attachment?: { name: string; type: string; card?: unknown } | null
}

const IMAGE_EXT = /\.(?:jpe?g|png|gif|webp|heic|heif|bmp|avif)$/i
const fileOf = (m: SearchMessage) => (m.attachment && !m.attachment.card && m.attachment.name ? m.attachment : null)

export function isPhoto(m: SearchMessage): boolean {
  const f = fileOf(m)
  if (!f) return false
  return (f.type ?? '').startsWith('image/') || (!f.type && IMAGE_EXT.test(f.name))
}

/** 사진이 아닌 첨부 (카드 메시지는 파일이 아님) */
export function isFile(m: SearchMessage): boolean {
  return !!fileOf(m) && !isPhoto(m)
}

/** 채팅이 누를 수 있는 링크로 바꾸는 것과 같은 규칙(lib/linkPattern.ts) — 메일 주소 · 파일 이름(report.pdf) · 숫자(1.5)는 뺌 */
export function hasLink(m: SearchMessage): boolean {
  return hasWebLink(m.content)
}

/** '@내 이름' — 이름 사이 빈칸은 무시('@김 하늘'도 맞음) · 내가 쓴 글은 뺌 */
export function mentionsMe(m: SearchMessage, myName: string | null | undefined, myId?: string | null): boolean {
  const name = (myName ?? '').replace(/\s+/g, '')
  if (!name) return false
  if (myId && m.user_id === myId) return false
  return (m.content ?? '').replace(/\s+/g, '').includes(`@${name}`)
}

export function messageKinds(m: SearchMessage, myName?: string | null, myId?: string | null): SearchKind[] {
  const out: SearchKind[] = ['all']
  if (isFile(m)) out.push('file')
  if (isPhoto(m)) out.push('photo')
  if (hasLink(m)) out.push('link')
  if (mentionsMe(m, myName, myId)) out.push('mention')
  return out
}

/** 찾는 말: 빈칸으로 나눈 낱말이 글 · 파일 이름 · 쓴 사람 이름에 모두 들어 있어야 함 (대소문자 무시) */
export function matchesText(m: SearchMessage, q: string, author = ''): boolean {
  const words = q.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = `${m.content ?? ''}\n${fileOf(m)?.name ?? ''}\n${author}`.normalize('NFC').toLowerCase()
  return words.every(w => hay.includes(w))
}

export interface SearchOptions {
  myName?: string | null
  myId?: string | null
  nameOf?: (id: string | null) => string
}

/** 찾는 말에 맞는 글 (최근 것이 위 · 보내는 중인 글은 뺌) */
export function textMatches<T extends SearchMessage>(messages: T[], q: string, o: SearchOptions = {}): T[] {
  return messages
    .filter(m => !m.pending && m.id > 0 && matchesText(m, q, o.nameOf ? o.nameOf(m.user_id) : ''))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id))
}

export function filterKind<T extends SearchMessage>(list: T[], kind: SearchKind, o: SearchOptions = {}): T[] {
  return kind === 'all' ? list : list.filter(m => messageKinds(m, o.myName, o.myId).includes(kind))
}

/** 칩에 붙일 숫자 — 찾는 말에 맞는 글 가운데 종류별 */
export function kindCounts(list: SearchMessage[], o: SearchOptions = {}): Record<SearchKind, number> {
  const out: Record<SearchKind, number> = { all: 0, file: 0, photo: 0, link: 0, mention: 0 }
  for (const m of list) for (const k of messageKinds(m, o.myName, o.myId)) out[k]++
  return out
}

/** 찾는 말도 없고 '전체'면 보여 줄 것이 없음(방 전체를 다시 늘어놓지 않음) */
export function searchIdle(q: string, kind: SearchKind): boolean {
  return !q.trim() && kind === 'all'
}

/** 결과 한 줄에 보일 글: 찾는 말 둘레만 잘라 한 줄로 */
export function snippet(m: SearchMessage, q: string, max = 90): string {
  const text = (m.content ?? '').replace(/\s+/g, ' ').trim()
  const file = fileOf(m)?.name ?? ''
  const base = text || file
  if (base.length <= max) return base
  const w = q.toLowerCase().split(/\s+/).filter(Boolean)[0]
  const at = w ? base.toLowerCase().indexOf(w) : -1
  if (at <= max - 20) return `${base.slice(0, max - 1)}…`
  const from = Math.max(0, at - 20)
  const cut = base.slice(from, from + max - 2)
  return `…${cut}${from + max - 2 < base.length ? '…' : ''}`
}

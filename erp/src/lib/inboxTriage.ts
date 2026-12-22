/**
 * 활동 받은함 (2026-12-22 · 그룹웨어 리서치 3차: Linear Inbox · Slack Activity)
 * 채팅 › 활동에 모이는 알림을 '나를 부른 것 · 결재 · 할 일'로 나누고, 자판으로 훑는 규칙.
 * 새 표 없음 — 알림(notifications) 그대로. 화면을 열 때 계산만 하고, 누르기 전에는 아무것도 쓰지 않는다.
 */
import { dueHint, titleOf } from './msgTask.ts'

export type InboxClass = 'mention' | 'approval' | 'task'
export type InboxFilter = 'all' | InboxClass

export interface InboxItem {
  id: number
  kind: string
  title: string
  body: string | null
  link: string | null
  read_at: string | null
  /** 알림이 온 때 — 본문의 '내일'을 이 날 기준으로 읽음 */
  created_at?: string | null
}

/** 칩 순서 · 이름 */
export const INBOX_FILTERS: [InboxFilter, string][] = [
  ['all', '전체'],
  ['mention', '나를 부른 것'],
  ['approval', '결재'],
  ['task', '할 일'],
]

/** 알림 종류 → 받은함 묶음 (받은함에 안 넣는 종류는 null) */
export function inboxClass(kind: string): InboxClass | null {
  if (kind === '멘션') return 'mention'
  if (kind === '승인') return 'approval'
  if (kind === '할 일' || kind === '알람') return 'task'
  return null
}

export const inInbox = (n: Pick<InboxItem, 'kind'>) => inboxClass(n.kind) !== null

export function filterInbox<T extends Pick<InboxItem, 'kind'>>(list: T[], filter: InboxFilter): T[] {
  return list.filter(n => {
    const c = inboxClass(n.kind)
    return c !== null && (filter === 'all' || c === filter)
  })
}

/** 칩에 붙는 숫자 = 안 읽은 것 */
export function inboxCounts(list: Pick<InboxItem, 'kind' | 'read_at'>[]): Record<InboxFilter, number> {
  const out: Record<InboxFilter, number> = { all: 0, mention: 0, approval: 0, task: 0 }
  for (const n of list) {
    const c = inboxClass(n.kind)
    if (!c || n.read_at) continue
    out.all += 1
    out[c] += 1
  }
  return out
}

const queryOf = (link: string | null | undefined, path: string): URLSearchParams | null => {
  if (!link) return null
  const [p, q = ''] = link.split('#')[0].split('?')
  return p === path ? new URLSearchParams(q) : null
}

/** 결재 알림 주소(/approvals?id=…)의 결재 번호 — 예전 알림처럼 번호가 없으면 null */
export function approvalIdOf(link: string | null | undefined): string | null {
  const id = queryOf(link, '/approvals')?.get('id') ?? ''
  return /^[0-9a-zA-Z-]{1,64}$/.test(id) ? id : null
}

/** 채팅 알림 주소(/chat?room=…&thread=…)의 방 · 스레드 */
export function chatRefOf(link: string | null | undefined): { room: string; thread: number | null } | null {
  const q = queryOf(link, '/chat')
  const room = q?.get('room')
  if (!room) return null
  const thread = Number(q?.get('thread'))
  return { room, thread: Number.isInteger(thread) && thread > 0 ? thread : null }
}

export interface InboxTaskPreset {
  title: string
  memo: string
  /** tasks.origin_ref — origin 은 건드리지 않음 */
  ref: string
  due: string | null
  /** 채팅 알림이면 그 방 (프로젝트를 미리 고르는 데 씀) */
  room: string | null
}

/** 그 시각의 한국 날짜(YYYY-MM-DD) — 못 읽으면 null */
export function kstDateOf(iso: string | null | undefined): string | null {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? new Date(t + 9 * 3600_000).toISOString().slice(0, 10) : null
}

/**
 * 알림 → 할 일 창에 미리 채울 값.
 * 채팅(나를 부른 것): 본문(메시지 앞부분)에서 제목 · 기한, 그 밖: 알림 제목 그대로(기한은 비움 — 본문의 'v1.2' 같은 글자를 날짜로 읽지 않음).
 * 기한의 '오늘 · 내일'은 알림이 온 날(한국 날짜) 기준 — 닷새 전 '내일까지'가 오늘의 내일이 되지 않게. 온 때를 모르면 today.
 * 출처: 스레드가 있으면 'chat:<스레드 첫 글 번호>' · 없으면 'notif:<알림 번호>'
 */
export function taskPreset(n: InboxItem, today: string): InboxTaskPreset {
  const chat = inboxClass(n.kind) === 'mention' ? chatRefOf(n.link) : null
  const body = (n.body ?? '').trim()
  if (chat) {
    const title = titleOf(body) || titleOf(n.title)
    return {
      title,
      memo: `채팅에서: ${body || n.title}`.slice(0, 520),
      ref: chat.thread ? `chat:${chat.thread}` : `notif:${n.id}`,
      due: dueHint(body, kstDateOf(n.created_at) ?? today),
      room: chat.room,
    }
  }
  // '승인 요청 · 제목' · '할 일 배정 · 제목' 같은 머리말은 떼고 제목만
  const bare = n.title.includes(' · ') ? n.title.slice(n.title.indexOf(' · ') + 3).trim() : n.title.trim()
  const title = bare || n.title.trim()
  return {
    title: title.length > 60 ? `${title.slice(0, 59)}…` : title,
    memo: [`알림에서: ${n.title}`, body].filter(Boolean).join('\n').slice(0, 520),
    ref: `notif:${n.id}`,
    due: null,
    room: null,
  }
}

// ---------- 자판 ----------
export type InboxAction = 'open' | 'read' | 'task'

export interface InboxKey {
  key: string
  /** 한글 자판이면 key 가 'ㅓ' 이므로 자판 자리(code)로 봄 */
  code?: string
  ctrl?: boolean
  meta?: boolean
  alt?: boolean
  shift?: boolean
  /** 한글 조합 중 */
  composing?: boolean
  /** 입력 칸에서 누른 것 */
  typing?: boolean
}

export type InboxMove = { kind: 'move'; delta: 1 | -1 } | { kind: 'act'; action: InboxAction } | null

/** 누른 키 → 뜻 (입력 중 · 다른 키와 함께 · 조합 중이면 null) */
export function keyIntent(e: InboxKey): InboxMove {
  if (e.typing || e.composing || e.ctrl || e.meta || e.alt) return null
  if (e.key === 'ArrowDown') return { kind: 'move', delta: 1 }
  if (e.key === 'ArrowUp') return { kind: 'move', delta: -1 }
  if (e.key === 'Enter') return e.shift ? null : { kind: 'act', action: 'open' }
  if (e.shift) return null
  const letter = e.code && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : ''
  if (letter === 'j') return { kind: 'move', delta: 1 }
  if (letter === 'k') return { kind: 'move', delta: -1 }
  if (letter === 'e') return { kind: 'act', action: 'read' }
  if (letter === 't') return { kind: 'act', action: 'task' }
  return null
}

export interface InboxCursor {
  /** 지금 줄 (목록이 비면 -1) */
  index: number
  /** 이번 키로 할 일 */
  action: InboxAction | null
}

/** 목록 길이에 맞춘 자리 (비면 -1 · 넘치면 끝) */
export const clampIndex = (index: number, count: number) => (count <= 0 ? -1 : Math.min(Math.max(index, 0), count - 1))

/** 줄 이동 · 실행 — 끝에서 더 누르면 그 자리(돌아가지 않음) */
export function inboxReduce(index: number, count: number, e: InboxKey): InboxCursor {
  const at = clampIndex(index, count)
  const intent = keyIntent(e)
  if (!intent || count <= 0) return { index: at, action: null }
  if (intent.kind === 'move') return { index: clampIndex(at + intent.delta, count), action: null }
  return { index: at, action: intent.action }
}

/** 'G' 를 누른 뒤 이동 키(G T 등)를 기다리는 시간 — Shortcuts 와 같음 */
export const GO_WAIT_MS = 1200

/**
 * 'G' 바로 다음 키를 받은함이 양보할지 — 이동 글자(G T · G C …)일 때만.
 * 그 밖의 키(G 다음 J 등)는 받은함이 그대로 받는다.
 */
export function yieldsToGo(sinceG: number, letter: string, goLetters: readonly string[]): boolean {
  return sinceG >= 0 && sinceG < GO_WAIT_MS && goLetters.includes(letter)
}

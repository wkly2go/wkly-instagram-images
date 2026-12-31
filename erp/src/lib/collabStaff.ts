// 외부 협업방 — 팀원 화면이 같이 쓰는 규칙 (2026-12-31): 외부인 상태 글 · 접속 중 · 읽음 · 보낼 안내 글. 화면 없이 시험할 수 있게 순수 함수만
import type { CollabApi } from './collabApi'
import { projectBrand, type CollabGuest, type CollabLink, type CollabMessage, type CollabRoom, type Project } from './types.ts'

const COMPANY = { AR: '아트리어디자인스튜디오', TW: '더위클리컴퍼니', RS: '더위클리컴퍼니' } as const
const kst = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString()
/** '12.30' (한국 날짜) */
export const monthDay = (iso: string) => kst(iso).slice(5, 10).replace('-', '.')

/** 60초 안에 화면을 연 외부인 = 접속 중 */
export const ONLINE_MS = 60_000
export const guestOnline = (g: Pick<CollabGuest, 'last_seen_at' | 'revoked_at'>, now = Date.now()) => !g.revoked_at && !!g.last_seen_at && now - Date.parse(g.last_seen_at) <= ONLINE_MS

/** 새 방의 처음 이름 — 외부인에게 보이므로 프로젝트 이름(내부 이름)을 넣지 않음 */
export const NEW_ROOM_TITLE = '함께 보는 방'

/** 대화를 보는 동안 '보고 있음'을 되풀이해 알리는 간격 (글이 없어도). DB 는 20초 안에 알린 사람의 휴대폰을 울리지 않음 — push_on_notification 과 함께 고칠 것 */
export const READ_BEAT = 12_000
type Eyes = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>
/** 화면이 보이는 동안만 run 을 바로 한 번 + every 마다 + 화면으로 돌아올 때. 멈추는 함수를 돌려줌 */
export function whileWatching(run: () => void, every: number, doc: Eyes = document): () => void {
  const go = () => { if (!doc.hidden) run() }
  go()
  const t = setInterval(go, every)
  doc.addEventListener('visibilitychange', go)
  return () => { clearInterval(t); doc.removeEventListener('visibilitychange', go) }
}
/** 실시간 연결이 끊긴 사이 놓친 것을 따라잡을 때: 화면으로 돌아옴 · 창을 고름 · 인터넷이 다시 됨 (겹치면 1초에 한 번) */
export function onReturn(run: () => void, doc: Eyes = document, win: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  let last = 0
  const go = () => { if (doc.hidden || Date.now() - last < 1000) return; last = Date.now(); run() }
  doc.addEventListener('visibilitychange', go)
  win.addEventListener('focus', go)
  win.addEventListener('online', go)
  return () => { doc.removeEventListener('visibilitychange', go); win.removeEventListener('focus', go); win.removeEventListener('online', go) }
}
/** 새 글 수 (자리가 좁아 99 까지) */
export const countLabel = (n: number) => (n > 99 ? '99+' : String(n))

export interface GuestState {
  label: string
  tone: 'off' | 'on' | 'wait'
  /** 이대로는 못 들어옴 → '새 링크'를 먼저 보여 줌 */
  needLink: boolean
}
/** 외부인 한 사람의 상태. links 를 못 받았으면(null) 기간은 말하지 않음 */
export function guestState(g: CollabGuest, links: CollabLink[] | null, now = Date.now()): GuestState {
  if (g.revoked_at) return { label: '해제됨', tone: 'off', needLink: false }
  if (Date.parse(g.expires_at) < now) return { label: `접속 기간 끝 ${monthDay(g.expires_at)}`, tone: 'off', needLink: true }
  const mine = (links ?? []).filter(l => l.guest_id === g.id)
  const joined = mine.map(l => l.redeemed_at).filter((x): x is string => !!x).sort()[0]
  if (joined) return { label: `들어옴 ${monthDay(joined)}`, tone: 'on', needLink: false }
  if (g.last_seen_at) return { label: `최근 접속 ${monthDay(g.last_seen_at)}`, tone: 'on', needLink: false }
  if (!links) return { label: '아직 안 들어옴', tone: 'wait', needLink: false }
  const until = mine.filter(l => l.pending && !l.revoked_at).map(l => l.invite_expires_at).sort((a, b) => Date.parse(b) - Date.parse(a))[0]
  if (!until) return { label: '열 수 있는 링크 없음', tone: 'wait', needLink: true }
  if (Date.parse(until) < now) return { label: '링크 기간 지남', tone: 'wait', needLink: true }
  return { label: `아직 안 들어옴 · ${monthDay(until)}까지`, tone: 'wait', needLink: false }
}

/** 팀원 글 가운데 외부인이 읽은 가장 새 글과 읽은 사람 — 그 글 아래에만 '읽음'을 보임 */
export function readMark(msgs: readonly CollabMessage[], guests: readonly CollabGuest[]): { id: number; names: string[] } | null {
  const live = guests.filter(g => !g.revoked_at)
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]
    if (m.guest_id || m.deleted_at) continue
    const names = live.filter(g => g.read_upto >= m.id).map(g => g.name)
    if (names.length) return { id: m.id, names }
  }
  return null
}

/** 외부인에게 보이는 회사 이름: 방에 정한 이름 → 프로젝트 구분 */
export const collabCompany = (room: Pick<CollabRoom, 'company'> | null, project: Pick<Project, 'code' | 'division'>) => room?.company?.trim() || COMPANY[projectBrand(project)]

/** '나예시 과장' → '나예시 과장님' (이미 님으로 끝나면 그대로) */
export const withNim = (name: string) => (/님$/.test(name.trim()) ? name.trim() : `${name.trim()}님`)

/** 카카오톡 · 메일에 붙여 넣을 안내 글 (인트라넷이 보내지 않음) */
export function inviteText(p: { guest: string; company: string; from: string; room: string; board?: string; url: string }): string {
  const what = p.board ? `‘${p.board}’ 위클리 보드를 함께 보고 바로 대화하실 수 있습니다.` : `‘${p.room}’에서 대화 · 자료 · 일정을 함께 보실 수 있습니다.`
  return [
    `안녕하세요, ${p.company} ${p.from}입니다.`,
    `${withNim(p.guest)}, 아래 링크로 들어오시면 ${what} 로그인은 필요 없습니다.`,
    '',
    p.url,
    '',
    '이 링크는 받으신 분만 쓰실 수 있습니다. 처음 여신 뒤 3일 안에 기기 한 대를 더 연결하실 수 있습니다.',
  ].join('\n')
}

/** 새 링크. 접속 기간이 끝난 사람은 링크만 새로 만들어도 못 들어오니 30일 늘림 */
export async function freshLink(api: Pick<CollabApi, 'relinkCollabGuest' | 'updateCollabGuest'>, g: CollabGuest, now = Date.now()): Promise<{ token: string; extended: boolean }> {
  const extended = Date.parse(g.expires_at) < now
  if (extended) await api.updateCollabGuest(g.id, { expires_at: new Date(now + 30 * 86400e3).toISOString() })
  return { token: await api.relinkCollabGuest(g.id), extended }
}

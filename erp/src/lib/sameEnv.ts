// 어느 PC 에서나 같은 화면 (2027-01-02 · DB 함수 my_prefs · 20270102090000_my_prefs.sql)
//  화면들은 지금처럼 이 브라우저에 기억하고, 여기서 아래 이름만 계정의 것과 맞춤 → 화면마다 저장 코드를 따로 고치지 않아도 됨.
//  PC 한 대를 여럿이 쓰면 사람이 바뀔 때 그 사람 것으로 갈아 끼움 (앞 사람 것이 섞이지 않게 · OWNER)
//  새 화면 설정을 PC 끼리 같게 하려면 KEYS 에 이름 한 줄. 넣지 않는 것: 칸 폭처럼 모니터마다 다른 값 · 소리 · 알림 · 로그인 · 임시 글 · 휴대폰 전용 · 금액이 달라 보이는 것(부가세 보기).
export const BOARD_KEYS = ['wkly-board-slides', 'wkly-board-left', 'wkly-board-tools', 'wkly-board-map2', 'wkly-board-map-size', 'wkly-board-nav-shown', 'wkly-board-outside', 'wkly-board-design', 'wkly-board-palette'] as const
export const KEYS: readonly string[] = [...BOARD_KEYS,
  'wkly-side-groups-open', 'wkly-side-rail', 'wkly-card-shut', 'wkly-right-pshut', 'wkly-right-tab', 'wkly-topbar-hide', 'wkly-font-size-v2',
  'wkly-home-tasks-more', 'wkly-home-sent-more', 'wkly-cal-mine', 'wkly-proj-layout', 'wkly-company', 'wkly-company-view', 'wkly-explorer-view', 'wkly-people-sort', 'wkly-vendor-sort',
  'wkly-chat-pins', 'wkly-chat-folded', 'wkly-chat-unread-only', 'wkly-design-plan-layout', 'wkly-design-job-closed', 'wkly-design-wide', 'wkly-studio-wide']
type Map_ = Record<string, string>
/** 이보다 긴 값은 이 PC 에만 둠 (DB 함수와 같은 값) */
export const MAX = 16000
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** 이 브라우저(local) · 지난번에 맞춘 것(base) · 계정(server) → 이 브라우저에 쓸 것과 계정에 올릴 것. 없는 것은 '' (지우기도 옮김)
 *  여기서 바꾼 것(local ≠ base)은 올리고, 나머지는 계정 것을 따름. 처음 쓰는 PC(base 없음)는 계정 것이 먼저, 계정에 없는 것만 올림 */
export function reconcile(local: Map_, base: Map_ | null, server: Map_, keys: readonly string[] = KEYS): { apply: Map_; push: Map_ } {
  const apply: Map_ = {}, push: Map_ = {}
  for (const k of keys) {
    const l = local[k] ?? '', s = server[k] ?? ''
    if (l === s || l.length > MAX) continue
    if (base ? l !== (base[k] ?? '') : server[k] === undefined) push[k] = l
    else apply[k] = s
  }
  return { apply, push }
}

const OWNER = 'wkly-env-owner'
const baseKey = (user: string) => `wkly-env-base:${user}`
const readLocal = (st: Store): Map_ => { const o: Map_ = {}; for (const k of KEYS) { const v = st.getItem(k); if (v !== null) o[k] = v } return o }
const write = (st: Store, m: Map_) => { for (const [k, v] of Object.entries(m)) { if (v) st.setItem(k, v); else st.removeItem(k) } }
const readBase = (st: Store, user: string): Map_ | null => { try { return JSON.parse(st.getItem(baseKey(user)) ?? 'null') as Map_ | null } catch { return null } }

/** 앞에 다른 사람이 쓰던 PC 면 그 사람 모양을 치우고 이 사람이 마지막에 쓰던 모양으로 (주인이 안 적힌 PC 는 처음 맞추는 사람 것으로 봄) */
export function takeOver(st: Store, user: string) {
  const was = st.getItem(OWNER)
  if (was === user) return
  if (was) { for (const k of KEYS) st.removeItem(k); const base = readBase(st, user) ?? {}; st.setItem(baseKey(user), JSON.stringify(base)); write(st, base) }
  st.setItem(OWNER, user)
}
/** 한 번 맞춤 → 이 PC 에서 바뀐 것 */
export async function syncOnce(st: Store, user: string, prefs: (put?: Map_) => Promise<Map_>): Promise<Map_> {
  const server = await prefs()
  if (st.getItem(OWNER) !== user) return {}
  // 받는 동안 화면에서 바꾼 것까지 보고 맞춤
  const base = readBase(st, user), { apply, push } = reconcile(readLocal(st), base, server)
  if (Object.keys(push).length) await prefs(push)
  if (st.getItem(OWNER) !== user) return {}
  write(st, apply)
  st.setItem(baseKey(user), JSON.stringify({ ...base, ...server, ...push }))
  return apply
}
/** 아직 안 올린 것이 있는지 (서버에 묻지 않고) */
export function pending(st: Store, user: string): boolean {
  const base = readBase(st, user)
  return st.getItem(OWNER) === user && !!base && Object.keys(reconcile(readLocal(st), base, base).push).length > 0
}

let who = '', ask: ((put?: Map_) => Promise<Map_>) | null = null
let running: Promise<Map_> | null = null, pulled = 0, touched = false
let begun: () => void
const started = new Promise<void>(r => { begun = r })
/** 못 맞춰도 이 PC 에서는 그대로 씀 */
const step = (): Promise<Map_> => running ??= syncOnce(localStorage, who, ask!).then(a => { pulled = Date.now(); return a }, () => ({})).finally(() => { running = null })

/** 로그인 뒤 한 번: 계정의 설정을 받아 맞추고, 그 뒤 바뀌는 것을 올림 → 화면을 다시 그려야 하면 true.
 *  그사이 사람이 이미 누르거나 쓰기 시작했으면 다시 그리지 않음 (쓰던 글 · 연 보드를 닫지 않게 · 다음에 열 때 보임) */
export async function startSameEnv(user: string, prefs: (put?: Map_) => Promise<Map_>): Promise<boolean> {
  // 휴대폰 · 태블릿은 화면 모양이 달라 섞지 않음
  if (who === user || window.matchMedia('(pointer: coarse)').matches) return false
  const fresh = !who
  if (running) await running
  who = user; ask = prefs; touched = false
  const before = readLocal(localStorage)
  takeOver(localStorage, user)
  if (fresh) {
    for (const t of ['pointerdown', 'keydown'] as const) window.addEventListener(t, () => { touched = true }, true)
    window.setInterval(() => { if (document.visibilityState === 'visible' && pending(localStorage, who)) void step() }, 3000)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' ? pending(localStorage, who) : Date.now() - pulled > 10_000) void step() })
  }
  const first = step()
  begun()
  await first
  const now = readLocal(localStorage), moved = KEYS.filter(k => now[k] !== before[k])
  if (!moved.length || touched) return false
  // 이 둘은 화면을 불러올 때 한 번만 읽음 → 새로 엶
  if (moved.includes('wkly-font-size-v2') || moved.includes('wkly-company')) { window.location.reload(); return false }
  return true
}
/** 보드를 열기 전에 계정의 것을 받음 (1.5초까지 · 늦으면 그냥 엶) */
export const envReady = (): Promise<unknown> => Promise.race([
  started.then(() => running ?? (Date.now() - pulled > 5_000 ? step() : null)),
  new Promise(r => setTimeout(r, window.matchMedia('(pointer: coarse)').matches ? 0 : 1500)),
])

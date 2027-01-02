// 어느 PC 에서나 같은 화면 (2027-01-02 · DB 함수 my_prefs · 20270102090000_my_prefs.sql)
//  화면들은 지금처럼 이 브라우저에 기억하고, 여기서 아래 이름만 계정의 것과 맞춤 → 화면마다 저장 코드를 따로 고치지 않아도 됨.
//  새 화면 설정을 PC 끼리 같게 하려면 KEYS 에 이름 한 줄. 넣지 않는 것: 칸 폭처럼 모니터마다 다른 값 · 소리 · 알림 · 로그인 · 임시 글 · 휴대폰 전용.
export const BOARD_KEYS = ['wkly-board-slides', 'wkly-board-left', 'wkly-board-tools', 'wkly-board-map2', 'wkly-board-map-size', 'wkly-board-nav-shown', 'wkly-board-outside', 'wkly-board-design', 'wkly-board-palette'] as const
export const KEYS: readonly string[] = [...BOARD_KEYS,
  'wkly-side-groups-open', 'wkly-side-rail', 'wkly-card-shut', 'wkly-right-pshut', 'wkly-right-tab', 'wkly-topbar-hide', 'wkly-font-size-v2',
  'wkly-home-tasks-more', 'wkly-home-sent-more', 'wkly-cal-mine', 'wkly-proj-layout', 'wkly-company', 'wkly-company-view', 'wkly-explorer-view', 'wkly-people-sort', 'wkly-vendor-sort', 'wkly-vat-mode', 'wkly-acct-view',
  'wkly-chat-pins', 'wkly-chat-folded', 'wkly-chat-unread-only', 'wkly-design-plan-layout', 'wkly-design-job-closed', 'wkly-design-wide', 'wkly-studio-wide']
type Map_ = Record<string, string>
const MAX = 4000

/** 이 브라우저(local) · 지난번에 맞춘 것(base) · 계정(server) → 이 브라우저에 쓸 것과 계정에 올릴 것.
 *  여기서 바꾼 것(local ≠ base)은 올리고, 나머지는 계정 것을 따름. 처음 쓰는 PC(base 없음)는 계정 것이 먼저, 계정에 없는 것만 올림 */
export function reconcile(local: Map_, base: Map_ | null, server: Map_, keys: readonly string[] = KEYS): { apply: Map_; push: Map_ } {
  const apply: Map_ = {}, push: Map_ = {}
  for (const k of keys) {
    const l = local[k], s = server[k]
    const mine = l !== undefined && l.length <= MAX && (base ? l !== base[k] : s === undefined)
    if (mine) { if (l !== s) push[k] = l } else if (s !== undefined && s !== l) apply[k] = s
  }
  return { apply, push }
}

const baseKey = (user: string) => `wkly-env-base:${user}`
const readLocal = (): Map_ => { const o: Map_ = {}; for (const k of KEYS) { const v = localStorage.getItem(k); if (v !== null) o[k] = v } return o }
/** 휴대폰 · 태블릿은 화면 모양이 달라 섞지 않음 */
const isPc = () => window.innerWidth >= 1001 && !window.matchMedia('(pointer: coarse)').matches

let first: Promise<boolean> | null = null
let begun: (p: Promise<boolean>) => void
/** 첫 맞추기 — 보드 화면이 시작보다 먼저 물어도 기다리게 */
const firstDone = new Promise<boolean>(r => { begun = r })
let who = ''
/** 로그인 뒤 한 번: 계정의 설정을 받아 맞추고, 그 뒤 바뀌는 것을 올림 → 처음 쓰는 PC 에서 달라진 것이 있었으면 true */
export function startSameEnv(user: string, prefs: (put?: Map_) => Promise<Map_>): Promise<boolean> {
  if (first && who === user) return first
  who = user
  let busy = false, pulled = 0
  const step = async (pull: boolean): Promise<Map_> => {
    if (busy || who !== user || !isPc()) return {}
    const raw = localStorage.getItem(baseKey(user)), base = raw ? JSON.parse(raw) as Map_ : null
    const local = readLocal()
    if (!pull && base && !KEYS.some(k => local[k] !== undefined && local[k] !== base[k] && local[k].length <= MAX)) return {}
    busy = true
    try {
      let server = await prefs()
      pulled = Date.now()
      // 받는 동안 화면에서 바꾼 것까지 보고 맞춤
      const { apply, push } = reconcile(readLocal(), base, server)
      if (Object.keys(push).length) server = await prefs(push)
      for (const [k, v] of Object.entries(apply)) localStorage.setItem(k, v)
      const now = readLocal(), next: Map_ = {}
      for (const k of KEYS) { const v = push[k] ?? apply[k] ?? (now[k] === server[k] ? now[k] : base?.[k]); if (v !== undefined) next[k] = v }
      localStorage.setItem(baseKey(user), JSON.stringify(next))
      return base ? {} : apply
    } finally { busy = false }
  }
  const quiet = (pull: boolean) => { step(pull).catch(() => undefined) } // 못 맞춰도 이 PC 에서는 그대로 씀
  window.setInterval(() => { if (document.visibilityState === 'visible') quiet(false) }, 3000)
  document.addEventListener('visibilitychange', () => quiet(document.visibilityState === 'visible' && Date.now() - pulled > 10_000))
  first = step(true).then(a => Object.keys(a).length > 0, () => false)
  begun(first)
  return first
}
/** 보드를 열기 전에 첫 맞추기를 기다림 (1.5초까지 · 늦으면 그냥 엶) */
export const envReady = (): Promise<unknown> => Promise.race([firstDone, new Promise(r => setTimeout(r, 1500))])

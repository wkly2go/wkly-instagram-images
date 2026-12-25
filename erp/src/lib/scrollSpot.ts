/**
 * 화면마다 보던 자리 (대표 2026-12-25 '인트라넷 스크롤 문제있는것 점검하고 수정해')
 *  - 새 화면 · 탭 · 상세는 늘 맨 위에서 열고, 뒤로 가기 · 상세 닫기는 보던 자리로 돌아감
 *  - PC 는 가운데 칸(#wkly-main)이, 휴대폰 · 아이패드는 문서가 스크롤하므로 둘 다 맞춤
 *  - 이 창이 열려 있는 동안만 기억 (새로고침하면 처음부터)
 */
const DETAIL = ['id', 'pid', 'room', 'task']
const SCREEN = ['view', 'tab']
const spots = new Map<string, number>()
let next = 0
let turns = 0
/** 돌아갈 자리가 있는 이동마다 바뀌는 번호 — 넓은 화면에서 상세를 닫을 때처럼 화면 이름이 그대로여도 자리를 맞추게 */
export const spotTurn = () => turns

const parts = (to: string) => new URL(to, 'http://x')
/** 같은 화면에서 상세만 닫는 이동인가 */
export function closing(from: string, to: string): boolean {
  const a = parts(from), b = parts(to)
  return a.pathname === b.pathname && DETAIL.some(k => a.searchParams.get(k) && !b.searchParams.get(k)) && !DETAIL.some(k => b.searchParams.get(k))
}
const opening = (from: string, to: string) => closing(to, from)
/** 이 값이 바뀌면 '다른 화면' — 좁은 화면은 상세가 화면을 통째로 바꾸므로 상세 번호도 봄. 검색 · 거르기는 보지 않음 */
export function screenKey(path: string, q: URLSearchParams, wide: boolean): string {
  return [path, ...SCREEN.map(k => q.get(k) ?? ''), ...(wide ? [] : DETAIL.map(k => q.get(k) ?? ''))].join('|')
}

/** 떠나는 화면의 자리를 적고, 갈 화면의 자리를 정함 */
export function leaveFor(from: string, to: string, back: boolean) {
  if (from === to) return
  const now = Math.max(document.getElementById('wkly-main')?.scrollTop ?? 0, window.scrollY || 0)
  spots.set(from, now)
  // 목록에서 상세를 열 때의 자리 (검수함처럼 돌아오는 주소가 조금 달라도 찾게)
  if (opening(from, to)) spots.set(`list:${parts(from).pathname}`, now)
  if (spots.size > 100) spots.delete(spots.keys().next().value as string)
  next = closing(from, to) ? spots.get(to) ?? spots.get(`list:${parts(to).pathname}`) ?? 0 : back ? spots.get(to) ?? 0 : 0
  if (next) turns++
}

/** 정한 자리로 옮김. 목록이 늦게 뜨면 1초까지 다시 맞추고, 사람이 움직이면 바로 그만둠 */
export function applySpot(main: HTMLElement | null): () => void {
  const to = next
  next = 0
  const put = () => { main?.scrollTo?.({ top: to }); if (!navigator.userAgent.includes('jsdom')) window.scrollTo(0, to) }
  put()
  if (!to) return () => undefined
  const until = Date.now() + 1000
  const timer = window.setInterval(() => { put(); if (Date.now() > until) stop() }, 60)
  const kinds = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  const stop = () => { window.clearInterval(timer); kinds.forEach(k => window.removeEventListener(k, stop, true)) }
  kinds.forEach(k => window.addEventListener(k, stop, { capture: true, passive: true }))
  return stop
}

/** 화면을 옮긴 뒤 PageDown · 스페이스가 본문을 넘기게 초점을 본문으로 (입력 중이거나 창이 떠 있으면 그대로) */
export function focusMain(main: HTMLElement | null) {
  const a = document.activeElement
  if (!main || a?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], .ast-panel')) return
  main.dataset.quiet = '1'
  main.focus({ preventScroll: true })
  main.addEventListener('blur', () => { delete main.dataset.quiet }, { once: true })
}

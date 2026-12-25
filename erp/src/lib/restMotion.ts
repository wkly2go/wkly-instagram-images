/**
 * 장식 움직임 쉬기 (대표 2026-12-25 '인트라넷이 지금 너무 느려 해결해')
 *  - 비서 단추 테처럼 끝없이 도는 장식은 화면을 초당 60번씩 다시 그려 PC 를 계속 일하게 함
 *  - 창을 숨기거나 다른 프로그램을 쓸 때, 20초 동안 아무것도 누르지 않을 때는 html[data-rest] 를 붙여 멈춤 (paper.css 맨 아래)
 *  - PC 프로그램은 알림 때문에 숨겨도 쉬지 않게(backgroundThrottling: false) 돼 있어 브라우저가 대신 멈춰 주지 않음
 */
export const REST_MS = 20_000

export function startRestMotion() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  let timer = 0
  let last = 0
  const rest = () => { window.clearTimeout(timer); timer = 0; root.dataset.rest = '1' }
  const wake = () => {
    if (document.hidden) return
    const now = Date.now()
    // 마우스가 움직일 때마다 하지 않고 1초에 한 번만
    if (timer && now - last < 1000) return
    last = now
    if (root.dataset.rest) delete root.dataset.rest
    window.clearTimeout(timer)
    timer = window.setTimeout(rest, REST_MS)
  }
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const) window.addEventListener(e, wake, { passive: true, capture: true })
  window.addEventListener('focus', wake)
  window.addEventListener('blur', rest)
  document.addEventListener('visibilitychange', () => (document.hidden ? rest() : wake()))
  wake()
}

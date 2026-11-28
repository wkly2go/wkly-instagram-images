// 아이콘 설명 말풍선 (2026-11-28 대표 '마우스를 올려놓으면 설명이 나오도록 · 모든 아이콘 공통'):
// any button or link that shows an icon gets a quick styled tip from its title or aria-label when the pointer rests on it.
// The native title is moved to data-tip so the browser's slow tooltip does not show twice.

const SELECTOR = 'button, a, [role="button"], label'
const DELAY_MS = 250

/** Text to show for an element, or '' when it has none or is not an icon control. */
export function tipText(el: Element): string {
  if (!el.querySelector('svg')) return ''
  const own = (el.getAttribute('data-tip') || el.getAttribute('title') || el.getAttribute('aria-label') || '').trim()
  return own
}

export function startIconTips(doc: Document = document) {
  if (!doc.defaultView || !('matchMedia' in doc.defaultView)) return
  // touch screens have no hover
  if (doc.defaultView.matchMedia('(hover: none)').matches) return
  const tip = doc.createElement('div')
  tip.className = 'icon-tip'
  tip.setAttribute('role', 'tooltip')
  tip.hidden = true
  doc.body.appendChild(tip)
  let timer = 0
  let current: Element | null = null

  const hide = () => {
    window.clearTimeout(timer)
    tip.hidden = true
    current = null
  }
  const show = (el: Element) => {
    const text = tipText(el)
    if (!text) return
    tip.textContent = text
    tip.hidden = false
    const r = el.getBoundingClientRect()
    const t = tip.getBoundingClientRect()
    const vw = doc.documentElement.clientWidth
    let left = r.left + r.width / 2 - t.width / 2
    left = Math.max(6, Math.min(vw - t.width - 6, left))
    let top = r.bottom + 8
    if (top + t.height > doc.documentElement.clientHeight - 6) top = r.top - t.height - 8
    tip.style.left = `${Math.round(left)}px`
    tip.style.top = `${Math.round(top)}px`
  }

  doc.addEventListener('mouseover', e => {
    const el = (e.target as Element | null)?.closest?.(SELECTOR) ?? null
    if (el === current) return
    hide()
    if (!el) return
    const title = el.getAttribute('title')
    if (title) {
      el.setAttribute('data-tip', title)
      el.removeAttribute('title')
      // keep the accessible name when the title was the only one
      if (!el.getAttribute('aria-label') && !(el.textContent ?? '').trim()) el.setAttribute('aria-label', title)
    }
    if (!tipText(el)) return
    current = el
    timer = window.setTimeout(() => current === el && show(el), DELAY_MS)
  })
  doc.addEventListener('mouseout', e => {
    if (current && !current.contains(e.relatedTarget as Node | null)) hide()
  })
  doc.addEventListener('mousedown', hide, true)
  doc.addEventListener('scroll', hide, true)
  doc.addEventListener('keydown', hide, true)
}

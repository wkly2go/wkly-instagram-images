// 아이콘 설명 말풍선 (2026-11-28 대표 '마우스를 올려놓으면 설명이 나오도록 · 모든 아이콘 공통'):
// any button or link that shows an icon gets a quick styled tip from its title or aria-label when the pointer rests on it.
// The native title is moved to data-tip so the browser's slow tooltip does not show twice.
// 2026-12-18 사용성 점검: 말줄임(…)이나 줄 수 제한으로 잘린 글도 마우스를 올리면 같은 말풍선에 전체 글을 보여 줌
// (잘린 글 27종에 title 이 없어 전체를 볼 길이 없었음 — 하나씩 title 을 다는 대신 공통으로).

const SELECTOR = 'button, a, [role="button"], label'
const DELAY_MS = 250

/** Text to show for an element, or '' when it has none or is not an icon control. */
export function tipText(el: Element): string {
  if (!el.querySelector('svg')) return ''
  const own = (el.getAttribute('data-tip') || el.getAttribute('title') || el.getAttribute('aria-label') || '').trim()
  return own
}

/** 잘린 글의 전체 — 잘리지 않았거나 이미 title 이 있으면 '' */
export function clippedText(m: { textOverflow: string; lineClamp: string; scrollWidth: number; clientWidth: number; scrollHeight: number; clientHeight: number; text: string; titled: boolean }): string {
  if (m.titled) return ''
  const wide = m.textOverflow === 'ellipsis' && m.scrollWidth > m.clientWidth + 1
  const tall = !!m.lineClamp && m.lineClamp !== 'none' && m.scrollHeight > m.clientHeight + 1
  if (!wide && !tall) return ''
  const text = m.text.replace(/\s+/g, ' ').trim()
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

/** 마우스 아래(와 바로 위 세 겹) 중 잘린 글 요소 */
function clippedAt(target: Element | null): { el: Element; text: string } | null {
  for (let e = target, i = 0; e && i < 4 && e !== e.ownerDocument.body; e = e.parentElement, i++) {
    if (!(e instanceof HTMLElement)) continue
    const s = getComputedStyle(e)
    const text = clippedText({
      textOverflow: s.textOverflow,
      lineClamp: s.webkitLineClamp,
      scrollWidth: e.scrollWidth,
      clientWidth: e.clientWidth,
      scrollHeight: e.scrollHeight,
      clientHeight: e.clientHeight,
      text: e.innerText,
      titled: !!e.closest('[title], [data-tip]'),
    })
    if (text) return { el: e, text }
  }
  return null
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
  const show = (el: Element, full?: string) => {
    const text = full ?? tipText(el)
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
    const target = e.target as Element | null
    const control = target?.closest?.(SELECTOR) ?? null
    // 아이콘 단추가 아니면 잘린 글인지 봄
    const clip = control && control.querySelector('svg') ? null : clippedAt(target)
    if (clip) {
      if (clip.el === current) return
      hide()
      current = clip.el
      timer = window.setTimeout(() => current === clip.el && show(clip.el, clip.text), DELAY_MS * 2)
      return
    }
    const el = control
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

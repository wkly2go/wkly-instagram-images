// 빠른 창 = 휴대폰 화면 (2026-11-28 대표 '빠른 창은 핸드폰 버전과 동일하게').
// The phone layout is written for touch screens (`@media (pointer: coarse)`), which a PC window with a mouse never matches.
// In the quick window we copy every touch-screen rule into one extra style sheet without the touch condition,
// so the window shows exactly what a phone shows. Width conditions are kept.

export function phoneCondition(cond: string): string | null {
  if (!/pointer\s*:\s*coarse/i.test(cond)) return null
  const rest = cond
    .split(/\band\b/i)
    .map(p => p.trim())
    .filter(p => p && !/pointer\s*:\s*coarse/i.test(p))
  return rest.join(' and ')
}

function collect(rules: CSSRuleList, out: string[]) {
  for (const r of Array.from(rules)) {
    if (r instanceof CSSMediaRule) {
      const c = phoneCondition(r.conditionText ?? r.media.mediaText)
      if (c === null) continue
      const inner = Array.from(r.cssRules).map(x => x.cssText).join('\n')
      out.push(c ? `@media ${c} {\n${inner}\n}` : inner)
    }
  }
}

export function startAsPhone(doc: Document = document) {
  const style = doc.createElement('style')
  style.id = 'as-phone'
  let timer = 0
  const build = () => {
    const out: string[] = []
    for (const sheet of Array.from(doc.styleSheets)) {
      if (sheet.ownerNode === style) continue
      try {
        collect(sheet.cssRules, out)
      } catch {
        /* other-origin sheets (fonts) cannot be read */
      }
    }
    style.textContent = out.join('\n')
    doc.head.appendChild(style) // keep it last so it wins like the original rules did
  }
  build()
  doc.documentElement.classList.add('as-phone')
  // screens loaded later bring their own style sheets
  new MutationObserver(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(build, 120)
  }).observe(doc.head, { childList: true })
}

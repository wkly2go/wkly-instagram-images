// 긴 프로젝트 화면에서 칸으로 바로 가기 (2026-12-25 스크롤 점검) — PC · 아이패드는 고정 머리 안 한 줄, 휴대폰은 이름 + 고르기 한 줄
import { useEffect, useRef } from 'react'
import './ProjectJump.css'

const PLACES: [string, string][] = [
  ['자료', '.sdocs'], ['위클리 보드', '.sdocs + .section'], ['할 일', '.proj-top3'], ['재무', '.fin-viz'], ['협력업체', '.fin-viz + .section'],
  ['현장', '.proj-site'], ['드라이브', '.drive-drop'], ['대화', '.ptalk'], ['외부 협업방', '.cl'],
]

export function jumpTo(from: HTMLElement | null, selector: string) {
  const root = from?.closest<HTMLElement>('.proj-detail'), el = root?.querySelector<HTMLElement>(`:scope > ${selector}`)
  if (!root || !el) return
  // 위에 붙어 있는 것(위쪽 바 · 프로젝트 머리 · 휴대폰 줄) 바로 아래에 오게
  let top = 8
  for (const s of root.querySelectorAll<HTMLElement>(':scope > .proj-sticky, :scope > .pj-phone')) {
    const c = getComputedStyle(s)
    if (c.position === 'sticky' && s.offsetHeight) top += s.offsetHeight + Math.max(0, parseFloat(c.top) || 0)
  }
  el.style.scrollMarginTop = `${top}px`
  el.scrollIntoView({ block: 'start' })
}

export function ProjectJump() {
  const ref = useRef<HTMLElement>(null)
  // 고정 머리의 높이 — 아래 긴 표의 칸 이름이 그 밑에 붙게 (scroll.css --ph)
  useEffect(() => {
    const head = ref.current?.closest<HTMLElement>('.proj-sticky'), root = head?.parentElement
    if (!head || !root || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => root.style.setProperty('--ph', `${head.offsetHeight}px`))
    watch.observe(head)
    return () => watch.disconnect()
  }, [])
  return <nav ref={ref} className="pj-row" aria-label="이 화면에서 바로 가기">
    {PLACES.map(([label, sel]) => <button key={sel} type="button" onClick={() => jumpTo(ref.current, sel)}>{label}</button>)}
  </nav>
}

export function ProjectJumpPhone({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLSelectElement>(null)
  // 직접 넘긴 뒤에도 같은 칸을 다시 고를 수 있게
  useEffect(() => { if (pick.current) pick.current.value = '' })
  return <div ref={ref} className="pj-phone">
    <b>{name}</b>
    <select ref={pick} className="select" aria-label="이 화면에서 바로 가기" defaultValue="" onChange={e => { const to = e.target.value; e.target.value = ''; jumpTo(ref.current, to) }}>
      <option value="" disabled>바로 가기</option>
      {PLACES.map(([label, sel]) => <option key={sel} value={sel}>{label}</option>)}
    </select>
  </div>
}

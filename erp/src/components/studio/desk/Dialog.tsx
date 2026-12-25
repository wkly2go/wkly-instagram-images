import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** 편집 화면 위에 뜨는 큰 창 */
export function Dialog({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const at = useRef<HTMLDivElement>(null), shut = useRef(onClose)
  shut.current = onClose
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null
    at.current?.focus()
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.ask-scrim')) { e.stopPropagation(); shut.current() } }
    document.addEventListener('keydown', on, true)
    return () => { document.removeEventListener('keydown', on, true); was?.focus?.({ preventScroll: true }) }
  }, [])
  return createPortal(<div className="scrim dk-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><div ref={at} className="dk-dialog" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>{children}</div></div>, document.body)
}

// 칸의 폭이 넉넉한지. 창 폭이 아니라 그 칸이 실제로 쓰는 폭으로 (오른쪽 일정 칸을 열고 닫아도 맞게)
import { useLayoutEffect, useRef, useState } from 'react'

export function useWide<T extends HTMLElement>(min: number) {
  const ref = useRef<T>(null), [wide, setWide] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => setWide(el.clientWidth >= min)
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [min])
  return { ref, wide }
}

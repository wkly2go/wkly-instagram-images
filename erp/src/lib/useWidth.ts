import { useEffect, useRef, useState } from 'react'

/** 그래프 칸 폭 재기 (차트 · 장부 통계 · 광고 그래프 공용). 처음 값 · 가장 작은 폭 · 내림 여부는 화면마다 다르다 */
export function useWidth<T extends HTMLElement>(initial: number, min: number, floor = false) {
  const ref = useRef<T>(null)
  const [w, setW] = useState(initial)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, (floor ? Math.floor : Math.round)(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [min, floor])
  return [ref, w] as const
}

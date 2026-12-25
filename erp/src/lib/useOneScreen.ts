// 넓은 창에서는 본문을 화면 높이에 맞춰 스크롤 없이 한 화면에 (2026-12-25 대표 '한화면에서 모두 볼 수 있게 만들어')
import { useLayoutEffect, useRef, useState } from 'react'

const MIN_W = 1040, MIN_H = 460

/** 붙인 칸의 높이(px). 창이 좁거나 낮으면 null 이고 예전처럼 위아래로 펼침 */
export function useOneScreen<T extends HTMLElement>() {
  const ref = useRef<T>(null), [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current, main = el?.closest<HTMLElement>('.main')
    if (!el || !main || typeof ResizeObserver === 'undefined') return
    const fit = () => {
      // 화면이 나타나는 움직임 중에 재도 같은 값이 나오게 놓인 자리(offset)로 잼
      let pad = 2, top = 0
      for (let e = el.parentElement; e; e = e === main ? null : e.parentElement) pad += parseFloat(getComputedStyle(e).paddingBottom) || 0
      for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop
      for (let e: HTMLElement | null = main; e; e = e.offsetParent as HTMLElement | null) top -= e.offsetTop
      const h = Math.floor(main.clientHeight - top - pad)
      // 본문이 스스로 스크롤하는 화면에서만 (휴대폰처럼 창 전체가 움직이면 높이를 정하지 않음)
      setHeight(el.clientWidth >= MIN_W && h >= MIN_H && getComputedStyle(main).overflowY !== 'visible' ? h : null)
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(main); watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return { ref, height }
}

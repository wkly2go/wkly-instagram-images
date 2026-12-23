import { useEffect, useRef, useState } from 'react'
import type { SeriesKey, StudioDoc } from '../../lib/studio/model'
import { loadArt, paint, type Pictures } from '../../lib/studio/pictures'

/** 한 장 미리보기. 글을 치는 동안에는 wait(1/1000초)만큼 모아 그림 */
export function PageCanvas({ series, doc, pics, page, width, wait = 0, label, onPoint }: { series: SeriesKey; doc: StudioDoc; pics: Pictures; page: number; width: number; wait?: number; label: string; /** 누른 자리 (그림 안 0~1) */ onPoint?: (x: number, y: number) => void }) {
  const at = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    const t = window.setTimeout(() => {
      loadArt(doc).then(() => {
        const c = at.current
        if (!live || !c) return
        const full = paint(series, doc, pics, page, true)
        c.width = width
        c.height = Math.round(width * full.height / full.width)
        const x = c.getContext('2d')!
        x.imageSmoothingQuality = 'high'
        x.drawImage(full, 0, 0, c.width, c.height)
        setError(false)
      }).catch((e: unknown) => { console.error(e); if (live) setError(true) })
    }, wait)
    return () => { live = false; window.clearTimeout(t) }
  }, [series, doc, pics, page, width, wait])
  return error ? <span className="st-miss" role="img" aria-label={label}>미리보기를 그리지 못했습니다.</span> : <canvas ref={at} role="img" aria-label={label} width={width} height={Math.round(width * 4 / 3)} className={onPoint ? 'point' : undefined}
    onClick={onPoint && (e => { const r = e.currentTarget.getBoundingClientRect(); onPoint((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) })} />
}

// PDF 첫 장 그림 (회사 자료실 포트폴리오 카드) — 첫 장에 필요한 조각만 받는다
import { useEffect, useRef, useState } from 'react'
import { PdfPage, usePdf } from './PdfPages'

export default function PdfCover({ url, size }: { url: string; size: number }) {
  const { pdf } = usePdf(url, size)
  const box = useRef<HTMLSpanElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => { setW(box.current?.clientWidth ?? 0) }, [])
  return <span className="pdf-cover" ref={box}>{pdf && <PdfPage pdf={pdf} n={1} width={w} />}</span>
}

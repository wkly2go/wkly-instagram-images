// PDF 를 화면 안에서 아래로 내려 보기 (2026-12-27 · 회사 자료실 · 공유 링크)
//  - 필요한 조각만 받아 큰 파일도 첫 장이 바로 보이고, 휴대폰 브라우저(PDF 틀을 못 여는 곳)에서도 같은 화면으로 보인다
//  - 화면 가까이 있는 장만 그리고 멀어지면 지운다(150장짜리도 메모리를 넘지 않게)
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import './PdfPages.css'

const CHUNK = 262_144
/** 받을 때마다 새로 묻는 머리말 (드라이브 열쇠는 한 시간이면 바뀌므로 · 2026-12-31) */
export type PdfAuth = () => Promise<Record<string, string>>
/** 주소와 파일 크기로 PDF 열기. 받지 못하면 onFail */
export async function openPdf(url: string, size: number, onFail: () => void, auth?: PdfAuth): Promise<PDFDocumentLoadingTask> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as typeof import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  const common = { cMapUrl: '/pdf-cmaps/', cMapPacked: true, isEvalSupported: false }
  if (!(size > 0)) return pdfjs.getDocument({ url, ...common })
  const get = async (begin: number, end: number): Promise<Uint8Array> => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(url, { headers: { ...(await auth?.()), Range: `bytes=${begin}-${end - 1}` }, referrerPolicy: 'no-referrer' })
        if (!r.ok) throw new Error(String(r.status))
        const b = new Uint8Array(await r.arrayBuffer())
        return r.status === 206 ? b : b.slice(begin, end)
      } catch (e) { if (i >= 2) throw e; await new Promise(f => setTimeout(f, 600 * (i + 1))) }
    }
  }
  const range = new pdfjs.PDFDataRangeTransport(size, await get(0, Math.min(CHUNK, size)))
  range.requestDataRange = (begin, end) => { get(begin, end).then(b => range.onDataRange(begin, b), onFail) }
  return pdfjs.getDocument({ range, length: size, rangeChunkSize: CHUNK, disableAutoFetch: true, disableStream: true, ...common })
}

export function usePdf(url: string | null, size: number, auth?: PdfAuth) {
  const key = useRef(auth)
  key.current = auth
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!url) return
    let task: PDFDocumentLoadingTask | null = null, alive = true
    const fail = () => { if (alive) setFailed(true) }
    setPdf(null); setFailed(false)
    void openPdf(url, size, fail, key.current).then(t => { task = t; if (!alive) { t.promise.catch(() => undefined); void t.destroy(); return } return t.promise.then(d => { if (alive) setPdf(d) }) }).catch(fail)
    return () => { alive = false; void task?.destroy() }
  }, [url, size])
  return { pdf, failed }
}

/** PDF 안의 링크를 누를 수 있게 (2026-12-27 '움직이는 버전 보기' 버튼) — https 주소만, 늘 새 탭으로 */
async function pageLinks(p: PDFPageProxy): Promise<HTMLAnchorElement[]> {
  const vp = p.getViewport({ scale: 1 }), out: HTMLAnchorElement[] = []
  for (const a of await p.getAnnotations({ intent: 'display' }) as { subtype?: string; url?: string; rect?: number[]; contentsObj?: { str?: string } }[]) {
    if (a.subtype !== 'Link' || !a.rect || !/^https:\/\//.test(a.url ?? '')) continue
    const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect), el = document.createElement('a')
    el.href = a.url!; el.target = '_blank'; el.rel = 'noopener noreferrer'; el.className = 'pdfp-link'
    el.setAttribute('aria-label', a.contentsObj?.str || '링크 열기'); el.title = a.contentsObj?.str || '링크 열기'
    Object.assign(el.style, { left: `${Math.min(x1, x2) / vp.width * 100}%`, top: `${Math.min(y1, y2) / vp.height * 100}%`, width: `${Math.abs(x2 - x1) / vp.width * 100}%`, height: `${Math.abs(y2 - y1) / vp.height * 100}%` })
    out.push(el)
  }
  return out
}

/** 한 장. near 일 때만 그린다. links 면 PDF 안의 링크도 누를 수 있게 (카드 표지처럼 단추 안에 넣을 때는 끔) */
export function PdfPage({ pdf, n, width, near = true, links = false, onRatio, onDrawn }: { pdf: PDFDocumentProxy; n: number; width: number; near?: boolean; links?: boolean; onRatio?: (n: number, r: number) => void; onDrawn?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!near || width < 20) return
    let stop = false, job: { cancel(): void } | null = null
    const canvas = document.createElement('canvas')
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `${n}장`)
    void pdf.getPage(n).then(async p => {
      if (stop) return
      const one = p.getViewport({ scale: 1 })
      onRatio?.(n, one.height / one.width)
      const vp = p.getViewport({ scale: (width / one.width) * Math.min(2, window.devicePixelRatio || 1) })
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height)
      const r = p.render({ canvasContext: canvas.getContext('2d')!, viewport: vp })
      job = r
      await r.promise
      const over = links ? await pageLinks(p).catch(() => []) : []
      if (!stop) { box.current?.replaceChildren(canvas, ...over); onDrawn?.() }
    }).catch(() => undefined)
    return () => { stop = true; job?.cancel() }
  }, [pdf, n, width, near, links, onRatio, onDrawn])
  useEffect(() => { if (!near) box.current?.replaceChildren() }, [near])
  return <div className="pdfp-canvas" ref={box} />
}

/** flow: 따로 스크롤하는 칸을 만들지 않고 화면 흐름 안에 모든 쪽을 이어 보임 (대표 확인 화면 · 2026-12-31) — onReady 는 첫 쪽이 실제로 그려진 뒤 한 번 */
export default function PdfPages({ url, size, onDownload, flow = false, auth, onReady, onFail, onPage }: { url: string; size: number; onDownload?: () => void; flow?: boolean; auth?: PdfAuth; onReady?: () => void; onFail?: () => void; onPage?: (n: number, total: number) => void }) {
  const { pdf, failed } = usePdf(url, size, auth)
  const stage = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState({ w: 0, h: 0 })
  const [ratio, setRatio] = useState<Record<number, number>>({})
  const [at, setAt] = useState(1)
  const [typed, setTyped] = useState<string | null>(null)
  const setR = useRef((n: number, r: number) => setRatio(p => (p[n] === r ? p : { ...p, [n]: r }))).current
  const cb = useRef({ onReady, onFail, onPage })
  cb.current = { onReady, onFail, onPage }
  const ready = useRef(false)
  const drawn = useRef(() => { if (!ready.current) { ready.current = true; cb.current.onReady?.() } }).current
  useEffect(() => { if (failed) cb.current.onFail?.() }, [failed])
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: flow ? window.innerHeight : el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [flow])
  const total = pdf?.numPages ?? 0, base = ratio[1] ?? 0.5625
  const ratioOf = (n: number) => ratio[n] ?? base
  // 가로 문서는 한 장이 화면 안에 다 들어오게, 세로 문서는 읽기 좋은 폭으로
  const widthOf = (n: number) => { const r = ratioOf(n), w = area.w - (area.w > 700 ? 40 : 0); return Math.max(0, Math.floor(r < 1 && area.w > 700 ? Math.min(w, (area.h - 24) / r) : Math.min(w, r < 1 ? w : 1000))) }
  const shown = area.w ? Math.ceil(area.h / Math.max(60, widthOf(at) * ratioOf(at))) : 1
  const go = (n: number) => { const k = Math.min(total, Math.max(1, n)); stage.current?.querySelector(`[data-n="${k}"]`)?.scrollIntoView({ block: 'start' }); setAt(k) }
  const onScroll = () => {
    const el = stage.current
    if (!el) return
    const list = el.querySelectorAll<HTMLElement>('.pdfp-page')
    // 휴대폰에서는 가로 장이 여러 장 보이니 맨 위에 보이는 장을 지금 장으로
    const mid = flow ? window.innerHeight * 0.45 : el.scrollTop + Math.min(el.clientHeight / 2, (list[0]?.offsetHeight ?? 0) * 0.6)
    const topOf = (p: HTMLElement) => (flow ? p.getBoundingClientRect().top : p.offsetTop)
    let lo = 0, hi = list.length - 1
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (topOf(list[m]) <= mid) lo = m; else hi = m - 1 }
    setAt(lo + 1)
  }
  // 흐름 안에 있을 때는 어느 칸이 스크롤하든(PC 옆 칸 · 휴대폰 화면 전체) 지금 쪽을 따라감
  const scrolled = useRef(onScroll)
  scrolled.current = onScroll
  useEffect(() => {
    if (!flow) return
    const f = () => scrolled.current()
    window.addEventListener('scroll', f, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', f, { capture: true })
  }, [flow])
  useEffect(() => { if (total) cb.current.onPage?.(at, total) }, [at, total])
  useEffect(() => {
    if (flow) return
    const key = (e: KeyboardEvent) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? '')) return
      const d = ['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0
      if (!d || !total || (e.key === ' ' && (e.target as HTMLElement | null)?.tagName === 'BUTTON')) return
      e.preventDefault(); go(at + d)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const submit = () => { const n = Number(typed); if (typed && Number.isFinite(n)) go(Math.round(n)); setTyped(null) }
  return (
    <div className={`pdfp${flow ? ' flow' : ''}`}>
      <div className="pdfp-stage" ref={stage} onScroll={flow ? undefined : onScroll} tabIndex={flow ? undefined : 0} aria-label="자료 내용">
        {failed ? (
          <div className="pdfp-msg"><b>자료를 불러오지 못했습니다.</b><span>인터넷 연결을 확인하고 다시 열어 주세요.</span>{onDownload && <button type="button" className="btn btn-sm" onClick={onDownload}>내려받아 보기</button>}</div>
        ) : !pdf ? <div className="pdfp-msg" role="status">자료를 불러오고 있습니다.</div>
          : Array.from({ length: total }, (_, i) => i + 1).map(n => (
            <div key={n} data-n={n} className="pdfp-page" style={{ width: widthOf(n), height: Math.round(widthOf(n) * ratioOf(n)) }}>
              <PdfPage pdf={pdf} n={n} width={widthOf(n)} near={n >= at - 2 && n <= at + shown + 1} links onRatio={setR} onDrawn={drawn} />
            </div>
          ))}
      </div>
      {total > 0 && !flow && (
        <div className="pdfp-nav">
          <button type="button" aria-label="이전 장" title="이전 장" disabled={at <= 1} onClick={() => go(at - 1)}><ChevronUp size={18} /></button>
          <label><input inputMode="numeric" aria-label="장 번호" value={typed ?? String(at)} onFocus={e => { setTyped(String(at)); e.target.select() }} onChange={e => setTyped(e.target.value.replace(/\D/g, '').slice(0, 4))} onBlur={submit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /> / {total}</label>
          <button type="button" aria-label="다음 장" title="다음 장" disabled={at >= total} onClick={() => go(at + 1)}><ChevronDown size={18} /></button>
        </div>
      )}
    </div>
  )
}

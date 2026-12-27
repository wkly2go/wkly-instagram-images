// PDF → 화이트보드 슬라이드 (2026-12-10 대표 'pdf 자료를 넣어서 슬라이드형태로 제작 가능하도록')
// 쪽마다 슬라이드(프레임) 한 장 + 그 쪽 그림을 바탕으로 깔아 둠(잠금) — 그 위에 글 · 도형 · 메모를 얹어 고쳐 씀.
// 이 브라우저 안에서만 읽음(서버로 안 보냄) · pdf.js 는 불러올 때만. 배치 계산은 순수 함수 (시험 tests/pdf-import.test.ts).

import type { FigmaContent, FlatEl } from './figmaToBoard.ts'

const PDF_MAX_PAGES = 40
/** 슬라이드 폭(px) — 보드 기본 슬라이드(1920×1080)와 같은 폭 */
const PDF_SLIDE_W = 1920

interface PdfPageImage { w: number; h: number; mime: string; data: string }
interface PdfImportResult extends FigmaContent { pages: number; total: number }

/** 쪽 그림 → 슬라이드 배치. 한 줄 5장 · 간격 120 · 쪽 비율 그대로(폭 1920) */
export function pdfToContent(pages: PdfPageImage[], names: (i: number) => string, opts: { width?: number; gap?: number; row?: number } = {}): FigmaContent {
  const W = opts.width ?? PDF_SLIDE_W, gap = opts.gap ?? 120, row = opts.row ?? 5
  const heights = pages.map(p => Math.max(1, Math.round(W * (p.h / Math.max(1, p.w)))))
  const frames: FigmaContent['frames'] = []
  const images: FigmaContent['images'] = {}
  let y = 0
  for (let start = 0; start < pages.length; start += row) {
    const rowH = Math.max(...heights.slice(start, start + row))
    for (let i = start; i < Math.min(pages.length, start + row); i++) {
      const x = (i - start) * (W + gap), h = heights[i]
      const fid = `pdf-p${i + 1}`, iid = `pdf-img${i + 1}`
      images[iid] = { mime: pages[i].mime, data: pages[i].data }
      const els: FlatEl[] = [
        { id: iid, kind: 'raster', x, y, w: W, h, frame: fid, locked: true },
        { id: fid, kind: 'frame', x, y, w: W, h, name: names(i) },
      ]
      frames.push({ id: fid, els, truncated: false })
    }
    y += rowH + gap
  }
  return { frames, images, skipped: 0 }
}

/** 쪽을 그릴 배율: 긴 변이 2400px 쯤이 되게 (선명함 · 용량 사이) */
export function renderScale(w: number, h: number, longSide = 2400) {
  return Math.max(0.5, Math.min(4, longSide / Math.max(1, w, h)))
}

/** PDF 파일 → 쪽 그림(JPEG). 슬라이드 · 현장 도면이 같이 씀 */
export async function readPdfPages(file: Blob, opts: { longSide?: number; max?: number; onPage?: (n: number, total: number) => void } = {}): Promise<{ pages: PdfPageImage[]; total: number }> {
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  }
  const data = new Uint8Array(await file.arrayBuffer())
  const open = (password?: string) => pdfjs.getDocument({ data: data.slice(0), password, cMapUrl: '/pdf-cmaps/', cMapPacked: true, isEvalSupported: false }).promise
  let doc
  try { doc = await open() } catch (e) {
    if ((e as { name?: string })?.name !== 'PasswordException') throw new Error('PDF 를 열지 못했습니다. 파일이 깨졌는지 확인해 주세요.')
    const pw = window.prompt('비밀번호가 걸린 PDF 입니다. 비밀번호를 넣어 주세요 (저장하지 않습니다).')
    if (!pw) throw new Error('비밀번호가 걸린 PDF 라 불러오지 않았습니다.')
    try { doc = await open(pw) } catch { throw new Error('PDF 비밀번호가 맞지 않습니다.') }
  }
  const total = doc.numPages
  const count = Math.min(total, opts.max ?? PDF_MAX_PAGES)
  const pages: PdfPageImage[] = []
  for (let p = 1; p <= count; p++) {
    opts.onPage?.(p, count)
    const page = await doc.getPage(p)
    const base = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: renderScale(base.width, base.height, opts.longSide) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('이 브라우저에서 PDF 를 그릴 수 없습니다.')
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport: vp } as never).promise
    const url = canvas.toDataURL('image/jpeg', 0.86)
    pages.push({ w: base.width, h: base.height, mime: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) })
    canvas.width = canvas.height = 0
    page.cleanup()
  }
  await doc.destroy()
  return { pages, total }
}

/** PDF 파일 → 쪽 그림 → 슬라이드 내용 */
export async function readPdfFile(file: Blob, names: (i: number) => string, onPage?: (n: number, total: number) => void): Promise<PdfImportResult> {
  const { pages, total } = await readPdfPages(file, { onPage })
  return { ...pdfToContent(pages, names), pages: pages.length, total }
}

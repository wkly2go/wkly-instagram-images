// 스캔 PDF · 사진 글자 인식 (2026-12-04 대표 '스캔 pdf 도 읽게 만들어')
//  - 무료 · 이 컴퓨터(브라우저) 안에서 돌림(tesseract.js) — 파일을 밖으로 보내지 않음. 인식 도구 · 한글 자료는 처음 쓸 때만 내려받음
//  - PDF 는 쪽마다 그림으로 그린 뒤 인식 (최대 12쪽 · 쪽마다 10~20초)
import { wordsToLines, type OcrWord } from './ocrLines'

const MAX_PAGES = 12
type Canvas = HTMLCanvasElement

async function pdfPages(data: ArrayBuffer): Promise<Canvas[]> {
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), cMapUrl: '/pdf-cmaps/', cMapPacked: true, isEvalSupported: false }).promise
  const out: Canvas[] = []
  for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
    const page = await doc.getPage(p)
    const base = page.getViewport({ scale: 1 })
    // 긴 변 2,400px 쯤 (A4 약 200dpi) — 작은 숫자까지 읽히는 크기
    const viewport = page.getViewport({ scale: Math.min(3, 2400 / Math.max(base.width, base.height)) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('그림을 그릴 수 없습니다.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    out.push(canvas)
    page.cleanup()
  }
  await doc.destroy()
  return out
}

async function imagePage(file: File): Promise<Canvas> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(2, Math.max(1, 2400 / Math.max(bmp.width, bmp.height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return canvas
}

/**
 * 인식 전 손질: 회색으로 바꾸고 표 테두리 선을 지움 (완전 흑백으로 자르면 오히려 덜 읽힘 · 실측 2026-12-04) — 선이 남으면 칸 안의 짧은 글자(단위 · 수량)를 놓치고 선을 글자로 읽음
 *  - 밝기 기준은 쪽 전체 평균에서 잡음(종이 색 · 그림자에 맞춤)
 *  - 가로 · 세로로 길게(글자 높이의 몇 배) 이어진 검은 점은 선으로 보고 지움
 */
export function cleanForOcr(canvas: Canvas, minRun = Math.round(Math.max(canvas.width, canvas.height) / 28)): Canvas {
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const { width: w, height: h } = canvas
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const gray = new Uint8Array(w * h)
  let sum = 0
  for (let i = 0, j = 0; i < d.length; i += 4, j++) sum += gray[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000
  const cut = Math.min(200, (sum / gray.length) * 0.72)
  const ink = new Uint8Array(w * h)
  for (let j = 0; j < gray.length; j++) ink[j] = gray[j] < cut ? 1 : 0
  const erase = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    let run = 0
    for (let x = 0; x <= w; x++) {
      if (x < w && ink[y * w + x]) run++
      else {
        if (run >= minRun) for (let k = x - run; k < x; k++) erase[y * w + k] = 1
        run = 0
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let run = 0
    for (let y = 0; y <= h; y++) {
      if (y < h && ink[y * w + x]) run++
      else {
        if (run >= minRun) for (let k = y - run; k < y; k++) erase[k * w + x] = 1
        run = 0
      }
    }
  }
  for (let j = 0, i = 0; j < gray.length; j++, i += 4) {
    const v = erase[j] ? 255 : gray[j]
    d[i] = d[i + 1] = d[i + 2] = v
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

/** 스캔 PDF 또는 사진 → 줄마다 칸. say 로 진행 상황 한 줄 */
export async function ocrLines(file: File, say?: (msg: string) => void, opts: { psm?: string } = {}): Promise<string[][]> {
  const isPdf = /\.pdf$/i.test(file.name)
  const pages = (isPdf ? await pdfPages(await file.arrayBuffer()) : [await imagePage(file)]).map(c => cleanForOcr(c))
  say?.(`스캔 문서라 글자를 인식합니다 (${pages.length}쪽 · 쪽마다 10~20초).`)
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker(['kor', 'eng'])
  try {
    // 표는 '한 덩어리 글' 방식이 줄을 끝까지 따라가 가장 잘 읽힘 (실측 2026-12-04)
    await worker.setParameters({ tessedit_pageseg_mode: (opts.psm ?? '6') as never, preserve_interword_spaces: '1' })
    const lines: string[][] = []
    for (const page of pages) {
      const { data } = await worker.recognize(page, {}, { blocks: true })
      // 줄 묶기는 인식 도구가 잡은 줄을 그대로 씀 (종이가 살짝 기울어도 한 줄로 따라감)
      for (const b of data.blocks ?? []) for (const para of b.paragraphs) for (const line of para.lines) {
        const words: OcrWord[] = line.words.map(w => ({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y0: line.bbox.y0, y1: line.bbox.y1 }))
        lines.push(...wordsToLines(words))
      }
    }
    return lines
  } finally {
    await worker.terminate()
  }
}

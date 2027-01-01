// 사업계획서 폴더: 자료 잠그기 · 팀원에게 보일 쪽 그림 만들기 (관리자 화면에서만 · 2027-01-02)
import type { Api } from './api'
import { docPath, type CompanyDoc } from './companyRules'
import { isImage, isPdf } from './docShare'
import type { PlanBoxApi } from './planBox'

const WIDTH = 1400
/** 제작실 일정 화면이 읽는 편집안 (lib/studio/newsApi.ts) */
export const NEWS_FILE = 'WKLY-90Days.pdf'
/** 팀원에게 보일 그림을 만드는 원본 — 움직이는 효과 버전은 짝 PDF */
export const sourceOf = (d: CompanyDoc, docs: readonly CompanyDoc[]) => docs.find(x => x.id === d.pdf_doc_id) ?? d
export const canDraw = (d: CompanyDoc) => isPdf(d.file_name, d.mime) || isImage(d.file_name, d.mime)

/** 편집안 PDF 의 제안 일정 글만 따로 남긴다 (원본이 잠겨도 팀원의 일정 화면이 이어지게) */
export async function keepNews(box: PlanBoxApi, url: string, size: number): Promise<void> {
  const { openPdf } = await import('../components/PdfPages')
  const task = await openPdf(url, size, () => void task.destroy())
  try {
    const text = /WKLY_SCHEDULE_V1:[A-Za-z0-9+/=]+/.exec(String(((await (await task.promise).getMetadata()).info as { Keywords?: string }).Keywords ?? ''))?.[0]
    if (text) await box.saveNews(text)
  } finally { await task.destroy() }
}
export async function sealAll(api: Api, box: PlanBoxApi, list: readonly CompanyDoc[]): Promise<void> {
  for (const d of list) {
    if (d.file_name === NEWS_FILE) await keepNews(box, await api.companyDocUrl(d), d.file_size)
    await box.seal(d, docPath(true, d.file_name))
  }
}

const jpg = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다.'))), 'image/jpeg', 0.82))
/** 고른 자료의 쪽 그림을 준비한다. 지금 파일로 만든 것이 있으면 다시 만들지 않는다 */
export async function drawPages(api: Api, box: PlanBoxApi, picked: readonly CompanyDoc[], docs: readonly CompanyDoc[], say: (text: string) => void): Promise<void> {
  const have = await box.pages()
  for (const d of picked) {
    const src = sourceOf(d, docs)
    if (have.some(h => h.doc_id === d.id && h.source_path === src.file_path)) continue
    say(`'${d.title}' 여는 중`)
    const dir = crypto.randomUUID(), url = await api.companyDocUrl(src)
    let n = 1, ratio = 1
    if (isPdf(src.file_name, src.mime)) {
      const { openPdf } = await import('../components/PdfPages')
      const task = await openPdf(url, src.file_size, () => void task.destroy())
      try {
        const pdf = await task.promise
        n = pdf.numPages
        for (let i = 1; i <= n; i++) {
          say(`'${d.title}' ${i} / ${n}쪽 준비 중`)
          const p = await pdf.getPage(i), one = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: WIDTH / one.width }), c = document.createElement('canvas')
          c.width = Math.round(vp.width); c.height = Math.round(vp.height)
          await p.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise
          if (i === 1) ratio = c.height / c.width
          await box.putPage(dir, i, await jpg(c)); c.width = 0; p.cleanup()
        }
      } finally { await task.destroy() }
    } else {
      const pic = await createImageBitmap(await api.companyDocBlob(src)), c = document.createElement('canvas'), k = Math.min(1, WIDTH / pic.width)
      c.width = Math.round(pic.width * k); c.height = Math.round(pic.height * k); c.getContext('2d')!.drawImage(pic, 0, 0, c.width, c.height)
      ratio = c.height / c.width
      await box.putPage(dir, 1, await jpg(c))
    }
    await box.savePages(d.id, src.file_path, { dir, n, ratio })
  }
}

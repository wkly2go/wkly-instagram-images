// 고객용 진행 보고 PDF 그리기 (2026-12-31) — 누를 때만 불러옴 · 라이브러리 없이 캔버스 → imagesToPdf
import { MAX_BYTES } from './mailRules'
import { fieldMediaUrl, fieldThumbMetaUrl, needsThumbView, thumbSized } from './fieldPhotos'
import { imagesToPdf, type PdfImage } from './imagePdf'
import { PAGE, pagesOf, reportFileName, reportLeaks, type ClientReportDoc, type LeakRule } from './clientReport'

const FONT = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
const SCALE = 1.5
const COLOR = { ink: '#2b2e34', sub: '#6d727c', line: '#d5d8dd' }

const canvas = (w: number, h: number) => {
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })
  const g = c.getContext('2d')
  if (!g) throw new Error('이 브라우저에서는 PDF 를 그리지 못합니다.')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  return { c, g }
}
async function jpeg(c: HTMLCanvasElement, q: number): Promise<Blob> {
  const b = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', q))
  // 아이폰은 다 쓴 캔버스를 비워야 메모리가 돌아옴
  c.width = c.height = 0
  if (!b) throw new Error('PDF 를 만들지 못했습니다. 다시 눌러 주세요.')
  return b
}
/** 긴 변 1,200 · 돌려 둔 각도로 다시 그린 사진 (찍은 곳 같은 사진 속 정보는 이때 떨어짐) · 못 여는 형식이면 null */
async function redraw(b: Blob | null, turn: number): Promise<Blob | null> {
  const bmp = b?.size ? await createImageBitmap(b, { imageOrientation: 'from-image' }).catch(() => null) : null
  if (!bmp) return null
  const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), w = bmp.width * k, h = bmp.height * k, side = turn % 180 !== 0
  const { c, g } = canvas(side ? h : w, side ? w : h)
  g.translate(c.width / 2, c.height / 2)
  g.rotate(turn * Math.PI / 180)
  g.drawImage(bmp, -w / 2, -h / 2, w, h)
  bmp.close()
  return jpeg(c, 0.88)
}
const get = (url: string, token?: string) => fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined).then(r => (r.ok ? r : null)).catch(() => null)
export async function driveThumb(id: string, token: string, px: number): Promise<string | null> {
  const j = await (await get(fieldThumbMetaUrl(id), token))?.json().catch(() => null) as { thumbnailLink?: string } | null
  return j?.thumbnailLink ? thumbSized(j.thumbnailLink, px) : null
}
/** 드라이브 사진 한 장: 원본 → 드라이브가 만든 큰 그림(HEIC) → 인트라넷 미리보기 */
export async function drivePhoto(f: { id: string; name: string; mime: string }, token: string | null, turn: number, preview?: string): Promise<Blob | null> {
  const blob = async (url: string | null | undefined, key?: string) => redraw((url && await (await get(url, key))?.blob().catch(() => null)) || null, turn)
  return (token && !needsThumbView(f.mime, f.name) && await blob(fieldMediaUrl(f.id, '').replace(/&access_token=$/, ''), token)) || (token && await blob(await driveThumb(f.id, token, 1600))) || blob(preview)
}

export interface ReportPdf { file: File; pages: Blob[]; /** 받지 못한 사진 */ missed: string[] }
export async function makeReportPdf(r: ClientReportDoc, rules: readonly LeakRule[], day: string, photoOf: (id: string) => Promise<Blob | null>, step: (s: string) => void): Promise<ReportPdf> {
  const bad = reportLeaks(r, rules)
  if (bad.length) throw new Error(`고객에게 보이면 안 되는 글이 있습니다 (${bad.join(' · ')})`)
  // 글꼴은 글자 묶음마다 따로 오므로 쓸 글자를 모두 넘김
  const all = `진행 보고 이번 주 한 일 다음 할 일 현장 사진 0123456789.~/()일월화수목금토 ${r.brand} ${r.name} ${r.done.join(' ')} ${r.next.map(x => `${x.text} ${x.when}`).join(' ')}`
  await Promise.all([400, 600, 700].map(w => document.fonts.load(`${w} 30px 'Pretendard Variable'`, all).catch(() => undefined)))
  const pics = new Map<string, Blob>(), size: Record<string, { w: number; h: number }> = {}
  for (const [i, p] of r.photos.entries()) {
    step(`사진 받는 중 ${i + 1}/${r.photos.length}`)
    const b = await photoOf(p.id).catch(() => null)
    const bmp = b && await createImageBitmap(b).catch(() => null)
    if (!b || !bmp) continue
    pics.set(p.id, b)
    size[p.id] = { w: bmp.width, h: bmp.height }
    bmp.close()
  }
  step('PDF 만드는 중')
  const m = canvas(1, 1).g
  const font = (s: number, w: number) => `${w} ${s}px ${FONT}`
  const plan = pagesOf(r, size, (s, px, w) => { m.font = font(px, w); return m.measureText(s).width })
  const pages: Blob[] = []
  for (const ops of plan) {
    const { c, g } = canvas(PAGE.w * SCALE, PAGE.h * SCALE)
    g.scale(SCALE, SCALE)
    for (const o of ops) {
      if (o.k === 'photo') {
        const bmp = await createImageBitmap(pics.get(o.id)!)
        g.drawImage(bmp, o.x, o.y, o.w, o.h)
        bmp.close()
      } else if (o.k === 'rule') {
        g.fillStyle = COLOR[o.tone]
        g.fillRect(PAGE.m, o.y, PAGE.w - PAGE.m * 2, o.tone === 'ink' ? 2 : 1)
      } else {
        g.fillStyle = COLOR[o.tone]
        g.font = font(o.size, o.weight)
        g.textAlign = o.right ? 'right' : 'left'
        g.fillText(o.text, o.x, o.y)
      }
    }
    pages.push(await jpeg(c, 0.9))
  }
  const images: PdfImage[] = []
  for (const b of pages) images.push({ jpeg: new Uint8Array(await b.arrayBuffer()), width: PAGE.w * SCALE, height: PAGE.h * SCALE })
  const file = new File([imagesToPdf(images, `${r.name} 진행 보고`) as BlobPart], reportFileName(day), { type: 'application/pdf' })
  if (file.size > MAX_BYTES) throw new Error('PDF 가 18MB 를 넘었습니다. 사진을 줄여 주세요.')
  return { file, pages, missed: r.photos.map(p => p.id).filter(id => !pics.has(id)) }
}

/** 체험 모드: 지어낸 현장 그림 (선으로 그린 방) */
export async function demoPhoto(n: number): Promise<Blob> {
  const [w, h] = n % 3 === 2 ? [900, 1200] : [1200, 900]
  const { c, g } = canvas(w, h)
  const x = w * .22, y = h * .2, r = w * .78, b = h * .68
  const face = (fill: string, ...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = '#9a9fa8'; g.lineWidth = 3; g.stroke() }
  face('#f3f4f6', 0, 0, w, 0, r, y, x, y)
  face('#d9dce1', 0, h, w, h, r, b, x, b)
  face('#e6e8ec', 0, 0, x, y, x, b, 0, h)
  face('#e6e8ec', w, 0, r, y, r, b, w, h)
  face('#eff0f2', x, y, r, y, r, b, x, b)
  for (let i = 0; i <= n; i++) face('#c6cad1', x + 40 + i * 70, b - 60 - i * 26, x + 95 + i * 70, b - 60 - i * 26, x + 95 + i * 70, b + 30, x + 40 + i * 70, b + 30)
  g.fillStyle = '#6d727c'
  g.font = font0
  g.fillText(`[시험] 현장 ${n + 1}`, 40, h - 40)
  return jpeg(c, 0.88)
}
const font0 = `600 40px ${FONT}`

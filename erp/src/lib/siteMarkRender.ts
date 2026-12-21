// 치수선 사진 만들기 — 실측 사진 위에 앱과 같은 모양으로 치수 선 · 이름표를 그려 JPEG 로 (2026-12-20 대표 '현장 실측 사진 드라이브 자동 저장 진행해')
//   서버(드라이브 복사 함수)는 사진에 글자를 그릴 수 없어서, 화면(브라우저)이 그림을 만들어 보관함에 두면 서버가 10분 뒤 드라이브 '치수선' 폴더로 복사한다.
//   언제 그리나: ① 사진 실측에서 '저장'을 누른 뒤 ② '사진 실측' 탭을 열 때 그 프로젝트의 밀린 것 ③ PC 에서 인트라넷을 켜 두면 1분 뒤 밀린 것 10장씩(20분에 한 번)
//   크기 규칙은 화면과 같다(lib/siteMarks.ts · 넓은 화면 기준 = 예전의 절반).
import type { Api } from './api.ts'
import { MARK_VIEW_WIDTH, markSizes, markTag } from './siteMarks.ts'
import type { SiteMark } from './types.ts'

/** 만들 그림의 긴 쪽 최대 크기(px) — 드라이브에서 보기에 충분하고 휴대폰 메모리도 견딤 */
export const MARKED_MAX_SIDE = 2400

export interface MarkShape {
  line: { x1: number; y1: number; x2: number; y2: number }
  lineWidth: number
  haloWidth: number
  endRadius: number
  endStroke: number
  tag: { x: number; y: number; width: number; height: number; rx: number; textX: number; textY: number }
  label: string
  fontPx: number
}

/** 그림 크기 — 긴 쪽이 maxSide 를 넘으면 줄임 (비율 그대로) */
export function fitSize(w: number, h: number, maxSide = MARKED_MAX_SIDE) {
  const k = Math.min(1, maxSide / Math.max(w, h, 1))
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
}

/** 치수마다 그릴 모양(픽셀 좌표). 화면의 MarkLayer 와 같은 규칙 — 가로 1000칸 좌표를 그림 폭에 맞춰 늘림 */
export function markShapes(marks: SiteMark[], width: number, height: number): MarkShape[] {
  const size = markSizes(MARK_VIEW_WIDTH) // 넓은 화면 기준(절반 크기)
  const k = width / MARK_VIEW_WIDTH
  const H = height / k // 좌표 칸 단위 세로 길이
  return marks
    .filter(m => [m.x1, m.y1, m.x2, m.y2].every(v => Number.isFinite(v)))
    .map((m, i) => {
      const x1 = m.x1 * MARK_VIEW_WIDTH
      const y1 = m.y1 * H
      const x2 = m.x2 * MARK_VIEW_WIDTH
      const y2 = m.y2 * H
      const label = m.value ? `${m.value}` : `#${i + 1}`
      const t = markTag(label, (x1 + x2) / 2, (y1 + y2) / 2, size)
      return {
        line: { x1: x1 * k, y1: y1 * k, x2: x2 * k, y2: y2 * k },
        lineWidth: size.line * k,
        haloWidth: size.halo * k,
        endRadius: size.endRadius * k,
        endStroke: size.endStroke * k,
        tag: { x: t.x * k, y: t.y * k, width: t.width * k, height: t.height * k, rx: t.rx * k, textX: t.textX * k, textY: t.textY * k },
        label,
        fontPx: size.text * k,
      }
    })
}

/** 화면의 치수 색(styles.css .mk-*) 그대로 — 토큰 값을 읽고, 못 읽으면 같은 기본값 */
function markColors() {
  const css = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null
  const ink = css?.getPropertyValue('--ink-mid').trim() || '#6b7079'
  return { line: ink, end: ink, endStroke: '#333333', tag: '#333333', text: '#ffffff', halo: 'rgba(255,255,255,0.85)' }
}

async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    // decode 가 끝나면 그림은 메모리에 있음
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}

/** 사진 + 치수 → JPEG */
export async function renderMarked(photo: Blob, marks: SiteMark[]): Promise<Blob> {
  const img = await loadImage(photo)
  const { width, height } = fitSize(img.naturalWidth, img.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const g = canvas.getContext('2d')
    if (!g) throw new Error('그림을 그릴 수 없는 브라우저입니다.')
    g.drawImage(img, 0, 0, width, height)
    const c = markColors()
    g.lineCap = 'round'
    for (const s of markShapes(marks, width, height)) {
      const { x1, y1, x2, y2 } = s.line
      g.strokeStyle = c.halo
      g.lineWidth = s.haloWidth
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke()
      g.strokeStyle = c.line
      g.lineWidth = s.lineWidth
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke()
      for (const [x, y] of [[x1, y1], [x2, y2]]) {
        g.beginPath(); g.arc(x, y, s.endRadius, 0, Math.PI * 2)
        g.fillStyle = c.end; g.fill()
        g.lineWidth = s.endStroke; g.strokeStyle = c.endStroke; g.stroke()
      }
      g.font = `600 ${s.fontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`
      // 한글처럼 넓은 글자는 이름표를 글자 폭에 맞춰 넓힘 (글자가 이름표 밖으로 나가지 않게)
      const need = g.measureText(s.label).width + s.fontPx * 0.6
      const w = Math.max(s.tag.width, need)
      const x = s.tag.textX - w / 2
      g.fillStyle = c.tag
      g.beginPath()
      if (typeof g.roundRect === 'function') g.roundRect(x, s.tag.y, w, s.tag.height, s.tag.rx)
      else g.rect(x, s.tag.y, w, s.tag.height)
      g.fill()
      g.fillStyle = c.text
      g.textAlign = 'center'
      g.fillText(s.label, s.tag.textX, s.tag.textY)
    }
    const out = await new Promise<Blob | null>(ok => canvas.toBlob(ok, 'image/jpeg', 0.88))
    if (!out) throw new Error('그림을 만들지 못했습니다.')
    return out
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

let running: Promise<number> | null = null

/** 밀린 치수선 그림을 몇 장 만든다 (한 번에 하나만 돎 · 실패한 사진은 건너뜀). 만든 장 수 */
export function renderPending(api: Api, opts: { projectId?: string | null; limit?: number } = {}): Promise<number> {
  if (running) return running
  running = (async () => {
    let made = 0
    try {
      const list = await api.listSiteMarkPending(opts.projectId ?? null, opts.limit ?? 4)
      for (const p of list) {
        try {
          const url = await api.sitePhotoUrl(p.path)
          const r = await fetch(url)
          if (!r.ok) continue
          const image = await renderMarked(await r.blob(), p.marks)
          await api.saveSiteMarked({ photo_id: p.id, project_id: p.project_id, marks: p.marks }, image)
          made++
        } catch {
          /* 이 사진은 다음 기회에 */
        }
      }
    } catch {
      /* 목록을 못 받으면 다음 기회에 */
    } finally {
      running = null
    }
    return made
  })()
  return running
}

const BACKFILL_KEY = 'wkly-site-marked-backfill'
const BACKFILL_EVERY_MS = 20 * 60_000

/** PC 에서 인트라넷을 켜 두면: 20분에 한 번, 모든 프로젝트의 밀린 치수선 그림을 10장까지 */
export function backfillMarked(api: Api, now = Date.now()): Promise<number> {
  try {
    const last = Number(localStorage.getItem(BACKFILL_KEY) || 0)
    if (now - last < BACKFILL_EVERY_MS) return Promise.resolve(0)
    localStorage.setItem(BACKFILL_KEY, String(now))
  } catch {
    /* 저장소를 못 쓰는 브라우저 — 이번 한 번만 */
  }
  return renderPending(api, { limit: 10 })
}

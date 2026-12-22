// 도면 핀 — 도면 위 자리(비율 좌표) · 번호 · 거르기 계산 (화면 · DB 와 무관한 순수 계산)
//   핀 자리는 도면 그림의 0..1 비율로 저장한다 → 화면 폭이 달라져도 같은 자리에 놓임.

export const PIN_KINDS = ['하자', '질의', '지시'] as const
export type PinKind = (typeof PIN_KINDS)[number]
export const PIN_STATUSES = ['열림', '해결'] as const
export type PinStatus = (typeof PIN_STATUSES)[number]
export const PIN_NOTE_MAX = 500

export interface PinLike {
  id: string
  page: number
  x: number
  y: number
  status: PinStatus
  created_at: string
}

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
/** 소수 넷째 자리까지 (도면 폭 10,000px 에서도 1px 안쪽) */
const round4 = (n: number) => Math.round(n * 10000) / 10000

/** 누른 화면 점 → 도면 그림 안의 비율 좌표. 그림 밖을 눌렀거나 그림 크기를 모르면 null */
export function clickToRatio(clientX: number, clientY: number, box: Box): { x: number; y: number } | null {
  if (!(box.width > 0) || !(box.height > 0)) return null
  const x = (clientX - box.left) / box.width
  const y = (clientY - box.top) / box.height
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  if (x < 0 || x > 1 || y < 0 || y > 1) return null
  return { x: round4(x), y: round4(y) }
}

/** 비율 좌표 → 지금 그려진 그림 크기에서의 픽셀 자리 */
export function ratioToPx(x: number, y: number, width: number, height: number): { left: number; top: number } {
  return { left: clamp01(x) * width, top: clamp01(y) * height }
}

/** 비율 좌표 → CSS 퍼센트 (그림 칸 기준 absolute 자리) */
export function ratioToPercent(x: number, y: number): { left: string; top: string } {
  return { left: `${round4(clamp01(x) * 100)}%`, top: `${round4(clamp01(y) * 100)}%` }
}

/** 핀 번호: 만든 순서대로 1부터(해결된 핀도 번호를 그대로 가짐 · 같은 시각이면 id 순) */
export function numberPins<T extends PinLike>(pins: T[]): Map<string, number> {
  const sorted = [...pins].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  return new Map(sorted.map((p, i) => [p.id, i + 1]))
}

/** 보여 줄 핀: 그 쪽(page)의 것만 · '열림만'이면 해결된 것은 뺌 · 번호 순 */
export function visiblePins<T extends PinLike>(pins: T[], opts: { page?: number; openOnly?: boolean } = {}): T[] {
  const no = numberPins(pins)
  return pins
    .filter(p => (opts.page == null || p.page === opts.page) && (!opts.openOnly || p.status === '열림'))
    .sort((a, b) => (no.get(a.id) ?? 0) - (no.get(b.id) ?? 0))
}

export function countOpen(pins: PinLike[]): number {
  return pins.filter(p => p.status === '열림').length
}

/** 메모 다듬기: 앞뒤 빈칸 · 줄 바꿈을 한 칸으로 · 500자까지. 비면 null(저장하지 않음) */
export function cleanNote(raw: string): string | null {
  const t = raw.replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, PIN_NOTE_MAX) : null
}

/** 고른 핀이 지금 보이는 목록에 없으면(예: '열림만'에서 해결됨 · 지워짐) 고르기를 푼다 */
export function keepPicked(picked: string | null, shown: { id: string }[]): string | null {
  return picked != null && shown.some(p => p.id === picked) ? picked : null
}

/** 도면을 다른 프로젝트로 옮길 때: 그 도면(file_key)의 핀만 새 프로젝트로. 해당 핀이 없으면 그대로(0건도 정상) */
export function movePins<T extends { project_id: string; file_key: string }>(pins: T[], fileKey: string, from: string, to: string): T[] {
  return pins.map(p => (p.project_id === from && p.file_key === fileKey ? { ...p, project_id: to } : p))
}

export const isPinKind = (v: unknown): v is PinKind => (PIN_KINDS as readonly unknown[]).includes(v)

// 그래프 안 글자의 폭 어림 (2026-12-31) — SVG 글자는 저절로 줄이 바뀌지 않으니, 잘리지 않게 자리와 줄을 미리 정함
/** 한글 · 한자는 글자 크기만큼, 영문 · 숫자 · 콤마는 그 0.64, 빈칸은 0.4 (굵은 글자 · 고정폭 숫자 기준으로 넉넉하게) */
export function textWidth(text: string, size: number): number {
  let n = 0
  for (const ch of text) n += /\s/.test(ch) ? 0.4 : ch.charCodeAt(0) < 0x1100 ? 0.64 : 1
  return n * size
}
/** 세로축 금액이 온전히 들어가는 왼쪽 칸 (110,000,000 도) */
export const axisWidth = (labels: readonly string[], size: number) => Math.max(44, Math.ceil(Math.max(0, ...labels.map(t => textWidth(t, size))) + 10))
/** 낱말 단위로 줄 나누기 — 자르거나 '…' 로 줄이지 않음 */
export function labelLines(text: string, max: number, size: number): string[] {
  const out: string[] = []
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = out.length ? `${out[out.length - 1]} ${w}` : w
    if (out.length && textWidth(next, size) <= max) out[out.length - 1] = next
    else out.push(w)
  }
  return out
}

// 보고 글을 한 줄에 한 가지씩 나눔 (2026-12-26 대표 '텍스트 이렇게 가독성 떨어지개 보고하지마')
// 새 보고는 '결과: …' 처럼 줄을 나눠 쓰고, 예전에 한 덩어리로 쓴 글도 여기서 문장마다 나눠 보여 준다. 글자는 바꾸지 않는다.
export interface SummaryLine { label: string | null; text: string; head?: boolean }

/** 문장 끝에서만 나눔: 괄호 · 따옴표 · **굵게** 안과 날짜 · 번호의 점(2026. 12. 21. · 1.)은 나누지 않음 */
export function sentences(text: string): string[] {
  const out: string[] = []
  let cur = '', depth = 0, quote = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    cur += c
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (c === '"') quote = !quote
    if (!/[.!?]/.test(c) || depth || quote || !/\s/.test(text[i + 1] ?? '')) continue
    const prev = text[i - 1] ?? '', next = text.slice(i + 1).trimStart()[0] ?? ''
    if (/\d/.test(prev) ? /\d/.test(next) || /^\d{1,2}[.]$/.test(cur.trim()) || /\d[.]\s\d{1,2}[.]$/.test(cur) : !/[가-힣)\]'’”%"]/.test(prev)) continue
    if ((cur.match(/\*\*/g)?.length ?? 0) % 2) continue
    out.push(cur.trim())
    cur = ''
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const LABEL = /^([가-힣A-Za-z][가-힣A-Za-z0-9 ·/]{0,11})[:：]\s+(.+)$/

/** '결과: 내용' 을 이름과 내용으로 */
export function splitLabel(line: string): SummaryLine {
  const m = line.match(LABEL)
  return m ? { label: m[1].trim(), text: m[2].trim() } : { label: null, text: line }
}

/** 요약 → 줄 목록. '[12/21 승인 후]' 처럼 덧붙인 표시는 작은 제목이 됨 */
export function summaryLines(text: string): SummaryLine[] {
  const out: SummaryLine[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim().replace(/^[-*·•]\s+/, '')
    if (!line) continue
    for (const part of line.split(/(\[\d{1,2}[/.]\d{1,2}[^\]]{0,20}\])/)) {
      const t = part.trim()
      if (!t) continue
      if (/^\[\d{1,2}[/.]\d{1,2}[^\]]*\]$/.test(t)) out.push({ label: null, text: t.slice(1, -1), head: true })
      else for (const s of t.length > 90 ? sentences(t) : [t]) out.push(splitLabel(s))
    }
  }
  return out
}

/**
 * 채팅 메시지 → 할 일 (2026-12-22 · 그룹웨어 리서치: Swit · NAVER WORKS · 두레이의 '메시지를 할 일로')
 * 메시지 글에서 제목 · 기한을 미리 채움 — 사람은 고치고 '저장'만.
 */
import { addDays } from './date.ts'

const pad = (n: number) => String(n).padStart(2, '0')

/** 글 속 날짜 힌트 → YYYY-MM-DD (없으면 null). today = 'YYYY-MM-DD' */
export function dueHint(text: string, today: string): string | null {
  const t = text.replace(/\s+/g, ' ')
  if (/오늘\s*(까지|중|안)/.test(t)) return today
  if (/내일/.test(t)) return addDays(today, 1)
  if (/모레/.test(t)) return addDays(today, 2)
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const make = (m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null
    // 지난 달을 말하면 내년으로 (12월에 '1/5' → 다음 해 1월 5일)
    const y = m < month - 1 ? year + 1 : year
    const key = `${y}-${pad(m)}-${pad(d)}`
    const back = new Date(`${key}T00:00:00Z`)
    return back.getUTCDate() === d ? key : null
  }
  const md = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) ?? t.match(/(?<![\d.\/-])(\d{1,2})[./](\d{1,2})(?![\d./])/)
  if (md) return make(Number(md[1]), Number(md[2]))
  const dOnly = t.match(/(?<![\d월])(\d{1,2})\s*일\s*(까지|에|중|마감)/)
  if (dOnly) {
    const d = Number(dOnly[1])
    const cur = Number(today.slice(8, 10))
    return d >= cur ? make(month, d) : make(month === 12 ? 1 : month + 1, d)
  }
  return null
}

/** 메시지 글 → 할 일 제목 (첫 줄 · 60자 · 인사 · 멘션 빼고) */
export function titleOf(text: string): string {
  const line = text.split('\n').map(s => s.trim()).find(Boolean) ?? ''
  const clean = line
    .replace(/@\S+/g, '')
    .replace(/^(안녕하세요|넵|네|혹시)[,.!\s]*/u, '')
    .replace(/\s+/g, ' ')
    .trim()
  return clean.length > 60 ? `${clean.slice(0, 59)}…` : clean
}

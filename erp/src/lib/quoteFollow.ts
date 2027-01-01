// 보낸 견적 · 제안서와 수주 · 실주 (2026-12-31) — '제출 · 계약 자료'의 한 줄. 순수 규칙 · 시험 tests/quote-follow.test.ts
import { shortDate, toDateKey } from './date.ts'
import type { DealResult, QuoteFollow } from './followApi'

export const REASONS: Record<DealResult, readonly string[]> = {
  수주: ['가격', '제안 내용', '일정', '기존 거래', '소개', '기타'],
  실주: ['가격', '제안 내용', '일정', '다른 업체', '행사 취소', '답 없음', '기타'],
}
/** 답을 기다리는 상태 ('견적 제출'은 예전 이름) */
export const quoteOpen = (status: string) => ['문의', '제안 · 견적', '견적 제출'].includes(status)

/** '견적서 보냄 12.24' · '7일째 답 없음' — 날수는 마지막으로 연락한 날부터 ('나를 기다리는 것'과 같게) */
export function quoteLine(q: Pick<QuoteFollow, 'kind' | 'sent_at' | 'last_at' | 'answered'>, today: string): { sent: string; again: string | null; state: string; hot: boolean } {
  const [day, last] = [toDateKey(q.sent_at), toDateKey(q.last_at)]
  const sent = `${q.kind} 보냄 ${shortDate(day)}`
  if (q.answered) return { sent, again: null, state: '답 받음', hot: false }
  const n = Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000)
  return { sent, again: last > day ? `다시 연락 ${shortDate(last)}` : null, state: n > 0 ? `${n}일째 답 없음` : '답 기다리는 중', hot: n >= 10 }
}

// 확인한 레터를 월요일 오전 10시에 저절로 보내기 (2026-12-31 대표가 카드에서 고름) — 화면과 서버 함수 letter-send 가 같이 쓴다
import { letterHtml, letterText, SENDER, subjectOf, UNSUB, type LetterDoc } from './letter.ts'

/** 메일에 든 로고 주소. 받는 사람의 메일 앱이 읽으므로 늘 운영 주소 */
export const HOME = 'https://wkly-erp.pages.dev'
export const letterMail = (doc: LetterDoc, issue: string) => ({
  subject: subjectOf(doc), html: letterHtml(doc, issue, HOME),
  text: `${letterText(doc).replace(/^제목: .*\n\n/, '').replace(/^미리보기: .*\n\n/, '')}\n\n--\n${SENDER}\n수신 거부 / Unsubscribe: ${UNSUB}`,
})
/** 화면에서 본 메일과 서버가 굳히는 메일이 같은지 견주는 값 */
export async function letterHash(doc: LetterDoc, issue: string): Promise<string> {
  const m = letterMail(doc, issue), d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${m.subject}\n${m.html}\n${m.text}`))
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}
export const sendAt = (issue: string) => Date.parse(`${issue}T10:00:00+09:00`)
/** 월요일 호이고 아직 그날 10시 전 */
export const canBook = (issue: string, now: number) => new Date(`${issue}T00:00:00Z`).getUTCDay() === 1 && now < sendAt(issue)
export type LetterSendStatus = '예약' | '보내는 중' | '보냄' | '일부 보냄' | '못 보냄' | '취소'
export interface LetterSend { issue: string; review_id: string; version: number; status: LetterSendStatus; approved_at: string; sent: number; failed: number; note: string | null }
/** readers 보낼 사람 수 · notice 그 가운데 동의 처리 결과를 함께 알릴 사람 수 */
export interface LetterReaders { readers: number; notice: number }
/** 무료 메일 도구는 하루 100통. 리포트 메일과 함께 쓰므로 여유를 둔다 */
export const DAY_LIMIT = 80

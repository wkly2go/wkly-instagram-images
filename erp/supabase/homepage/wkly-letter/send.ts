// 확인한 레터를 동의한 구독자에게 한 통씩 보내기 (2026-12-31) — 바깥 일은 모두 deps 로 받아 시험에서는 가짜만 쓴다
export const UNSUB = '{{unsubscribe_url}}'
export const CONSENT = '<!--consent-->'
/** 여는 열쇠의 해시. 열쇠는 인트라넷 금고(HOME_LETTER_KEY)에만 있다 */
export const KEY_HASH = '52774bf1c433ad63f3d75abd15ae8484f678dfa7118c87f4cf245a6a193973c4'
export const SITE = 'https://www.thewklyn.com/'
export interface Person { id: number; email: string; token: string; consent_at: string | null; notice: boolean }
export interface Letter { issue: string; subject: string; html: string; text: string }
export interface Counts { readers: number; notice: number; sent: number; failed: number; left: number }
export interface Deps {
  now(): number
  claim(issue: string, limit: number): Promise<Person[]>
  mark(issue: string, id: number, status: '대기' | '보냄' | '실패', resend: string | null, error: string | null, notice: boolean): Promise<void>
  count(issue: string): Promise<Counts>
  post(headers: Record<string, string>, body: unknown): Promise<{ status: number; id: string | null }>
  wait(ms: number): Promise<void>
  from: string; self: string
}
const kst = (ms: number) => new Date(ms + 9 * 3_600_000)
/** 그 호의 월요일 오전 10시대에만 보낸다. 다른 때 부르면 아무것도 나가지 않는다 */
export function onTime(issue: string, now: number): boolean {
  const d = kst(now)
  return d.toISOString().slice(0, 10) === issue && d.getUTCDay() === 1 && d.getUTCHours() === 10
}
export const letterProblem = (l: Letter) => !/^\d{4}-\d{2}-\d{2}$/.test(l.issue) || !l.subject?.startsWith('(광고) ') || /[\r\n]/.test(l.subject) || !l.html?.includes(UNSUB) || !l.text?.includes(UNSUB) || l.html.length > 400_000
export const consentLine = (at: string) => { const d = kst(Date.parse(at)); return `광고 수신 동의 처리 결과: 더위클리컴퍼니 주식회사에 ${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 이메일 광고 수신에 동의하셨고, 동의한 대로 처리했습니다.` }
/** 받는 사람마다 다른 것은 수신 거부 주소와 동의 결과 한 줄뿐 */
export function mailFor(l: Letter, p: Person, from: string, self: string) {
  const link = `${SITE}?unsub=${p.token}`, line = p.notice && p.consent_at ? consentLine(p.consent_at) : ''
  return {
    from, to: [p.email], reply_to: 'info@thewklyn.com', subject: l.subject,
    html: l.html.replaceAll(UNSUB, link).replace(CONSENT, line ? `<p style="margin:0 0 8px;font-size:13px;line-height:1.7;">${line}</p>` : ''),
    text: `${l.text.replaceAll(UNSUB, link)}${line ? `\n${line}` : ''}`,
    headers: { 'List-Unsubscribe': `<${self}?u=${p.token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }
}
export async function sendLetter(l: Letter, d: Deps, limit = 40): Promise<Counts> {
  if (letterProblem(l)) throw new Error('letter')
  if (!onTime(l.issue, d.now())) throw new Error('time')
  for (const p of await d.claim(l.issue, limit)) {
    let r: { status: number; id: string | null }
    // 같은 번호로 다시 보내면 보내는 곳이 한 통만 내보낸다
    try { r = await d.post({ 'Idempotency-Key': `letter-${l.issue}-${p.id}` }, mailFor(l, p, d.from, d.self)) } catch { r = { status: 0, id: null } }
    const ok = r.status >= 200 && r.status < 300
    // 주소가 틀린 것(400 · 422)만 끝난 실패로. 나머지는 다음 차례에 다시
    await d.mark(l.issue, p.id, ok ? '보냄' : r.status === 400 || r.status === 422 ? '실패' : '대기', r.id, ok ? null : `resend ${r.status}`, p.notice)
    // 한도(429)나 열쇠 문제(401 · 403)면 더 두드리지 않음
    if ([401, 403, 429].includes(r.status)) break
    await d.wait(600)
  }
  return d.count(l.issue)
}

// 지급 크레딧 확인: 사람이 결제 화면에서 본 것을 24시간마다 적는다 (2027-01-02 대표 '확인 화면 만들기')
import { studioRpc, type Provider, type Statement } from './studioEditor.ts'

/** at · balance = 마지막으로 적은 때와 금액, used = 그 뒤 인트라넷이 쓴 것으로 적은 금액, open = 결과를 모르는 요청 수 */
export type Check = { at: string | null; until: string | null; by: string | null; balance: number | null; used: number; open: number }
export type GrantState = Statement & { checks: Partial<Record<Provider, Check>>; org: string | null }

export const BILLING: Record<Provider, { name: string; page: string; label: string; auto: string }> = {
  chatgpt: { name: 'ChatGPT', page: 'https://platform.openai.com/settings/organization/billing/credit-grants', label: 'OpenAI 결제 화면 열기', auto: '자동 충전(Auto recharge)' },
  claude: { name: 'Claude', page: 'https://platform.claude.com/settings/billing', label: 'Claude Console 결제 화면 열기', auto: '자동 충전(Auto reload)' },
}
const demo = !import.meta.env?.VITE_SUPABASE_URL

/** 치는 대로 콤마, 소수는 둘째 자리까지 */
export function dollars(raw: string): string {
  const [whole, ...rest] = raw.replace(/[^\d.]/g, '').split('.')
  const head = whole.replace(/^0+(?=\d)/, '').slice(0, 6).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return rest.length ? `${head || '0'}.${rest.join('').slice(0, 2)}` : head
}
export const dollarValue = (text: string) => (/\d/.test(text) ? Number(text.replace(/,/g, '')) : null)
export const dollarText = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 적은 금액을 지난 기록과 견준다 */
export function compare(value: number | null, check: Check | undefined): { more: boolean; same: boolean; gap: number } {
  if (value == null || check?.balance == null) return { more: false, same: false, gap: 0 }
  const gap = Math.round((check.balance - check.used - value) * 100) / 100
  // DB 의 wkly_grant_confirm 과 같은 셈
  const more = value > check.balance || value > check.balance - check.used + Math.max(1, check.used * 0.1)
  return { more, same: !more && check.used >= 0.01 && value === check.balance, gap: gap > 0 ? gap : 0 }
}
/** 결제 화면을 보고 누른 것은 10분 안에 저장해야 한다 */
export const staleTick = (at: number, now = Date.now()) => !at || now - at > 10 * 60000
/** 이 까닭은 확인을 다시 적으면 풀린다 */
export const fixable = (stop: string) => /다시 확인해야|사용량 확인이 필요/.test(stop)
/** 남은 시간이 세 시간 아래면 미리 알린다. 서버가 2분 먼저 멈추므로 그만큼 뺀다 */
export function openUntil(check: Check | undefined, now = Date.now()): { at: number; soon: boolean } | null {
  const at = check?.until ? Date.parse(check.until) - 120000 : 0
  return at > now ? { at, soon: at - now < 3 * 3600000 } : null
}

const sample: GrantState = { checkedUntil: null, gptStop: '무료 지급 잔액과 결제 차단 상태를 다시 확인해야 합니다.', otherStop: null, until: '2027-01-15T02:00:00Z', limit: 5, reserved: 0, org: '0000',
  rows: [{ provider: 'chatgpt', model: 'gpt-5.4-mini-2026-03-17', ready: true, calls: 3, usd: 0.0042, input: 2100, cached: 0, output: 640 }, { provider: 'claude', model: 'claude-haiku-5-5', ready: true, calls: 2, usd: 0.0009, input: 3100, cached: 0, output: 720 }],
  checks: { chatgpt: { at: new Date(Date.now() - 26 * 3600000).toISOString(), until: new Date(Date.now() - 2 * 3600000).toISOString(), by: '관리자', balance: 20, used: 0.0042, open: 0 },
    claude: { at: new Date(Date.now() - 3600000).toISOString(), until: new Date(Date.now() + 23 * 3600000).toISOString(), by: '관리자', balance: 30, used: 0.0009, open: 0 } } }

export async function grantState(): Promise<GrantState> {
  if (demo) return structuredClone(sample)
  const data = await studioRpc<GrantState>('wkly_grant_status')
  if (!Array.isArray(data?.rows) || !('gptStop' in data) || !('otherStop' in data)) throw new Error('사용량을 가져오지 못했습니다.')
  return { ...data, checks: data.checks ?? {} }
}
export function separateBalance(free: number | null, paid: number | null, total: number | null) {
  const cents = (n: number) => Math.round(n * 100)
  return free != null && paid != null && total != null && [free, paid, total].every(n => Number.isFinite(n) && n>=0 && n<1000000 && cents(n)/100 === n)
    && cents(free) + cents(paid) === cents(total)
}
export async function grantConfirm(provider: Provider, balance: number, paid: number, total: number, blocked: boolean, newGrant: boolean): Promise<void> {
  if (!blocked || paid !== 0 || !separateBalance(balance, paid, total)) throw new Error('잔액 구분과 결제 차단을 확인해 주세요.')
  if (!demo) { await studioRpc('wkly_free_grant_confirm', { p_provider: provider, p_free: balance, p_paid: paid, p_total: total, p_paid_blocked: blocked, p_billing_off: true, p_new_grant: newGrant }); return }
  const now = Date.now()
  sample.checks[provider] = { at: new Date(now).toISOString(), until: new Date(now + 24 * 3600000).toISOString(), by: '관리자', balance, used: 0, open: 0 }
  sample[provider === 'chatgpt' ? 'gptStop' : 'otherStop'] = balance > (provider === 'chatgpt' ? 2 : 1) * sample.limit ? null : '남은 무료 잔액이 부족합니다.'
}

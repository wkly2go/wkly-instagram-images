// 지급 크레딧 확인: 사람이 결제 화면에서 본 것을 24시간마다 적는다 (2027-01-02 대표 '확인 화면 만들기')
import { studioRpc, type Provider, type Statement } from './studioEditor.ts'

/** at · balance = 마지막으로 적은 때와 금액, used = 그 뒤 인트라넷이 쓴 것으로 적은 금액, open = 결과를 모르는 요청 수 */
export type Check = { at: string | null; until: string | null; by: string | null; balance: number | null; prepaid?: number; used: number; open: number }
export type GrantState = Statement & { checks: Partial<Record<Provider, Check>>; org: string | null }

export const BILLING: Record<Provider, { name: string; page: string; label: string; auto: string }> = {
  chatgpt: { name: 'ChatGPT', page: 'https://platform.openai.com/settings/organization/billing/credit-grants', label: 'OpenAI 결제 화면 열기', auto: '자동 충전(Auto recharge)' },
  claude: { name: 'Claude', page: 'https://platform.claude.com/settings/billing', label: 'Claude Console 결제 화면 열기', auto: '자동 충전(Auto reload)' },
}
const demo = !import.meta.env?.VITE_SUPABASE_URL

/** 치는 대로 콤마, 소수는 둘째 자리까지 */
export function dollars(raw: string): string {
  if (/[-−(]/.test(raw)) return ''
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
  const data = await studioRpc<GrantState>('wkly_credit_status')
  if (!Array.isArray(data?.rows) || !('gptStop' in data) || !('otherStop' in data)) throw new Error('사용량을 가져오지 못했습니다.')
  return { ...data, checks: data.checks ?? {} }
}
export function separateBalance(free: number | null, paid: number | null, total: number | null) {
  const cents = (n: number) => Math.round(n * 100)
  return free != null && paid != null && total != null && [free, paid, total].every(n => Number.isFinite(n) && n>=0 && n<1000000 && cents(n)/100 === n)
    && cents(free) + cents(paid) === cents(total)
}
// The prior balance includes both sources only on checks made with the new GPT form.
export function grantComparison(check?: Check): Check | undefined {
  if (!check || check.balance == null || check.prepaid == null) return check
  return { ...check, balance: Math.max(0, Math.round((check.balance - check.prepaid) * 100) / 100) }
}
export type CreditProof = { autoOff: boolean; noBilling: boolean; existing: boolean; newGrant: boolean }
export function creditApproved(provider: Provider, free: number | null, paid: number | null, total: number | null, proof: CreditProof) {
  return (provider === 'chatgpt' || provider === 'claude') && proof.autoOff === true && proof.noBilling === true && separateBalance(free, paid, total)
    && (paid === 0 || (provider === 'chatgpt' && proof.existing === true))
}
export async function grantConfirm(provider: Provider, free: number, paid: number, total: number, proof: CreditProof): Promise<void> {
  if (!creditApproved(provider, free, paid, total, proof)) throw new Error('잔액 구분과 결제 차단을 확인해 주세요.')
  if (!demo) {
    const amounts = { p_free: free, p_paid: paid, p_total: total, p_billing_off: proof.autoOff, p_new_grant: proof.newGrant }
    if (provider === 'chatgpt') {
      await studioRpc('wkly_gpt_balance_confirm', { ...amounts, p_prepaid_only: proof.noBilling, p_use_existing: proof.existing })
    } else {
      await studioRpc('wkly_free_grant_confirm', { ...amounts, p_provider: provider, p_paid_blocked: proof.noBilling })
    }
    return
  }
  const now = Date.now()
  sample.checks[provider] = { at: new Date(now).toISOString(), until: new Date(now + 24 * 3600000).toISOString(), by: '관리자', balance: total, prepaid: paid, used: 0, open: 0 }
  sample[provider === 'chatgpt' ? 'gptStop' : 'otherStop'] = (provider === 'chatgpt' ? total >= 2 * sample.limit : free > sample.limit) ? null : '안전 여유분을 남기기 위해 중단했습니다.'
}

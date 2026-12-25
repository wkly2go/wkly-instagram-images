// 구독의 계정 · 해지 화면 주소 (2026-12-25 대표 '구독에 계정으로 바로 연결되는 링크를 만들고 바로 계정 취소할 수 있게')
//  - 새로 붙일 곳은 LINKS 에 한 줄. 주소 · 순서는 그 회사 공식 도움말에서 확인한 것만 (모르면 적지 않음 — 화면이 '확인하지 못했다'고 알려 줌)
//  - 실제 해지는 사람이 그 회사 화면에서 누른다. 여기서 저절로 해지하거나 로그인하는 코드를 붙이지 말 것
import type { CompanySub } from './companyRules'

export interface SubLink {
  /** 결제 · 해지를 하는 화면 */
  open: string
  /** 그 화면에서 누르는 순서 */
  steps?: string
  /** 해지하면 어떻게 되는지 */
  after?: string
  /** 회사 일이 멈추는 구독 — 빨간 글로 먼저 보임 */
  danger?: string
}
const GOOGLE_SUBS = 'https://admin.google.com/ac/billing/subscriptions'
const LINKS: [test: (s: Pick<CompanySub, 'name' | 'url'>) => boolean, link: SubLink][] = [
  [s => host(s.url) === 'adminconsole.adobe.com', {
    open: 'https://adminconsole.adobe.com/account', steps: '계정 › 플랜 및 라이선스 › 관리 › 라이선스 취소 (안 보이면 지원 › 채팅으로 요청)',
    after: '연간 계약이라 수수료나 환불은 남은 기간에 따라 다릅니다. 누르기 전에 화면의 금액을 확인해 주세요.' }],
  [s => /^adobe/i.test(s.name), {
    open: 'https://account.adobe.com/plans', steps: '플랜 관리 › 플랜 취소 › 이유 고르기 › 취소 확인',
    after: '처음 산 날부터 14일이 지나면 환불이 줄거나 없을 수 있습니다. 누르기 전에 화면의 금액을 확인해 주세요.' }],
  [s => /^figma/i.test(s.name), {
    open: 'https://www.figma.com/files', steps: '왼쪽에서 팀 고르기 › 관리자(Admin) › 설정(Settings) › 플랜(Plan) › 플랜 취소(Cancel plan)',
    after: '결제한 기간 끝까지 쓰고 무료 플랜으로 바뀝니다. 낸 돈은 돌려주지 않습니다. 무료 플랜은 파일 수가 적어 넘으면 편집이 막힙니다.' }],
  [s => /^chatgpt business/i.test(s.name), {
    open: 'https://chatgpt.com/admin/billing', steps: '결제 › 플랜(Plan) 탭 › 플랜 취소(Cancel) — 소유자만 할 수 있음',
    after: '결제한 기간 끝까지 쓸 수 있습니다. 남은 좌석 요금은 보통 돌려주지 않습니다.' }],
  [s => /^claude/i.test(s.name), {
    open: 'https://claude.ai/settings/billing', steps: '설정 › 결제 › 취소(Cancel)',
    after: '결제한 기간 끝까지 쓸 수 있습니다. 다음 결제일 24시간 전까지 눌러야 다음 결제가 안 됩니다.' }],
  [s => /^enscape solo/i.test(s.name), { open: 'https://my.chaos.com', steps: '로그인 › 내 제품(My Products)에서 구독 고르기 › 취소(Cancel)', after: '결제한 기간 끝까지 쓸 수 있습니다. 다음 결제일 하루 전까지 눌러 주세요.' }],
  [s => /^sketchup/i.test(s.name), {
    open: 'https://accounts.trimble.com/', steps: 'Products & Licenses › Manage Subscriptions › Manage › Turn off auto-renewal',
    after: '결제한 기간 끝까지 쓰고 다음부터 결제되지 않습니다. 낸 돈은 돌려주지 않습니다.' }],
  [s => /^supabase/i.test(s.name), {
    open: 'https://supabase.com/dashboard/org/_/billing', steps: 'Subscription Plan › Change subscription plan › Free',
    after: '누르면 바로 바뀌고, 남은 기간 요금은 다음 청구에 쓰는 크레딧으로 남습니다.',
    danger: '이 인트라넷의 자료와 로그인이 들어 있는 곳입니다. 무료로 내리면 인트라넷이 멈출 수 있습니다.' }],
  [s => /^google workspace/i.test(s.name), {
    open: GOOGLE_SUBS, steps: '구독 고르기 › 더보기 › 구독 취소 › 이유 고르기 › 내 구독 취소',
    danger: '회사 메일 · 캘린더가 멈추고 직원들의 자료가 지워져 되돌릴 수 없습니다. 먼저 자료를 내려받아야 합니다.' }],
  [s => /^thewklyn\.com 도메인/i.test(s.name), {
    open: GOOGLE_SUBS, steps: 'Domain Registration › 갱신 설정 변경 › 구독 취소',
    danger: '홈페이지 주소와 회사 메일이 갱신일에 멈춥니다. 자동 갱신은 한 번 끄면 다시 켤 수 없습니다.' }],
  [s => /^google cloud/i.test(s.name), {
    open: 'https://console.cloud.google.com/billing/manage', steps: '결제 계정 고르기 › 맨 위 결제 계정 폐쇄(Close billing account)',
    danger: '이 결제 계정에 이어진 구글 서비스가 모두 멈추고 남은 선불 금액은 사라집니다. 인트라넷이 쓰는 기능이 있는지 먼저 확인해 주세요.' }],
]

function host(url: string): string { try { return new URL(url).host.toLowerCase() } catch { return '' } }
/** 열어도 되는 주소만 (https · 아이디나 비밀번호가 든 주소는 안 됨). 앞의 https:// 를 빼고 적어도 됨 */
export function safeSubUrl(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`)
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') ? u.href : null
  } catch { return null }
}
/** '계정 열기' 주소 — 사람이 적은 주소가 먼저, 없으면 정해 둔 화면 */
export const accountUrl = (s: Pick<CompanySub, 'name' | 'url'>): string | null => safeSubUrl(s.url) ?? cancelGuide(s)?.open ?? null
/** 확인해 둔 해지 화면과 순서 (없으면 null — 짐작으로 안내하지 않음) */
export const cancelGuide = (s: Pick<CompanySub, 'name' | 'url'>): SubLink | null => LINKS.find(([test]) => test(s))?.[1] ?? null
/** 해지로 적을 때 저장할 칸 — 끝나는 날이 남았으면 그날까지 '쓰는 중', 결제 알림은 바로 멈춤 */
export function endFields(endsOn: string, today: string): { active: boolean; ends_on: string; renew_on: null } {
  return { active: endsOn > today, ends_on: endsOn, renew_on: null }
}

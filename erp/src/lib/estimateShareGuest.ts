// 견적 고객 확인 — 고객 쪽 통신 (/e/<토큰> · 로그인 없음). 서버 함수 두 개만 부른다: estimate_share_view · estimate_share_respond
// 토큰으로 그 사본 하나만 열린다(표는 직접 못 봄). 체험 모드(서버 없음)에서는 이 브라우저에 보관한 것으로 같은 규칙을 흉내 낸다.
import { demoShares, type ShareView } from './estimateShare'

const BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false }> {
  try {
    const r = await fetch(`${BASE}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON!, Authorization: `Bearer ${ANON}` }, body: JSON.stringify(body), referrerPolicy: 'no-referrer' })
    if (!r.ok) return { ok: false }
    return { ok: true, data: (await r.json()) as T }
  } catch {
    return { ok: false }
  }
}
/** gone = 없는 링크 · 만료 · 끈 링크 (서버가 구분해 주지 않음) · network = 연결 문제 */
export type GuestView = { ok: true; view: ShareView } | { ok: false; reason: 'gone' | 'network' }
export async function viewShare(token: string): Promise<GuestView> {
  if (!BASE || !ANON) { const v = await demoShares.view(localStorage, token); return v ? { ok: true, view: v } : { ok: false, reason: 'gone' } }
  const r = await rpc<ShareView | null>('estimate_share_view', { p_token: token })
  if (!r.ok) return { ok: false, reason: 'network' }
  return r.data && typeof r.data === 'object' && r.data.snapshot ? { ok: true, view: r.data } : { ok: false, reason: 'gone' }
}
/** true = 받음 · false = 못 받음(이미 답함 · 만료 · 끔) · null = 연결 문제 */
export async function respondShare(token: string, response: string, name: string, note: string): Promise<boolean | null> {
  if (!BASE || !ANON) return demoShares.respond(localStorage, token, response, name, note)
  const r = await rpc<boolean>('estimate_share_respond', { p_token: token, p_response: response, p_name: name, p_note: note })
  return r.ok ? r.data === true : null
}

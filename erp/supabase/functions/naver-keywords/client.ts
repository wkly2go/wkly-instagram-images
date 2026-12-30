// 네이버 검색광고 API 연결 한 곳 (naver-keywords · outreach). 열쇠는 금고에서만 읽고 답과 기록에 넣지 않음
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3'
type Row = Record<string, unknown>

export async function connect(sb: SupabaseClient, fail: (m: string) => Error = m => new Error(m)) {
  const { data } = await sb.rpc('ad_naver_keys_get'), k = data as { key?: string; secret?: string } | null
  const { data: s } = await sb.from('ad_autopilot_settings').select('naver_customer_id').eq('id', 1).single()
  if (!k?.key || !k.secret || !s?.naver_customer_id) throw fail('네이버 검색광고 연결이 없습니다.')
  const customer = String(s.naver_customer_id), secret = k.secret, apiKey = k.key
  const hmac = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const head = async (method: string, path: string) => {
    const ts = String(Date.now()), sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`${ts}.${method}.${path}`)))))
    return { 'X-Timestamp': ts, 'X-API-KEY': apiKey, 'X-Customer': customer, 'X-Signature': sig }
  }
  const text = async (url: string) => {
    const u = new URL(url)
    if (u.origin !== 'https://api.searchad.naver.com') throw fail('보고서 주소가 네이버가 아닙니다.')
    const r = await fetch(u, { headers: await head('GET', u.pathname) })
    if (!r.ok) throw fail(`네이버 ${r.status} ${u.pathname}`)
    return await r.text()
  }
  const call = async <T>(method: 'GET' | 'POST' | 'PUT', path: string, query: Record<string, string> = {}, body?: unknown): Promise<T> => {
    const qs = new URLSearchParams(query).toString()
    const r = await fetch(`https://api.searchad.naver.com${path}${qs ? `?${qs}` : ''}`, {
      method, headers: { ...await head(method, path), 'Content-Type': 'application/json; charset=UTF-8' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const j = await r.json().catch(() => null)
    if (!r.ok) throw fail(`네이버 ${r.status} ${path}: ${String((j as Row | null)?.title ?? (j as Row | null)?.message ?? '')}`.slice(0, 300))
    return j as T
  }
  return { call, text, customer: Number(customer) }
}

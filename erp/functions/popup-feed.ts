import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '../src/lib/healthCheck'

// GET /popup-feed — 홈페이지 DB 가 10분마다 받아 가는 팝업 일정(이미 홈페이지에 올라간 글만 · 공개 정보뿐). 받는 쪽 supabase/homepage/wkly_popup_feed.sql
export async function onRequest({ request }: { request: Request }) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' }
  if (request.method !== 'GET') return new Response('GET only', { status: 405, headers: { Allow: 'GET' } })
  try {
    const r = await fetch(`${PUBLIC_SUPABASE_URL}/rest/v1/rpc/home_popup_feed`, {
      method: 'POST', body: '{}', signal: AbortSignal.timeout(8000),
      headers: { apikey: PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${PUBLIC_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    })
    if (r.ok) return new Response(await r.text(), { headers })
  } catch { /* 아래로 */ }
  return new Response('[]', { status: 503, headers: { ...headers, 'Cache-Control': 'no-store' } })
}

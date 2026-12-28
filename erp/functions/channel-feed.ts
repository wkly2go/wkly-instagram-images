import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '../src/lib/healthCheck'

// GET /channel-feed — 홈페이지 DB 가 10분마다 받아 가는 것: 홈페이지 글마다의 인스타그램 · 유튜브 · 틱톡 주소와 올라간 팝업 기사 목록(공개 정보뿐). 받는 쪽 supabase/homepage/wkly_channel_feed.sql
export async function onRequest({ request }: { request: Request }) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' }
  if (request.method !== 'GET') return new Response('GET only', { status: 405, headers: { Allow: 'GET' } })
  try {
    const r = await fetch(`${PUBLIC_SUPABASE_URL}/rest/v1/rpc/home_channel_feed`, {
      method: 'POST', body: '{}', signal: AbortSignal.timeout(8000),
      headers: { apikey: PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${PUBLIC_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    })
    if (r.ok) return new Response(await r.text(), { headers })
  } catch { /* 아래로 */ }
  return new Response('null', { status: 503, headers: { ...headers, 'Cache-Control': 'no-store' } })
}

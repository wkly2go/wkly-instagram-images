import { checkHealth, healthBody } from '../src/lib/healthCheck'

// GET /health — 무료 외부 감시 서비스가 5분마다 부름. 정상 200 'ok …' · 장애 503 'down …' (글만 · 캐시 안 함)
export async function onRequest(context: { request: Request }) {
  const { request } = context
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('GET only', { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } })
  }
  const r = await checkHealth()
  return new Response(request.method === 'HEAD' ? null : healthBody(r), {
    status: r.ok ? 200 : 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' },
  })
}

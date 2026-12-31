// 홈페이지 함수 wkly-letter (qtfxdqvrqtwuswjriosj · verify_jwt false · 2026-12-31)
//  - 인트라넷 letter-send 가 열쇠(x-letter-key)로만 부른다: count(사람 수) · send(그 호의 월요일 10시대에만)
//  - ?u=<토큰> POST 는 메일 앱의 '구독 취소' 단추(한 번에 해지). 주소 · 열쇠는 답과 기록에 넣지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { KEY_HASH, sendLetter, SITE, type Letter, type Person } from './send.ts'

const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const env = (k: string) => (Deno.env.get(k) ?? '').trim().replace(/^["']|["']$/g, '')
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Error(`${name} ${error.code}`)
  return data as T
}
const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('')

Deno.serve(async req => {
  const u = new URL(req.url).searchParams.get('u')
  try {
    if (u !== null) {
      if (!UUID.test(u)) return json({ error: 'invalid' }, 400)
      // 링크를 미리 열어 보는 메일 앱이 해지하지 않게, 여는 것만으로는 홈페이지 해지 화면으로 보낸다
      if (req.method !== 'POST') return Response.redirect(`${SITE}?unsub=${u}`, 302)
      return json({ result: await rpc('wkly_unsubscribe', { p_token: u }) })
    }
    if (req.method !== 'POST' || await hash(req.headers.get('x-letter-key') ?? '') !== KEY_HASH) return json({ error: 'forbidden' }, 403)
    const b = await req.json() as { action?: string } & Letter
    if (typeof b.issue !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.issue)) return json({ error: 'issue' }, 400)
    const count = (issue: string) => rpc<never>('wkly_letter_count', { p_issue: issue })
    if (b.action === 'count') return json({ ...await count(b.issue) as object, ready: !!env('RESEND_API_KEY') })
    if (b.action !== 'send') return json({ error: 'action' }, 400)
    const key = env('RESEND_API_KEY')
    if (!key) return json({ error: 'mail' }, 503)
    return json(await sendLetter({ issue: b.issue, subject: b.subject, html: b.html, text: b.text }, {
      now: Date.now, count, from: env('REPORT_MAIL_FROM') || 'THE WEEKLY <report@thewklyn.com>', self: `${URL_}/functions/v1/wkly-letter`,
      claim: (p_issue, p_limit) => rpc<Person[]>('wkly_letter_claim', { p_issue, p_limit }),
      mark: (p_issue, p_id, p_status, p_resend, p_error, p_notice) => rpc('wkly_letter_mark', { p_issue, p_id, p_status, p_resend, p_error, p_notice }),
      wait: ms => new Promise(ok => setTimeout(ok, ms)),
      post: async (headers, body) => {
        const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
        const d = await r.json().catch(() => null) as { id?: string } | null
        return { status: r.status, id: d?.id ?? null }
      },
    }))
  } catch (e) {
    const m = e instanceof Error ? e.message : 'error'
    console.error('wkly-letter', m)
    return json({ error: m === 'time' || m === 'letter' ? m : 'server' }, m === 'time' || m === 'letter' ? 409 : 500)
  }
})

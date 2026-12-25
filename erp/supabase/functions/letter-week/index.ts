// 더위클리 레터 재료 (2026-12-25 대표 '인트라넷에 뉴스레터 제작도 넣고' · DB 20261225210000_newsletters)
//  - 팀원이 고른 기간에 홈페이지에 새로 올라온 글과 곧 열고 닫는 팝업을 읽어 준다. 읽기만 하고, 메일은 보내지 않는다
//  - 열쇠는 금고에만 있고 기록 · 답에 넣지 않는다. 구독자는 사람 수만 온다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_letter_week'
const DAY = /^\d{4}-\d{2}-\d{2}$/

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: member } = await caller.rpc('is_active_member')
    if (member !== true) return json({ error: '팀원만 볼 수 있습니다.' }, 403)
    const { from, to } = await req.json().catch(() => ({})) as { from?: string; to?: string }
    if (typeof from !== 'string' || typeof to !== 'string' || !DAY.test(from) || !DAY.test(to) || from > to || Date.parse(to) - Date.parse(from) > 31 * 86_400_000) return json({ error: '기간을 확인해 주세요. 한 달까지 고를 수 있습니다.' }, 400)
    const [key, pub] = await Promise.all([
      sb.rpc('traffic_secret_get', { p_name: 'HOME_TRAFFIC_KEY' }).then(r => r.data),
      sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle().then(r => r.data?.value),
    ])
    if (typeof key !== 'string' || !key || typeof pub !== 'string') return json({ error: '홈페이지가 아직 연결되지 않았습니다.' }, 503)
    const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, p_from: from, p_to: to }), signal: AbortSignal.timeout(20_000) })
    if (!r.ok) { console.error('letter-week', r.status); return json({ error: '홈페이지 글을 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }, 502) }
    return json(await r.json())
  } catch (e) { console.error('letter-week', e instanceof Error ? e.message : 'error'); return json({ error: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 500) }
})

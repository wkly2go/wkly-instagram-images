// 더위클리 레터 재료 (2026-12-25 대표 '인트라넷에 뉴스레터 제작도 넣고' · DB 20261225210000_newsletters)
//  - 팀원이 고른 기간에 홈페이지에 새로 올라온 글과 곧 열고 닫는 팝업을 읽어 준다. 읽기만 하고, 메일은 보내지 않는다
//  - 열쇠는 금고에만 있고 기록 · 답에 넣지 않는다. 구독자는 사람 수만 온다
//  - 요약은 500자뿐이라 트렌드 · 인터뷰 · 크루 글은 쪽을 직접 읽어 전문(text)을 붙인다. 못 읽은 글은 요약만 준다 (2026-12-31)
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { pageText } from '../backlink-writer/rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_letter_week'
const DAY = /^\d{4}-\d{2}-\d{2}$/

interface Post { kind?: string; url?: string; text?: string }
/** 머리의 설명 칸까지만 읽는다 */
async function fullText(url: string): Promise<string | undefined> {
  if (!url.startsWith('https://www.thewklyn.com/')) return
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WKLY-letter/1.0)' }, signal: AbortSignal.timeout(8_000) })
    if (!r.ok || !r.body) { await r.body?.cancel(); return }
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
    let s = ''
    while (s.length < 400_000 && !/<\/head>/i.test(s)) { const { done, value } = await reader.read(); if (done) break; s += value }
    await reader.cancel().catch(() => undefined)
    return pageText(s)?.text
  } catch { return }
}
/** 한 번에 네 쪽씩, 스무 편까지. 홈페이지를 몰아서 열지 않는다 */
async function withText(posts: Post[]) {
  const list = posts.filter(p => p.url && ['trend', 'interview', 'portfolio'].includes(p.kind ?? '')).slice(0, 20)
  for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(async p => { p.text = await fullText(p.url!) }))
}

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
    const week = await r.json() as { posts?: Post[] }
    if (Array.isArray(week.posts)) await withText(week.posts)
    return json(week)
  } catch (e) { console.error('letter-week', e instanceof Error ? e.message : 'error'); return json({ error: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 500) }
})

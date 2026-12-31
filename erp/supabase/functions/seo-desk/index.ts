// 글마다 검색 문구 점검 · 고칠 안 · 적용 (2026-12-31 · DB 20261231200000_seo_desk · 홈페이지 DB homepage/wkly_seo_desk.sql)
//  - tick  : 매일 06:10 예약(x-sync-key) — 점검만
//  - scan  : 검수자 — 지금 다시 점검
//  - apply : 검수자가 본 안 하나를 홈페이지 검색 문구에 반영. 본 뒤에 바뀐 글은 거절한다
//  - undo  : 적용 전 문구로 되돌린다
//  AI 를 부르지 않는다. 글 본문은 바꾸지 않는다. 예약에서 적용하는 길을 만들지 말 것
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { audit, mark, weigh, wordsProblem, type Post, type Seen, type Words } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!, HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/'
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
/** 화면에 그대로 보여도 되는 까닭 */
class Say extends Error {}

async function secret(name: string) {
  const { data, error } = await sb.rpc('traffic_secret_get', { p_name: name })
  if (error) throw new Error('vault')
  return typeof data === 'string' && data ? data : null
}
async function home<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const [key, pub] = await Promise.all([secret('HOME_TRAFFIC_KEY'), sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle()])
  if (!key || typeof pub.data?.value !== 'string') throw new Say('홈페이지가 연결되어 있지 않습니다.')
  const r = await fetch(HOME + fn, { method: 'POST', headers: { apikey: pub.data.value, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, ...args }), signal: AbortSignal.timeout(40_000) })
  if (r.ok) return await r.json() as T
  const said = (await r.json().catch(() => ({})) as { message?: string }).message
  if (said === 'changed') throw new Say('그 사이에 검색 문구가 바뀐 글입니다. ‘지금 다시 점검’을 누르고 새 안을 봐 주세요.')
  if (said === 'gone') throw new Say('홈페이지에서 내려간 글입니다.')
  throw new Say(`홈페이지가 답하지 않았습니다(${r.status}). 잠시 뒤 다시 해 주세요.`)
}
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)

async function scan() {
  const [posts, seen] = await Promise.all([home<Post[]>('wkly_seo_desk'), sb.rpc('seo_desk_seen')])
  if (seen.error) throw new Error(seen.error.message)
  const by = new Map((seen.data as ({ url: string } & Partial<Seen>)[]).map(x => [new URL(x.url).searchParams.get('idx'), x]))
  const rows = posts.flatMap(p => {
    // 사이트맵에 없는 글(내린 글 · 비밀글)은 고치지 않는다
    const at = by.get(String(p.idx)); if (!at) return []
    const s = at.impressions == null ? undefined : { impressions: Number(at.impressions), clicks: Number(at.clicks), position: Number(at.position) }, fix = audit(p, today(), s)
    return fix ? [{ url: at.url, content_id: p.id, kind: p.kind, title: p.title, ...fix, weight: Math.round(weigh(p, fix, s)), mark: mark(fix), base_at: p.seo?.at ?? null }] : []
  })
  const { data, error } = await sb.rpc('seo_fix_sync', { p_rows: rows, p_scanned: posts.length })
  if (error) throw new Error(error.message)
  return { scanned: posts.length, open: data as number }
}
type Row = { content_id: number; before: Words | null; base_at: string | null; live_at: string | null; status: string }
async function row(id: string, status: string): Promise<Row> {
  const { data } = await sb.from('seo_fixes').select('content_id,before,base_at,live_at,status').eq('id', id).maybeSingle()
  if (!data || data.status !== status) throw new Say('이미 처리한 글입니다.')
  return data as Row
}
const done = async (id: string, user: string, words: Words | null, live: string | null) => {
  const { error } = await sb.rpc('seo_fix_done', { p_id: id, p_user: user, p_words: words, p_live: live })
  if (error) throw new Say('홈페이지에는 반영했지만 기록하지 못했습니다. ‘지금 다시 점검’을 눌러 주세요.')
}
const clean = (w: Words): Words => ({ title: String(w.title ?? '').trim(), description: String(w.description ?? '').trim(), geo_summary: String(w.geo_summary ?? '').trim(),
  faq: (Array.isArray(w.faq) ? w.faq : []).map(x => ({ q: String(x?.q ?? '').trim(), a: String(x?.a ?? '').trim() })), keywords: (Array.isArray(w.keywords) ? w.keywords : []).map(k => String(k).trim()).filter(Boolean) })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const body = await req.json().catch(() => ({})) as { action?: string; id?: string; words?: Words }
  try {
    if (body.action === 'tick') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await scan())
    }
    const auth = req.headers.get('Authorization') ?? '', caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } })
    const [may, me] = await Promise.all([caller.rpc('seo_fix_may'), caller.auth.getUser(auth.replace(/^Bearer /i, ''))])
    if (may.data !== true || !me.data.user) return json({ error: '검수자만 할 수 있습니다.' }, 403)
    if (body.action === 'scan') return json(await scan())
    if (typeof body.id !== 'string') return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    if (body.action === 'apply' && body.words) {
      const words = clean(body.words), bad = wordsProblem(words), r = await row(body.id, '제안')
      if (bad) return json({ error: bad }, 400)
      const live = await home<string>('wkly_seo_desk_put', { p_id: r.content_id, p_words: words, p_base: r.base_at })
      await done(body.id, me.data.user.id, words, live)
      return json({ ok: true })
    }
    if (body.action === 'undo') {
      const r = await row(body.id, '적용')
      const live = await home<string | null>('wkly_seo_desk_put', { p_id: r.content_id, p_words: r.before, p_base: r.live_at })
      await done(body.id, me.data.user.id, null, live)
      return json({ ok: true })
    }
    return json({ error: '요청 형식을 확인해 주세요.' }, 400)
  } catch (e) {
    if (e instanceof Say) return json({ error: e.message }, 409)
    console.error('seo-desk', e instanceof Error ? e.message : 'error')
    return json({ error: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 500)
  }
})

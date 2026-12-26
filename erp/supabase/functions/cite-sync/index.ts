// 인용 관리 (2026-12-26 · DB 20261226160000_citations · 화면 제작실 › 리서치 › 매체 인용 늘리기)
//  - tick : 매일 09:35 예약(x-sync-key). 홈페이지 합계 → 네이버 기사 검색 → 적어 둔 인용이 살아 있는지. 한 곳이 막혀도 나머지는 한다
//  - look : 팀원이 붙여 넣은 주소 하나를 열어 제목 · 매체 · 더위클리 링크가 있는지만 돌려준다(저장은 화면에서 사람이)
//  매체에 연락 · 메일 · 신청 · 게시하는 코드를 붙이지 말 것. 열쇠는 기록 · 답에 넣지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { CiteError, fromNews, fromRefs, howCited, NEWS_WORDS, readPage, safeUrl, type Found } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_cite_stats', NEWS = 'https://naverapihub.apigw.ntruss.com/search/v1/news'
const MAX = 2_000_000, RECHECK = 20

async function secret(name: string): Promise<string | null> {
  const { data, error } = await sb.rpc('traffic_secret_get', { p_name: name })
  if (error) throw new Error('vault')
  return typeof data === 'string' && data ? data : null
}
/** 다른 주소로 넘기면 그 주소도 다시 확인한다. 2MB 까지만 읽는다 */
async function open(raw: string): Promise<{ url: string; html: string; status: number }> {
  let u = safeUrl(raw)
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(12_000), headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; link-check)' } }).catch(() => { throw new CiteError('사이트가 답하지 않습니다.') })
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null
    if (to) { await r.body?.cancel(); u = safeUrl(new URL(to, u).href); continue }
    if (!r.ok || !/html/i.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return { url: u.href, html: '', status: r.status } }
    const parts: Uint8Array[] = []; let size = 0
    const reader = r.body!.getReader()
    while (size < MAX) { const { done, value } = await reader.read(); if (done) break; parts.push(value); size += value.length }
    await reader.cancel().catch(() => undefined)
    const all = new Uint8Array(size); let at = 0
    for (const p of parts) { all.set(p, at); at += p.length }
    const set = /charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder('latin1').decode(all.subarray(0, 3000)))?.[1] ?? 'utf-8'
    let text: string
    try { text = new TextDecoder(set).decode(all) } catch { text = new TextDecoder().decode(all) }
    return { url: u.href, html: text, status: r.status }
  }
  throw new CiteError('주소가 여러 번 넘어가 열지 못했습니다.')
}
/** 이미 있는 주소는 건드리지 않는다 — 사람이 '아님'으로 적은 것이 다시 뜨지 않게 */
async function add(rows: Found[]): Promise<number> {
  if (!rows.length) return 0
  const { data, error } = await sb.from('cite_mentions').upsert(rows, { onConflict: 'url', ignoreDuplicates: true }).select('id')
  if (error) throw new Error('save')
  return data?.length ?? 0
}
type Part = { ok: boolean; error?: string; added?: number; checked?: number }
async function safe(run: () => Promise<Omit<Part, 'ok'>>): Promise<Part> {
  try { return { ok: true, ...await run() } } catch (e) {
    if (!(e instanceof CiteError)) console.error('cite-sync', e instanceof Error ? e.message : 'error')
    return { ok: false, error: e instanceof CiteError ? e.message : '처리하지 못했습니다.' }
  }
}
async function home(): Promise<Omit<Part, 'ok'>> {
  const [key, pub] = await Promise.all([secret('HOME_TRAFFIC_KEY'), sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle()])
  if (!key || typeof pub.data?.value !== 'string') throw new CiteError('홈페이지 기록: 아직 연결하지 않았습니다.')
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub.data.value, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new CiteError(`홈페이지 기록 오류 ${r.status}`)
  const { refs, ...data } = await r.json() as { day: string; refs: Parameters<typeof fromRefs>[0] }
  const { error } = await sb.from('cite_days').upsert({ day: data.day, data, measured_at: new Date().toISOString() }, { onConflict: 'day' })
  if (error) throw new Error('save')
  // 하위 페이지로 이미 적어 둔 사이트는 첫 화면 주소로 또 묻지 않는다
  const { data: known } = await sb.from('cite_mentions').select('url').limit(1000)
  const hosts = new Set((known ?? []).flatMap(k => (URL.canParse(k.url) ? [new URL(k.url).hostname.replace(/^www\./, '')] : [])))
  return { added: await add(fromRefs(refs).filter(f => !hosts.has(new URL(f.url).hostname.replace(/^www\./, '')))) }
}
async function news(): Promise<Omit<Part, 'ok'>> {
  const id = Deno.env.get('NAVER_SEARCH_CLIENT_ID')?.trim(), key = Deno.env.get('NAVER_SEARCH_CLIENT_SECRET')?.trim()
  if (!id || !key) throw new CiteError('네이버 기사 검색: 아직 연결하지 않았습니다.')
  const rows = new Map<string, Found>()
  for (const w of NEWS_WORDS) {
    const r = await fetch(`${NEWS}?query=${encodeURIComponent(w)}&display=50&start=1&sort=date`, { redirect: 'error', signal: AbortSignal.timeout(12_000), headers: { Accept: 'application/json', 'X-NCP-APIGW-API-KEY-ID': id, 'X-NCP-APIGW-API-KEY': key } })
    if (!r.ok) { await r.body?.cancel(); throw new CiteError(`네이버 기사 검색 오류 ${r.status}`) }
    for (const f of fromNews(await r.json())) rows.set(f.url, f)
  }
  return { added: await add([...rows.values()]) }
}
async function recheck(): Promise<Omit<Part, 'ok'>> {
  const { data, error } = await sb.from('cite_mentions').select('id, url').eq('status', '인용').like('url', 'https://%').or(`checked_at.is.null,checked_at.lt.${new Date(Date.now() - 7 * 86400_000).toISOString()}`).order('checked_at', { nullsFirst: true }).limit(RECHECK)
  if (error) throw new Error('read')
  for (const m of data ?? []) {
    // 로봇을 막는 사이트(401 · 403 · 429)와 답이 없는 때는 사라진 것으로 보지 않는다
    const p = await open(m.url).catch(() => null), how = p?.html ? howCited(p.html) : null
    const alive = p?.status === 404 || p?.status === 410 ? false : p?.html ? how !== null : null
    await sb.from('cite_mentions').update({ checked_at: new Date().toISOString(), ...(alive === null ? {} : { alive }), ...(how ? { how } : {}) }).eq('id', m.id)
  }
  return { checked: data?.length ?? 0 }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const body = await req.json().catch(() => ({})) as { action?: string; url?: string }
  try {
    if (body.action === 'tick') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      const info = { ran_at: new Date().toISOString(), home: await safe(home), news: await safe(news), recheck: await safe(recheck) }
      await sb.from('app_settings').upsert({ key: 'cite_sync_info', value: info, updated_at: new Date().toISOString() })
      return json(info)
    }
    if (body.action !== 'look' || typeof body.url !== 'string' || body.url.length > 1000) return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    if ((await caller.rpc('is_active_member')).data !== true) return json({ error: '팀원만 할 수 있습니다.' }, 403)
    const p = await open(body.url)
    if (!p.html) return json({ error: '이 사이트는 내용을 읽지 못하게 막아 두었습니다. 직접 적어 주세요.', blocked: true }, 422)
    return json(readPage(p.url, p.html))
  } catch (e) {
    if (e instanceof CiteError) return json({ error: e.message }, 400)
    console.error('cite-sync', e instanceof Error ? e.message : 'error')
    return json({ error: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 500)
  }
})

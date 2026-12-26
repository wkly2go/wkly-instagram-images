// 홈페이지 글 색인 (2026-12-25 대표 '인트라넷에서 색인작업까지 모두 완료할 수 있도록 만들오' · DB 20261225123000_search_index)
//  - tick  : 매시간 41분 예약(x-sync-key). 새 글 찾기 → 빙이 읽었는지 → 아직이면 빙에 보내기 → 네이버에 새 글 알리기 → 구글 색인 결과. 한 곳이 막혀도 나머지는 한다. 결과는 app_settings.search_index_info
//  - check : 팀원 — 글 하나를 지금 다시 확인. send 면 빙과 네이버에 한 번 더 보낸다(제목이나 내용을 고친 글)
//  홈페이지를 바꾸는 요청은 없다. 열쇠는 금고에만 있고 기록 · 답에 넣지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { BING_SLOW, bingInfo, bingLeft, bingNow, bingSend, each, EngineError, googleSite, googleSitemaps, inspect, naverSend, type Found } from './engines.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const HOST = 'www.thewklyn.com', HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_index_pages'
/** 한 시간에 구글 60건이면 하루 1,440건 — 사이트 한도 2,000건 안에서 사람이 '지금 확인'을 누를 몫을 남긴다 */
const GOOGLE_EACH = 60, BING_EACH = 40

async function secret(name: string): Promise<string | null> {
  const { data, error } = await sb.rpc('traffic_secret_get', { p_name: name })
  if (error) throw new Error('금고를 읽지 못했습니다.')
  return typeof data === 'string' && data ? data : null
}
const setting = async (key: string) => { const v = (await sb.from('app_settings').select('value').eq('key', key).maybeSingle()).data?.value; return typeof v === 'string' ? v : null }
async function googleToken(): Promise<string> {
  const [client_id, client_secret, refresh_token] = await Promise.all([setting('google_oauth_client_id'), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_ANALYTICS_REFRESH_TOKEN')])
  if (!client_id || !client_secret || !refresh_token) throw new EngineError('구글: 아직 연결하지 않았습니다.', true)
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }) })
  const b = await r.json().catch(() => ({})) as { access_token?: string }
  if (!r.ok || !b.access_token) throw new EngineError('구글: 연결이 끊겼습니다. 외부 연결에서 다시 연결해 주세요.', true)
  return b.access_token
}
async function bingKey() { const k = await secret('BING_WEBMASTER_KEY'); if (!k) throw new EngineError('빙: 아직 연결하지 않았습니다.', true); return k }
/** 홈페이지 app-ads.txt 에 둔 네이버 알림용 열쇠. 누구나 볼 수 있는 값이라 금고가 아닌 설정에 둔다 */
async function naverKey() { const k = await setting('indexnow_key'); if (!k) throw new EngineError('네이버: 아직 연결하지 않았습니다.', true); return k }
async function put(rows: Found[]) {
  if (!rows.length) return
  const { error } = await sb.rpc('search_index_put', { p_rows: rows })
  if (error) throw new Error('저장하지 못했습니다.')
}
async function pull() {
  const [key, pub] = await Promise.all([secret('HOME_TRAFFIC_KEY'), setting('homepage_publishable_key')])
  if (!key || !pub) throw new EngineError('홈페이지: 아직 연결하지 않았습니다.')
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new EngineError(`홈페이지 목록 오류 ${r.status}`)
  const b = await r.json() as { sitemap_at: string; sitemap_urls: number; pages: unknown[] }
  const { data, error } = await sb.rpc('search_index_sync', { p_pages: b.pages })
  if (error) throw new Error('목록을 저장하지 못했습니다.')
  return { sitemap_at: b.sitemap_at, sitemap_urls: b.sitemap_urls, added: data as number }
}
type Work = { google: string[]; bing_check: string[]; bing_send: string[]; naver_send: string[] }
async function work(): Promise<Work> {
  const { data, error } = await sb.rpc('search_index_work', { p_google: GOOGLE_EACH, p_bing: BING_EACH })
  if (error) throw new Error('할 일을 읽지 못했습니다.')
  return data as Work
}
async function safe<T extends object>(run: () => Promise<T>): Promise<T & { ok: boolean; error?: string }> {
  try { const r = await run(); return { ...r, ok: !(r as { error?: string }).error } } catch (e) {
    if (!(e instanceof EngineError)) console.error('search-index', e instanceof Error ? e.message : 'error')
    return { ok: false, error: e instanceof EngineError ? e.message : '처리하지 못했습니다.' } as T & { ok: boolean; error: string }
  }
}
async function tick() {
  const until = Date.now() + 100_000
  const home = await safe(pull)
  const todo = await work()
  const [google, bing, naver, world] = await Promise.all([
    safe(async () => {
      const token = await googleToken(), site = await googleSite(token, HOST)
      const maps = await googleSitemaps(token, site)
      const r = await each(todo.google, 6, until, u => inspect(token, site, u))
      await put(r.done)
      return { checked: r.done.length, maps, ...(r.error ? { error: r.error } : {}) }
    }),
    safe(async () => {
      const key = await bingKey()
      const r = await each(todo.bing_check, 1, until, u => bingInfo(key, HOST, u), 1500)
      await put(r.done)
      const left = await bingLeft(key, HOST), send = (await work()).bing_send.slice(0, left)
      if (send.length) { await bingSend(key, HOST, send); await put(send.map(url => ({ url, bing_sent_at: new Date().toISOString() }))) }
      return { checked: r.done.length, sent: send.length, left: left - send.length, ...(r.error && r.error !== BING_SLOW ? { error: r.error } : {}) }
    }),
    safe(async () => {
      const key = await naverKey()
      if (!todo.naver_send.length) return { sent: 0 }
      const status = await naverSend(key, HOST, todo.naver_send)
      await put(todo.naver_send.map(url => ({ url, naver_sent_at: new Date().toISOString() })))
      return { sent: todo.naver_send.length, status }
    }),
    // 같은 새 글을 외국 검색에도(빙 · 야후 · 얀덱스). 빙 API 의 하루 한도를 쓰지 않는다
    safe(async () => {
      if (!todo.naver_send.length) return { sent: 0 }
      // 네이버가 막혀 같은 글이 다시 나와도 빙에는 한 번만
      const { data, error } = await sb.from('search_index_pages').select('url').in('url', todo.naver_send).is('bing_sent_at', null)
      if (error) throw new Error('목록을 읽지 못했습니다.')
      const urls = (data as { url: string }[]).map(x => x.url)
      if (!urls.length) return { sent: 0 }
      const status = await bingNow(await naverKey(), HOST, urls)
      await put(urls.map(url => ({ url, bing_sent_at: new Date().toISOString() })))
      return { sent: urls.length, status }
    }),
  ])
  const info = { ran_at: new Date().toISOString(), home, google, bing, naver, world }
  await sb.from('app_settings').upsert({ key: 'search_index_info', value: info, updated_at: info.ran_at })
  return info
}
/** 글 하나를 지금. 확인한 결과와 막힌 까닭을 함께 돌려준다 */
async function check(url: string, send: boolean) {
  const [google, bing, naver] = await Promise.all([
    safe(async () => { const token = await googleToken(); await put([await inspect(token, await googleSite(token, HOST), url)]); return {} }),
    safe(async () => {
      const key = await bingKey()
      if (send) {
        // 웹마스터 API 의 하루 한도를 다 썼으면 IndexNow 로
        if (await bingLeft(key, HOST)) await bingSend(key, HOST, [url]); else await bingNow(await naverKey(), HOST, [url])
        await put([{ url, bing_sent_at: new Date().toISOString() }])
      } else await put([await bingInfo(key, HOST, url)])
      return {}
    }),
    safe(async () => { if (send) { await naverSend(await naverKey(), HOST, [url]); await put([{ url, naver_sent_at: new Date().toISOString() }]) } return {} }),
  ])
  return { errors: [google.error, bing.error, naver.error].filter(Boolean) }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const body = await req.json().catch(() => ({})) as { action?: string; url?: string; send?: boolean }
  try {
    if (body.action === 'tick') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await tick())
    }
    if (body.action !== 'check' || typeof body.url !== 'string') return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    // 목록에 있는 글만 — 팀원이 아니면 이 표가 비어 보인다
    if (!(await caller.from('search_index_pages').select('url').eq('url', body.url).eq('listed', true).maybeSingle()).data) return json({ error: '색인 목록에 없는 글입니다.' }, 403)
    return json(await check(body.url, body.send === true))
  } catch (e) { console.error('search-index', e instanceof Error ? e.message : 'error'); return json({ error: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 500) }
})

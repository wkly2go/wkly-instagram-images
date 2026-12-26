// 매일 성과 자료 모으기 (2026-12-25 · DB 20261225050000_traffic_metrics)
//  - tick    : 매일 09:25 예약(x-sync-key). 곳마다 따로 받아 한 곳이 막혀도 나머지는 저장. 결과는 app_settings.traffic_sync_info
//  - connect : 관리자 — 구글 애널리틱스 · 서치 콘솔 읽기 연결 (구글 로그인 코드 → 갱신 토큰을 금고에)
//  모두 읽기만. 광고 · 게시물 · 홈페이지를 바꾸는 요청은 없다. 열쇠는 금고에만 있고 기록 · 답에 넣지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { addDays, asArt, bing, chatgptAds, findProperty, ga4, gsc, kstDay, metaAds, SourceError, youtube, type Row } from './sources.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const HOST = 'www.thewklyn.com', GA_PROPERTY = '541574643'
// 측정 번호는 아트리어 홈페이지 소스에 공개된 값
const ART_HOST = 'www.arteriors.co.kr', ART_TAG = 'G-D0V3H0YGRC'
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_traffic_day'
const SCOPES = ['https://www.googleapis.com/auth/analytics.readonly', 'https://www.googleapis.com/auth/webmasters.readonly']

async function secret(name: string): Promise<string | null> {
  const { data, error } = await sb.rpc('traffic_secret_get', { p_name: name })
  if (error) throw new Error('금고를 읽지 못했습니다.')
  return typeof data === 'string' && data ? data : null
}
async function app() {
  const [{ data }, sec] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle(), secret('GOOGLE_CLIENT_SECRET')])
  if (typeof data?.value !== 'string' || !sec) throw new SourceError('회사 구글 로그인 연결이 먼저 필요합니다. (드라이브 설정)')
  return { client_id: data.value, client_secret: sec }
}
async function google(name: string, what: string): Promise<string> {
  const refresh = await secret(name)
  if (!refresh) throw new SourceError(`${what}: 아직 연결하지 않았습니다.`)
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...await app(), refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await r.json().catch(() => ({})) as { access_token?: string }
  if (!r.ok || !b.access_token) throw new SourceError(`${what}: 연결이 끊겼습니다. 다시 연결해 주세요.`)
  return b.access_token
}

/** 홈페이지가 스스로 적는 방문 기록의 하루 합계 (사람을 알 수 있는 값은 오지 않는다) */
async function home(day: string): Promise<Row[]> {
  const [key, pub] = await Promise.all([secret('HOME_TRAFFIC_KEY'), sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle()])
  if (!key || typeof pub.data?.value !== 'string') throw new SourceError('홈페이지 방문 기록: 아직 연결하지 않았습니다.')
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub.data.value, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, p_day: day }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new SourceError(`홈페이지 방문 기록 오류 ${r.status}`)
  return ((await r.json()) as Omit<Row, 'day' | 'source'>[]).map(x => ({ ...x, day, source: 'home' }))
}

type Result = { ok: boolean; rows: number; last: string | null; error?: string; fix?: string; active?: number }
function failed(e: unknown): Result {
  const known = e instanceof SourceError
  if (!known) console.error('traffic-sync', e instanceof Error ? e.name : 'error')
  return { ok: false, rows: 0, last: null, error: known ? e.message : '받지 못했습니다.', ...(known && e.fix ? { fix: e.fix } : {}) }
}
async function tick() {
  const today = kstDay(), last = addDays(today, -1)
  const each = async (get: () => Promise<Row[] | { rows: Row[]; active: number }>): Promise<Result> => {
    try {
      const got = await get(), rows = Array.isArray(got) ? got : got.rows
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sb.from('traffic_metrics').upsert(rows.slice(i, i + 500).map(r => ({ ...r, measured_at: new Date().toISOString() })), { onConflict: 'day,source,dim,name' })
        if (error) throw new Error('저장하지 못했습니다.')
      }
      return { ok: true, rows: rows.length, last: rows.reduce<string | null>((a, r) => (!a || r.day > a ? r.day : a), null), ...(Array.isArray(got) ? {} : { active: got.active }) }
    } catch (e) { return failed(e) }
  }
  const { data: ad } = await sb.from('ad_autopilot_settings').select('meta_account_id').eq('id', 1).maybeSingle()
  // 아트리어 애널리틱스 속성 번호 — 아직 모르면 볼 수 있는 것 가운데서 찾아 적어 둔다(권한이 생긴 다음 날 아침 저절로 이어짐)
  const { data: art } = await sb.from('app_settings').select('value').eq('key', 'ga4_property_art').maybeSingle()
  const [h, g, s, ga, sa, b, y, m] = await Promise.all([
    // 빠진 날이 있어도 채워지게 이틀치
    each(async () => [...await home(addDays(today, -2)), ...await home(last)]),
    each(async () => { const t = await google('GOOGLE_ANALYTICS_REFRESH_TOKEN', '구글 애널리틱스'); return [...await ga4(t, GA_PROPERTY, addDays(today, -2)), ...await ga4(t, GA_PROPERTY, last)] }),
    each(async () => gsc(await google('GOOGLE_ANALYTICS_REFRESH_TOKEN', '구글 서치 콘솔'), HOST, addDays(today, -5), last)),
    each(async () => {
      const t = await google('GOOGLE_ANALYTICS_REFRESH_TOKEN', '아트리어 구글 애널리틱스')
      const id = typeof art?.value === 'string' ? art.value : await findProperty(t, ART_TAG)
      if (!id) throw new SourceError('아트리어 애널리틱스를 볼 권한이 없습니다. 아트리어 구글 애널리틱스의 관리 › 속성 액세스 관리에서 회사 구글 계정을 뷰어로 추가한 뒤 다시 확인을 눌러 주세요.', 'https://analytics.google.com/analytics/web/')
      const rows = asArt([...await ga4(t, id, addDays(today, -2)), ...await ga4(t, id, last)])
      if (id !== art?.value) await sb.from('app_settings').upsert({ key: 'ga4_property_art', value: id, updated_at: new Date().toISOString() })
      return rows
    }),
    each(async () => asArt(await gsc(await google('GOOGLE_ANALYTICS_REFRESH_TOKEN', '아트리어 구글 서치 콘솔'), ART_HOST, addDays(today, -5), last))),
    each(async () => { const k = await secret('BING_WEBMASTER_KEY'); if (!k) throw new SourceError('빙: 아직 연결하지 않았습니다.'); return bing(k, HOST, addDays(today, -14)) }),
    each(async () => youtube(await google('YOUTUBE_REFRESH_TOKEN', '유튜브 분석'), addDays(today, -5), last)),
    each(async () => { const k = await secret('META_ADS_TOKEN'); if (!k || !ad?.meta_account_id) throw new SourceError('메타 광고: 아직 연결하지 않았습니다.'); return metaAds(k, ad.meta_account_id, addDays(today, -7), today) }),
  ])
  const c = await (async (): Promise<Result> => {
    try {
      const k = await secret('CHATGPT_ADS_KEY')
      if (!k) throw new SourceError('ChatGPT 광고: 아직 연결하지 않았습니다.')
      const rows = await chatgptAds(k, addDays(today, -7), last)
      if (rows.length) {
        const { error } = await sb.from('ad_daily').upsert(rows.map(r => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: 'date,platform,campaign' })
        if (error) throw new Error('저장하지 못했습니다.')
      }
      return { ok: true, rows: rows.length, last: rows.reduce<string | null>((a, r) => (!a || r.date > a ? r.date : a), null) }
    } catch (e) { return failed(e) }
  })()
  const info = { ran_at: new Date().toISOString(), home: h, ga4: g, gsc: s, ga4_art: ga, gsc_art: sa, bing: b, youtube: y, meta_ad: m, chatgpt_ad: c }
  await sb.from('app_settings').upsert({ key: 'traffic_sync_info', value: info, updated_at: new Date().toISOString() })
  return info
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const body = await req.json().catch(() => ({})) as { action?: string; code?: string }
  try {
    if (body.action === 'tick') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await tick())
    }
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    if (body.action !== 'connect') return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    if ((await caller.rpc('is_admin')).data !== true) return json({ error: '관리자만 연결할 수 있습니다.' }, 403)
    if (!body.code) return json({ error: '구글 로그인을 마치지 못했습니다.' }, 400)
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...await app(), code: body.code, redirect_uri: 'postmessage', grant_type: 'authorization_code' }) })
    const t = await r.json().catch(() => ({})) as { refresh_token?: string; scope?: string }
    if (!r.ok) return json({ error: '구글에 연결하지 못했습니다. 다시 눌러 주세요.' }, 400)
    if (!SCOPES.every(s => t.scope?.split(' ').includes(s))) return json({ error: '허용하지 않은 항목이 있습니다. 다시 눌러 모두 허용해 주세요.' }, 400)
    if (!t.refresh_token) return json({ error: '구글이 계속 쓸 권한을 주지 않았습니다. 다시 눌러 주세요.' }, 400)
    const { error } = await sb.rpc('traffic_google_token_set', { p_value: t.refresh_token })
    if (error) return json({ error: '연결을 저장하지 못했습니다.' }, 500)
    return json(await tick())
  } catch (e) { return json({ error: e instanceof SourceError ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 400) }
})

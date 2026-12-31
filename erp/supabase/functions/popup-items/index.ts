// 홈페이지 팝업 아이템을 인트라넷 표 popup_items 에 모은다 (2026-12-31 · DB 20261231233000_popup_item_db · 홈페이지 DB homepage/wkly_item_feed.sql)
//  - tick : 20분마다 예약(x-sync-key) — 최근 두 주를 맞추고, 지난 글은 한 번에 한 달씩 거슬러 채운 뒤, 글 화면 몇 개에서 아이템 이름과 원본 사진 주소를 읽는다
//  AI 를 부르지 않는다. 홈페이지에는 아무것도 쓰지 않는다. 읽는 곳은 회사 홈페이지의 공개된 글뿐이다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { imagesOf, readPage, toRow, type Feed } from './rules.ts'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_item_feed', SITE = 'https://www.thewklyn.com', FIRST = '2026-06-01', PAGES = 20
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Error(`${name}: ${error.message}`)
  return data as T
}
const setting = async <T>(key: string): Promise<T | undefined> => { const r = await sb.from('app_settings').select('value').eq('key', key).maybeSingle(); if (r.error) throw new Error('설정'); return r.data?.value as T | undefined }
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)

async function sync(key: string, pub: string, from: string, to: string): Promise<number> {
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, p_from: from, p_to: to }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`홈페이지 ${r.status}`)
  const rows = (await r.json() as Feed[]).map(toRow)
  return rows.length ? rpc<number>('popup_items_put', { p_rows: rows, p_from: from, p_to: to }) : 0
}
async function page(url: string): Promise<string> {
  const at = new URL(url)
  if (at.origin !== SITE) throw new Error('다른 주소')
  const r = await fetch(at, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WklyIntranet/1.0)', 'Accept-Language': 'ko' }, redirect: 'error', signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(`글 화면 ${r.status}`)
  return r.text()
}
/** 글 화면에서 이름과 원본 사진을 읽는다. 어느 화면에나 있는 그림(로고 등)은 뺀다 */
async function read(until: number): Promise<{ read: number; bad: number }> {
  // 홈페이지가 답하지 않는 날에 읽을 기회(세 번)를 쓰지 않게 이것부터 읽는다
  const common = imagesOf(await page(`${SITE}/inquiry`)), list = await rpc<{ idx: number; url: string; summary: string }[]>('popup_items_next', { p_n: PAGES })
  let n = 0, bad = 0
  for (const x of list) {
    if (Date.now() > until) break
    try {
      const got = readPage(await page(x.url), x.summary, common)
      const { error } = await sb.from('popup_items').update({ ...(got.heading ? { heading: got.heading, ...(got.body ? { body: got.body } : {}) } : {}), ...(got.photo ? { photo: got.photo } : {}), ...(got.credit ? { credit: got.credit.slice(0, 80) } : {}), ...(got.heading && got.photo ? { read_at: new Date().toISOString() } : {}), updated_at: new Date().toISOString() }).eq('idx', x.idx)
      if (error) throw new Error(error.message)
      if (got.heading && got.photo) n++
      else bad++
    } catch (e) { bad++; console.error('popup-items', x.idx, e instanceof Error ? e.message : 'error') }
  }
  return { read: n, bad }
}
async function tick() {
  const until = Date.now() + 75_000, today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const [key, pub, info] = await Promise.all([rpc<string | null>('traffic_secret_get', { p_name: 'HOME_TRAFFIC_KEY' }), setting<string>('homepage_publishable_key'), setting<{ back?: string }>('popup_items_info')])
  if (!key || typeof pub !== 'string') throw new Error('홈페이지가 연결되어 있지 않습니다.')
  const near = await sync(key, pub, plus(today, -13), today)
  // back 의 하루 앞까지 아직 채우지 않은 지난 글
  let back = info?.back ?? plus(today, -13)
  if (back > FIRST) { const to = plus(back, -1), from = [plus(to, -30), FIRST].sort()[1]; await sync(key, pub, from, to); back = from }
  const { error } = await sb.from('app_settings').upsert({ key: 'popup_items_info', value: { at: new Date().toISOString(), back }, updated_at: new Date().toISOString() })
  if (error) throw new Error(error.message)
  return { near, back, ...await read(until) }
}
Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
    if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
    return json(await tick())
  } catch (e) { console.error('popup-items', e instanceof Error ? e.message : 'error'); return json({ error: '팝업 아이템을 모으지 못했습니다.' }, 500) }
})

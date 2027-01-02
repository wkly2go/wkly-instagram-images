// 아티스트 일정 모으기 (2027-01-02 대표 · DB 20270102080000_artist_schedule · 읽기 규칙 rules.ts · 화면 StarDesk)
//  - tick : 매일 06:40 예약(x-sync-key)
//  - now  : 제작 담당자나 검수자가 '지금 다시 모으기'를 누를 때. 8분 안에 본 곳은 건너뜀
//  공개된 일정을 읽기만 한다. 로그인하거나 막아 둔 곳을 돌아서 읽지 말 것 · 취재 일정을 저절로 만들지 말 것 · AI 를 부르지 말 것
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { safeUrl } from '../connect/mcp.ts'
import { robotsAllowed } from '../sales-contact-discovery/handler.ts'
import { read, type Source } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!, quiet = { auth: { persistSession: false, autoRefreshToken: false } }
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, quiet)
/** 화면에 그대로 보여도 되는 말 */
class Told extends Error { constructor(m: string, public status = 400) { super(m) } }
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) { console.error('artist-schedule', name, error.message); throw new Told('일정을 저장하지 못했습니다. 잠시 뒤 다시 해 주세요.', 503) }
  return data as T
}
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
const MAX = 5_000_000

async function get(url: string): Promise<{ status: number; text: string }> {
  let at = safeUrl(url)
  for (let i = 0; i < 4; i++) {
    const r = await fetch(at, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; source-check)', 'Accept-Language': 'ko' }, signal: AbortSignal.timeout(20_000) })
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null
    if (to) { await r.body?.cancel(); at = safeUrl(new URL(to, at).href); continue }
    if (!r.ok || !r.body) { await r.body?.cancel(); return { status: r.status, text: '' } }
    const parts: Uint8Array[] = []
    let size = 0
    for await (const c of r.body) { parts.push(c); if ((size += c.length) > MAX) throw new Told('자료가 너무 큽니다.') }
    return { status: 200, text: await new Blob(parts as BlobPart[]).text() }
  }
  throw new Told('주소가 계속 다른 곳으로 넘어갑니다.')
}
/** 사이트가 적어 둔 수집 규칙. 기다리라고 한 시간도 지킨다 */
async function waitFor(origin: string, path: string): Promise<number> {
  const r = await get(`${origin}/robots.txt`)
  if (r.status === 404 || r.status === 410) return 1
  if (r.status !== 200) throw new Told('사이트의 수집 규칙을 확인하지 못했습니다.')
  if (/^\s*</.test(r.text)) return 1 // 규칙 파일이 없어 첫 화면이 나온 것
  const delay = Math.max(1, ...[...r.text.matchAll(/^\s*crawl-delay:\s*([\d.]+)/gim)].map(m => Number(m[1])))
  if (delay > 15 || !robotsAllowed(r.text.replace(/^\s*crawl-delay:.*$/gim, ''), path)) throw new Told('사이트가 자동으로 모으는 것을 허락하지 않습니다.')
  return delay
}
const sleep = (sec: number) => new Promise(r => setTimeout(r, sec * 1000))

async function gather() {
  const list = await rpc<Source[]>('star_take'), hosts = new Map<string, Source[]>()
  for (const s of list) { const o = new URL(s.url).origin; hosts.set(o, [...(hosts.get(o) ?? []), s]) }
  let ok = 0
  // 사이트끼리는 함께, 한 사이트 안에서는 하나씩
  await Promise.all([...hosts].map(async ([origin, mine]) => {
    for (const s of mine) {
      try {
        await sleep(await waitFor(origin, new URL(s.url).pathname))
        const r = await get(s.url)
        if (r.status !== 200) throw new Told(`사이트가 답하지 않았습니다 (${r.status}).`)
        let got
        try { got = read(r.text, s, today()) } catch { throw new Told('사이트의 모양이 바뀌어 읽지 못했습니다.') }
        await rpc('star_put', { p_id: s.id, p_events: got.events, p_people: got.people }); ok++
      } catch (e) {
        console.error('artist-schedule', s.id, e instanceof Error ? e.message : 'error')
        await rpc('star_fail', { p_id: s.id, p_note: e instanceof Told ? e.message : '사이트가 답하지 않았습니다.' }).catch(() => {})
      }
    }
  }))
  return { ok, tried: list.length }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
    if (!want || req.headers.get('x-sync-key') !== want) {
      const auth = req.headers.get('authorization') ?? ''
      const { data } = /^Bearer \S+$/i.test(auth) ? await createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { ...quiet, global: { headers: { Authorization: auth } } }).rpc('news_member') : { data: false }
      if (data !== true) throw new Told('제작 담당자와 검수자만 할 수 있습니다.', 403)
    }
    return json(await gather())
  } catch (e) { return json({ error: e instanceof Told ? e.message : '일정을 모으지 못했습니다. 잠시 뒤 다시 해 주세요.' }, e instanceof Told ? e.status : 500) }
})

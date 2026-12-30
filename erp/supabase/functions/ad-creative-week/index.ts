// 다음 주 광고 소재 초안 (2026-12-25 대표 '시작, 주 1회 승인' · DB 20261226010000_ad_batches · 규칙 rules.ts · week.ts)
//  - tick : 금요일 아침 예약(x-sync-key). 켜져 있고 다음 주 묶음이 없으면 만든다
//  - make : 관리자가 지금 만든다
//  초안을 표에 넣는 데까지만 한다. 매체에 올리거나 광고를 켜거나 예산을 바꾸는 호출을 넣지 말 것
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { SpareError, withSpare } from '../_spare/spare.ts'
import { again, call, collect, freshFirst, lacking, MODEL, nextMonday, request, resultLines, sumUp, type Daily, type Idea, type Item, type WeekPhoto } from './week.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

/** 화면에 그대로 보여도 되는 말 */
class Told extends Error {}
const said = (e: unknown) => (e instanceof Told || e instanceof SpareError ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
const log = (e: unknown) => {
  if (e instanceof Anthropic.APIError) console.error('ad-creative-week', 'AI', e.status, e.message.slice(0, 200))
  else if (!(e instanceof Told)) console.error('ad-creative-week', e instanceof Error ? e.name : 'error')
}
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Told(error.message)
  return data as T
}
/** asked: 사람이 누른 것인지. 예약에서는 거짓 */
async function closed(asked: boolean): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'ad-creative-week', p_asked: asked })])
  if ((month.data as { spare?: boolean } | null)?.spare) return '' // 한도에 닿아도 사람이 누른 일은 무료 AI 로 잇는다 (_spare/spare.ts)
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  const m = month.data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}

const TRIES = 3
async function compose(week: string, asked: boolean): Promise<{ items: Item[]; usd: number }> {
  const [ph, before, seen, ads, rate] = await Promise.all([
    sb.from('ad_photos').select('id,title,source,origin,image_url,width,height,has_text,active').eq('active', true).order('created_at').limit(300),
    sb.from('ad_batch_items').select('title,photo_id').limit(300),
    sb.from('ad_batches').select('decide_note').eq('status', '돌려보냄').neq('decide_note', '').order('decided_at', { ascending: false }).limit(3),
    sb.from('ad_daily').select('platform,campaign,impressions,clicks').gte('date', new Date(Date.now() - 28 * 86_400_000).toISOString().slice(0, 10)).limit(1000),
    sb.from('ai_model_rates').select('input_usd,output_usd').eq('model', MODEL).maybeSingle()])
  if (ph.error || before.error) throw new Told('사진 목록을 읽지 못했습니다.')
  if (!ph.data.length) throw new Told('광고에 쓸 수 있는 사진이 없습니다. 제작 › 광고 소재에서 사진을 확인해 주세요.')
  const past = before.data.map(x => x.title as string), photos = freshFirst(ph.data as WeekPhoto[], before.data.map(x => x.photo_id as string)).slice(0, 24)
  const ask = request(photos, resultLines(sumUp((ads.data ?? []) as Daily[])), past, (seen.data ?? []).map(x => x.decide_note as string))
  const client = withSpare(sb, 'ad-creative-week', new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') }), asked)
  let items: Item[] = [], usd = 0, content = ask
  for (let i = 0; i < TRIES; i++) {
    const res = await Promise.resolve(client.messages.create(call(content))).catch(e => { if (items.length) return null; throw e }) // 쓴 글이 있으면 한 번 막혀도 버리지 않는다
    if (!res) break
    usd += rate.data ? (res.usage.input_tokens * rate.data.input_usd + res.usage.output_tokens * rate.data.output_usd) / 1e6 : 0
    await sb.rpc('ai_usage_record', { p_source: 'ad-creative-week', p_agent: null, p_model: MODEL, p_input: res.usage.input_tokens, p_output: res.usage.output_tokens, p_cache_read: res.usage.cache_read_input_tokens ?? 0, p_cache_write: res.usage.cache_creation_input_tokens ?? 0, p_web: 0 })
    const out = (res.stop_reason === 'tool_use' ? res.content.find(b => b.type === 'tool_use')?.input : undefined) as { ads?: Idea[] } | undefined
    const got = collect(items, Array.isArray(out?.ads) ? out.ads : [], photos, week, past)
    items = got.items
    const need = lacking(items)
    if (!need.length || await closed(asked)) break
    content = `${ask}\n\n${again(need, got.problems)}`
  }
  return { items, usd }
}
const failed = (id: string, e: unknown) => sb.from('ad_batches').update({ status: '실패', error: said(e), updated_at: new Date().toISOString() }).eq('id', id).eq('status', '쓰는 중')
async function fill(id: string, week: string, asked: boolean) {
  try {
    const { items, usd } = await compose(week, asked)
    if (!items.length) throw new Told('규칙을 통과한 소재가 없습니다. 다시 눌러 주세요.')
    const ins = await sb.from('ad_batch_items').insert(items.map((x, i) => ({ batch_id: id, sort: i + 1, channel: x.channel, photo_id: x.photo_id, title: x.title, description: x.description, body: x.body, lines: x.lines, landing: x.landing, why: x.why })))
    if (ins.error) throw new Told('소재를 저장하지 못했습니다.')
    const need = lacking(items)
    const up = await sb.from('ad_batches').update({ status: '승인 대기', usd, error: need.length ? '규칙에 걸린 소재를 빼서 평소보다 적습니다.' : null, updated_at: new Date().toISOString() }).eq('id', id).eq('status', '쓰는 중')
    if (up.error) throw new Told('묶음을 저장하지 못했습니다.')
  } catch (e) { log(e); await failed(id, e) }
}
async function begin(by: string | null): Promise<{ id: string | null; why?: string }> {
  const stop = await closed(!!by)
  if (stop && !by) return { id: null, why: stop }
  if (stop) throw new Told(stop)
  const week = nextMonday(), r = await rpc<{ id?: string; why?: string }>('ad_batch_begin', { p_week: week, p_by: by })
  if (!r.id) { if (by) throw new Told(r.why ?? '지금은 만들 수 없습니다.'); return { id: null, why: r.why } }
  EdgeRuntime.waitUntil(fill(r.id, week, !!by))
  return { id: r.id }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const b = await req.json().catch(() => ({})) as { action?: string }
  try {
    if (b.action === 'tick') {
      const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await begin(null))
    }
    if (b.action !== 'make') return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    const authorization = req.headers.get('Authorization') ?? ''
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: { user } } = await caller.auth.getUser(authorization.replace(/^Bearer /, ''))
    if (!user) return json({ error: '로그인이 필요합니다.' }, 401)
    return json(await begin(user.id))
  } catch (e) { log(e); return json({ error: said(e) }, 400) }
})

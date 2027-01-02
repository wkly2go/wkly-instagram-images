// 분석실 (2027-01-02 대표 '우리 인스타그램과 유튜브 틱톡을 분석하는 기능을 만들어, 1주일 단위로 분석에서 나온 자료들을 다음주에 반영하는 시스템으로' · DB 20270102060000_studio_lab · 계산 rules.ts · 화면 LabDesk)
//  - tick     : 매주 월요일 09:52 예약(x-sync-key). 지난주를 분석해 lab_weeks 에 두고, 다음 주에 시험할 것을 content_improvements 에 '제안'으로 넣는다. AI 를 부르지 않는다
//  - now      : 로그인한 팀원이 '지금 다시 계산'을 누를 때. tick 과 같음
//  - research : 검수자가 '최신 트렌드 조사'를 누를 때만 AI 가 웹에서 찾는다. 서버가 그 쪽을 열어 문장을 확인한 것만 '제안'으로
//  제안까지만 한다. '반영'은 사람이 누른다(content_improve). 매체에 올리거나 광고를 바꾸는 호출을 넣지 말 것 · 예약에서 research 를 부르지 말 것
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { page, quoted } from './page.ts'
import { addDay, FEEDS, guideOf, hotOf, mondayOf, newsOf, proposals, SHORT_QUERIES, SOURCES, toTrends, TREND_SYSTEM, TREND_TOOL, trendRequest, trendWhy, weekOf, type Hot, type LabDay, type LabPost, type LabRule, type LabWeek, type News, type Research, type SourceSeen } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
/** 다른 글쓰기 함수(ad-creative-week/week.ts)와 같은 것 */
const MODEL = 'claude-sonnet-5-5'
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
/** 화면에 그대로 보여도 되는 말 */
class Told extends Error { constructor(m: string, public status = 400) { super(m) } }
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) { console.error('studio-lab', name, error.message); throw new Told('분석 자료를 읽지 못했습니다. 잠시 뒤 다시 해 주세요.', 503) }
  return data as T
}
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
interface Material { posts: LabPost[]; days: LabDay[]; rules: LabRule[]; sources: SourceSeen[]; /** 이번 주에 공식 안내나 조사에서 온 제안이 이미 있는지 */ guided: boolean }

// ── AI 없이 모으는 최신 자료. 한 곳이 막혀도 나머지는 계속
const YT = 'https://www.googleapis.com/youtube/v3/'
async function shorts(): Promise<Hot[] | null> {
  const key = await rpc<string | null>('lab_youtube_key')
  if (!key) return null
  const get = async (path: string, q: Record<string, string>) => {
    const r = await fetch(`${YT}${path}?${new URLSearchParams({ ...q, key })}`, { signal: AbortSignal.timeout(15_000) })
    if (!r.ok) { await r.body?.cancel(); throw new Error(`youtube ${r.status}`) } // 주소에 열쇠가 있어 주소는 적지 않음
    return await r.json() as { items?: { id?: { videoId?: string } }[] }
  }
  const after = new Date(Date.now() - 7 * 86400_000).toISOString()
  const found = await Promise.all(SHORT_QUERIES.map(q => get('search', { part: 'id', type: 'video', videoDuration: 'short', order: 'viewCount', publishedAfter: after, regionCode: 'KR', relevanceLanguage: 'ko', maxResults: '50', q })))
  const ids = [...new Set(found.flatMap(f => (f.items ?? []).flatMap(i => i.id?.videoId ?? [])))], list: unknown[] = []
  for (let i = 0; i < ids.length; i += 50) list.push(...((await get('videos', { part: 'snippet,statistics,contentDetails', id: ids.slice(i, i + 50).join(',') })).items ?? []))
  return hotOf(list as never)
}
async function sources(had: SourceSeen[]): Promise<SourceSeen[]> {
  return await Promise.all(SOURCES.map(async s => ({ key: s.key, seen: quoted(s.quote, await page(s.url).catch(() => '')) ? today() : had.find(h => h.key === s.key)?.seen ?? null })))
}
/** 한 곳도 읽지 못했으면 null (앞의 소식을 지우지 않음) */
async function news(): Promise<News[] | null> {
  const got = await Promise.all(FEEDS.map(async f => {
    try {
      const r = await fetch(f.url, { headers: { Accept: 'application/rss+xml, application/atom+xml, text/xml', 'User-Agent': 'Mozilla/5.0 (compatible; source-check)' }, signal: AbortSignal.timeout(12_000) })
      return r.ok ? newsOf((await r.text()).slice(0, 2_000_000), f.from, today()) : null
    } catch { return null }
  }))
  return got.every(x => x == null) ? null : got.flatMap(x => x ?? [])
}

// ── 한 주 분석
async function analyze(week: string): Promise<{ week: string; proposed: number }> {
  const m = await rpc<Material>('lab_material', { p_days: 70 })
  const result = weekOf(week, m.posts, m.days, m.rules), pool = m.posts.filter(p => p.views != null)
  const [hot, seen, fresh] = await Promise.all([shorts().catch(e => { console.error('studio-lab shorts', e instanceof Error && /^youtube \d+$/.test(e.message) ? e.message : 'failed'); return null }), sources(m.sources), news()])
  // 지난 주를 다시 계산할 때 지금의 트렌드로 덮지 않는다
  const now = week >= addDay(mondayOf(today()), -7)
  await rpc('lab_week_put', { p_week: week, p_result: result, p_hot: now ? hot : null, p_sources: seen, p_news: now ? fresh : null })
  const guide = now && !m.guided ? guideOf(seen, await rpc<string[]>('lab_titles'), today()) : null
  const list = [...(now ? proposals(result.findings, m.rules, today(), pool) : []), ...(guide ? [guide] : [])]
  const proposed = list.length ? await rpc<number>('lab_propose', { p_items: list }) : 0
  return { week, proposed }
}

// ── 사람이 누른 조사
async function closed(): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'studio-lab', p_asked: true })])
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  const s = month.data as { ok?: boolean; say?: string } | null
  return month.error || s?.ok !== true ? s?.say || 'AI 한도를 확인하지 못해 조사하지 않았습니다.' : ''
}
async function search(text: string): Promise<unknown> {
  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), maxRetries: 1 }), messages: Anthropic.MessageParam[] = [{ role: 'user', content: text }]
  for (let i = 0; i < 4; i++) {
    const res = await client.messages.stream({
      model: MODEL, max_tokens: 12_000, system: [{ type: 'text', text: TREND_SYSTEM, cache_control: { type: 'ephemeral' } }], messages, output_config: { effort: 'medium' }, tool_choice: { type: 'auto' },
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 6, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }, TREND_TOOL] as never,
    }).finalMessage()
    const u = res.usage
    await sb.rpc('ai_usage_record', { p_source: 'studio-lab', p_agent: null, p_model: MODEL, p_input: u.input_tokens, p_output: u.output_tokens, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: u.server_tool_use?.web_search_requests ?? 0 })
    const out = res.content.find(b => b.type === 'tool_use' && b.name === TREND_TOOL.name)
    if (res.stop_reason === 'tool_use' && out?.type === 'tool_use') return out.input
    if (res.stop_reason !== 'pause_turn' && res.stop_reason !== 'end_turn') break
    messages.push({ role: 'assistant', content: res.content })
    if (res.stop_reason === 'end_turn') messages.push({ role: 'user', content: `${TREND_TOOL.name} 도구로 낸다.` })
  }
  throw new Told('AI가 조사를 끝까지 하지 못했습니다.')
}
async function research(week: string, result: LabWeek) {
  const done = (r: Omit<Research, 'at'>) => rpc('lab_research_done', { p_week: week, p_research: { ...r, at: new Date().toISOString() } })
  try {
    const had = await rpc<string[]>('lab_titles'), found = toTrends(await search(trendRequest(today(), result, had)), today())
    const ok = (await Promise.all(found.map(async t => (quoted(t.quote, await page(t.url).catch(() => '')) ? [t] : [])))).flat()
    if (ok.length) await rpc('lab_propose', { p_items: ok.map(t => ({ title: t.rule, why: trendWhy(t), url: t.url, lab: null })) })
    await done({ state: '끝', note: ok.length ? '' : '근거 문장을 확인한 것이 없어 제안하지 않았습니다.', items: ok })
  } catch (e) {
    console.error('studio-lab research', e instanceof Told ? e.message : e instanceof Anthropic.APIError ? `AI ${e.status}` : e instanceof Error ? e.name : 'error')
    await done({ state: '실패', note: e instanceof Told ? e.message : '조사하지 못했습니다. 잠시 뒤 다시 해 주세요.', items: [] }).catch(() => {})
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const b = await req.json().catch(() => ({})) as { action?: string; week?: string }
    const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' }), cron = !!want && req.headers.get('x-sync-key') === want
    let reviewer = false
    if (!cron) {
      const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1], { data } = token ? await sb.auth.getUser(token) : { data: { user: null } }
      const who = data.user ? await rpc<{ member: boolean; reviewer: boolean }>('lab_who', { p_id: data.user.id }) : null
      if (!who?.member) throw new Told('로그인한 팀원만 할 수 있습니다.', 401)
      reviewer = who.reviewer
    }
    const last = addDay(mondayOf(today()), -7), week = b.week ?? last
    if (!/^20\d\d-\d\d-\d\d$/.test(week) || mondayOf(week) !== week || week > mondayOf(today())) throw new Told('분석할 주를 확인해 주세요.')
    // 자료는 70일치만 읽으므로 오래된 주를 다시 계산하면 덮여 사라진다
    if (week < addDay(mondayOf(today()), cron ? -35 : -7)) throw new Told('지난주까지만 다시 계산할 수 있습니다.')
    if (b.action === 'research') {
      if (cron || !reviewer) throw new Told('검수자와 관리자만 조사를 맡길 수 있습니다.', 403)
      const stop = await closed()
      if (stop) throw new Told(stop, 429)
      const result = await rpc<LabWeek | null>('lab_research_take', { p_week: week })
      if (!result) throw new Told('이미 조사하는 중이거나 오늘 조사했습니다.', 409)
      EdgeRuntime.waitUntil(research(week, result))
      return json({ ok: true })
    }
    if (b.action !== 'tick' && b.action !== 'now') throw new Told('모르는 요청입니다.')
    return json(await analyze(week))
  } catch (e) { return json({ error: e instanceof Told ? e.message : '분석하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, e instanceof Told ? e.status : 500) }
})

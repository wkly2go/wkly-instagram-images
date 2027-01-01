// 원고 자동 작성 (2026-12-26 대표 '제작소 원고작성 자동화도 만들어' · DB 20261226233000_auto_drafts · 규칙 rules.ts · 화면 DraftDesk)
//  15분마다 예약(x-sync-key). '자동 만들기'가 켜져 있으면 트렌드 원고 한 편과 홈페이지 글 한 편을 한 단계씩 쓴다
//  홈페이지 글은 자료를 정해진 짜임으로 옮긴다(template.ts · AI 없음). AI 는 트렌드 원고에만: 사람이 맡긴 것(asked_at)과, 'AI 팀·비용'에서 저절로 쓰기를 켜 둔 때(ai_budget.self · 20270101090000 · 그달 원고 몫까지)
//  다 쓴 트렌드 원고는 trend_articles 에 넣고(캐러셀은 auto-make 가 만든다), 홈페이지 글은 '확인 대기'로 둔다
//  쓰는 데까지만 한다. 검수에 보내거나 홈페이지 · 매체에 올리는 호출을 넣지 말 것
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { creditOf, type Item, type Popup, type Space } from '../../../src/lib/studio/autoMake.ts'
import { MONTHLY } from '../../../src/lib/studio/weekPlan.ts'
import { weeklyOf, type Row, type Weekly } from './weekly.ts'
import { captionOf, type StudioDoc } from '../../../src/lib/studio/model.ts'
import { articleText, type TrendDoc } from '../../../src/lib/studio/trendArticle.ts'
import type { Line } from '../../../src/lib/studio/weekPlan.ts'
import { MODEL } from '../ad-creative-week/week.ts'
import { writeCards } from '../trend-cards/write.ts'
import { page } from './page.ts'
import { postByRule, postHelp } from './template.ts'
import { addTopic, ARTICLE_TOOL, hostOf, makePack, nextTopic, POST, POST_TOOL, postIssues, postRequest, RESEARCH, researchRequest, short, toPost, toTopic, toTrend, TOPIC_TOOL, TOPIC_TRIES, trendIssues, trendRough, verify, WEB_MAX, WRITE, writeRequest, type Fact, type PostDoc, type Shot, type Topic } from './rules.ts'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_auto_week'
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

/** 화면에 그대로 보여도 되는 말. final 이면 다시 해도 같으니 사람에게 */
class Told extends Error { constructor(m: string, public final = false) { super(m) } }
const said = (e: unknown) => (e instanceof Told ? e.message : '쓰지 못했습니다. 잠시 뒤 저절로 다시 합니다.')
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Told(error.message)
  return data as T
}
function rows<T>(r: { data: unknown; error: unknown }, what: string): T {
  if (r.error) throw new Told(`${what}을(를) 읽지 못했습니다.`)
  return r.data as T
}
type Stage = '조사' | '확인' | '쓰기' | '카드' | '끝'
interface Draft { id: string; kind: 'trend' | 'post'; day: string; line: Line; form: string; slot_id: string | null; stage: Stage; topic: Topic | null; doc: TrendDoc | PostDoc | null; note: string; tries: number; /** 사람이 AI 에게 맡긴 때 */ asked_at: string | null }
/** 쓰는 중인 줄만 고친다. 그사이 사람이 내렸거나 다시 쓰라고 했으면 건드리지 않는다 */
const save = async (d: Draft, more: Record<string, unknown>) => {
  const r = await sb.from('auto_drafts').update({ ...more, updated_at: new Date().toISOString() }).eq('id', d.id).eq('status', '쓰는 중').select('id')
  if (r.error) throw new Told('쓴 글을 저장하지 못했습니다.')
  if (!r.data.length) throw new Told('그사이 바뀌어 멈췄습니다.')
}

const DAY = 86400_000, today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
interface Home { popups: Popup[]; spaces: Space[]; items: Item[] }
let got: Promise<Home> | null = null
const home = () => got ??= (async () => {
  const [key, pub] = await Promise.all([rpc<string | null>('traffic_secret_get', { p_name: 'HOME_TRAFFIC_KEY' }), sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle().then(r => r.data?.value)])
  if (!key || typeof pub !== 'string') throw new Told('홈페이지가 아직 연결되지 않았습니다.')
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, p_from: plus(today(), -7), p_to: plus(today(), 14) }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Told('홈페이지 자료를 읽지 못했습니다.')
  return await r.json() as Home
})()

// ── AI
async function closed(asked: boolean): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'auto-writer', p_asked: asked })])
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  const m = month.data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}
const client = () => new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), maxRetries: 1 })
const record = (u: Anthropic.Usage) => sb.rpc('ai_usage_record', { p_source: 'auto-writer', p_agent: null, p_model: MODEL, p_input: u.input_tokens, p_output: u.output_tokens, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: u.server_tool_use?.web_search_requests ?? 0 })
// 웹 검색을 쓰는 호출: 표시 하나를 달면 검색을 되풀이할 때 앞서 읽은 결과를 싸게 다시 읽는다 (답은 그대로)
/** 도구에 낸 답 하나를 받는다. 웹 검색이 길어 멈추면 이어서 부른다 */
async function ask(d: Draft, system: string, tool: { name: string }, text: string, web = false): Promise<unknown> {
  const stop = await closed(!!d.asked_at)
  if (stop) throw new Told(stop)
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: text }]
  for (let i = 0; i < 4; i++) {
    const res = await client().messages.stream({
      model: MODEL, max_tokens: 20_000, system: web ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system, messages, output_config: { effort: 'medium' }, tool_choice: { type: 'auto' },
      tools: [...(web ? [{ type: 'web_search_20260209', name: 'web_search', max_uses: WEB_MAX, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }] : []), tool] as never,
    }).finalMessage()
    await record(res.usage)
    const out = res.content.find(b => b.type === 'tool_use' && b.name === tool.name)
    if (res.stop_reason === 'tool_use' && out?.type === 'tool_use') return out.input
    if (res.stop_reason === 'refusal') throw new Told('AI가 이 주제의 글을 쓰지 않았습니다.')
    if (res.stop_reason === 'max_tokens') throw new Told('글이 길어 끝까지 쓰지 못했습니다.')
    if (out || (res.stop_reason !== 'pause_turn' && res.stop_reason !== 'end_turn')) break
    messages.push({ role: 'assistant', content: res.content })
    if (res.stop_reason === 'end_turn') messages.push({ role: 'user', content: `${tool.name} 도구로 낸다.` })
  }
  throw new Told('AI가 글을 끝까지 쓰지 못했습니다.')
}

// ── 근거 쪽 읽기
async function read(facts: Fact[]): Promise<Record<string, string>> {
  const urls = [...new Set(facts.flatMap(f => f.proofs.map(p => p.url)))].slice(0, 40), out: Record<string, string> = {}
  for (let i = 0; i < urls.length; i += 8) await Promise.all(urls.slice(i, i + 8).map(async u => { out[u] = await page(u).catch(() => '') }))
  return out
}

// ── 트렌드 원고: 한 번에 한 단계. 다음 단계를 돌려준다
const wednesday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 3
const shotsOf = (items: Item[]): Shot[] => items.filter(x => x.images.length).slice(0, 120).map(x => ({ idx: x.idx, title: x.title, by: creditOf(x.summary).replace(/^사진 (?:제공 )?/, ''), images: x.images.filter(u => u.startsWith('https://cdn.imweb.me/')).slice(0, 6) }))
/** 확인한 사실로 원고를 쓴다. 저장하지 않는다 */
async function writeTrend(d: Draft, t: Topic, until: number) {
  const shots = shotsOf((await home().catch(() => ({ items: [] as Item[] }))).items)
  // 앞 차례에 쓰다 만 원고가 있으면 거기서 고친다
  // issues 는 막는 것, rough 는 한 번만 고쳐 보는 것 (남아도 넘긴다)
  type Try = { doc: TrendDoc; issues: string[]; rough: string[] }
  const look = (doc: TrendDoc): Try => ({ doc, issues: trendIssues(doc, t.facts), rough: trendRough(doc) })
  let best: Try | null = d.doc ? look(d.doc as TrendDoc) : null
  for (let i = 0; i < 2 && (!best || best.issues.length || (i > 0 && best.rough.length)) && (!i || Date.now() < until); i++) {
    const doc: TrendDoc | null = toTrend(await ask(d, WRITE, ARTICLE_TOOL, writeRequest(d.day, t, t.facts, shots, best ? { doc: best.doc, issues: [...best.issues, ...best.rough] } : undefined) + (d.note ? `\n\n검수자의 요청: ${d.note}` : '')), { today: today(), facts: t.facts, shots })
    if (!doc) continue
    const got = look(doc)
    if (!best || got.issues.length < best.issues.length || (got.issues.length === best.issues.length && got.rough.length <= best.rough.length)) best = got
  }
  return best
}
async function trendStep(d: Draft, until: number): Promise<Partial<Draft> | null> {
  if (d.stage === '조사') {
    const [posts, drafts, items] = await Promise.all([
      sb.from('search_index_pages').select('title').eq('kind', 'trend').eq('lang', 'ko').limit(300), sb.from('auto_drafts').select('title,topic').eq('kind', 'trend').neq('id', d.id).limit(200), home().then(h => h.items).catch(() => [] as Item[])])
    const used = [...rows<{ title: string | null }[]>(posts, '지난 트렌드 글').map(x => x.title), ...rows<{ title: string; topic: Topic | null }[]>(drafts, '지난 원고').map(x => x.topic?.topic ?? x.title)].filter((t): t is string => !!t)
    const old = d.topic, failed = old?.failed ?? [], more = old?.lack ? old : null
    const t = toTopic(await ask(d, RESEARCH, TOPIC_TOOL, researchRequest({ day: d.day, today: today(), used, ours: shotsOf(items).slice(0, 60).map(x => x.title), meme: wednesday(d.day), failed, blocked: old?.blocked, more }) + (d.note ? `\n\n검수자의 요청: ${d.note}` : ''), true))
    if (!t) throw new Told('주제를 정하지 못했습니다.')
    return { stage: '확인', topic: { ...(more ? addTopic(more, t) : t), failed, blocked: old?.blocked ?? [], calls: (old?.calls ?? failed.length) + 1 } }
  }
  const t = d.topic
  if (!t) return { stage: '조사' }
  if (d.stage === '확인') {
    const pages = await read(t.facts), facts = verify(t.facts, pages), why = short(t, facts), shut = [...new Set(Object.keys(pages).filter(u => !pages[u]).map(hostOf))]
    if (why) console.error('auto-writer', '확인', why, '열지 못한 곳', shut.join(' '))
    if (!why) return { stage: '쓰기', topic: { ...t, facts }, doc: null }
    const next = nextTopic(t, facts, why, shut)
    if (!next) throw new Told(`자료를 ${TOPIC_TRIES}번 찾았지만 근거가 모자랍니다. 마지막 주제 '${t.topic}': ${why}`, true)
    return { stage: '조사', topic: next }
  }
  if (d.stage === '쓰기') {
    const best = await writeTrend(d, t, until)
    if (!best) throw new Told('원고를 끝까지 쓰지 못했습니다.')
    if (best.issues.length) { await save(d, { doc: best.doc, title: best.doc.title.slice(0, 200), checks: best.issues }); throw new Told('원고에 고칠 것이 남아 다시 씁니다.') }
    return { stage: '카드', doc: best.doc }
  }
  const doc = d.doc as TrendDoc, made = await writeCards(client(), articleText(doc), record, () => closed(!!d.asked_at))
  if (!made || made.issues.length) { if (made) await save(d, { checks: made.issues }); throw new Told('카드 글에 고칠 것이 남아 다시 씁니다.') }
  await rpc('auto_draft_article', { p_id: d.id, p_doc: { ...doc, cards: made.cards } })
  return null
}
async function trend(d: Draft, until: number) {
  for (let now: Draft = d; ;) {
    const next = await trendStep(now, until)
    if (!next) return
    const more = Date.now() < until && next.stage !== '조사'
    // 한 단계를 마쳤으니 실패 횟수를 되돌린다. 시간이 모자라면 다음 차례에 이어서 한다
    await save(now, { ...next, ...(next.doc ? { title: (next.doc as TrendDoc).title.slice(0, 200) } : next.topic ? { title: next.topic.topic } : {}), error: '', checks: [], tries: more ? 1 : 0, ...(more ? {} : { status: '대기' }) })
    if (!more) return
    now = { ...now, ...next }
  }
}

// ── 홈페이지 글
async function post(d: Draft, until: number) {
  const slot = rows<{ used: string[]; studio_id: string | null; job_id: string | null; review_id: string | null; meal: { ad?: boolean } | null } | null>(await sb.from('auto_slots').select('used,studio_id,job_id,review_id,meal').eq('id', d.slot_id!).maybeSingle(), '자리')
  if (!slot) throw new Told('콘텐츠가 없어졌습니다.', true)
  const [item, job, h, sent] = await Promise.all([
    slot.studio_id ? sb.from('studio_items').select('series,doc').eq('id', slot.studio_id).maybeSingle().then(r => rows<{ series: Parameters<typeof captionOf>[0]; doc: StudioDoc } | null>(r, '콘텐츠')) : null,
    slot.job_id ? sb.from('video_edit_jobs').select('plan').eq('id', slot.job_id).maybeSingle().then(r => rows<{ plan: Parameters<typeof makePack>[0]['plan'] } | null>(r, '릴스')) : null, home(),
    slot.review_id ? sb.from('content_reviews').select('caption').eq('id', slot.review_id).maybeSingle().then(r => rows<{ caption: string } | null>(r, '검수 건')) : null])
  let items = h.items, week: Weekly | null = null
  if (d.line === 'howto') {
    // HOW TO 위클리는 홈페이지에 사진 주소가 없는 아이템도 쓰므로 모아 둔 표에서 읽는다
    const got = rows<{ idx: number; popup: string; cat: string; heading: string | null; body: string; photo: string | null }[]>(await sb.from('popup_items').select('idx,popup,cat,heading,body,photo').in('idx', slot.used.filter(x => /^\d+$/.test(x))), '팝업 아이템')
    items = [...items.filter(x => !got.some(g => g.idx === x.idx)), ...slot.used.flatMap(k => got.filter(g => String(g.idx) === k)).map(g => ({ idx: g.idx, title: g.popup, cat: g.cat, summary: `${g.heading ?? ''}\n${g.body}`, images: g.photo ? [g.photo] : [] }))]
    // 홈페이지 글은 고른 것만이 아니라 그 기간 전체를 앞선 네 주와 견준다
    const all: Row[] = [], since = new Date(Date.parse(d.form === MONTHLY ? `${d.day.slice(0, 7)}-01` : d.day) - 42 * 864e5).toISOString().slice(0, 10)
    for (let i = 0; got.length; i += 1000) {
      const some = rows<Row[]>(await sb.from('popup_items').select('idx,popup,cat,heading,body,week,posted_on').gte('posted_on', since).lte('posted_on', d.day).order('idx').range(i, i + 999), '팝업 아이템')
      all.push(...some)
      if (some.length < 1000) break
    }
    week = weeklyOf(all, slot.used, d.form, d.day)
  }
  const pack = makePack({ line: d.line, form: d.form, used: slot.used, ad: !!slot.meal?.ad, doc: item?.doc, caption: item ? captionOf(item.series, item.doc) : sent?.caption ?? '', plan: job?.plan, ...h, items, week })
  if (!d.asked_at) {
    const doc = postByRule(pack), checks = postHelp(pack, postIssues(doc, pack))
    return save(d, { doc, title: doc.title.slice(0, 200), checks, status: checks.length ? '고칠 것' : '확인 대기', stage: '끝', error: '', note: '', tries: 0 })
  }
  if (pack.text.length < 200) throw new Told('글로 풀 자료가 모자랍니다.', true)
  let best: { doc: PostDoc; issues: string[] } | null = d.doc && !d.note ? { doc: d.doc as PostDoc, issues: postIssues(d.doc as PostDoc, pack) } : null
  for (let i = 0; i < 3 && (!best || best.issues.length) && (!i || Date.now() < until); i++) {
    const doc: PostDoc | null = toPost(await ask(d, POST, POST_TOOL, postRequest(pack, d.note, best ?? undefined)), pack)
    if (!doc) continue
    const issues = postIssues(doc, pack)
    if (!best || issues.length <= best.issues.length) best = { doc, issues }
  }
  if (!best) throw new Told('글을 끝까지 쓰지 못했습니다.')
  if (best.issues.length && d.tries < 3) { await save(d, { doc: best.doc, title: best.doc.title.slice(0, 200), checks: best.issues, note: '' }); throw new Told('글에 고칠 것이 남아 다시 씁니다.') }
  await save(d, { doc: best.doc, title: best.doc.title.slice(0, 200), checks: best.issues, status: best.issues.length ? '고칠 것' : '확인 대기', stage: '끝', error: '', note: '', tries: 0 })
}

async function run(list: Draft[]) {
  const until = Date.now() + 45_000
  await Promise.all(list.map(d => (d.kind === 'trend' ? trend(d, until) : post(d, until)).catch(async e => {
    console.error('auto-writer', d.kind, d.stage, e instanceof Told ? e.message : e instanceof Anthropic.APIError ? `AI ${e.status}` : e instanceof Error ? e.name : 'error')
    await save(d, { status: (e instanceof Told && e.final) || d.tries >= 3 ? '고칠 것' : '대기', error: said(e).slice(0, 300) }).catch(() => {})
  })))
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
    if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
    const b = await req.json().catch(() => ({})) as { action?: string; id?: string; check?: boolean }
    // 앞서 쓴 트렌드 원고의 확인한 사실로 새로 써서 돌려준다. 저장하지 않는다 (규칙을 고친 뒤 견주기용 · 예약에서 부르지 말 것)
    if (b.action === 'rehearse') {
      const d = rows<Draft | null>(await sb.from('auto_drafts').select('*').eq('id', String(b.id ?? '')).eq('kind', 'trend').maybeSingle(), '원고')
      if (!d?.topic?.facts.length || !d.doc) throw new Told('견줄 원고가 없습니다.')
      const facts = d.topic.facts, before = { doc: d.doc as TrendDoc, issues: trendIssues(d.doc as TrendDoc, facts), rough: trendRough(d.doc as TrendDoc) }
      if (b.check) return json({ before }) // AI 없이 검사만
      got = null
      return json({ before, after: await writeTrend({ ...d, doc: null, asked_at: new Date().toISOString() }, d.topic, Date.now() + 45_000) })
    }
    if (!await rpc<boolean>('auto_week_on', { p_kind: 'make' })) return json({ n: 0 })
    // 홈페이지 글은 AI 를 못 쓰는 동안에도 쓴다
    const [self, asked] = await Promise.all([closed(false), closed(true)])
    got = null
    const list = await rpc<Draft[]>('auto_drafts_take', { p_trend: !self, p_asked: !asked })
    if (list.length) EdgeRuntime.waitUntil(run(list))
    return json({ n: list.length })
  } catch (e) { return json({ error: said(e) }, 400) }
})

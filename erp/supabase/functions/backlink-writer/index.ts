// 백링크 기사 쓰기 (2026-12-25 · DB 20261225220000_backlink_articles · 규칙 rules.ts)
//  - tick    : 낮에 한 시간마다 예약(x-sync-key). 켜져 있으면 차례가 된 매체의 글 한 편을 쓴다. 올린 글의 링크도 한 주에 한 번 본다
//  - write   : 검수자가 매체를 골라 지금 쓴다
//  - rehearse: 앞서 쓴 글의 자료로 새로 써서 돌려준다(x-sync-key). 저장하지 않는다 (규칙을 고친 뒤 견주기용)
//  - revise  : 검수자의 말대로 다시 쓴다
//  - save · approve · unapprove · posted · drop : 사람이 고치기 · 승인 · 승인 거두기 · 올린 주소 적기 · 내리기
//  매체에 글을 올리거나 신청하거나 로그인하는 호출을 넣지 말 것(자동으로 링크를 만드는 일은 구글 스팸 정책 위반). 사람이 승인하고 사람이 올린다
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { SpareError, withSpare } from '../_spare/spare.ts'
import { blocked, call, dueOutlet, endsIn, FIX_MAX, fixRequest, headRead, idxOf, inspect, linkFor, links, linkState, MODEL, pageText, pickArea, pickLead, pickSpace, pickTrend, popupPeriod, postedUrl, rough, seoulDay, signed, systemPrompt, writeRequest, type Check, type Draft, type Fact, type Outlet, type OutletKey, type Page, type Past, type Popup } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc'
const UA = 'Mozilla/5.0 (compatible; WKLY-Backlink/1.0)'
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

/** 화면에 그대로 보여도 되는 말 */
class Told extends Error {}
const said = (e: unknown) => (e instanceof Told || e instanceof SpareError ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
const log = (e: unknown) => {
  if (e instanceof Anthropic.APIError) console.error('backlink-writer', 'AI', e.status, e.message.slice(0, 200))
  else if (!(e instanceof Told)) console.error('backlink-writer', e instanceof Error ? e.name : 'error')
}
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Told(error.message)
  return data as T
}
interface Row { id: string; outlet: OutletKey; status: string; sources: Fact[]; link_url: string; title: string; body: string; korean: string; posted_url: string | null; created_at: string; rounds: number; usd: number; approved_at: string | null; area: string; checks: Check[] }
async function article(id: string): Promise<Row> {
  const { data } = await sb.from('backlink_articles').select('*').eq('id', id).maybeSingle()
  if (!data) throw new Told('없는 글입니다. 화면을 새로 고쳐 주세요.')
  return data as Row
}
async function outlet(key: string): Promise<Outlet> {
  const { data } = await sb.from('backlink_outlets').select('*').eq('key', key).maybeSingle()
  if (!data) throw new Told('운영하는 매체가 아닙니다.')
  return data as Outlet
}
/** 앞서 본 상태일 때만 고친다. 두 사람이 함께 눌러도 한 번만 */
async function put(id: string, from: string[], change: Record<string, unknown>): Promise<void> {
  const { data, error } = await sb.from('backlink_articles').update({ ...change, updated_at: new Date().toISOString() }).eq('id', id).in('status', from).select('id')
  if (error) throw new Told('저장하지 못했습니다.')
  if (!data?.length) throw new Told('그 사이에 글의 상태가 바뀌었습니다. 화면을 새로 고쳐 주세요.')
}

// ── 바깥 글 읽기
/** 필요한 만큼만 읽는다 */
async function read(url: string, enough: (s: string) => boolean, max: number): Promise<string> {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) })
  if (!r.ok || !r.body) throw new Error(`읽기 ${r.status}`)
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  let s = ''
  while (s.length < max) {
    const { done, value } = await reader.read()
    if (done) return s
    s += value
    if (enough(s)) break
  }
  await reader.cancel().catch(() => undefined)
  return s
}
async function homePage(url: string) {
  if (!url.startsWith('https://www.thewklyn.com/')) return null
  // 머리만 1.2MB 라 다 읽으면 서버 시간 한도를 넘는다. 제목과 설명은 맨 앞에 있어 둘이 보이면 멈춘다
  try { return pageText(await read(url, headRead, 120_000)) } catch { return null }
}
/** 외국어 페이지에 쓰는 이름과 설명. 사람이 검수한 표기를 그대로 쓰게 한다 */
async function foreign(url: string, lang: string): Promise<string> {
  const id = idxOf(url)
  if (lang === 'ko' || !id) return ''
  try {
    const { data } = await sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle()
    if (typeof data?.value !== 'string') return ''
    const r = await fetch(`${HOME}/wkly_i18n_post`, { method: 'POST', headers: { apikey: data.value, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_idx: Number(id), p_lang: lang }), signal: AbortSignal.timeout(15_000) })
    const b = await r.json() as { name?: string; geo?: string } | null
    return r.ok && b?.name ? `\n외국어 표기: ${b.name}\n${b.geo ?? ''}` : ''
  } catch { return '' }
}
async function pages(): Promise<Page[]> {
  const out: Page[] = []
  for (let i = 0; i < 5; i++) {
    const { data, error } = await sb.from('search_index_pages').select('url,kind,lang,title,published_at,google_state').eq('listed', true).in('kind', ['trend', 'popup', 'space']).order('url').range(i * 1000, i * 1000 + 999)
    if (error) throw new Told('홈페이지 글 목록을 읽지 못했습니다.')
    out.push(...(data as Page[]))
    if (data.length < 1000) break
  }
  return out
}
async function past(): Promise<(Past & { id: string; body: string; title: string; link_url: string })[]> {
  const { data, error } = await sb.from('backlink_articles').select('id,outlet,status,created_at,sources,area,title,body,link_url').order('created_at', { ascending: false }).limit(200)
  if (error) throw new Told('앞서 쓴 글을 읽지 못했습니다.')
  return data as never
}
/** 견줄 앞선 글. 같은 언어끼리만 겹칠 수 있으나 함께 넣어도 결과는 같다 */
const compare = (list: Awaited<ReturnType<typeof past>>, not: string) => list.filter(p => p.id !== not && p.body && !['실패', '내림'].includes(p.status)).slice(0, 30).map(p => ({ anchor: links(p.body)[0]?.text ?? '', body: p.body }))

async function material(o: Outlet, before: Past[]): Promise<{ facts: Fact[]; link: string; area: string }> {
  const all = await pages()
  let urls: string[], area = '', read: Popup[] = [], tie: string[] = []
  const open = async <T extends Page>(list: T[]) => (await Promise.all(list.map(async p => { const t = await homePage(p.url); return t ? { ...p, ...t } : null }))).flatMap(x => (x ? [x] : []))
  if (o.topic === 'trend') {
    const lead = pickLead(await open(pickTrend(all, before).slice(0, 6)))
    // 공간은 주제를 읽은 뒤에 어울리는 곳으로
    const list = all.filter(p => p.lang === 'ko' && p.kind === 'space').slice(0, 60), spaces: { url: string; title: string; text: string }[] = []
    if (lead) for (let i = 0; i < list.length; i += 10) spaces.push(...await open(list.slice(i, i + 10)))
    const space = lead && pickSpace(lead.text, spaces, before)
    urls = lead ? [lead.url, ...(space ? [space.url] : [])] : []; tie = space?.tie ?? []
    if (!urls.length) throw new Told('쓸 만한 새 트렌드 글이 없습니다. 홈페이지에 새 글을 올린 뒤 3일이 지나면 됩니다.')
  } else {
    const list = all.filter(p => p.lang === 'ko' && p.kind === 'popup' && linkFor(p.url, o.lang, all)).sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? '')).slice(0, 80)
    for (let i = 0; i < list.length; i += 8) {
      const got = await Promise.all(list.slice(i, i + 8).map(async p => { const t = await homePage(p.url), when = t && popupPeriod(t.text); return t && when ? { ...p, title: t.title, text: t.text, ...when } : null }))
      read.push(...got.flatMap((x): Popup[] => (x ? [x] : [])))
    }
    const best = pickArea(read, o.key, before)
    if (!best) throw new Told('한 동네에 열흘 넘게 남은 팝업이 세 곳 있어야 쓸 수 있습니다. 지금은 없습니다.')
    area = best.area; read = best.list; urls = read.map(p => p.url)
  }
  const link = linkFor(urls[0], o.lang, all)
  if (!link) throw new Told('이 글의 외국어 페이지가 아직 없습니다.')
  const facts = (await Promise.all(urls.map(async (url, i): Promise<Fact | null> => {
    const known = read.find(p => p.url === url), t = known ?? await homePage(url)
    return t ? { url, title: t.title ?? '', text: `${t.text.slice(0, urls.length > 2 ? 3500 : 9000)}${await foreign(url, o.lang)}`, end: known?.end ?? null, ...(o.topic === 'trend' && i ? { tie } : {}) } : null
  }))).filter((x): x is Fact => !!x)
  if (facts[0]?.url !== urls[0]) throw new Told('홈페이지 글을 읽지 못했습니다.')
  return { facts, link, area }
}

// ── AI
/** asked: 사람이 누른 것인지. 예약에서는 거짓 */
async function closed(asked: boolean): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'backlink-writer', p_asked: asked })])
  if ((month.data as { spare?: boolean } | null)?.spare) return '' // 한도에 닿아도 사람이 누른 일은 무료 AI 로 잇는다 (_spare/spare.ts)
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  const m = month.data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}
interface Written { draft: Draft; korean: string; checks: Check[]; rounds: number; usd: number }
/** 쓰고, 재고, 막힌 것이 있으면 두 번까지 고친다. start 가 있으면 그 글을 note 대로 고치는 일부터 */
async function compose(o: Outlet, facts: Fact[], link: string, others: { anchor: string; body: string }[], asked: boolean, start?: { draft: Draft; korean: string; checks: Check[]; note: string }): Promise<Written> {
  const [{ data: rules, error }, { data: rate }] = await Promise.all([
    sb.from('backlink_rules').select('title,body').eq('active', true).neq('how', '사람 확인').order('sort').order('created_at'),
    sb.from('ai_model_rates').select('input_usd,output_usd').eq('model', MODEL).maybeSingle()])
  if (error || !rules?.length) throw new Told('저장한 규칙을 읽지 못했습니다.')
  const client = withSpare(sb, 'backlink-writer', new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') }), asked), t0 = Date.now()
  const ask = writeRequest(o, facts, link, seoulDay(), others.map(p => p.anchor).filter(Boolean).slice(0, 10))
  const say = (d: Draft, korean: string, checks: Check[], note = '') => `${ask}\n\n<지금 글>\n# ${d.title}\n${d.body}\n</지금 글>\n${korean ? `<지금 번역>\n${korean}\n</지금 번역>\n` : ''}\n${fixRequest(checks, note)}`
  let content = start ? say(start.draft, start.korean, start.checks, start.note) : ask, usd = 0, best: Written | null = null
  for (let i = 0; i <= FIX_MAX; i++) {
    const res = await client.messages.stream(call(systemPrompt(rules), content)).finalMessage().catch(e => { if (best) return null; throw e }) // 쓴 글이 있으면 한 번 막혀도 버리지 않는다
    if (!res) break
    usd += rate ? (res.usage.input_tokens * rate.input_usd + res.usage.output_tokens * rate.output_usd) / 1e6 : 0
    await sb.rpc('ai_usage_record', { p_source: 'backlink-writer', p_agent: null, p_model: MODEL, p_input: res.usage.input_tokens, p_output: res.usage.output_tokens, p_cache_read: res.usage.cache_read_input_tokens ?? 0, p_cache_write: res.usage.cache_creation_input_tokens ?? 0, p_web: 0 })
    const out = (res.stop_reason === 'tool_use' ? res.content.find(b => b.type === 'tool_use')?.input : undefined) as { title?: string; body?: string; korean?: string; cases?: unknown } | undefined
    if (!out?.title || !out.body) { if (best) break; throw new Told('AI가 글을 끝까지 쓰지 못했습니다. 다시 눌러 주세요.') }
    const draft = { title: out.title.trim().slice(0, 300), body: signed(out.body.replace(/\r/g, ''), o.lang).slice(0, 20000), ...(Array.isArray(out.cases) ? { cases: out.cases.filter((x): x is string => typeof x === 'string').slice(0, 12) } : {}) }, korean = o.lang === 'ko' ? '' : (out.korean ?? '').slice(0, 20000)
    const checks = inspect({ outlet: o, draft, facts, link, past: others }), bad = (c: Check[]) => c.filter(x => !x.ok).length
    if (!best || bad(checks) <= bad(best.checks)) best = { draft, korean, checks, rounds: i + 1, usd }
    if (!blocked(checks) && (!rough(checks) || i > 0) || Date.now() - t0 > 100_000 || await closed(asked)) break
    content = say(draft, korean, checks)
  }
  return { ...best!, usd }
}
const failed = (id: string, e: unknown) => sb.from('backlink_articles').update({ status: '실패', error: said(e), updated_at: new Date().toISOString() }).eq('id', id).eq('status', '쓰는 중')
const working = new Set<string>()
addEventListener('beforeunload', () => { for (const id of working) void failed(id, new Told('시간이 모자라 멈췄습니다. 다시 눌러 주세요.')) })
async function writeNew(id: string, o: Outlet, asked: boolean) {
  working.add(id)
  try {
    const list = await past(), before = list.filter(p => p.id !== id), m = await material(o, before)
    await put(id, ['쓰는 중'], { sources: m.facts, link_url: m.link, area: m.area })
    const w = await compose(o, m.facts, m.link, compare(list, id), asked)
    await put(id, ['쓰는 중'], { title: w.draft.title, body: w.draft.body, korean: w.korean, checks: w.checks, rounds: w.rounds, usd: w.usd, error: null, status: blocked(w.checks) ? '고칠 것' : '확인 대기' })
  } catch (e) {
    log(e)
    await failed(id, e)
  } finally { working.delete(id) }
}
async function rewrite(row: Row, o: Outlet, note: string) {
  working.add(row.id)
  try {
    const w = await compose(o, row.sources, row.link_url, compare(await past(), row.id), true, { draft: row, korean: row.korean, checks: row.checks, note })
    await put(row.id, ['쓰는 중'], { title: w.draft.title, body: w.draft.body, korean: w.korean, checks: w.checks, rounds: row.rounds + w.rounds, usd: Number(row.usd) + w.usd, error: null, status: blocked(w.checks) ? '고칠 것' : '확인 대기' })
  } catch (e) {
    log(e)
    // 앞선 글은 그대로 남긴다
    await sb.from('backlink_articles').update({ status: '고칠 것', error: said(e), updated_at: new Date().toISOString() }).eq('id', row.id).eq('status', '쓰는 중')
  } finally { working.delete(row.id) }
}
async function begin(o: Outlet, by: string | null): Promise<string | null> {
  const stop = await closed(!!by)
  if (stop) throw new Told(stop)
  const r = await rpc<{ id?: string; why?: string }>('backlink_begin', { p_outlet: o.key, p_by: by })
  if (!r.id) { if (by) throw new Told(r.why ?? '지금은 쓸 수 없습니다.'); return null }
  EdgeRuntime.waitUntil(writeNew(r.id, o, !!by))
  return r.id
}

// ── 올린 글의 링크
async function look(row: Pick<Row, 'id' | 'outlet' | 'posted_url' | 'link_url'>) {
  const u = postedUrl(row.outlet, row.posted_url ?? '')
  let state = '확인 못 함'
  if (u) try { state = linkState(await read(u.read, () => false, 4_000_000), row.link_url) } catch { /* 매체가 막거나 느림 */ }
  await sb.from('backlink_articles').update({ link_state: state, link_checked_at: new Date().toISOString() }).eq('id', row.id).eq('status', '게시함')
  return state
}
async function tick() {
  const week = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const { data: old } = await sb.from('backlink_articles').select('id,outlet,posted_url,link_url').eq('status', '게시함').or(`link_checked_at.is.null,link_checked_at.lt.${week}`).order('link_checked_at', { nullsFirst: true }).limit(5)
  for (const r of old ?? []) await look(r as Row)
  if (!(await rpc<boolean>('backlink_on'))) return { on: false, checked: old?.length ?? 0 }
  const { data: outlets } = await sb.from('backlink_outlets').select('*').order('sort')
  // 오늘 자료가 없어 못 쓴 매체는 내일 다시 본다
  const list = await past(), today = seoulDay(), tried = new Set(list.filter(p => p.status === '실패' && seoulDay(Date.parse(p.created_at)) === today).map(p => p.outlet as string))
  const o = dueOutlet(((outlets ?? []) as Outlet[]).filter(x => !tried.has(x.key)), list)
  let wrote: string | null = null, stop: string | null = null
  if (o) try { wrote = await begin(o, null) } catch (e) { stop = said(e) }
  await rpc('backlink_info', { p_info: { ran_at: new Date().toISOString(), stop } })
  return { on: true, checked: old?.length ?? 0, wrote: wrote ? o!.key : null }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const b = await req.json().catch(() => ({})) as { action?: string; id?: string; outlet?: string; note?: string; title?: string; body?: string; korean?: string; url?: string; same?: boolean; check?: boolean }
  try {
    if (b.action === 'tick') {
      const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await tick())
    }
    if (b.action === 'rehearse') {
      const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      const row = await article(String(b.id ?? '')), o = await outlet(row.outlet)
      // 앞서 쓴 글은 자료에서 빼고 고른다. 처음 쓸 때와 같은 자료를 쓰려면 same
      const m = b.same ? { facts: row.sources, link: row.link_url, area: row.area } : await material(o, (await past()).filter(p => p.id !== row.id))
      const before = inspect({ outlet: o, draft: row, facts: row.sources, link: row.link_url }).filter(c => !c.ok), sources = m.facts.map(f => ({ url: f.url, title: f.title, tie: f.tie, ends: endsIn(f.text, seoulDay()) }))
      if (b.check) return json({ before, sources }) // AI 없이 검사와 자료만
      // 견주려고 쓰는 글이라 한도에 닿으면 무료 AI 로 잇지 않고 멈춘다
      const { data: month } = await sb.rpc('ai_budget_state', { p_source: 'backlink-writer', p_asked: true }), stop = (month as { ok?: boolean; say?: string } | null)?.ok ? await closed(true) : (month as { say?: string } | null)?.say || '한도를 읽지 못했습니다.'
      if (stop) throw new Told(stop)
      return json({ before, sources, ...await compose(o, m.facts, m.link, compare(await past(), row.id), true) })
    }
    const authorization = req.headers.get('Authorization') ?? ''
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: { user } } = await caller.auth.getUser(authorization.replace(/^Bearer /, ''))
    if (!user) return json({ error: '로그인이 필요합니다.' }, 401)
    if (!(await rpc<boolean>('comment_reply_may', { p_user: user.id }))) return json({ error: '검수자만 할 수 있습니다.' }, 403)
    if (b.action === 'write') return json({ id: await begin(await outlet(b.outlet ?? ''), user.id) })
    if (!/^[0-9a-f-]{36}$/i.test(b.id ?? '')) return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    const row = await article(b.id!), o = await outlet(row.outlet)
    const measure = async (d: Draft) => inspect({ outlet: o, draft: d, facts: row.sources, link: row.link_url, past: compare(await past(), row.id) })
    switch (b.action) {
      case 'revise': {
        const note = String(b.note ?? '').trim().slice(0, 1000), stop = await closed(true)
        if (stop) throw new Told(stop)
        if (!row.body) throw new Told('고칠 글이 없습니다.')
        await put(row.id, ['확인 대기', '고칠 것', '승인'], { status: '쓰는 중', request: note, approved_at: null, approved_by: null, error: null })
        EdgeRuntime.waitUntil(rewrite(row, o, note))
        return json({ ok: true })
      }
      case 'save': {
        const d = { title: String(b.title ?? '').trim().slice(0, 300), body: String(b.body ?? '').replace(/\r/g, '').trim() }
        if (!d.title || !d.body || d.body.length > 20000) throw new Told('제목과 본문을 확인해 주세요.')
        d.body = signed(d.body, o.lang)
        const checks = await measure(d)
        // 승인한 뒤 고치면 다시 승인받는다
        await put(row.id, ['확인 대기', '고칠 것', '승인'], { ...d, korean: String(b.korean ?? row.korean).slice(0, 20000), checks, status: blocked(checks) ? '고칠 것' : '확인 대기', approved_at: null, approved_by: null, error: null })
        return json({ ok: true })
      }
      case 'approve': {
        const checks = await measure(row)
        if (blocked(checks)) { await put(row.id, ['확인 대기', '고칠 것'], { checks, status: '고칠 것' }); throw new Told(`고칠 곳이 있습니다: ${checks.filter(c => !c.ok).map(c => c.label).join(', ')}`) }
        const { data, error } = await sb.from('backlink_articles').update({ checks, status: '승인', approved_by: user.id, approved_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', row.id).eq('status', '확인 대기').eq('body', row.body).select('id')
        if (error || !data?.length) throw new Told('그 사이에 글이 바뀌었습니다. 다시 읽고 승인해 주세요.')
        return json({ ok: true })
      }
      case 'posted': {
        const u = postedUrl(o.key, String(b.url ?? ''))
        if (!u) throw new Told(`${o.name}의 글 주소를 붙여 넣어 주세요.`)
        await put(row.id, ['승인', '게시함'], { status: '게시함', posted_url: u.save, posted_at: row.posted_url ? undefined : new Date().toISOString(), link_state: null })
        return json({ state: await look({ ...row, posted_url: u.save }) })
      }
      case 'look': if (row.status !== '게시함') throw new Told('올린 글만 확인할 수 있습니다.'); return json({ state: await look(row) })
      case 'drop': await put(row.id, ['확인 대기', '고칠 것', '승인', '실패'], { status: '내림', approved_at: null, approved_by: null }); return json({ ok: true })
    }
    return json({ error: '요청 형식을 확인해 주세요.' }, 400)
  } catch (e) {
    log(e)
    return json({ error: said(e) }, 400)
  }
})

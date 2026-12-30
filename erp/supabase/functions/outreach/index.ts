// 섭외 자동화 (2026-12-27 · DB 20261227060000_popup_outreach · 규칙 rules.ts · 화면 OutreachDesk)
//  15분마다 예약(x-sync-key): 보낼 것 보내기 → 답 읽기(메일 · DM) → 순례에 올린 곳의 검색량 차례 → 메일 글 쓰기 → 공식 메일 주소 찾기 → 하루 한 번 새 팝업 찾기
//  보내는 것은 검수자가 글을 보고 '배포하기'를 누른 것만(DB outreach_approve · outreach_send_take). 문안은 rules.ts askMail 하나로 고정
//  AI 는 규칙이 못 읽은 답과 주소에만(2026-12-30 대표 'ai 사용을 최소한으로'). '필요할 때만'이면 사람이 '새 팝업 찾기 (AI)'를 누른 때만 쓰고, 못 읽은 답은 사람에게 남긴다
//  결과를 모르는 발송은 다시 보내지 말 것. DM 은 읽기만 하고 먼저 보내지 말 것. 홈페이지 · 매체에 올리는 호출을 넣지 말 것
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import type { PopupDoc } from '../../../src/lib/studio/popup.ts'
import { MODEL } from '../ad-creative-week/week.ts'
import { plain } from '../auto-writer/rules.ts'
import { safeUrl } from '../connect/mcp.ts'
import { EXAMPLE_IMAGE, hasExample } from '../../../src/lib/mailExample.ts'
import { connect as naver } from '../naver-keywords/client.ts'
import { volume } from '../naver-keywords/rules.ts'
import { transmitGmail } from '../sales-dispatch/gmail.ts'
import { ASKS, askedBrand, askMail, contactPages, decide, each, FIND, FIND_TOOL, findRequest, foundDoc, foundIssue, fresh, handleOf, homeNew, mailIn, MAIL_FIND, MAIL_TOOL, mailOk, mailOn, mailRequest, mailText, mentions, peek, pickTalks, READ, READ_TOOL, readByRule, readReply, readRequest, sameSender, searchWords, talkDays, toFound, type Answer, type Ask, type HomePopup, type Pick } from './rules.ts'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
/** 화면에 그대로 보여도 되는 말 */
class Told extends Error {}
const said = (e: unknown) => (e instanceof Told ? e.message : '끝까지 하지 못했습니다. 잠시 뒤 저절로 다시 합니다.')
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Told(error.message)
  return data as T
}
const kst = () => new Date(Date.now() + 9 * 3600_000), today = () => kst().toISOString().slice(0, 10)
interface Row { popup_id: string; stage: string; email: string; asks: Ask[]; visit_on: string | null; /** 이날 팝업순례가 올라간 뒤에 글을 씀 */ after_on: string | null; /** 인터뷰를 물을 곳인지와 그 까닭(검색량 차례) */ pick: Pick | null; /** 사람이 보류를 풀어 직접 고른 곳 */ by_hand: boolean; subject: string; body: string; image: Answer; interview: Answer; visit: Answer; thread_id: string | null; seen: string[]; tries: number; sent_at: string | null; replied_at: string | null; popups: { doc: PopupDoc; starts: string; ends: string; links: Record<string, string>; permit: string } }
const COLS = 'popup_id, stage, email, asks, visit_on, after_on, pick, by_hand, subject, body, image, interview, visit, thread_id, seen, tries, sent_at, replied_at, popups!inner(doc, starts, ends, links, permit)'
const put = async (id: string, more: Record<string, unknown>, stage?: string) => {
  let q = sb.from('popup_outreach').update({ ...more, updated_at: new Date().toISOString() }).eq('popup_id', id)
  if (stage) q = q.eq('stage', stage) // 그사이 사람이 바꿨으면 건드리지 않음
  if ((await q).error) throw new Told('섭외 기록을 저장하지 못했습니다.')
}
const open = () => sb.from('popup_outreach').select(COLS).is('popups.removed_at', null)
async function rows(q: ReturnType<typeof open>): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw new Told('섭외 기록을 읽지 못했습니다.')
  return data as unknown as Row[]
}

// ── AI
/** asked: 사람이 단추를 눌러 부른 것 */
async function closed(asked = false): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'outreach', p_asked: asked })])
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  if (month.error) return 'AI 한도를 확인하지 못했습니다.'
  const m = month.data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}
const record = (u: Anthropic.Usage) => sb.rpc('ai_usage_record', { p_source: 'outreach', p_agent: null, p_model: MODEL, p_input: u.input_tokens, p_output: u.output_tokens, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: u.server_tool_use?.web_search_requests ?? 0 })
/** Console 이 한도로 막았으면 적어 둔다. 풀릴 때까지 모든 AI 가 부르지 않고 규칙으로 돈다 */
async function blocked(e: unknown): Promise<boolean> {
  if (!/credit balance|API usage limits/i.test(e instanceof Error ? e.message : '')) return false
  await sb.rpc('ai_console_blocked')
  return true
}
// 웹 검색을 쓰는 호출: 표시 하나를 달면 검색을 되풀이할 때 앞서 읽은 결과를 싸게 다시 읽는다 (답은 그대로)
async function ask(system: string, tool: { name: string }, text: string, web = 0, asked = false): Promise<unknown> {
  const stop = await closed(asked)
  if (stop) throw new Told(stop)
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: text }], client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), maxRetries: 1 })
  for (let i = 0; i < 4; i++) {
    const res = await client.messages.stream({
      model: MODEL, max_tokens: 12_000, system: web ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system, messages, output_config: { effort: web ? 'medium' : 'low' }, tool_choice: { type: 'auto' },
      tools: [...(web ? [{ type: 'web_search_20260209', name: 'web_search', max_uses: web, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }] : []), tool] as never,
    }).finalMessage().catch(async e => { await blocked(e); throw e })
    await record(res.usage)
    const out = res.content.find(b => b.type === 'tool_use' && b.name === tool.name)
    if (res.stop_reason === 'tool_use' && out?.type === 'tool_use') return out.input
    if (out || (res.stop_reason !== 'pause_turn' && res.stop_reason !== 'end_turn')) break
    messages.push({ role: 'assistant', content: res.content })
    if (res.stop_reason === 'end_turn') messages.push({ role: 'user', content: `${tool.name} 도구로 낸다.` })
  }
  throw new Told('AI가 답을 끝까지 내지 못했습니다.')
}

// ── 공개된 https 쪽 읽기. 옮겨 가는 주소도 매번 다시 확인한다
const PAGE_MAX = 3_000_000
async function page(url: string): Promise<string> {
  let at = safeUrl(url)
  for (let i = 0; i < 4; i++) {
    const r = await fetch(at, { redirect: 'manual', headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; source-check)' }, signal: AbortSignal.timeout(12_000) })
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null
    if (to) { await r.body?.cancel(); at = safeUrl(new URL(to, at).href); continue }
    if (!r.ok || !r.body || !/text\/html|xhtml/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return '' }
    const parts: Uint8Array[] = []
    let size = 0
    for await (const c of r.body) { parts.push(c); if ((size += c.length) > PAGE_MAX) break }
    const all = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()), head = new TextDecoder().decode(all.slice(0, 2000))
    const set = /charset=["']?([\w-]+)/i.exec(`${r.headers.get('content-type')} ${head}`)?.[1] ?? 'utf-8'
    try { return new TextDecoder(set).decode(all) } catch { return new TextDecoder().decode(all) }
  }
  return ''
}
const read = (url: string) => page(url).catch(() => '')

// ── 지메일
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'
interface Google { clientId: string; clientSecret: string; refreshToken: string; token: string; me: string }
let google: Google | null = null
async function connect(): Promise<Google> {
  if (google) return google
  const [{ data }, clientSecret, refreshToken] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle(), rpc<string | null>('gdrive_secret_get', { p_name: 'GOOGLE_CLIENT_SECRET' }), rpc<string | null>('gdrive_secret_get', { p_name: 'GOOGLE_DRIVE_REFRESH_TOKEN' })])
  if (typeof data?.value !== 'string' || !clientSecret || !refreshToken) throw new Told('회사 구글 계정이 아직 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: data.value, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }), signal: AbortSignal.timeout(15_000) })
  const b = await r.json()
  if (!r.ok || !b.access_token) throw new Told('구글 연결이 만료됐습니다. 드라이브 설정에서 다시 연결해 주세요.')
  google = { clientId: data.value, clientSecret, refreshToken, token: b.access_token, me: '' }
  google.me = (await gmail<{ emailAddress: string }>('profile')).emailAddress.toLowerCase()
  return google
}
async function gmail<T>(path: string): Promise<T> {
  const g = google!
  for (let turn = 0; ; turn++) {
    const r = await fetch(`${GMAIL}/${path}`, { headers: { Authorization: `Bearer ${g.token}` }, signal: AbortSignal.timeout(20_000) })
    if (r.ok) return await r.json() as T
    const text = (await r.text()).slice(0, 1000)
    if (turn < 2 && (r.status === 429 || (r.status === 403 && /ratelimitexceeded|quotaexceeded/i.test(text)))) { await new Promise(ok => setTimeout(ok, 1500 * 2 ** turn)); continue }
    throw new Told(r.status === 404 ? '지메일에서 지워진 메일입니다.' : '지메일을 읽지 못했습니다.')
  }
}
interface Part { mimeType?: string; filename?: string; body?: { data?: string }; parts?: Part[] }
interface Msg { id: string; threadId: string; internalDate?: string; payload?: Part & { headers?: { name: string; value: string }[] } }
const head = (m: Msg, n: string) => m.payload?.headers?.find(h => h.name.toLowerCase() === n)?.value ?? ''
const from = (m: Msg) => (/<([^>]+)>/.exec(head(m, 'from'))?.[1] ?? head(m, 'from')).trim().toLowerCase()
function textOf(m: Msg): string {
  const flat = (p?: Part): Part[] => (!p ? [] : [p, ...(p.parts ?? []).flatMap(flat)])
  const of = (type: string) => flat(m.payload).find(p => p.mimeType === type && !p.filename && p.body?.data)?.body?.data
  const text = (d: string) => new TextDecoder().decode(Uint8Array.from(atob(d.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))
  const a = of('text/plain'), b = of('text/html')
  return a ? text(a) : b ? mailText(text(b)) : ''
}
const thread = (id: string) => gmail<{ messages?: Msg[] }>(`threads/${encodeURIComponent(id)}?format=full`).then(t => t.messages ?? [])
const search = (q: string) => gmail<{ messages?: { id: string; threadId: string }[] }>(`messages?maxResults=20&q=${encodeURIComponent(q)}`).then(r => [...new Set((r.messages ?? []).map(m => m.threadId))].slice(0, 5))
const about = (title: string, list: Msg[]) => list.some(m => mentions(title, `${head(m, 'subject')}\n${textOf(m)}`))

// ── 보내기
/** 메일 안에 넣는 예시 이미지. 화면이 보여 주는 바로 그 파일 */
async function example(): Promise<string> {
  const r = await fetch(`https://wkly-erp.pages.dev${EXAMPLE_IMAGE}`, { signal: AbortSignal.timeout(20_000) }), b = new Uint8Array(await r.arrayBuffer())
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/jpeg') || b.length > 700_000) throw new Error('example image')
  let s = ''; for (const x of b) s += String.fromCharCode(x)
  return btoa(s)
}
async function send(): Promise<number> {
  let n = 0
  for (; n < 5; n++) {
    const [row] = await rpc<Row[]>('outreach_send_take')
    if (!row) return n
    const id = row.popup_id
    let before = true // 아직 보내지 않은 것이 확실한 동안
    try {
      const g = await connect(), { data } = await sb.from('popups').select('doc').eq('id', id).single(), title = (data?.doc as PopupDoc).title
      // 사람이 이미 보낸 것이 있으면 겹쳐 보내지 않는다
      const had = await search(`in:sent to:${row.email} newer_than:60d`)
      for (const t of had) if (about(title, await thread(t))) { await rpc('outreach_sent', { p_popup: id, p_message: null, p_thread: t }); before = false; break }
      if (!before) continue
      if (had.length) { await put(id, { stage: '확인 필요', needs: '이 주소로 두 달 안에 보낸 다른 메일이 있습니다. 보낸 메일함을 보고 정해 주세요' }, '보내는 중'); continue }
      const pic = hasExample(row.body) ? { example: await example() } : {}
      before = false
      const out = await transmitGmail({ id: crypto.randomUUID(), token: '', fingerprint: '', sender: g.me, message: { recipient: row.email, subject: row.subject, body: row.body }, attachments: [], ...pic, expires_at: new Date(Date.now() + 60_000).toISOString() }, AbortSignal.timeout(45_000),
        { enabled: true, clientId: g.clientId, clientSecret: g.clientSecret, refreshToken: g.refreshToken, expectedEmail: Deno.env.get('SALES_SENDER_EMAIL') })
      if (out.outcome === 'accepted') {
        const t = await gmail<Msg>(`messages/${out.providerId}?format=minimal`).then(m => m.threadId).catch(() => null)
        await rpc('outreach_sent', { p_popup: id, p_message: out.providerId, p_thread: t })
      } else await put(id, { stage: '보류', note: '지메일이 이 메일을 받지 않았습니다. 주소를 확인해 주세요' }, '보내는 중')
    } catch (e) {
      console.error('outreach send', e)
      await put(id, before ? { stage: '보낼 차례' } : { stage: '확인 필요', needs: '메일을 보냈는지 확인하지 못했습니다. 보낸 메일함을 보고 정해 주세요' }, '보내는 중')
      return n
    }
  }
  return n
}

// ── 답 읽기
type Fail = (e: unknown) => void
async function settle(r: Row, seen: string[], via: '메일' | 'DM', text: string, sure: boolean): Promise<void> {
  const title = r.popups.doc.title, asked = r.asks.length ? r.asks : [...ASKS]
  const got = await readReply(text, asked, () => ask(READ, READ_TOOL, readRequest(title, asked, text)))
  if (got?.auto) return put(r.popup_id, { seen: [...r.seen, ...seen] })
  if (!got) return void await rpc('outreach_reply', { p_popup: r.popup_id, p_seen: seen, p_from: via, p_given: {}, p_quotes: {}, p_credit: '', p_needs: text ? '사람이 읽어 주세요. 답의 뜻을 저절로 정하지 못했습니다' : `${via}에 온 답을 읽지 못했습니다. 직접 봐 주세요`, p_note: text ? `받은 답: ${peek(text)}` : '', p_stop: false })
  const { given, needs } = decide(r, got, sure, !!r.popups.links.tour)
  await rpc('outreach_reply', { p_popup: r.popup_id, p_seen: seen, p_from: via, p_given: got.stop ? {} : Object.fromEntries(ASKS.filter(k => got.answers[k].answer).map(k => [k, given[k]])),
    p_quotes: Object.fromEntries(ASKS.filter(k => got.answers[k].quote).map(k => [k, got.answers[k].quote])), p_credit: got.credit, p_needs: needs, p_note: got.summary, p_stop: got.stop })
}
async function mails(fail: Fail): Promise<number> {
  const list = await rows(open().in('stage', ['답 기다림', '답 옴', '확인 필요']).neq('email', '').eq('stopped', false).order('checked_at', { nullsFirst: true }).limit(12))
  if (!list.length) return 0
  const { me } = await connect()
  let n = 0
  // 한 곳을 읽다 막혀도 나머지는 읽는다
  await each(list, async r => {
    if (r.stage === '확인 필요' && !r.sent_at && !r.replied_at) return
    await put(r.popup_id, { checked_at: new Date().toISOString() })
    const title = r.popups.doc.title, all: Msg[] = []
    // 우리가 보낸 대화와, 그 주소가 이 팝업 이야기로 새로 쓴 메일
    const ids = new Set([...(r.thread_id ? [r.thread_id] : []), ...await search(`{from:${r.email} to:${r.email}} newer_than:60d`)])
    for (const t of ids) {
      const msgs = await thread(t).catch(() => [] as Msg[])
      if (t !== r.thread_id && !about(title, msgs)) continue
      if (!r.thread_id && msgs.some(m => from(m) === me)) { r.thread_id = t; await put(r.popup_id, { thread_id: t }) }
      all.push(...msgs)
    }
    const mine = all.filter(m => from(m) === me).map(m => Number(m.internalDate)), first = mine.length ? Math.min(...mine) : Infinity
    const back = all.filter(m => from(m) !== me && !r.seen.includes(m.id) && Number(m.internalDate) > first).sort((a, b) => Number(a.internalDate) - Number(b.internalDate))
    if (!back.length) return
    n++
    if (back.every(m => /^(mailer-daemon|postmaster)@/.test(from(m)))) { await rpc('outreach_bounced', { p_popup: r.popup_id, p_seen: back.map(m => m.id) }); return }
    const real = back.filter(m => !/^(mailer-daemon|postmaster)@/.test(from(m)) && !/auto-(replied|generated)/i.test(head(m, 'auto-submitted')))
    if (!real.length) { await put(r.popup_id, { seen: [...r.seen, ...back.map(m => m.id)] }); return }
    // 부재중 안내와 사람이 쓴 답이 함께 왔으면 사람이 쓴 것만 읽는다
    const texts = real.map(m => fresh(textOf(m))).filter(Boolean), human = texts.filter(t => !readByRule(t, r.asks.length ? r.asks : [...ASKS])?.auto)
    await settle(r, back.map(m => m.id), '메일', (human.length ? human : texts).join('\n\n'), real.every(m => sameSender(from(m), r.email) && !/dmarc=fail/i.test(head(m, 'authentication-results'))))
  }, fail)
  return n
}
async function dms(fail: Fail): Promise<number> {
  const got = await rpc<{ mid: string; username: string; body: string; received_at: string }[]>('outreach_dms', { p_since: new Date(Date.now() - 14 * 86400_000).toISOString() })
  if (!got.length) return 0
  // 요청한 것이 있는 팝업만. 요청하지 않은 DM 은 답이 아니므로 읽지 않는다
  const list = (await rows(open().eq('stopped', false).neq('stage', '보내는 중'))).filter(r => r.popups.permit === '요청함' || r.sent_at)
  let n = 0
  await each(new Set(got.map(g => g.username)), async name => {
    const same = list.filter(r => handleOf(r.popups.doc.instagram) === name), text = got.filter(g => g.username === name)
    const r = same.length === 1 ? same[0] : same.find(x => text.some(t => mentions(x.popups.doc.title, t.body)))
    const add = r ? text.filter(t => !r.seen.includes(`dm:${t.mid}`) && (!r.sent_at || t.received_at > r.sent_at)) : []
    if (!r || !add.length) return
    n++
    await settle(r, add.map(t => `dm:${t.mid}`), 'DM', add.map(t => t.body).join('\n'), true)
  }, fail)
  return n
}

// ── 준비: 인터뷰를 물을 곳 고르기 · 메일 글 · 주소
/** 순례가 다 올라간 주의 팝업을 네이버 검색량으로 견줘 위에서 열 곳만 인터뷰 대상으로 적는다. 네이버가 막히면 정하지 않고 다음 차례에 다시 */
async function rank(): Promise<number> {
  const wait = (await rows(open().is('sent_at', null).in('stage', ['주소 찾기', '보낼 준비', '주소 없음']))).filter(r => r.popups.links.tour && !r.pick && !r.after_on)
  if (!wait.length) return 0
  const [week, brands] = await Promise.all([rpc<{ popup_id: string; title: string; day: string; ready: boolean }[]>('outreach_tour_week'), sb.from('sales_interviews').select('brand').limit(1000)])
  if (brands.error) throw new Told('인터뷰 목록을 읽지 못했습니다.')
  const asked = (brands.data ?? []).map(b => b.brand as string)
  let n = 0
  const save = async (r: Row, pick: Pick) => { await put(r.popup_id, { pick, asks: pick.talk ? ['image', 'interview'] : ['image'] }, r.stage); n++ }
  // 올린 지 이레가 지나 견줄 순례가 없는 곳은 이미지만 묻는다
  for (const r of wait) if (!week.some(w => w.popup_id === r.popup_id)) await save(r, { word: '', volume: null, rank: null, of: 0, talk: false })
  for (const day of new Set(wait.flatMap(r => week.find(w => w.popup_id === r.popup_id && w.ready)?.day ?? []))) {
    const list = week.filter(w => w.day === day), got = await volumes([...new Set(list.flatMap(w => searchWords(w.title)))])
    const picks = pickTalks(list.map(w => ({ id: w.popup_id, title: w.title, had: askedBrand(w.title, asked) })), got)
    for (const r of wait) if (picks[r.popup_id]) await save(r, picks[r.popup_id])
  }
  return n
}
async function volumes(words: string[]): Promise<Record<string, number>> {
  const { call } = await naver(sb, m => new Told(m)), out: Record<string, number> = {}
  for (let i = 0; i < words.length; i += 5) {
    const part = words.slice(i, i + 5)
    for (let n = 1; ; n++) {
      try {
        const r = await call<{ keywordList?: Record<string, unknown>[] }>('GET', '/keywordstool', { hintKeywords: part.join(',').toUpperCase(), showDetail: '1' })
        for (const k of r.keywordList ?? []) { const w = String(k.relKeyword).toLowerCase(); if (part.includes(w)) out[w] = volume(k.monthlyPcQcCnt) + volume(k.monthlyMobileQcCnt) }
        break
      } catch (e) {
        if (n >= 4 || !/ 429 /.test(String(e))) { console.error('outreach volume', e); throw new Told('네이버 검색량을 재지 못했습니다. 잠시 뒤 저절로 다시 합니다.') }
        await new Promise(f => setTimeout(f, 1500 * n))
      }
    }
  }
  return out
}
async function write(): Promise<number> {
  const { data } = await sb.from('acct_holidays').select('day').gte('day', today()), off = (data ?? []).map(h => h.day as string)
  const list = (await rows(open().eq('stage', '보낼 준비').is('sent_at', null))).filter(r => !r.after_on && !r.subject && (r.popups.links.tour ? r.pick : r.by_hand))
  for (const r of list) {
    const talk = r.pick ? r.pick.talk : true
    const m = askMail({ doc: r.popups.doc, home: r.popups.links.home, tour: r.popups.links.tour, talk, days: talkDays(today(), r.pick?.rank ?? 1, off) })
    await put(r.popup_id, { ...m, visit_on: null, asks: talk ? ['image', 'interview'] : ['image'] }, '보낼 준비')
  }
  return list.length
}
/** 팝업 자료에 공식 사이트가 있으면 첫 쪽과 문의 쪽에서 그 사이트 주소의 회사 창구를 찾는다 (AI 없이) */
async function lookup(site: string): Promise<{ email: string; url: string } | null> {
  let u: URL
  try { u = safeUrl(site) } catch { return null }
  const first = await read(u.href)
  for (const [url, html] of [[u.href, first], ...await Promise.all(contactPages(first, u.href).map(async p => [p, await read(p)]))]) { const email = mailIn(html, u.hostname); if (email) return { email, url } }
  return null
}
async function contacts(fail: Fail): Promise<number> {
  const ago = new Date(Date.now() - 6 * 3600_000).toISOString()
  const list = (await rows(open().eq('stage', '주소 찾기').or(`tried_at.is.null,tried_at.lt.${ago}`).order('tried_at', { nullsFirst: true }))).filter(r => r.popups.links.tour || r.after_on || r.by_hand).slice(0, 2)
  await each(list, async r => {
    await put(r.popup_id, { tried_at: new Date().toISOString() })
    const found = async (email: string, url: string) => put(r.popup_id, { stage: '보낼 준비', email, email_url: url.slice(0, 500), subject: '', body: '', note: '' }, '주소 찾기')
    const own = await lookup(r.popups.doc.official)
    if (own) return found(own.email, own.url)
    // AI 를 쓸 수 없으면 찾은 횟수를 올리지 않고 사람이 적기를 기다린다
    if (await closed()) return put(r.popup_id, { note: '공식 메일 주소를 적어 주세요' }, '주소 찾기')
    // 물어봤는데 답이 없던 것은 한 번 찾은 것으로 세고, 묻지도 못한 것은 세지 않는다
    const o = await ask(MAIL_FIND, MAIL_TOOL, mailRequest(r.popups.doc), 5).catch(async e => { if (!(e instanceof Told) || await closed()) throw e; return null }) as { email?: string; url?: string } | null, email = String(o?.email ?? '').trim().toLowerCase(), url = String(o?.url ?? '').trim()
    if (mailOk(email) && /^https:\/\//.test(url) && mailOn(await read(url), email)) return found(email, url)
    await put(r.popup_id, { tries: r.tries + 1, ...(r.tries >= 1 ? { stage: '주소 없음', note: '공식 쪽에서 메일 주소를 확인하지 못했습니다' } : {}) }, '주소 찾기')
  }, fail)
  return list.length
}

// ── 하루 한 번 새 팝업 찾기
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_auto_week'
/** 홈페이지에 이미 올린 팝업 가운데 섭외 목록에 없는 것을 넣는다 */
async function fromHome(): Promise<number> {
  const [key, pub, had, brands] = await Promise.all([rpc<string | null>('traffic_secret_get', { p_name: 'HOME_TRAFFIC_KEY' }), sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle().then(r => r.data?.value),
    sb.from('popups').select('doc, starts').gte('ends', today()), sb.from('sales_interviews').select('brand').limit(1000)])
  if (!key || typeof pub !== 'string') throw new Told('홈페이지가 아직 연결되지 않았습니다.')
  if (had.error || brands.error) throw new Told('섭외 목록을 읽지 못했습니다.') // 못 읽은 것을 '없음'으로 보면 두 번 연락하게 됨
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, p_from: today(), p_to: new Date(Date.now() + 28 * 86400_000).toISOString().slice(0, 10) }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Told('홈페이지 자료를 읽지 못했습니다.')
  const list = ((await r.json()) as { popups?: HomePopup[] }).popups ?? []
  let n = 0
  for (const doc of homeNew(list, (had.data ?? []).map(p => ({ title: (p.doc as PopupDoc).title, start: p.starts as string })), (brands.data ?? []).map(b => b.brand as string), today()))
    if (await rpc<string | null>('outreach_popup_add', { p_doc: doc, p_links: { home: 'https://www.thewklyn.com/schedule' } })) n++
  return n
}
async function discover(asked = false): Promise<{ added: number; dropped: string[] }> {
  const { data } = await sb.from('popups').select('doc, starts').gte('ends', today())
  const found = toFound(await ask(FIND, FIND_TOOL, findRequest(today(), (data ?? []).map(p => `${(p.doc as PopupDoc).title} (${p.starts})`)), 8, asked))
  let added = 0
  const dropped: string[] = []
  for (const f of found) {
    const pages: Record<string, string> = {}
    for (const p of f.proofs) pages[p.url] ??= plain(await read(p.url))
    const why = foundIssue(f, pages, today())
    if (why) { dropped.push(`${f.title}: ${why}`); continue }
    const doc = foundDoc(f)
    if (mailOk(f.email) && /^https:\/\//.test(f.email_url) && mailOn(await read(f.email_url), f.email)) doc.contact = f.email
    if (await rpc<string | null>('outreach_popup_add', { p_doc: doc, p_links: {} })) added++
  }
  return { added, dropped: dropped.slice(0, 8) }
}

async function run(reading: boolean, find = false) {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'auto_outreach_last').maybeSingle(), last = (data?.value ?? {}) as Record<string, unknown>
  const now: Record<string, unknown> = { ...last, at: new Date().toISOString(), error: '' }
  const keep = () => sb.from('app_settings').upsert({ key: 'auto_outreach_last', value: now, updated_at: new Date().toISOString() })
  const fail: Fail = e => { console.error('outreach', e); now.error ||= said(e) } // 처음 막힌 까닭을 남긴다
  const step = async (name: string, f: () => Promise<unknown>) => { try { now[name] = await f() } catch (e) { fail(e) } }
  // 검수자가 '새 팝업 찾기 (AI)'를 누름
  if (find) {
    await step('found', () => discover(true))
    await step('seeded', () => rpc('outreach_seed'))
    // 그사이 예약 작업이 적은 것을 되돌리지 않게 찾은 결과만 더한다
    const cur = (await sb.from('app_settings').select('value').eq('key', 'auto_outreach_last').maybeSingle()).data?.value as Record<string, unknown> | undefined
    await sb.from('app_settings').upsert({ key: 'auto_outreach_last', value: { ...cur, found: now.found, error: now.error }, updated_at: new Date().toISOString() })
    return
  }
  await step('sent', send)
  // 새 팝업 찾기는 오래 걸리므로 그 차례에는 이것만 한다. 도중에 멈춰도 하루에 한 번만
  if (reading && last.day !== today() && kst().getUTCHours() === 9) {
    now.day = today()
    await keep()
    await step('home', fromHome)
    now.found = { added: 0, dropped: [] }
    if (!(await closed())) await step('found', () => discover()) // '필요할 때만'이면 홈페이지와 팝업 자료에 있는 것만
    await step('seeded', () => rpc('outreach_seed'))
  } else {
    if (reading) { await step('mail', () => mails(fail)); await step('dm', () => dms(fail)) }
    if (reading) await step('ranked', rank)
    if (reading) await step('wrote', write)
    if (reading) await step('contacts', () => contacts(fail))
  }
  await keep()
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
    if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
    google = null
    // '배포하기'를 누른 직후: 보내기만
    const { action } = await req.json().catch(() => ({})) as { action?: string }
    if (action === 'find') { EdgeRuntime.waitUntil(run(false, true)); return json({ n: 0 }) }
    if (action === 'send') { EdgeRuntime.waitUntil(send().catch(e => console.error('outreach send', e))); return json({ n: 0 }) }
    const reading = await rpc<boolean>('outreach_on', { p_kind: 'read' })
    const n = await rpc<number>('outreach_seed')
    EdgeRuntime.waitUntil(run(reading))
    return json({ n })
  } catch (e) { return json({ error: said(e) }, 400) }
})

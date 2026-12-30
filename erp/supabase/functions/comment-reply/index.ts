// 댓글 전담 에이전트: 우리 게시물의 손님 댓글에 모두 답한다 (2026-12-25 · DB 20261225150000_comment_reply · 규칙 rules.ts)
//  - tick    : 10분마다 예약(x-sync-key). 댓글을 읽고 나눈다. '자동 답글'이 켜져 있을 때만 답글을 단다(한국 시간 8~22시). 사람이 이어서 챙길 것은 care 에 남긴다
//  - rehearse: 예시 댓글의 답글만 돌려준다(x-sync-key). 달지 않는다
//  - check   : 검수자가 '지금 확인'. 꺼져 있으면 답글을 준비만 하고 달지 않는다
//  - send    : 검수자가 고친 답글 하나를 단다
//  - hide    : 검수자가 댓글 하나를 가리거나 다시 보이게 한다(지우지 않음)
//  - dmcheck : 메시지 권한이 있는지만 본다(x-sync-key). 아무에게도 보내지 않고 대화 내용도 돌려주지 않는다
//  - connect : 관리자가 유튜브 댓글 권한을 연결. 올리기용 연결(YOUTUBE_REFRESH_TOKEN)과 따로 둔다
//  우리 게시물에 달린 댓글에만 답한다. 다른 계정의 게시물에 댓글을 다는 길을 넣지 말 것. 댓글 글 · 열쇠는 기록에 남기지 않는다
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { page } from '../auto-writer/page.ts'
import { answerByRule, answerLeft, careOf, DAY_MAX, found, FRESH_MS, isQuestion, JUDGE_MAX, judgeRequest, LOOK, lookAgain, LOOK_DAY, LOOK_MAX, LOOK_TOOL, LOOK_WEB, lookRequest, lookVerdict, MAP_DM, MAP_MS, mapReply, MAX_TOKENS, MODEL, openHour, planFacts, popupFacts, postKey, readInstagram, readYoutube, SEND_MAX, settle, skipReason, SYSTEM, THREAD_MAX, verdicts, wantsMap, type Judged, type Platform, type PopupRow, type Read, type Verdict, type YtThread } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const GRAPH = 'https://graph.instagram.com/v21.0', YT = 'https://www.googleapis.com/youtube/v3'
const OUR_NAME = 'theweekly_magazine', OUR_CHANNEL = 'UCITLe5OTpW8s3Y9iAmDYqEw'
const YT_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl'

/** 화면에 그대로 보여도 되는 말 */
class Told extends Error {}
/** 보냈는지 알 수 없음 */
class Unsure extends Error {}
const said = (e: unknown) => (e instanceof Told || e instanceof Unsure ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Told(error.message)
  return data as T
}
const secret = (name: string) => rpc<string | null>('comment_secret_get', { p_name: name })

async function googleToken(body: Record<string, string>) {
  const [{ data }, sec] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle(), secret('GOOGLE_CLIENT_SECRET')])
  if (typeof data?.value !== 'string' || !sec) throw new Told('회사 구글 로그인 연결이 먼저 필요합니다. (드라이브 설정)')
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: data.value, client_secret: sec, ...body }), signal: AbortSignal.timeout(20_000) })
  return { ok: r.ok, body: await r.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; scope?: string } }
}
/** 연결하지 않았으면 null */
async function youtubeToken(): Promise<string | null> {
  const refresh = await secret('YOUTUBE_COMMENT_REFRESH_TOKEN')
  if (!refresh) return null
  const t = await googleToken({ refresh_token: refresh, grant_type: 'refresh_token' })
  if (!t.ok || !t.body.access_token) throw new Told('유튜브 댓글 연결이 끊겼습니다. 다시 연결해 주세요.')
  return t.body.access_token
}
type Fault = { error?: { code?: number; message?: string; errors?: { reason?: string }[] } }
function fault(platform: Platform, status: number, b: Fault): Told {
  const reason = b.error?.errors?.[0]?.reason ?? '', code = b.error?.code
  if (platform === 'youtube') {
    if (/quota|rateLimit/i.test(reason)) return new Told('오늘 유튜브에 쓸 수 있는 양을 다 썼습니다. 내일 다시 됩니다.')
    if (/accessNotConfigured/.test(reason)) return new Told('구글 클라우드에서 YouTube Data API를 켜야 합니다.')
    if (/commentsDisabled/.test(reason)) return new Told('댓글을 막아 둔 영상입니다.')
    if (/NotFound/i.test(reason)) return new Told('지워진 댓글입니다.')
    if (status === 401 || status === 403) return new Told('유튜브 댓글 권한이 모자랍니다. 다시 연결해 주세요.')
    return new Told(`유튜브 오류 ${status}`)
  }
  if (code === 190) return new Told('인스타그램 연결이 끊겼습니다. 외부 연결에서 다시 연결해 주세요.')
  if (code === 10 || code === 200) return new Told('인스타그램 댓글 권한이 없습니다. 외부 연결에서 다시 연결해 주세요.')
  if (code === 4 || code === 17 || code === 32) return new Told('인스타그램 요청이 많아 잠시 막혔습니다.')
  if (code === 100) return new Told('지워졌거나 답글을 달 수 없는 댓글입니다.')
  return new Told(`인스타그램 오류 ${status}${code ? ` (${code})` : ''}`)
}
async function get<T>(platform: Platform, url: string, token: string): Promise<T> {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(25_000), redirect: 'error' })
  const b = await r.json().catch(() => ({}))
  if (!r.ok || b?.error) throw fault(platform, r.status, b)
  return b as T
}

// ── 읽기
async function instagram(): Promise<Read> {
  const token = await secret('INSTAGRAM_ACCESS_TOKEN')
  if (!token) throw new Told('인스타그램을 아직 연결하지 않았습니다.')
  const b = await get<{ data?: Parameters<typeof readInstagram>[0] }>('instagram', `${GRAPH}/me/media?limit=30&fields=id,permalink,caption,comments_count,comments.limit(50){id,text,timestamp,username,user,from,replies.limit(20){id,text,timestamp,username,user,from}}`, token)
  const { data: sent } = await sb.from('comment_replies').select('reply_id').eq('platform', 'instagram').not('reply_id', 'is', null).order('sent_at', { ascending: false }).limit(1000)
  const got = readInstagram(b.data ?? [], OUR_NAME, Date.now(), new Set((sent ?? []).map(x => x.reply_id as string)))
  if (got.blind) throw new Told('인스타그램이 댓글 수만 주고 글은 주지 않습니다. 메타 앱이 게시됐는지 확인해야 합니다.')
  return got
}
async function youtube(): Promise<Read | null> {
  const token = await youtubeToken()
  if (!token) return null
  const threads = (await get<{ items?: YtThread[] }>('youtube', `${YT}/commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${OUR_CHANNEL}&order=time&maxResults=50&textFormat=plainText`, token)).items ?? []
  const ids = [...new Set(threads.map(t => t.snippet.videoId).filter(Boolean))] as string[]
  const texts = new Map<string, string>(), mine = new Set<string>()
  if (ids.length) {
    const v = await get<{ items?: { id: string; snippet: { title: string; description: string; channelId: string } }[] }>('youtube', `${YT}/videos?part=snippet&id=${ids.map(encodeURIComponent).join(',')}`, token)
    for (const x of v.items ?? []) { texts.set(x.id, `${x.snippet.title}\n${x.snippet.description}`); if (x.snippet.channelId === OUR_CHANNEL) mine.add(x.id) }
  }
  // 우리 채널을 언급한 남의 영상이 섞이지 않게
  return readYoutube(threads.filter(t => mine.has(t.snippet.videoId ?? '')), texts, OUR_CHANNEL, Date.now())
}
async function collect() {
  const info: Record<string, unknown> = {}
  for (const [name, read] of [['instagram', instagram], ['youtube', youtube]] as const) {
    try {
      const got = await read()
      if (!got) { info[name] = { ok: false, error: '아직 연결하지 않았습니다.' }; continue }
      await rpc('comment_reply_collect', { p_platform: name, p_list: got.list, p_answered: got.answered })
      info[name] = { ok: true }
    } catch (e) {
      if (!(e instanceof Told)) console.error('comment-reply', name, e instanceof Error ? e.name : 'error')
      info[name] = { ok: false, error: said(e) }
    }
  }
  return info
}

// ── 판단
interface Row { id: string; platform: Platform; thread_id: string; post_url: string; post_text: string; facts?: string; body: string; reply: string; followup: boolean; talk: string; fix?: string; commented_at: string }
/** asked: 사람이 '지금 확인'을 눌렀거나, 자료에 없는 물음 하나를 찾을 때(2026-12-27 대표 '어떤 상황에서도 댓글을 달게 만들어') */
async function closed(asked = false): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'comment-reply', p_asked: asked })])
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  if (month.error) return 'AI 한도를 확인하지 못했습니다.'
  const m = month.data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}
/** Console 이 한도로 막았으면 적어 둔다. 풀릴 때까지 모든 AI 가 부르지 않고 규칙으로 돈다 */
async function blocked(e: unknown): Promise<boolean> {
  if (!/credit balance|API usage limits/i.test(e instanceof Error ? e.message : '')) return false
  await sb.rpc('ai_console_blocked')
  return true
}
/** 그 게시물에 대해 우리가 이미 가진 사실. 못 읽으면 빈 글(그때는 게시물 글만 보고 정한다) */
async function material(post: Pick<Row, 'post_url' | 'post_text'>): Promise<string> {
  const key = postKey(post.post_url), out: string[] = []
  if (key) {
    const like = `%${key.replace(/_/g, '\\_')}%`
    const [reels, posts, past] = await Promise.all([
      sb.from('reel_posts').select('review_id').like('url', like).limit(3), sb.from('content_posts').select('review_id').like('url', like).limit(3),
      // 사람이 단 답글과 기사에서 확인한 답글만. 나머지 자동 답글을 근거로 다시 쓰면 틀린 것이 굳는다
      sb.from('comment_replies').select('body,reply').eq('post_url', post.post_url).eq('status', '답함').or('sent_by.not.is.null,reason.like."확인한 곳%"').neq('reply', '').order('sent_at', { ascending: false }).limit(8)])
    const ids = [...new Set([...(reels.data ?? []), ...(posts.data ?? [])].map(x => x.review_id).filter(Boolean))] as string[]
    if (ids.length) {
      const [reviews, same] = await Promise.all([sb.from('content_reviews').select('caption,reel_job_id').in('id', ids).is('removed_at', null), sb.from('reel_posts').select('body').in('review_id', ids).neq('body', '').limit(6)])
      const jobs = (reviews.data ?? []).map(x => x.reel_job_id).filter(Boolean)
      const plans = jobs.length ? (await sb.from('video_edit_jobs').select('plan').in('id', jobs).is('removed_at', null)).data ?? [] : []
      out.push(...plans.map(x => planFacts(x.plan)), ...(reviews.data ?? []).map(x => x.caption ?? ''), ...(same.data ?? []).map(x => x.body))
    }
    if (past.data?.length) out.push(`앞서 확인하고 단 답글:\n${past.data.map(x => `${x.body.replace(/\s+/g, ' ').slice(0, 100)} → ${x.reply}`).join('\n')}`)
  }
  const { data } = await sb.from('popups').select('starts,ends,doc').is('removed_at', null).order('created_at', { ascending: false }).limit(200)
  out.push(popupFacts((data ?? []) as PopupRow[], post.post_text))
  return [...new Set(out.map(x => x.trim()).filter(Boolean))].join('\n\n').slice(0, 3500)
}
/** 오늘(한국 날짜) */
const today = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
const client = () => new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), maxRetries: 1 })
const record = (u: Anthropic.Usage) => sb.rpc('ai_usage_record', { p_source: 'comment-reply', p_agent: null, p_model: MODEL, p_input: u.input_tokens, p_output: u.output_tokens, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: u.server_tool_use?.web_search_requests ?? 0 })
// 웹 검색을 쓰는 호출: 표시 하나를 달면 검색을 되풀이할 때 앞서 읽은 결과를 싸게 다시 읽는다 (답은 그대로)
/** 한 게시물의 물음들을 공개된 기사에서 찾고, 근거로 든 쪽을 직접 열어 확인한다 */
async function look(asks: Pick<Row, 'post_text' | 'facts' | 'body'>[]): Promise<Verdict[]> {
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: lookRequest(asks[0], asks.map(r => r.body), today()) }]
  const pages: Record<string, string> = {}
  let list = found(null, asks.length), again = false
  for (let i = 0; i < 4; i++) {
    const res = await client().messages.stream({
      model: MODEL, max_tokens: 8000, system: [{ type: 'text', text: LOOK, cache_control: { type: 'ephemeral' } }], messages, tool_choice: { type: 'auto' },
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: LOOK_WEB, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }, LOOK_TOOL] as never,
    }).finalMessage()
    await record(res.usage)
    messages.push({ role: 'assistant', content: res.content })
    const out = res.content.find(b => b.type === 'tool_use' && b.name === LOOK_TOOL.name)
    if (out?.type === 'tool_use') {
      list = found(out.input, asks.length)
      await Promise.all([...new Set(list.flatMap(f => f?.proofs.map(p => p.url) ?? []))].filter(u => !(u in pages)).slice(0, 12).map(async u => { pages[u] = await page(u).catch(() => '') }))
      const miss = lookAgain(list, pages)
      if (!miss || again) break
      again = true
      messages.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: out.id, content: `근거를 확인하지 못했다.\n${miss}\n다른 사이트에서 찾거나 본문에 이어서 적힌 부분을 그대로 옮겨, 모든 물음의 답을 ${LOOK_TOOL.name} 도구로 다시 낸다.` }] })
    } else if (res.stop_reason === 'end_turn') messages.push({ role: 'user', content: `${LOOK_TOOL.name} 도구로 낸다.` })
    else if (res.stop_reason !== 'pause_turn') break
  }
  return list.map((f, i) => lookVerdict(f, pages, `${asks[i].post_text}\n${asks[i].facts ?? ''}`))
}
/** 오늘 기사를 찾은 횟수. 도는 상태(comment_reply_info)에 함께 적는다 */
interface Looks { day: string; n: number }
async function looked(): Promise<Looks> {
  const { data, error } = await sb.from('app_settings').select('value').eq('key', 'comment_reply_info').maybeSingle()
  // 몇 번 찾았는지 모르면 오늘은 더 찾지 않는다
  if (error) return { day: today(), n: LOOK_DAY }
  const last = data?.value?.looks
  return { day: today(), n: last?.day === today() ? Number(last.n) || 0 : 0 }
}
type Asked = Parameters<typeof judgeRequest>[0][number]
/** AI 가 정한 답. 쓸 수 없는 답글은 까닭을 알려 하나씩 한 번 더 쓰게 한다. 하나가 막혀도 나머지는 답하고, 그래도 안 되면 정해 둔 글 */
async function decide(list: Asked[], recent: string[]): Promise<Judged[]> {
  const think = async (some: Asked[]): Promise<Judged[]> => {
    const res = await client().messages.create({ model: MODEL, max_tokens: MAX_TOKENS, system: SYSTEM, messages: [{ role: 'user', content: judgeRequest(some, recent, today()) }] })
    await record(res.usage)
    return verdicts(res.content.map(b => (b.type === 'text' ? b.text : '')).join(''), some)
  }
  const first = await think(list)
  return await Promise.all(first.map(async (v, i) => {
    if (!v.redo) return v
    const again = (await think([{ ...list[i], fix: v.redo }]).catch(() => []))[0]
    return again && again.status !== '사람 확인' ? again : v
  }))
}
const mapAsk = (r: Pick<Row, 'platform' | 'followup' | 'body'>) => r.platform === 'instagram' && !r.followup && wantsMap(r.body)
/** 지도 링크를 메시지로 한 번. DB 가 댓글마다 한 번만 내주고, 보냈는지 모르면 다시 보내지 않는다. 보낸 것이 확실할 때만 true */
async function sendMap(id: string): Promise<boolean> {
  const comment = await rpc<string | null>('comment_dm_claim', { p_id: id })
  if (!comment) return false
  let state = '보냄', why: string | null = null
  try {
    const token = await secret('INSTAGRAM_ACCESS_TOKEN')
    if (!token) throw new Told('인스타그램 연결이 끊겼습니다.')
    let r: Response
    try {
      r = await fetch(`${GRAPH}/me/messages`, { method: 'POST', signal: AbortSignal.timeout(25_000), redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ recipient: { comment_id: comment }, message: { text: MAP_DM } }) })
    } catch { throw new Unsure('답이 오지 않아 메시지가 갔는지 알 수 없습니다.') }
    const b = await r.json().catch(() => ({})) as Fault & { message_id?: string }
    if (r.status >= 500 || (r.ok && !b.message_id && !b.error)) throw new Unsure('답이 오지 않아 메시지가 갔는지 알 수 없습니다.')
    if (!r.ok || b.error) throw new Told(`메시지 오류 ${r.status}${b.error?.code ? ` (${b.error.code})` : ''}`)
  } catch (e) { state = e instanceof Unsure ? '확인 필요' : '실패'; why = said(e) }
  // 기록이 실패해도 '보내는 중'으로 남아 다시 보내지 않는다
  await rpc('comment_dm_done', { p_id: id, p_state: state, p_error: why }).catch(() => undefined)
  return state === '보냄'
}
async function judge(looks: Looks, asked: boolean): Promise<string | null> {
  const { data, error } = await sb.from('comment_replies').select('id,platform,thread_id,post_url,post_text,body,reply,followup,talk,commented_at').eq('status', '새 댓글').order('commented_at').limit(JUDGE_MAX)
  if (error) throw new Told('댓글 목록을 읽지 못했습니다.')
  const rows = (data ?? []) as Row[], out: (Verdict & { id: string })[] = [], ask: Row[] = []
  const threads = [...new Set(rows.filter(r => r.followup).map(r => r.thread_id))]
  const past = threads.length ? (await sb.from('comment_replies').select('thread_id').in('thread_id', threads).eq('status', '답함').is('sent_by', null).neq('reply', '')).data ?? [] : []
  const on = rows.some(r => mapAsk(r)) && await rpc<boolean>('comment_reply_on')
  for (const r of rows) {
    if (mapAsk(r)) {
      // 자동 답글이 꺼졌거나 밤이면 '새 댓글'로 두었다가 켜진 뒤 · 아침에. 오래된 것은 메시지 없이 답글만
      const fresh = Date.now() - Date.parse(r.commented_at) < MAP_MS
      if (fresh && (!on || !openHour(new Date()))) continue
      out.push({ id: r.id, ...mapReply(fresh && await sendMap(r.id)) })
      continue
    }
    const skip = skipReason(r.body) ?? (r.followup && past.filter(x => x.thread_id === r.thread_id).length >= THREAD_MAX ? '이미 여러 번 주고받은 대화입니다.' : null)
    if (skip) out.push({ id: r.id, status: '넘어감', reply: '', reason: skip, care: '' })
    else ask.push(r)
  }
  // 규칙과 우리 자료가 먼저. AI 에는 여기서 못 정한 것만 묻는다
  const facts = new Map<string, string>(), rest: Row[] = []
  for (const r of ask) {
    if (!facts.has(r.post_url)) facts.set(r.post_url, await material(r).catch(() => ''))
    r.facts = facts.get(r.post_url)
    const v = answerByRule(r, today())
    if (v) out.push({ id: r.id, ...v })
    else rest.push(r)
  }
  let failed: string | null = null
  const hunt = new Map<string, { row: Row; v: Verdict }[]>(), wait = new Set<string>()
  const far = (row: Row, v: Verdict) => hunt.set(row.post_url, [...(hunt.get(row.post_url) ?? []), { row, v }])
  if (rest.length) try {
    if (!(await closed(asked))) {
      const { data: recent } = await sb.from('comment_replies').select('reply').eq('status', '답함').neq('reply', '').order('sent_at', { ascending: false }).limit(15)
      const first = await decide(rest, (recent ?? []).map(p => p.reply))
      first.forEach(({ look: more, redo: _, ...v }, i) => (more ? far(rest[i], v) : out.push({ id: rest[i].id, ...v })))
    } else if (rest.some(r => isQuestion(r.body)) && !(await closed(true))) for (const r of rest) if (isQuestion(r.body)) far(r, { ...answerLeft(r), care: careOf(r.body)?.why ?? '' }) // '필요할 때만'이어도 자료에 없는 물음은 하루 몫 안에서 찾아본다
    // 한 번에 다 못 찾은 게시물은 '새 댓글'로 남아 다음 차례에. 하루 몫을 다 쓰면 준비해 둔 글로 답한다
    const left = LOOK_DAY - looks.n, groups = [...hunt.values()], now = left > 0 ? groups.slice(0, Math.min(LOOK_MAX, left)) : []
    if (left > 0) for (const g of groups.slice(now.length).flat()) wait.add(g.row.id)
    await Promise.all(now.map(async group => {
      looks.n++
      const got = await look(group.map(g => g.row)).catch(async e => { console.error('comment-reply', 'look', e instanceof Error ? e.name : 'error'); await blocked(e); return null })
      group.forEach((g, i) => out.push({ id: g.row.id, ...settle(g.v, got?.[i] ?? null) }))
    }))
  } catch (e) {
    console.error('comment-reply', 'judge', e instanceof Error ? e.name : 'error')
    // 잠깐 막힌 것일 수 있어 한 시간 안의 댓글은 다음 차례에 다시 묻고, 그보다 오래 기다린 것은 정해 둔 글로 답한다
    if (!(await blocked(e))) for (const r of rest) if (Date.now() - Date.parse(r.commented_at) < 3_600_000) wait.add(r.id)
    failed = 'AI를 부르지 못했습니다. 한 시간 넘게 기다린 댓글은 정해 둔 글로 답합니다.'
  }
  // AI 를 쓸 수 없었던 것도 멈춰 두지 않는다
  const done = new Set(out.map(o => o.id)), ready = new Map([...hunt.values()].flat().map(g => [g.row.id, g.v]))
  for (const r of rest) if (!done.has(r.id) && !wait.has(r.id)) out.push({ id: r.id, ...settle(ready.get(r.id) ?? answerLeft(r), null) })
  if (out.length) await rpc('comment_reply_judged', { p_list: out })
  return failed
}

// ── 달기
async function post(row: Pick<Row, 'platform' | 'thread_id'>, text: string): Promise<string> {
  const ig = row.platform === 'instagram'
  const token = ig ? await secret('INSTAGRAM_ACCESS_TOKEN') : await youtubeToken()
  if (!token) throw new Told('연결이 끊겼습니다. 다시 연결해 주세요.')
  let r: Response
  try {
    r = await fetch(ig ? `${GRAPH}/${encodeURIComponent(row.thread_id)}/replies` : `${YT}/comments?part=snippet`, {
      method: 'POST', signal: AbortSignal.timeout(25_000), redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': ig ? 'application/x-www-form-urlencoded' : 'application/json' },
      body: ig ? new URLSearchParams({ message: text }) : JSON.stringify({ snippet: { parentId: row.thread_id, textOriginal: text } }),
    })
  } catch { throw new Unsure('답이 오지 않아 달렸는지 알 수 없습니다. 게시물에서 확인해 주세요.') }
  const b = await r.json().catch(() => ({})) as Fault & { id?: string }
  if (r.status >= 500 || (r.ok && !b.id && !b.error)) throw new Unsure('답이 오지 않아 달렸는지 알 수 없습니다. 게시물에서 확인해 주세요.')
  if (!r.ok || b.error) throw fault(row.platform, r.status, b)
  return b.id!
}
/** by 가 없으면 자동. 같은 댓글을 두 번 집지 못하게 DB 가 한 번만 내준다 */
async function send(id: string, by: string | null, text: string | null): Promise<void> {
  const row = await rpc<Row | null>('comment_reply_claim', { p_id: id, p_by: by, p_text: text })
  if (!row) throw new Told('이미 처리한 댓글입니다. 화면을 새로 고쳐 주세요.')
  let reply: string
  try { reply = await post(row, row.reply) }
  catch (e) { await rpc('comment_reply_done', { p_id: id, p_status: e instanceof Unsure ? '확인 필요' : '실패', p_reply_id: null, p_error: said(e) }); throw e }
  // 달린 뒤의 기록이 실패해도 '실패'로 바꾸지 않는다(다시 달면 두 번). '보내는 중'으로 남아 5분 뒤 '확인 필요'가 된다
  await rpc('comment_reply_done', { p_id: id, p_status: '답함', p_reply_id: reply, p_error: null })
}
/** 매체에서 가리기 · 다시 보이기. 여러 번 해도 같으므로 매체가 먼저, 기록이 나중 */
async function hide(id: string, by: string, on: boolean): Promise<void> {
  const { data: row } = await sb.from('comment_replies').select('platform,comment_id,status').eq('id', id).maybeSingle()
  if (!row || (on ? ['보내는 중', '답함', '숨김'].includes(row.status) : row.status !== '숨김')) throw new Told('이미 처리한 댓글입니다. 화면을 새로 고쳐 주세요.')
  const ig = row.platform === 'instagram', token = ig ? await secret('INSTAGRAM_ACCESS_TOKEN') : await youtubeToken()
  if (!token) throw new Told('연결이 끊겼습니다. 다시 연결해 주세요.')
  const r = await fetch(ig ? `${GRAPH}/${encodeURIComponent(row.comment_id)}` : `${YT}/comments/setModerationStatus?id=${encodeURIComponent(row.comment_id)}&moderationStatus=${on ? 'heldForReview' : 'published'}`, {
    method: 'POST', signal: AbortSignal.timeout(25_000), redirect: 'error', headers: { Authorization: `Bearer ${token}` }, ...(ig ? { body: new URLSearchParams({ hide: String(on) }) } : {}),
  })
  const b = await r.json().catch(() => ({})) as Fault
  if (!r.ok || b.error) throw fault(row.platform, r.status, b)
  await rpc('comment_reply_hidden', { p_id: id, p_by: by, p_hide: on })
}
async function sendReady(): Promise<number> {
  const now = new Date()
  if (!openHour(now)) return 0
  const { count, error: failed } = await sb.from('comment_replies').select('id', { count: 'exact', head: true }).is('sent_by', null).not('sent_at', 'is', null).gte('sent_at', new Date(+now - 86_400_000).toISOString())
  // 하루 몇 개를 달았는지 모르면 달지 않는다
  if (failed || count == null) return 0
  const { data } = await sb.from('comment_replies').select('id').eq('status', '답글 준비').gte('commented_at', new Date(+now - FRESH_MS).toISOString()).order('commented_at').limit(Math.max(0, Math.min(SEND_MAX, DAY_MAX - count)))
  let n = 0
  for (const r of data ?? []) {
    // 도는 사이에 껐으면 바로 멈춘다
    if (!(await rpc<boolean>('comment_reply_on'))) break
    try { await send(r.id, null, null); n++ } catch { /* 그 댓글의 상태에 적혀 있다 */ }
  }
  return n
}
async function run(asked = false) {
  const on = await rpc<boolean>('comment_reply_on')
  const looks = await looked(), info = await collect(), ai = await judge(looks, asked), sent = on ? await sendReady() : 0
  await rpc('comment_reply_info', { p_info: { ran_at: new Date().toISOString(), ...info, ai, looks } })
  return { on, sent }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const b = await req.json().catch(() => ({})) as { action?: string; id?: string; text?: string; code?: string; hide?: boolean; list?: Asked[] }
  try {
    if (b.action === 'tick') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await run())
    }
    if (b.action === 'dmcheck') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      const token = await secret('INSTAGRAM_ACCESS_TOKEN')
      if (!token) return json({ ok: false, error: '연결이 끊겼습니다.' })
      const r = await fetch(`${GRAPH}/me/conversations?platform=instagram&limit=1&fields=id`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(25_000), redirect: 'error' })
      const x = await r.json().catch(() => ({})) as Fault
      return json({ ok: r.ok && !x.error, status: r.status, code: x.error?.code ?? null })
    }
    // 예시 댓글에 뭐라고 답할지만 본다. 아무 데도 달지 않고 적지도 않는다 (규칙을 고친 뒤 확인용)
    if (b.action === 'rehearse') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      const all = (b.list ?? []).slice(0, 20), ruled = all.map(x => (wantsMap(x.body) ? mapReply(true) : answerByRule(x, today()))), list = all.filter((_, i) => !ruled[i])
      const open = list.length > 0 && !(await closed(true)), first: Judged[] = open ? await decide(list, []) : list.map(answerLeft), far = first.flatMap((v, i) => (v.look ? [i] : []))
      // 같은 게시물의 물음만 넣었을 때 기사까지 찾아본다
      const got = far.length && new Set(list.map(x => x.post_text)).size === 1 ? await look(far.map(i => list[i])) : []
      const rest = first.map((v, i) => (v.look ? settle(v, got[far.indexOf(i)] ?? null) : v))
      return json({ list: ruled.map(v => v ?? rest.shift()) })
    }
    const authorization = req.headers.get('Authorization') ?? ''
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: { user } } = await caller.auth.getUser(authorization.replace(/^Bearer /, ''))
    if (!user) return json({ error: '로그인이 필요합니다.' }, 401)
    if (b.action === 'connect') {
      if ((await caller.rpc('is_admin')).data !== true) return json({ error: '관리자만 연결할 수 있습니다.' }, 403)
      if (!b.code) return json({ error: '구글 로그인을 마치지 못했습니다.' }, 400)
      const t = await googleToken({ code: b.code, redirect_uri: 'postmessage', grant_type: 'authorization_code' })
      if (!t.ok || !t.body.access_token) throw new Told('유튜브를 연결하지 못했습니다. 다시 눌러 주세요.')
      if (!t.body.scope?.split(' ').includes(YT_SCOPE)) throw new Told('댓글 권한을 허용하지 않았습니다. 다시 눌러 허용해 주세요.')
      if (!t.body.refresh_token) throw new Told('구글이 계속 쓸 권한을 주지 않았습니다. 다시 눌러 주세요.')
      const me = await get<{ items?: { id: string; snippet: { title: string } }[] }>('youtube', `${YT}/channels?part=snippet&mine=true`, t.body.access_token)
      if (me.items?.[0]?.id !== OUR_CHANNEL) throw new Told(`더위클리 채널이 아닌 '${me.items?.[0]?.snippet.title ?? '채널 없는 계정'}'으로 로그인했습니다. 더위클리 채널을 골라 주세요.`)
      await rpc('comment_youtube_token_set', { p_value: t.body.refresh_token })
      return json({ ok: true })
    }
    if (!(await rpc<boolean>('comment_reply_may', { p_user: user.id }))) return json({ error: '검수자만 할 수 있습니다.' }, 403)
    if (b.action === 'check') return json(await run(true))
    if (b.action === 'hide' && /^[0-9a-f-]{36}$/i.test(b.id ?? '') && typeof b.hide === 'boolean') { await hide(b.id!, user.id, b.hide); return json({ ok: true }) }
    if (b.action === 'send' && /^[0-9a-f-]{36}$/i.test(b.id ?? '')) {
      const text = String(b.text ?? '').trim()
      if (!text || [...text].length > 500) throw new Told('답글은 1자부터 500자까지입니다.')
      await send(b.id!, user.id, text)
      return json({ ok: true })
    }
    return json({ error: '요청 형식을 확인해 주세요.' }, 400)
  } catch (e) {
    if (!(e instanceof Told) && !(e instanceof Unsure)) console.error('comment-reply', e instanceof Error ? e.name : 'error')
    return json({ error: said(e) }, 400)
  }
})

// 영상 편집 작업 처리기(맥)용 창구 (2026-11-27)
//  · 로그인 확인 끔(verify_jwt false) — 대신 작업 처리기 열쇠(scope video_worker)를 DB 가 확인한다
//  · 요청 받기 · 끝내기는 DB 함수 agent_video_job_* 를 작업 처리기가 직접 부른다
//  · action 없음: 미리보기 올릴 주소를 만들어 준다 · action 'cover': 표지 미리보기(JPEG) 올릴 주소
//  · action 'clips' · 'voice': 편집 화면에서 보는 작은 촬영 영상 · 멘트 소리 올릴 주소 (임시 사본 — 2주 지나면 지움 · 원본은 드라이브)
//  · action 'research': 그 팝업의 기사와 공식 안내를 웹에서 찾아 정리한다 (2026-12-24 · 검색에 없던 기사는 버림 · 협업 공간은 홈페이지 목록과 견줌)
//  · action 'rings': 커버 사진에서 눈이 가야 할 물건의 자리 · action 'photos': 커버 사진 묶음(JPEG) 올릴 주소
//  · action 'plan': 맥이 보낸 장면 사진으로 편집 지시서를 Claude Console(API · 서버 함수 비밀 ANTHROPIC_API_KEY)에 묻는다
//  · action 'point': 완성될 화면을 보이고 마우스 포인터가 누를 물건의 자리를 묻는다 (2026-12-23). 지키는 것은 'plan' 과 같다
//    (대표 지시 'ai들은 모두 클로드 콘솔에' — 맥의 Claude Code 개인 로그인을 쓰지 않는다). 사용량은 ai_usage_log 에 적고 월 한도 · 크레딧 · 하루 횟수를 지킨다.
//  · 요청에 look.manual 이 있으면(직접 쓰기 · 2026-12-30) plan · research · rings · items · point 를 AI 없이 바로 답한다 (manual.ts)
//  · AI 를 못 쓰면(쓰지 않기로 함 · 필요할 때만 · 한도) 그 요청을 직접 쓰기로 바꿔 '멘트 확인'까지 간다. 저절로 만든 요청도 사람이 멘트를 본 뒤에만 만든다
//  · 웹에서 기사 찾기는 요청할 때 켠 것(look.research)만. 팝업 이름 · 기간 · 주소는 팝업 스케줄에서 가져온다
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4'
import { checkClips, checkSnaps, clipLine, creditOpen, DAILY_PLAN_LIMIT, ITEM_MAX_TOKENS, parsePlan, parsePoints, PLAN_MAX_TOKENS, PLAN_MODEL, SAVER_MODEL, planRequest, POINT_MAX_TOKENS, POINT_SYSTEM, snapLine } from './plan.ts'
import { checkResearch, dated, fillPlan, ITEM_SYSTEM, learnedText, misshapen, parseRings, parseSpans, readSpaces, reelSystem, seriesOf, seriesText, RESEARCH_MAX_TOKENS, RESEARCH_SEARCHES, RESEARCH_SYSTEM, RESEARCH_KEEP_DAYS, researchKey, researchRequest, researchText, RING_SYSTEM, SPACES_URL, stepless, syllableBudget, weakOpen, type Found, type Research, type Space } from './reel.ts'
import { factsOf, isManual, MANUAL_HINT, MANUAL_NOTE, manualPlan, manualSeries, type AutoPopupRow, type PopupRow, type ReelFacts } from './manual.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

type Content = Anthropic.Messages.ContentBlockParam[]
const photo = (data: string): Content[number] => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })

interface Job { id: string; title: string; template: string; instructions: string | null; target_seconds: number; source_folder: string; parent_id: string | null; created_by: string | null; review_script: boolean; script_ok_at: string | null; look: { series?: string; manual?: boolean; research?: boolean; fell?: boolean } | null }
/** 로그인한 사람이 화면에서 'AI가 초안 쓰기'를 골라 요청한 것만. 저절로 만든 요청(created_by 없음)과 고르지 않은 예전 요청은 아니다 */
const askedBy = (job: Job) => !!job.created_by && job.look?.manual === false

/** 크레딧 · 월 한도 · 하루 횟수를 넘었으면 이유를 돌려준다. what: 무엇을 못 하는지 */
async function closed(admin: SupabaseClient, source: string, asked: boolean, what: string): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month, today] = await Promise.all([
    admin.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(),
    admin.rpc('ai_budget_state', { p_source: source, p_asked: asked }),
    admin.from('ai_usage_log').select('id', { count: 'exact', head: true }).eq('source', source).gte('created_at', new Date(Date.now() - 86_400_000).toISOString()),
  ])
  if (!creditOpen(credit.data?.value as never, Date.now())) return `남은 AI 크레딧이 없어 ${what}`
  const m = month.data as { ok?: boolean; say?: string } | null
  if (m?.ok === false) return `${m.say || '이번 달 AI 한도에 닿았습니다.'} ${what}`
  return (today.count ?? 0) >= DAILY_PLAN_LIMIT ? `오늘 AI 횟수를 다 써 ${what}` : ''
}

// 기사 찾기는 한 단계 가벼운 모델로 (2026-11-23 대표 '나머지는 소넷' · 12월 릴스 비용의 절반이 여기서 나옴 — 주소와 제목은 checkResearch 가 검색 결과와 다시 견줌).
// 대본과 화면 자리는 그대로 두고, 릴스 몫이 빨리 줄 때(절약)만 한 단계 가볍게
async function modelOf(admin: SupabaseClient, source: string, asked: boolean): Promise<string> {
  if (source === 'video-research') return SAVER_MODEL
  const { data } = await admin.rpc('ai_budget_state', { p_source: source, p_asked: asked })
  return (data as { mode?: string } | null)?.mode === 'saver' ? SAVER_MODEL : PLAN_MODEL
}
// 웹 검색을 쓰는 호출: 표시 하나를 달면 검색을 되풀이할 때 앞서 읽은 결과를 싸게 다시 읽는다 (답은 그대로)
/** Claude Console 에 묻고 사용량을 적는다. 답이 중간에 끊겼으면 text 가 빈 글. searches 가 있으면 웹에서 찾게 하고 찾은 주소를 돌려준다 */
async function ask(admin: SupabaseClient, source: string, asked: boolean, system: string, max_tokens: number, content: Content, searches = 0): Promise<{ text: string; end: string; found: Found[]; model: string }> {
  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
  const tools = searches ? [{ type: 'web_search_20260209', name: 'web_search', max_uses: searches, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }] : undefined
  const messages: Anthropic.Messages.MessageParam[] = [{ role: 'user', content }], found: Found[] = []
  const model = await modelOf(admin, source, asked)
  let text = '', end = ''
  for (let turn = 0; turn < 4; turn++) {
    const res = await client.messages.create({ model, max_tokens, system: tools ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system, messages, ...(tools ? { tools } : {}) } as never) as Anthropic.Messages.Message
    const u = res.usage as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null; server_tool_use?: { web_search_requests?: number } | null }
    await admin.rpc('ai_usage_record', {
      p_source: source, p_agent: null, p_model: model, p_input: u.input_tokens ?? 0, p_output: u.output_tokens ?? 0,
      p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: u.server_tool_use?.web_search_requests ?? 0,
    })
    for (const b of res.content as unknown as { type: string; content?: unknown }[]) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) found.push(...(b.content as Found[]).filter(r => r.url).map(r => ({ url: String(r.url), title: String(r.title ?? '') })))
    }
    text += res.content.map(b => (b.type === 'text' ? b.text : '')).join('')
    end = `${res.stop_reason} · ${u.output_tokens ?? 0}`
    // 찾는 중에 쉬어 가면 이어서 묻는다
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content as never }); continue }
    return { text: res.stop_reason === 'max_tokens' ? '' : text, end, found, model }
  }
  return { text: '', end, found, model }
}

/** Console 이 한도로 거절했으면 다른 AI 도 함께 쉬게 알리고 쉬운 말로 */
async function failed(admin: SupabaseClient, e: unknown): Promise<string> {
  const why = e instanceof Error ? e.message : String(e)
  if (!/credit balance|API usage limits/i.test(why)) return `AI 를 부르지 못했습니다: ${why.slice(0, 200)}`
  await admin.rpc('ai_console_blocked')
  return '이번 달 AI 한도에 닿았습니다. 매달 1일 오전 9시에 다시 됩니다.'
}

/** 포인터가 누를 자리. 못 정하면 points null + 이유 — 맥은 포인터 없이 만들고 그 사실을 적는다 */
async function makePoints(admin: SupabaseClient, job: Job, rawSnaps: unknown): Promise<Response> {
  const snaps = checkSnaps(rawSnaps)
  if (typeof snaps === 'string') return json({ error: snaps }, 400)
  const stop = await closed(admin, 'video-aim', askedBy(job), '포인터 자리를 정하지 못했습니다.')
  if (stop) return json({ points: null, reason: stop })
  try {
    const { text, end, model } = await ask(admin, 'video-aim', askedBy(job), POINT_SYSTEM, POINT_MAX_TOKENS, snaps.flatMap(s => [{ type: 'text', text: snapLine(s) }, photo(s.image)] as Content))
    const points = parsePoints(text)
    if (points) return json({ points, model })
    console.error('포인터 자리를 읽지 못함', job.id, end)
    return json({ points: null, again: true, reason: `포인터 자리 답을 읽지 못했습니다 (${end}).` })
  } catch (e) {
    return json({ points: null, reason: await failed(admin, e) })
  }
}

const seoulDay = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)

/** 그 팝업의 기사 · 기간 · 장소. 못 찾아도 영상은 만든다(보이는 것만으로) — research null + 이유 */
async function makeResearch(admin: SupabaseClient, job: Job): Promise<Response> {
  // 같은 팝업을 일주일 안에 다시 만들면 앞서 찾은 기사를 그대로 쓴다 (2026-12-27 — 한 팝업을 아홉 번 넘게 다시 만들며 매번 새로 찾던 것)
  const key = await researchKey(job, job.source_folder)
  if (key) {
    const { data: kept } = await admin.from('reel_research').select('research').eq('key', key).gte('made_at', new Date(Date.now() - RESEARCH_KEEP_DAYS * 86_400_000).toISOString()).maybeSingle()
    if (kept) return json({ research: kept.research, kept: true })
  }
  // 찾아 온 기사를 멘트에 쓴 일이 드물어(12월 27 ~ 28일 42편 가운데 1편) 요청할 때 켠 것만 찾는다
  if (job.look?.research !== true) return json({ research: null, reason: '웹에서 기사를 찾지 않았습니다.' })
  const stop = await closed(admin, 'video-research', askedBy(job), '기사를 찾지 못했습니다.')
  if (stop) return json({ research: null, reason: stop })
  // 목록을 못 읽으면 협업 공간이 아닌 것으로 본다(소개를 넣지 않음)
  const spaces: Space[] = await fetch(SPACES_URL, { signal: AbortSignal.timeout(15_000) }).then(r => (r.ok ? r.text() : '')).then(readSpaces).catch(() => [])
  const today = seoulDay()
  try {
    const { text, end, found } = await ask(admin, 'video-research', askedBy(job), RESEARCH_SYSTEM, RESEARCH_MAX_TOKENS, [{ type: 'text', text: researchRequest(job, job.source_folder, spaces, today) }], RESEARCH_SEARCHES)
    const research = checkResearch(text, found, spaces, `${job.title} ${job.instructions ?? ''}`)
    // 기사를 하나도 못 찾은 답은 두지 않는다 — 다음에 다시 찾는다
    if (research?.articles.length && key) await admin.from('reel_research').upsert({ key, research, made_at: new Date().toISOString() })
    if (research) return json({ research, spaces: spaces.length })
    console.error('자료를 읽지 못함', job.id, end)
    return json({ research: null, again: true, reason: `기사 정리를 읽지 못했습니다 (${end}).` })
  } catch (e) {
    return json({ research: null, reason: await failed(admin, e) })
  }
}

/** 커버 사진에서 눈이 가야 할 물건의 자리. 못 정하면 rings null — 커버는 동그라미 없이 만든다 */
async function makeRings(admin: SupabaseClient, job: Job, raw: unknown): Promise<Response> {
  const photos = checkSnaps((Array.isArray(raw) ? raw.slice(0, 4) : []).map((image, i) => ({ block: i, shot: 0, image })))
  if (typeof photos === 'string') return json({ error: photos }, 400)
  const stop = await closed(admin, 'video-cover', askedBy(job), '커버에서 가리킬 자리를 정하지 못했습니다.')
  if (stop) return json({ rings: null, reason: stop })
  try {
    const { text, end } = await ask(admin, 'video-cover', askedBy(job), RING_SYSTEM, POINT_MAX_TOKENS, photos.flatMap((p, i) => [{ type: 'text', text: `사진 ${i}` }, photo(p.image)] as Content))
    const rings = parseRings(text, photos.length)
    if (rings) return json({ rings })
    console.error('커버 자리를 읽지 못함', job.id, end)
    return json({ rings: null, reason: `커버 자리 답을 읽지 못했습니다 (${end}).` })
  } catch (e) {
    return json({ rings: null, reason: await failed(admin, e) })
  }
}

/** 아이템 멘트마다 그 물건이 보이는 시간. 못 정하면 spans null — 맥은 처음 고른 장면을 그대로 쓴다 */
async function makeSpans(admin: SupabaseClient, job: Job, rawClips: unknown): Promise<Response> {
  const views = checkClips(rawClips)
  if (typeof views === 'string') return json({ error: views }, 400)
  // 얼굴 조각이 섞였으면 방문객 얼굴 확인, 아니면 물건 확인 (맥이 보내는 이름으로 앎)
  const source = views.some(v => v.name.startsWith('조각')) ? 'video-face' : 'video-aim'
  const stop = await closed(admin, source, askedBy(job), '아이템이 보이는 장면을 확인하지 못했습니다.')
  if (stop) return json({ spans: null, reason: stop })
  try {
    const { text, end } = await ask(admin, source, askedBy(job), ITEM_SYSTEM, ITEM_MAX_TOKENS, views.flatMap((v, i) => [{ type: 'text', text: `사진 ${i}: ${v.name} · 왼쪽 위부터 오른쪽으로, 윗줄 다음 아랫줄 · 각 칸 시각(초): ${v.times.join(', ')}` }, photo(v.image)] as Content))
    const spans = parseSpans(text, views.length)
    if (spans) return json({ spans })
    console.error('아이템 장면을 읽지 못함', job.id, end)
    return json({ spans: null, reason: `아이템 장면 답을 읽지 못했습니다 (${end}).` })
  } catch (e) {
    return json({ spans: null, reason: await failed(admin, e) })
  }
}

/** 지시서를 못 만들면 plan null + 이유 — 맥은 영상을 만들지 않고 그 이유로 실패를 알린다. again: 한 번 더 물어볼 만한 때 */
async function makePlan(admin: SupabaseClient, job: Job, body: { clips?: unknown; research?: unknown; form?: string; fix?: string; hook?: boolean }): Promise<Response> {
  if (body.form !== 'two') return json({ plan: null, reason: '영상 만드는 맥의 프로그램이 예전 버전입니다. 새 버전으로 바꾼 뒤 다시 요청해 주세요.' })
  const clips = checkClips(body.clips)
  if (typeof clips === 'string') return json({ error: clips }, 400)
  const stop = await closed(admin, 'video-plan', askedBy(job), '멘트를 쓰지 못했습니다.')
  if (stop) return await toHand(admin, job, clips, stop)

  let parentPlan: unknown
  if (job.parent_id) {
    const { data: parent } = await admin.from('video_edit_jobs').select('plan').eq('id', job.parent_id).maybeSingle()
    const p = parent?.plan as { form?: string; title?: string; place?: string; blocks?: Record<string, unknown>[]; clips?: unknown } | null
    if (p?.blocks) parentPlan = { form: p.form, title: p.title, place: p.place, blocks: p.blocks.map(({ role, label, about, card, say, shots }) => ({ role, label, about, card, say, shots })), clips: p.clips }
  }
  const today = seoulDay(), research = (body.research ?? asResearch(job.look?.series === 'route' ? null : await readFacts(admin, job, today))) as Research | null
  // 첫 3초 규칙: 설정이 켜져 있고, 맥의 프로그램이 이 모양을 그릴 줄 알 때만
  const series = seriesOf(job.look?.series)
  const { data: rule } = body.hook && !series ? await admin.from('app_settings').select('value').eq('key', 'reel_hook').maybeSingle() : { data: null }
  const hook = (rule?.value as { on?: boolean } | null)?.on === true

  // 대시보드 '개선할 것'에서 사람이 반영한 제작 규칙 (표 content_improvements). 못 읽어도 만들기를 멈추지 않는다
  const { data: learned } = await admin.from('content_improvements').select('title').eq('action', '제작 규칙').eq('status', '반영').order('decided_at', { ascending: false }).limit(12)

  const content: Content = []
  clips.forEach((c, i) => {
    content.push({ type: 'text', text: clipLine(c, i) })
    content.push(photo(c.image))
  })
  content.push({ type: 'text', text: `${planRequest({ ...job, parent_plan: parentPlan })}\n목표 글자 수: 모든 say 를 더해 ${syllableBudget(job.target_seconds)}자 이하${researchText(research, today)}${learnedText((learned ?? []).map(x => x.title))}${seriesText(series)}${body.fix ? `\n\n앞서 쓴 지시서의 문제: ${String(body.fix).slice(0, 300)} 이 문제를 고쳐 다시 쓴다.` : ''}` })

  try {
    const { text, end, model } = await ask(admin, 'video-plan', askedBy(job), reelSystem(hook), PLAN_MAX_TOKENS, content)
    const raw = parsePlan(text)
    if (raw) {
      const { plan, why: wrong } = fillPlan(raw, research, `${job.title} ${job.instructions ?? ''} ${JSON.stringify((parentPlan as { blocks?: unknown } | undefined)?.blocks ?? '')}`, today, series)
      const why = wrong || misshapen(plan, series) || dated(plan)
      if (hook) plan.hook = 1
      // 그림이나 첫 답이 빠진 것은 한 번만 다시 묻는다 (또 빠져도 만들기를 멈추지 않는다)
      const bare = why || body.fix ? '' : (series === 'curation' ? '' : stepless(plan)) || (hook ? weakOpen(plan) : '')
      if (bare) return json({ plan: null, again: true, fix: bare, reason: bare })
      return why ? json({ plan: null, again: true, fix: why, reason: `AI 가 쓴 멘트에서 확인할 수 없는 내용을 뺄 수 없었습니다: ${why}` }) : json({ plan, model })
    }
    console.error('지시서를 읽지 못함', job.id, end)
    return json({ plan: null, again: true, reason: `AI 가 쓴 지시서를 읽지 못했습니다 (${end}).` })
  } catch (e) {
    return await toHand(admin, job, clips, await failed(admin, e))
  }
}

/** 팝업 스케줄에서 이 촬영 폴더의 팝업을 찾는다. 못 읽거나 못 찾으면 null (만들기를 멈추지 않는다) */
async function readFacts(admin: SupabaseClient, job: Job, today: string): Promise<ReelFacts | null> {
  const [a, b] = await Promise.all([
    admin.from('popups').select('doc,starts,ends').is('removed_at', null).order('starts', { ascending: false, nullsFirst: false }).limit(500),
    admin.from('auto_popups').select('title,region,start_on,end_on').order('end_on', { ascending: false }).limit(500),
  ])
  if (a.error || b.error) console.error('팝업 스케줄을 읽지 못함', job.id, a.error?.message ?? b.error?.message)
  return factsOf(job.source_folder, job.instructions, today, (a.data ?? []) as PopupRow[], (b.data ?? []) as AutoPopupRow[])
}
/** 팝업 스케줄의 자료를 기사에서 찾은 자료와 같은 모양으로. 협력업체인지는 모르니 공간 이름은 쓰지 않게 한다 */
const asResearch = (f: ReelFacts | null): Research | null => (f?.name ? { popup: { name: f.name, brand: '', open: f.open, until: f.until, hours: f.hours, book: f.book ? '예약 필요' : '', ref: 0 }, venue: { name: f.venue, address: f.road, area: f.area }, partner: null, articles: [] } : null)

type Clips = { name: string; duration: number }[]
const handPlan = async (admin: SupabaseClient, job: Job, clips: Clips) => {
  const today = seoulDay()
  return manualPlan(job, clips.map(c => c.duration), { names: clips.map(c => c.name), facts: manualSeries(job.look?.series) ? await readFacts(admin, job, today) : null, directions: job.look?.fell === true, today })
}

/** AI 를 못 쓰면 멈추지 않고 직접 쓰기로 바꾼다. 멘트를 먼저 보는 요청은 바로 채운 글을 주고,
 *  바로 만드는 요청(저절로 만든 것)은 '멘트 먼저 보기'로 바꿔 줄에 다시 세운다 — 맥이 곧 다시 가져가 '멘트 확인'까지 간다. 직접 쓰기는 AI 를 부르지 않아 되풀이되지 않는다 */
async function toHand(admin: SupabaseClient, job: Job, clips: Clips, why: string): Promise<Response> {
  const next: Job = { ...job, look: { ...job.look, manual: true, fell: true } }, made = await handPlan(admin, next, clips)
  if ('reason' in made) return json({ plan: null, reason: job.look?.series === 'route' ? `${why} ${made.reason}` : `${why} ${MANUAL_HINT}` })
  const change = job.review_script ? { look: next.look } : { look: next.look, review_script: true, status: '대기', worker: null, claimed_at: null }
  const { data, error } = await admin.from('video_edit_jobs').update(change).eq('id', job.id).eq('status', '편집 중').is('script_ok_at', null).select('id')
  if (error || !data?.length) return json({ plan: null, reason: `${why} ${MANUAL_HINT}` })
  return job.review_script ? json({ plan: made.plan }) : json({ plan: null, reason: `${why} 멘트를 사람이 확인하는 요청으로 바꿨습니다.` })
}

/** 직접 쓰는 요청이면 AI 를 부르지 않고 바로 답한다. 직접 쓰는 요청이 아니면 null (2026-12-30) */
async function byHand(admin: SupabaseClient, job: Job, action: string, rawClips: unknown): Promise<Response | null> {
  if (!isManual(job.look)) return null
  if (action === 'research') return json({ research: null, reason: MANUAL_NOTE })
  if (action === 'rings') return json({ rings: null, reason: MANUAL_NOTE })
  // 얼굴 확인도 이 답을 받는다: 맥이 찾은 얼굴을 모두 가린 채로 두고, 사람이 완성본을 보고 확인해야 배포된다 (DB reel_faces_open)
  if (action === 'items') return json({ spans: null, reason: MANUAL_NOTE })
  if (action === 'point') return json({ points: null, reason: MANUAL_NOTE })
  // 안내 글이 그대로 녹음되지 않게, 멘트를 먼저 보는 요청만
  if (!job.review_script) return json({ plan: null, reason: "직접 쓰기는 '만들기 전에 멘트를 먼저 보고 고치기'를 켜야 합니다." })
  const clips = checkClips(rawClips)
  if (typeof clips === 'string') return json({ error: clips }, 400)
  const made = await handPlan(admin, job, clips)
  return 'reason' in made ? json({ plan: null, reason: made.reason }) : json({ plan: made.plan })
}

const NAMES: Record<string, string> = { cover: '.jpg', photos: '-photos.jpg', clips: '-clips.mp4', voice: '-voice.m4a' }
/** 편집 화면용 임시 사본은 두 주만 둔다. 완성본 미리보기와 표지는 건드리지 않는다 */
async function dropOld(admin: SupabaseClient) {
  const { data } = await admin.storage.from('video-edits').list('previews', { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } })
  const old = (data ?? []).filter(f => /^[0-9a-f-]{36}-(clips\.mp4|voice\.m4a|photos\.jpg)$/.test(f.name) && Date.parse(f.created_at) < Date.now() - 14 * 86_400_000)
  if (old.length) await admin.storage.from('video-edits').remove(old.map(f => `previews/${f.name}`))
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST 만 받습니다.' }, 405)
  if (Number(req.headers.get('content-length') ?? 0) > 12_000_000) return json({ error: '요청이 너무 큽니다.' }, 413)
  let body: { token?: string; job_id?: string; action?: string; clips?: unknown; snaps?: unknown; photos?: unknown; research?: unknown; form?: string; fix?: string; hook?: boolean }
  try { body = await req.json() } catch { return json({ error: '요청 형식이 맞지 않습니다.' }, 400) }
  const token = String(body.token ?? '')
  const jobId = String(body.job_id ?? '')
  if (!/^wkly_[0-9a-f]{48}$/.test(token) || !/^[0-9a-f-]{36}$/.test(jobId)) return json({ error: '요청 형식이 맞지 않습니다.' }, 400)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  // 열쇠가 맞고 그 요청이 '편집 중'일 때만 통과
  const { data: path, error } = await admin.rpc('agent_video_job_check', { p_token: token, p_id: jobId })
  if (error || typeof path !== 'string') return json({ error: error?.message ?? '확인하지 못했습니다.' }, 403)

  if (['plan', 'research', 'rings', 'items', 'point'].includes(body.action ?? '')) {
    const { data, error: missing } = await admin.from('video_edit_jobs').select('id,title,template,instructions,target_seconds,source_folder,parent_id,created_by,review_script,script_ok_at,look').eq('id', jobId).is('removed_at', null).single()
    if (missing || !data) return json({ error: '요청을 찾지 못했습니다.' }, 404)
    const job = data as Job, answer = await byHand(admin, job, String(body.action), body.clips)
    if (answer) return answer
    if (body.action === 'plan') return await makePlan(admin, job, body)
    if (body.action === 'research') return await makeResearch(admin, job)
    if (body.action === 'rings') return await makeRings(admin, job, body.photos)
    if (body.action === 'items') return await makeSpans(admin, job, body.clips)
    return await makePoints(admin, job, body.snaps)
  }

  if (body.action && !(body.action in NAMES)) return json({ error: '모르는 요청입니다.' }, 400)
  if (body.action === 'clips') await dropOld(admin).catch(e => console.error('지난 사본 정리 실패', e))
  const target = body.action ? path.replace(/\.mp4$/, NAMES[body.action]) : path
  const { data, error: signError } = await admin.storage.from('video-edits').createSignedUploadUrl(target, { upsert: true })
  if (signError || !data) return json({ error: signError?.message ?? '올릴 주소를 만들지 못했습니다.' }, 500)
  return json({ path: target, upload_url: data.signedUrl })
})

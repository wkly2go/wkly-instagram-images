// 영상 편집 작업 처리기(맥)용 창구 (2026-11-27)
//  · 로그인 확인 끔(verify_jwt false) — 대신 작업 처리기 열쇠(scope video_worker)를 DB 가 확인한다
//  · 요청 받기 · 끝내기는 DB 함수 agent_video_job_* 를 작업 처리기가 직접 부른다
//  · action 없음: 미리보기 올릴 주소를 만들어 준다 · action 'cover': 표지 미리보기(JPEG) 올릴 주소
//  · action 'clips' · 'voice': 편집 화면에서 보는 작은 촬영 영상 · 멘트 소리 올릴 주소 (임시 사본 — 2주 지나면 지움 · 원본은 드라이브)
//  · action 'plan': 맥이 보낸 장면 사진으로 편집 지시서를 Claude Console(API · 서버 함수 비밀 ANTHROPIC_API_KEY)에 묻는다
//  · action 'point': 완성될 화면을 보이고 마우스 포인터가 누를 물건의 자리를 묻는다 (2026-12-23). 지키는 것은 'plan' 과 같다
//    (대표 지시 'ai들은 모두 클로드 콘솔에' — 맥의 Claude Code 개인 로그인을 쓰지 않는다). 사용량은 ai_usage_log 에 적고 월 한도 · 크레딧 · 하루 횟수를 지킨다.
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4'
import { checkClips, checkSnaps, clipLine, creditOpen, DAILY_PLAN_LIMIT, parsePlan, parsePoints, PLAN_MAX_TOKENS, PLAN_MODEL, PLAN_SYSTEM, planRequest, POINT_MAX_TOKENS, POINT_SYSTEM, snapLine } from './plan.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

type Content = Anthropic.Messages.ContentBlockParam[]
const photo = (data: string): Content[number] => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })

/** 크레딧 · 월 한도 · 하루 횟수를 넘었으면 이유를 돌려준다. what: 무엇을 못 하는지 */
async function closed(admin: SupabaseClient, source: string, what: string): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month, today] = await Promise.all([
    admin.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(),
    admin.rpc('ai_month_state'),
    admin.from('ai_usage_log').select('id', { count: 'exact', head: true }).eq('source', source).gte('created_at', new Date(Date.now() - 86_400_000).toISOString()),
  ])
  if (!creditOpen(credit.data?.value as never, Date.now())) return `남은 AI 크레딧이 없어 ${what}`
  if (month.data && (month.data as { ok?: boolean }).ok === false) return `이번 달 AI 한도에 닿아 ${what}`
  return (today.count ?? 0) >= DAILY_PLAN_LIMIT ? `오늘 AI 횟수를 다 써 ${what}` : ''
}

/** Claude Console 에 묻고 사용량을 적는다. 답이 중간에 끊겼으면 text 가 빈 글 */
async function ask(admin: SupabaseClient, source: string, system: string, max_tokens: number, content: Content): Promise<{ text: string; end: string }> {
  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
  const res = await client.messages.create({ model: PLAN_MODEL, max_tokens, system, messages: [{ role: 'user', content }] })
  const u = res.usage as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
  await admin.rpc('ai_usage_record', {
    p_source: source, p_agent: null, p_model: PLAN_MODEL, p_input: u.input_tokens ?? 0, p_output: u.output_tokens ?? 0,
    p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: 0,
  })
  const text = res.content.map(b => (b.type === 'text' ? b.text : '')).join('')
  return { text: res.stop_reason === 'max_tokens' ? '' : text, end: `${res.stop_reason} · ${u.output_tokens ?? 0}` }
}

const failed = (e: unknown) => `AI 를 부르지 못했습니다: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`

/** 포인터가 누를 자리. 못 정하면 points null + 이유 — 맥은 포인터 없이 만들고 그 사실을 적는다 */
async function makePoints(admin: SupabaseClient, jobId: string, rawSnaps: unknown): Promise<Response> {
  const snaps = checkSnaps(rawSnaps)
  if (typeof snaps === 'string') return json({ error: snaps }, 400)
  const stop = await closed(admin, 'video-point', '포인터 자리를 정하지 못했습니다.')
  if (stop) return json({ points: null, reason: stop })
  try {
    const { text, end } = await ask(admin, 'video-point', POINT_SYSTEM, POINT_MAX_TOKENS, snaps.flatMap(s => [{ type: 'text', text: snapLine(s) }, photo(s.image)] as Content))
    const points = parsePoints(text)
    if (points) return json({ points, model: PLAN_MODEL })
    console.error('포인터 자리를 읽지 못함', jobId, end)
    return json({ points: null, again: true, reason: `포인터 자리 답을 읽지 못했습니다 (${end}).` })
  } catch (e) {
    return json({ points: null, reason: failed(e) })
  }
}

/** 지시서를 못 만들면 plan null + 이유 — 맥은 영상을 만들지 않고 그 이유로 실패를 알린다. again: 한 번 더 물어볼 만한 때 */
async function makePlan(admin: SupabaseClient, jobId: string, rawClips: unknown): Promise<Response> {
  const clips = checkClips(rawClips)
  if (typeof clips === 'string') return json({ error: clips }, 400)
  const stop = await closed(admin, 'video-plan', '멘트를 쓰지 못했습니다.')
  if (stop) return json({ plan: null, reason: stop })

  const { data: job, error } = await admin.from('video_edit_jobs').select('title,template,instructions,target_seconds,parent_id').eq('id', jobId).single()
  if (error || !job) return json({ error: '요청을 찾지 못했습니다.' }, 404)
  let parentPlan: unknown
  if (job.parent_id) {
    const { data: parent } = await admin.from('video_edit_jobs').select('plan').eq('id', job.parent_id).maybeSingle()
    const p = parent?.plan as { title?: string; place?: string; blocks?: unknown; clips?: unknown } | null
    if (p?.blocks) parentPlan = { title: p.title, place: p.place, blocks: p.blocks, clips: p.clips }
  }

  const content: Content = []
  clips.forEach((c, i) => {
    content.push({ type: 'text', text: clipLine(c, i) })
    content.push(photo(c.image))
  })
  content.push({ type: 'text', text: planRequest({ ...job, parent_plan: parentPlan }) })

  try {
    const { text, end } = await ask(admin, 'video-plan', PLAN_SYSTEM, PLAN_MAX_TOKENS, content)
    const plan = parsePlan(text)
    if (plan) return json({ plan, model: PLAN_MODEL })
    console.error('지시서를 읽지 못함', jobId, end)
    return json({ plan: null, again: true, reason: `AI 가 쓴 지시서를 읽지 못했습니다 (${end}).` })
  } catch (e) {
    return json({ plan: null, reason: failed(e) })
  }
}

const NAMES: Record<string, string> = { cover: '.jpg', clips: '-clips.mp4', voice: '-voice.m4a' }
/** 편집 화면용 임시 사본은 두 주만 둔다. 완성본 미리보기와 표지는 건드리지 않는다 */
async function dropOld(admin: SupabaseClient) {
  const { data } = await admin.storage.from('video-edits').list('previews', { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } })
  const old = (data ?? []).filter(f => /^[0-9a-f-]{36}-(clips\.mp4|voice\.m4a)$/.test(f.name) && Date.parse(f.created_at) < Date.now() - 14 * 86_400_000)
  if (old.length) await admin.storage.from('video-edits').remove(old.map(f => `previews/${f.name}`))
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST 만 받습니다.' }, 405)
  if (Number(req.headers.get('content-length') ?? 0) > 12_000_000) return json({ error: '요청이 너무 큽니다.' }, 413)
  let body: { token?: string; job_id?: string; action?: string; clips?: unknown; snaps?: unknown }
  try { body = await req.json() } catch { return json({ error: '요청 형식이 맞지 않습니다.' }, 400) }
  const token = String(body.token ?? '')
  const jobId = String(body.job_id ?? '')
  if (!/^wkly_[0-9a-f]{48}$/.test(token) || !/^[0-9a-f-]{36}$/.test(jobId)) return json({ error: '요청 형식이 맞지 않습니다.' }, 400)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  // 열쇠가 맞고 그 요청이 '편집 중'일 때만 통과
  const { data: path, error } = await admin.rpc('agent_video_job_check', { p_token: token, p_id: jobId })
  if (error || typeof path !== 'string') return json({ error: error?.message ?? '확인하지 못했습니다.' }, 403)

  if (body.action === 'plan') return await makePlan(admin, jobId, body.clips)
  if (body.action === 'point') return await makePoints(admin, jobId, body.snaps)

  if (body.action && !(body.action in NAMES)) return json({ error: '모르는 요청입니다.' }, 400)
  if (body.action === 'clips') await dropOld(admin).catch(e => console.error('지난 사본 정리 실패', e))
  const target = body.action ? path.replace(/\.mp4$/, NAMES[body.action]) : path
  const { data, error: signError } = await admin.storage.from('video-edits').createSignedUploadUrl(target, { upsert: true })
  if (signError || !data) return json({ error: signError?.message ?? '올릴 주소를 만들지 못했습니다.' }, 500)
  return json({ path: target, upload_url: data.signedUrl })
})

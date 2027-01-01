// 콘텐츠 법률 검토: 사람 대신 검토하고 결과만 알려 줌 (대표 2027-01-01 '법률검토는 너가 하는거야 … 체크해서 알려주기만해')
//  - look   : 편이나 검수 건 하나를 보고 결과를 적음. 같은 그림 · 같은 글은 다시 묻지 않음(content_legal_seen)
//  - text   : 아직 검수 건이 없는 홈페이지 글 · 레터를 글로 먼저 봄(그림은 pass 때 봄)
//  - answer : 기록에 없어 여쭌 것의 답을 적고 다시 판정
//  - pass   : 배포 직전. 그 검수 건의 지금 판이 모두 통과일 때만 content_legal_checks 에 적음. 통과가 아니면 까닭을 돌려주고 막음
//  - due    : 예약(x-sync-key). 확인 대기인 편을 미리 봄
//  AI 는 그림과 글에 무엇이 있는지만 적는다. 통과는 rules.ts 가 정한다
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'
import { captionOf, type SeriesKey, type StudioDoc } from '../../../src/lib/studio/model.ts'
import { type Proof, answersOf, byPage, creditFrom, judge, LOOK, MODEL, readSeen, SYSTEM, TOOL, type Case, type Flag, type From, type Result, type Seen } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
/** 화면에 그대로 보여도 되는 말 */
class Told extends Error {}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
function got<T>(r: { data: unknown; error: unknown }): T { if (r.error) throw new Told('검토할 자료를 읽지 못했습니다. 잠시 뒤 다시 해 주세요.'); return r.data as T }
const one = async <T>(table: string, cols: string, key: string, value: string) => got<T | null>(await sb.from(table).select(cols).eq(key, value).limit(1).maybeSingle())
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32)

interface Pic { bucket: string; path: string }
type Load = Omit<Case, 'seen' | 'flags' | 'answers'> & { pics: Pic[] }
const isPic = (p: string) => /\.(jpe?g|png|webp)$/i.test(p)
/** 글 칸이 배열 · 객체 어디에 있어도 글자만 모음 (주소 · id 는 뺌) */
const words = (x: unknown): string[] => typeof x === 'string' ? (x.trim() && !/^(https?:|[0-9a-f-]{32,}$|#[0-9a-f]{3,8}$)/i.test(x.trim()) ? [x.trim()] : []) : Array.isArray(x) ? x.flatMap(words) : []

interface Slot { id: string; line: string; status: string; title: string; used: string[] | null; studio_id: string | null; job_id: string | null; review_id: string | null; caption: string | null; meal: { ad?: boolean } | null }
const SLOT = 'id,line,status,title,used,studio_id,job_id,review_id,caption,meal'
interface Review { id: string; kind: string; version: number; status: string; title: string; caption: string; reel_job_id: string | null }

/** 릴스: 우리 촬영본, 정해 둔 곡, 얼굴 확인 상태 */
async function reel(job: string, text: string, gift: boolean): Promise<Load> {
  const j = await one<{ title: string; look: { music?: string } | null; plan: { look?: { music?: string }; cover?: { path?: string }; blocks?: { say?: string; top?: string[] }[] } | null; faces_ok_at: string | null }>('video_edit_jobs', 'title,look,plan,faces_ok_at', 'id', job)
  if (!j) throw new Told('릴스를 찾지 못했습니다.')
  const music = j.plan?.look?.music ?? j.look?.music, open = got<boolean>(await sb.rpc('content_legal_faces', { p_job: job }))
  return { kind: '릴스', line: 'reel', text: [text, ...(j.plan?.blocks ?? []).flatMap(b => [b.say ?? '', ...(b.top ?? [])])].filter(Boolean).join('\n'), from: 'own', music: !music ? 'none' : music === 'arpent' ? 'house' : 'unknown', gift, faces: open ? 'open' : 'done', pics: j.plan?.cover?.path ? [{ bucket: 'video-edits', path: j.plan.cover.path }] : [] }
}
/** 그 편의 사진이 어디서 왔는지: 시리즈마다 정해진 길과 기록으로만 */
async function fromOf(s: Pick<Slot, 'line' | 'used' | 'studio_id' | 'title'>): Promise<{ from: From; refused?: string }> {
  if (s.line === 'tour') {
    const ids = (s.used ?? []).filter(x => UUID.test(x))
    const no = ids.length ? got<{ doc: { title?: string } }[]>(await sb.from('popups').select('doc').in('id', ids).eq('permit', '거절')) : []
    return { from: 'later', refused: no[0]?.doc.title }
  }
  if (['route', 'curation', 'tips', 'spot'].includes(s.line)) return { from: 'own' }
  if (s.line === 'howto') {
    const idx = (s.used ?? []).filter(x => /^\d+$/.test(x)).map(Number), made = idx.length ? got<{ credit: string | null }[]>(await sb.from('popup_items').select('credit').in('idx', idx)) : []
    return { from: !made.length || made.some(x => !x.credit?.trim()) ? 'unknown' : made.every(x => /더위클리/.test(x.credit!)) ? 'own' : 'brand' }
  }
  if (s.line === 'venue') return { from: 'partner' }
  if (s.line === 'trend') {
    const t = s.studio_id ? await one<{ doc: { photos?: { credit?: string; url?: string }[] } }>('trend_articles', 'doc', 'studio_id', s.studio_id) : null, p = t?.doc.photos ?? []
    return { from: creditFrom(p) }
  }
  if (/결산/.test(s.title)) return { from: 'made' }
  const iv = s.used?.[0] && UUID.test(s.used[0]) ? await one<{ image_use: string | null }>('sales_interviews', 'image_use', 'id', s.used[0]) : null
  return { from: /^가능/.test(iv?.image_use ?? '') ? 'brand' : 'unknown' }
}
async function slotCase(s: Slot, caption?: string): Promise<Load> {
  const gift = s.meal?.ad === true
  if (s.job_id) return { ...await reel(s.job_id, caption ?? s.caption ?? '', gift), line: s.line }
  const src = await fromOf(s), base = { line: s.line, kind: '피드', music: 'none' as const, gift, ...src }
  if (!s.studio_id) {
    const r = s.review_id ? await one<Review>('content_reviews', 'id,kind,version,status,title,caption,reel_job_id', 'id', s.review_id) : null
    return { ...base, text: caption ?? r?.caption ?? s.caption ?? '', pics: r ? await files(r) : [] }
  }
  const it = await one<{ series: SeriesKey; doc: StudioDoc; updated_at: string }>('studio_items', 'series,doc,updated_at', 'id', s.studio_id)
  if (!it) throw new Told('콘텐츠를 찾지 못했습니다.')
  // 승인한 편은 실제로 올라가는 완성 그림을 본다(원본 사진에는 글 상자나 자르기로 가려진 사람이 남아 있다). 승인 뒤에 고쳤으면 그림이 다시 만들어지므로 사진을 본다
  const r = s.status === '승인' && s.review_id ? await one<Review & { decided_at: string | null }>('content_reviews', 'id,kind,version,status,title,caption,reel_job_id,decided_at', 'id', s.review_id) : null, made = r?.status === '승인' && r.decided_at && Date.parse(it.updated_at) <= Date.parse(r.decided_at) ? await files(r) : []
  // '몇 번째 그림'이 장 순서와 같게: 사진이 처음 나오는 장의 순서로
  const ids = [...new Set(byPage(it.doc))].filter(x => UUID.test(x)), path = new Map(ids.length ? got<{ id: string; path: string }[]>(await sb.from('studio_photos').select('id,path').in('id', ids)).map(x => [x.id, x.path]) : [])
  const pics: Pic[] = made.length ? made : ids.flatMap(x => (path.has(x) ? [{ bucket: 'studio-photos', path: path.get(x)! }] : []))
  return { ...base, music: it.doc.film ? 'film' : 'none', text: [caption ?? captionOf(it.series, it.doc), ...words(it.doc.info), ...words(it.doc.pages), ...words(it.doc.body), ...words((it.doc.free ?? []).flatMap(l => (l ?? []).map(x => (x as { s?: string }).s ?? '')))].join('\n'), pics }
}
const files = async (r: Pick<Review, 'id' | 'version'>): Promise<Pic[]> => got<{ path: string | null }[]>(await sb.from('content_review_files').select('path').eq('review_id', r.id).eq('version', r.version).order('sort')).flatMap(f => (f.path && isPic(f.path) ? [{ bucket: 'review-files', path: f.path }] : []))

/** 검수 건 하나: 이어진 편이 있으면 그 편의 사진과 기록으로, 글은 실제로 나갈 글로 */
async function reviewCase(r: Review): Promise<Load> {
  const item = await one<{ id: string }>('studio_items', 'id', 'review_id', r.id)
  const s = await one<Slot>('auto_slots', SLOT, 'review_id', r.id) ?? (item ? await one<Slot>('auto_slots', SLOT, 'studio_id', item.id) : null) ?? (r.reel_job_id ? await one<Slot>('auto_slots', SLOT, 'job_id', r.reel_job_id) : null)
  if (r.kind === '릴스' && r.reel_job_id) return { ...await reel(r.reel_job_id, r.caption, s?.meal?.ad === true), line: s?.line ?? 'reel' }
  if (s && r.kind !== '홈페이지') return { ...await slotCase({ ...s, review_id: r.id }, r.caption), kind: r.kind }
  const base = { kind: r.kind, line: '', text: `${r.title}\n${r.caption}`, music: 'none' as const, gift: false, pics: await files(r) }
  const popup = await one<{ permit: string | null; doc: { title?: string } }>('popups', 'permit,doc', 'home_review_id', r.id)
  if (popup) return { ...base, from: 'later', refused: popup.permit === '거절' ? popup.doc.title : undefined }
  if (await one('popups', 'id', 'item_review_id', r.id) || await one('popup_stories', 'id', 'home_review_id', r.id)) return { ...base, from: 'own' }
  const t = await one<{ studio_id: string | null }>('trend_articles', 'studio_id', 'home_review_id', r.id)
  if (t) return { ...base, line: 'trend', ...await fromOf({ line: 'trend', used: [], studio_id: t.studio_id, title: r.title }) }
  const d = await one<{ slot_id: string | null; line: string }>('auto_drafts', 'slot_id,line', 'home_review_id', r.id), ds = d?.slot_id ? await one<Slot>('auto_slots', SLOT, 'id', d.slot_id) : null
  if (ds) return { ...base, line: ds.line, gift: ds.meal?.ad === true, ...await fromOf(ds) }
  const a = await one<{ interview_id: string }>('interview_articles', 'interview_id', 'home_review_id', r.id)
  if (a) return { ...base, line: 'interview', ...await fromOf({ line: 'interview', used: [a.interview_id], studio_id: null, title: '' }) }
  return { ...base, from: r.kind === '뉴스레터' || /결산/.test(r.title) ? 'made' : 'unknown', music: r.kind === '릴스' ? 'unknown' : 'none' }
}

// ---------- 보기 ----------
async function closed(asked: boolean): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const m = (await sb.rpc('ai_budget_state', { p_source: 'legal-check', p_asked: asked })).data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}
/** 처음 보는 그림과 글만 AI 에게 보인다. 그림은 한 번에 여덟 장 */
async function look(c: Load, asked: boolean): Promise<{ seen: Seen[]; flags: Flag[] }> {
  const keys = c.pics.map(p => `${p.bucket}/${p.path}`), tkey = `text/${LOOK}/${await sha(c.text)}`
  const had = new Map(got<{ key: string; seen: unknown }[]>(await sb.from('content_legal_seen').select('key,seen').in('key', [...keys, tkey])).map(x => [x.key, x.seen]))
  const todo = c.pics.filter((_, i) => !had.has(keys[i]))
  for (let i = 0; i < Math.max(1, Math.ceil(todo.length / 8)); i++) {
    const part = todo.slice(i * 8, i * 8 + 8), text = i || had.has(tkey) ? '' : c.text
    if (!part.length && !text) break
    const stop = await closed(asked)
    if (stop) throw new Told(stop)
    const content: Anthropic.ContentBlockParam[] = []
    for (const [n, p] of part.entries()) {
      const f = await sb.storage.from(p.bucket).download(p.path)
      if (f.error) throw new Told('그림을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.')
      const type = f.data.type === 'image/png' || f.data.type === 'image/webp' ? f.data.type : 'image/jpeg'
      content.push({ type: 'text', text: `그림 ${n + 1}` }, { type: 'image', source: { type: 'base64', media_type: type, data: encodeBase64(new Uint8Array(await f.data.arrayBuffer())) } })
    }
    content.push({ type: 'text', text: `그림 ${part.length}장을 차례대로 images 에 적고, 글에서 찾은 것을 flags 에 적는다.\n<글>\n${text.slice(0, 24_000) || '(없음)'}\n</글>` })
    const res = await new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') }).messages.create({ model: MODEL, max_tokens: 6000, system: SYSTEM, output_config: { effort: 'medium' }, tools: [TOOL as never], tool_choice: { type: 'auto' }, messages: [{ role: 'user', content }] })
    const u = res.usage
    await sb.rpc('ai_usage_record', { p_source: 'legal-check', p_agent: null, p_model: MODEL, p_input: u.input_tokens, p_output: u.output_tokens, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: 0 })
    const out = res.stop_reason === 'tool_use' ? readSeen(res.content.find(b => b.type === 'tool_use')?.input, part.length, text) : null
    if (!out) throw new Told('그림과 글을 끝까지 보지 못했습니다. 다시 눌러 주세요.')
    const put = [...part.map((p, n) => ({ key: `${p.bucket}/${p.path}`, seen: out.seen[n] as unknown })), ...(text ? [{ key: tkey, seen: out.flags as unknown }] : [])]
    got(await sb.from('content_legal_seen').upsert(put))
    for (const x of put) had.set(x.key, x.seen)
  }
  return { seen: keys.map(k => had.get(k) as Seen), flags: (had.get(tkey) ?? []) as Flag[] }
}
/** '국내 첫' 같은 말의 확인해 둔 근거(운영 DB 에만 · 브랜드 이름을 저장소에 적지 않음) */
const proofs = async () => { const v = (await one<{ value: unknown }>('app_settings', 'value', 'key', 'legal_proof'))?.value; return Array.isArray(v) ? v as Proof[] : [] }
async function check(target: string, c: Load, asked: boolean): Promise<Result> {
  const { pics: _, ...rest } = c, row = await one<{ answers: Record<string, boolean> }>('content_legal_looks', 'answers', 'target', target)
  const r = judge({ ...rest, ...await look(c, asked), answers: row?.answers ?? {}, proof: await proofs() }), at = new Date().toISOString()
  got(await sb.from('content_legal_looks').upsert({ target, state: r.state, items: r.items, at }))
  return { ...r, at }
}
async function load(target: string): Promise<{ c: Load; review?: Review }> {
  const [k, id] = target.split(':')
  if (!UUID.test(id ?? '') || !['slot', 'review'].includes(k)) throw new Told('요청 형식을 확인해 주세요.')
  if (k === 'slot') { const s = await one<Slot>('auto_slots', SLOT, 'id', id); if (!s) throw new Told('그 편을 찾지 못했습니다.'); return { c: await slotCase(s) } }
  const r = await one<Review>('content_reviews', 'id,kind,version,status,title,caption,reel_job_id', 'id', id)
  if (!r) throw new Told('검수 건을 찾지 못했습니다.')
  return { c: await reviewCase(r), review: r }
}
/** 그 검수 건이 이어진 편에서 이미 받은 답도 함께 씀 */
async function carry(target: string, from?: string) {
  if (!from || from === target) return
  const a = await one<{ answers: Record<string, boolean> }>('content_legal_looks', 'answers', 'target', from), b = await one<{ answers: Record<string, boolean> }>('content_legal_looks', 'answers', 'target', target)
  if (a && Object.keys(a.answers).length) got(await sb.from('content_legal_looks').upsert({ target, state: 'ask', items: [], answers: { ...a.answers, ...b?.answers } }))
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const b = await req.json().catch(() => ({})) as { action?: string; target?: string; from?: string; version?: number; id?: string; yes?: boolean; kind?: string; text?: string; later?: boolean }
  try {
    if (b.action === 'due') {
      const want = (await sb.rpc('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })).data
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      const list = got<string[]>(await sb.rpc('content_legal_due')), out: Record<string, string> = {}
      for (const t of list) out[t] = await load(t).then(x => check(t, x.c, false)).then(r => r.state, e => (e instanceof Told ? e.message : '실패'))
      return json({ ok: true, out })
    }
    const { data: { user } } = await sb.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''))
    if (!user || !(await sb.rpc('comment_reply_may', { p_user: user.id })).data) return json({ error: '검수자만 할 수 있습니다.' }, 403)
    if (b.action === 'text') {
      if (!b.text?.trim() || b.text.length > 60_000) return json({ error: '글이 비어 있습니다.' }, 400)
      const c: Load = { kind: b.kind === '뉴스레터' ? '뉴스레터' : '홈페이지', line: '', text: b.text, from: b.later ? 'later' : 'made', music: 'none', gift: false, pics: [] }
      const { pics: _, ...rest } = c
      // 그림은 아직 보지 않았으니 글과 협찬만 알린다
      const r = judge({ ...rest, ...await look(c, true), answers: {}, proof: await proofs() }), items = r.items.filter(i => i.key === 'text' || i.key === 'ad')
      return json({ state: items.some(i => i.state === 'fix') ? 'fix' : 'ok', items })
    }
    const target = b.target ?? ''
    if (b.action === 'look') { const x = await load(target); return json(await check(target, x.c, true)) }
    if (b.action === 'answer') {
      if (!/^(faces|model|photo|art|music|gift)$/.test(b.id ?? '') || typeof b.yes !== 'boolean') return json({ error: '요청 형식을 확인해 주세요.' }, 400)
      const x = await load(target), row = await one<{ answers: Record<string, boolean> }>('content_legal_looks', 'answers', 'target', target)
      got(await sb.from('content_legal_looks').upsert({ target, state: 'ask', items: [], answers: { ...row?.answers, [b.id!]: b.yes }, by_id: user.id }))
      return json(await check(target, x.c, true))
    }
    if (b.action === 'pass') {
      await carry(target, b.from)
      const x = await load(target)
      if (!x.review || x.review.version !== b.version) throw new Told('그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.')
      const r = await check(target, x.c, true)
      if (r.state !== 'ok') { const i = r.items.find(i => i.state === 'fix') ?? r.items.find(i => i.state === 'ask')!; throw new Told(`법률 검토에서 멈췄습니다. ${i.say}${i.q ? ` ${i.q}` : ''}`) }
      const p = await sb.rpc('content_legal_pass', { p_review: x.review.id, p_version: x.review.version, p_answers: answersOf(r), p_note: r.items.map(i => i.say).join(' ').slice(0, 500) })
      if (p.error) throw new Told(p.error.message)
      return json(r)
    }
    return json({ error: '요청 형식을 확인해 주세요.' }, 400)
  } catch (e) {
    if (!(e instanceof Told)) console.error('legal-check', e instanceof Error ? `${e.name} ${e.message.slice(0, 200)}` : 'error')
    return json({ error: e instanceof Told ? e.message : '법률 검토를 하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 400)
  }
})

// 포트폴리오 자동 업데이트 (2026-12-27 대표 '새로운 프로젝트를 업데이트 할 수 있도록 자동 업데이트 버튼을 넣어서 자동으로 제작되고 수정되게 만들어')
//  화면(관리자 로그인): state · find(홈페이지 새 글 찾기) · draft(글 쓰기) · edit · skip · build · cancel
//  맥 처리기(열쇠 video_worker): claim · progress · sign(올릴 주소) · done · fail
//  파일은 같은 카드의 줄에서 파일만 바꾼다 → 이미 보낸 공유 링크가 새 판으로 이어진다. 드라이브의 예전 파일은 남긴다
//  verify_jwt 끔: 처리기는 로그인이 없다. 대신 여기서 관리자 로그인이나 처리기 열쇠를 반드시 확인한다
//  규칙은 rules.ts 한 곳. 금액 · 연락처 · 비공개 글을 읽는 길을 넣지 말 것
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { SpareError, withSpare } from '../_spare/spare.ts'
import { MODEL } from '../ad-creative-week/week.ts'
import { AI_LIMIT, issues, isPhoto, isSite, MAX_ITEMS, monthOf, noted, overLimit, photosOf, renamed, request, smaller, sourceOf, SYSTEM, toDraft, TOOL, type Draft, type Item, type Post, type PostRow } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const URL_ = Deno.env.get('SUPABASE_URL')!, HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_portfolio_posts', SITE = 'https://wkly-erp.pages.dev'
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

/** 화면에 그대로 보여도 되는 말 */
class Told extends Error {}
const said = (e: unknown) => { if (!(e instanceof Told)) console.error('portfolio-update', e); return e instanceof Told || e instanceof SpareError ? e.message : overLimit(e) ? AI_LIMIT : '처리하지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }
function ok<T>(r: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (r.error || r.data === null) { console.error('portfolio-update', what, r.error?.message); throw new Told(`${what} 못했습니다.`) }
  return r.data as NonNullable<T>
}
const now = () => new Date().toISOString()

// ── 홈페이지
async function home(idx?: number[]): Promise<Post[]> {
  const [key, pub] = await Promise.all([sb.rpc('traffic_secret_get', { p_name: 'HOME_TRAFFIC_KEY' }), sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle()])
  if (!key.data || typeof pub.data?.value !== 'string') throw new Told('홈페이지가 아직 연결되지 않았습니다.')
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub.data.value, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key.data, p_idx: idx ?? null }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Told('홈페이지 글을 읽지 못했습니다.')
  return await r.json() as Post[]
}
async function photosFor(p: Post): Promise<string[]> {
  const u = new URL(p.url)
  if (u.protocol !== 'https:' || u.hostname !== 'www.thewklyn.com') throw new Told('홈페이지 글 주소가 이상합니다.')
  const r = await fetch(u, { headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; source-check)' }, signal: AbortSignal.timeout(25_000) })
  if (!r.ok) throw new Told('홈페이지 글의 사진을 읽지 못했습니다.')
  return photosOf(await r.text())
}
async function find() {
  const posts = (await home()).filter(isSite)
  const had = new Map(ok(await sb.from('portfolio_posts').select('idx,state'), '목록을 읽지').map(x => [Number(x.idx), x.state as string]))
  const rows = posts.map(p => ({ idx: p.idx, title: p.title, url: p.url, info: { thumb: p.thumb, place: p.place, period: p.period, at: p.at }, state: had.get(p.idx) ?? '후보' }))
  if (rows.length) ok(await sb.from('portfolio_posts').upsert(rows, { onConflict: 'idx' }).select('idx'), '새 글을 적지')
}

// ── AI 글
async function closed(): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'portfolio-update', p_asked: true })])
  if ((month.data as { spare?: boolean } | null)?.spare) return '' // 한도에 닿아도 사람이 누른 일은 무료 AI 로 잇는다 (_spare/spare.ts)
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  const m = month.data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}
async function ask(content: Anthropic.ContentBlockParam[]): Promise<unknown> {
  const stop = await closed()
  if (stop) throw new Told(stop)
  const res = await withSpare(sb, 'portfolio-update', new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), maxRetries: 1 }), true).messages.stream({ model: MODEL, max_tokens: 8000, system: SYSTEM, output_config: { effort: 'medium' }, tool_choice: { type: 'auto' }, tools: [TOOL], messages: [{ role: 'user', content }] } as never).finalMessage()
  const u = res.usage
  await sb.rpc('ai_usage_record', { p_source: 'portfolio-update', p_agent: null, p_model: MODEL, p_input: u.input_tokens, p_output: u.output_tokens, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: 0 })
  const out = res.content.find(b => b.type === 'tool_use' && b.name === TOOL.name)
  return out?.type === 'tool_use' ? out.input : null
}
async function write(idx: number) {
  try {
    const [post] = await home([idx])
    if (!post) throw new Told('홈페이지에서 글이 내려갔습니다.')
    const all = await photosFor(post), source = sourceOf(post)
    if (all.length < 3) throw new Told(`홈페이지 글에 사진이 ${all.length}장뿐입니다. 세 장 이상 올린 뒤 다시 눌러 주세요.`)
    const pics = all.flatMap((url, i): Anthropic.ContentBlockParam[] => [{ type: 'text', text: `사진 ${i + 1}` }, { type: 'image', source: { type: 'url', url: smaller(url) } }])
    let best: { draft: Draft; issues: string[] } | undefined, see = true
    for (let i = 0; i < 3 && (!best || best.issues.length); i++) {
      const text: Anthropic.ContentBlockParam = { type: 'text', text: request(source, all.length, best) }
      let got: unknown
      try { got = await ask(see ? [...pics, text] : [text]) } catch (e) {
        // 사진이 너무 크거나 열리지 않으면 글만 보고 쓴다. 사진은 글에 실린 차례대로 고른다
        if (best) break // 쓴 글이 있으면 한 번 막혀도 버리지 않는다
        if (!see || !(e instanceof Anthropic.BadRequestError)) throw e
        see = false; got = await ask([text])
      }
      const d = toDraft(got, all)
      if (!d) continue
      if (!see || d.photos.length < 3) d.photos = all.slice(0, 7)
      const bad = issues(d, source)
      if (!best || bad.length <= best.issues.length) best = { draft: d, issues: bad }
    }
    if (!best) throw new Told('글을 끝까지 쓰지 못했습니다.')
    await sb.from('portfolio_posts').update({ draft: best.draft, draft_state: '준비', note: best.issues.join('\n'), updated_at: now() }).eq('idx', idx).eq('state', '후보')
  } catch (e) { await sb.from('portfolio_posts').update({ draft_state: '실패', note: said(e), updated_at: now() }).eq('idx', idx) }
}

// ── 포트폴리오 카드 (효과 버전과 짝 PDF)
interface Doc { id: string; title: string; note: string; company: string; kind: string; category: string; file_name: string; file_path: string; pdf_doc_id: string | null }
async function decks(): Promise<{ web: Doc; pdf: Doc }[]> {
  const rows = ok(await sb.from('company_docs').select('id,title,note,company,kind,category,file_name,file_path,pdf_doc_id').eq('category', '포트폴리오').eq('admin_only', false), '포트폴리오 카드를 읽지') as Doc[]
  return rows.filter(d => /\.web\.zip$/i.test(d.file_name)).map(web => ({ web, pdf: rows.find(p => p.id === web.pdf_doc_id)! })).filter(x => x.pdf)
}
async function state() {
  const [posts, job, webs] = await Promise.all([
    sb.from('portfolio_posts').select('idx,title,url,info,state,draft,draft_state,note').in('state', ['후보', '빼기']).neq('title', '').order('idx', { ascending: false }),
    sb.from('portfolio_jobs').select('id,status,items,step,error,result,created_at,updated_at').order('created_at', { ascending: false }).limit(1).maybeSingle(), decks()])
  const live = webs.length ? ok(await sb.from('company_doc_shares').select('doc_id,expires_at').in('doc_id', webs.map(w => w.web.id)).is('revoked_at', null).gt('expires_at', now()), '링크를 읽지') : []
  const last = webs.map(w => live.filter(s => s.doc_id === w.web.id).map(s => s.expires_at as string).sort().at(-1) ?? '').sort()
  const { shares: _, files: __, ...result } = (job.data?.result ?? {}) as Record<string, unknown>
  return { posts: ok(posts, '목록을 읽지'), job: job.data ? { ...job.data, result, items: (job.data.items as Item[]).map(i => ({ idx: i.idx, ko: i.ko })) } : null, link_until: last[0] || null }
}
async function build(raw: unknown, by: string) {
  const idxs = Array.isArray(raw) ? [...new Set(raw.map(Number))].filter(Number.isSafeInteger) : []
  if (idxs.length > MAX_ITEMS) throw new Told(`한 번에 ${MAX_ITEMS}곳까지 넣을 수 있습니다.`)
  if (!(await decks()).length) throw new Told('자료실에 효과 버전과 PDF 가 짝지어진 포트폴리오가 없습니다.')
  const rows = idxs.length ? ok(await sb.from('portfolio_posts').select('idx,draft,draft_state').in('idx', idxs).eq('state', '후보'), '글을 읽지') as unknown as PostRow[] : []
  const posts = idxs.length ? await home(idxs) : [], items: Item[] = []
  for (const idx of idxs) {
    const d = rows.find(r => r.idx === idx), p = posts.find(x => x.idx === idx)
    if (!d?.draft || d.draft_state !== '준비' || !p) throw new Told('글이 준비되지 않은 현장이 있습니다.')
    const bad = issues(d.draft, sourceOf(p))
    if (bad.length) throw new Told(`${d.draft.ko}: ${bad[0]}`)
    const { all: _, ...item } = d.draft
    items.push({ idx, ...item })
  }
  const r = await sb.from('portfolio_jobs').insert({ items, created_by: by }).select('id').single()
  if (r.error?.code === '23505') throw new Told('이미 만드는 중입니다.')
  ok(r, '만들기를 시작하지')
}

// ── 맥 처리기
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
interface Kept { shares?: string[]; files?: { id: string; path: string }[]; month?: string; short?: string }
const revoke = async (ids?: string[]) => { if (ids?.length) await sb.from('company_doc_shares').update({ revoked_at: now() }).in('id', ids).is('revoked_at', null) }
async function claim() {
  const job = (ok(await sb.rpc('portfolio_job_take'), '일을 맡지') as { id: string; items: Item[]; result: Kept; created_by: string | null }[])[0]
  if (!job) return { job: null }
  await revoke(job.result.shares)
  const m = monthOf(Date.now()), shares: string[] = [], out = []
  for (const { web, pdf } of await decks()) {
    const token = hex(crypto.getRandomValues(new Uint8Array(32)))
    const s = ok(await sb.from('company_doc_shares').insert({ doc_id: web.id, token_hash: hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), expires_at: new Date(Date.now() + 90 * 86400_000).toISOString(), created_by: job.created_by }).select('id').single(), '공유 링크를 만들지')
    shares.push(s.id as string)
    const url = ok(await sb.storage.from('company-files').createSignedUrl(web.file_path, 7200), '파일 주소를 만들지').signedUrl
    out.push({ web: web.id, pdf: pdf.id, url, link: `${SITE}/d/${token}`, title: renamed(pdf.title, m.short) })
  }
  ok(await sb.from('portfolio_jobs').update({ result: { shares, month: m.long, short: m.short } }).eq('id', job.id).select('id'), '일을 적지')
  return { job: { id: job.id, month: m.long, items: job.items, decks: out } }
}
async function working(id: unknown): Promise<{ id: string; result: Kept }> {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) throw new Told('요청 형식이 맞지 않습니다.')
  const { data } = await sb.from('portfolio_jobs').select('id,result').eq('id', id).eq('status', '만드는 중').maybeSingle()
  if (!data) throw new Told('만드는 중인 일이 아닙니다.')
  return data as { id: string; result: Kept }
}

// 드라이브: '회사 자료실 (인트라넷)/<회사>/<구분>/<분류>' 에 새 파일로만
const FOLDER = 'application/vnd.google-apps.folder', esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
async function driveToken(): Promise<string> {
  const secret = async (n: string) => (await sb.rpc('gdrive_secret_get', { p_name: n })).data as string | null
  const [id, sec, refresh] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle(), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (typeof id.data?.value !== 'string' || !sec || !refresh) throw new Error('구글 계정이 연결되지 않음')
  const b = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: id.data.value, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }) })).json()
  if (!b.access_token) throw new Error('구글 연결 만료')
  return b.access_token
}
async function gd<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`드라이브 ${r.status}`)
  return await r.json() as T
}
async function child(token: string, name: string, parent: string): Promise<string> {
  const all = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${esc(parent)}' in parents`, fields: 'files(id,name)', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
  const same = all.files?.find(f => f.name.normalize('NFC') === name.normalize('NFC'))
  return same?.id ?? (await gd<{ id: string }>(token, 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id
}
async function driveUrl(token: string, root: string, d: Doc, name: string, mime: string, size: number): Promise<string | null> {
  let at = root
  for (const n of [d.company, d.kind, d.category]) at = await child(token, n, at)
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) }, body: JSON.stringify({ name, parents: [at] }) })
  return r.ok ? r.headers.get('Location') : null
}
const mimeOf = (name: string) => (/\.pdf$/i.test(name) ? 'application/pdf' : 'application/zip')
async function sign(id: unknown, raw: unknown) {
  const job = await working(id), all = (await decks()).flatMap(x => [x.web, x.pdf]), sizes = raw as { id?: string; size?: number }[], short = job.result.short!
  if (!Array.isArray(sizes) || sizes.length !== all.length) throw new Told('파일 수가 맞지 않습니다.')
  const root = (await sb.from('app_settings').select('value').eq('key', 'company_drive_folder').maybeSingle()).data?.value
  // 드라이브가 막혀도 만든 것은 자료실에 넣는다. 카드에 '드라이브에 저장' 단추가 남는다
  const token = typeof root === 'string' ? await driveToken().catch(e => { console.error('portfolio-update', '드라이브', e); return '' }) : ''
  const files = [], kept: { id: string; path: string }[] = []
  for (const d of all) {
    const size = Number(sizes.find(s => s?.id === d.id)?.size), name = renamed(d.file_name, short), mime = mimeOf(name)
    if (!(size > 100_000 && size <= 50 * 1024 * 1024)) throw new Told('파일 크기가 맞지 않습니다.')
    const path = `team/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${name.split('.').pop()}`
    const up = ok(await sb.storage.from('company-files').createSignedUploadUrl(path), '올릴 주소를 만들지')
    kept.push({ id: d.id, path })
    files.push({ id: d.id, mime, url: up.signedUrl, drive: token ? await driveUrl(token, root as string, d, name, mime, size).catch(() => null) : null })
  }
  ok(await sb.from('portfolio_jobs').update({ result: { ...job.result, files: kept }, updated_at: now() }).eq('id', job.id).select('id'), '일을 적지')
  return { files }
}
async function done(id: unknown, b: { files?: { id: string; drive?: string | null; pages?: number }[]; count?: number; shrunk?: number }) {
  const job = await working(id), all = (await decks()).flatMap(x => [x.web, x.pdf]), docs = []
  for (const d of all) {
    const path = job.result.files?.find(f => f.id === d.id)?.path, got = b.files?.find(f => f.id === d.id)
    if (!path || !got) throw new Told('올린 파일이 모자랍니다.')
    const [dir, name] = path.split('/'), found = (await sb.storage.from('company-files').list(dir, { search: name, limit: 1 })).data?.[0], size = Number(found?.metadata?.size)
    if (found?.name !== name || !(size > 100_000)) throw new Told('올린 파일을 찾지 못했습니다.')
    docs.push({ id: d.id, title: renamed(d.title, job.result.short!), note: noted(d.note, Number(got.pages) || 0), file_name: renamed(d.file_name, job.result.short!), file_path: path, file_size: size, drive_file_id: /^[\w-]{10,80}$/.test(got.drive ?? '') ? got.drive : null })
  }
  const old = ok(await sb.rpc('portfolio_job_finish', { p_id: job.id, p_docs: docs, p_result: { count: Number(b.count) || 0, shrunk: Number(b.shrunk) || 0 } }), '파일을 바꾸지') as string[]
  if (old.length) await sb.storage.from('company-files').remove(old)
  return { ok: true }
}
async function fail(id: unknown, why: unknown) {
  const job = await working(id)
  await revoke(job.result.shares)
  if (job.result.files?.length) await sb.storage.from('company-files').remove(job.result.files.map(f => f.path))
  await sb.from('portfolio_jobs').update({ status: '실패', step: '', error: String(why ?? '').slice(0, 300) || '만들지 못했습니다.', updated_at: now() }).eq('id', job.id).eq('status', '만드는 중')
  return { ok: true }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return json({ error: '요청 형식이 맞지 않습니다.' }, 400)
  try {
    if (typeof b.token === 'string') {
      // 처리기 열쇠는 이 함수가 확인한다 (틀리면 오류)
      const { error } = await sb.rpc('agent_portfolio_pending', { p_token: b.token })
      if (error) return json({ error: '처리기 열쇠가 맞지 않습니다.' }, 403)
      if (b.action === 'claim') return json(await claim())
      if (b.action === 'sign') return json(await sign(b.id, b.files))
      if (b.action === 'done') return json(await done(b.id, b))
      if (b.action === 'fail') return json(await fail(b.id, b.error))
      if (b.action === 'progress') { const j = await working(b.id); await sb.from('portfolio_jobs').update({ step: String(b.step ?? '').slice(0, 120), updated_at: now() }).eq('id', j.id); return json({ ok: true }) }
      return json({ error: '모르는 요청입니다.' }, 400)
    }
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const [{ data: admin }, { data: me }] = await Promise.all([caller.rpc('is_admin'), caller.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''))])
    if (admin !== true || !me.user) return json({ error: '관리자만 할 수 있습니다.' }, 403)
    const idx = Number(b.idx)
    if (b.action === 'find') await find()
    else if (b.action === 'draft') {
      const list = (Array.isArray(b.idxs) ? b.idxs.map(Number).filter(Number.isSafeInteger) : []).slice(0, MAX_ITEMS)
      // 이미 쓰는 중인 글은 다시 부르지 않는다 (5분 넘게 멈춘 것은 다시)
      const got = list.length ? ok(await sb.from('portfolio_posts').update({ draft_state: '쓰는 중', note: '', updated_at: now() }).in('idx', list).eq('state', '후보').or(`draft_state.neq.쓰는 중,updated_at.lt.${new Date(Date.now() - 300_000).toISOString()}`).select('idx'), '글쓰기를 시작하지') : []
      if (got.length) EdgeRuntime.waitUntil(Promise.all(got.map(g => write(Number(g.idx)))))
    } else if (b.action === 'edit') {
      const { data: row } = await sb.from('portfolio_posts').select('draft').eq('idx', idx).eq('state', '후보').eq('draft_state', '준비').maybeSingle()
      const all = ((row?.draft as Draft | null)?.all ?? []).filter(isPhoto), d = toDraft(b.draft, all), [post] = d ? await home([idx]) : []
      if (!row || !d || !post) throw new Told('고친 글을 저장하지 못했습니다. 창을 닫고 다시 열어 주세요.')
      ok(await sb.from('portfolio_posts').update({ draft: d, note: issues(d, sourceOf(post)).join('\n'), updated_at: now() }).eq('idx', idx).select('idx'), '고친 글을 저장하지')
    } else if (b.action === 'skip') ok(await sb.from('portfolio_posts').update({ state: b.on === false ? '후보' : '빼기', updated_at: now() }).eq('idx', idx).in('state', ['후보', '빼기']).select('idx'), '바꾸지')
    else if (b.action === 'build') await build(b.idxs, me.user.id)
    else if (b.action === 'cancel') ok(await sb.from('portfolio_jobs').update({ status: '취소', updated_at: now() }).eq('status', '대기').select('id'), '멈추지')
    else if (b.action !== 'state') return json({ error: '모르는 요청입니다.' }, 400)
    return json(await state())
  } catch (e) { return json({ error: said(e) }, 400) }
})

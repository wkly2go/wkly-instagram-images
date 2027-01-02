// 한 주 콘텐츠 자동 생성 (2026-12-26 대표 '완전 자동화' · DB 20261226180000_auto_week · 편성 weekPlan.ts · 규칙 autoMake.ts)
//  - tick : 15분마다 예약(x-sync-key). 켜져 있으면 비어 있는 자리 몇 개를 가져가 자료를 찾아 만든다
//  - make : 관리자가 지금 만든다
//  만들어 '확인 대기'로 두는 데까지만 한다. 검수에 보내거나 매체에 올리는 호출을 넣지 말 것(배포는 검수자가 보고 누른 것만 reel-publish 가)
//  - howto_ai : 검수자가 그 자리의 'AI로 다시 쓰기'를 눌렀을 때만 HOW TO 글과 번호 자리를 AI 가 다시 쓴다. AI 는 여기서만 쓴다
//  사람이 고친 콘텐츠는 덮지 않고 남은 것이 있는지만 다시 본다
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { SpareError, withSpare } from '../_spare/spare.ts'
import { aboutSpace, HOWTO, HOWTO_N, howtoIssues, joinSpaces, mailPhotos, tidyHowto, makeDrawn, makeHowto, makeInterview, makeRoute, makeTour, makeVenue, makeWeekly, makeMonthly, monthSpan, mondayOf, pickFolder, pinAt, pinOf, reelJob, routeAreas, samePopup, shotSince, spaceWords, toldAlready, usedFolders, type Congest, type Drawn, type Folder, type HowtoWords, type Item, type Made, type Meal, type Pic, type Pin, type PickedSpace, type Popup, type Space, type Talk, type WeekItem } from '../../../src/lib/studio/autoMake.ts'
import { missing, type SeriesKey, type StudioDoc } from '../../../src/lib/studio/model.ts'
import { hasCards, trendCarousel, trendPics, type TrendDoc } from '../../../src/lib/studio/trendArticle.ts'
import { MONTHLY, weekSpots, type Line } from '../../../src/lib/studio/weekPlan.ts'
import { MODEL } from '../ad-creative-week/week.ts'
import { brief, SYSTEM, TOOL } from './howto.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const HOME = 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_auto_week'
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

/** 화면에 그대로 보여도 되는 말 */
class Told extends Error {}
const said = (e: unknown) => (e instanceof Told || e instanceof SpareError ? e.message : '만들지 못했습니다. 잠시 뒤 저절로 다시 합니다.')
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Told(error.message)
  return data as T
}
/** 표에서 읽은 것. 못 읽었으면 '없음'으로 보지 않고 멈춘다 */
function rows<T>(r: { data: unknown; error: unknown }, what: string): T {
  if (r.error) throw new Told(`${what}을(를) 읽지 못했습니다.`)
  return r.data as T
}

interface Slot { id: string; day: string; hm: string; line: Line; form: string; studio_id: string | null; job_id: string | null; made_rev: number | null; used: string[]; meal: Partial<Meal> | null }
interface Home { popups: Popup[]; spaces: Space[]; items: Item[]; congest: Congest | null }
async function home(from: string, to: string): Promise<Home> {
  const [key, pub] = await Promise.all([rpc<string | null>('traffic_secret_get', { p_name: 'HOME_TRAFFIC_KEY' }), sb.from('app_settings').select('value').eq('key', 'homepage_publishable_key').maybeSingle().then(r => r.data?.value)])
  if (!key || typeof pub !== 'string') throw new Told('홈페이지가 아직 연결되지 않았습니다.')
  const r = await fetch(HOME, { method: 'POST', headers: { apikey: pub, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key, p_from: from, p_to: to }), signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Told('홈페이지 자료를 읽지 못했습니다.')
  return await r.json()
}

// ── 사진
let token: Promise<string> | null = null
async function driveToken(): Promise<string> {
  const [id, secret, refresh] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle().then(r => r.data?.value), rpc<string | null>('gdrive_secret_get', { p_name: 'GOOGLE_CLIENT_SECRET' }), rpc<string | null>('gdrive_secret_get', { p_name: 'GOOGLE_DRIVE_REFRESH_TOKEN' })])
  if (typeof id !== 'string' || !secret || !refresh) throw new Told('회사 구글 계정이 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await r.json().catch(() => ({}))
  if (!b.access_token) throw new Told('회사 구글 계정 연결이 끊겼습니다.')
  return b.access_token
}
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
async function picture(p: Pic): Promise<Blob> {
  const at = p.url ? new URL(p.url) : null
  // 피그마는 회사 파일에서 내보낸 그림의 임시 주소만
  if (at && !(at.protocol === 'https:' && (at.hostname === 'cdn.imweb.me' || (at.hostname === 'www.figma.com' && at.pathname.startsWith('/api/mcp/asset/'))))) throw new Told('홈페이지에 있는 사진만 씁니다.')
  const r = await fetch(p.url ?? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(p.drive!)}?alt=media&supportsAllDrives=true`, { headers: p.url ? {} : { Authorization: `Bearer ${await (token ??= driveToken())}` }, signal: AbortSignal.timeout(40_000) })
  const b = r.ok ? await r.blob() : null, mime = b?.type.split(';')[0] ?? ''
  if (!b || !EXT[mime] || b.size > 40_000_000) throw new Told(`사진을 받지 못했습니다: ${p.name.slice(0, 60)}`)
  return new Blob([b], { type: mime })
}
/** 같은 이름의 사진이 이미 있으면 다시 받지 않는다. 원본은 review-sync 가 드라이브로 옮긴다 */
async function place(item: string, doc: StudioDoc, pics: Record<string, Pic>): Promise<string[]> {
  const had = rows<{ id: string; name: string }[]>(await sb.from('studio_photos').select('id,name').eq('item_id', item), '사진')
  const ids = new Map(had.map(x => [x.name, x.id])), bad: string[] = []
  for (const [slot, p] of Object.entries(pics)) {
    const name = p.name.slice(0, 200)
    try {
      if (!ids.has(name)) {
        const b = await picture(p), id = crypto.randomUUID(), path = `${item}/${id}.${EXT[b.type]}`, orig = `${item}/${id}-orig.${EXT[b.type]}`, box = sb.storage.from('studio-photos')
        for (const to of [path, orig]) if ((await box.upload(to, b, { contentType: b.type })).error) throw new Told('사진을 저장하지 못했습니다.')
        if ((await sb.from('studio_photos').insert({ id, item_id: item, name, path, orig_path: orig, mime: b.type })).error) throw new Told('사진을 저장하지 못했습니다.')
        ids.set(name, id)
      }
      doc.photos[slot] = ids.get(name)!
    } catch (e) { bad.push(said(e)) }
  }
  return [...new Set(bad)]
}

// ── HOW TO 글을 AI 로 (단추를 누른 그 요청에서만)
async function closed(): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_budget_state', { p_source: 'auto-make', p_asked: true })])
  if ((month.data as { spare?: boolean } | null)?.spare) return '' // 한도에 닿아도 사람이 누른 일은 무료 AI 로 잇는다 (_spare/spare.ts)
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  const m = month.data as { ok?: boolean; say?: string } | null
  return m?.ok === false ? m.say || '이번 달 AI 한도에 닿았습니다.' : ''
}
async function words(form: string, items: Item[]): Promise<HowtoWords> {
  const urls = [items[0].images[1] ?? items[0].images[0], ...items.map(x => x.images[0])]
  const client = withSpare(sb, 'auto-make', new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') }), true)
  const until = Date.now() + 60_000
  let wrong: string[] = []
  for (let i = 0; i < 3 && (!i || Date.now() < until); i++) {
    const stop = await closed()
    if (stop) throw new Told(stop)
    const res = await client.messages.create({
      model: MODEL, max_tokens: 6000, system: SYSTEM, output_config: { effort: 'medium' }, tools: [TOOL as never], tool_choice: { type: 'auto' },
      messages: [{ role: 'user', content: [...urls.map(url => ({ type: 'image' as const, source: { type: 'url' as const, url } })), { type: 'text' as const, text: brief(form, items, wrong) }] }],
    })
    await sb.rpc('ai_usage_record', { p_source: 'auto-make', p_agent: null, p_model: MODEL, p_input: res.usage.input_tokens, p_output: res.usage.output_tokens, p_cache_read: res.usage.cache_read_input_tokens ?? 0, p_cache_write: res.usage.cache_creation_input_tokens ?? 0, p_web: 0 })
    const w = tidyHowto(res.content.find(b => b.type === 'tool_use')?.input as HowtoWords | undefined)
    wrong = howtoIssues(w, items.length)
    if (!wrong.length) return w!
  }
  console.error('HOW TO 글에 걸린 것', form, wrong.join(' / '))
  throw new Told('AI가 쓴 글이 규칙에 맞지 않아 넣지 않았습니다. 다시 누르거나 직접 고쳐 주세요.')
}

// ── 자리마다
/** 앞에서 같은 시리즈가 쓴 자료 */
/** 월말 결산은 이미 소개한 것을 다시 고르는 편이라, 거기에 쓴 것은 주간 하우투에서 빼지 않는다 */
const usedBy = async (s: Slot) => rows<{ used: string[] }[]>(await sb.from('auto_slots').select('used').eq('line', s.line).neq('form', MONTHLY).neq('id', s.id).order('day', { ascending: false }).limit(300), '지난 자료').flatMap(x => x.used)
/** 주소는 있는데 좌표가 없는 팝업. 없으면 찾아 달라고 적어 두고 다음 차례에 쓴다 */
async function locate(region: string, list: Popup[]): Promise<Popup[]> {
  const need = list.filter(p => p.address && !pinAt(region, p) && !p.lat)
  if (!need.length) return list
  const got = rows<{ address: string; lat: number | null; lng: number | null }[]>(await sb.from('geocode_jobs').select('address,lat,lng').in('address', need.map(p => p.address!)), '좌표')
  const fresh = [...new Set(need.map(p => p.address!))].filter(a => !got.some(g => g.address === a))
  if (fresh.length) await sb.from('geocode_jobs').upsert(fresh.map(address => ({ address, agent: 'POPUP' })), { onConflict: 'address', ignoreDuplicates: true })
  return list.map(p => { const g = got.find(x => x.address === p.address && x.lat != null); return g && !p.lat ? { ...p, lat: g.lat, lng: g.lng } : p })
}
/** 메일로 받은 사진. 메일 스레드 번호별로 */
async function mailed(threads: string[]): Promise<{ thread_id: string; name: string; drive: string }[]> {
  if (!threads.length) return []
  return rows<{ thread_id: string; name: string; drive: string }[]>(await sb.from('mail_files').select('thread_id,name,drive:drive_file_id').in('thread_id', threads).not('drive_file_id', 'is', null).or('name.ilike.%.jpg,name.ilike.%.jpeg,name.ilike.%.png,name.ilike.%.webp').gte('size', 100_000).order('name').limit(800), '메일 사진')
}
async function talks(): Promise<Talk[]> {
  const [all, posted] = await Promise.all([
    sb.from('sales_interviews').select('id,brand,event_name,venue,answers,image_use,stage,mail_threads').not('answers', 'is', null).is('post_url', null).not('answered_at', 'is', null).order('answered_at', { ascending: false }).limit(60),
    sb.from('content_reviews').select('title').eq('status', '게시함').or('title.ilike.%인터뷰%,title.ilike.%interview%').order('created_at', { ascending: false }).limit(300),
  ])
  const titles = rows<{ title: string }[]>(posted, '올린 인터뷰').map(x => x.title)
  const list = rows<(Omit<Talk, 'photos'> & { stage: string | null; mail_threads: string[] | null })[]>(all, '인터뷰').filter(x => !/완료|불가/.test(x.stage ?? '') && !toldAlready(x, titles))
  const files = await mailed(list.flatMap(x => x.mail_threads ?? []))
  // 사람이 따로 골라 둔 인터뷰(app_settings auto_talks). 사진도 고른 것만 씀
  const more = ((await sb.from('app_settings').select('value').eq('key', 'auto_talks').maybeSingle()).data?.value ?? []) as Talk[]
  return [...more, ...list.map(x => ({ ...x, photos: mailPhotos(files.filter(f => x.mail_threads?.includes(f.thread_id))) }))]
}
/** 홈페이지의 새 공간 + 사실이나 사진을 따로 적어 둔 공간(app_settings auto_spaces). 고른 사진(photos)이 있으면 그것만 쓰고, 없으면 그 공간과 주고받은 메일에서 찾는다 */
async function spaces(list: Space[], used: string[]): Promise<Space[]> {
  const more = ((await sb.from('app_settings').select('value').eq('key', 'auto_spaces').maybeSingle()).data?.value ?? []) as PickedSpace[]
  const all = joinSpaces(list, more).filter(x => !used.includes(String(x.idx)))
  const words = [...new Set(all.filter(x => !x.photos).map(x => spaceWords(x.title)[0]).filter(Boolean))].slice(0, 40)
  const mails = (await Promise.all(words.map(w => sb.from('mail_index').select('thread_id,subject').ilike('subject', `%${w.replace(/[%_\\]/g, '')}%`).limit(60)))).flatMap(r => rows<{ thread_id: string; subject: string }[]>(r, '메일'))
  const files = await mailed([...new Set(mails.map(m => m.thread_id))].slice(0, 80))
  return all.map(x => { if (x.photos) return x; const own = new Set(mails.filter(m => aboutSpace(m.subject, x.title)).map(m => m.thread_id)); return { ...x, photos: mailPhotos(files.filter(f => own.has(f.thread_id))) } })
}
async function build(s: Slot, h: () => Promise<Home>, old: Had | null): Promise<Made> {
  const said = async () => { const l = rows<{ slug: string; ok: boolean }[]>(await sb.from('auto_permits').select('slug,ok'), '사용 허락'); return { ok: l.filter(x => x.ok).map(x => x.slug), no: l.filter(x => !x.ok).map(x => x.slug) } }
  if (s.line === 'tour') {
    // 사람이 완성해 넣어 둔 그림(app_settings auto_tours)이 있으면 그것을 그대로 쓴다
    const drawn = (((await sb.from('app_settings').select('value').eq('key', 'auto_tours').maybeSingle()).data?.value ?? []) as Drawn[]).find(x => x.day === s.day && x.form === s.form && x.pics.length)
    if (drawn) return makeDrawn(s.day, drawn)
    const d = await h()
    return makeTour(s.form, s.day, await locate(s.form, d.popups.filter(p => p.region.startsWith(s.form))), await said(), d.congest, old?.doc)
  }
  const used = await usedBy(s)
  if (s.line === 'venue') return makeVenue(s.day, await spaces((await h()).spaces, used), used)
  if (s.line === 'interview') return makeInterview(s.day, await talks(), used)
  // HOW TO: 홈페이지에 올린 팝업 아이템(표 popup_items · 함수 popup-items 가 모음). 숫자를 세야 해서 모든 분류를 읽는다
  const month = s.form === MONTHLY, from = month ? monthSpan(s.day).from : plus(mondayOf(s.day), -28), to = month ? monthSpan(s.day).to : plus(mondayOf(s.day), -1), items: WeekItem[] = []
  for (let k = 0; k < 5; k++) {
    const got = rows<WeekItem[]>(await sb.from('popup_items').select('idx,popup,cat,heading,body,credit,photo,posted_on,views,place,starts,ends').gte('posted_on', from).lte('posted_on', to).order('idx', { ascending: false }).range(k * 1000, k * 1000 + 999), '팝업 아이템')
    items.push(...got)
    if (got.length < 1000) break
  }
  return month ? makeMonthly(s.day, items, today()) : makeWeekly(s.form, s.day, items, used, today())
}
const monday = (day: string) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10) }
const left = (series: SeriesKey, doc: StudioDoc) => missing(series, doc).slice(0, 4).map(x => (x.page < 0 ? x.text : `${x.page + 1}장 ${x.text}`))
const done = async (s: Slot, more: Record<string, unknown>) => { if ((await sb.from('auto_slots').update({ ...more, updated_at: new Date().toISOString() }).eq('id', s.id).eq('status', '만드는 중')).error) throw new Told('자리를 저장하지 못했습니다.') }
const waiting = (wait: string[]) => ({ status: wait.length ? '자료 기다림' : '확인 대기', wait })
interface Had { id: string; title: string; doc: StudioDoc; revision: number; review: { status: string } | null }
const studio = async (id: string) => rows<Had | null>(await sb.from('studio_items').select('id,title,doc,revision,review:content_reviews(status)').eq('id', id).is('removed_at', null).maybeSingle(), '콘텐츠')
/** 이미 있는 콘텐츠는 남은 것만 본다. 다른 길로 올라갔으면 이 자리도 올린 것으로 */
const look = (s: Slot, x: Had) => done(s, { studio_id: x.id, title: x.title, ...(x.review?.status === '게시함' ? { status: '올림', wait: [] } : waiting(left(s.line as SeriesKey, x.doc))) })
async function create(s: Slot, title: string, doc: StudioDoc, id: string = crypto.randomUUID()): Promise<string> {
  if ((await sb.from('studio_items').insert({ id, series: s.line, title: title.slice(0, 80), week: monday(s.day), doc })).error) throw new Told('콘텐츠를 저장하지 못했습니다.')
  return id
}

/** 사진을 받아 넣고 저장한다. 그 사이 사람이 고쳤으면 덮지 않는다 */
async function fill(s: Slot, old: Had | null, id: string, m: Made, name = m.title) {
  const bad = await place(id, m.doc, m.pics), rev = (old?.revision ?? 1) + 1
  const up = await sb.from('studio_items').update({ title: m.title, doc: m.doc, revision: rev, updated_at: new Date().toISOString() }).eq('id', id).eq('revision', rev - 1).is('removed_at', null).select('id')
  if (up.error) throw new Told('콘텐츠를 저장하지 못했습니다.')
  if (!up.data.length) return done(s, waiting(['고치는 중인 콘텐츠라 건드리지 않았습니다']))
  const wait = [...m.wait, ...bad]
  return done(s, { made_rev: rev, used: m.used, title: name, ...waiting(wait.length ? wait : left(s.line as SeriesKey, m.doc)) })
}

/** 이 일에 AI 를 저절로 쓰는지. 값이 없으면 예전처럼 쓴다 */
const byAi = async (source: string) => { const m = (await sb.rpc('ai_budget_state', { p_source: source })).data as { use?: string } | null; return (m?.use ?? 'auto') === 'auto' }

async function trend(s: Slot) {
  const a = rows<{ id: string; doc: TrendDoc; studio_id: string | null } | null>(await sb.from('trend_articles').select('id,doc,studio_id').eq('publish_on', s.day).is('removed_at', null).order('created_at').limit(1).maybeSingle(), '트렌드 원고')
  if (!a) {
    const d = (await sb.from('auto_drafts').select('status,title,asked_at').eq('kind', 'trend').eq('day', s.day).maybeSingle()).data
    // 저절로 쓰지 않는 동안에는 맡긴 날만 '쓰는 중'이고, 나머지는 사람이 쓰거나 맡긴다 (화면 weekTodo.ts 가 '맡겨'로 알아봄)
    const auto = d?.status !== '내림' && await byAi('auto-writer'), coming = !!d && d.status !== '내림' && (d.status !== '대기' || !!d.asked_at || auto)
    return done(s, { title: d?.title?.slice(0, 120) ?? '', ...waiting([d?.status === '고칠 것' ? '저절로 쓴 원고에 고칠 것이 있습니다' : coming ? '트렌드 원고를 저절로 쓰는 중입니다' : `이 날짜의 트렌드 원고를 기다립니다${auto ? '' : '. 직접 쓰거나 AI에게 맡겨 주세요'}`]) })
  }
  const old = a.studio_id ? await studio(a.studio_id) : null
  if (old && old.revision !== s.made_rev) return look(s, old)
  if (!hasCards(a.doc.cards)) return done(s, { title: a.doc.title?.slice(0, 120) ?? '', ...waiting(['트렌드 원고의 카드 글을 기다립니다']) })
  const doc = trendCarousel(a.doc, s.day, old?.doc), title = `TREND NOW ${a.doc.title}`, id = old?.id ?? await create(s, title, doc)
  if (!old) {
    if ((await sb.from('trend_articles').update({ studio_id: id }).eq('id', a.id).is('studio_id', null)).error) throw new Told('원고와 잇지 못했습니다.')
    await done(s, { studio_id: id, made_rev: 1, title: a.doc.title.slice(0, 120) })
  }
  return fill(s, old, id, { title: title.slice(0, 80), doc, pics: trendPics(a.doc, doc), used: [], wait: [] }, a.doc.title.slice(0, 120))
}
async function route(s: Slot, h: () => Promise<Home>) {
  const folders = rows<Folder[]>(await sb.from('video_source_folders').select('path,files,newest:newest_at').order('newest_at', { ascending: false }).limit(300), '촬영 폴더')
  // 지도가 없는 지역도 걷는 차례를 정하게, 찍은 팝업의 좌표만 찾는다
  const popups = (await h()).popups, mine = popups.filter(p => folders.some(f => samePopup(f.path, [p])))
  const at = await locate(s.form, mine), { job, title, wait } = makeRoute(s.form, s.day, folders, at, s.meal, await usedBy(s))
  if (!job) return done(s, { title, ...waiting(wait) })
  const r = await sb.from('video_edit_jobs').insert(job).select('id').single()
  if (r.error) throw new Told('릴스 제작을 맡기지 못했습니다.')
  return done(s, { job_id: r.data.id, title, used: job.look.folders, wait: [] })
}
async function reel(s: Slot, h: () => Promise<Home>) {
  const line = s.line as 'curation', popups = (await h()).popups
  const [folders, jobs] = await Promise.all([sb.from('video_source_folders').select('path,files,newest:newest_at').order('newest_at', { ascending: false }).limit(300), sb.from('video_edit_jobs').select('source_folder,look').is('removed_at', null).order('created_at', { ascending: false }).limit(1000)])
  // 쓸 팝업을 정해 둔 자리는 그 팝업의 영상만 기다린다. 못 읽으면 다른 팝업으로 채우지 않게 멈춤
  const pins = rows<{ value: Pin[] } | null>(await sb.from('app_settings').select('value').eq('key', 'auto_reels').maybeSingle(), '정해 둔 팝업')?.value ?? [], pin = pinOf(pins, line, s.day, s.hm), today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const f = pickFolder(line, s.day, rows(folders, '촬영 폴더'), usedFolders(line, rows(jobs, '지난 릴스')), popups, pin, pins.filter(p => p.day >= today))
  if (!f) return done(s, waiting([pin ? `정해 둔 팝업 ${pin.place}의 촬영 영상을 기다립니다` : '아직 쓰지 않은 촬영 영상을 기다립니다']))
  const job = reelJob(line, s.day, f, samePopup(f.path, popups)), r = await sb.from('video_edit_jobs').insert(job).select('id').single()
  if (r.error) throw new Told('릴스 제작을 맡기지 못했습니다.')
  return done(s, { job_id: r.data.id, title: job.title, used: [f.path], wait: [] })
}
async function one(s: Slot, h: () => Promise<Home>) {
  if (s.line === 'trend') return trend(s)
  if (s.line === 'route') return route(s, h)
  if (s.line === 'curation' || s.line === 'tips' || s.line === 'spot') return reel(s, h)
  const old = s.studio_id ? await studio(s.studio_id) : null
  if (old && old.revision !== s.made_rev) return look(s, old)
  const m = await build(s, h, old)
  // 자료가 모자라면 만들지 않는다. 번호를 짚던 예전 판이 있으면 그대로 두었다가 자료가 모이면 위클리로 바꾼다
  if (!m.used.length) return done(s, { title: m.title, ...waiting(m.wait) })
  const id = old?.id ?? await create(s, m.title, m.doc)
  // 사진을 받다가 멈춰도 다음 차례에 같은 콘텐츠를 이어서 쓴다
  if (!old) await done(s, { studio_id: id, made_rev: 1, used: m.used, title: m.title })
  return fill(s, old, id, m)
}

const DAY = 86400_000, today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
async function run(slots: Slot[]) {
  const now = today()
  let got: Promise<Home> | null = null
  const h = () => got ??= home(now, plus(now, 14)).then(async d => {
    const list = d.popups.filter(p => /^(성수|여의도|홍대)/.test(p.region)).map(p => ({ slug: p.slug, title: p.title, region: p.region, start_on: p.start, end_on: p.end, seen_at: new Date().toISOString() }))
    if (list.length) await sb.from('auto_popups').upsert(list)
    return d
  })
  for (const s of slots) {
    try { await one(s, h) } catch (e) {
      console.error('auto-make', s.line, e instanceof Told ? e.message : e instanceof Anthropic.APIError ? `AI ${e.status}` : e instanceof Error ? e.name : 'error')
      await done(s, waiting([said(e)])).catch(() => {})
    }
  }
}
/** ROUTE 자리: 금요일 21시, 지난 금요일부터 찍은 지역만큼. 자료를 읽지 못했으면 있던 자리를 그대로 둔다 */
async function routes(week: string) {
  const folders = rows<Folder[]>(await sb.from('video_source_folders').select('path,files,newest:newest_at').order('newest_at', { ascending: false }).limit(300), '촬영 폴더')
  const used = rows<{ used: string[] | null }[]>(await sb.from('auto_slots').select('used').eq('line', 'route').order('day', { ascending: false }).limit(60), '지난 ROUTE').flatMap(x => x.used ?? [])
  for (const fri of [plus(week, 4), plus(week, 11)]) await rpc('auto_routes_sync', { p_fri: fri, p_regions: shotSince(fri, folders) ? routeAreas(fri, folders, (await home(fri, fri)).popups, used) : [] })
}
async function begin(n: number) {
  const week = monday(today())
  await routes(week).catch(e => console.error('auto-make route', e instanceof Error ? e.name : 'error'))
  const slots = await rpc<Slot[]>('auto_slots_take', { p_rows: [...weekSpots(week), ...weekSpots(plus(week, 7))], p_n: n })
  if (slots.length) EdgeRuntime.waitUntil(run(slots))
  return { n: slots.length }
}

/** 검수자가 누른 한 편만. 못 쓰면 그 자리를 누르기 전으로 되돌린다 */
async function howtoAi(id: string) {
  const at = rows<(Slot & { status: string; wait: string[] }) | null>(await sb.from('auto_slots').select('id,day,hm,line,form,status,wait,studio_id,job_id,made_rev,used,meal').eq('id', id).maybeSingle(), '자리')
  if (!at || at.line !== 'howto' || !at.studio_id || !['자료 기다림', '확인 대기'].includes(at.status)) throw new Told('지금은 다시 쓸 수 없는 자리입니다.')
  const old = await studio(at.studio_id)
  if (!old || old.revision !== at.made_rev) throw new Told('이미 고치신 글이라 덮지 않습니다. 고치기에서 이어서 써 주세요.')
  if (/^(week|month)$/.test(old.doc.pages[0]?.[0] ?? '')) throw new Told('위클리는 홈페이지 글을 그대로 옮겨 AI로 다시 쓰지 않습니다. 고치기에서 고쳐 주세요.')
  const stop = await closed()
  if (stop) throw new Told(stop)
  const held = await sb.from('auto_slots').update({ status: '만드는 중', tried_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id).eq('status', at.status).select('id')
  if (held.error || !held.data.length) throw new Told('그사이 바뀌었습니다. 새로고침한 뒤 다시 눌러 주세요.')
  try {
    const all = (await home(today(), plus(today(), 14))).items, items = at.used.flatMap(k => all.find(x => String(x.idx) === k) ?? [])
    if (items.length < HOWTO_N || items.length !== at.used.length) throw new Told('이 글에 쓴 팝업 아이템을 홈페이지에서 찾지 못했습니다.')
    await fill(at, old, old.id, makeHowto(at.form, at.day, items, await words(at.form, items)))
  } catch (e) {
    await done(at, { status: at.status, wait: at.wait }).catch(() => {})
    throw e
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const b = await req.json().catch(() => ({})) as { action?: string; id?: string }
  try {
    if (b.action === 'tick') {
      const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await rpc<boolean>('auto_week_on', { p_kind: 'make' }) ? await begin(4) : { n: 0 })
    }
    if (b.action !== 'make' && b.action !== 'howto_ai') return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    if (b.action === 'howto_ai') {
      const { data: { user } } = await caller.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''))
      if (!user || !await rpc<boolean>('comment_reply_may', { p_user: user.id })) return json({ error: '검수자만 할 수 있습니다.' }, 403)
      if (!/^[0-9a-f-]{36}$/.test(b.id ?? '')) return json({ error: '요청 형식을 확인해 주세요.' }, 400)
      await howtoAi(b.id!)
      return json({ ok: true })
    }
    if ((await caller.rpc('is_admin')).data !== true) return json({ error: '관리자만 지금 만들 수 있습니다.' }, 403)
    return json(await begin(8))
  } catch (e) { return json({ error: said(e) }, 400) }
})

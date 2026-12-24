// 콘텐츠 제작실 '배포하기' (2026-12-24 · 화면 components/studio/ReelPublish · DB 20261224070000_reel_publish)
//  - open    : 완성된 릴스를 검수 항목으로 만들고 그 번호를 돌려줌 (드라이브에서 원본을 찾고 미리보기 사본을 검수함에 둠)
//  - check   : 연결된 채널 확인 (아무것도 올리지 않음)
//  - publish : 검수자가 확인 창에서 누를 때만. 드라이브 원본을 Buffer 에 한 번 올리고 고른 채널에 바로 게시. 결과는 표 reel_posts 에 적힘
//  - refresh : 올리는 중인 것의 결과와 게시물 주소를 받아 적음
//  자동 게시는 없다. 하루 한도를 넘은 채널만 확인 창에 보여 준 날짜로 예약한다(무료 요금제는 유튜브 하루 한 편).
//  드라이브 원본은 읽기만 한다. 열쇠는 금고 BUFFER_API_KEY 에만 있고 기록 · 답에 넣지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { bodyFor, draftPost, laterSlots, PUBLISH_MAX, publishProblem, SERVICE_NAME, SERVICES, type Channel, type Service } from '../../../src/lib/reelPublish.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TRAVEL = '19' // 유튜브 분류: 여행 및 이벤트

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

class UserError extends Error {}
const said = (e: unknown) => (e instanceof UserError ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new UserError(error.message)
  return data as T
}

// ── 구글 드라이브 (읽기만)
async function driveToken(): Promise<string> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle()
  const [secret, refresh] = await Promise.all(['GOOGLE_CLIENT_SECRET', 'GOOGLE_DRIVE_REFRESH_TOKEN'].map(n => rpc<string | null>('gdrive_secret_get', { p_name: n })))
  if (typeof data?.value !== 'string' || !secret || !refresh) throw new UserError('회사 구글 계정이 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: data.value, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await r.json().catch(() => ({}))
  if (!r.ok || !b.access_token) throw new UserError('회사 구글 계정 연결이 끊겼습니다. 관리자에게 알려 주세요.')
  return b.access_token
}
const drive = (token: string, path: string) => fetch(`https://www.googleapis.com/drive/v3/${path}`, { headers: { Authorization: `Bearer ${token}` } })
/** 완성본 이름에는 만든 날짜와 시각이 들어 있어 하나뿐이다. 맥이 올린 이름은 자모가 풀려 있을 수 있어 두 꼴로 찾는다 */
async function findOriginal(token: string, path: string): Promise<{ id: string; size: number }> {
  const name = path.split('/').pop() ?? '', q = (s: string) => `name = '${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  const r = await drive(token, `files?${new URLSearchParams({ q: `(${q(name.normalize('NFC'))} or ${q(name.normalize('NFD'))}) and mimeType contains 'video/' and trashed = false`, fields: 'files(id,size)', pageSize: '5', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
  if (!r.ok) throw new UserError(`드라이브 오류 ${r.status}`)
  const files = ((await r.json()).files ?? []) as { id: string; size: string }[]
  if (!files.length) throw new UserError('완성본이 아직 드라이브에 올라오지 않았습니다. 몇 분 뒤 다시 눌러 주세요.')
  if (files.length > 1) throw new UserError('같은 이름의 완성본이 드라이브에 여러 개 있어 고를 수 없습니다.')
  return { id: files[0].id, size: Number(files[0].size) }
}

// ── Buffer
interface BufferPost { id: string; status: string; externalLink?: string | null; error?: { message?: string } | null }
/** maybe: 답을 못 받아 올라갔는지 알 수 없을 때 */
class Unsure extends Error {}
async function key(): Promise<string> {
  const k = await rpc<string | null>('buffer_key_get')
  if (!k) throw new UserError('채널 열쇠가 아직 등록되지 않았습니다.')
  return k
}
async function gql<T>(k: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  let r: Response
  try { r = await fetch('https://api.buffer.com', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(45_000) }) } catch { throw new Unsure('Buffer 에서 답이 오지 않았습니다.') }
  if (r.status === 401 || r.status === 403) throw new UserError('채널 열쇠가 맞지 않거나 권한이 모자랍니다. 새 열쇠를 등록해 주세요.')
  if (r.status === 429) throw new UserError('Buffer 사용 한도를 넘었습니다. 15분쯤 뒤에 다시 해 주세요.')
  if (r.status >= 500) throw new Unsure('Buffer 에서 답이 오지 않았습니다.')
  const b = await r.json().catch(() => null) as { data?: T; errors?: { message?: string }[] } | null
  if (!b) throw new Unsure('Buffer 의 답을 읽지 못했습니다.')
  if (b.errors?.length || !b.data) throw new UserError(`Buffer 오류: ${(b.errors?.[0]?.message ?? `${r.status}`).slice(0, 200)}`)
  return b.data
}
async function channels(k: string): Promise<{ org: string; list: Channel[] }> {
  const a = await gql<{ account: { organizations: { id: string }[] } }>(k, '{ account { organizations { id } } }')
  const org = a.account.organizations[0]?.id
  if (!org) throw new UserError('Buffer 에 조직이 없습니다.')
  const c = await gql<{ channels: { id: string; name: string; displayName?: string; service: string; isDisconnected: boolean; isLocked: boolean }[] }>(k, 'query ($input: ChannelsInput!) { channels(input: $input) { id name displayName service isDisconnected isLocked } }', { input: { organizationId: org } })
  const list: Channel[] = SERVICES.flatMap(s => c.channels.filter(x => x.service === s).slice(0, 1).map(x => ({ service: s, id: x.id, name: x.displayName || x.name, problem: x.isDisconnected || x.isLocked ? 'Buffer 에서 다시 연결해 주세요.' : undefined })))
  if (!list.length) return { org, list }
  // 오늘 한도를 다 쓴 채널은 자리가 남은 가장 빠른 날 낮 12시로
  const slots = laterSlots(new Date()), ids = list.map(c => c.id)
  const d = await gql<Record<string, { channelId: string; isAtLimit: boolean }[]>>(k, `query ($now: DailyPostingLimitsInput!, ${slots.map((_, i) => `$d${i}: DailyPostingLimitsInput!`).join(', ')}) { now: dailyPostingLimits(input: $now) { channelId isAtLimit } ${slots.map((_, i) => `d${i}: dailyPostingLimits(input: $d${i}) { channelId isAtLimit }`).join(' ')} }`,
    { now: { channelIds: ids }, ...Object.fromEntries(slots.map((date, i) => [`d${i}`, { channelIds: ids, date }])) })
  const full = (at: string, id: string) => d[at]?.find(x => x.channelId === id)?.isAtLimit === true
  for (const c of list) {
    if (c.problem || !full('now', c.id)) continue
    const i = slots.findIndex((_, i) => !full(`d${i}`, c.id))
    if (i < 0) c.problem = '이레 동안 올릴 수 있는 자리가 없습니다.'
    else c.at = slots[i]
  }
  return { org, list }
}
/** 원본 하나를 Buffer 보관함에. 돌려받은 번호를 세 채널이 같이 쓴다 */
async function upload(k: string, org: string, name: string, file: Blob): Promise<string> {
  const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
  const r = await fetch('https://uploads.buffer.com/uploads', {
    method: 'POST', body: file, signal: AbortSignal.timeout(120_000),
    headers: { Authorization: `Bearer ${k}`, 'Tus-Resumable': '1.0.0', 'Content-Type': 'application/offset+octet-stream', 'Upload-Length': String(file.size), 'Upload-Metadata': `filename ${b64(name)},organizationId ${b64(org)}` },
  })
  const b = await r.json().catch(() => ({})) as { id?: string; status?: string }
  if (r.status === 401 || r.status === 403) throw new UserError('채널 열쇠에 파일 올리기 권한(assets:write)이 없습니다. 권한을 넣어 새로 만든 열쇠를 등록해 주세요.')
  if (!r.ok || !b.id) throw new UserError(`영상을 Buffer 로 보내지 못했습니다 (${r.status}).`)
  if (b.status === 'failed') throw new UserError('Buffer 가 이 영상을 읽지 못했습니다.')
  return b.id
}
/** 커버는 영상 맨 앞에 들어 있어 첫 장면을 표지로 쓴다. AI 목소리라 AI 표시를 켠다 */
function input(s: Service, channelId: string, at: string | undefined, asset: string, text: string, title: string) {
  const metadata = {
    instagram: { instagram: { type: 'reel', shouldShareToFeed: true, isAiGenerated: true } },
    youtube: { youtube: { type: 'short', title, categoryId: TRAVEL, privacy: 'public', madeForKids: false, isAiGenerated: true } },
    tiktok: { tiktok: { isAiGenerated: true } },
  }[s]
  return { channelId, text, schedulingType: 'automatic', ...(at ? { mode: 'customScheduled', dueAt: at } : { mode: 'shareNow' }), assets: [{ video: { id: asset, ...(s === 'youtube' ? {} : { metadata: { thumbnailOffset: 0 } }) } }], metadata }
}
const mark = (id: string, status: string, more: { buffer?: string; url?: string | null; error?: string } = {}) =>
  rpc('reel_publish_mark', { p_post: id, p_status: status, p_buffer: more.buffer ?? null, p_url: more.url ?? null, p_error: more.error ?? null })

/** 맡긴 것의 결과를 받아 적는다. 아직이면 true */
async function follow(k: string, rows: { id: string; buffer_id: string; updated_at?: string }[]): Promise<boolean> {
  if (!rows.length) return false
  const q = rows.map((_, i) => `$i${i}: PostInput!`).join(', '), f = rows.map((_, i) => `p${i}: post(input: $i${i}) { id status externalLink error { message } }`).join(' ')
  const d = await gql<Record<string, BufferPost | null>>(k, `query (${q}) { ${f} }`, Object.fromEntries(rows.map((r, i) => [`i${i}`, { id: r.buffer_id }])))
  let wait = false
  for (const [i, r] of rows.entries()) {
    const p = d[`p${i}`]
    if (p?.status === 'sent' && p.externalLink) await mark(r.id, '올림', { url: p.externalLink })
    // 주소는 조금 늦게 나오기도 한다. 10분이 지나도 없으면 주소 없이 적는다
    else if (p?.status === 'sent' && r.updated_at && Date.now() - Date.parse(r.updated_at) > 10 * 60_000) await mark(r.id, '올림')
    else if (p?.status === 'error') await mark(r.id, '실패', { error: p.error?.message || '채널이 영상을 받지 않았습니다.' })
    else wait = true
  }
  return wait
}

interface Begun { posts: Record<Service, string>; drive: string; name: string; title: string }
async function send(k: string, org: string, list: Channel[], begun: Begun, caption: string, title: string) {
  const ids = Object.values(begun.posts), done: { id: string; buffer_id: string }[] = []
  let asset: string
  try {
    const r = await drive(await driveToken(), `files/${encodeURIComponent(begun.drive)}?alt=media&supportsAllDrives=true`)
    if (!r.ok) throw new UserError(`드라이브에서 원본을 받지 못했습니다 (${r.status}).`)
    const file = await r.blob()
    if (file.size > PUBLISH_MAX) throw new UserError('영상이 100MB를 넘어 올릴 수 없습니다.')
    asset = await upload(k, org, begun.name, file)
  } catch (e) { for (const id of ids) await mark(id, '실패', { error: said(e) }); return }
  for (const c of list) {
    const id = begun.posts[c.service]
    try {
      // 여기부터는 답을 못 받아도 올라갔을 수 있다
      await mark(id, '올리는 중')
      const d = await gql<{ createPost: { __typename: string; message?: string; post?: BufferPost } }>(k, 'mutation ($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id status } } ... on MutationError { message } } }', { input: input(c.service, c.id, c.at, asset, bodyFor(c.service, caption), title) })
      if (!d.createPost.post) throw new UserError(d.createPost.message?.slice(0, 300) || `${SERVICE_NAME[c.service]}에 올리지 못했습니다.`)
      await mark(id, c.at ? '예약' : '올리는 중', { buffer: d.createPost.post.id })
      if (!c.at) done.push({ id, buffer_id: d.createPost.post.id })
    } catch (e) { await mark(id, e instanceof UserError ? '실패' : '확인 필요', { error: e instanceof UserError ? e.message : `${SERVICE_NAME[c.service]}에 올라갔는지 알 수 없습니다. 채널에서 확인해 주세요.` }) }
  }
  for (let n = 0; n < 5; n++) {
    await new Promise(r => setTimeout(r, 12_000))
    try { if (!await follow(k, await pending(done.map(d => d.id)))) return } catch { return } // 남은 것은 화면을 열 때 refresh 가 이어서 적는다
  }
}
async function pending(ids: string[]) {
  const { data } = await sb.from('reel_posts').select('id,buffer_id').in('id', ids).eq('status', '올리는 중').not('buffer_id', 'is', null)
  return (data ?? []) as { id: string; buffer_id: string }[]
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const authorization = req.headers.get('Authorization') ?? ''
  const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user } } = await caller.auth.getUser(authorization.replace(/^Bearer /, ''))
  const { data: member } = user ? await caller.rpc('is_active_member') : { data: false }
  if (!user || member !== true) return json({ error: '로그인이 필요합니다.' }, 401)
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string; version?: number; caption?: string; title?: string; services?: string[]; later?: Partial<Record<Service, string>> }
  try {
    if (b.action === 'check') return json({ channels: (await channels(await key())).list })
    if (!UUID.test(b.id ?? '')) return json({ error: '요청 형식을 확인해 주세요.' }, 400)

    if (b.action === 'open') {
      const { data: had } = await sb.from('content_reviews').select('id').eq('reel_job_id', b.id).neq('status', '내림').maybeSingle()
      if (had) return json({ id: had.id })
      const { data: job } = await sb.from('video_edit_jobs').select('id,title,plan,result_path,preview_path').eq('id', b.id).eq('status', '완료').is('removed_at', null).maybeSingle()
      if (!job?.result_path) throw new UserError('완성된 릴스가 아닙니다.')
      const file = await findOriginal(await driveToken(), job.result_path)
      let path: string | null = null
      if (job.preview_path) {
        const { data: small } = await sb.storage.from('video-edits').download(job.preview_path)
        if (small) {
          path = `${job.id}/v1/${crypto.randomUUID()}.mp4`
          const { error } = await sb.storage.from('review-files').upload(path, small, { contentType: 'video/mp4' })
          if (error) path = null
        }
      }
      return json({ id: await rpc<string>('reel_review_save', { p_job: job.id, p_user: user.id, p_title: job.title, p_caption: draftPost(job.plan, job.title).caption, p_path: path, p_size: file.size, p_drive: file.id }) })
    }

    if (b.action === 'refresh') {
      const { data } = await sb.from('reel_posts').select('id,buffer_id,status,updated_at').eq('review_id', b.id).or(`status.in.("준비","올리는 중"),and(status.eq.예약,due_at.lte.${new Date().toISOString()})`)
      const rows = (data ?? []) as { id: string; buffer_id: string | null; status: string; updated_at: string }[], old = (r: { updated_at: string }) => Date.now() - Date.parse(r.updated_at) > 15 * 60_000
      for (const r of rows.filter(r => !r.buffer_id && old(r))) await mark(r.id, r.status === '준비' ? '실패' : '확인 필요', { error: r.status === '준비' ? '파일을 옮기다 멈췄습니다. 다시 올려 주세요.' : '올라갔는지 알 수 없습니다. 채널에서 확인해 주세요.' })
      const sent = rows.filter((r): r is typeof r & { buffer_id: string } => !!r.buffer_id)
      if (sent.length) {
        const k = await key()
        await follow(k, sent.filter(r => r.status !== '예약'))
        // 예약은 그사이 Buffer 에서 지웠을 수 있어 하나씩 묻는다
        for (const r of sent.filter(r => r.status === '예약')) {
          try { await follow(k, [r]) } catch (e) {
            if (!(e instanceof UserError) || !/not.?found/i.test(e.message)) throw e
            await mark(r.id, '실패', { error: '예약한 게시물이 Buffer 에서 지워졌습니다.' })
          }
        }
      }
      return json({ ok: true })
    }

    if (b.action === 'publish') {
      const services = SERVICES.filter(s => b.services?.includes(s)), caption = String(b.caption ?? '').slice(0, 5000), title = String(b.title ?? '').trim()
      const wrong = publishProblem(caption, title, services)
      if (wrong) throw new UserError(wrong)
      const k = await key(), { org, list } = await channels(k), use = list.filter(c => services.includes(c.service))
      const missing = services.find(s => !use.some(c => c.service === s && !c.problem))
      if (missing) throw new UserError(`${SERVICE_NAME[missing]} 연결을 확인해 주세요.`)
      if (use.some(c => (c.at ?? '') !== (b.later?.[c.service] ?? ''))) throw new UserError('올라가는 날짜가 그사이 바뀌었습니다. 창을 닫고 다시 열어 날짜를 확인해 주세요.')
      const begun = await rpc<Begun>('reel_publish_begin', { p_review: b.id, p_version: b.version, p_user: user.id, p_posts: use.map(c => ({ service: c.service, account: c.name, body: bodyFor(c.service, caption), title: c.service === 'youtube' ? title : '', at: c.at ?? null })) })
      // 창을 닫아도 끝까지 올린다
      EdgeRuntime.waitUntil(send(k, org, use, begun, caption, title))
      return json({ ok: true })
    }
    return json({ error: '요청 형식을 확인해 주세요.' }, 400)
  } catch (e) { return json({ error: e instanceof Unsure ? 'Buffer 에서 답이 오지 않았습니다. 잠시 뒤 다시 해 주세요.' : said(e) }, 400) }
})

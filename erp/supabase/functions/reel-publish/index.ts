// 콘텐츠 제작실 '배포하기' (2026-12-24 · 화면 components/studio/ReelPublish · DB 20261224070000_reel_publish)
//  - open    : 완성된 릴스를 검수 항목으로 만들고 그 번호를 돌려줌 (드라이브에서 원본을 찾고 미리보기 사본을 검수함에 둠)
//  - check   : 연결된 채널 확인 (아무것도 올리지 않음)
//  - publish : 검수자가 확인 창에서 누를 때만. 드라이브 원본을 Buffer 에 한 번 올리고 고른 채널에 바로 게시. 결과는 표 reel_posts 에 적힘
//  - refresh : 올리는 중인 것의 결과와 게시물 주소를 받아 적음
//  - connect : 관리자가 유튜브 채널을 연결 (구글 로그인 코드 → 갱신 토큰을 금고에)
//  - order   : 대표가 채팅에서 승인한 것 (DB private.reel_order 만 번호를 만든다 · 한 번만 시작 · 두 번째부터는 결과만 받아 적음)
//  - news-due: 홈페이지 실게시를 확인한 취재 기사의 승인 채널 한 곳 (x-sync-key · news_dispatch_begin)
//  - due     : 한 주 자동 생성에서 검수자가 미리 승인한 자리 가운데 시각이 된 것 하나 (예약 · x-sync-key · 표 auto_slots)
//  올라간 인스타그램 게시물에는 검수에서 함께 본 첫 댓글을 한 번 단다 (firstComment.ts · 표 first_comments)
//  릴스(영상 하나)는 세 채널, 피드(사진 1~20장)는 인스타그램 게시물 하나로
//  인스타그램 · 틱톡은 Buffer, 유튜브는 연결했으면 바로(youtube.ts) 올리고 아니면 Buffer 로 올린다
//  일반 배포에서 하루 한도를 넘은 채널만 확인 창에 보여 준 날짜로 예약한다(무료 요금제는 유튜브 하루 한 편).
//  드라이브 원본은 읽기만 한다. 열쇠는 금고 BUFFER_API_KEY 에만 있고 기록 · 답에 넣지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { apiOff, myChannel, processed, setCover, shortUrl, TRAVEL, uploadShort, YOUTUBE_SCOPE, YoutubeError, YoutubeUnsure } from './youtube.ts'
import { putFirstComment, type Claimed } from './firstComment.ts'
import { rangeSource, toBufferStore, TransferError, type Source } from './transfer.ts'
import { bodyFor, draftPost, CLIP_MAX, IMAGE_MAX, laterSlots, PUBLISH_MAX, publishProblem, SERVICE_NAME, SERVICES, type Channel, type Service } from '../../../src/lib/reelPublish.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

class UserError extends Error {}
const said = (e: unknown) => (e instanceof UserError || e instanceof YoutubeError || e instanceof TransferError ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new UserError(error.message)
  return data as T
}

// ── 구글 드라이브 (읽기만)
async function googleApp(): Promise<{ client_id: string; client_secret: string }> {
  const [{ data }, secret] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle(), rpc<string | null>('gdrive_secret_get', { p_name: 'GOOGLE_CLIENT_SECRET' })])
  if (typeof data?.value !== 'string' || !secret) throw new UserError('회사 구글 로그인 연결이 먼저 필요합니다. (드라이브 설정)')
  return { client_id: data.value, client_secret: secret }
}
async function driveToken(): Promise<string> {
  const [app, refresh] = await Promise.all([googleApp(), rpc<string | null>('gdrive_secret_get', { p_name: 'GOOGLE_DRIVE_REFRESH_TOKEN' })])
  if (!refresh) throw new UserError('회사 구글 계정이 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...app, refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await r.json().catch(() => ({}))
  if (!r.ok || !b.access_token) throw new UserError('회사 구글 계정 연결이 끊겼습니다. 관리자에게 알려 주세요.')
  return b.access_token
}
const drive = (token: string, path: string, more: Record<string, string> = {}) => fetch(`https://www.googleapis.com/drive/v3/${path}`, { headers: { Authorization: `Bearer ${token}`, ...more }, signal: AbortSignal.timeout(90_000) })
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

// ── 유튜브
/** 연결하지 않았으면 null */
async function youtubeToken(): Promise<string | null> {
  const refresh = await rpc<string | null>('youtube_token_get')
  if (!refresh) return null
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...await googleApp(), refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await r.json().catch(() => ({}))
  if (!r.ok || !b.access_token) throw new YoutubeError('유튜브 연결이 끊겼습니다. 채널 연결에서 다시 연결해 주세요.')
  return b.access_token
}
async function youtubeChannel(): Promise<Channel | null> {
  try {
    const token = await youtubeToken()
    if (!token) return null
    const c = await myChannel(token)
    return { service: 'youtube', id: c.id, name: c.name, direct: true }
  } catch (e) {
    return { service: 'youtube', id: '', name: '', direct: true, problem: said(e), ...(apiOff(e) ? { fix: `https://console.cloud.google.com/apis/library/youtube.googleapis.com?project=${(await googleApp()).client_id.split('-')[0]}` } : {}) }
  }
}
/** 커버 그림: 채팅에서 정한 드라이브 그림, 없으면 제작실이 만든 커버 */
async function coverOf(reviewId: string): Promise<Blob | null> {
  const { data: o } = await sb.from('reel_orders').select('cover_drive_id').eq('review_id', reviewId).not('cover_drive_id', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (o?.cover_drive_id) {
    const r = await drive(await driveToken(), `files/${encodeURIComponent(o.cover_drive_id)}?alt=media&supportsAllDrives=true`)
    return r.ok ? await r.blob() : null
  }
  const { data } = await sb.from('content_reviews').select('job:video_edit_jobs(plan)').eq('id', reviewId).maybeSingle()
  const path = (data as unknown as { job: { plan: { cover?: { path?: string } } | null } | null } | null)?.job?.plan?.cover?.path
  return path ? (await sb.storage.from('video-edits').download(path)).data : null
}
/** 처리가 끝나면 커버를 넣고 '올림'으로 적는다. 커버는 못 넣어도 게시는 그대로다. 아직이면 true */
async function followYoutube(rows: Row[]): Promise<boolean> {
  if (!rows.length) return false
  const token = await youtubeToken()
  if (!token) return true
  let wait = false
  for (const r of rows) {
    const p = await processed(token, r.buffer_id)
    if (typeof p === 'object') await mark(r.id, '실패', { error: p.bad })
    else if (p === 'done' || Date.now() - Date.parse(r.updated_at) > 30 * 60_000) {
      try { const image = await coverOf(r.review_id); if (image) await setCover(token, r.buffer_id, image) } catch (e) { console.error('유튜브 커버를 넣지 못함', r.id, e instanceof YoutubeError ? e.message : 'error') }
      await mark(r.id, '올림', { url: shortUrl(r.buffer_id) })
    } else wait = true
  }
  return wait
}

// ── Buffer
interface BufferPost { id: string; status: string; externalLink?: string | null; error?: { message?: string } | null }
/** maybe: 답을 못 받아 올라갔는지 알 수 없을 때 */
class Unsure extends Error {}
const key = () => rpc<string | null>('buffer_key_get')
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
interface Links { k: string | null; org: string; list: Channel[] }
async function channels(): Promise<Links> {
  const [k, direct] = await Promise.all([key(), youtubeChannel()])
  const buffer = k ? await bufferChannels(k, direct ? SERVICES.filter(s => s !== 'youtube') : SERVICES) : { org: '', list: [] }
  return { k, org: buffer.org, list: SERVICES.flatMap(s => (s === 'youtube' && direct ? [direct] : buffer.list.filter(c => c.service === s))) }
}
async function bufferChannels(k: string, want: Service[], news = false): Promise<{ org: string; list: Channel[] }> {
  const a = await gql<{ account: { organizations: { id: string }[] } }>(k, '{ account { organizations { id } } }')
  if (news && a.account.organizations.length > 1) throw new UserError('배포할 Buffer 조직을 하나만 연결해 주세요.')
  const org = a.account.organizations[0]?.id
  if (!org) throw new UserError('Buffer 에 조직이 없습니다.')
  const c = await gql<{ channels: { id: string; name: string; displayName?: string; service: string; isDisconnected: boolean; isLocked: boolean }[] }>(k, 'query ($input: ChannelsInput!) { channels(input: $input) { id name displayName service isDisconnected isLocked } }', { input: { organizationId: org } })
  const list: Channel[] = want.flatMap(s => {
    const matches = c.channels.filter(x => x.service === s && (!news || s !== 'tiktok' || /^@?theweekly_magazine$/i.test(x.name)))
    if (news && matches.length > 1) throw new UserError('연결된 계정이 여럿입니다. 배포할 계정을 확인해 주세요.')
    return matches.slice(0, 1).map(x => ({
      service: s, id: x.id, name: news && s === 'tiktok' ? x.name : x.displayName || x.name,
      problem: x.isDisconnected || x.isLocked ? 'Buffer 에서 다시 연결해 주세요.' : undefined,
    }))
  })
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
/** 커버는 영상 맨 앞에 들어 있어 첫 장면을 표지로 쓴다. AI 목소리라 AI 표시를 켠다 */
function input(s: Service, channelId: string, at: string | undefined, asset: string, text: string, title: string) {
  const metadata = {
    instagram: { instagram: { type: 'reel', shouldShareToFeed: true, isAiGenerated: true } },
    youtube: { youtube: { type: 'short', title, categoryId: TRAVEL, privacy: 'public', madeForKids: false, isAiGenerated: true } },
    tiktok: { tiktok: { isAiGenerated: true } },
  }[s]
  return { channelId, text, schedulingType: 'automatic', ...(at ? { mode: 'customScheduled', dueAt: at } : { mode: 'shareNow' }), assets: [{ video: { id: asset, ...(s === 'youtube' ? {} : { metadata: { thumbnailOffset: 0 } }) } }], metadata }
}
/** 피드: 사진과 영상 장을 순서대로 한 게시물로 */
const feedInput = (channelId: string, at: string | undefined, assets: { id: string; clip: boolean }[], text: string) =>
  ({ channelId, text, schedulingType: 'automatic', ...(at ? { mode: 'customScheduled', dueAt: at } : { mode: 'shareNow' }), assets: assets.map(({ id, clip }) => (clip ? { video: { id } } : { image: { id } })), metadata: { instagram: { type: 'post', shouldShareToFeed: true } } })
const mark = (id: string, status: string, more: { buffer?: string; url?: string | null; error?: string } = {}) =>
  rpc('reel_publish_mark', { p_post: id, p_status: status, p_buffer: more.buffer ?? null, p_url: more.url ?? null, p_error: more.error ?? null })

/** 맡긴 것의 결과를 받아 적는다. 아직이면 true */
interface Row { id: string; review_id: string; via: string; buffer_id: string; updated_at: string }
async function follow(all: Row[]): Promise<boolean> {
  const rows = all.filter(r => r.via === 'buffer'), k = rows.length ? await key() : null
  // 한쪽 답이 막혀도 다른 쪽은 이어서 적는다
  const later = await followYoutube(all.filter(r => r.via === 'youtube')).catch(e => { console.error('유튜브 결과를 받지 못함', e instanceof YoutubeError ? e.message : 'error'); return true })
  if (!rows.length || !k) return later || rows.length > 0
  const q = rows.map((_, i) => `$i${i}: PostInput!`).join(', '), f = rows.map((_, i) => `p${i}: post(input: $i${i}) { id status externalLink error { message } }`).join(' ')
  const d = await gql<Record<string, BufferPost | null>>(k, `query (${q}) { ${f} }`, Object.fromEntries(rows.map((r, i) => [`i${i}`, { id: r.buffer_id }])))
  let wait = later
  for (const [i, r] of rows.entries()) {
    const p = d[`p${i}`]
    if (p?.status === 'sent' && p.externalLink) await mark(r.id, '올림', { url: p.externalLink })
    // 주소는 조금 늦게 나오기도 한다. 10분이 지나도 없으면 주소 없이 적는다
    else if (p?.status === 'sent' && Date.now() - Date.parse(r.updated_at) > 10 * 60_000) await mark(r.id, '올림')
    else if (p?.status === 'error') await mark(r.id, '실패', { error: p.error?.message || '채널이 게시물을 받지 않았습니다.' })
    else wait = true
  }
  return wait
}

interface Begun { posts: Record<Service, string>; kind: '릴스' | '피드'; files: { drive: string; name: string; mime?: string }[]; title: string }
async function send({ k, org, list }: Links, begun: Begun, caption: string, title: string, news = false) {
  const mine = (c: Channel) => begun.posts[c.service], fail = async (cs: Channel[], e: unknown) => { for (const c of cs) await mark(mine(c), '실패', { error: said(e) }) }
  const feed = begun.kind === '피드', files: Source[] = []
  const beginSend = (id: string) => news ? rpc('news_dispatch_send', { p_post: id }) : mark(id, '올리는 중')
  try {
    const token = await driveToken()
    for (const x of begun.files) {
      const at = `files/${encodeURIComponent(x.drive)}`, r = await drive(token, `${at}?fields=size&supportsAllDrives=true`)
      const size = r.ok ? Number((await r.json()).size) : 0
      if (!size) throw new UserError(`드라이브에서 원본을 찾지 못했습니다 (${r.status}).`)
      const clip = feed && x.mime === 'video/mp4'
      if (size > (clip ? CLIP_MAX : feed ? IMAGE_MAX : PUBLISH_MAX)) throw new UserError(clip ? `${x.name}: 영상이 40MB를 넘어 올릴 수 없습니다.` : feed ? `${x.name}: 사진이 8MB를 넘어 올릴 수 없습니다.` : '영상이 300MB를 넘어 올릴 수 없습니다.')
      files.push(rangeSource(size, range => drive(token, `${at}?alt=media&supportsAllDrives=true`, { Range: range })))
    }
  } catch (e) { await fail(list, e); return }
  // 유튜브와 Buffer 는 서로 기다리지 않는다: 한쪽이 안 되어도 다른 쪽은 올라간다
  await Promise.all([toYoutube(list.filter(c => c.direct)), toBuffer(list.filter(c => !c.direct))])
  for (let n = 0; n < 6; n++) {
    await new Promise(r => setTimeout(r, 12_000))
    try { if (!await follow(await pending(list.map(mine)))) { await firstComment(); return } } catch { return } // 남은 것은 화면을 열 때 refresh 가 이어서 적는다
  }

  async function toYoutube(cs: Channel[]) {
    for (const c of cs) {
      const id = mine(c)
      let uploaded = false
      try {
        const token = await youtubeToken()
        if (!token) throw new YoutubeError('유튜브가 연결되지 않았습니다.')
        // begin(마지막 조각)부터는 답을 못 받아도 올라갔을 수 있다
        const video = await uploadShort(token, files[0], { title, description: bodyFor('youtube', caption) }, () => beginSend(id))
        uploaded = true
        await mark(id, '올리는 중', { buffer: video, url: shortUrl(video) })
      } catch (e) { await unsure(c, id, e, e instanceof YoutubeUnsure || (news && uploaded)) }
    }
  }
  async function toBuffer(cs: Channel[]) {
    if (!cs.length || !k) return
    const assets: { id: string; clip: boolean }[] = []
    try { for (const [i, file] of files.entries()) assets.push({ id: await toBufferStore(k, org, begun.files[i].name, file), clip: begun.files[i].mime === 'video/mp4' }) } catch (e) { await fail(cs, e); return }
    for (const c of cs) {
      const id = mine(c)
      let uncertain = false
      try {
        await beginSend(id)
        uncertain = news
        const d = await gql<{ createPost: { __typename: string; message?: string; post?: BufferPost } }>(k, 'mutation ($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id status } } ... on MutationError { message } } }', { input: feed ? feedInput(c.id, c.at, assets, bodyFor(c.service, caption)) : input(c.service, c.id, c.at, assets[0].id, bodyFor(c.service, caption), title) })
        if (!d.createPost.post) {
          if (d.createPost.__typename === 'MutationError') uncertain = false
          throw new UserError(d.createPost.message?.slice(0, 300) || `${SERVICE_NAME[c.service]}에 올리지 못했습니다.`)
        }
        await mark(id, c.at ? '예약' : '올리는 중', { buffer: d.createPost.post.id })
      } catch (e) { await unsure(c, id, e, uncertain || !(e instanceof UserError)) }
    }
  }
  function unsure(c: Channel, id: string, e: unknown, unknown: boolean) {
    return mark(id, unknown ? '확인 필요' : '실패', { error: unknown ? `${SERVICE_NAME[c.service]}에 올라갔는지 알 수 없습니다. 채널에서 확인해 주세요.` : said(e) })
  }
}
async function pending(ids: string[]): Promise<Row[]> {
  const { data } = await sb.from('reel_posts').select('id,review_id,via,buffer_id,updated_at').in('id', ids).eq('status', '올리는 중').not('buffer_id', 'is', null)
  return (data ?? []) as Row[]
}

/** 달 차례가 된 첫 댓글 하나. 댓글이 안 되어도 게시물은 그대로 */
async function firstComment() {
  try {
    const c = await rpc<Claimed | null>('first_comment_claim')
    if (!c) return
    const got = await putFirstComment(c, await rpc<string | null>('comment_secret_get', { p_name: 'INSTAGRAM_ACCESS_TOKEN' }).catch(() => null))
    await rpc('first_comment_done', { p_review: c.review, p_status: got.status, p_comment: got.id ?? null, p_error: got.error ?? null })
  } catch (e) { console.error('first-comment', e instanceof Error ? e.name : 'error') } // '다는 중'에 멈춘 것은 5분 뒤 '확인 필요'
}

/** 올리기 시작. 화면의 단추와 채팅 승인이 같이 쓴다 */
async function publish(x: { review: string; version: number; user: string; caption: string; title: string; services: Service[]; /** 화면이 보여 준 예약 시각. 채팅 승인은 '바로'만 */ later: Partial<Record<Service, string>> }) {
  const wrong = publishProblem(x.caption, x.title, x.services)
  if (wrong) throw new UserError(wrong)
  const links = await channels(), use = links.list.filter(c => x.services.includes(c.service))
  for (const s of x.services) {
    const c = use.find(c => c.service === s)
    if (!c || c.problem) throw new UserError(`${SERVICE_NAME[s]}: ${c?.problem ?? '연결되지 않았습니다.'}`)
  }
  if (use.some(c => (c.at ?? '') !== (x.later[c.service] ?? ''))) throw new UserError('올라가는 날짜가 그사이 바뀌었습니다. 창을 닫고 다시 열어 날짜를 확인해 주세요.')
  const begun = await rpc<Begun>('reel_publish_begin', { p_review: x.review, p_version: x.version, p_user: x.user, p_posts: use.map(c => ({ service: c.service, via: c.direct ? 'youtube' : 'buffer', account: c.name, body: bodyFor(c.service, x.caption), title: c.service === 'youtube' ? x.title : '', at: c.at ?? null })) })
  // 창을 닫아도 끝까지 올린다
  EdgeRuntime.waitUntil(send({ ...links, list: use }, begun, x.caption, x.title))
}

/** 올리는 중인 것의 결과를 받아 적는다 */
async function refresh(review: string) {
  const { data } = await sb.from('reel_posts').select('id,review_id,via,buffer_id,status,updated_at').eq('review_id', review).or(`status.in.("준비","올리는 중"),and(status.eq.예약,due_at.lte.${new Date().toISOString()})`)
  const rows = (data ?? []) as (Omit<Row, 'buffer_id'> & { buffer_id: string | null; status: string })[], old = (r: { updated_at: string }) => Date.now() - Date.parse(r.updated_at) > 8 * 60_000
  for (const r of rows.filter(r => !r.buffer_id && old(r))) await mark(r.id, r.status === '준비' ? '실패' : '확인 필요', { error: r.status === '준비' ? '파일을 옮기다 멈췄습니다. 다시 올려 주세요.' : '올라갔는지 알 수 없습니다. 채널에서 확인해 주세요.' })
  const sent = rows.filter((r): r is typeof r & { buffer_id: string } => !!r.buffer_id)
  await follow(sent.filter(r => r.status !== '예약'))
  // 예약은 그사이 Buffer 에서 지웠을 수 있어 하나씩 묻는다
  for (const r of sent.filter(r => r.status === '예약')) {
    try { await follow([r]) } catch (e) {
      if (!(e instanceof UserError) || !/not.?found/i.test(e.message)) throw e
      await mark(r.id, '실패', { error: '예약한 게시물이 Buffer 에서 지워졌습니다.' })
    }
  }
}

/** 채팅에서 승인한 것. 번호는 DB(private.reel_order)만 만들고 한 번만 시작된다 */
async function order(id: string) {
  const got = await rpc<{ review?: string; order?: { review_id: string; version: number; services: Service[]; caption: string; title: string; approved_by: string } } | null>('reel_order_claim', { p_id: id })
  if (got?.review) return refresh(got.review)
  if (!got?.order) throw new UserError('승인 기록을 찾지 못했습니다.')
  const o = got.order
  try { await publish({ review: o.review_id, version: o.version, user: o.approved_by, caption: o.caption, title: o.title, services: o.services, later: {} }) }
  catch (e) { await rpc('reel_order_fail', { p_id: id, p_error: e instanceof Unsure ? e.message : said(e) }); throw e }
}

/** 시각이 된 승인 자리 하나. 오늘 한도를 다 쓴 채널은 다른 날로 미루지 않고 빼고 올린 뒤 적어 둔다 */
async function due() {
  const { data: open } = await sb.from('auto_slots').select('review_id').eq('status', '올리는 중').not('review_id', 'is', null)
  for (const o of open ?? []) await refresh(o.review_id).catch(() => {})
  await firstComment()
  const [s] = await rpc<{ id: string; review_id: string; caption: string; yt_title: string; services: Service[]; approved_by: string }[]>('auto_slots_due')
  if (!s) return
  try {
    const { data: r } = await sb.from('content_reviews').select('version').eq('id', s.review_id).eq('status', '승인').is('removed_at', null).maybeSingle()
    if (!r) throw new UserError('검수에서 승인이 풀렸거나 지운 콘텐츠입니다.')
    const list = (await channels()).list, can = s.services.filter(v => { const c = list.find(c => c.service === v); return c && !c.problem && !c.at })
    if (!can.length) throw new UserError('오늘 올릴 수 있는 채널이 없습니다. 채널 연결을 확인해 주세요.')
    await publish({ review: s.review_id, version: r.version, user: s.approved_by, caption: s.caption, title: s.yt_title, services: can, later: {} })
    const left = s.services.filter(v => !can.includes(v))
    if (left.length) await rpc('notify', { p_user: s.approved_by, p_kind: '승인', p_title: '일부 채널에는 올리지 못했습니다', p_body: `${left.map(v => SERVICE_NAME[v]).join(', ')}: 연결이나 오늘 한도를 확인해 주세요.`, p_link: `/review?id=${s.review_id}` })
  } catch (e) { await rpc('auto_slot_fail', { p_id: s.id, p_error: e instanceof Unsure ? e.message : said(e) }) }
}

/** 홈페이지를 확인한 기사만. 게시글과 계정은 요청자가 아닌 승인 기록과 서버에서 결정한다. */
async function newsDue() {
  type Job = { claim: string; service: Service; caption: string; title: string }
  const { job, pending } = await rpc<{ job: Job | null; pending: string[] }>('news_dispatch_take')
  if (pending.length) EdgeRuntime.waitUntil(Promise.allSettled(pending.map(refresh)))
  if (!job) return
  const { service, claim, caption, title } = job
  try {
    const wrong = publishProblem(caption, title, [service])
    if (wrong) throw new UserError(wrong)
    if (bodyFor(service, caption) !== caption) throw new UserError('검수한 본문과 채널의 최종 문안이 다릅니다.')
    const direct = service === 'youtube' ? await youtubeChannel() : null
    const k = direct ? null : await key()
    const links = k ? await bufferChannels(k, [service], true) : { org: '', list: direct ? [direct] : [] }
    const channel = links.list[0]
    if (!channel || channel.problem) throw new UserError(channel?.problem ?? '등록된 배포 계정을 확인해 주세요.')
    if (channel.at) throw new UserError('오늘 한도를 넘었습니다. 가능한 날 다시 시도해 주세요.')
    const begun = await rpc<Begun>('news_dispatch_begin', { p_claim: claim, p_account: channel.name, p_via: channel.direct ? 'youtube' : 'buffer' })
    EdgeRuntime.waitUntil(send({ ...links, k }, begun, caption, title, true))
  } catch (e) {
    // 이미 작업이 만들어졌다면 DB가 이 요청을 무시한다. 그 뒤의 결과는 reel_posts 에서만 읽는다.
    await rpc('news_dispatch_fail', { p_claim: claim, p_error: e instanceof Unsure ? e.message : said(e) })
  }
}

/** 관리자가 유튜브 채널을 연결 */
async function connect(code: string): Promise<Channel | null> {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...await googleApp(), code, redirect_uri: 'postmessage', grant_type: 'authorization_code' }) })
  const b = await r.json().catch(() => ({})) as { refresh_token?: string; scope?: string; error?: string }
  if (!r.ok) throw new UserError(`유튜브를 연결하지 못했습니다 (${b.error ?? r.status}). 다시 눌러 주세요.`)
  if (!b.scope?.split(' ').includes(YOUTUBE_SCOPE)) throw new UserError('동영상 올리기를 허용하지 않았습니다. 다시 눌러 모두 허용해 주세요.')
  if (!b.refresh_token) throw new UserError('구글이 계속 쓸 권한을 주지 않았습니다. 다시 눌러 주세요.')
  await rpc('youtube_token_set', { p_value: b.refresh_token })
  return youtubeChannel()
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string; code?: string; version?: number; caption?: string; title?: string; services?: string[]; later?: Partial<Record<Service, string>> }
  // 채팅 승인: 로그인 대신 DB 가 방금 만든 한 번짜리 번호로 확인한다
  if (b.action === 'order') {
    if (!UUID.test(b.id ?? '')) return json({ error: '요청 형식을 확인해 주세요.' }, 400)
    try { await order(b.id!); return json({ ok: true }) } catch (e) { return json({ error: said(e) }, 400) }
  }
  // 사내 검수 전용. 기존 주간 작업과 분리하고 뉴스룸 전송은 기본 차단한다.
  if (b.action === 'news-due' && Deno.env.get('WKLY_NEWS_DISPATCH_ENABLED') !== 'true') {
    return json({ error: '취재 데스크는 사내 검수 전용입니다.' }, 403)
  }
  if (b.action === 'due' || b.action === 'news-due') {
    const want = await rpc<string | null>('comment_secret_get', { p_name: 'GDRIVE_SYNC_KEY' }).catch(() => null)
    if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
    try { await (b.action === 'news-due' ? newsDue() : due()); return json({ ok: true }) } catch (e) { return json({ error: said(e) }, 400) }
  }
  const authorization = req.headers.get('Authorization') ?? ''
  const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user } } = await caller.auth.getUser(authorization.replace(/^Bearer /, ''))
  const { data: member } = user ? await caller.rpc('is_active_member') : { data: false }
  if (!user || member !== true) return json({ error: '로그인이 필요합니다.' }, 401)
  try {
    if (b.action === 'check') return json({ channels: (await channels()).list })
    if (b.action === 'connect') {
      if ((await caller.rpc('is_admin')).data !== true) return json({ error: '관리자만 연결할 수 있습니다.' }, 403)
      if (!b.code) return json({ error: '구글 로그인을 마치지 못했습니다.' }, 400)
      return json({ channel: await connect(b.code) })
    }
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

    if (b.action === 'refresh') { await refresh(b.id!); await firstComment(); return json({ ok: true }) }

    if (b.action === 'publish') {
      await publish({ review: b.id!, version: b.version ?? 0, user: user.id, caption: String(b.caption ?? '').slice(0, 5000), title: String(b.title ?? '').trim(), services: SERVICES.filter(s => b.services?.includes(s)), later: b.later ?? {} })
      return json({ ok: true })
    }
    return json({ error: '요청 형식을 확인해 주세요.' }, 400)
  } catch (e) { return json({ error: e instanceof Unsure ? 'Buffer 에서 답이 오지 않았습니다. 잠시 뒤 다시 해 주세요.' : said(e) }, 400) }
})

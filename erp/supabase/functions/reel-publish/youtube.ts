// 유튜브 직접 올리기 (2026-12-24 대표 '유튜브 무료로 업데이트할 수 있는 다른 도구 찾아봐') — YouTube Data API v3 · 무료 · 프로젝트마다 하루 100편
//  권한은 올리기(youtube.upload)와 채널 이름 읽기(youtube.readonly)뿐이라 이 연결로는 영상을 지우거나 고칠 수 없다
//  커버: 쇼츠는 처리가 끝난 뒤(processingStatus succeeded)에 넣어야 적용된다 (developers.google.com/youtube/v3/docs/thumbnails/set)
import { PART, type Source } from './transfer.ts'

const API = 'https://www.googleapis.com/youtube/v3', UPLOAD = 'https://www.googleapis.com/upload/youtube/v3'
export const TRAVEL = '19' // 분류: 여행 및 이벤트
export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.upload'

export class YoutubeError extends Error {
  reason: string
  constructor(message: string, reason = '') { super(message); this.reason = reason }
}
/** 답을 못 받아 올라갔는지 알 수 없을 때 */
export class YoutubeUnsure extends Error {}
type Fetch = typeof fetch
type Fault = { error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } }

const SAID: [RegExp, string][] = [
  [/accessNotConfigured|SERVICE_DISABLED/, '구글 클라우드에서 YouTube Data API를 켜야 합니다.'],
  [/quotaExceeded|rateLimitExceeded|RATE_LIMIT/, '오늘 유튜브에 올릴 수 있는 양을 다 썼습니다. 내일 다시 올려 주세요.'],
  [/uploadLimitExceeded/, '유튜브 채널의 하루 업로드 한도를 넘었습니다. 내일 다시 올려 주세요.'],
  [/youtubeSignupRequired/, '연결한 구글 계정에 유튜브 채널이 없습니다. 더위클리 채널로 다시 연결해 주세요.'],
  [/insufficientPermissions|SCOPE_INSUFFICIENT|authError/, '유튜브 권한이 모자랍니다. 다시 연결하면서 모두 허용해 주세요.'],
]
async function fault(r: Response): Promise<YoutubeError> {
  const e = ((await r.json().catch(() => ({}))) as Fault).error
  const reason = [...(e?.errors ?? []), ...(e?.details ?? [])].map(x => x.reason ?? '').filter(Boolean).join(' ')
  return new YoutubeError(SAID.find(([k]) => k.test(reason))?.[1] ?? `유튜브 오류 ${r.status}: ${(e?.message ?? '').replace(/<[^>]+>/g, '').slice(0, 200)}`, reason)
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
export const apiOff = (e: unknown) => e instanceof YoutubeError && /accessNotConfigured|SERVICE_DISABLED/.test(e.reason)

/** 연결한 채널 이름 */
export async function myChannel(token: string, f: Fetch = fetch): Promise<{ id: string; name: string }> {
  const r = await f(`${API}/channels?part=snippet&mine=true`, { headers: auth(token), signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw await fault(r)
  const c = ((await r.json()).items ?? [])[0] as { id: string; snippet: { title: string } } | undefined
  if (!c) throw new YoutubeError('연결한 구글 계정에 유튜브 채널이 없습니다. 더위클리 채널로 다시 연결해 주세요.', 'youtubeSignupRequired')
  return { id: c.id, name: c.snippet.title }
}

/** 이어 올리기 방식 · 조각씩. 끊기면 유튜브가 받은 데까지 물어보고 남은 것만 보내므로 같은 영상이 두 번 생기지 않는다. 돌려주는 값은 영상 번호
 *  begin 은 마지막 조각을 보내기 바로 앞에 부른다: 그 전에 멈추면 영상이 생기지 않은 것이라 다시 올려도 된다 */
export async function uploadShort(token: string, file: Source, text: { title: string; description: string }, begin: () => Promise<unknown>, f: Fetch = fetch, step = PART): Promise<string> {
  const open = await f(`${UPLOAD}/videos?uploadType=resumable&part=snippet,status`, {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { ...auth(token), 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(file.size) },
    body: JSON.stringify({
      snippet: { ...text, categoryId: TRAVEL, defaultLanguage: 'ko', defaultAudioLanguage: 'ko' },
      // AI 목소리라 합성 표시를 켠다
      status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true, embeddable: true },
    }),
  })
  if (!open.ok) throw await fault(open)
  const to = open.headers.get('location')
  if (!to) throw new YoutubeError('유튜브가 올릴 자리를 주지 않았습니다.')
  /** last: 마지막 조각을 보냈다 · known: 어디까지 받았는지 안다 */
  let from = 0, known = true, last = false, fails = 0
  while (fails < 4) {
    let r: Response | null = null
    const end = Math.min(from + step, file.size), body = known ? await file.part(from, end) : null
    if (body && end === file.size && !last) { await begin(); last = true }
    try {
      r = await f(to, { method: 'PUT', headers: { ...auth(token), ...(body ? { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${from}-${end - 1}/${file.size}` } : { 'Content-Range': `bytes */${file.size}` }) }, body, signal: AbortSignal.timeout(body ? 90_000 : 20_000) })
    } catch { /* 아래에서 어디까지 갔는지 묻는다 */ }
    if (r?.ok) {
      const id = ((await r.json().catch(() => ({}))) as { id?: string }).id
      if (id) return id
      known = false
      break
    }
    if (r?.status === 308) {
      const at = Number(/-(\d+)$/.exec(r.headers.get('range') ?? '')?.[1] ?? -1) + 1
      await r.body?.cancel()
      if (at > from) fails = 0
      else fails++
      from = at; known = true
      continue
    }
    if (r && r.status < 500) throw await fault(r)
    fails++; known = false
  }
  // 받다가 멈춘 것이 확실하거나 마지막 조각을 보내지 않았으면 영상이 생기지 않았다
  if (known || !last) throw new YoutubeError('유튜브로 보내다 끊겼습니다. 다시 올려 주세요.')
  throw new YoutubeUnsure('유튜브에서 답이 오지 않았습니다.')
}

export type Processed = 'wait' | 'done' | { bad: string }
export async function processed(token: string, id: string, f: Fetch = fetch): Promise<Processed> {
  const r = await f(`${API}/videos?part=status,processingDetails&id=${encodeURIComponent(id)}`, { headers: auth(token), signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw await fault(r)
  const v = ((await r.json()).items ?? [])[0] as { status?: { uploadStatus?: string; rejectionReason?: string; failureReason?: string }; processingDetails?: { processingStatus?: string } } | undefined
  if (!v) return 'wait' // 막 올린 영상은 잠깐 안 보이기도 한다
  const s = v.status?.uploadStatus, p = v.processingDetails?.processingStatus
  if (s === 'rejected' || s === 'failed' || s === 'deleted' || p === 'failed' || p === 'terminated') {
    const why = v.status?.rejectionReason ?? v.status?.failureReason
    return { bad: `유튜브가 영상을 받지 않았습니다${why ? ` (${why})` : ''}. YouTube Studio에서 확인해 주세요.` }
  }
  return s === 'processed' && (!p || p === 'succeeded') ? 'done' : 'wait'
}

export async function setCover(token: string, id: string, image: Blob, f: Fetch = fetch): Promise<void> {
  const r = await f(`${UPLOAD}/thumbnails/set?videoId=${encodeURIComponent(id)}&uploadType=media`, { method: 'POST', headers: { ...auth(token), 'Content-Type': image.type === 'image/png' ? 'image/png' : 'image/jpeg' }, body: image, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw await fault(r)
  await r.body?.cancel()
}
export const shortUrl = (id: string) => `https://www.youtube.com/shorts/${id}`

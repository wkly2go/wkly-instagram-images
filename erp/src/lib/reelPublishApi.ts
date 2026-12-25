// '배포하기' 통신 (DB 20261224070000_reel_publish · 서버 함수 reel-publish)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { bodyFor, busyPost, draftPost, laterSlots, SERVICES, type Channel, type PublishLinks, type ReelPost, type Service } from './reelPublish'

export interface ReelPublishApi {
  /** 완성된 릴스를 검수 항목으로 (이미 있으면 그 항목) — 번호를 돌려줌 */
  reelToReview(jobId: string): Promise<string>
  /** 무엇이 연결돼 있는지 (buffer 는 인스타그램 · 틱톡) */
  publishReady(): Promise<PublishLinks>
  /** 관리자만 · 금고에만 저장 */
  savePublishKey(value: string): Promise<void>
  /** 관리자만 · 구글 로그인 창에서 받은 1회용 코드로 유튜브 채널을 연결 */
  connectYoutube(code: string): Promise<Channel | null>
  publishChannels(): Promise<Channel[]>
  reelPosts(reviewId: string): Promise<ReelPost[]>
  /** 올리는 중인 것의 결과를 받아 적기 */
  refreshPosts(reviewId: string): Promise<void>
  /** 유튜브 제목 초안 */
  reelTitle(reviewId: string, title: string): Promise<string>
  publishReel(reviewId: string, version: number, input: { caption: string; title: string; services: Service[]; /** 확인 창에 보여 준 예약 시각 */ later: Partial<Record<Service, string>> }): Promise<void>
}

export function createSupabaseReelPublishApi(sb: SupabaseClient): ReelPublishApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  const call = async <T>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.functions.invoke('reel-publish', { body })
    if (!error) return data as T
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '연결하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  return {
    async reelToReview(id) { return (await call<{ id: string }>({ action: 'open', id })).id },
    async publishReady() { const r = await sb.rpc('publish_ready'); fail(r.error); const d = r.data as PublishLinks | null; return { buffer: d?.buffer === true, youtube: d?.youtube === true } },
    async savePublishKey(v) { fail((await sb.rpc('buffer_key_set', { p_value: v })).error) },
    async connectYoutube(code) { return (await call<{ channel: Channel | null }>({ action: 'connect', code })).channel },
    async publishChannels() { return (await call<{ channels: Channel[] }>({ action: 'check' })).channels },
    async reelPosts(id) {
      const r = await sb.from('reel_posts').select('id,review_id,version,service,account,status,url,error,due_at,created_at').eq('review_id', id).order('created_at')
      fail(r.error)
      return (r.data ?? []) as ReelPost[]
    },
    async refreshPosts(id) { await call({ action: 'refresh', id }) },
    async reelTitle(id, title) {
      const r = await sb.from('content_reviews').select('job:video_edit_jobs(plan)').eq('id', id).maybeSingle()
      return draftPost((r.data as unknown as { job: { plan: Parameters<typeof draftPost>[0] } | null } | null)?.job?.plan, title).title
    },
    async publishReel(id, version, x) { await call({ action: 'publish', id, version, ...x }) },
  }
}

/** 체험 모드 — 아무 데도 올리지 않고 화면만 움직인다 */
export function createDemoReelPublishApi(open: (jobId: string) => Promise<string>, done: (reviewId: string, url: string) => Promise<void>): ReelPublishApi {
  const ready: PublishLinks = { buffer: true, youtube: true }
  const posts: ReelPost[] = []
  const names: Record<Service, string> = { instagram: '[예시] 인스타그램 계정', youtube: '[예시] 유튜브 채널', tiktok: '[예시] 틱톡 계정' }
  return {
    reelToReview: open,
    async publishReady() { return { ...ready } },
    async savePublishKey(v) { ready.buffer = !!v.trim() },
    async connectYoutube() { ready.youtube = true; return { service: 'youtube', id: 'youtube', name: names.youtube, direct: true } },
    async publishChannels() { return SERVICES.map(service => ({ service, id: service, name: names[service], ...(service === 'youtube' ? (ready.youtube ? { direct: true } : { at: laterSlots(new Date())[0] }) : {}) })) },
    async reelPosts(id) { return structuredClone(posts.filter(p => p.review_id === id)) },
    async refreshPosts(id) {
      const mine = posts.filter(p => p.review_id === id && busyPost(p))
      const next = mine[0]
      if (next) Object.assign(next, { status: '올림', url: 'https://example.com/' })
      if (mine.length === 1) await done(id, 'https://example.com/')
    },
    async reelTitle(_id, title) { return title },
    async publishReel(id, version, x) {
      for (const s of x.services) { bodyFor(s, x.caption); posts.push({ id: `${id}-${s}-${posts.length}`, review_id: id, version, service: s, account: names[s], status: x.later[s] ? '예약' : '올리는 중', due_at: x.later[s] ?? null, url: null, error: null, created_at: new Date().toISOString() }) }
    },
  }
}

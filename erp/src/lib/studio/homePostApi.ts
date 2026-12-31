// 홈페이지에 저절로 올리기 통신 (DB 20261227120000_home_posts)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import { itemAt } from './itemPlan.ts'
import type { HomeBoard, HomeRow, HomeStatus } from './homePost.ts'

export interface HomePost { id: string; review_id: string; key: string; source: HomeRow['source']; source_id: string | null; board: HomeBoard; category: string; title: string; status: HomeStatus; publish_at: string; approved_at: string; url: string | null; posted_at: string | null; error: string | null }
export interface HomeRunner { seen_at: string; version: string | null }
/** 올리는 PC 가 받아 가는 글 하나. photos 는 검수 보관함 경로 */
export interface HomeJob { id: string; board: HomeBoard; category: string; title: string; html: string; photos: string[] }
export interface HomePostApi {
  listHomePosts(): Promise<HomePost[]>
  /** 팝업 아이템만: 아직 안 올린 것 모두와 지난 2주에 올린 것 */
  listItemPosts(): Promise<HomePost[]>
  homeRunner(): Promise<HomeRunner | null>
  /** 검수자만. 승인된 글만 줄을 섬. 새로 넣은 수 */
  addHomePosts(review: string, rows: HomeRow[], at: string | null): Promise<number>
  setHomePost(id: string, act: 'retry' | 'cancel' | 'url', url?: string): Promise<void>
  /** version 이 비면 켜져 있다는 표시만 하고 꺼내지 않음 */
  claimHomePost(version: string): Promise<HomeJob | null>
  doneHomePost(id: string, url: string, image: string | null): Promise<void>
  /** sure = 저장을 누르기 전이라 올라가지 않은 것이 분명함 */
  failHomePost(id: string, error: string, sure: boolean): Promise<void>
}
/** 올리는 PC 가 3분 안에 소식을 보냈고 확장도 있는지 */
export const runnerState = (r: HomeRunner | null, now = Date.now()): 'on' | 'no-ext' | 'off' => (!r || now - Date.parse(r.seen_at) > 180_000 ? 'off' : r.version ? 'on' : 'no-ext')

const COLS = 'id,review_id,key,source,source_id,board,category,title,status,publish_at,approved_at,url,posted_at,error'
export function createSupabaseHomePostApi(sb: SupabaseClient): HomePostApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  return {
    async listHomePosts() { return (ok(await sb.from('home_posts').select(COLS).neq('status', '취소').order('approved_at', { ascending: false }).limit(60)) ?? []) as HomePost[] },
    async listItemPosts() { return (ok(await sb.from('home_posts').select(COLS).eq('source', 'item').neq('status', '취소').or(`posted_at.is.null,posted_at.gt.${new Date(Date.now() - 14 * 86_400_000).toISOString()}`).order('approved_at', { ascending: false }).limit(900)) ?? []) as HomePost[] },
    async homeRunner() { return ok(await sb.from('home_runner').select('seen_at,version').maybeSingle()) as HomeRunner | null },
    async addHomePosts(review, rows, at) { return ok(await sb.rpc('home_post_add', { p_review: review, p_posts: rows, p_at: at })) as number },
    async setHomePost(id, act, url) { ok(await sb.rpc('home_post_set', { p_id: id, p_act: act, p_url: url ?? null })) },
    async claimHomePost(version) { return ok(await sb.rpc('home_post_claim', { p_version: version })) as HomeJob | null },
    async doneHomePost(id, url, image) { ok(await sb.rpc('home_post_done', { p_id: id, p_url: url, p_image: image })) },
    async failHomePost(id, error, sure) { ok(await sb.rpc('home_post_fail', { p_id: id, p_error: error, p_sure: sure })) },
  }
}

/** 체험 모드: 줄만 세우고 실제로 올리지 않음 */
export function createDemoHomePostApi(): HomePostApi {
  const at = () => new Date().toISOString(), rows: HomePost[] = []
  return {
    async listHomePosts() { return structuredClone(rows.filter(r => r.status !== '취소')) },
    async listItemPosts() { return structuredClone(rows.filter(r => r.status !== '취소' && r.source === 'item')) },
    async homeRunner() { return { seen_at: at(), version: '1.0' } },
    async addHomePosts(review, list, when) {
      const fresh = list.filter(x => !rows.some(r => r.review_id === review && r.key === x.key && r.status !== '취소'))
      rows.unshift(...fresh.map(x => ({ id: crypto.randomUUID(), review_id: review, key: x.key, source: x.source, source_id: x.source_id, board: x.board, category: x.category, title: x.title, status: '승인' as const, publish_at: (x.source === 'item' ? itemAt() : when) ?? at(), approved_at: at(), url: null, posted_at: null, error: null })))
      return fresh.length
    },
    async setHomePost(id, act, url) { const r = rows.find(x => x.id === id); if (r) Object.assign(r, act === 'retry' ? { status: '승인', error: null } : act === 'cancel' ? { status: '취소' } : { status: '올림', url, posted_at: at() }) },
    async claimHomePost() { return null },
    async doneHomePost() {},
    async failHomePost() {},
  }
}

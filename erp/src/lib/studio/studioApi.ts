// 콘텐츠 제작실 통신 (DB 20261222170000_content_studio · 광고 만들기와 켜기는 서버 함수 ad-autopilot)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { SpendResult } from '../adAutopilotApi'
import type { ContentAd, ContentAdDraft } from './ads'
import type { StudioItem, StudioPhoto } from './model'

export type StudioRow = Omit<StudioItem, 'created_at' | 'updated_by'>
/** 고치는 동안 서버가 남긴 이전 모양 */
export interface StudioVersion { id: number; title: string; doc: StudioItem['doc']; saved_at: string; saved_by: string | null }
export type StudioSave = Pick<StudioItem, 'id' | 'revision' | 'series' | 'title' | 'week' | 'doc'>
export interface StudioApi {
  studioWeek(week: string): Promise<StudioRow[]>
  /** 지우지 않은 모든 콘텐츠, 최근 것부터 (디자인 가이드가 예전 디자인을 찾을 때) */
  studioAll(): Promise<StudioRow[]>
  studioItem(id: string): Promise<StudioRow | null>
  /** 이 검수 항목을 만든 제작 항목 */
  studioOfReview(review: string): Promise<string | null>
  /** 새 저장 번호를 돌려줌. 그사이 남이 고쳤으면 오류 */
  saveStudio(x: StudioSave): Promise<number>
  removeStudio(id: string): Promise<void>
  /** 이전 버전, 최근 것부터 */
  studioVersions(id: string): Promise<StudioVersion[]>
  /** 검수함에 올린 뒤 이어 두기 */
  linkStudio(id: string, review: string): Promise<void>
  studioPhotos(ids: string[]): Promise<StudioPhoto[]>
  /** 사진함: 제작실에 올린 사진을 최근 것부터 12장씩 */
  studioLibrary(from: number): Promise<StudioPhoto[]>
  /** work = 화면에서 쓰는 줄인 사본 · orig = 드라이브로 갈 원본 */
  addStudioPhoto(item: string, work: Blob, orig: File): Promise<StudioPhoto>
  studioPhotoFile(photo: StudioPhoto): Promise<Blob>
  /** 장 대신 올리는 영상(MP4). 넣은 자리를 돌려줌 */
  addStudioFilm(item: string, file: File): Promise<string>
  studioFilm(path: string): Promise<Blob>
  contentAds(): Promise<ContentAd[]>
  saveContentAd(id: string, review: string, draft: ContentAdDraft): Promise<void>
  requestContentAd(id: string): Promise<void>
  returnContentAd(id: string, note: string): Promise<void>
  removeContentAd(id: string): Promise<void>
  /** 관리자: 메타에 멈춤으로 만들기 */
  createContentAd(id: string): Promise<void>
  /** 대표: 켜기. 처음에는 승인할 금액(confirm)만 돌아오고, 그 총액으로 다시 불러야 켜짐 */
  launchContentAd(id: string, approvedTotal?: number): Promise<SpendResult>
  /** 끄기는 팀원 누구나 바로 */
  pauseContentAd(id: string): Promise<void>
  /** 메타에서 성과 받기 (10분에 한 번) */
  refreshContentAds(): Promise<number>
}

const COLS = 'id,series,title,week,doc,revision,review_id,created_by,updated_at'
const AD_COLS = 'id,review_id,source,goal,landing_url,headline,body,cta,area,gender,age_min,age_max,start_date,end_date,daily_budget,status,note,error,meta_campaign_id,meta_ad_id,stats,stats_at,created_by,updated_at'
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export function createSupabaseStudioApi(sb: SupabaseClient): StudioApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  const call = async (action: string, id?: string, total?: number): Promise<{ updated?: number } & SpendResult> => {
    const { data, error } = await sb.functions.invoke('ad-autopilot', { body: { action, id, approved_total: total } })
    if (error) {
      const j = await (error as { context?: Response }).context?.json().catch(() => null)
      throw new ApiError(j?.error ?? '광고 서버에 닿지 못했습니다. 잠시 뒤 다시 해 주세요.')
    }
    if (data?.error) throw new ApiError(data.error)
    return data
  }
  return {
    async studioWeek(week) { return (ok(await sb.from('studio_items').select(COLS).eq('week', week).is('removed_at', null).order('created_at')) ?? []) as unknown as StudioRow[] },
    async studioAll() { return (ok(await sb.from('studio_items').select(COLS).is('removed_at', null).order('created_at', { ascending: false }).limit(1000)) ?? []) as unknown as StudioRow[] },
    async studioItem(id) { return ok(await sb.from('studio_items').select(COLS).eq('id', id).is('removed_at', null).maybeSingle()) as unknown as StudioRow | null },
    async studioOfReview(review) { return (ok(await sb.from('studio_items').select('id').eq('review_id', review).is('removed_at', null).maybeSingle()) as { id: string } | null)?.id ?? null },
    async saveStudio(x) { return ok(await sb.rpc('studio_item_save', { p_id: x.id, p_revision: x.revision, p_series: x.series, p_title: x.title, p_week: x.week, p_doc: x.doc })) as number },
    async removeStudio(id) { ok(await sb.rpc('studio_item_remove', { p_id: id })) },
    async studioVersions(id) { return (ok(await sb.from('studio_versions').select('id,title,doc,saved_at,saved_by').eq('item_id', id).order('id', { ascending: false }).limit(40)) ?? []) as unknown as StudioVersion[] },
    async linkStudio(id, review) { ok(await sb.rpc('studio_item_sent', { p_id: id, p_review: review })) },
    async studioPhotos(ids) { return ids.length ? (ok(await sb.from('studio_photos').select('id,item_id,name,path').in('id', ids)) ?? []) as StudioPhoto[] : [] },
    async studioLibrary(from) { return (ok(await sb.from('studio_photos').select('id,item_id,name,path').order('created_at', { ascending: false }).order('id').range(from, from + 11)) ?? []) as StudioPhoto[] },
    async addStudioPhoto(item, work, orig) {
      const id = crypto.randomUUID()
      const path = `${item}/${id}.jpg`, first = `${item}/${id}-orig.${EXT[orig.type]}`
      const box = sb.storage.from('studio-photos')
      ok(await box.upload(first, orig, { contentType: orig.type }))
      ok(await box.upload(path, work, { contentType: 'image/jpeg' }))
      ok(await sb.rpc('studio_photo_add', { p_id: id, p_item: item, p_name: orig.name, p_path: path, p_orig: first }))
      return { id, item_id: item, name: orig.name, path }
    },
    async studioPhotoFile(p) { const r = await sb.storage.from('studio-photos').download(p.path); if (!r.data) throw new ApiError(`사진을 불러오지 못했습니다: ${p.name}`); return r.data },
    async addStudioFilm(item, file) {
      const path = `${item}/${crypto.randomUUID()}.mp4`
      ok(await sb.storage.from('studio-photos').upload(path, file, { contentType: 'video/mp4' }))
      return path
    },
    async studioFilm(path) { const r = await sb.storage.from('studio-photos').download(path); if (!r.data) throw new ApiError('넣어 둔 영상을 불러오지 못했습니다.'); return r.data },
    async contentAds() { return (ok(await sb.from('content_ads').select(AD_COLS).neq('status', '내림').order('updated_at', { ascending: false }).limit(200)) ?? []) as unknown as ContentAd[] },
    async saveContentAd(id, review, draft) { ok(await sb.rpc('content_ad_save', { p_id: id, p_review: review, p: draft })) },
    async requestContentAd(id) { ok(await sb.rpc('content_ad_request', { p_id: id })) },
    async returnContentAd(id, note) { ok(await sb.rpc('content_ad_return', { p_id: id, p_note: note })) },
    async removeContentAd(id) { ok(await sb.rpc('content_ad_remove', { p_id: id })) },
    async createContentAd(id) { await call('content_create', id) },
    async launchContentAd(id, total) { return call('content_launch', id, total) },
    async pauseContentAd(id) { await call('content_pause', id) },
    async refreshContentAds() { return (await call('content_stats')).updated ?? 0 },
  }
}

const NAMES: Record<keyof StudioApi, 1> = {
  studioWeek: 1, studioAll: 1, studioItem: 1, studioOfReview: 1, saveStudio: 1, removeStudio: 1, studioVersions: 1, linkStudio: 1, studioPhotos: 1, studioLibrary: 1, addStudioPhoto: 1, studioPhotoFile: 1, addStudioFilm: 1, studioFilm: 1,
  contentAds: 1, saveContentAd: 1, requestContentAd: 1, returnContentAd: 1, removeContentAd: 1, createContentAd: 1, launchContentAd: 1, pauseContentAd: 1, refreshContentAds: 1,
}
/** 체험 모드. 예시와 디자인 자료(studioDemo.ts)가 첫 화면 묶음에 들지 않게 처음 쓸 때 불러옴 */
export function createDemoStudioApi(me: () => { id: string; role: string }): StudioApi {
  let made: Promise<StudioApi> | null = null
  const get = () => made ??= import('./studioDemo').then(m => m.createStudioDemo(me))
  return Object.fromEntries(Object.keys(NAMES).map(k => [k, async (...a: unknown[]) => ((await get())[k as keyof StudioApi] as (...x: unknown[]) => unknown)(...a)])) as unknown as StudioApi
}

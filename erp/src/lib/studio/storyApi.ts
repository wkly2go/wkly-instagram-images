// 팝업 기사 통신 (DB 20261228160000_popup_stories)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError, type Api } from '../api'
import type { PopupPhoto } from './popupApi'
import type { StoryDoc, StoryPhoto } from './story'
import { putTrash } from './trashApi'

export interface StoryRow {
  id: string; doc: StoryDoc; publish_on: string | null; revision: number
  home_review_id: string | null; /** 배포로 보낸 그때의 글 */ home_doc: StoryDoc | null; updated_at: string
}
export type StoryHead = Pick<StoryRow, 'id' | 'publish_on' | 'home_review_id' | 'updated_at'> & { title: string; series: string; region: string }
/** 아직 어느 홈페이지 글과도 이어지지 않은 게시물 */
export interface ChannelOpen { review_id: string; title: string; kind: string; posted_at: string; urls: Partial<Record<'instagram' | 'youtube' | 'tiktok', string>> }
export interface HowTo { id: string; title: string; review_id: string | null }
export interface StoryApi {
  listStories(): Promise<StoryHead[]>
  story(id: string): Promise<StoryRow | null>
  storyOfReview(review: string): Promise<StoryRow | null>
  /** 새 저장 번호를 돌려줌. 처음은 revision 0. 그사이 남이 고쳤으면 오류 */
  saveStory(id: string, revision: number, publishOn: string | null, doc: StoryDoc): Promise<number>
  linkStoryHome(id: string, review: string, doc: StoryDoc): Promise<void>
  removeStory(id: string): Promise<void>
  /** 한 팝업에 올려 둔 사진 모두 */
  photosOfPopup(popup: string): Promise<PopupPhoto[]>
  /** 하우투 캐러셀 (글감으로 씀) */
  howtoList(): Promise<HowTo[]>
  channelOpen(): Promise<ChannelOpen[]>
  /** 게시물을 홈페이지 글에 잇기. 10분 안에 그 글에 단추가 보임 */
  linkChannel(review: string, url: string): Promise<void>
}
const COLS = 'id,doc,publish_on,revision,home_review_id,home_doc,updated_at'

/** 고른 사진의 파일. 자리마다 한 장이라 같은 사진이 두 번 나올 수 있음 */
export async function storyBlobs(api: Pick<Api, 'popupPhotos' | 'popupPhotoFile' | 'studioPhotos' | 'studioPhotoFile'>, photos: StoryPhoto[]): Promise<Blob[]> {
  const ids = (from: StoryPhoto['from']) => [...new Set(photos.filter(p => p.from === from).map(p => p.id))]
  const [popup, studio] = await Promise.all([api.popupPhotos(ids('popup')), api.studioPhotos(ids('studio'))])
  return Promise.all(photos.map(p => {
    const a = p.from === 'popup' ? popup.find(x => x.id === p.id) : undefined, b = p.from === 'studio' ? studio.find(x => x.id === p.id) : undefined
    if (a) return api.popupPhotoFile(a)
    if (b) return api.studioPhotoFile(b)
    throw new ApiError('기사에 넣은 사진을 찾지 못했습니다. 사진을 다시 골라 주세요.')
  }))
}

export function createSupabaseStoryApi(sb: SupabaseClient): StoryApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  return {
    async listStories() { return (ok(await sb.from('popup_stories').select('id,publish_on,home_review_id,updated_at,title:doc->>title,series:doc->>series,region:doc->>region').is('removed_at', null).order('updated_at', { ascending: false }).limit(200)) ?? []) as unknown as StoryHead[] },
    async story(id) { return ok(await sb.from('popup_stories').select(COLS).eq('id', id).is('removed_at', null).maybeSingle()) as unknown as StoryRow | null },
    async storyOfReview(id) { return ok(await sb.from('popup_stories').select(COLS).eq('home_review_id', id).is('removed_at', null).maybeSingle()) as unknown as StoryRow | null },
    async saveStory(id, revision, publishOn, doc) { return ok(await sb.rpc('popup_story_save', { p_id: id, p_revision: revision, p_publish_on: publishOn, p_doc: doc })) as number },
    async linkStoryHome(id, review, doc) { ok(await sb.rpc('popup_story_sent', { p_id: id, p_review: review, p_doc: doc })) },
    async removeStory(id) { await putTrash(sb, 'story', id) },
    async photosOfPopup(popup) { return (ok(await sb.from('popup_photos').select('id,popup_id,name,path').eq('popup_id', popup).order('created_at').limit(200)) ?? []) as PopupPhoto[] },
    async howtoList() { return (ok(await sb.from('studio_items').select('id,title,review_id').eq('series', 'howto').is('removed_at', null).order('created_at', { ascending: false }).limit(40)) ?? []) as HowTo[] },
    async channelOpen() { return (ok(await sb.rpc('home_channel_open')) ?? []) as ChannelOpen[] },
    async linkChannel(review, url) { ok(await sb.rpc('home_channel_link', { p_review: review, p_url: url })) },
  }
}

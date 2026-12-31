// 홈페이지에 올린 팝업 아이템 찾기 (DB 20261231230000_popup_item_db · 서버 함수 popup-items 가 저절로 모음)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import { FIND_PAGE, findWords } from './popupItemFind'

export interface PostedItem { idx: number; url: string; popup: string; cat: string; heading: string | null; body: string; credit: string; place: string; posted_on: string; week: string; photo: string | null; thumb: string | null; views: number }
export interface ItemFind { /** 월요일. 비면 모든 주 */ week: string; cat: string; words: string; page: number }
export interface ItemInfo { /** [월요일, 분류, 개수] */ counts: [string, string, number][]; /** HOW TO 에 쓴 글 번호와 그 날짜 */ used: Record<string, string>; /** 아직 글 화면을 읽지 못한 것 */ left: number; at: string | null }
export interface PopupItemApi {
  postedInfo(): Promise<ItemInfo>
  findPosted(f: ItemFind): Promise<{ rows: PostedItem[]; total: number }>
}

export function createSupabasePopupItemApi(sb: SupabaseClient): PopupItemApi {
  return {
    async postedInfo() { const r = await sb.rpc('popup_items_info'); if (r.error) throw new ApiError(r.error.message); return r.data as ItemInfo },
    async findPosted(f) {
      let q = sb.from('popup_items').select('idx,url,popup,cat,heading,body,credit,place,posted_on,week,photo,thumb,views', { count: 'exact' })
      if (f.week) q = q.eq('week', f.week)
      if (f.cat) q = q.eq('cat', f.cat)
      for (const w of findWords(f.words)) q = q.or(['popup', 'heading', 'body', 'place'].map(c => `${c}.ilike.%${w}%`).join(','))
      const r = await q.order('posted_on', { ascending: false }).order('idx', { ascending: false }).range(f.page * FIND_PAGE, (f.page + 1) * FIND_PAGE - 1)
      if (r.error) throw new ApiError(r.error.message)
      return { rows: r.data as PostedItem[], total: r.count ?? 0 }
    },
  }
}

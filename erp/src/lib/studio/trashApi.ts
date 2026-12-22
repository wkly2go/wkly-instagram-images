// 지운 자료 통신 (DB 20261223220000_content_trash). 지우기는 자료마다 제 API(removeReview · removeStudio …)가 같은 함수를 부름
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { TrashItem, TrashKind } from './trash'

export interface TrashApi {
  trashList(): Promise<TrashItem[]>
  restoreTrash(kind: TrashKind, id: string): Promise<void>
}
export async function putTrash(sb: SupabaseClient, kind: TrashKind, id: string) {
  const { error } = await sb.rpc('content_trash_put', { p_kind: kind, p_id: id })
  if (error) throw new ApiError(error.message)
}
export function createSupabaseTrashApi(sb: SupabaseClient): TrashApi {
  return {
    async trashList() { const r = await sb.rpc('content_trash_list'); if (r.error) throw new ApiError(r.error.message); return (r.data ?? []) as TrashItem[] },
    async restoreTrash(kind, id) { const r = await sb.rpc('content_trash_restore', { p_kind: kind, p_id: id }); if (r.error) throw new ApiError(r.error.message) },
  }
}

/** 체험 모드: 메모리에서만. 지운 쪽이 되돌리는 방법을 함께 맡김 */
const demo: (TrashItem & { back: () => void })[] = []
export const demoTrash = (kind: TrashKind, id: string, title: string, back: () => void) => { demo.unshift({ kind, id, title, removed_at: new Date().toISOString(), removed_by: null, can: true, back }) }
export function createDemoTrashApi(): TrashApi {
  return {
    async trashList() { return demo.map(({ back: _, ...x }) => x) },
    async restoreTrash(kind, id) { const i = demo.findIndex(x => x.kind === kind && x.id === id); if (i < 0) throw new ApiError('이미 되돌린 자료입니다.'); demo.splice(i, 1)[0].back() },
  }
}

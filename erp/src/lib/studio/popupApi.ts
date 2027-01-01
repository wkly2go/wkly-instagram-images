// 팝업 스케줄 · 팝업 아이템 통신 (DB 20261226020000_popups)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import { dayOf, type Permit, type PopupDoc, type PopupItem } from './popup'
import { demoTrash, putTrash } from './trashApi'

export type PopupPart = 'home' | 'item'
export interface PopupRow {
  id: string; doc: PopupDoc; starts: string | null; ends: string | null; revision: number
  permit: Permit; permit_at: string | null; permit_note: string
  home_review_id: string | null; /** 배포로 보낸 그때의 글 */ home_doc: PopupDoc | null
  item_review_id: string | null; /** 배포로 보낸 그때의 아이템만 */ item_doc: PopupDoc | null
  /** 올린 주소. home 은 팝업 스케줄, 그 밖은 아이템 번호 */ links: Record<string, string>
  /** 개발실에서 손으로 올리는 아이템과 그 날. 올리는 PC 로 보내지 않음 */ item_hand: Record<string, string>; updated_at: string
}
export type PopupHead = Pick<PopupRow, 'id' | 'starts' | 'ends' | 'permit' | 'permit_note' | 'home_review_id' | 'item_review_id' | 'links' | 'item_hand' | 'updated_at'> & { title: string; region: string; venue: string; intro: string; items: PopupItem[] }
export interface PopupPhoto { id: string; popup_id: string; name: string; path: string }
export interface PopupApi {
  listPopups(): Promise<PopupHead[]>
  popup(id: string): Promise<PopupRow | null>
  popupOfReview(review: string): Promise<PopupRow | null>
  /** 새 저장 번호를 돌려줌. 처음은 revision 0. 그사이 남이 고쳤으면 오류 */
  savePopup(id: string, revision: number, doc: PopupDoc): Promise<number>
  linkPopup(id: string, part: PopupPart, review: string, doc: PopupDoc): Promise<void>
  setPopupPermit(id: string, permit: Permit, note: string): Promise<void>
  /** 올린 주소 적기. 빈 글이면 뺌 */
  postPopup(id: string, links: Record<string, string>): Promise<void>
  popupPhotos(ids: string[]): Promise<PopupPhoto[]>
  /** work = 화면에서 쓰는 줄인 사본 · orig = 드라이브로 갈 원본 */
  addPopupPhoto(popup: string, work: Blob, orig: File): Promise<PopupPhoto>
  popupPhotoFile(photo: PopupPhoto): Promise<Blob>
  removePopup(id: string): Promise<void>
}
const COLS = 'id,doc,starts,ends,revision,permit,permit_at,permit_note,home_review_id,home_doc,item_review_id,item_doc,links,item_hand,updated_at'
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export function createSupabasePopupApi(sb: SupabaseClient): PopupApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  const box = sb.storage.from('studio-photos')
  return {
    async listPopups() { return (ok(await sb.from('popups').select('id,starts,ends,permit,permit_note,home_review_id,item_review_id,links,item_hand,updated_at,title:doc->>title,region:doc->>region,venue:doc->>venue,intro:doc->>intro,items:doc->items').is('removed_at', null).order('starts', { ascending: false, nullsFirst: true }).order('id').limit(120)) ?? []) as unknown as PopupHead[] },
    async popup(id) { return ok(await sb.from('popups').select(COLS).eq('id', id).is('removed_at', null).maybeSingle()) as unknown as PopupRow | null },
    async popupOfReview(id) { return ok(await sb.from('popups').select(COLS).or(`home_review_id.eq.${id},item_review_id.eq.${id}`).is('removed_at', null).maybeSingle()) as unknown as PopupRow | null },
    async savePopup(id, revision, doc) { return ok(await sb.rpc('popup_save', { p_id: id, p_revision: revision, p_doc: doc, p_starts: dayOf(doc.start), p_ends: dayOf(doc.end) })) as number },
    async linkPopup(id, part, review, doc) { ok(await sb.rpc('popup_sent', { p_id: id, p_part: part, p_review: review, p_doc: doc })) },
    async setPopupPermit(id, permit, note) { ok(await sb.rpc('popup_permit', { p_id: id, p_permit: permit, p_note: note })) },
    async postPopup(id, links) { ok(await sb.rpc('popup_posted', { p_id: id, p_links: links })) },
    async popupPhotos(ids) { return ids.length ? (ok(await sb.from('popup_photos').select('id,popup_id,name,path').in('id', ids)) ?? []) as PopupPhoto[] : [] },
    async addPopupPhoto(popup, work, orig) {
      const id = crypto.randomUUID(), path = `${popup}/${id}.jpg`, first = `${popup}/${id}-orig.${EXT[orig.type]}`
      ok(await box.upload(first, orig, { contentType: orig.type }))
      ok(await box.upload(path, work, { contentType: 'image/jpeg' }))
      ok(await sb.rpc('popup_photo_add', { p_id: id, p_popup: popup, p_name: orig.name, p_path: path, p_orig: first }))
      return { id, popup_id: popup, name: orig.name, path }
    },
    async popupPhotoFile(p) { const r = await box.download(p.path); if (!r.data) throw new ApiError(`사진을 불러오지 못했습니다: ${p.name}`); return r.data },
    async removePopup(id) { await putTrash(sb, 'popup', id) },
  }
}

/** 체험 모드. 메모리에서만, 팝업은 지어낸 예시 */
export function createPopupDemo(rows: PopupRow[], drawn: (name: string) => Promise<Blob>): PopupApi {
  const photos = new Map<string, { row: PopupPhoto; file: Blob | null }>()
  const find = (id: string) => { const r = rows.find(x => x.id === id); if (!r) throw new ApiError('팝업을 찾지 못했습니다.'); return r }
  const at = () => new Date().toISOString()
  return {
    async listPopups() { return rows.map(r => ({ id: r.id, starts: r.starts, ends: r.ends, permit: r.permit, permit_note: r.permit_note, home_review_id: r.home_review_id, item_review_id: r.item_review_id, links: { ...r.links }, item_hand: { ...r.item_hand }, updated_at: r.updated_at, title: r.doc.title, region: r.doc.region, venue: r.doc.venue, intro: r.doc.intro, items: structuredClone(r.doc.items) })) },
    async popup(id) { return structuredClone(rows.find(x => x.id === id) ?? null) },
    async popupOfReview(id) { return structuredClone(rows.find(x => x.home_review_id === id || x.item_review_id === id) ?? null) },
    async savePopup(id, revision, doc) {
      const r = rows.find(x => x.id === id)
      if ((r?.revision ?? 0) !== revision) throw new ApiError('그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.')
      const v = { doc: structuredClone(doc), starts: dayOf(doc.start), ends: dayOf(doc.end), revision: revision + 1, updated_at: at() }
      if (r) Object.assign(r, v)
      else rows = [{ id, permit: '요청 전', permit_at: null, permit_note: '', home_review_id: null, home_doc: null, item_review_id: null, item_doc: null, links: {}, item_hand: {}, ...v }, ...rows]
      return revision + 1
    },
    async linkPopup(id, part, review, doc) { Object.assign(find(id), part === 'home' ? { home_review_id: review, home_doc: structuredClone(doc) } : { item_review_id: review, item_doc: structuredClone(doc) }) },
    async setPopupPermit(id, permit, note) { Object.assign(find(id), { permit, permit_note: note.trim(), permit_at: at() }) },
    async postPopup(id, links) { const r = find(id); r.links = Object.fromEntries(Object.entries({ ...r.links, ...links }).filter(([, v]) => v.trim())) },
    async popupPhotos(ids) { return ids.map(id => photos.get(id)?.row ?? { id, popup_id: '', name: `${id}.jpg`, path: id }) },
    async addPopupPhoto(popup, work, orig) { const id = crypto.randomUUID(), row = { id, popup_id: popup, name: orig.name, path: id }; photos.set(id, { row, file: work }); return row },
    async popupPhotoFile(p) { return photos.get(p.id)?.file ?? drawn(p.id) },
    async removePopup(id) { const r = find(id); rows = rows.filter(x => x !== r); demoTrash('popup', id, r.doc.title || '이름 없는 팝업', () => { rows = [r, ...rows] }) },
  }
}

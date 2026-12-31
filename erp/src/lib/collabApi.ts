// 외부 협업방 — 팀원 쪽 API (로드맵 2단계 · 2026-11-17 · docs/EXTERNAL_COLLAB.md)
//  - 방 · 외부인 · 대화 · 일정 읽기/쓰기는 DB 권한(RLS · 활성 팀원)으로 바로
//  - 방 만들기(드라이브 폴더) · 초대 링크 · 기기 끊기 · 드라이브 자료 · 받기 주소는 서버 함수 collab
//  - 외부인 쪽은 lib/collabGuest.ts (로그인 없이 기기 열쇠로 서버 함수만)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { CollabDriveFile, CollabEvent, CollabFileRef, CollabGuest, CollabLink, CollabMessage, CollabRole, CollabRoom } from './types'

export interface CollabApi {
  /** 프로젝트의 외부 협업방 · 외부인 · 공유 일정 */
  listCollab(projectId: string): Promise<{ rooms: CollabRoom[]; guests: CollabGuest[]; events: CollabEvent[] }>
  /** 방 대화 (최근 limit 개 · 오래된 순) */
  listCollabMessages(roomId: string, limit?: number): Promise<CollabMessage[]>
  postCollabMessage(roomId: string, body: string, files?: CollabFileRef[]): Promise<CollabMessage>
  hideCollabMessage(id: number): Promise<void>
  createCollabRoom(projectId: string, title: string, intro?: string): Promise<{ room: CollabRoom; folder_error: string | null }>
  updateCollabRoom(id: string, patch: Partial<Pick<CollabRoom, 'title' | 'intro' | 'closed_at' | 'company'>>): Promise<void>
  /** 초대: 링크(token)는 이때 한 번만 보임 */
  inviteCollabGuest(roomId: string, g: { name: string; org?: string; role: CollabRole; days: number; can_upload: boolean }): Promise<{ guest: CollabGuest; token: string }>
  relinkCollabGuest(guestId: string): Promise<string>
  updateCollabGuest(id: string, patch: Partial<Pick<CollabGuest, 'name' | 'org' | 'role' | 'can_upload' | 'expires_at' | 'revoked_at'>>): Promise<void>
  listCollabLinks(roomId: string): Promise<CollabLink[]>
  revokeCollabLink(roomId: string, linkId: string): Promise<void>
  /** 방 드라이브 폴더 만들기 (프로젝트 드라이브 폴더가 있을 때) · 폴더 id 또는 null */
  ensureCollabFolder(roomId: string): Promise<string | null>
  /** 방 드라이브 폴더 파일 (팀원이 드라이브에 직접 넣은 것 포함) */
  listCollabFiles(roomId: string): Promise<{ folder: boolean; files: CollabDriveFile[] }>
  /** 구글 이어 올리기 주소 (방 폴더에만 · 100MB) */
  collabUploadStart(roomId: string, f: { name: string; mime: string; size: number }): Promise<string>
  collabUploaded(roomId: string, fileId: string): Promise<CollabFileRef>
  /** 5분짜리 받기 주소 (inline 이면 브라우저에서 바로 보기) */
  collabFileUrl(roomId: string, fileId: string, inline?: boolean): Promise<string>
  saveCollabEvent(e: Partial<CollabEvent> & Pick<CollabEvent, 'kind' | 'title' | 'day'> & { room_id: string }): Promise<CollabEvent>
  deleteCollabEvent(id: string): Promise<void>
  /** 방에 공유한 화이트보드 (2026-11-27 · 표 collab_room_boards) */
  listCollabBoards(roomId: string): Promise<CollabBoardShare[]>
  /** 공유 켜기/끄기 · 고칠 수 있음/보기만 (share false 면 공유 해제) */
  setCollabBoard(roomId: string, boardId: string, share: boolean, canEdit?: boolean): Promise<void>
  /** 방 외부인만 다시 (접속 중 · 읽은 곳 · 바뀐 이름 · 2026-12-31) */
  listCollabGuests(roomId: string): Promise<CollabGuest[]>
  /** 이 보드를 공유한 방들 (닫힌 방은 뺌) */
  listBoardRooms(boardId: string): Promise<CollabBoardRoom[]>
  /** 방마다 내가 안 읽은 외부인 글 수 (없는 방은 빠짐) */
  collabUnread(): Promise<Record<string, number>>
  markCollabRead(roomId: string, userId: string, upto: number): Promise<void>
  /** 프로젝트가 없는 공통 보드를 프로젝트로 옮김 (이미 프로젝트가 있으면 안 바꿈) */
  moveBoardToProject(boardId: string, projectId: string): Promise<void>
}
export interface CollabBoardShare { room_id: string; board_id: string; can_edit: boolean }
export interface CollabBoardRoom { room: CollabRoom; can_edit: boolean }

/** 외부인이 열 초대 주소 */
export const collabInviteUrl = (token: string) => `${window.location.origin}/c/${token}`

async function errorOf(error: unknown, fallback: string): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const b = (await ctx.clone().json()) as { error?: string }
      if (b?.error) return b.error
    } catch {
      /* 글이 아니면 기본 문구 */
    }
  }
  return fallback
}
const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new ApiError(r.error.message)
  return r.data as T
}
const MSG_COLS = 'id,room_id,user_id,guest_id,body,files,created_at,deleted_at'
const GUEST_COLS = 'id,room_id,name,org,role,can_upload,expires_at,revoked_at,last_seen_at,read_upto,invited_by,created_at,invited_name'
const ROOM_COLS = 'id,project_id,title,intro,drive_folder_id,closed_at,created_by,created_at,company'
const EVENT_COLS = 'id,room_id,kind,title,day,end_day,start_time,place,note,updated_at'

export function createSupabaseCollabApi(sb: SupabaseClient): CollabApi {
  const fn = async <T>(action: string, body: Record<string, unknown>, fallback: string): Promise<T> => {
    const { data, error } = await sb.functions.invoke('collab', { body: { action, ...body, origin: window.location.origin } })
    if (error || data?.error) throw new ApiError(data?.error ?? (await errorOf(error, fallback)))
    return data as T
  }
  return {
    async listCollab(projectId) {
      const rooms = must(await sb.from('collab_rooms').select(ROOM_COLS).eq('project_id', projectId).order('created_at')) as CollabRoom[]
      if (!rooms.length) return { rooms, guests: [], events: [] }
      const ids = rooms.map(r => r.id)
      const [guests, events] = await Promise.all([
        sb.from('collab_guests').select(GUEST_COLS).in('room_id', ids).order('created_at'),
        sb.from('collab_events').select(EVENT_COLS).in('room_id', ids).order('day').order('start_time', { nullsFirst: true }),
      ])
      return { rooms, guests: must(guests) as CollabGuest[], events: must(events) as CollabEvent[] }
    },
    async listCollabMessages(roomId, limit = 200) {
      const rows = must(await sb.from('collab_messages').select(MSG_COLS).eq('room_id', roomId).order('id', { ascending: false }).limit(limit)) as CollabMessage[]
      return rows.reverse()
    },
    async postCollabMessage(roomId, body, files = []) {
      const text = body.trim() || `파일 ${files.length}개: ${files.map(f => f.name).join(', ')}`
      return must(await sb.from('collab_messages').insert({ room_id: roomId, body: text.slice(0, 4000), files }).select(MSG_COLS).single()) as CollabMessage
    },
    async hideCollabMessage(id) {
      must(await sb.from('collab_messages').update({ deleted_at: new Date().toISOString() }).eq('id', id))
    },
    createCollabRoom: (projectId, title, intro) => fn('create_room', { project_id: projectId, title, intro }, '방을 만들지 못했습니다.'),
    async updateCollabRoom(id, patch) {
      must(await sb.from('collab_rooms').update(patch).eq('id', id))
    },
    inviteCollabGuest: (roomId, g) => fn('invite', { room_id: roomId, ...g }, '초대하지 못했습니다.'),
    async relinkCollabGuest(guestId) {
      return (await fn<{ token: string }>('relink', { guest_id: guestId }, '링크를 만들지 못했습니다.')).token
    },
    async updateCollabGuest(id, patch) {
      must(await sb.from('collab_guests').update(patch).eq('id', id))
    },
    async listCollabLinks(roomId) {
      return (await fn<{ links: CollabLink[] }>('links', { room_id: roomId }, '기기 목록을 불러오지 못했습니다.')).links
    },
    async revokeCollabLink(roomId, linkId) {
      await fn('revoke_link', { room_id: roomId, link_id: linkId }, '기기를 끊지 못했습니다.')
    },
    async ensureCollabFolder(roomId) {
      return (await fn<{ folder_id: string | null }>('folder', { room_id: roomId }, '드라이브 폴더를 만들지 못했습니다.')).folder_id
    },
    listCollabFiles: roomId => fn('files', { room_id: roomId }, '자료 목록을 불러오지 못했습니다.'),
    async collabUploadStart(roomId, f) {
      return (await fn<{ url: string }>('upload', { room_id: roomId, ...f }, '올리기 주소를 만들지 못했습니다.')).url
    },
    async collabUploaded(roomId, fileId) {
      return (await fn<{ file: CollabFileRef }>('uploaded', { room_id: roomId, file_id: fileId }, '올린 파일을 기록하지 못했습니다.')).file
    },
    async collabFileUrl(roomId, fileId, inline = false) {
      return (await fn<{ url: string }>('ticket', { room_id: roomId, file_id: fileId, inline }, '받기 주소를 만들지 못했습니다.')).url
    },
    async saveCollabEvent(e) {
      const row = { kind: e.kind, title: e.title.trim(), day: e.day, end_day: e.end_day || null, start_time: e.start_time || null, place: e.place?.trim() || null, note: e.note?.trim() || null }
      if (e.id) return must(await sb.from('collab_events').update(row).eq('id', e.id).select(EVENT_COLS).single()) as CollabEvent
      return must(await sb.from('collab_events').insert({ ...row, room_id: e.room_id }).select(EVENT_COLS).single()) as CollabEvent
    },
    async listCollabBoards(roomId) {
      return must(await sb.from('collab_room_boards').select('room_id,board_id,can_edit').eq('room_id', roomId)) as CollabBoardShare[]
    },
    async setCollabBoard(roomId, boardId, share, canEdit = true) {
      const r = share
        ? await sb.from('collab_room_boards').upsert({ room_id: roomId, board_id: boardId, can_edit: canEdit }, { onConflict: 'room_id,board_id' })
        : await sb.from('collab_room_boards').delete().eq('room_id', roomId).eq('board_id', boardId)
      if (r.error) throw new ApiError(r.error.message)
    },
    async deleteCollabEvent(id) {
      must(await sb.from('collab_events').delete().eq('id', id))
    },
    async listCollabGuests(roomId) {
      return must(await sb.from('collab_guests').select(GUEST_COLS).eq('room_id', roomId).order('created_at')) as CollabGuest[]
    },
    async listBoardRooms(boardId) {
      const rows = must(await sb.from('collab_room_boards').select(`can_edit,room:collab_rooms(${ROOM_COLS})`).eq('board_id', boardId).order('created_at')) as unknown as { can_edit: boolean; room: CollabRoom | null }[]
      return rows.flatMap(r => (r.room && !r.room.closed_at ? [{ room: r.room, can_edit: r.can_edit }] : []))
    },
    async collabUnread() {
      const rows = must(await sb.rpc('collab_unread')) as { room_id: string; unread: number }[]
      return Object.fromEntries(rows.map(r => [r.room_id, Number(r.unread)]).filter(r => r[1]))
    },
    async markCollabRead(roomId, userId, upto) {
      const { error } = await sb.from('collab_staff_reads').upsert({ room_id: roomId, user_id: userId, upto, at: new Date().toISOString() }, { onConflict: 'room_id,user_id' })
      if (error) throw new ApiError(error.message)
    },
    async moveBoardToProject(boardId, projectId) {
      const rows = must(await sb.from('project_boards').update({ project_id: projectId }).eq('id', boardId).is('project_id', null).select('id')) as { id: string }[]
      if (!rows.length) throw new ApiError('이미 프로젝트가 있는 보드입니다. 화면을 다시 열어 주세요.')
    },
  }
}

/** 체험 모드 자료(지어낸 이름 · lib/collabDemo.ts)를 처음 부를 때만 불러오기 위한 함수 이름 */
export const COLLAB_NAMES: Record<keyof CollabApi, 1> = {
  listCollab: 1, listCollabMessages: 1, postCollabMessage: 1, hideCollabMessage: 1, createCollabRoom: 1, updateCollabRoom: 1, inviteCollabGuest: 1, relinkCollabGuest: 1, updateCollabGuest: 1,
  listCollabLinks: 1, revokeCollabLink: 1, ensureCollabFolder: 1, listCollabFiles: 1, collabUploadStart: 1, collabUploaded: 1, collabFileUrl: 1, saveCollabEvent: 1, deleteCollabEvent: 1,
  listCollabBoards: 1, setCollabBoard: 1, listCollabGuests: 1, listBoardRooms: 1, collabUnread: 1, markCollabRead: 1, moveBoardToProject: 1,
}

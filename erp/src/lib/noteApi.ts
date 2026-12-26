// 화이트보드 노트 API (2026-12-26 · DB 20261226110000_board_notes) — boardApi 에 합쳐 씀
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { NoteBlock, NoteKind } from './noteDoc'

export interface BoardNote { id: string; board_id: string; kind: NoteKind; title: string; version: number; approval_id: string | null; created_by: string | null; updated_by: string | null; updated_at: string; board?: { title: string; project_id: string | null } | null }
export interface NoteBacklink { id: string; board_id: string; kind: NoteKind; title: string; board: string; updated_at: string }
export type NoteSaveResult = { ok: true; version: number } | { ok: false; version: number; title: string; doc: NoteBlock[] }
export interface NoteApi {
  listBoardNotes(boardId: string): Promise<BoardNote[]>
  /** 모든 보드의 최근 노트 (화이트보드 목록 화면) */
  recentBoardNotes(limit?: number): Promise<BoardNote[]>
  /** 내가 즐겨찾기한 노트 (사람마다 따로 · 새로 넣은 것부터) */
  starredBoardNotes(): Promise<BoardNote[]>
  starBoardNote(id: string, on: boolean): Promise<void>
  /** 글 속에서 이 노트 · 이 보드를 연결한 노트 */
  noteBacklinks(p: { note?: string; board?: string }): Promise<NoteBacklink[]>
  getBoardNote(id: string): Promise<{ note: BoardNote; doc: NoteBlock[] } | null>
  boardNoteVersion(id: string): Promise<number | null>
  createBoardNote(boardId: string, kind: NoteKind, title: string, doc: NoteBlock[]): Promise<BoardNote>
  saveBoardNote(id: string, title: string, doc: NoteBlock[], version: number): Promise<NoteSaveResult>
  boardNoteFiled(id: string, approvalId: string): Promise<void>
  deleteBoardNote(id: string): Promise<void>
}
const fail = (e: { message: string; code?: string } | null) => {
  if (!e) return
  if (['PGRST202', 'PGRST205', '42P01'].includes(e.code ?? '')) throw new ApiError('노트 서버를 준비 중입니다. 잠시 뒤 다시 열어 주세요.')
  if (e.code === '42501') throw new ApiError('이 노트를 고칠 권한이 없습니다.')
  throw new ApiError(e.message)
}
const COLS = 'id,board_id,kind,title,version,approval_id,created_by,updated_by,updated_at'

export function createSupabaseNoteApi(sb: SupabaseClient): NoteApi {
  return {
    async listBoardNotes(boardId) {
      const r = await sb.from('board_notes').select(COLS).eq('board_id', boardId).order('updated_at', { ascending: false }).limit(200)
      fail(r.error)
      return (r.data ?? []) as BoardNote[]
    },
    async recentBoardNotes(limit = 30) {
      const r = await sb.from('board_notes').select(`${COLS},board:project_boards(title,project_id)`).order('updated_at', { ascending: false }).limit(limit)
      fail(r.error)
      return (r.data ?? []) as unknown as BoardNote[]
    },
    async starredBoardNotes() {
      const r = await sb.from('board_note_stars').select(`note:board_notes(${COLS},board:project_boards(title,project_id))`).order('created_at', { ascending: false }).limit(200)
      fail(r.error)
      return ((r.data ?? []) as unknown as { note: BoardNote | null }[]).flatMap(v => (v.note ? [v.note] : []))
    },
    async starBoardNote(id, on) {
      const uid = (await sb.auth.getSession()).data.session?.user.id
      const r = on ? await sb.from('board_note_stars').insert({ user_id: uid, note_id: id }) : await sb.from('board_note_stars').delete().eq('note_id', id)
      // 이미 넣은 것은 그대로
      if (r.error?.code !== '23505') fail(r.error)
    },
    async noteBacklinks(p) {
      const r = await sb.rpc('board_note_backlinks', { p_note: p.note ?? null, p_board: p.board ?? null })
      fail(r.error)
      return (r.data ?? []) as NoteBacklink[]
    },
    async getBoardNote(id) {
      const r = await sb.from('board_notes').select(`${COLS},doc`).eq('id', id).maybeSingle()
      fail(r.error)
      if (!r.data) return null
      const { doc, ...note } = r.data as unknown as BoardNote & { doc: NoteBlock[] }
      return { note, doc: Array.isArray(doc) ? doc : [] }
    },
    async boardNoteVersion(id) {
      const r = await sb.from('board_notes').select('version').eq('id', id).maybeSingle()
      return r.error || !r.data ? null : Number((r.data as { version: number }).version)
    },
    async createBoardNote(boardId, kind, title, doc) {
      const { data: u } = await sb.auth.getUser()
      const r = await sb.from('board_notes').insert({ board_id: boardId, kind, title, doc, created_by: u.user?.id, updated_by: u.user?.id }).select(COLS).single()
      fail(r.error)
      return r.data as unknown as BoardNote
    },
    async saveBoardNote(id, title, doc, version) {
      const r = await sb.rpc('board_note_save', { p_id: id, p_title: title, p_doc: doc, p_version: version })
      fail(r.error)
      return r.data as NoteSaveResult
    },
    async boardNoteFiled(id, approvalId) { fail((await sb.from('board_notes').update({ approval_id: approvalId }).eq('id', id)).error) },
    async deleteBoardNote(id) {
      const r = await sb.from('board_notes').delete().eq('id', id).select('id')
      fail(r.error)
      if (!r.data?.length) throw new ApiError('노트는 만든 사람이나 관리자만 지울 수 있습니다.')
    },
  }
}

/** 체험 모드: 자료를 두지 않음 · 화면 확인용(memory)일 때만 메모리에 */
export function createDemoNoteApi(memory: boolean): NoteApi {
  const none = async (): Promise<never> => { throw new ApiError('노트는 운영 계정에서만 쓸 수 있습니다.') }
  if (!memory) return { async listBoardNotes() { return [] }, async recentBoardNotes() { return [] }, async starredBoardNotes() { return [] }, starBoardNote: none, async noteBacklinks() { return [] }, async getBoardNote() { return null }, async boardNoteVersion() { return null }, createBoardNote: none, saveBoardNote: none, boardNoteFiled: none, deleteBoardNote: none }
  const m = new Map<string, { note: BoardNote; doc: NoteBlock[] }>(), stars = new Set<string>()
  const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
  // 시험 도구가 '다른 사람이 저장한 것'을 흉내 냄
  ;(globalThis as { __WKLY_NOTE_OUTSIDE?: (edit: (doc: NoteBlock[]) => NoteBlock[]) => void }).__WKLY_NOTE_OUTSIDE = edit => { for (const v of m.values()) { v.doc = edit(copy(v.doc)); v.note = { ...v.note, version: v.note.version + 1 } } }
  return {
    async listBoardNotes(boardId) { return copy([...m.values()].filter(v => v.note.board_id === boardId).map(v => v.note).reverse()) },
    async recentBoardNotes() { return copy([...m.values()].map(v => ({ ...v.note, board: { title: '[시험] 보드', project_id: null } }))) },
    async starredBoardNotes() { return copy([...m.values()].filter(v => stars.has(v.note.id)).map(v => ({ ...v.note, board: { title: '[시험] 보드', project_id: null } }))) },
    async starBoardNote(id, on) { if (on) stars.add(id); else stars.delete(id) },
    async noteBacklinks(p) { return [...m.values()].filter(v => { const t = JSON.stringify(v.doc); return p.note ? v.note.id !== p.note && t.includes(`note=${p.note}`) : v.note.board_id !== p.board && t.includes(`/board?id=${p.board}"`) }).map(v => ({ id: v.note.id, board_id: v.note.board_id, kind: v.note.kind, title: v.note.title, board: '[시험] 보드', updated_at: v.note.updated_at })) },
    async getBoardNote(id) { const v = m.get(id); return v ? copy(v) : null },
    async boardNoteVersion(id) { return m.get(id)?.note.version ?? null },
    async createBoardNote(boardId, kind, title, doc) {
      const note: BoardNote = { id: `note-${m.size + 1}`, board_id: boardId, kind, title, version: 1, approval_id: null, created_by: null, updated_by: null, updated_at: new Date().toISOString() }
      m.set(note.id, { note, doc: copy(doc) })
      return copy(note)
    },
    async saveBoardNote(id, title, doc, version) {
      const v = m.get(id)
      if (!v) throw new ApiError('없음')
      if (v.note.version !== version) return { ok: false, version: v.note.version, title: v.note.title, doc: copy(v.doc) }
      m.set(id, { note: { ...v.note, title, version: version + 1, updated_at: new Date().toISOString() }, doc: copy(doc) })
      return { ok: true, version: version + 1 }
    },
    async boardNoteFiled(id, approvalId) { const v = m.get(id); if (v) v.note = { ...v.note, approval_id: approvalId } },
    async deleteBoardNote(id) { m.delete(id) },
  }
}

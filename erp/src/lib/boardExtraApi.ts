// 위클리 보드 — 지난 모습(버전) · 휴지통 · 댓글 · 찾기 (2026-12-26 대표 '켄바와 노션, 피그마와 같게' · DB 20261226140000)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { BoardStyle, NewBoardStyle } from './boardStyles'

export interface BoardVersion { id: number; kind: 'board' | 'note'; item_id: string; title: string; version: number; live: number; saved_by: string | null; saved_name: string | null; saved_at: string }
export interface BoardTrashItem { id: string; kind: 'board' | 'note'; board_id: string | null; project_id: string | null; title: string; removed_by: string | null; removed_at: string }
export interface BoardComment { id: string; board_id: string; parent_id: string | null; element_id: string | null; x: number; y: number; body: string; author_id: string | null; resolved_at: string | null; resolved_by: string | null; created_at: string }
export interface BoardHit { kind: '보드' | '노트'; id: string; board_id: string; title: string; sub: string; snippet: string; updated_at: string }
export type NewBoardComment = Pick<BoardComment, 'board_id' | 'parent_id' | 'element_id' | 'x' | 'y' | 'body'>

export interface BoardExtraApi {
  /** 보드 · 노트의 지난 모습 목록 (새 것부터) */
  listBoardVersions(itemId: string): Promise<BoardVersion[]>
  boardVersionData(id: number): Promise<unknown>
  restoreBoardVersion(id: number): Promise<void>
  /** 지운 보드 · 노트 (30일 안) */
  listBoardTrash(): Promise<BoardTrashItem[]>
  /** 되살리기 → 보드 id */
  restoreBoardTrash(id: string): Promise<string>
  listBoardComments(boardId: string): Promise<BoardComment[]>
  addBoardComment(c: NewBoardComment): Promise<BoardComment>
  resolveBoardComment(id: string, done: boolean): Promise<void>
  deleteBoardComment(id: string): Promise<void>
  /** 보드 이름 · 보드 안의 글 · 노트 글에서 찾기 (두 글자부터) */
  searchBoards(q: string): Promise<BoardHit[]>
  /** 함께 쓰는 색 · 글자 모양 (회사 공통) */
  listBoardStyles(): Promise<BoardStyle[]>
  addBoardStyle(s: NewBoardStyle): Promise<BoardStyle>
  editBoardStyle(id: string, s: Partial<Pick<BoardStyle, 'name' | 'color' | 'look'>>): Promise<void>
  deleteBoardStyle(id: string): Promise<void>
}
export const boardHitLink = (h: Pick<BoardHit, 'kind' | 'id' | 'board_id'>) => `/board?id=${h.board_id}${h.kind === '노트' ? `&note=${h.id}` : ''}`

const fail = (e: { message: string; code?: string } | null) => {
  if (!e) return
  if (['PGRST202', 'PGRST205', '42P01'].includes(e.code ?? '')) throw new ApiError('위클리 보드 서버를 준비 중입니다. 잠시 뒤 다시 열어 주세요.')
  if (e.code === '23505') throw new ApiError('같은 이름이 이미 있습니다. 다른 이름을 적어 주세요.')
  if (e.code === '42501') throw new ApiError('권한이 없습니다.')
  throw new ApiError(e.message)
}
const SC = 'id,kind,name,color,look,created_by'
const CC = 'id,board_id,parent_id,element_id,x,y,body,author_id,resolved_at,resolved_by,created_at'

export function createSupabaseBoardExtraApi(sb: SupabaseClient): BoardExtraApi {
  const uid = async () => (await sb.auth.getSession()).data.session?.user.id
  return {
    async listBoardVersions(itemId) {
      const r = await sb.from('board_versions').select('id,kind,item_id,title,version,live,saved_by,saved_name,saved_at').eq('item_id', itemId).order('id', { ascending: false }).limit(30)
      fail(r.error)
      return (r.data ?? []) as BoardVersion[]
    },
    async boardVersionData(id) {
      const r = await sb.from('board_versions').select('data').eq('id', id).maybeSingle()
      fail(r.error)
      if (!r.data) throw new ApiError('지난 모습을 찾을 수 없습니다. 오래되어 지워졌을 수 있습니다.')
      return (r.data as { data: unknown }).data
    },
    async restoreBoardVersion(id) { fail((await sb.rpc('board_version_restore', { p_id: id })).error) },
    async listBoardTrash() {
      const r = await sb.from('board_trash').select('id,kind,board_id,project_id,title,removed_by,removed_at').gte('removed_at', new Date(Date.now() - 30 * 864e5).toISOString()).order('removed_at', { ascending: false }).limit(200)
      fail(r.error)
      return (r.data ?? []) as BoardTrashItem[]
    },
    async restoreBoardTrash(id) {
      const r = await sb.rpc('board_trash_restore', { p_id: id })
      fail(r.error)
      return r.data as string
    },
    async listBoardComments(boardId) {
      const r = await sb.from('board_comments').select(CC).eq('board_id', boardId).order('created_at').limit(1000)
      fail(r.error)
      return (r.data ?? []) as BoardComment[]
    },
    async addBoardComment(c) {
      const r = await sb.from('board_comments').insert({ ...c, author_id: await uid() }).select(CC).single()
      fail(r.error)
      return r.data as BoardComment
    },
    async resolveBoardComment(id, done) { fail((await sb.from('board_comments').update({ resolved_at: done ? new Date().toISOString() : null, resolved_by: done ? await uid() : null }).eq('id', id)).error) },
    async deleteBoardComment(id) {
      const r = await sb.from('board_comments').delete().eq('id', id).select('id')
      fail(r.error)
      if (!r.data?.length) throw new ApiError('댓글은 쓴 사람이나 관리자만 지울 수 있습니다.')
    },
    async searchBoards(q) {
      if (q.trim().length < 2) return []
      const r = await sb.rpc('board_search', { p_q: q.trim() })
      fail(r.error)
      return (r.data ?? []) as BoardHit[]
    },
    async listBoardStyles() {
      const r = await sb.from('board_styles').select(SC).order('created_at').limit(300)
      fail(r.error)
      return (r.data ?? []) as BoardStyle[]
    },
    async addBoardStyle(s) {
      const me = await uid()
      const r = await sb.from('board_styles').insert({ ...s, created_by: me, updated_by: me }).select(SC).single()
      fail(r.error)
      return r.data as BoardStyle
    },
    async editBoardStyle(id, s) {
      const r = await sb.from('board_styles').update({ ...s, updated_by: await uid(), updated_at: new Date().toISOString() }).eq('id', id).select('id')
      fail(r.error)
      if (!r.data?.length) throw new ApiError('다른 팀원이 목록에서 지웠습니다. 목록을 새로 받았습니다.')
    },
    async deleteBoardStyle(id) {
      const r = await sb.from('board_styles').delete().eq('id', id).select('id')
      fail(r.error)
      if (!r.data?.length) throw new ApiError('만든 사람이나 관리자만 지울 수 있습니다.')
    },
  }
}

export interface MemoryExtra { api: BoardExtraApi; keep(kind: 'board' | 'note', itemId: string, title: string, data: unknown, version: number): void; trash(kind: 'board' | 'note', id: string, boardId: string, title: string, back: () => void): void }
/** 체험 모드는 비어 있음 · 화면 확인용(memory)만 메모리에 */
export function createDemoBoardExtraApi(put?: (kind: 'board' | 'note', id: string, data: unknown) => void, find?: (q: string) => BoardHit[]): MemoryExtra {
  const none = async (): Promise<never> => { throw new ApiError('위클리 보드는 운영 계정에서만 쓸 수 있습니다.') }
  const vs: (BoardVersion & { data: unknown })[] = [], cs: BoardComment[] = [], bin: (BoardTrashItem & { back: () => void })[] = [], ss: BoardStyle[] = []
  const at = () => new Date().toISOString(), copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
  const strip = ({ data: _d, ...v }: BoardVersion & { data: unknown }): BoardVersion => v
  return {
    keep(kind, item_id, title, data, version) { vs.unshift({ id: vs.length + 1, kind, item_id, title, version, live: 0, saved_by: null, saved_name: '[시험] 팀원', saved_at: at(), data: copy(data) }) },
    trash(kind, id, board_id, title, back) { bin.unshift({ id, kind, board_id, project_id: null, title, removed_by: null, removed_at: at(), back }) },
    api: {
      async listBoardVersions(id) { return vs.filter(v => v.item_id === id).slice(0, 20).map(strip) },
      async boardVersionData(id) { return copy(vs.find(v => v.id === id)?.data) },
      async restoreBoardVersion(id) { const v = vs.find(x => x.id === id); if (!v || !put) return none(); put(v.kind, v.item_id, copy(v.data)) },
      async listBoardTrash() { return bin.map(({ back: _b, ...t }) => t) },
      async restoreBoardTrash(id) { const i = bin.findIndex(t => t.id === id); if (i < 0) return none(); const [t] = bin.splice(i, 1); t.back(); return t.board_id! },
      async listBoardComments(id) { return copy(cs.filter(c => c.board_id === id)) },
      async addBoardComment(c) { if (!put) return none(); const n: BoardComment = { ...c, id: `c${cs.length + 1}`, author_id: null, resolved_at: null, resolved_by: null, created_at: at() }; cs.push(n); return copy(n) },
      async resolveBoardComment(id, done) { const c = cs.find(x => x.id === id); if (c) c.resolved_at = done ? at() : null },
      async deleteBoardComment(id) { for (let i = cs.length - 1; i >= 0; i--) if (cs[i].id === id || cs[i].parent_id === id) cs.splice(i, 1) },
      async listBoardStyles() { return copy(ss) },
      async addBoardStyle(s) { if (!put) return none(); const n: BoardStyle = { ...s, id: `s${Date.now()}${ss.length}`, created_by: null }; ss.push(n); return copy(n) },
      async editBoardStyle(id, s) { const v = ss.find(x => x.id === id); if (v) Object.assign(v, copy(s)) },
      async deleteBoardStyle(id) { const i = ss.findIndex(x => x.id === id); if (i >= 0) ss.splice(i, 1) },
      async searchBoards(q) { return q.trim().length < 2 ? [] : find?.(q.trim()) ?? [] },
    },
  }
}

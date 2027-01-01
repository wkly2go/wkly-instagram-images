// 협업 화이트보드 API (로드맵 3단계 · 2026-11-20 · DB 20261120170000_project_boards)
//  - 보드 목록 · 만들기 · 이름 · 지우기는 DB 권한(RLS · 활성 팀원 · 지우기는 만든 사람 · 관리자)으로 바로
//  - 저장은 board_save(버전이 맞을 때만) · 어긋나면 서버 그림을 받아 화면이 요소별로 합쳐 다시 저장
//  - 사진은 비공개 보관함 project-boards · 같은 보드를 연 사람끼리 '저장함' · 접속 표시 (방송 주제 board:<id>)
import type { OpenBridge } from './figmaBridgeBoard'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { createDemoBoardExtraApi, createSupabaseBoardExtraApi, type BoardExtraApi } from './boardExtraApi'
import { createDemoNoteApi, createSupabaseNoteApi, type NoteApi } from './noteApi'
import { boardTitle, readScene, readWithFallback, stalePreviews, withCount, type BoardScene } from './board'
import { openCursorRoom, type CursorRoom, type CursorRoomOn } from './boardCursors'

export interface ProjectBoard {
  id: string
  /** 없으면 공통 보드(프로젝트에 안 묶임 · 2026-11-27) */
  project_id: string | null
  /** 템플릿(새 보드를 시작하는 틀) */
  is_template?: boolean
  title: string
  version: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  /** 실시간 커서 방송 주제 열쇠 (보드를 열 때만 받음 · 2026-11-28) */
  live_key?: string
  /** 요소 수 (목록에서만 · 지운 것 제외) */
  count?: number
  /** 미리보기 그림의 보관함 경로 (목록에서만 · 편집기가 올려 둔 것 · 2027-01-01) */
  preview_path?: string | null
  /** 이어 둔 피그마 페이지 (보드를 열 때만 · lib/figmaLink.ts readLinks 로 읽음 · 2026-12-19) */
  figma_links?: unknown
}
interface BoardPulse { version: number; want: { at: string; page: string | null } | null; previewAt: string | null; previewVersion: number | null }
type BoardSaveResult = { ok: true; version: number } | { ok: false; version: number; scene: BoardScene; updated_by_name: string }
export interface BoardPeer { id: string; name: string }
export interface BoardLive { saved(version: number): void; close(): void }

export interface BoardApi extends NoteApi, BoardExtraApi {
  /** 프로젝트 보드 · projectId 가 null 이면 공통 보드 (템플릿 제외) */
  listBoards(projectId: string | null): Promise<ProjectBoard[]>
  /** 템플릿 목록 */
  listBoardTemplates(): Promise<ProjectBoard[]>
  /** 모든 보드 (공통 화이트보드 화면 · 프로젝트별로 묶어 보기) */
  listAllBoards(): Promise<ProjectBoard[]>
  /** 미리보기 그림 주소 (보관함 경로 → 주소 · 없는 것은 빠짐) */
  boardPreviews?(paths: string[]): Promise<Record<string, string>>
  getBoard(id: string): Promise<{ board: ProjectBoard; scene: BoardScene } | null>
  /** 지금 서버 버전만 (가벼운 확인 · 실시간 방송을 못 받았을 때 대비) */
  boardVersion?(id: string): Promise<number | null>
  /** 이어 둔 피그마 페이지 — 지금 서버 값 (다른 화면이 먼저 맞췄는지 확인) · 고쳐 적기 */
  boardFigmaLinks?(id: string): Promise<unknown>
  setBoardFigmaLinks?(id: string, links: unknown[]): Promise<void>
  /** 버전 + AI 연결이 그림을 달라고 했는지 (view_board) */
  boardPulse?(id: string): Promise<BoardPulse | null>
  /** 보드 그림(JPEG)을 올려 AI 연결이 볼 수 있게 함 — page 는 그 페이지만 그렸을 때 프레임 id */
  putBoardPreview?(id: string, blob: Blob, version: number, page: string | null): Promise<void>
  createBoard(projectId: string | null, title: string): Promise<ProjectBoard>
  /** 보드 복사 → 새 보드 id (대상 프로젝트 없으면 공통 · template 이면 템플릿으로 저장) */
  copyBoard(srcId: string, target: { projectId: string | null; title: string; template?: boolean }): Promise<string>
  renameBoard(id: string, title: string): Promise<void>
  deleteBoard(id: string): Promise<void>
  saveBoard(id: string, scene: BoardScene, version: number): Promise<BoardSaveResult>
  /** 사진 올리기 → 보관함 경로 */
  uploadBoardFile(path: string, blob: Blob): Promise<void>
  /** 사진 받기 (서명 주소 → blob) */
  downloadBoardFile(path: string): Promise<Blob>
  watchBoard(id: string, who: BoardPeer, on: { peers(list: BoardPeer[]): void; saved(p: { id: string; name: string; version: number }): void }): BoardLive
  /** 피그마 플러그인과 주고받는 방을 여는 것 (팀원 화면만 · 첫 화면 묶음에 들지 않게 쓸 때 받음 · 2027-01-02) */
  openBridge?(): Promise<OpenBridge>
  /** 실시간 커서 방 (팀원 · 외부인이 같은 주제 · 없으면 커서 없이) */
  watchCursors?(liveKey: string, who: BoardPeer, on: CursorRoomOn): CursorRoom
}

const fail = (e: { message: string; code?: string } | null) => {
  if (!e) return
  if (['PGRST202', 'PGRST205', '42P01'].includes(e.code ?? '')) throw new ApiError('위클리 보드 서버를 준비 중입니다. 잠시 뒤 다시 열어 주세요.')
  if (e.code === '42501') throw new ApiError('이 보드를 고칠 권한이 없습니다.')
  throw new ApiError(e.message)
}
const COLS = 'id,project_id,is_template,title,version,created_by,updated_by,created_at,updated_at'

/** 목록에서 받는 칸: 요소 수는 서버 계산 칸(board_live_count · 2026-12-19) — 그림 전체를 받지 않음 */
const LIST_COLS = `${COLS},preview_path,count:board_live_count`
const OLD_LIST_COLS = `${COLS},scene->elements`
type ListResult = { data: unknown; error: { message: string; code?: string } | null }
/** 목록 읽기: 새 칸으로 먼저 · 서버에 그 칸이 아직 없거나 요청이 거절되면 예전 방식(그림의 요소를 받아 셈)으로 한 번 더 */
async function listWithCount(run: (cols: string) => PromiseLike<ListResult>): Promise<ProjectBoard[]> {
  const r = await readWithFallback([() => run(LIST_COLS), () => run(OLD_LIST_COLS)])
  fail(r.error)
  return withCount((r.data ?? []) as (ProjectBoard & { elements?: { isDeleted?: boolean }[] | null })[])
}

const previewUrls = new Map<string, { url: string; until: number }>()

export function createSupabaseBoardApi(sb: SupabaseClient): BoardApi {
  return {
    ...createSupabaseNoteApi(sb),
    ...createSupabaseBoardExtraApi(sb),
    async listBoards(projectId) {
      return listWithCount(cols => {
        const q = sb.from('project_boards').select(cols).eq('is_template', false)
        return (projectId ? q.eq('project_id', projectId) : q.is('project_id', null)).order('updated_at', { ascending: false })
      })
    },
    async listBoardTemplates() {
      return listWithCount(cols => sb.from('project_boards').select(cols).eq('is_template', true).order('title'))
    },
    async listAllBoards() {
      return listWithCount(cols => sb.from('project_boards').select(cols).order('updated_at', { ascending: false }).limit(300))
    },
    async boardPreviews(paths) {
      // 받은 주소를 30분 동안 다시 씀 — 목록을 다시 읽을 때마다 새 주소를 받으면 같은 그림을 또 내려받음
      const now = Date.now()
      const need = paths.filter(p => (previewUrls.get(p)?.until ?? 0) < now)
      if (need.length) {
        const r = await sb.storage.from('project-boards').createSignedUrls(need, 3600)
        for (const x of r.data ?? []) if (x.path && x.signedUrl) previewUrls.set(x.path, { url: x.signedUrl, until: now + 30 * 60_000 })
      }
      return Object.fromEntries(paths.flatMap(p => { const v = previewUrls.get(p); return v ? [[p, v.url]] : [] }))
    },
    async copyBoard(srcId, target) {
      const r = await sb.rpc('board_copy', { p_src: srcId, p_project: target.projectId, p_title: boardTitle(target.title), p_template: !!target.template })
      fail(r.error)
      return r.data as string
    },
    async getBoard(id) {
      const r = await sb.from('project_boards').select(`${COLS},live_key,figma_links,scene`).eq('id', id).maybeSingle()
      fail(r.error)
      if (!r.data) return null
      const { scene, ...board } = r.data as ProjectBoard & { scene: unknown }
      return { board, scene: readScene(scene) }
    },
    async boardFigmaLinks(id) {
      const r = await sb.from('project_boards').select('figma_links').eq('id', id).maybeSingle()
      fail(r.error)
      return (r.data as { figma_links?: unknown } | null)?.figma_links ?? []
    },
    async setBoardFigmaLinks(id, links) {
      const r = await sb.from('project_boards').update({ figma_links: links }).eq('id', id).select('id')
      fail(r.error)
      if (!r.data?.length) throw new ApiError('보드를 찾을 수 없습니다.')
    },
    async boardVersion(id) {
      const r = await sb.from('project_boards').select('version').eq('id', id).maybeSingle()
      return r.error || !r.data ? null : Number((r.data as { version: number }).version)
    },
    async createBoard(projectId, title) {
      const { data: u } = await sb.auth.getUser()
      const r = await sb.from('project_boards').insert({ project_id: projectId, title: boardTitle(title), created_by: u.user?.id, updated_by: u.user?.id }).select(COLS).single()
      fail(r.error)
      return r.data as ProjectBoard
    },
    async renameBoard(id, title) {
      fail((await sb.from('project_boards').update({ title: boardTitle(title) }).eq('id', id)).error)
    },
    async deleteBoard(id) {
      const r = await sb.from('project_boards').delete().eq('id', id).select('id')
      fail(r.error)
      if (!r.data?.length) throw new ApiError('보드는 만든 사람이나 관리자만 지울 수 있습니다.')
    },
    async saveBoard(id, scene, version) {
      const r = await sb.rpc('board_save', { p_id: id, p_scene: scene, p_version: version })
      fail(r.error)
      const d = r.data as { ok: boolean; version: number; scene?: unknown; updated_by_name?: string }
      return d.ok ? { ok: true, version: d.version } : { ok: false, version: d.version, scene: readScene(d.scene), updated_by_name: d.updated_by_name || '팀원' }
    },
    async boardPulse(id) {
      const r = await sb.from('project_boards').select('version,preview_want,preview_at,preview_version,preview_page').eq('id', id).maybeSingle()
      if (r.error || !r.data) return null
      const d = r.data as { version: number; preview_want: { at?: string; page?: string | null } | null; preview_at: string | null; preview_version: number | null; preview_page: string | null }
      return { version: Number(d.version), want: d.preview_want?.at ? { at: d.preview_want.at, page: d.preview_want.page ?? null } : null, previewAt: d.preview_at, previewVersion: d.preview_page ? null : d.preview_version }
    },
    async putBoardPreview(id, blob, version, page) {
      const path = `${id}/preview-${Date.now().toString(36)}.jpg`
      const up = await sb.storage.from('project-boards').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
      if (up.error) throw new ApiError(up.error.message)
      fail((await sb.rpc('board_preview_put', { p_id: id, p_path: path, p_version: version, p_page: page })).error)
      // 지난 미리보기는 지움 — 보드를 열 때마다 한 장씩 쌓였음 (지울 권한이 없는 서버면 그대로 둠 · 붙인 사진은 건드리지 않음)
      try {
        const [cur, old] = await Promise.all([
          sb.from('project_boards').select('preview_path').eq('id', id).maybeSingle(),
          sb.storage.from('project-boards').list(id, { search: 'preview-', limit: 100 }),
        ])
        const keep = ((cur.data as { preview_path?: string | null } | null)?.preview_path ?? '').slice(id.length + 1)
        const drop = stalePreviews((old.data ?? []).map(o => o.name), path.slice(id.length + 1), keep)
        if (drop.length) await sb.storage.from('project-boards').remove(drop.map(n => `${id}/${n}`))
      } catch { /* 다음에 올릴 때 다시 */ }
    },
    async uploadBoardFile(path, blob) {
      const r = await sb.storage.from('project-boards').upload(path, blob, { contentType: blob.type || 'image/png', upsert: false })
      if (r.error && !/exists/i.test(r.error.message)) throw new ApiError(`사진을 올리지 못했습니다: ${r.error.message}`)
    },
    async downloadBoardFile(path) {
      const r = await sb.storage.from('project-boards').download(path)
      if (r.error || !r.data) throw new ApiError('사진을 받지 못했습니다.')
      return r.data
    },
    openBridge: async () => { const m = await import('./figmaBridgeRoom'); return (code, me, on) => m.openBridgeRoom(sb, code, me, on) },
    watchCursors: (liveKey, who, on) => openCursorRoom(sb, liveKey, who, on),
    watchBoard(id, who, on) {
      // 비공개 방송 · 접속 표시: 팀원만 (realtime.messages 정책 board_live_*). 실패하면 조용히 '혼자 보기'로.
      try {
        const ch = sb.channel(`board:${id}`, { config: { private: true, presence: { key: who.id } } })
        const peers = () => {
          const seen = new Map<string, BoardPeer>()
          for (const list of Object.values(ch.presenceState() as Record<string, { id?: string; name?: string }[]>)) for (const p of list) if (p.id && p.name) seen.set(p.id, { id: p.id, name: p.name })
          on.peers([...seen.values()])
        }
        ch.on('presence', { event: 'sync' }, peers)
          .on('broadcast', { event: 'saved' }, ({ payload }) => {
            const p = payload as { id?: string; name?: string; version?: number }
            if (p?.id && typeof p.version === 'number') on.saved({ id: p.id, name: p.name ?? '팀원', version: p.version })
          })
          .subscribe(status => { if (status === 'SUBSCRIBED') void ch.track({ id: who.id, name: who.name }).catch(() => undefined) })
        return {
          saved: version => { void ch.send({ type: 'broadcast', event: 'saved', payload: { id: who.id, name: who.name, version } }).catch(() => undefined) },
          close: () => { void sb.removeChannel(ch) },
        }
      } catch {
        on.peers([who])
        return { saved() {}, close() {} }
      }
    },
  }
}

/** 체험 모드: 자료를 두지 않음 (대표 지시 '목업은 올리지 마') */
export function createDemoBoardApi(): BoardApi {
  // 화면 확인용: 개발 서버에서 VITE_BOARD_HARNESS=1 일 때만 메모리에 보드를 둠 (배포 묶음에는 늘 꺼짐)
  if (import.meta.env?.DEV && import.meta.env?.VITE_BOARD_HARNESS === '1') return memoryBoardApi()
  const none = async (): Promise<never> => { throw new ApiError('위클리 보드는 운영 계정에서만 쓸 수 있습니다.') }
  return {
    ...createDemoNoteApi(false),
    ...createDemoBoardExtraApi().api,
    async listBoards() { return [] },
    async listBoardTemplates() { return [] },
    async listAllBoards() { return [] },
    async getBoard() { return null },
    createBoard: none, copyBoard: none, renameBoard: none, deleteBoard: none, saveBoard: none, uploadBoardFile: none, downloadBoardFile: none,
    watchBoard(_id, who, on) { queueMicrotask(() => on.peers([who])); return { saved() {}, close() {} } },
  }
}

function memoryBoardApi(): BoardApi {
  const boards = new Map<string, { board: ProjectBoard; scene: BoardScene }>()
  const files = new Map<string, Blob>()
  const now = () => new Date().toISOString()
  // 시험 도구가 넣어 둔 그림(AI 연결이 만든 요소가 편집기에서 제대로 그려지는지 확인용)
  const fx = (globalThis as { __WKLY_BOARD_FIXTURE?: BoardScene }).__WKLY_BOARD_FIXTURE
  if (fx) boards.set('harness-ai', { board: { id: 'harness-ai', project_id: (globalThis as { __WKLY_BOARD_FIXTURE_PROJECT?: string }).__WKLY_BOARD_FIXTURE_PROJECT ?? null, title: '[시험] AI 가 그린 보드', version: 1, created_by: null, updated_by: null, created_at: now(), updated_at: now() }, scene: fx })
  // 두 화면 동시 편집 시험: 시험 도구가 '서버' 하나를 두 브라우저에 함께 물림 (읽기 · 버전 확인 · 버전이 맞을 때만 저장 — 운영의 board_save 와 같은 약속)
  const remote = (globalThis as { __WKLY_BOARD_REMOTE?: { get(id: string): Promise<{ scene: unknown; version: number } | null>; version(id: string): Promise<number | null>; save(id: string, scene: BoardScene, version: number): Promise<{ ok: boolean; version: number; scene?: unknown }> } }).__WKLY_BOARD_REMOTE
  ;(globalThis as { __WKLY_BOARD_OUTSIDE_SAVE?: (id: string, scene: BoardScene) => void }).__WKLY_BOARD_OUTSIDE_SAVE = (id, scene) => { const b = boards.get(id); if (b) { b.scene = scene; b.board = { ...b.board, version: b.board.version + 1 } } }
  const notes = createDemoNoteApi(true)
  const extra = createDemoBoardExtraApi((kind, id, data) => { const b = boards.get(id); if (kind === 'board' && b) { b.scene = { ...(data as BoardScene), elements: (data as BoardScene).elements.map(e => ({ ...e, version: e.version + 1000 })) }; b.board = { ...b.board, version: b.board.version + 1 } } },
    q => [...boards.values()].filter(b => b.board.title.includes(q) || b.scene.elements.some(e => String(e.text ?? '').includes(q))).map(b => ({ kind: '보드', id: b.board.id, board_id: b.board.id, title: b.board.title, sub: '공통 보드', snippet: String(b.scene.elements.find(e => String(e.text ?? '').includes(q))?.text ?? ''), updated_at: b.board.updated_at })))
  return {
    ...notes,
    ...extra.api,
    async listBoards(projectId) { return [...boards.values()].filter(b => !b.board.is_template && b.board.project_id === projectId).map(b => ({ ...b.board, count: b.scene.elements.length })) },
    async listBoardTemplates() { return [...boards.values()].filter(b => b.board.is_template).map(b => ({ ...b.board, count: b.scene.elements.length })) },
    async listAllBoards() { return [...boards.values()].map(b => ({ ...b.board, count: b.scene.elements.length })) },
    async copyBoard(srcId, target) {
      const src = boards.get(srcId)
      const board: ProjectBoard = { id: `harness-${boards.size + 1}`, project_id: target.template ? null : target.projectId, is_template: !!target.template, title: boardTitle(target.title), version: 1, created_by: null, updated_by: null, created_at: now(), updated_at: now() }
      boards.set(board.id, { board, scene: src ? JSON.parse(JSON.stringify(src.scene)) : { elements: [], files: {} } })
      return board.id
    },
    async boardVersion(id) { return remote ? remote.version(id) : boards.get(id)?.board.version ?? null },
    async boardFigmaLinks(id) { return boards.get(id)?.board.figma_links ?? [] },
    async setBoardFigmaLinks(id, links) { const b = boards.get(id); if (b) b.board = { ...b.board, figma_links: links } },
    async getBoard(id) {
      const b = boards.get(id)
      if (remote && b) { const r = await remote.get(id); return r ? { board: { ...b.board, version: r.version, live_key: 'f'.repeat(64) }, scene: readScene(r.scene) } : null }
      return b ? { board: { ...b.board, live_key: 'f'.repeat(64) }, scene: b.scene } : null
    },
    openBridge: async () => (await import('./figmaBridgeRoom')).openDemoBridgeRoom,
    // 화면 확인용: 지어낸 [시험] 상대 커서 두 개가 천천히 움직임
    watchCursors(_k, _who, on) {
      let n = 0
      const tick = () => { n++; on.cursors([{ id: 'guest:t1', name: '[시험] 김담당 (거래처)', x: 260 + 40 * Math.sin(n / 3), y: 180 + 30 * Math.cos(n / 3), at: Date.now() }, { id: 'u:t2', name: '[시험] 이팀원', x: 520, y: 320 + 20 * Math.sin(n / 2), at: Date.now() }]) }
      const t = window.setInterval(tick, 400)
      return { move() {}, saved() {}, close() { window.clearInterval(t) } }
    },
    async createBoard(projectId, title) {
      const board: ProjectBoard = { id: `harness-${boards.size + 1}`, project_id: projectId, title: boardTitle(title), version: 1, created_by: null, updated_by: null, created_at: now(), updated_at: now() }
      boards.set(board.id, { board, scene: { elements: [], files: {} } })
      return board
    },
    async renameBoard(id, title) { const b = boards.get(id); if (b) b.board.title = boardTitle(title) },
    async deleteBoard(id) { const b = boards.get(id); boards.delete(id); if (b) extra.trash('board', id, id, b.board.title, () => boards.set(id, b)) },
    async saveBoard(id, scene, version) {
      const b = boards.get(id)
      if (!b) throw new ApiError('없음')
      if (remote) { const r = await remote.save(id, scene, version); return r.ok ? { ok: true, version: r.version } : { ok: false, version: r.version, scene: readScene(r.scene), updated_by_name: '다른 화면' } }
      if (b.board.version !== version) return { ok: false, version: b.board.version, scene: b.scene, updated_by_name: '팀원' }
      if (b.scene.elements.length) extra.keep('board', id, b.board.title, b.scene, b.board.version)
      b.scene = scene; b.board.version++; b.board.updated_at = now()
      return { ok: true, version: b.board.version }
    },
    async uploadBoardFile(path, blob) { files.set(path, blob) },
    async downloadBoardFile(path) { return files.get(path) ?? new Blob() },
    watchBoard(_id, who, on) { queueMicrotask(() => on.peers([who])); return { saved() {}, close() {} } },
  }
}

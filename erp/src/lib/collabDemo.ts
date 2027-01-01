// 체험 모드의 외부 협업방 · 공유한 위클리 보드 (2026-12-31) — 사람 · 회사 · 글은 모두 지어낸 것. 처음 부를 때만 불러옴
import { ApiError } from './api'
import type { BoardScene } from './board'
import type { ProjectBoard } from './boardApi'
import type { CollabApi, CollabBoardShare } from './collabApi'
import type { DemoBoards } from './collabDemoNames'
import type { CollabEvent, CollabGuest, CollabLink, CollabMessage, CollabRoom } from './types'

const ago = (min: number) => new Date(Date.now() - min * 60e3).toISOString()
const ahead = (days: number) => new Date(Date.now() + days * 86400e3).toISOString()
const day = (days: number) => new Date(Date.now() + days * 86400e3 + 9 * 3600e3).toISOString().slice(0, 10)
const uuid = (n: number) => `d3300000-0000-4000-8000-${String(n).padStart(12, '0')}`
const el = (id: string, x: number, y: number, more: Record<string, unknown>) => ({ id, x, y, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...more })
const box = (id: string, x: number, y: number, width: number, height: number, bg: string) => el(id, x, y, { type: 'rectangle', width, height, backgroundColor: bg })
const words = (id: string, x: number, y: number, text: string, fontSize = 20) => el(id, x, y, { type: 'text', width: text.length * fontSize * 0.9, height: fontSize * 1.25, text, originalText: text, fontSize, fontFamily: 2, textAlign: 'left', verticalAlign: 'top', containerId: null, autoResize: true, lineHeight: 1.25 })
const sceneOf = (elements: unknown[]) => ({ elements, files: {} }) as unknown as BoardScene
const same = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** 체험 보드의 미리보기: 네모와 글만 간단히 */
const picture = (s: BoardScene) => {
  const els = (s.elements as unknown as { type: string; x: number; y: number; width: number; height: number; backgroundColor: string; text?: string; fontSize?: number; isDeleted?: boolean }[]).filter(e => !e.isDeleted)
  const esc = (t: string) => t.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)
  const x = Math.min(...els.map(e => e.x)) - 24, y = Math.min(...els.map(e => e.y)) - 24
  const w = Math.max(...els.map(e => e.x + e.width)) + 24 - x, h = Math.max(...els.map(e => e.y + e.height)) + 24 - y
  const body = els.map(e => (e.type === 'text' ? `<text x="${e.x}" y="${e.y + (e.fontSize ?? 20)}" font-size="${e.fontSize ?? 20}" font-family="sans-serif" fill="#1e1e1e">${esc(e.text ?? '')}</text>` : `<rect x="${e.x}" y="${e.y}" width="${e.width}" height="${e.height}" fill="${e.backgroundColor === 'transparent' ? 'none' : e.backgroundColor}" stroke="#1e1e1e"/>`)).join('')
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}">${body}</svg>`)}`
}

/** who = 지금 들어온 팀원 · staff = 글을 써 둔 팀원 · project = 방을 둘 프로젝트 */
export function createCollabDemo(who: () => string, staff: string, project: string | null): { collab: CollabApi; boards: DemoBoards } {
  const pid = project ?? 'none'
  let n = 100
  const next = () => uuid(++n)
  const ROOM = uuid(1), G1 = uuid(11), G2 = uuid(12), G3 = uuid(13), B1 = uuid(21), B2 = uuid(22), B3 = uuid(23)
  const rooms: CollabRoom[] = [{ id: ROOM, project_id: pid, title: '예시 매장 발주처방', intro: '문의와 자료는 이 방에 남겨 주세요.', drive_folder_id: null, closed_at: null, created_by: staff, created_at: ago(9000), company: null }]
  const g = (id: string, name: string, more: Partial<CollabGuest>): CollabGuest => ({ id, room_id: ROOM, name, org: '예시상점', role: '발주처', can_upload: true, expires_at: ahead(45), revoked_at: null, last_seen_at: null, read_upto: 0, invited_by: staff, created_at: ago(8000), ...more })
  const guests: CollabGuest[] = [g(G1, '나예시 과장', { last_seen_at: ago(0), read_upto: 3 }), g(G2, '도보기 대리', {}), g(G3, '하샘플 팀장', { org: '샘플시공', role: '협력사' })]
  const link = (id: number, guest_id: string, more: Partial<CollabLink>): CollabLink => ({ id: uuid(id), guest_id, pending: true, invite_expires_at: ahead(9), device: null, created_at: ago(7000), redeemed_at: null, last_seen_at: null, revoked_at: null, ...more })
  const links: CollabLink[] = [link(31, G1, { pending: false, device: '아이폰 · 카카오톡', redeemed_at: ago(3000), last_seen_at: ago(0) }), link(32, G2, {}), link(33, G3, { invite_expires_at: ago(4000) })]
  const m = (id: number, by: { user_id?: string; guest_id?: string }, body: string, min: number): CollabMessage => ({ id, room_id: ROOM, user_id: by.user_id ?? null, guest_id: by.guest_id ?? null, body, files: [], created_at: ago(min), deleted_at: null })
  const messages: CollabMessage[] = [
    m(1, { user_id: staff }, '안녕하세요. 이 방에서 일정과 자료를 함께 나누겠습니다.', 2900),
    m(2, { guest_id: G1 }, '네, 반갑습니다. 카운터 위치는 언제 정하면 될까요?', 1500),
    m(3, { user_id: staff }, '위클리 보드에 두 가지 안을 올려 두었습니다. 보시고 바로 표시해 주세요.', 90),
    m(4, { guest_id: G1 }, 'B안이 좋아 보입니다. 보드에 메모를 남겼습니다.', 6),
    m(5, { guest_id: G1 }, '창가 쪽 콘센트 자리도 확인 부탁드립니다.', 4),
  ]
  const events: CollabEvent[] = [{ id: uuid(41), room_id: ROOM, kind: '미팅', title: '카운터 위치 확정', day: day(3), end_day: null, start_time: '14:00', place: '현장', note: null }]
  const reads = new Map<string, number>()
  const boards = new Map<string, { board: ProjectBoard; scene: BoardScene }>()
  const put = (id: string, project_id: string | null, title: string, elements: unknown[], min = 0) => {
    const board: ProjectBoard = { id, project_id, title, version: 1, created_by: staff, updated_by: staff, created_at: ago(min), updated_at: ago(min) }
    boards.set(id, { board, scene: sceneOf(elements) })
    return board
  }
  put(B1, pid, '카운터 배치 A · B안', [words('t0', 40, 20, '카운터 배치 비교', 28), box('r1', 40, 90, 340, 200, '#f1f1ef'), words('t1', 60, 110, 'A안: 입구 정면'), box('r2', 430, 90, 340, 200, '#e4e4e1'), words('t2', 450, 110, 'B안: 창가 쪽'), words('t3', 40, 320, '의견을 보드에 바로 적어 주세요.')], 40)
  put(B2, pid, '내부 검토 메모', [words('n0', 40, 20, '팀원만 보는 보드입니다.', 24)], 600)
  put(B3, null, '공간 아이디어 모음', [words('c0', 40, 20, '프로젝트가 아직 없는 공통 보드입니다.', 24)], 900)
  let shares: CollabBoardShare[] = [{ room_id: ROOM, board_id: B1, can_edit: true }]
  const listed = (b: { board: ProjectBoard; scene: BoardScene }): ProjectBoard => ({ ...b.board, count: b.scene.elements.length, preview_path: `${b.board.id}/${b.board.version}` })
  const newest = (a: { board: ProjectBoard }, b: { board: ProjectBoard }) => b.board.updated_at.localeCompare(a.board.updated_at)
  const token = () => `Demo${'0123456789abcdefghijklmnopqrstuvwxyz'.repeat(2)}`.slice(0, 43)
  const none = async (): Promise<never> => { throw new ApiError('체험 모드에서는 파일을 주고받지 않습니다.') }
  const collab: CollabApi = {
    async listCollab(projectId) {
      const mine = rooms.filter(r => r.project_id === projectId), ids = new Set(mine.map(r => r.id))
      return same({ rooms: mine, guests: guests.filter(x => ids.has(x.room_id)), events: events.filter(x => ids.has(x.room_id ?? '')) })
    },
    async listCollabMessages(roomId) { return same(messages.filter(x => x.room_id === roomId)) },
    async postCollabMessage(roomId, body) {
      const row: CollabMessage = { id: messages.length + 1, room_id: roomId, user_id: who(), guest_id: null, body: body.trim(), files: [], created_at: ago(0), deleted_at: null }
      messages.push(row)
      return same(row)
    },
    async hideCollabMessage(id) { const x = messages.find(v => v.id === id); if (x) x.deleted_at = ago(0) },
    async createCollabRoom(projectId, title, intro) {
      const room: CollabRoom = { id: next(), project_id: projectId, title, intro: intro ?? null, drive_folder_id: null, closed_at: null, created_by: who(), created_at: ago(0), company: null }
      rooms.push(room)
      return { room: same(room), folder_error: null }
    },
    async updateCollabRoom(id, patch) { Object.assign(rooms.find(r => r.id === id) ?? {}, patch) },
    async inviteCollabGuest(roomId, v) {
      const guest = g(next(), v.name, { room_id: roomId, org: v.org ?? null, role: v.role, can_upload: v.can_upload, expires_at: ahead(v.days), created_at: ago(0) })
      guests.push(guest)
      links.push({ ...link(0, guest.id, { invite_expires_at: ahead(Math.min(14, v.days)), created_at: ago(0) }), id: next() })
      return { guest: same(guest), token: token() }
    },
    async relinkCollabGuest(guestId) { links.push({ ...link(0, guestId, { invite_expires_at: ahead(14), created_at: ago(0) }), id: next() }); return token() },
    async updateCollabGuest(id, patch) { Object.assign(guests.find(x => x.id === id) ?? {}, patch) },
    async listCollabLinks(roomId) { const ids = new Set(guests.filter(x => x.room_id === roomId).map(x => x.id)); return same(links.filter(l => ids.has(l.guest_id))) },
    async revokeCollabLink(_roomId, linkId) { const l = links.find(x => x.id === linkId); if (l) { l.revoked_at = ago(0); l.pending = false } },
    async ensureCollabFolder() { return null },
    async listCollabFiles() { return { folder: false, files: [] } },
    collabUploadStart: none, collabUploaded: none, collabFileUrl: none,
    async saveCollabEvent(e) {
      const old = events.find(x => x.id === e.id)
      const row: CollabEvent = { id: old?.id ?? next(), room_id: e.room_id, kind: e.kind, title: e.title, day: e.day, end_day: e.end_day ?? null, start_time: e.start_time ?? null, place: e.place ?? null, note: e.note ?? null }
      if (old) Object.assign(old, row); else events.push(row)
      return same(row)
    },
    async deleteCollabEvent(id) { const i = events.findIndex(x => x.id === id); if (i >= 0) events.splice(i, 1) },
    async listCollabBoards(roomId) { return same(shares.filter(s => s.room_id === roomId)) },
    async setCollabBoard(roomId, boardId, share, canEdit = true) {
      shares = shares.filter(s => s.room_id !== roomId || s.board_id !== boardId)
      if (share) shares.push({ room_id: roomId, board_id: boardId, can_edit: canEdit })
    },
    async listCollabGuests(roomId) {
      const x = guests.find(v => v.id === G1)
      if (x) x.last_seen_at = ago(0)
      return same(guests.filter(v => v.room_id === roomId))
    },
    async listBoardRooms(boardId) { return same(shares.filter(s => s.board_id === boardId).flatMap(s => { const room = rooms.find(r => r.id === s.room_id && !r.closed_at); return room ? [{ room, can_edit: s.can_edit }] : [] })) },
    async collabUnread() {
      const out: Record<string, number> = {}
      for (const x of messages) if (x.guest_id && !x.deleted_at && x.room_id && x.id > (reads.get(`${who()}:${x.room_id}`) ?? 3)) out[x.room_id] = (out[x.room_id] ?? 0) + 1
      return out
    },
    async markCollabRead(roomId, userId, upto) { reads.set(`${userId}:${roomId}`, upto) },
    async moveBoardToProject(boardId, projectId) { const b = boards.get(boardId); if (b) b.board = { ...b.board, project_id: projectId } },
  }
  return {
    collab,
    boards: {
      async listBoards(projectId) { return [...boards.values()].filter(b => b.board.project_id === projectId && !b.board.is_template).sort(newest).map(listed) },
      async listAllBoards() { return [...boards.values()].sort(newest).map(listed) },
      async boardPreviews(paths) { return Object.fromEntries(paths.flatMap(p => { const b = boards.get(p.split('/')[0]); return b ? [[p, picture(b.scene)]] : [] })) },
      async copyBoard(srcId, t) {
        const b = boards.get(srcId)
        if (!b) throw new ApiError('보드를 찾을 수 없습니다.')
        const made = put(next(), t.template ? null : t.projectId, t.title, same(b.scene.elements))
        made.is_template = !!t.template
        return made.id
      },
      async getBoard(id) { const b = boards.get(id); return b ? same(b) : null },
      async boardVersion(id) { return boards.get(id)?.board.version ?? null },
      async createBoard(projectId, title) { return put(next(), projectId, title.trim().slice(0, 60) || '새 보드', []) },
      async renameBoard(id, title) { const b = boards.get(id); if (b) b.board = { ...b.board, title } },
      async deleteBoard(id) { boards.delete(id); shares = shares.filter(s => s.board_id !== id) },
      async saveBoard(id, scene, version) {
        const b = boards.get(id)
        if (!b) throw new ApiError('보드를 찾을 수 없습니다.')
        if (b.board.version !== version) return { ok: false, version: b.board.version, scene: same(b.scene), updated_by_name: '다른 화면' }
        b.scene = same(scene)
        b.board = { ...b.board, version: version + 1, updated_at: ago(0) }
        return { ok: true, version: version + 1 }
      },
    },
  }
}

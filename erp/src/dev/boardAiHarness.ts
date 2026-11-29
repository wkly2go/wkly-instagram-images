// 개발 서버 전용(VITE_ADMIN_HARNESS=1) 지어낸 [시험] 자료 — 배포 묶음에 안 들어감
import type { BoardAiBackup, BoardAiKey } from '../lib/boardAiApi'
const iso = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
export const KEYS: BoardAiKey[] = [
  { id: 'k1', name: '[시험] 대표 Claude', can_write: true, created_at: iso(30), created_by: '[시험] 관리자', last_used_at: iso(1), calls: 42, revoked_at: null, projects: [], scoped: false },
  { id: 'k2', name: '[시험] 제안서 전용', can_write: true, created_at: iso(5), created_by: '[시험] 관리자', last_used_at: null, calls: 0, revoked_at: null, projects: ['AR0000-01 [시험] 팝업 제안'], scoped: true },
]
export const BACKUPS: BoardAiBackup[] = [
  { board: 'b1', title: '[시험] 제안 보드', project: 'AR0000-01 [시험] 팝업 제안', version: 14, last: iso(1), copies: [
    { hour: iso(1), version: 12, elements: 38, by: '[시험] 대표 Claude' }, { hour: iso(3), version: 9, elements: 31, by: '[시험] 대표 Claude' } ] },
]

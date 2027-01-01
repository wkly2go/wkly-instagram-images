// 위클리 보드 목록 규칙 (2027-01-01 대표 '화이트보드를 사용성 높게 만들어') — 화면과 시험이 같이 씀
import type { ProjectBoard } from './boardApi'

export type BoardTab = '전체' | '공통' | '프로젝트' | '템플릿' | '노트'
type Named = { id: string; label: string }

/** 이름이나 프로젝트 이름에 찾는 말이 모두 있는 보드 (띄어쓰기로 나눈 낱말 모두 · 대소문자와 한글 풀어쓰기 차이 무시) */
export function findBoards(boards: ProjectBoard[], q: string, projectLabel: (id: string) => string): ProjectBoard[] {
  const norm = (s: string) => s.normalize('NFC').toLowerCase()
  const words = norm(q).split(/\s+/).filter(Boolean)
  if (!words.length) return boards
  return boards.filter(b => { const t = norm(`${b.title} ${b.project_id ? projectLabel(b.project_id) : '공통'}`); return words.every(w => t.includes(w)) })
}

/** 탭에 보일 보드: 전체 = 템플릿을 뺀 모두 (최근에 고친 것부터) */
export function boardsOf(tab: BoardTab, boards: ProjectBoard[]): ProjectBoard[] {
  const list = boards.filter(b => (tab === '템플릿' ? b.is_template : !b.is_template && (tab === '공통' ? !b.project_id : tab === '프로젝트' ? !!b.project_id : tab === '전체')))
  return [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

/** 프로젝트별로 묶음 — 최근에 고친 보드가 있는 프로젝트부터. 지워졌거나 볼 수 없는 프로젝트의 보드도 빠뜨리지 않음 */
export function groupByProject(boards: ProjectBoard[], projects: Named[]): { id: string; label: string; boards: ProjectBoard[] }[] {
  const names = new Map(projects.map(p => [p.id, p.label]))
  const out = new Map<string, { id: string; label: string; boards: ProjectBoard[] }>()
  for (const b of boardsOf('프로젝트', boards)) {
    const id = names.has(b.project_id!) ? b.project_id! : ''
    const g = out.get(id) ?? { id, label: names.get(id) ?? '프로젝트를 찾을 수 없음', boards: [] }
    g.boards.push(b); out.set(id, g)
  }
  return [...out.values()]
}

/** 새 보드 이름을 비워 두었을 때: '공통 보드 3' — 이미 있는 번호와 겹치지 않게 (지운 보드가 있으면 개수로는 겹쳤음) */
export function nextBoardTitle(base: string, boards: Pick<ProjectBoard, 'title'>[]): string {
  const used = new Set(boards.map(b => b.title))
  let n = boards.length + 1
  while (used.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

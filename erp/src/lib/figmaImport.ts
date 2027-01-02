// 피그마 불러오기 창의 파일 고르기: 이 보드에 연결된 파일과 새로 가져올 파일을 나눔 (2027-01-02 · 시험 tests/figma-objects.test.ts)
import type { FigmaLink } from './figmaLink.ts'

interface FileLike { id: string; project_id: string; file_key: string; title: string; url: string }
export interface ImportGroup { label: string; options: { id: string; label: string }[] }
/** first = 처음 골라 둘 것: 이 보드에 연결된 파일 → 이 프로젝트의 파일 → 없음(다른 프로젝트 파일을 저절로 골라 두지 않음) */
export function importGroups(files: readonly FileLike[], links: readonly FigmaLink[], projectId: string | null, projName: (id: string) => string): { groups: ImportGroup[]; first: string | null } {
  const keys = [...new Set(links.map(l => l.key))]
  const linked = keys.map(k => {
    const f = files.find(v => v.file_key === k && v.project_id === projectId) ?? files.find(v => v.file_key === k)
    const l = links.find(v => v.key === k)!
    return { id: f?.id ?? `link:${k}`, label: f?.title || l.title || '피그마 파일' }
  })
  const rest = files.filter(f => !keys.includes(f.file_key))
  const own = rest.filter(f => !!projectId && f.project_id === projectId), other = rest.filter(f => !projectId || f.project_id !== projectId)
  const groups: ImportGroup[] = [
    { label: '이 보드에 연결된 파일', options: linked },
    { label: '새로 가져올 파일 · 이 프로젝트', options: own.map(f => ({ id: f.id, label: f.title || f.url })) },
    { label: '새로 가져올 파일 · 다른 프로젝트', options: other.map(f => ({ id: f.id, label: `${projName(f.project_id) ? `${projName(f.project_id)} · ` : ''}${f.title || f.url}` })) },
  ].filter(g => g.options.length)
  return { groups, first: linked[0]?.id ?? own[0]?.id ?? null }
}

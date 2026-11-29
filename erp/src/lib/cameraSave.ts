// 2026-11-29 대표 '하단에 카메라를 넣고 사진을 찍으면 폴더에 자동저장되고 자동 분류': naming rules for phone camera shots.
// Saved under the 취재 자료 folder as <YYMMDD>_<분류>/원본/<YYMMDD>_<HHMMSS>[_n].<ext> — same layout the 취재 자료 upload uses.
const kst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString()
const clean = (s: string) => s.replace(/[\\/:*?"<>|\r\n\t]+/g, '·').replace(/\s+/g, ' ').trim()

export const CAMERA_PROJECT_KEY = 'wkly-camera-project'

/** 분류 이름: 프로젝트가 있으면 '연번 이름', 없으면 '<이름> 현장 사진' */
export function cameraLabel(project: { code?: string | null; name: string } | null, who: string): string {
  const label = project ? clean(project.code ? `${project.code} ${project.name}` : project.name) : `${clean(who) || '팀원'} 현장 사진`
  return label.slice(0, 60)
}

export function cameraFolder(ms: number, label: string): string {
  return `${kst(ms).slice(2, 10).replace(/-/g, '')}_${label}`
}

export function cameraFileName(ms: number, original: string, index = 0): string {
  const iso = kst(ms)
  const ext = (/\.([A-Za-z0-9]{2,5})$/.exec(original)?.[1] ?? 'jpg').toLowerCase()
  return `${iso.slice(2, 10).replace(/-/g, '')}_${iso.slice(11, 19).replace(/:/g, '')}${index ? `_${index + 1}` : ''}.${ext}`
}

/** 주소가 프로젝트 화면이면 그 프로젝트로 분류 (/projects?id=…) */
export function projectFromUrl(pathname: string, search: string): string | null {
  if (!pathname.startsWith('/projects')) return null
  return new URLSearchParams(search).get('id')
}

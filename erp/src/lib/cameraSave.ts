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

/** 프로젝트 드라이브 '03.현장일보/01.현장사진' 아래 날짜 폴더 이름의 날짜 부분 (YYMMDD · KST) */
export const siteDay = (ms: number) => kst(ms).slice(2, 10).replace(/-/g, '')

/** 드라이브 폴더가 연결된 프로젝트인가 (그 프로젝트 폴더의 현장사진 폴더로 저장) */
export const hasDriveFolder = (p: { drive_url?: string | null } | null | undefined) => !!p?.drive_url && /\/folders\/[A-Za-z0-9_-]{10,}/.test(p.drive_url)

export function cameraFolder(ms: number, label: string): string {
  return `${kst(ms).slice(2, 10).replace(/-/g, '')}_${label}`
}

/** extension for a clip whose name has none (phone camcorders sometimes hand over 'blob') */
const VIDEO_EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp', 'video/x-matroska': 'mkv' }

export const isVideo = (f: { type: string; name: string }) => f.type.startsWith('video/') || (!f.type && /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(f.name))

/** '사진 2장' · '영상 1개' · '사진 2장 · 영상 1개' */
export function shotCount(files: { type: string; name: string }[]): string {
  const v = files.filter(isVideo).length
  const p = files.length - v
  return [p ? `사진 ${p}장` : '', v ? `영상 ${v}개` : ''].filter(Boolean).join(' · ')
}

export function cameraFileName(ms: number, original: string, index = 0, mime = ''): string {
  const iso = kst(ms)
  const base = mime.split(';')[0].trim().toLowerCase()
  const ext = (/\.([A-Za-z0-9]{2,5})$/.exec(original)?.[1] ?? VIDEO_EXT[base] ?? (base.startsWith('video/') ? 'mp4' : 'jpg')).toLowerCase()
  return `${iso.slice(2, 10).replace(/-/g, '')}_${iso.slice(11, 19).replace(/:/g, '')}${index ? `_${index + 1}` : ''}.${ext}`
}

/** 주소가 프로젝트 화면이면 그 프로젝트로 분류 (/projects?id=…) */
export function projectFromUrl(pathname: string, search: string): string | null {
  if (!pathname.startsWith('/projects')) return null
  return new URLSearchParams(search).get('id')
}

/**
 * 2026-12-12 대표 '현장사진 촬영한 모든 사진이 업로드 가능하게': photos picked from the phone album can be from
 * earlier days, so a batch is split by the KST day each file was taken (lastModified · a missing or future time
 * counts as now). Each day goes to its own <YYMMDD>_<분류> folder · newest day first, files in shooting order.
 */
export function shotDays<F extends { lastModified?: number }>(files: F[], now: number): { ms: number; files: F[] }[] {
  const when = (f: F) => (f.lastModified && f.lastModified > 0 && f.lastModified <= now + 60_000 ? f.lastModified : now)
  const days = new Map<string, { ms: number; files: F[] }>()
  for (const f of [...files].sort((a, b) => when(a) - when(b))) {
    const ms = when(f)
    const key = kst(ms).slice(0, 10)
    const d = days.get(key)
    if (d) d.files.push(f)
    else days.set(key, { ms, files: [f] })
  }
  return [...days.values()].sort((a, b) => b.ms - a.ms)
}

/** 'YYYY-MM-DD' (KST) for field_uploads.shot_on */
export const shotOn = (ms: number) => kst(ms).slice(0, 10)

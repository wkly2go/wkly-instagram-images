// 2026-11-29 대표 '하단에 카메라를 넣고 사진을 찍으면 폴더에 자동저장되고 자동 분류': naming rules for phone camera shots.
// Saved under the 취재 자료 folder as <YYMMDD>_<분류>/원본/<YYMMDD>_<HHMMSS>[_n].<ext> — same layout the 취재 자료 upload uses.
const kst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString()
const clean = (s: string) => s.replace(/[\\/:*?"<>|\r\n\t]+/g, '·').replace(/\s+/g, ' ').trim()

export const CAMERA_PROJECT_KEY = 'wkly-camera-project'
/** stored when the user picks '프로젝트 없음' on purpose — an empty value means 'never chosen' and gets the recent project */
export const CAMERA_NO_PROJECT = '-'

/**
 * 2026-12-13 대표 '현장 사진은 각 프로젝트별 현장 사진 폴더에 저장하고 취재자료는 팝업 취재 자료야 구분해야해':
 *  - 현장 사진 = 프로젝트를 고른 촬영 → 그 프로젝트 드라이브의 03.현장일보/01.현장사진/<YYMMDD>_현장사진
 *  - 팝업 취재 자료 = 프로젝트 없이 고른 촬영 · 취재 자료 올리기 화면 → 취재 자료 폴더
 * 둘을 섞지 말 것. 휴대폰 '촬영'이 기록에 남기는 메모(서버 함수 field-photos-move/rules.ts 와 같아야 함 — 시험이 확인).
 */
export const CAMERA_MEMOS = ['휴대폰 카메라', '휴대폰 앨범']

/** 현장 사진 기록인가 (프로젝트 폴더에 있거나, 프로젝트가 정해진 휴대폰 촬영이라 곧 옮겨질 것) — 취재 자료 목록에서는 뺌 */
export const isFieldPhotoRow = (u: { in_project?: boolean | null; project_id: string | null; memo: string | null }) => !!u.in_project || (!!u.project_id && CAMERA_MEMOS.includes(u.memo ?? ''))

/** 분류 이름: 프로젝트가 있으면 '연번 이름'(현장 사진), 없으면 '<이름> 팝업 취재'(취재 자료 폴더) */
export function cameraLabel(project: { code?: string | null; name: string } | null, who: string): string {
  const label = project ? clean(project.code ? `${project.code} ${project.name}` : project.name) : `${clean(who) || '팀원'} 팝업 취재`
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

/**
 * 2026-12-13: a file can reach the drive while its record (field_uploads) fails — the network drops between the two, or the
 * page closes. The record is therefore written to this phone first and removed only after the server took it; leftovers are
 * sent again the next time the camera sheet opens. One entry per folder, files merged by id.
 */
export interface PendingRecord {
  shot_on: string
  memo: string | null
  project_id: string | null
  folder_id: string
  folder_url: string
  in_project: boolean
  files: { id: string; name: string; mime: string; size: number }[]
}
export const PENDING_KEY = 'wkly-field-pending'

export function pendingAdd(list: PendingRecord[], entry: PendingRecord): PendingRecord[] {
  const cur = list.find(x => x.folder_id === entry.folder_id)
  if (!cur) return [...list, entry]
  const ids = new Set(cur.files.map(f => f.id))
  return list.map(x => (x === cur ? { ...cur, ...entry, files: [...cur.files, ...entry.files.filter(f => !ids.has(f.id))] } : x))
}

export function pendingDrop(list: PendingRecord[], folderId: string, fileIds: string[]): PendingRecord[] {
  const gone = new Set(fileIds)
  return list.map(x => (x.folder_id === folderId ? { ...x, files: x.files.filter(f => !gone.has(f.id)) } : x)).filter(x => x.files.length)
}

export function pendingRead(raw: string | null): PendingRecord[] {
  try {
    const v = JSON.parse(raw ?? '[]') as PendingRecord[]
    return Array.isArray(v) ? v.filter(x => x && typeof x.folder_id === 'string' && Array.isArray(x.files) && x.files.length) : []
  } catch {
    return []
  }
}

/**
 * 분류를 한 번도 고르지 않은 휴대폰의 기본 프로젝트: 내가 36시간 안에 올린 프로젝트 (가장 최근 것).
 * 남이 올린 프로젝트는 따라가지 않음 — 다른 일을 찍는 사람의 사진이 그 현장 폴더로 들어가면 안 되므로.
 */
export function recentProject(rows: { project_id: string | null; uploaded_by: string | null; created_at: string; files?: { by?: string }[] | null }[], me: string, now: number): string | null {
  const fresh = rows.filter(r => r.project_id && now - Date.parse(r.created_at) < 36 * 3600_000)
  const mine = fresh.find(r => (r.files ?? []).some(f => f?.by === me) || (r.uploaded_by === me && !(r.files ?? []).some(f => f?.by)))
  return mine?.project_id ?? null
}

/** 'YYYY-MM-DD' (KST) for field_uploads.shot_on */
export const shotOn = (ms: number) => kst(ms).slice(0, 10)

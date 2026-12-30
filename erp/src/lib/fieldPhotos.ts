// 현장 사진 · 영상 보기 (2026-12-09 대표 지시 '현장사진 자료 인트라넷에서 확인 가능하게 만들어')
// 휴대폰 '촬영' · 취재 자료 올리기로 드라이브에 들어간 파일(field_uploads.files)을 인트라넷 안에서 바로 본다.
// 파일은 드라이브에만 있고(인트라넷에 사본을 두지 않음) 회사 계정 서버 열쇠로 이 브라우저에서만 받는다.
import type { FieldUpload, SiteFolderRow } from './types'

export type FieldFile = FieldUpload['files'][number]
export type FieldKind = 'image' | 'video' | 'other'

const API = 'https://www.googleapis.com/drive/v3/files/'

export const fieldKind = (mime: string): FieldKind => (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'other')

/** 원본 받기 주소 — 열쇠는 주소 대신 Authorization 머리말로 보낼 것(주소에 붙이면 드라이브가 거절) · 화면은 token '' 로 부르고 끝의 access_token 을 떼어 씀 */
export const fieldMediaUrl = (id: string, token: string) => `${API}${encodeURIComponent(id)}?alt=media&supportsAllDrives=true&access_token=${encodeURIComponent(token)}`

/** 썸네일 정보 주소 */
export const fieldThumbMetaUrl = (id: string) => `${API}${encodeURIComponent(id)}?fields=thumbnailLink&supportsAllDrives=true`

/** 드라이브 썸네일 크기 바꾸기 (=s220 → =s480) */
export const thumbSized = (link: string, px = 480) => (/=s\d+(-[a-z0-9-]+)?$/i.test(link) ? link.replace(/=s\d+(-[a-z0-9-]+)?$/i, `=s${px}`) : `${link}${link.includes('=') ? '' : `=s${px}`}`)

/** 보일 파일만 (사진 · 영상 먼저, 이름 순 = 찍은 시각 순) */
export function viewableFiles(files: FieldFile[]): FieldFile[] {
  return [...files].filter(f => f && f.id && fieldKind(f.mime) !== 'other').sort((a, b) => a.name.localeCompare(b.name))
}

/** 묶음 요약: '사진 12 · 영상 3' */
export function fieldCountLabel(files: FieldFile[]): string {
  const img = files.filter(f => fieldKind(f.mime) === 'image').length
  const vid = files.filter(f => fieldKind(f.mime) === 'video').length
  return countLabel(img, vid, files.length - img - vid)
}

export function countLabel(img: number, vid: number, other = 0): string {
  return [img && `사진 ${img}`, vid && `영상 ${vid}`, other && `기타 ${other}`].filter(Boolean).join(' · ') || '파일 없음'
}

/** 한 묶음에 올린 사람들 (처음 올린 사람 먼저 · 같은 사람은 한 번) */
export function uploaders(row: { uploaded_by: string | null; files?: FieldFile[] | null }): string[] {
  const ids = [row.uploaded_by, ...(row.files ?? []).map(f => f?.by ?? row.uploaded_by)].filter((x): x is string => !!x)
  return [...new Set(ids)]
}

/** 앞 · 뒤로 넘기기 (끝에서 돌아감) */
export const stepIndex = (i: number, d: number, n: number) => (n ? (i + d + n) % n : 0)

// ── 프로젝트 드라이브 폴더의 현장 사진 (2026-12-10 대표 '인트라넷에서 현장사진을 바로 볼 수 있도록 만들어')
// 현장 사진은 대부분 프로젝트 폴더 '03.현장일보/01.현장사진/…' · '04.준공사진' 등에 직접 들어가 있다(drive_index · 이미 5분마다 색인).
type IndexLike = { id: string; name: string; mime_type: string | null; parent_id?: string | null; path: string | null; size: number | null; modified_at?: string | null }

export interface SiteFolder {
  /** 드라이브 폴더 id */
  id: string
  /** 프로젝트 폴더 기준 폴더 경로 (NFC) */
  path: string
  /** 화면에 보일 이름 — 마지막 두 칸 ('01.현장사진 › 20261016') */
  label: string
  images: number
  videos: number
  /** 그날 묶음에 합칠 폴더만 · 나머지는 null (열 때 받음) */
  files: FieldFile[] | null
  /** 정렬용 날짜: 폴더 이름의 날짜(찍은 날), 없으면 가장 최근에 바뀐 날 */
  when: string
}

// 낱말을 바꾸면 DB 함수 site_photo_folders 도 함께 (시험 site-photo-folders-db 가 견줌)
const SITE_RE = /현장|준공|실측|시공/

/** 현장 사진 폴더인가 — 경로 칸 중 하나에 현장 · 준공 · 실측 · 시공이 들어 있으면 (맥 한글 이름 NFD 도 맞춤) */
export const isSiteFolder = (path: string | null) => !!path && SITE_RE.test(path.normalize('NFC'))

/** 브라우저가 원본을 못 그리는 사진(아이폰 HEIC) — 크게 볼 때도 드라이브 썸네일(큰 크기)로 */
export const needsThumbView = (mime: string, name: string) => /image\/hei[cf]/i.test(mime) || /\.hei[cf]$/i.test(name)

/** 폴더 이름의 날짜 (가장 안쪽 칸부터 · '20260430' · '260430_…' 처럼 날짜로 시작하는 칸) → YYYY-MM-DD */
export function pathDay(path: string): string | null {
  for (const part of path.split('/').reverse()) {
    const m = /^(?:20)?(\d{2})(\d{2})(\d{2})(?!\d)/.exec(part)
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return `20${m[1]}-${m[2]}-${m[3]}`
  }
  return null
}

/** 드라이브 파일 목록 → 폴더별 장수 (DB 함수 site_photo_folders 와 같은 셈 · 체험 모드가 씀) */
export function indexFolderRows(rows: IndexLike[]): SiteFolderRow[] {
  const by = new Map<string, SiteFolderRow>()
  for (const r of rows) {
    const mime = r.mime_type ?? ''
    if (fieldKind(mime) === 'other' || !r.parent_id || !isSiteFolder(r.path)) continue
    const path = (r.path ?? '').normalize('NFC')
    const g = by.get(r.parent_id) ?? { id: r.parent_id, path, images: 0, videos: 0, latest: null, files: DAY_FOLDER.test(path.split('/').pop() ?? '') ? [] : null }
    if (fieldKind(mime) === 'image') g.images++
    else g.videos++
    g.files?.push({ id: r.id, name: r.name.normalize('NFC'), mime, size: r.size ?? 0 })
    if (r.modified_at && r.modified_at > (g.latest ?? '')) g.latest = r.modified_at
    by.set(r.parent_id, g)
  }
  return [...by.values()]
}

/** 화면에 보일 폴더 (찍은 날이 최근인 것 먼저) */
export function siteFolders(rows: SiteFolderRow[]): SiteFolder[] {
  return rows
    .map(r => ({ id: r.id, path: r.path, label: r.path.split('/').slice(-2).join(' › '), images: r.images, videos: r.videos, files: r.files && viewableFiles(r.files), when: pathDay(r.path) ?? (r.latest ?? '').slice(0, 10) }))
    .sort((a, b) => b.when.localeCompare(a.when) || b.path.localeCompare(a.path))
}

/** 묶음 찾기: 띄어 쓴 낱말이 모두 든 것만 ('26.12.13' · '20261213' · 폴더 이름) */
export function bundleHit(text: string, words: string): boolean {
  const t = text.normalize('NFC').toLowerCase()
  return words.normalize('NFC').toLowerCase().split(/\s+/).every(w => t.includes(w))
}

/** 하루 묶음: 같은 날 찍은 사진 · 영상을 한 줄로 (2026-12-13 대표 '날자 중복 오류 수정해' · '두명이 촬영 … 모두') */
export interface DayGroup {
  /** YYYY-MM-DD */
  day: string
  place: string | null
  /** 올린 사람들 (처음 올린 사람 먼저) */
  who: string[]
  files: FieldFile[]
}

const DAY_FOLDER = /^(\d{2})(\d{2})(\d{2})_현장사진$/

/**
 * 프로젝트의 현장 사진을 날짜마다 한 묶음으로:
 *  - 같은 날의 올린 기록(field_uploads)은 폴더가 달라도(취재 자료 폴더 · 프로젝트 현장사진 폴더 · 첫 장만 따로 저장된 것) 하나로 합침
 *  - 프로젝트 드라이브의 '<YYMMDD>_현장사진' 폴더에 있는데 기록에 빠진 파일(기록이 실패했거나 드라이브에 직접 넣은 것)도 그 날짜에 넣음
 *  - 그 밖의 드라이브 현장 폴더(실측 · 준공 등)는 rest 로 따로 (기록에 있는 파일은 DB 함수가 세지 않음)
 */
export function dayGroups(
  rows: { shot_on: string; place?: string | null; uploaded_by: string | null; files?: FieldFile[] | null }[],
  folders: SiteFolder[],
): { days: DayGroup[]; rest: SiteFolder[] } {
  const by = new Map<string, DayGroup>()
  const seen = new Set<string>()
  const group = (day: string) => {
    let g = by.get(day)
    if (!g) by.set(day, (g = { day, place: null, who: [], files: [] }))
    return g
  }
  for (const r of rows) {
    const g = group(r.shot_on)
    if (!g.place && r.place) g.place = r.place
    for (const f of viewableFiles(r.files ?? [])) {
      const who = f.by ?? r.uploaded_by ?? undefined
      if (who && !g.who.includes(who)) g.who.push(who)
      if (seen.has(f.id)) continue
      seen.add(f.id)
      g.files.push(who ? { ...f, by: who } : f)
    }
  }
  const rest: SiteFolder[] = []
  for (const f of folders) {
    const m = DAY_FOLDER.exec(f.path.split('/').pop() ?? '')
    if (!m || !f.files) {
      rest.push(f)
      continue
    }
    const left = f.files.filter(x => !seen.has(x.id))
    if (!left.length) continue
    const g = group(`20${m[1]}-${m[2]}-${m[3]}`)
    for (const x of left) {
      seen.add(x.id)
      g.files.push(x)
    }
  }
  const days = [...by.values()].filter(g => g.files.length).map(g => ({ ...g, files: [...g.files].sort((a, b) => a.name.localeCompare(b.name)) }))
  return { days: days.sort((a, b) => b.day.localeCompare(a.day)), rest }
}

/** 브라우저가 재생할 때 쓸 형식 이름 — 아이폰 .mov(video/quicktime)는 그 이름으로 주면 크롬이 거절해서 mp4 로 알려 줌(속은 같은 H.264/HEVC) */
export const playableType = (mime: string) => (!mime || mime === 'video/quicktime' || mime === 'video/x-m4v' ? 'video/mp4' : mime)

/** 서비스 워커가 열쇠를 붙여 이어 받는 주소 (같은 주소 안 · 열쇠는 주소에 없음) */
export const streamUrl = (id: string, mime: string, size: number) =>
  `/__drive-media/${encodeURIComponent(id)}?type=${encodeURIComponent(playableType(mime))}${size > 0 ? `&size=${size}` : ''}`

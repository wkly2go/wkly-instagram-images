// 현장 사진 · 영상 보기 (2026-12-09 대표 지시 '현장사진 자료 인트라넷에서 확인 가능하게 만들어')
// 휴대폰 '촬영' · 취재 자료 올리기로 드라이브에 들어간 파일(field_uploads.files)을 인트라넷 안에서 바로 본다.
// 파일은 드라이브에만 있고(인트라넷에 사본을 두지 않음) 회사 계정 서버 열쇠로 이 브라우저에서만 받는다.
import type { FieldUpload } from './types'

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
  const other = files.length - img - vid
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
type IndexLike = { id: string; name: string; mime_type: string | null; path: string | null; size: number | null; modified_at?: string | null }

export interface SiteFolder {
  /** 프로젝트 폴더 기준 폴더 경로 (NFC) */
  path: string
  /** 화면에 보일 이름 — 마지막 두 칸 ('01.현장사진 › 20261016') */
  label: string
  files: FieldFile[]
  /** 가장 최근에 바뀐 시각 (폴더 정렬용) */
  latest: string
}

/** 현장 사진 폴더를 알아보는 낱말 — 서버에서 고를 때(listSiteIndex)도 같이 씀 */
export const SITE_WORDS = ['현장', '준공', '실측', '시공']
const SITE_RE = new RegExp(SITE_WORDS.join('|'))

/** 현장 사진 폴더인가 — 경로 칸 중 하나에 현장 · 준공 · 실측 · 시공이 들어 있으면 (맥 한글 이름 NFD 도 맞춤) */
export const isSiteFolder = (path: string | null) => !!path && SITE_RE.test(path.normalize('NFC'))

/** 브라우저가 원본을 못 그리는 사진(아이폰 HEIC) — 크게 볼 때도 드라이브 썸네일(큰 크기)로 */
export const needsThumbView = (mime: string, name: string) => /image\/hei[cf]/i.test(mime) || /\.hei[cf]$/i.test(name)

/** 드라이브 색인에서 현장 사진 · 영상만 폴더별로 (최근 폴더 먼저 · 폴더 안은 이름 순 = 찍은 순) */
export function siteFolders(rows: IndexLike[]): SiteFolder[] {
  const by = new Map<string, SiteFolder>()
  for (const r of rows) {
    const mime = r.mime_type ?? ''
    if (fieldKind(mime) === 'other' || !isSiteFolder(r.path)) continue
    const path = (r.path ?? '').normalize('NFC')
    const g = by.get(path) ?? { path, label: path.split('/').slice(-2).join(' › '), files: [], latest: '' }
    g.files.push({ id: r.id, name: r.name.normalize('NFC'), mime, size: r.size ?? 0 })
    if ((r.modified_at ?? '') > g.latest) g.latest = r.modified_at ?? ''
    by.set(path, g)
  }
  return [...by.values()]
    .map(g => ({ ...g, files: viewableFiles(g.files) }))
    .sort((a, b) => b.latest.localeCompare(a.latest) || b.path.localeCompare(a.path))
}

/**
 * 휴대폰 촬영분은 프로젝트 드라이브의 현장사진 폴더에 저장되고 올린 기록(field_uploads)도 남으므로(2026-12-13),
 * 드라이브 색인 쪽 폴더 목록에서는 이미 기록에 있는 파일을 빼 같은 사진이 두 번 보이지 않게 함. 빈 폴더는 목록에서 뺌
 */
export function withoutRecorded(folders: SiteFolder[], uploads: { files?: { id: string }[] | null }[]): SiteFolder[] {
  const seen = new Set(uploads.flatMap(u => (u.files ?? []).map(f => f.id)))
  if (!seen.size) return folders
  return folders.map(g => ({ ...g, files: g.files.filter(f => !seen.has(f.id)) })).filter(g => g.files.length)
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
 *  - 그 밖의 드라이브 현장 폴더(실측 · 준공 등)는 rest 로 따로 (기록에 있는 파일은 뺌)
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
    const left = f.files.filter(x => !seen.has(x.id))
    if (!m) {
      if (left.length) rest.push({ ...f, files: left })
      continue
    }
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

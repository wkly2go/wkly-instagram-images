// 현장 사진 · 영상 보기 (2026-12-09 대표 지시 '현장사진 자료 인트라넷에서 확인 가능하게 만들어')
// 휴대폰 '촬영' · 취재 자료 올리기로 드라이브에 들어간 파일(field_uploads.files)을 인트라넷 안에서 바로 본다.
// 파일은 드라이브에만 있고(인트라넷에 사본을 두지 않음) 회사 계정 서버 열쇠로 이 브라우저에서만 받는다.
import type { FieldUpload } from './types'

export type FieldFile = FieldUpload['files'][number]
export type FieldKind = 'image' | 'video' | 'other'

const API = 'https://www.googleapis.com/drive/v3/files/'

export const fieldKind = (mime: string): FieldKind => (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'other')

/** 원본 받기 주소 — <img> · <video> 가 그대로 쓰도록 열쇠를 주소에 (영상은 이어 받기라 큰 파일도 바로 재생) */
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

/** 앞 · 뒤로 넘기기 (끝에서 돌아감) */
export const stepIndex = (i: number, d: number, n: number) => (n ? (i + d + n) % n : 0)

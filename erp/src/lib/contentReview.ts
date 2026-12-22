// 콘텐츠 검수함 (2026-12-22 대표 지시 · 기획 '제작은 Claude · 맥 편집실, 인트라넷은 검수함 한 화면') — 규칙만 모음, 화면은 pages/Review.tsx
// 누가 승인할 수 있는지는 서버(content_review_*)도 같은 기준으로 다시 판단한다.

export type ReviewStatus = '검수 대기' | '수정 요청' | '승인' | '게시함' | '내림'
export type ReviewKind = '피드' | '릴스' | '스토리' | '홈페이지' | '기타'
export const REVIEW_KINDS: ReviewKind[] = ['피드', '릴스', '스토리', '홈페이지', '기타']
export const REVIEW_TABS: Exclude<ReviewStatus, '내림'>[] = ['검수 대기', '수정 요청', '승인', '게시함']
export const REVIEW_FILE_MAX = 100 * 1024 * 1024
export const REVIEW_FILES_MAX = 20

export interface ReviewFile { id: string; version: number; sort: number; name: string; mime: string; size: number; path: string | null; drive_file_id: string | null }
export interface ReviewNote { id: number; version: number; user_id: string | null; kind: '의견' | '수정 요청' | '승인' | '게시' | '올림'; body: string; file_id: string | null; at_sec: number | null; created_at: string }
export interface Review {
  id: string; title: string; kind: ReviewKind; caption: string; status: ReviewStatus; version: number
  created_by: string | null; drive_folder_id: string | null; posted_url: string | null; posted_at: string | null
  created_at: string; updated_at: string
  files: ReviewFile[]; notes: ReviewNote[]
}
export interface ReviewRoles { makers: string[]; reviewers: string[] }
export interface ReviewUpload { id: string; version: number; title: string; kind: ReviewKind; caption: string; files: File[] }

type Me = { id: string; role: string; is_agent?: boolean }
/** 이 사람이 검수자인지 (관리자는 늘 가능) */
export const isReviewer = (me: Me, roles: ReviewRoles) => !me.is_agent && (me.role === 'admin' || roles.reviewers.includes(me.id))
/** 지금 이 항목을 승인할 수 있는지 — 자기 것은 관리자만 */
export const canDecide = (me: Me, roles: ReviewRoles, r: Pick<Review, 'created_by'>) => isReviewer(me, roles) && (r.created_by !== me.id || me.role === 'admin')

export const filesOf = (r: Pick<Review, 'files'>, version: number) => r.files.filter(f => f.version === version).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'ko', { numeric: true }))
export const isVideo = (f: Pick<ReviewFile, 'mime'>) => f.mime.startsWith('video/')

/** '사진 8장' · '영상 1개' · '사진 3장, 영상 1개' */
export function filesLabel(files: Pick<ReviewFile, 'mime'>[]): string {
  const v = files.filter(isVideo).length
  const p = files.length - v
  return [p ? `사진 ${p}장` : '', v ? `영상 ${v}개` : ''].filter(Boolean).join(', ')
}

export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
/** 의견이 가리키는 곳: 영상은 시각, 사진은 몇 번째 장 */
export function spotLabel(n: Pick<ReviewNote, 'file_id' | 'at_sec'>, files: ReviewFile[]): string | null {
  const i = files.findIndex(f => f.id === n.file_id)
  if (i < 0) return null
  if (!isVideo(files[i])) return `${i + 1}번째 사진`
  return n.at_sec == null ? null : files.length > 1 ? `${i + 1}번째 ${clock(n.at_sec)}` : clock(n.at_sec)
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4' }
export const reviewPath = (id: string, version: number, file: string, mime: string) => `${id}/v${version}/${file}.${EXT[mime]}`

/** 올리기 전에 막을 것 (없으면 null) */
export function uploadProblem(title: string, files: { name: string; type: string; size: number }[]): string | null {
  if (!files.length) return '사진이나 영상을 골라 주세요.'
  if (files.length > REVIEW_FILES_MAX) return `한 번에 ${REVIEW_FILES_MAX}개까지 올릴 수 있습니다.`
  const odd = files.find(f => !EXT[f.type])
  if (odd) return `${odd.name}: JPG, PNG, WEBP 사진과 MP4 영상만 올릴 수 있습니다.`
  const big = files.find(f => f.size > REVIEW_FILE_MAX)
  if (big) return `${big.name}: 100MB가 넘습니다. 드라이브의 '올리기' 폴더에 넣어 주세요.`
  if (files.some(f => f.size === 0)) return '빈 파일이 있습니다.'
  if (!title.trim()) return '제목을 적어 주세요.'
  return null
}

/** 홈 한 줄: 내가 볼 검수 → 내가 고칠 것 (없으면 null) */
export function reviewLine(list: Review[], me: Me, roles: ReviewRoles): { text: string; sub: string; to: string } | null {
  const wait = list.filter(r => r.status === '검수 대기' && canDecide(me, roles, r))
  // 관리자라도 검수자를 따로 정해 두었으면 검수자에게만 보임
  if (wait.length && (roles.reviewers.length === 0 || roles.reviewers.includes(me.id))) {
    const first = wait[wait.length - 1]
    return { text: `검수 대기 ${wait.length}건`, sub: wait.length > 1 ? `${first.title} 외 ${wait.length - 1}건` : first.title, to: `/review?id=${first.id}` }
  }
  const fix = list.filter(r => r.status === '수정 요청' && (r.created_by === me.id || (!r.created_by && roles.makers.includes(me.id))))
  if (fix.length) return { text: `수정 요청 ${fix.length}건`, sub: fix.length > 1 ? `${fix[0].title} 외 ${fix.length - 1}건` : fix[0].title, to: `/review?id=${fix[0].id}` }
  return null
}

export const driveFolderUrl = (id: string) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`
export const driveFileUrl = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`

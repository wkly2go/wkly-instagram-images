// 콘텐츠 검수함 (2026-12-22 대표 지시 · 기획 '제작은 Claude · 맥 편집실, 인트라넷은 검수함 한 화면') — 규칙만 모음, 화면은 pages/Review.tsx
// 누가 승인할 수 있는지는 서버(content_review_*)도 같은 기준으로 다시 판단한다.

import { lastPosts, SERVICE_NAME, type ReelPost, type Service } from './reelPublish.ts'

export type ReviewStatus = '검수 대기' | '수정 요청' | '승인' | '게시함' | '내림'
export type ReviewKind = '피드' | '릴스' | '스토리' | '홈페이지' | '뉴스레터' | '기타'
/** 직접 올릴 때 고르는 종류. 뉴스레터는 제작실 › 뉴스레터에서만 보냄 */
export const REVIEW_KINDS: ReviewKind[] = ['피드', '릴스', '스토리', '홈페이지', '기타']
export const REVIEW_TABS: Exclude<ReviewStatus, '내림'>[] = ['검수 대기', '수정 요청', '승인', '게시함']
export const REVIEW_FILE_MAX = 100 * 1024 * 1024
export const REVIEW_FILES_MAX = 20

export interface ReviewFile { id: string; version: number; sort: number; name: string; mime: string; size: number; path: string | null; drive_file_id: string | null }
export interface ReviewNote { id: number; version: number; user_id: string | null; kind: '의견' | '수정 요청' | '승인' | '게시' | '올림'; body: string; file_id: string | null; at_sec: number | null; created_at: string }
export type PostMedia = Service | 'homepage'
/** 채널에 올린 기록(reel_posts) 밖의 게시물: 홈페이지 글 · 피드 · 여러 글 한 묶음 (표 content_posts) */
export interface ContentPost { id: string; media: PostMedia; label: string; url: string; posted_at: string; created_by: string | null }
export interface Review {
  id: string; title: string; kind: ReviewKind; caption: string; status: ReviewStatus; version: number
  created_by: string | null; drive_folder_id: string | null; posted_url: string | null; posted_at: string | null
  created_at: string; updated_at: string
  files: ReviewFile[]; notes: ReviewNote[]
  /** 채널에 올린 기록 (릴스) */ posts?: ReelPost[]
  /** 그 밖에 배포한 곳의 주소 */ links?: ContentPost[]
  /** 검수에서 그림 · 본문과 함께 보는 첫 댓글 */ comment?: FirstComment | null
  /** 브랜드에 보낼 메일 초안 (보내기는 사람이) */ mail?: BrandMail | null
  /** 이 검수 건을 올릴 한 주 편성의 자리 */ slots?: { id: string; day: string; hm: string; status: string; studio_id: string | null; job_id: string | null }[]
  /** 이 완성본을 만든 제작 요청과 촬영 폴더 */ reel_job_id?: string | null; source_folder?: string | null
}
/** 게시 직후 우리 계정으로 다는 첫 댓글 (표 first_comments) */
export interface FirstComment { body: string; status: '대기' | '다는 중' | '달림' | '실패' | '확인 필요'; error: string | null }
/** 브랜드에 보낼 메일 초안 (표 review_mails). 고치면 '확인 대기'로 돌아간다 */
export interface BrandMail { mail_to: string; mail_cc: string; subject: string; body: string; files: string[]; status: '확인 대기' | '확인함'; version: number }
export const FIRST_COMMENT_MAX = 1000
const TAGS = /#[^\s#]+/g
/** 본문에 이미 있는 해시태그. 댓글에 또 적으면 뜻이 없음 */
export const sameTags = (caption: string, comment: string) => { const had = new Set((caption.match(TAGS) ?? []).map(x => x.toLowerCase())); return [...new Set(comment.match(TAGS) ?? [])].filter(x => had.has(x.toLowerCase())) }
export interface ReviewRoles { makers: string[]; reviewers: string[]; /** 제작소 알림을 받지 않는 사람 (2026-12-29 대표) */ quiet?: string[] }
export interface ReviewUpload { id: string; version: number; title: string; kind: ReviewKind; caption: string; files: File[] }

// 올라간 것은 어디서나 '배포완료' (2026-12-24 대표 '인트라넷에 배포한 컨텐츠는 배포완료라고 표현해'). DB 값은 '게시함' 그대로 두고 화면 말만 바꾼다
/** 화면에 보이는 상태. 올린 채널 가운데 아직 안 올라갔거나 실패한 곳이 있으면 '일부 배포' */
export const statusLabel = (r: Pick<Review, 'status' | 'posts'>) => r.status === '검수 대기' ? '확인할 것' : r.status !== '게시함' ? r.status : lastPosts(r.posts ?? []).some(p => p.status !== '올림') ? '일부 배포' : '배포완료'
// 어디에 배포했는지는 링크와 함께 (2026-12-24 대표 '어떤 매체애 배포했는지 링크와함께 표기하고 개발실에서 배포한 자료도 동일하게 표기해')
export const MEDIA_NAME: Record<PostMedia, string> = { ...SERVICE_NAME, homepage: '홈페이지' }
const MEDIA: [PostMedia, RegExp][] = [
  ['instagram', /^https:\/\/(www\.)?instagram\.com\/./], ['youtube', /^https:\/\/(((www|m)\.)?youtube\.com|youtu\.be)\/./],
  ['tiktok', /^https:\/\/((www|vt|vm)\.)?tiktok\.com\/./], ['homepage', /^https:\/\/((www\.)?thewklyn\.com|wkly\.imweb\.me)\/./],
]
/** 주소로 매체 알아보기 (서버 private.post_media 와 같은 규칙) */
export const mediaOf = (url: string): PostMedia | null => MEDIA.find(([, re]) => re.test(url))?.[0] ?? null
export interface PostedLink { media: PostMedia | null; label: string; url: string; /** 뺄 수 있는 기록 */ id?: string; created_by?: string | null }
/** 이 콘텐츠가 올라간 곳 모두: 채널에 올린 기록 → 따로 적은 주소. 같은 주소는 한 번만 */
export function linksOf(r: Pick<Review, 'posts' | 'links' | 'posted_url'>): PostedLink[] {
  const all: PostedLink[] = [
    ...lastPosts(r.posts ?? []).flatMap(p => (p.status === '올림' && p.url ? [{ media: p.service, label: '', url: p.url }] : [])),
    ...(r.links ?? []).map(l => ({ media: l.media, label: l.label, url: l.url, id: l.id, created_by: l.created_by })),
    ...(r.posted_url ? [{ media: mediaOf(r.posted_url), label: '', url: r.posted_url }] : []),
  ]
  const order = (m: PostMedia | null) => (m ? MEDIA.findIndex(x => x[0] === m) : MEDIA.length)
  return all.filter((x, i) => all.findIndex(y => y.url === x.url) === i).sort((a, b) => order(a.media) - order(b.media))
}
/** 매체마다 묶음. 주소 없이 올라갔다고만 남은 채널은 url 이 빈 채로 */
export function postedGroups(r: Pick<Review, 'posts' | 'links' | 'posted_url'>): { name: string; links: PostedLink[] }[] {
  const out: { name: string; links: PostedLink[] }[] = []
  for (const l of linksOf(r)) { const name = l.media ? MEDIA_NAME[l.media] : '게시물', had = out.find(g => g.name === name); if (had) had.links.push(l); else out.push({ name, links: [l] }) }
  for (const p of lastPosts(r.posts ?? [])) if (p.status === '올림' && !p.url && !out.some(g => g.name === SERVICE_NAME[p.service])) out.push({ name: SERVICE_NAME[p.service], links: [] })
  return out
}
/** 광고로 쓸 수 있는지: 파일이 있거나 인스타그램에 올라간 게시물이 있을 때 (홈페이지 글 기록만 있는 것은 빼고) */
export const canAdvertise = (r: Review) => r.kind !== '뉴스레터' && (r.status === '승인' || r.status === '게시함') && (r.files.length > 0 || linksOf(r).some(l => l.media === 'instagram'))
/** 목록에 보일 때: 배포완료는 올린 날, 나머지는 바뀐 때 */
export const shownAt = (r: Pick<Review, 'status' | 'posted_at' | 'updated_at'>) => (r.status === '게시함' && r.posted_at) || r.updated_at
/** 제작 요청이 배포된 것인지: 이 완성본이면 그 항목, 같은 촬영본의 다른 완성본이면 other */
export function releaseOf(job: { id: string; source_folder: string }, reviews: Review[]): { item: Review; other: boolean } | null {
  const done = reviews.filter(r => r.status === '게시함'), mine = done.find(r => r.reel_job_id === job.id)
  if (mine) return { item: mine, other: false }
  const near = done.find(r => r.source_folder && r.source_folder === job.source_folder)
  return near ? { item: near, other: true } : null
}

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
    return { text: `확인할 콘텐츠 ${wait.length}건`, sub: wait.length > 1 ? `${first.title} 외 ${wait.length - 1}건` : first.title, to: `/review?id=${first.id}` }
  }
  const fix = list.filter(r => r.status === '수정 요청' && (r.created_by === me.id || (!r.created_by && roles.makers.includes(me.id))))
  if (fix.length) return { text: `수정 요청 ${fix.length}건`, sub: fix.length > 1 ? `${fix[0].title} 외 ${fix.length - 1}건` : fix[0].title, to: `/review?id=${fix[0].id}` }
  return null
}

export const driveFolderUrl = (id: string) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`
export const driveFileUrl = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`

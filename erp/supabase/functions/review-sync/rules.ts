// 검수함 ↔ 드라이브 규칙 (순수 함수 · 시험 tests/content-review.test.ts)
export interface DriveFile { id: string; name: string; mimeType: string; size?: string; createdTime?: string; modifiedTime?: string }

export const ROOT = '콘텐츠 검수함 (인트라넷)'
export const DROP = '올리기'
export const PHOTOS = '제작 원본 사진'
export const MAX_BYTES = 100 * 1024 * 1024
/** 올라가는 중인 폴더를 반쯤 등록하지 않게: 마지막 파일이 놓이고 이만큼 조용해야 올림 */
export const QUIET_MS = 3 * 60_000
const MEDIA: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4' }

export const nfc = (s: string) => s.normalize('NFC')
export const mediaExt = (mime: string): string | null => MEDIA[mime] ?? null
export const isMedia = (f: DriveFile) => !!mediaExt(f.mimeType) && Number(f.size ?? 0) > 0
/** 우리가 쓴 요청서는 게시 문구로 읽지 않음 */
export const isCaption = (f: DriveFile) => /\.(txt|md)$/i.test(f.name) && !nfc(f.name).startsWith('수정요청')

const natural = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
export const byName = <T extends { name: string }>(list: T[]): T[] => [...list].sort((a, b) => natural.compare(nfc(a.name), nfc(b.name)))

/** 게시 문구 파일: '글.txt' 가 먼저, 없으면 이름순 첫 글 파일 */
export function captionFile(files: DriveFile[]): DriveFile | null {
  const list = byName(files.filter(isCaption))
  return list.find(f => /^글\./.test(nfc(f.name))) ?? list[0] ?? null
}

/** 새로 놓인 폴더를 지금 올려도 되는지 */
export function settled(files: DriveFile[], now: number): boolean {
  // 옮긴 파일은 고친 시각이 예전 그대로라 만든 시각도 함께 봄
  const last = Math.max(0, ...files.map(f => Math.max(Date.parse(f.createdTime ?? '') || 0, Date.parse(f.modifiedTime ?? '') || 0)))
  return files.some(isMedia) && now - last >= QUIET_MS
}

export const kindOf = (files: { mimeType: string }[]) => (files.some(f => f.mimeType.startsWith('video/')) ? '릴스' : '피드')
/** 'v2' · 'V2' · 'v 2' */
export const isVersionDir = (name: string, version: number) => new RegExp(`^v\\s*0?${version}$`, 'i').test(nfc(name).trim())

/** 드랍한 영상을 지울 때 드라이브에서 버릴 파일 이름. 맥이 '편집본' 폴더에 만든 완성본 꼴(<제목>_YYMMDD-HHMM.mp4)이 아니면 null — 촬영 원본을 건드리지 않게 */
export const OUTPUT_DIR = '편집본'
export function outputNames(path: string | null): string[] | null {
  const parts = nfc(path ?? '').split('/'), name = parts.pop() ?? ''
  return parts.pop() === OUTPUT_DIR && /_\d{6}-\d{4}\.mp4$/.test(name) ? [name, name.replace(/\.mp4$/, '_표지.png')] : null
}

const clean = (s: string) => nfc(s).replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
/** 화면에서 올린 것의 드라이브 폴더 이름 'YYMMDD 제목' (한국 날짜) */
export function folderName(title: string, created: string): string {
  const d = new Date(Date.parse(created) + 9 * 3600_000).toISOString()
  return `${d.slice(2, 4)}${d.slice(5, 7)}${d.slice(8, 10)} ${clean(title).slice(0, 80) || '제목 없음'}`
}
export const fileName = (sort: number, name: string) => `${String(sort).padStart(2, '0')}_${clean(name).slice(0, 150) || '파일'}`
export const requestName = (version: number, id: number) => `수정요청_v${version}_${id}.txt`

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
/** 만드는 사람 · Claude 가 읽는 요청서 */
export function requestText(n: { title: string; version: number; body: string; notes: { body: string; at_sec: number | null; file: string | null }[] }): string {
  const where = (x: { at_sec: number | null; file: string | null }) => [x.file, x.at_sec == null ? null : clock(Number(x.at_sec))].filter(Boolean).join(' ')
  return [
    `제목: ${n.title}`, `버전: v${n.version}`, '', '고칠 점', n.body, '',
    ...(n.notes.length ? ['팀원 의견', ...n.notes.map(x => `- ${where(x) ? `[${where(x)}] ` : ''}${x.body}`), ''] : []),
    `고친 완성본은 이 제목 폴더 안에 'v${n.version + 1}' 폴더를 만들어 넣으면 검수함에 다시 올라갑니다.`, '',
  ].join('\n')
}

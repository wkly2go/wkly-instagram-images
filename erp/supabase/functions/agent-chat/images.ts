// Let the assistant see photos sent in chat (2026-11-28 대표 지시 '내비서가 이미지를 읽지 못해 기능을 추가해').
// Pure rules here; downloading happens in index.ts.

export type Att = { path?: string; name?: string; type?: string; size?: number; preview_path?: string } | null
export type Row = { user_id: string; created_at: string; attachment?: Att }

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
export const MAX_IMAGES = 4
/** Only photos sent this close to the message being answered are shown to the model. */
export const IMAGE_WINDOW_MS = 30 * 60_000
/** Originals bigger than this are skipped when no small preview exists (API limit is 5MB per image). */
export const MAX_ORIGINAL_BYTES = 3_500_000

export const isImage = (a: Att) => !!a?.path && IMAGE_TYPES.includes(String(a.type ?? '').toLowerCase())

/** Which stored file to send for a chat photo: the small preview if there is one, else the original when small enough. */
export function imageSource(a: Att): { path: string; mediaType: string } | null {
  if (!isImage(a)) return null
  if (a!.preview_path && a!.preview_path === `${a!.path}.preview.webp`) return { path: a!.preview_path, mediaType: 'image/webp' }
  if ((a!.size ?? 0) > MAX_ORIGINAL_BYTES) return null
  return { path: a!.path!, mediaType: String(a!.type).toLowerCase() }
}

/** Photos the requester sent recently (newest last, at most MAX_IMAGES), relative to the answered message. */
export function pickImages(rows: Row[], requesterId: string, answeredAt: string): { path: string; mediaType: string; name: string; at: string }[] {
  const end = Date.parse(answeredAt)
  const out: { path: string; mediaType: string; name: string; at: string }[] = []
  for (const r of rows) {
    if (r.user_id !== requesterId) continue
    const t = Date.parse(r.created_at)
    if (!(t <= end + 1000 && end - t <= IMAGE_WINDOW_MS)) continue
    const src = imageSource(r.attachment ?? null)
    if (src) out.push({ ...src, name: r.attachment?.name ?? '사진', at: r.created_at })
  }
  out.sort((a, b) => a.at.localeCompare(b.at))
  return out.slice(-MAX_IMAGES)
}

/** Text shown in the transcript line for a message that carries a file. */
export function attachmentNote(a: Att): string {
  if (!a?.path) return ''
  return isImage(a) ? ` [사진: ${a.name ?? '사진'}]` : ` [파일: ${a.name ?? '파일'}]`
}

// 2026-12-04 대표 '내비서와 파일 공유할 수 있게 만들어' — 사진 말고 PDF · 엑셀 · 워드 · 글 파일도 비서가 읽음
export const MAX_FILES = 3
export const MAX_FILE_BYTES = 4_500_000
export type FileKind = 'pdf' | 'sheet' | 'docx' | 'hwp' | 'text'

/** 비서가 읽을 수 있는 파일인지 (형식 · 이름으로) */
export function fileKind(a: Att): FileKind | null {
  if (!a?.path || isImage(a)) return null
  const t = String(a.type ?? '').toLowerCase()
  const n = String(a.name ?? '').toLowerCase()
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  if (/\.(xlsx|xls|csv)$/.test(n) || t.includes('spreadsheet') || t === 'text/csv' || t === 'application/vnd.ms-excel') return 'sheet'
  if (n.endsWith('.docx') || t.includes('wordprocessingml')) return 'docx'
  if (/\.hwpx?$/.test(n) || t.includes('hwp')) return 'hwp'
  if (t.startsWith('text/') || t === 'application/json' || /\.(txt|md|json|log)$/.test(n)) return 'text'
  return null
}

/** 요청한 사람이 방금(30분 안) 올린 파일 — 최신 MAX_FILES 개. 너무 크거나 못 읽는 형식은 skipped 로 이름만 */
export function pickFiles(rows: Row[], requesterId: string, answeredAt: string): { files: { path: string; name: string; kind: FileKind }[]; skipped: string[] } {
  const end = Date.parse(answeredAt)
  const files: { path: string; name: string; kind: FileKind; at: string }[] = []
  const skipped: string[] = []
  for (const r of rows) {
    const a = r.attachment ?? null
    if (r.user_id !== requesterId || !a?.path || isImage(a)) continue
    const t = Date.parse(r.created_at)
    if (!(t <= end + 1000 && end - t <= IMAGE_WINDOW_MS)) continue
    const kind = fileKind(a)
    const name = a.name ?? '파일'
    if (!kind) skipped.push(`${name} (읽을 수 없는 형식)`)
    else if ((a.size ?? 0) > MAX_FILE_BYTES) skipped.push(`${name} (4.5MB 넘음)`)
    else files.push({ path: a.path, name, kind, at: r.created_at })
  }
  files.sort((x, y) => x.at.localeCompare(y.at))
  return { files: files.slice(-MAX_FILES).map(({ at: _at, ...f }) => f), skipped }
}

/** 워드(docx) 본문 XML → 글 (문단마다 한 줄) */
export function docxText(xml: string): string {
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

// 2026-12-04 대표 '채팅에 올린 파일도 계약서 칸에 바로 저장되게' — 대화방에 올린 파일을 이름으로 고름
export const SHARE_WINDOW_MS = 24 * 3600_000
export const MAX_SAVE_BYTES = 30_000_000
/** 요청한 사람이 하루 안에 이 방에 올린 파일 중 하나. want 가 있으면 이름에 그 글이 든 가장 최근 것, 없으면 가장 최근 것 */
export function pickShared(rows: Row[], requesterId: string, now: number, want?: string): { path: string; name: string; type: string; size: number } | null {
  const key = (want ?? '').toLowerCase().replace(/\s+/g, '')
  const list = rows
    .filter(r => r.user_id === requesterId && !!r.attachment?.path && now - Date.parse(r.created_at) <= SHARE_WINDOW_MS)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const hit = list.find(r => !key || String(r.attachment?.name ?? '').toLowerCase().replace(/\s+/g, '').includes(key))
  const a = hit?.attachment
  return a?.path ? { path: a.path, name: a.name ?? '파일', type: String(a.type ?? '') || 'application/octet-stream', size: a.size ?? 0 } : null
}
/** 드라이브 폴더 이름으로 쓸 수 없는 글자를 바꿈 (drive-upload 와 같은 규칙) */
export const folderName = (s: string, n = 70) => s.replace(/[\\/:*?"<>|\r\n\t]+/g, '·').replace(/\s+/g, ' ').trim().slice(0, n) || '이름 없음'

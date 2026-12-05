// Let the CEO's assistant open Google Drive files (2026-12-01 대표 지시 '구글 드라이브 읽을 수 있게 만들어').
// Pure rules here; fetching happens in index.ts with the company Google connection (read only).

/** A Drive file id from a bare id or any drive/docs URL. */
export function driveIdOf(v: string | undefined | null): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  const m = s.match(/\/d\/([A-Za-z0-9_-]{10,})/) ?? s.match(/[?&]id=([A-Za-z0-9_-]{10,})/) ?? s.match(/\/folders\/([A-Za-z0-9_-]{10,})/)
  if (m) return m[1]
  return /^[A-Za-z0-9_-]{10,80}$/.test(s) ? s : null
}

export type DrivePlan =
  | { kind: 'export'; mime: string } // Google Docs / Slides → text
  | { kind: 'sheet' } // Google Sheets → xlsx export → every sheet as rows
  | { kind: 'xlsx' } // uploaded Excel → every sheet as rows
  | { kind: 'docx' } // uploaded Word → body text
  | { kind: 'hwp' } // 한글 hwp · hwpx → body text
  | { kind: 'text' } // plain text, csv, json, markdown, html
  | { kind: 'pdf' } // sent to the model as a document
  | { kind: 'image' } // sent to the model as an image
  | { kind: 'folder' }
  | { kind: 'none'; why: string }

export const MAX_PDF_BYTES = 4_500_000
export const MAX_IMAGE_BYTES = 3_500_000
export const MAX_SHEET_BYTES = 8_000_000
export const MAX_TEXT_CHARS = 24_000

const IMAGE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

export function drivePlan(mime: string, name: string, size: number): DrivePlan {
  const m = mime.toLowerCase()
  const ext = (name.toLowerCase().match(/\.([a-z0-9]+)$/) ?? [])[1] ?? ''
  if (m === 'application/vnd.google-apps.folder') return { kind: 'folder' }
  if (m === 'application/vnd.google-apps.document') return { kind: 'export', mime: 'text/plain' }
  if (m === 'application/vnd.google-apps.presentation') return { kind: 'export', mime: 'text/plain' }
  if (m === 'application/vnd.google-apps.spreadsheet') return { kind: 'sheet' }
  if (m.startsWith('application/vnd.google-apps.')) return { kind: 'none', why: '이 구글 파일 형식은 글로 꺼낼 수 없습니다.' }
  if (m.includes('spreadsheetml') || m === 'application/vnd.ms-excel' || ['xlsx', 'xls', 'xlsm'].includes(ext))
    return size > MAX_SHEET_BYTES ? { kind: 'none', why: '엑셀 파일이 너무 큽니다 (8MB 넘음).' } : { kind: 'xlsx' }
  if (m === 'application/pdf' || ext === 'pdf') return size > MAX_PDF_BYTES ? { kind: 'none', why: 'PDF 가 너무 큽니다 (4.5MB 넘음).' } : { kind: 'pdf' }
  if (IMAGE.includes(m)) return size > MAX_IMAGE_BYTES ? { kind: 'none', why: '사진이 너무 큽니다 (3.5MB 넘음).' } : { kind: 'image' }
  if (m.startsWith('text/') || m === 'application/json' || ['csv', 'txt', 'md', 'json', 'tsv'].includes(ext)) return { kind: 'text' }
  if (m.includes('wordprocessingml') || ext === 'docx') return size > MAX_SHEET_BYTES ? { kind: 'none', why: '워드 파일이 너무 큽니다 (8MB 넘음).' } : { kind: 'docx' }
  if (m.includes('hwp') || ext === 'hwp' || ext === 'hwpx') return size > MAX_SHEET_BYTES ? { kind: 'none', why: '한글 파일이 너무 큽니다 (8MB 넘음).' } : { kind: 'hwp' }
  return { kind: 'none', why: '예전 워드(doc) · 압축 등은 아직 열 수 없습니다. PDF 로 저장해 주세요.' }
}

/** Rows of one sheet as compact tab-separated text, empty rows dropped. */
export function sheetText(name: string, rows: unknown[][], limit: number): string {
  const lines = rows
    .map(r => r.map(c => (c == null ? '' : String(c).replace(/[\t\r\n]+/g, ' ').trim())))
    .filter(r => r.some(Boolean))
    .map(r => r.join('\t').replace(/\t+$/, ''))
  const body = lines.join('\n')
  return `[시트 ${name}] ${lines.length}줄\n${body.length > limit ? `${body.slice(0, limit)}\n… (잘림)` : body}`
}

/** 프로젝트 폴더 안 하위 폴더 경로 → 폴더 이름 목록 (2026-12-05 대표 '저장할 수 있게 만들어'). '/' 로 나누고 . · .. · 빈 칸 · 따옴표 문제 글자는 뺌 · 6단계 · 이름 80자 */
export function subPath(v: string | undefined | null): string[] {
  return String(v ?? '')
    .split(/[\/\\>›]+/)
    .map(x => x.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80))
    .filter(x => x && x !== '.' && x !== '..')
    .slice(0, 6)
}

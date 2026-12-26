// 다른 화면에서 받은 파일을 화이트보드 편집기에 넘겨주는 자리 (2026-12-11 '파일들을 인트라넷으로 열 수 있도록')
// 드라이브 파일 보기 → '화이트보드에서 열기' → 새 보드를 만들고 여기에 파일을 맡김 → 편집기가 뜨면 찾아가 슬라이드로 넣음. 메모리에만 둠(새로고침하면 사라짐).
const waiting = new Map<string, File[]>()
export const giveBoardFiles = (boardId: string, files: File[]) => { if (files.length) waiting.set(boardId, files) }
/** 이 파일이 드라이브의 어느 파일인지 (보드에서 '원본 편집'으로 다시 열 때 씀) */
const drive = new WeakMap<File, string>()
export const fromDrive = (f: File, id: string): File => { drive.set(f, id); return f }
export const driveIdOfFile = (f: File) => drive.get(f) ?? null
export const takeBoardFiles = (boardId: string): File[] => { const f = waiting.get(boardId) ?? []; waiting.delete(boardId); return f }

const GOOGLE_AS: Record<string, { mime: string; ext: string }> = {
  'application/vnd.google-apps.document': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' },
  'application/vnd.google-apps.spreadsheet': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
  'application/vnd.google-apps.presentation': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' },
}
/** 드라이브 파일을 어떻게 받을지: 구글 문서 · 시트 · 슬라이드는 워드 · 엑셀 · PPT 로 바꿔 받음 */
export function driveFetchPlan(id: string, mime: string, name: string): { url: string; name: string; type: string } {
  const g = GOOGLE_AS[mime]
  const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`
  return g ? { url: `${base}/export?mimeType=${encodeURIComponent(g.mime)}`, name: `${name}.${g.ext}`, type: g.mime } : { url: `${base}?alt=media&supportsAllDrives=true`, name, type: mime }
}

// 문서 편집 창의 드라이브 읽기 · 저장. 원본은 고치지 않는다: 같은 폴더에 '_수정' 새 파일을 만들고,
// 그 뒤로는 인트라넷이 만든 그 파일(appProperties.wklyEdit)만 이어서 고친다 (드라이브 '버전 관리'에 지난 것이 남음)
import { driveApi, ensureDriveFolder, type GFile } from './gdrive'
import { editedName, editedStem, isEditOf, officeKind, type OfficeKind } from './office'

export interface DriveDoc { id: string; trashed?: boolean; name: string; mimeType: string; size?: string; parents?: string[]; modifiedTime?: string; webViewLink?: string; appProperties?: Record<string, string>; shortcutDetails?: { targetId?: string } }
const FIELDS = 'id,trashed,name,mimeType,size,parents,modifiedTime,webViewLink,appProperties,shortcutDetails'
const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const UP = 'https://www.googleapis.com/upload/drive/v3'

export async function driveDoc(token: string, id: string): Promise<DriveDoc> {
  const d = await driveApi<DriveDoc>(token, `files/${encodeURIComponent(id)}?fields=${FIELDS}&supportsAllDrives=true`)
  return d.shortcutDetails?.targetId ? driveDoc(token, d.shortcutDetails.targetId) : d
}
export async function driveBytes(token: string, id: string): Promise<Blob> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error('드라이브에서 파일을 받지 못했습니다.')
  return r.blob()
}
const sameKind = (a: string, b: string) => { const k = (n: string) => { const x = officeKind(n); return x === 'hwp' ? 'word' : x }; return k(a) === k(b) }
/** 같은 폴더의 같은 종류 '_수정' 파일들 (최근 것부터) */
export async function editsOf(token: string, d: Pick<DriveDoc, 'name' | 'parents'>): Promise<DriveDoc[]> {
  if (!d.parents?.[0]) return []
  const base = editedStem(d.name)
  const p = new URLSearchParams({ q: `'${d.parents[0]}' in parents and trashed = false and name contains '${q(base)}'`, fields: `files(${FIELDS})`, orderBy: 'modifiedTime desc', pageSize: '100', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })
  return ((await driveApi<{ files?: DriveDoc[] }>(token, `files?${p}`)).files ?? []).filter(f => sameKind(f.name, d.name) && isEditOf(f.name, d.name))
}
/** 폴더를 모르는 문서(채팅 첨부 · 보드에 넣은 파일)를 두는 자리: #WKLY_연도 › 문서 편집 (맨 위 '#연도' 폴더는 2026-10-31 없앰 — 만들면 맨 위 정리가 자료정리로 옮김) */
export async function editFolder(token: string, now = new Date()): Promise<string> {
  const y = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 4)
  let at = 'root'
  for (const name of [`#WKLY_${y}`, '문서 편집']) at = await ensureDriveFolder(token, name, at)
  return at
}
/** 외부 협업방 폴더(03.외부공유 아래)는 넣는 즉시 거래처가 보므로 고친 파일을 두지 않는다 */
async function seenByGuests(token: string, id: string): Promise<boolean> {
  let at: string | undefined = id
  for (let i = 0; at && i < 5; i++) {
    const f: { name: string; parents?: string[] } = await driveApi(token, `files/${encodeURIComponent(at)}?fields=name,parents&supportsAllDrives=true`)
    if (f.name.normalize('NFC').includes('외부공유')) return true
    at = f.parents?.[0]
  }
  return false
}
const body = (meta: object, file: Blob) => { const f = new FormData(); f.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' })); f.append('file', file); return f }
export async function newDoc(token: string, file: File, parent: string, mark: boolean): Promise<DriveDoc> {
  return driveApi<DriveDoc>(token, `files?uploadType=multipart&supportsAllDrives=true&fields=${FIELDS}`, { method: 'POST', body: body({ name: file.name, parents: [parent], ...(mark ? { appProperties: { wklyEdit: '1' } } : {}) }, file) }, UP)
}
/**
 * 고친 것을 저장. from = 지금 열려 있는 파일(없으면 드라이브 밖의 문서).
 * 인트라넷이 만든 '_수정' 파일이고 연 뒤로 남이 바꾸지 않았으면 그 파일에, 아니면 새 '_수정' 파일로.
 */
export async function saveEdited(token: string, file: File, kind: OfficeKind, name: string, from: DriveDoc | null): Promise<{ doc: DriveDoc; how: 'new' | 'same' | 'apart' }> {
  let apart = false
  if (from?.appProperties?.wklyEdit === '1') {
    const now = await driveDoc(token, from.id).catch(() => null)
    if (now && !now.trashed && now.modifiedTime === from.modifiedTime) {
      const doc = await driveApi<DriveDoc>(token, `files/${encodeURIComponent(from.id)}?uploadType=media&supportsAllDrives=true&fields=${FIELDS}`, { method: 'PATCH', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file }, UP)
      return { doc, how: 'same' }
    }
    apart = true
  }
  const home = from?.parents?.[0]
  const parent = home && !(await seenByGuests(token, home).catch(() => true)) /* 폴더를 볼 수 없으면 거기 둘 수도 없음 */ ? home : await editFolder(token)
  const taken = (await editsOf(token, { name, parents: [parent] })).map(f => f.name)
  const doc = await newDoc(token, new File([file], editedName(name, kind, taken, file.name), { type: file.type }), parent, true)
  return { doc, how: apart ? 'apart' : 'new' }
}
export const docUrl = (d: Pick<GFile, 'id' | 'webViewLink'>) => d.webViewLink ?? `https://drive.google.com/file/d/${d.id}/view`

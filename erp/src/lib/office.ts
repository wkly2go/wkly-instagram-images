// 엑셀 · 워드 · 파워포인트 · 한글 파일은 어디서 누르든 인트라넷 안의 '문서 편집' 창에서 연다 (2026-12-26 대표 '무조건 인트라넷으로 열어서 편집')
//  - 화면마다 따로 열지 말고 openOffice 하나로. 여는 창은 components/OfficeWindow.tsx (App 에 한 번만 그림)
//  - 편집기 사이트 주소는 office/host.json (만드는 법 docs/OFFICE_EDITOR.md)
import host from '../../office/host.json' with { type: 'json' }

export type OfficeKind = 'cell' | 'word' | 'slide' | 'hwp'
const EXT: Record<string, OfficeKind> = {
  xlsx: 'cell', xls: 'cell', xlsm: 'cell', xltx: 'cell', xltm: 'cell', csv: 'cell', tsv: 'cell', ods: 'cell', docx: 'word', doc: 'word', docm: 'word', dotx: 'word', dotm: 'word', odt: 'word', rtf: 'word',
  pptx: 'slide', ppt: 'slide', pptm: 'slide', ppsx: 'slide', ppsm: 'slide', potx: 'slide', potm: 'slide', odp: 'slide', hwp: 'hwp', hwpx: 'hwp',
}
const extOf = (name: string) => /\.([a-z0-9]{2,5})$/i.exec(name.trim())?.[1].toLowerCase() ?? ''
export function officeKind(name: string, mime?: string | null): OfficeKind | null {
  const m = (mime ?? '').toLowerCase()
  if (m.startsWith('application/vnd.google-apps')) return null // 이름이 .docx 라도 구글 문서면 아님
  const k = EXT[extOf(name)]
  if (k) return k
  if (/hwp/.test(m)) return 'hwp'
  if (/spreadsheetml|ms-excel|^text\/csv/.test(m)) return 'cell'
  if (/wordprocessingml|msword/.test(m)) return 'word'
  if (/presentationml|ms-powerpoint/.test(m)) return 'slide'
  return null
}

/** 저장할 때의 이름: 원본 이름 + '_수정' (있으면 _수정2 …) · 예전 형식과 한글은 요즘 형식으로 */
const NEW_EXT: Record<OfficeKind, string> = { cell: 'xlsx', word: 'docx', slide: 'pptx', hwp: 'docx' }
const stem = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, '')
export const editedStem = (name: string) => `${stem(name).replace(/_수정\d*$/, '')}_수정`
/** name 이 of 를 고쳐 저장한 파일('_수정' · '_수정2' …)인지 */
export const isEditOf = (name: string, of: string) => { const a = stem(name).normalize('NFC'), b = editedStem(of).normalize('NFC'); return a.startsWith(b) && /^\d*$/.test(a.slice(b.length)) }
/** made = 편집기가 준 파일 이름. 매크로 엑셀(xlsm)처럼 형식을 안 바꾼 것은 그 확장자를 그대로 (내용과 이름이 어긋나면 안 열림) */
export function editedName(name: string, kind: OfficeKind, taken: Iterable<string>, made = ''): string {
  const used = new Set([...taken].map(n => stem(n).normalize('NFC'))), base = editedStem(name).normalize('NFC')
  let k = base
  for (let i = 2; used.has(k); i++) k = `${base}${i}`
  return `${k}.${officeKind(made) ? extOf(made) : NEW_EXT[kind]}`
}

export interface OfficeSaved { fromId: string | null; id: string; name: string; url: string; file: File }
export interface OfficeDoc {
  name: string
  /** 드라이브 파일이면 id — 이름과 형식은 창이 확인한다 */
  driveId?: string
  /** 원래 주소 — 창에서 못 열면 여기로 */
  url?: string
  /** 그 밖(채팅 첨부 등)이면 파일을 받아 오는 방법 */
  file?: () => Promise<Blob>
  /** 드라이브에 올리지 않고 내려받기만 (관리자만 보는 회사 자료 · 채팅 첨부 — 방 밖 사람이 드라이브에서 보게 되므로) */
  local?: boolean
  /** 저장한 것이 있으면 창을 닫을 때 마지막 것으로 한 번 */
  onDone?: (s: OfficeSaved) => void
}
/** 주소가 편집 창에서 열 문서인지. 구글이 만든 문서(시트 · 문서 · 슬라이드)와 폴더는 아니다 */
export function officeLink(url: string, name = ''): OfficeDoc | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'https:') return null
  if (u.hostname === 'drive.google.com' || u.hostname === 'docs.google.com') {
    const id = /\/(?:file|document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]{10,})/.exec(u.pathname)?.[1] ?? (u.pathname === '/open' ? u.searchParams.get('id') : null)
    if (!id) return null
    // 드라이브에 올린 엑셀 · 워드 · PPT 는 주소에 rtpof=true 가 붙는다. 없으면 구글 문서
    if (u.hostname === 'docs.google.com' && u.searchParams.get('rtpof') !== 'true' && !officeKind(name)) return null
    if (extOf(name) && !officeKind(name)) return null
    return { name, driveId: id, url }
  }
  if (!u.hostname.endsWith('.supabase.co') || !u.pathname.startsWith('/storage/v1/object/')) return null
  let last = u.pathname.split('/').pop() ?? ''
  try { last = decodeURIComponent(last) } catch { /* 그대로 */ }
  const called = name || u.searchParams.get('download') || last
  if (!officeKind(called)) return null
  return { name: called, url, local: u.pathname.includes('/chat-files/'), file: async () => { const r = await fetch(url); if (!r.ok) throw new Error('파일을 받지 못했습니다.'); return r.blob() } }
}

const DEV = import.meta.env?.VITE_OFFICE_URL as string | undefined
export const OFFICE_URL: string | null = DEV || host.url
let open: OfficeDoc | null = null
const subs = new Set<() => void>()
export const officeOpen = () => open
export const onOffice = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb) } }
/** 창을 연다. 편집기 주소가 아직 없으면 false — 부르는 곳이 예전처럼 연다. 고치던 문서가 있으면 창이 먼저 묻는다 */
export function openOffice(doc: OfficeDoc): boolean {
  if (!OFFICE_URL) return false
  if (open && !leave()) return true
  open = doc
  window.focus() // 빠른 창(PiP)에서 눌러도 본 화면이 앞으로
  for (const s of subs) s()
  return true
}
export function closeOffice() { open = null; for (const s of subs) s() }
let leave = () => true
/** 저장하지 않은 것이 있을 때 물어보는 일은 창이 맡는다 */
export const setOfficeLeave = (f: (() => boolean) | null) => { leave = f ?? (() => true) }

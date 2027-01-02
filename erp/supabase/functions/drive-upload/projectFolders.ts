// 프로젝트 드라이브 폴더의 표준 자리 (2027-01-02 대표 '폴더 내부 구조도 인트라넷과 연동되게 만들어')
//  화면(src/components/ProjectFolders.tsx)과 서버(drive-upload mode 'folder')가 같은 규칙 · 순수 함수만
//  - 앞 번호 · 빈칸 · 풀어쓴 한글이 달라도 같은 자리로 봄 ('03.투시도' = '04.투시도' · '02. 성과물' = '02.성과물') → 짝이 되는 폴더를 또 만들지 않음
//  - 견적서 폴더는 프로젝트마다 01.협의자료 안이나 맨 위에 있음 → 있는 파일은 함께 보이고, 새로 넣는 자리는 01.협의자료/05.견적서 하나
//  - 표준에 없는 폴더(00.FONT · 00.요청사항 …)와 낱개 파일은 그 묶음의 '그 밖'
import { folderKey } from './submitDocs.ts'

/** 보는 곳: here = 이 칸에서 펼침 · submit = 위 '제출 · 계약 자료' · photo = '현장 사진' · inbox = 수신방 분류와 함께 펼침 */
export type SlotView = 'here' | 'submit' | 'photo' | 'inbox'
export interface FolderSlot { key: string; label: string; dirs: string[]; view: SlotView; /** 이 칸에서 그 폴더로 바로 올릴 수 있는지 */ put: boolean }
export interface FolderGroup { key: string; dir: string; slots: FolderSlot[] }

const group = (dir: string, slots: [string, SlotView, boolean][]): FolderGroup => {
  const key = bareKey(dir)
  return { key, dir, slots: slots.map(([d, view, put]) => ({ key: `${key}/${bareKey(d)}`, label: bareName(d), dirs: [dir, d], view, put })) }
}
function bareName(name: string): string { return name.normalize('NFC').trim().replace(/^\d+\s*[._-]?\s*/, '') }
/** 번호를 뗀 비교 열쇠 */
export function bareKey(name: string): string { return folderKey(bareName(name)) }

export const FOLDER_GROUPS: FolderGroup[] = [
  group('01.협의자료', [['01.수신', 'inbox', false], ['02.발신', 'submit', false], ['03.회의록', 'here', true], ['04.계약서', 'submit', false], ['05.견적서', 'here', true]]),
  group('02.성과물', [['01.도면', 'here', true], ['02.제안서', 'here', true], ['03.그래픽', 'here', true], ['04.투시도', 'here', true], ['05.스팩북', 'here', true]]),
  group('03.현장일보', [['01.현장사진', 'photo', false], ['02.발주서', 'here', true], ['03.공사비내역서', 'here', true], ['04.준공사진', 'photo', true]]),
  { key: '납품도서', dir: '04.납품도서', slots: [{ key: '납품도서', label: '납품도서', dirs: ['04.납품도서'], view: 'here', put: true }] },
]
const SLOTS = new Map(FOLDER_GROUPS.flatMap(g => g.slots).map(s => [s.key, s]))
/** 올릴 수 있는 자리만 (모르는 자리 · 다른 칸에서 올리는 자리는 null) */
export const putSlot = (key: string | null | undefined): FolderSlot | null => { const s = SLOTS.get(key ?? ''); return s?.put ? s : null }

export const ELSE = '그 밖'
/** 프로젝트 폴더 아래 첫째(a) · 둘째(b) 폴더 이름 → 자리 열쇠 ('협의자료/수신' · '협의자료/그 밖' · '그 밖') */
export function slotKeyOf(a: string, b: string): string {
  const top = bareKey(a)
  if (top === '견적서') return '협의자료/견적서'
  const g = FOLDER_GROUPS.find(x => x.key === top)
  if (!g) return ELSE
  if (SLOTS.has(g.key)) return g.key // 납품도서는 하위 폴더를 나누지 않음
  const key = `${g.key}/${bareKey(b)}`
  return b && SLOTS.has(key) ? key : `${g.key}/${ELSE}`
}
/** 같은 층의 폴더들 가운데 그 자리인 것: 이름이 같은 것 먼저, 없으면 번호만 다른 것 */
export function pickDir<T extends { name: string }>(list: T[], name: string): T | null {
  return list.find(f => folderKey(f.name) === folderKey(name)) ?? list.find(f => bareKey(f.name) === bareKey(name)) ?? null
}
/** 올린 폴더의 경로가 그 자리인지 (프로젝트 폴더 아래 이름들) */
export const inSlot = (slot: FolderSlot, names: string[]) => names.length === slot.dirs.length && slotKeyOf(names[0] ?? '', names[1] ?? '') === slot.key

/** DB 함수 project_folder_counts 가 주는 한 줄: 폴더 둘(a/b)마다 */
export interface FolderCount { a: string; b: string; files: number; /** 수신방에 이미 있는 것(바로가기 · 원본)을 뺀 수 */ own: number; /** 사진 · 영상이 아닌 것 */ docs: number; latest: string | null; folder: string | null }
export interface SlotSum { files: number; own: number; docs: number; latest: string | null; /** 드라이브 폴더 id */ folder: string | null; /** 파일 목록을 받을 때 쓰는 'a/b' */ keys: string[] }
/** 자리마다 합침 */
export function sumSlots(rows: FolderCount[]): Map<string, SlotSum> {
  const out = new Map<string, SlotSum>()
  for (const r of rows) {
    const key = slotKeyOf(r.a, r.b)
    const s = out.get(key) ?? { files: 0, own: 0, docs: 0, latest: null, folder: null, keys: [] }
    s.files += r.files; s.own += r.own; s.docs += r.docs
    if (r.latest && (!s.latest || Date.parse(r.latest) > Date.parse(s.latest))) s.latest = r.latest
    // 번호 붙은 표준 폴더가 먼저 · '그 밖'은 여러 폴더라 하나로 열 수 없음
    if (!key.endsWith(ELSE)) s.folder ??= r.folder
    s.keys.push(`${r.a}/${r.b}`)
    out.set(key, s)
  }
  return out
}

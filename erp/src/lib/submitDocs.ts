// 제출 · 계약 자료 — 화면 쪽 (자리 규칙은 서버와 같은 파일 supabase/functions/drive-upload/submitDocs.ts)
//  드라이브 색인(01.협의자료/04.계약서 · 02.발신)의 파일 + 예전에 '계약서 · 견적서' 칸으로 올린 기록(project_docs · 업체 견적서 제외)을 한 목록으로
import type { ProjectDoc } from './api'
import type { DriveIndexFile } from './types'
import type { DocConfirm } from './docConfirm'
import { clientEstimates } from './vendorDocs.ts'
import { SUBMIT_KINDS, submitKindOf, type SubmitKind } from '../../supabase/functions/drive-upload/submitDocs.ts'
import { autoVersionOf, docDay, docKey, isOtherProject, parseDocName, versionKindOf, type VersionKind } from '../../supabase/functions/drive-upload/docVersion.ts'

export { docKey, parseDocName, versionKindOf, type VersionKind } from '../../supabase/functions/drive-upload/docVersion.ts'
export { SUBMIT_KINDS, kstDay, projectDocKind, submitDirs, submitKindOf, type SubmitKind } from '../../supabase/functions/drive-upload/submitDocs.ts'

const FOLDER = 'application/vnd.google-apps.folder'
/** 드라이브 주소의 파일 id (…/d/<id>/… · ?id=<id>) */
const driveIdOf = (url: string) => /\/d\/([A-Za-z0-9_-]{10,})/.exec(url)?.[1] ?? /[?&]id=([A-Za-z0-9_-]{10,})/.exec(url)?.[1] ?? null
const SHORTCUT = 'application/vnd.google-apps.shortcut'

export interface SubmitItem {
  key: string
  kind: SubmitKind
  name: string
  url: string
  /** 드라이브에서 고친 때 (기록만 있으면 올린 때) */
  at: string | null
  /** 04.계약서 · 02.발신 아래 자리 (예 '20261216 - 대표님 시안 전송') · 수신방에 올린 예전 기록은 '수신방' */
  where: string
  driveId: string | null
  size: number | null
  /** 문서 날짜 (이름 → 폴더 → 고친 날) */
  day: string
  /** project_docs 기록 (목록에서 빼기 · 발주 리스트와 이어짐) */
  doc: ProjectDoc | null
}

/** 자리 글 — 01.협의자료/04.계약서 · 01.협의자료/02.발신 아래만 (예 '20261216 - 대표님 시안 전송') · 바로 아래면 빈 글 */
const whereOf = (path: string | null) => (path ?? '').split('/').filter(Boolean).slice(2).join('/')

/**
 * 칸마다 목록 (최근 것 먼저)
 *  - 드라이브 파일: 자리 · 이름으로 칸을 정함(submitKindOf) · 폴더 · 바로가기 제외
 *  - 기록(project_docs): 계약서는 계약서 칸, 견적서는 업체 것이 아니면 최종 견적서 칸 · 같은 드라이브 파일이면 한 번만
 */
export function submitItems(files: DriveIndexFile[], docs: ProjectDoc[], vendorNames: string[]): Record<SubmitKind, SubmitItem[]> {
  const out = Object.fromEntries(SUBMIT_KINDS.map(k => [k, [] as SubmitItem[]])) as Record<SubmitKind, SubmitItem[]>
  const byDrive = new Map<string, SubmitItem>()
  for (const f of files) {
    if (f.mime_type === FOLDER || f.mime_type === SHORTCUT) continue
    const kind = submitKindOf(f.path, f.name)
    if (!kind) continue
    const it: SubmitItem = { key: `f:${f.id}`, kind, name: f.name, url: f.url ?? `https://drive.google.com/file/d/${f.id}/view`, at: f.modified_at, where: whereOf(f.path), driveId: f.id, size: f.size ?? null, day: docDay(f.path, f.name, f.modified_at), doc: null }
    byDrive.set(f.id, it)
    out[kind].push(it)
  }
  const ours = new Set(clientEstimates(docs, vendorNames).map(d => d.id))
  for (const d of docs) {
    const kind: SubmitKind | null = d.kind === '계약서' ? '계약서' : ours.has(d.id) ? '최종 견적서' : null
    if (!kind) continue
    const id = driveIdOf(d.url)
    const same = id ? byDrive.get(id) : undefined
    if (same) {
      same.doc = d
      continue
    }
    out[kind].push({ key: `d:${d.id}`, kind, name: d.name, url: d.url, at: d.created_at, where: '수신방', driveId: id, size: null, day: docDay(null, d.name, d.created_at), doc: d })
  }
  for (const k of SUBMIT_KINDS) out[k].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  return out
}

/** 업체 이름 (업체 견적서를 우리 견적서와 나누는 데 씀) — 지급 결제의 업체 · 실행 예산 줄의 업체 */
export function vendorNamesOf(payments: { payee: string | null; direction: string }[], lines: { payee: string | null }[]): string[] {
  const names = new Set<string>()
  for (const p of payments) if (p.direction === '지급' && p.payee?.trim()) names.add(p.payee.trim())
  for (const l of lines) if (l.payee?.trim()) names.add(l.payee.trim())
  return [...names]
}

// ── 차수 이력 (2026-12-20 · 제안 6번): 견적 · 계약 보관 표(project_documents — 12/2 지시로 만든 표 · 차수 · 상태 · 공급가)를 화면에.
export const DOC_VERSION_STATUSES = ['초안', '제출', '협의중', '확정', '폐기'] as const
export type DocVersionStatus = (typeof DOC_VERSION_STATUSES)[number]
export interface DocVersion {
  id: string
  project_id: string
  kind: VersionKind
  title: string
  /** 차수 글 (예 '20261218_14') */
  version: string | null
  doc_date: string
  /** 공급가 (부가세 별도) */
  amount_supply: number | null
  status: DocVersionStatus
  url: string
  drive_id: string | null
  note: string | null
  is_latest: boolean
  created_at: string
  /** 파일에서 저절로 만든 줄: 화면에서 올림 · 드라이브에 바로 넣음 (비면 바깥 자동화가 적은 줄 · 2026-12-31) */
  source?: '올림' | '드라이브' | null
  file_name?: string | null
  /** 파일에서 읽은 공급가 — 사람이 '맞음'을 누르면 amount_supply 로 (저절로 계약 금액이 되지 않음) */
  amount_read?: number | null
  /** 확정한 때 (2026-12-31 · 대표가 본 그 파일에만 붙고, 파일이 바뀌면 비워짐) */
  confirmed_at?: string | null
}
/** 새 차수 한 줄 (DB 함수 project_document_add) */
export interface NewDocVersion {
  project_id: string
  kind: VersionKind
  title: string
  version: string | null
  doc_date: string
  url: string
  drive_id: string
  file_name: string
  amount_read: number | null
  source: '올림' | '드라이브'
  key: string
}
/** nth = 줄 id → 몇 차인지 (가장 오래된 것이 1차 · 이름에 '3차'라고 적혀 있으면 그 수) */
export interface VersionGroup { title: string; latest: DocVersion; older: DocVersion[]; nth: Record<string, number> }

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
/** 날짜 → 적은 때 (서로 다른 문서끼리의 순서) */
const newerFirst = (a: DocVersion, b: DocVersion) => cmp(b.doc_date, a.doc_date) || cmp(b.created_at, a.created_at)
const cmpNo = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}
/**
 * 한 문서의 차수를 최근 것부터 — DB private.project_doc_latest 와 같은 순서 (시험이 견줌)
 *  날짜 → 파일 때(created_at) · 같은 꼴의 차수(20261221_16 과 20261221_9 · 3차와 2차)끼리는 숫자 — 날짜가 든 이름 뒤에 온 '수정' · '2차'가 밀리지 않게
 *  순서가 늘 하나로 정해지게, 차수의 때는 '그 숫자까지 가운데 가장 늦은 때'로 봄
 */
function newestFirst(rows: readonly DocVersion[]): DocVersion[] {
  const list = rows.map(r => {
    const m = /^(20\d{6})|^\d{1,2}(차)/.exec(r.version ?? '')
    return { r, form: m?.[1] ?? m?.[2] ?? null, no: (r.version?.match(/\d+/g) ?? []).map(Number), at: r.created_at }
  })
  for (const x of list) if (x.form) for (const y of list) if (y.form === x.form && y.r.doc_date === x.r.doc_date && cmpNo(y.no, x.no) <= 0 && y.r.created_at > x.at) x.at = y.r.created_at
  return list
    .sort((a, b) => cmp(b.r.doc_date, a.r.doc_date) || cmp(b.at, a.at) || Number(!a.form) - Number(!b.form) || (a.form && b.form ? cmpNo(b.no, a.no) : 0) || cmp(b.r.created_at, a.r.created_at) || cmp(a.r.id, b.r.id))
    .map(x => x.r)
}
/** 같은 문서끼리 묶음 (묶음 안은 최근 것부터) */
function docGroups(rows: readonly DocVersion[], kind: VersionKind): DocVersion[][] {
  const by = new Map<string, DocVersion[]>()
  for (const r of rows) {
    if (r.kind !== kind) continue
    const k = docKey(r.title)
    by.set(k, [...(by.get(k) ?? []), r])
  }
  return [...by.values()].map(newestFirst)
}

/** 같은 제목끼리 묶어 최신 차수를 맨 위로 — 최신 = 최신 표시(is_latest)가 붙은 것, 없으면 가장 늦은 것(newestFirst) (폐기한 차수는 남은 것이 없을 때만) */
export function versionGroups(rows: readonly DocVersion[], kind: DocVersion['kind']): VersionGroup[] {
  return docGroups(rows, kind)
    .map(sorted => {
      const live = sorted.filter(r => r.status !== '폐기')
      const latest = live.find(r => r.is_latest) ?? live[0] ?? sorted[0]
      const nth: Record<string, number> = {}
      let n = 0
      for (const r of [...sorted].reverse()) nth[r.id] = n = Math.max(n + 1, Number(/(?:^|\s)(\d{1,2})차/.exec(r.version ?? '')?.[1] ?? 0))
      return { title: latest.title.normalize('NFC').replace(/\s+/g, ' ').trim(), latest, older: sorted.filter(r => r !== latest), nth }
    })
    .sort((a, b) => newerFirst(a.latest, b.latest) || a.title.localeCompare(b.title, 'ko'))
}

const rowDrive = (r: DocVersion) => r.drive_id ?? driveIdOf(r.url)
const stemKey = (name: string) => parseDocName(name).stem.toLowerCase()
const extOf = (name: string) => /\.([a-z][a-z0-9]{1,4})$/i.exec(name.trim())?.[1].toUpperCase() ?? '문서'
interface FileInfo { id: string | null; name: string; size: number | null; day: string }
/** 이름과 형식이 같은 두 파일이 같은 내용(사본)인지: 크기를 둘 다 알면 크기로, 모르면 문서 날짜로 — DB private.project_doc_copy 와 같은 규칙 */
const sameFile = (a: { size?: number | null; day: string }, b: { size?: number | null; day: string }) => (a.size != null && b.size != null ? a.size === b.size : a.day === b.day)
/**
 * 파일 → 그 파일이 든 차수 줄: 같은 드라이브 파일이거나, 같은 차수(파일 이름이 같음 · 제목과 차수 글이 같음)의 사본이거나, 같은 차수 · 같은 날의 형식만 다른 파일(pdf 옆의 pptx)
 *  — DB project_document_add 와 같은 규칙
 *  이름이 같아도 내용이 다른 파일(고쳐서 다시 넣은 것)은 어느 줄에도 들지 않음 → 목록에 그대로 보이고 '지난 자료' 정리 대상 (2026-12-31)
 */
function rowFinder(rows: readonly DocVersion[], files: readonly FileInfo[]) {
  const info = new Map(files.flatMap(f => (f.id ? [[f.id, f] as const] : [])))
  const byId = new Map<string, DocVersion>()
  const by = new Map<string, DocVersion[]>()
  const put = (k: string, r: DocVersion) => by.set(k, [...(by.get(k) ?? []), r])
  const nameOf = (r: DocVersion) => r.file_name ?? info.get(rowDrive(r) ?? '')?.name
  for (const r of [...rows].sort(newerFirst)) {
    const id = rowDrive(r)
    if (id) byId.set(id, r)
    const name = nameOf(r)
    if (name) put(`${r.kind}|${stemKey(name)}`, r)
    // 제목을 고친 줄도 파일 이름의 제목으로 알아봄
    if (r.version) for (const k of new Set([docKey(r.title), ...(name ? [docKey(parseDocName(name).title)] : [])])) put(`${r.kind}|${k}|${r.version}`, r)
  }
  const find = (f: FileInfo, kind: VersionKind | null): DocVersion | null => {
    const same = f.id ? byId.get(f.id) : undefined
    if (same || !kind) return same ?? null
    const p = parseDocName(f.name)
    const near = [...(by.get(`${kind}|${p.stem.toLowerCase()}`) ?? []), ...((p.version && by.get(`${kind}|${docKey(p.title)}|${p.version}`)) || [])]
    const twin = (r: DocVersion) => { const n = nameOf(r); return !!n && extOf(n) === extOf(f.name) }
    return near.find(r => twin(r) && sameFile({ size: info.get(rowDrive(r) ?? '')?.size, day: r.doc_date }, f)) ?? near.find(r => !twin(r) && r.doc_date === f.day) ?? null
  }
  return { find, nameOf }
}
const infoOf = (it: SubmitItem): FileInfo => ({ id: it.driveId, name: it.name, size: it.size, day: it.day })
const infosOf = (items: Record<SubmitKind, SubmitItem[]>) => SUBMIT_KINDS.flatMap(k => items[k].map(infoOf))

/** 차수 기록에 든 파일은 파일 목록에서 뺌 — 같은 파일이 두 번(다른 칸 포함) 보이지 않게 · 형식만 다른 파일도 그 차수 줄에 (2026-12-31) */
export function withoutVersioned(items: Record<SubmitKind, SubmitItem[]>, rows: readonly DocVersion[]): Record<SubmitKind, SubmitItem[]> {
  if (!rows.length) return items
  const { find } = rowFinder(rows, infosOf(items))
  return Object.fromEntries(SUBMIT_KINDS.map(k => [k, items[k].filter(it => !find(infoOf(it), versionKindOf(k)))])) as Record<SubmitKind, SubmitItem[]>
}

/** 차수 줄 id → 같은 차수의 다른 형식 파일 (형식마다 하나) */
export function versionExtras(items: Record<SubmitKind, SubmitItem[]>, rows: readonly DocVersion[]): Record<string, { ext: string; name: string; url: string }[]> {
  const { find, nameOf } = rowFinder(rows, infosOf(items))
  const out: Record<string, { ext: string; name: string; url: string }[]> = {}
  for (const k of SUBMIT_KINDS)
    for (const it of items[k]) {
      const r = find(infoOf(it), versionKindOf(k))
      if (!r || !it.driveId || rowDrive(r) === it.driveId) continue
      const main = nameOf(r)
      const ext = extOf(it.name)
      const list = (out[r.id] ??= [])
      if ((!main || extOf(main) !== ext) && !list.some(x => x.ext === ext)) list.push({ ext, name: it.name, url: it.url })
    }
  return out
}

/** 이 파일의 차수 줄 (화면에서 올릴 때 · 지난 자료를 정리할 때 같이 씀) */
export function newVersionOf(projectId: string, kind: VersionKind, f: { name: string; drive_id: string; url: string; day: string }, source: NewDocVersion['source'], amount: number | null = null): NewDocVersion {
  const p = parseDocName(f.name)
  const title = p.title.trim() || kind
  return { project_id: projectId, kind, title, version: p.version, doc_date: p.day ?? f.day, url: f.url, drive_id: f.drive_id, file_name: f.name.normalize('NFC'), amount_read: amount, source, key: docKey(title) }
}

/** 드라이브에 있지만 차수 기록에 없는 우리 견적서 · 계약서 · 제안서 (오래된 것 먼저 · pdf 와 pptx 처럼 같은 차수는 한 번 · 이전 차수가 든 old 폴더도 포함 · 다른 프로젝트 연번이 든 참고 사본은 뺌) */
export function unversioned(project: { id: string; code?: string | null; old_code: string | null | undefined }, files: readonly DriveIndexFile[], rows: readonly DocVersion[]): NewDocVersion[] {
  const { find } = rowFinder(rows, files.map(f => ({ id: f.id, name: f.name, size: f.size ?? null, day: '' })))
  const picked = new Map<string, { v: NewDocVersion; at: string; size: number | null; day: string }[]>()
  const pdf = (n: string) => /\.pdf$/i.test(n)
  for (const f of [...files].sort((a, b) => (b.modified_at ?? '').localeCompare(a.modified_at ?? ''))) {
    if (f.mime_type === FOLDER || f.mime_type === SHORTCUT) continue
    const v = autoVersionOf(f.path, f.name, f.mime_type)
    if (!v || isOtherProject(f.name, project.code, project.old_code)) continue
    const day = docDay(f.path, f.name, f.modified_at)
    if (find({ id: f.id, name: f.name, size: f.size ?? null, day }, v.kind)) continue
    const key = v.version ? `${v.kind}|${docKey(v.title)}|${v.version}` : `${v.kind}|${v.stem.toLowerCase()}`
    const list = picked.get(key) ?? []
    const one = { v: newVersionOf(project.id, v.kind, { name: f.name, drive_id: f.id, url: f.url ?? `https://drive.google.com/file/d/${f.id}/view`, day }, '드라이브'), at: f.modified_at ?? '', size: f.size ?? null, day }
    const twin = (x: { v: NewDocVersion }) => extOf(x.v.file_name) === extOf(f.name)
    if (list.some(x => twin(x) && sameFile(x, one))) continue
    // 같은 날의 형식만 다른 파일: pdf 를 앞세움 (날이 다르면 고친 파일이라 따로)
    const pair = list.findIndex(x => !twin(x) && x.day === day)
    if (pair >= 0) {
      if (pdf(f.name)) list[pair] = one
      continue
    }
    picked.set(key, [...list, one])
  }
  return [...picked.values()].flat()
    .sort((a, b) => a.v.doc_date.localeCompare(b.v.doc_date) || (a.v.version ?? '').localeCompare(b.v.version ?? '', 'ko', { numeric: true }) || a.at.localeCompare(b.at))
    .map(x => x.v)
}

/** 보이는 금액 (확인한 공급가 → 파일에서 읽은 금액) */
export const versionAmount = (r: DocVersion): number | null => r.amount_supply ?? r.amount_read ?? null
/** 앞 차수보다 얼마나 달라졌는지 (둘 다 금액을 알 때만 · 폐기한 차수는 건너뜀) */
export function versionChange(g: VersionGroup): number | null {
  const now = versionAmount(g.latest)
  const prev = g.older.find(r => r.status !== '폐기')
  const was = prev ? versionAmount(prev) : null
  return now == null || was == null ? null : now - was
}

/** 제목을 고치거나 다른 문서에 합칠 때: 같은 문서가 이미 있으면 그 제목 그대로 ('최신' 표시는 DB 함수 project_document_rename 이 함께 정함) */
export function renameVersions(rows: readonly DocVersion[], g: VersionGroup, title: string): { ids: string[]; title: string } {
  const ids = [g.latest, ...g.older].map(r => r.id)
  const other = rows.find(r => r.kind === g.latest.kind && !ids.includes(r.id) && docKey(r.title) === docKey(title))
  return { ids, title: other?.title ?? title.trim().slice(0, 200) }
}

/** 확정된 견적: 제목마다 가장 최근에 확정된 한 건만 */
function confirmedQuotes(rows: readonly DocVersion[]): DocVersion[] {
  return docGroups(rows, '견적서').flatMap(g => g.find(r => r.status === '확정') ?? [])
}
/** 확정된 견적의 공급가 합계 (매출 계약 금액과 견줘 보는 데 씀) */
export const confirmedQuoteTotal = (rows: readonly DocVersion[]): number => confirmedQuotes(rows).reduce((n, r) => n + (r.amount_supply ?? 0), 0)
/** 확정했지만 공급가를 아직 확인하지 않은 견적 수 — 하나라도 있으면 합계가 모자람 */
export const unpricedQuotes = (rows: readonly DocVersion[]): number => confirmedQuotes(rows).filter(r => r.amount_supply == null).length

// ── 대표 확인 (2026-12-31): 차수 줄 옆에 무엇을 보일지 — 막는 곳은 DB
/** 확정은 대표(관리자)만 — 팀원이 고르는 상태에는 없음 */
export const docStatusChoices = (admin: boolean): readonly DocVersionStatus[] => (admin ? DOC_VERSION_STATUSES : DOC_VERSION_STATUSES.filter(s => s !== '확정'))

export interface ConfirmView {
  /** 확정됨 · 확인 대기 · 고칠 것 있음 · 확정한 뒤 풀림(파일이 바뀜 등) · 아무것도 아님 */
  state: 'done' | 'wait' | 'fix' | 'undone' | null
  /** 이 차수의 가장 최근 요청 */
  req: DocConfirm | null
  /** 확정한 때 */
  on: string | null
}
const byDoc = (id: string, list: readonly DocConfirm[]) => list.filter(c => c.document_id === id).sort((a, b) => cmp(b.created_at, a.created_at))[0] ?? null
export function confirmView(r: DocVersion, list: readonly DocConfirm[]): ConfirmView {
  const req = byDoc(r.id, list)
  if (r.status === '확정') return { state: 'done', req, on: r.confirmed_at ?? (req?.status === '승인' ? req.decided_at : null) }
  if (req?.status === '대기') return { state: 'wait', req, on: null }
  if (r.status === '폐기') return { state: null, req, on: null }
  return { state: req?.status === '반려' ? 'fix' : req?.status === '승인' ? 'undone' : null, req, on: null }
}

/**
 * '대표 확인 받기' 단추: 문서마다 최신 차수에만 (확정 · 폐기 · 이미 대기 중이면 없음)
 *  again = 이 문서에서 고칠 것을 들었거나 확정이 풀린 적이 있음 → '다시 확인 받기'
 *  waiting = 앞 차수의 요청이 아직 대기 중 (이 차수로 요청하면 앞 요청은 DB 가 거둠)
 */
export function confirmAsk(g: VersionGroup, list: readonly DocConfirm[]): { again: boolean; waiting: { doc: DocVersion; req: DocConfirm } | null } | null {
  const { latest, older } = g
  if (latest.status === '확정' || latest.status === '폐기' || confirmView(latest, list).state === 'wait') return null
  const old = older.map(doc => ({ doc, view: confirmView(doc, list) }))
  const wait = old.find(o => o.view.state === 'wait')
  // 앞 차수가 확정된 채 새 차수를 올린 것은 처음 받는 확인과 같음
  const last = confirmView(latest, list).state ?? old.find(o => o.view.state)?.view.state
  return { again: last === 'fix' || last === 'undone', waiting: wait ? { doc: wait.doc, req: wait.view.req! } : null }
}

/** 확인할 수 있는 사람: 관리자, 또는 승인 담당으로 정한 사람(자기가 올린 것은 못 함) — DB doc_confirm_decide 와 같은 규칙 */
export const canConfirm = (me: { id: string; role: string }, req: DocConfirm): boolean => me.role === 'admin' || (req.approver_id === me.id && req.requested_by !== me.id)

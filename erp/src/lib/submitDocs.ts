// 제출 · 계약 자료 — 화면 쪽 (자리 규칙은 서버와 같은 파일 supabase/functions/drive-upload/submitDocs.ts)
//  드라이브 색인(01.협의자료/04.계약서 · 02.발신)의 파일 + 예전에 '계약서 · 견적서' 칸으로 올린 기록(project_docs · 업체 견적서 제외)을 한 목록으로
import type { ProjectDoc } from './api'
import type { DriveIndexFile } from './types'
import { clientEstimates } from './vendorDocs.ts'
import { SUBMIT_KINDS, submitKindOf, type SubmitKind } from '../../supabase/functions/drive-upload/submitDocs.ts'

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
    const it: SubmitItem = { key: `f:${f.id}`, kind, name: f.name, url: f.url ?? `https://drive.google.com/file/d/${f.id}/view`, at: f.modified_at, where: whereOf(f.path), driveId: f.id, doc: null }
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
    out[kind].push({ key: `d:${d.id}`, kind, name: d.name, url: d.url, at: d.created_at, where: '수신방', driveId: id, doc: d })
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
  kind: '견적서' | '계약서'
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
}
export interface VersionGroup { title: string; latest: DocVersion; older: DocVersion[] }

const sameTitle = (t: string) => t.normalize('NFC').replace(/\s+/g, ' ').trim()
const newerFirst = (a: DocVersion, b: DocVersion) =>
  b.doc_date.localeCompare(a.doc_date) || (b.version ?? '').localeCompare(a.version ?? '', 'ko', { numeric: true }) || b.created_at.localeCompare(a.created_at)

/** 같은 제목끼리 묶어 최신 차수를 맨 위로 — 최신 = 최신 표시(is_latest)가 붙은 것, 없으면 날짜 · 차수 글이 가장 늦은 것 */
export function versionGroups(rows: readonly DocVersion[], kind: DocVersion['kind']): VersionGroup[] {
  const by = new Map<string, DocVersion[]>()
  for (const r of rows) {
    if (r.kind !== kind) continue
    const k = sameTitle(r.title)
    by.set(k, [...(by.get(k) ?? []), r])
  }
  return [...by.entries()]
    .map(([title, list]) => {
      const sorted = [...list].sort(newerFirst)
      const latest = sorted.find(r => r.is_latest) ?? sorted[0]
      return { title, latest, older: sorted.filter(r => r !== latest) }
    })
    .sort((a, b) => newerFirst(a.latest, b.latest) || a.title.localeCompare(b.title, 'ko'))
}

/** 차수 기록에 든 드라이브 파일은 파일 목록에서 뺌 — 같은 파일이 두 번(다른 칸 포함) 보이지 않게 */
export function withoutVersioned(items: Record<SubmitKind, SubmitItem[]>, rows: readonly DocVersion[]): Record<SubmitKind, SubmitItem[]> {
  const ids = new Set(rows.map(r => r.drive_id ?? driveIdOf(r.url)).filter((x): x is string => !!x))
  if (!ids.size) return items
  return Object.fromEntries(SUBMIT_KINDS.map(k => [k, items[k].filter(it => !it.driveId || !ids.has(it.driveId))])) as Record<SubmitKind, SubmitItem[]>
}

/** 확정된 견적의 공급가 합계 — 제목마다 가장 최근에 확정된 한 건만 (매출 계약 금액과 견줘 보는 데 씀) */
export function confirmedQuoteTotal(rows: readonly DocVersion[]): number {
  const by = new Map<string, DocVersion>()
  for (const r of [...rows].filter(r => r.kind === '견적서' && r.status === '확정').sort(newerFirst)) {
    const k = sameTitle(r.title)
    if (!by.has(k)) by.set(k, r)
  }
  return [...by.values()].reduce((n, r) => n + (r.amount_supply ?? 0), 0)
}

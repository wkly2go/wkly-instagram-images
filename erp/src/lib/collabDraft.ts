// 외부 협업방에 쓰던 글 · 붙이던 파일을 방마다 기억 (2026-12-31) — 보드 옆 대화 칸을 접거나, 노트를 열거나, 다른 방을 골라도 남아 있게.
// 이 창에서만(새로고침하면 사라짐) · 파일을 올리는 동안 칸이 닫혀도 이어서 채워짐
import type { CollabFileRef } from './types'

export interface DraftFile { n: number; file: File; ratio: number; ref?: CollabFileRef; error?: string }
export interface Draft { text: string; files: DraftFile[] }
const EMPTY: Draft = { text: '', files: [] }
const kept = new Map<string, Draft>()
const watching = new Set<() => void>()
let serial = 0

export const draftOf = (key: string): Draft => kept.get(key) ?? EMPTY
export function editDraft(key: string, edit: (d: Draft) => Draft) {
  const next = edit(draftOf(key))
  if (next.text || next.files.length) kept.set(key, next)
  else kept.delete(key)
  for (const f of watching) f()
}
/** 파일을 붙이고, 그 파일만 고치는 함수들을 돌려줌 (그사이 다른 파일을 빼도 어긋나지 않게 번호로) */
export function addDraftFiles(key: string, files: File[]) {
  const rows = files.map((file): DraftFile => ({ n: ++serial, file, ratio: 0 }))
  editDraft(key, d => ({ ...d, files: [...d.files, ...rows] }))
  return rows.map(r => ({ file: r.file, set: (patch: Partial<DraftFile>) => editDraft(key, d => ({ ...d, files: d.files.map(x => (x.n === r.n ? { ...x, ...patch } : x)) })) }))
}
export function watchDrafts(on: () => void) {
  watching.add(on)
  return () => { watching.delete(on) }
}

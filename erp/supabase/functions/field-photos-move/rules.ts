// 현장 사진 옮기기 규칙 (순수 함수 · 화면 쪽 lib/cameraSave.ts 와 같은 값이어야 함 — 시험이 확인)

/** 휴대폰 '촬영'이 기록에 남기는 메모 — 이 기록만 현장 사진으로 봄 (취재 자료 올리기 화면에서 올린 팝업 취재 자료는 메모가 다름) */
export const CAMERA_MEMOS = ['휴대폰 카메라', '휴대폰 앨범']

export interface MoveFile { id: string; name: string; mime: string; size: number }
export interface Row {
  id: string
  shot_on: string
  memo: string | null
  project_id: string | null
  folder_id: string
  files: MoveFile[] | null
  in_project: boolean
  projects: { code: string | null; drive_url: string | null } | null
}
export interface Job { id: string; project_id: string; code: string | null; root: string; shot_on: string; files: MoveFile[] }

/** 'YYYY-MM-DD' → 'YYMMDD' (폴더 이름 <YYMMDD>_현장사진) */
export const dayOf = (shotOn: string) => shotOn.replace(/-/g, '').slice(2, 8)

const OK_ID = /^[A-Za-z0-9_-]{10,}$/

/** 날짜 폴더 이름 (<YYMMDD>_현장사진) — 빈 중복 폴더를 치울 때 이 이름만 건드림 */
export const DAY_FOLDER = /^\d{6}_현장사진$/

/**
 * 같은 이름 폴더가 둘 이상이면(두 곳에서 같은 순간에 만듦) 쓸 하나: 먼저 생긴 것 · 같으면 id 순.
 * 맥에서 만든 풀어쓴 한글(NFD) 이름도 같은 이름으로 봄. 없으면 null.
 */
export function canonical(list: { id: string; name: string; createdTime?: string }[], name: string): string | null {
  const want = name.normalize('NFC')
  const same = list.filter(f => f.name.normalize('NFC') === want).sort((a, b) => (a.createdTime ?? '').localeCompare(b.createdTime ?? '') || a.id.localeCompare(b.id))
  return same[0]?.id ?? null
}

/**
 * 옮길 묶음 고르기: 프로젝트가 정해진 휴대폰 촬영 기록 가운데 아직 프로젝트 폴더에 없는 것.
 * 프로젝트 없이 올린 것(팝업 취재) · 촬영 메모가 아닌 것(취재 자료 올리기) · 이미 프로젝트 폴더인 것은 고르지 않음.
 * 프로젝트에 드라이브 폴더가 없으면 건너뜀(폴더가 연결되면 다음 회차에 옮김).
 */
export function plan(rows: Row[]): { todo: Job[]; skipped: number } {
  const todo: Job[] = []
  let skipped = 0
  for (const r of rows) {
    if (r.in_project || !r.project_id || !CAMERA_MEMOS.includes(r.memo ?? '')) continue
    const files = (r.files ?? []).filter(f => f && OK_ID.test(f.id ?? ''))
    if (!files.length || !/^\d{4}-\d{2}-\d{2}$/.test(r.shot_on)) continue
    const root = r.projects?.drive_url?.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? null
    if (!root) {
      skipped++
      continue
    }
    todo.push({ id: r.id, project_id: r.project_id, code: r.projects?.code ?? null, root, shot_on: r.shot_on, files })
  }
  return { todo, skipped }
}

// 현장 실측 사진 드라이브 자동 저장 규칙 (순수 함수 · tests/site-drive-auto.test.ts 가 확인)

export interface QueueRow {
  id: string
  project_id: string
  path: string
  marks: unknown[]
  created_at: string
  code: string | null
  drive_url: string | null
  drive_project_id: string | null
  folder_id: string | null
  orig_file_id: string | null
  orig_name: string | null
  marked_file_id: string | null
  marked_marks: unknown[] | null
  tries: number
  marked_path: string | null
  marked_render_marks: unknown[] | null
  rendered_at: string | null
}

const KST = 9 * 3600_000
/** 한국 시각 'YYYY-MM-DDTHH:MM' */
const kst = (iso: string) => new Date(Date.parse(iso) + KST).toISOString().slice(0, 16)

/** 'YYMMDD' (한국 시각) — 날짜 폴더 '<YYMMDD>_실측사진' */
export const dayOf = (iso: string) => kst(iso).slice(2, 10).replace(/-/g, '')
export const dayFolder = (iso: string) => `${dayOf(iso)}_실측사진`

/** 프로젝트 드라이브 폴더 id (drive_url 의 /folders/<id>) */
export const rootOf = (url: string | null | undefined) => url?.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? null

/** 보관함 경로의 확장자 → (확장자, 파일 종류). 모르는 것은 jpg */
export function extOf(path: string): { ext: string; mime: string } {
  const e = (path.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? 'jpg').toLowerCase()
  if (e === 'png') return { ext: 'png', mime: 'image/png' }
  if (e === 'webp') return { ext: 'webp', mime: 'image/webp' }
  if (e === 'heic' || e === 'heif') return { ext: e, mime: `image/${e}` }
  return { ext: 'jpg', mime: 'image/jpeg' }
}

/** 파일 이름 바탕 '<YYMMDD>_<HHMM>_실측_<사진 id 앞 6자>' — 사진을 지워도 다른 사진 이름과 겹치지 않게 id 를 붙임 */
export function baseName(row: Pick<QueueRow, 'id' | 'created_at'>): string {
  const t = kst(row.created_at)
  return `${t.slice(2, 10).replace(/-/g, '')}_${t.slice(11, 16).replace(':', '')}_실측_${row.id.replace(/-/g, '').slice(0, 6)}`
}

/** 치수를 고친 뒤 새로 만드는 치수선 파일 이름 꼬리 '_수정MMDD-HHMM' (한국 시각) */
export const reviseTail = (iso: string) => {
  const t = kst(iso)
  return `_수정${t.slice(5, 7)}${t.slice(8, 10)}-${t.slice(11, 13)}${t.slice(14, 16)}`
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export interface Plan {
  /** 원본을 (이 프로젝트 폴더에) 복사해야 함 */
  orig: boolean
  /** 치수선 그림을 복사해야 함 */
  marked: boolean
  /** 같은 프로젝트에 전 치수선 파일이 있어 새 이름(_수정…)으로 */
  revise: boolean
  /** 프로젝트가 바뀌어 새 폴더에 처음부터 */
  moved: boolean
}

/** 이 사진에 할 일 — 이미 한 것은 다시 하지 않음 · 치수선은 지금 치수와 같은 그림이 10분 자리 잡았을 때만 */
export function planFor(row: QueueRow, now = Date.now()): Plan {
  const moved = !!row.drive_project_id && row.drive_project_id !== row.project_id
  const fresh = !row.drive_project_id || moved
  const orig = fresh || !row.orig_file_id
  const settled = !!row.marked_path && !!row.rendered_at && same(row.marked_render_marks, row.marks) && now - Date.parse(row.rendered_at) >= 10 * 60_000
  const marked = settled && (fresh || !same(row.marked_marks, row.marked_render_marks))
  const revise = marked && !fresh && !!row.marked_file_id
  return { orig, marked, revise, moved }
}

/** 폴더 안에서 같은 내용(md5)의 파일 — 손으로 먼저 올린 사진이면 그 파일을 씀 */
export function findSame(files: { id: string; name: string; md5Checksum?: string }[], md5: string) {
  return files.find(f => f.md5Checksum && f.md5Checksum.toLowerCase() === md5.toLowerCase()) ?? null
}

/** 원본이 손으로 먼저 올린 파일(11/13 하이브 · 이름이 '<YYMMDD>_<HHMM>_실측NN' 꼴)인지 — 우리가 붙이는 이름(base)으로 시작하지 않음 */
export const isLegacy = (origName: string, base: string) => !origName.normalize('NFC').startsWith(base.normalize('NFC'))

/** 손으로 올린 원본 이름 → 그때 치수선 폴더에 둔 이름들 ('<이름>_치수.jpg' · 같은 이름 · '<이름>_치수선.jpg') */
export function legacyMarkedNames(origName: string): string[] {
  const n = origName.normalize('NFC')
  const stem = n.replace(/\.[A-Za-z0-9]{1,5}$/, '')
  const ext = n.slice(stem.length) || '.jpg'
  return [`${stem}_치수${ext}`, n, `${stem}_치수선${ext}`]
}

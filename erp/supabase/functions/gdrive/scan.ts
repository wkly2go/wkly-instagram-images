// 프로젝트 폴더 전체 훑기 — 순서와 규칙만 (드라이브 호출은 밖에서 받음 · 시험 tests/gdrive-scan.test.ts)
//  2026-12-27: 폴더를 하나씩 묻던 것을 40개씩 묶어 네 묶음 나란히 → 파일 수천 개 · 폴더 수백 개도 한 회차 안에 끝까지
export const SCAN_MAX_FILES = 60_000
export const SCAN_MAX_DEPTH = 20
const GROUP = 40
const LANES = 4

export interface ScanFile { id: string; name: string; mimeType?: string; parents?: string[]; createdTime?: string }
export interface ScanResult<T> { found: { file: T; path: string }[]; /** 끝까지 다 봤을 때만 '없어진 파일'을 뺄 수 있음 */ complete: boolean; timedOut: boolean }

export async function walkFolders<T extends ScanFile>(
  root: string,
  folderMime: string,
  list: (parents: string[], pageToken?: string) => Promise<{ files?: T[]; nextPageToken?: string }>,
  opts: { late?: () => boolean; maxFiles?: number; maxDepth?: number } = {},
): Promise<ScanResult<T>> {
  const late = opts.late ?? (() => false)
  const maxFiles = opts.maxFiles ?? SCAN_MAX_FILES, maxDepth = opts.maxDepth ?? SCAN_MAX_DEPTH
  const found = new Map<string, { file: T; path: string }>()
  const paths = new Map<string, string>([[root, '']])
  let level = [root], cut = false, timedOut = false
  for (let depth = 0; level.length; depth++) {
    if (depth >= maxDepth) { cut = true; break }
    const groups: string[][] = []
    for (let i = 0; i < level.length; i += GROUP) groups.push(level.slice(i, i + GROUP))
    const next: string[] = []
    const lane = async () => {
      for (let g = groups.shift(); g; g = groups.shift()) {
        const mine = new Set(g)
        let page: string | undefined
        do {
          if (late()) { timedOut = true; return }
          if (found.size >= maxFiles) { cut = true; return }
          const r = await list(g, page)
          for (const file of r.files ?? []) {
            const parent = file.parents?.find(p => mine.has(p))
            if (!parent || found.has(file.id)) continue
            const path = paths.get(parent) ?? ''
            found.set(file.id, { file, path })
            if (file.mimeType === folderMime && !paths.has(file.id)) {
              paths.set(file.id, path ? `${path}/${file.name}` : file.name)
              next.push(file.id)
            }
          }
          page = r.nextPageToken
        } while (page)
      }
    }
    await Promise.all(Array.from({ length: LANES }, lane))
    if (cut || timedOut) break
    level = next
  }
  return { found: [...found.values()], complete: !cut && !timedOut, timedOut }
}

/** 이번에 처음 목록에 들어왔지만 만든 지 이틀이 넘은 파일 = 새로 넣은 자료가 아니라 예전에 놓친 것 (수신방에 바로가기를 만들지 않음) */
export const missedBefore = (createdTime: string | undefined, now: string) => !!createdTime && Date.parse(now) - Date.parse(createdTime) > 2 * 24 * 3600_000

/** 목록에 있던 폴더가 이번에 다른 자리 · 이름 · 프로젝트가 됐는지 — 그 안의 줄도 함께 고쳐야 함 (구글은 폴더 하나만 알려 줌) */
export interface FolderSpot { project_id: string; path: string | null; name: string }
export const folderMoved = (was: FolderSpot, now: FolderSpot) => was.project_id !== now.project_id || (was.path ?? '') !== (now.path ?? '') || was.name !== now.name

/** 처음 보는 폴더 안을 따로 훑어야 하는지: 만든 지 한 시간이 넘었으면 밖에서 옮겨 온 것 (방금 만든 폴더는 안의 파일도 하나씩 알려 옴) */
export const cameFilled = (createdTime: string | undefined, now: string) => !!createdTime && Date.parse(now) - Date.parse(createdTime) > 3600_000

/**
 * 바뀐 폴더들의 안쪽 줄 맞추기 — 순서만 (고치기 · 빼기는 밖에서 받음)
 *  - 위쪽 폴더부터 옮기고, 빼는 것은 맨 뒤에(지운 폴더에서 먼저 꺼내 둔 폴더가 함께 빠지지 않게)
 *  - came = 밖에서 채워진 채 들어와 안을 따로 훑어야 하는 폴더 · done 이 false 면 시간이 다 된 것(같은 쪽을 다시 봐도 결과는 같음)
 */
export async function followMoves<T extends ScanFile>(o: {
  ids: string[]; fresh: Map<string, T>; was: Map<string, FolderSpot>; now: string; late: () => boolean
  locate: (parent: string | undefined) => Promise<{ project: string; path: string } | null>
  move: (f: T, at: { project: string; path: string }, path: string) => Promise<void>
  drop: (id: string) => Promise<void>
}): Promise<{ came: string[]; done: boolean }> {
  const came: string[] = [], gone: string[] = []
  const depth = (id: string) => (o.was.get(id)?.path ?? '').split('/').filter(Boolean).length
  for (const id of o.ids.filter(x => o.was.has(x) || o.fresh.has(x)).sort((a, b) => depth(a) - depth(b))) {
    if (o.late()) return { came, done: false }
    const f = o.fresh.get(id), prev = o.was.get(id)
    const at = f ? await o.locate(f.parents?.[0]) : null
    if (!f || !at) { if (prev) gone.push(id); continue }
    if (!prev) { if (cameFilled(f.createdTime, o.now) && !o.fresh.has(f.parents?.[0] ?? '')) came.push(id); continue }
    if (folderMoved(prev, { project_id: at.project, path: at.path, name: f.name })) await o.move(f, at, at.path ? `${at.path}/${f.name}` : f.name)
  }
  for (const id of gone) { if (o.late()) return { came, done: false }; await o.drop(id) }
  return { came, done: true }
}

/** 목록에 든 파일이 이만큼이면 전체 훑기를 하지 않음 — 훑기는 SCAN_MAX_FILES 에서 잘려 없어진 파일을 뺄 수도 없고, 5만 개쯤부터 처리 한도에 걸림 */
export const tooBig = (known: number | null | undefined) => (known ?? 0) > 52_000

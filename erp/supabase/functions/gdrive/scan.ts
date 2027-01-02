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

/** 목록에 든 파일이 이만큼이면 전체 훑기를 하지 않음 — 훑기는 SCAN_MAX_FILES 에서 잘려 없어진 파일을 뺄 수도 없고, 5만 개쯤부터 처리 한도에 걸림 */
export const tooBig = (known: number | null | undefined) => (known ?? 0) > 52_000

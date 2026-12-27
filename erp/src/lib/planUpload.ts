// 도면 올리기 — 이미지는 그대로, PDF 는 쪽마다 도면 한 장으로 (2026-12-27)
//   핀 · 사진 배치가 그림 위 비율 좌표라, PDF 도 그림으로 바꿔 두면 모든 기능이 그대로 쓰임.
//   원본 파일은 프로젝트 드라이브(수신방 › 도면)에 새 파일로 저장.
import type { Api } from './api'
import type { SitePlan } from './types'

export const PLAN_MAX_PAGES = 20
/** 도면 글자 · 치수가 읽히게 보드 슬라이드(2,400px)보다 크게 */
const PLAN_LONG_SIDE = 3600

export const isPdf = (f: { name: string; type: string }) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
export const planBase = (name: string) => name.normalize('NFC').replace(/\.[^.]+$/, '').trim() || '도면'
/** 쪽이 하나면 이름 그대로, 여럿이면 '이름 2쪽' */
export const planPageName = (base: string, page: number, pages: number) => (pages > 1 ? `${base} ${page}쪽` : base)
/** 수신방이 이름으로 분류하므로 '도면' 자리에 들어가게 */
export const planDriveName = (name: string) => (/도면|평면|입면|단면|상세도/.test(name.normalize('NFC')) ? name : `도면_${name}`)

const toFile = (b64: string, mime: string, name: string) => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type: mime })

/** 도면을 올리고 첫 쪽을 돌려준다. 가운데서 끊기면 올라간 쪽을 거두고 다시 던짐(반만 올라간 도면이 남지 않게) */
export async function uploadPlan(api: Api, projectId: string, file: File, onStep?: (text: string) => void): Promise<{ first: SitePlan; pages: number; total: number }> {
  const base = planBase(file.name)
  let files = [file]
  let total = 1
  if (isPdf(file)) {
    const { readPdfPages } = await import('./pdfImport')
    const r = await readPdfPages(file, { longSide: PLAN_LONG_SIDE, max: PLAN_MAX_PAGES, onPage: (n, t) => onStep?.(`PDF 읽는 중 ${n}/${t}`) })
    total = r.total
    files = r.pages.map((p, i) => toFile(p.data, p.mime, `${planPageName(base, i + 1, r.pages.length)}.jpg`))
  }
  const made: SitePlan[] = []
  try {
    // 목록이 새것부터라 마지막 쪽을 먼저 올려 1쪽이 맨 앞에 오게
    for (let i = files.length - 1; i >= 0; i--) {
      if (files.length > 1) onStep?.(`올리는 중 ${files.length - i}/${files.length}`)
      const up = await api.uploadSitePhoto(projectId, files[i])
      made.push(await api.saveSitePlan({ project_id: projectId, path: up.path, name: planPageName(base, i + 1, files.length) }))
    }
  } catch (e) {
    for (const p of made) await api.deleteSitePlan(p.id).catch(() => undefined)
    throw e
  }
  return { first: made[made.length - 1], pages: files.length, total }
}

/** 원본을 프로젝트 드라이브 수신방에 새 파일로. 못 하면 false (도면은 이미 올라가 있음) */
export async function planToDrive(api: Api, projectId: string, file: File): Promise<boolean> {
  try {
    const name = planDriveName(file.name)
    const mime = file.type || (isPdf(file) ? 'application/pdf' : 'application/octet-stream')
    const s = await api.inboxUploadStart(projectId, { name, mime, size: file.size })
    const { uploadLarge } = await import('./gdrive')
    const g = await uploadLarge('', file, s.folder_id, async () => s.url)
    if (!g.id) return false
    await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name })
    return true
  } catch {
    return false
  }
}

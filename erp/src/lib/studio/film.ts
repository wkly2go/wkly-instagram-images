// 캐러셀의 한 장을 영상으로 (2026-12-27 대표 '트랜드 나우에 가장 핫한 밈 영상을 포함해' · '밈영상은 트랜드 기사내부에 포함시켜')
// 그 장의 그림 대신 MP4 를 같은 차례에 올린다. 만든 그림과 사진은 그대로 남아 빼면 다시 그림으로 올라간다
import { CLIP_MAX } from '../reelPublish.ts'
import type { SeriesKey, StudioDoc } from './model'
import type { StudioApi } from './studioApi'

export const FILM_ACCEPT = 'video/mp4'
/** TREND NOW 에서 영상이 들어가는 장 (2번째) */
export const FILM_PAGE = 1
const slotAt = (doc: StudioDoc, n: number) => doc.pages[n]?.[1]?.split(',')[0] ?? ''
/** 영상으로 올라가는 장. 없으면 -1 (표지는 늘 그림) */
export const filmPage = (doc: StudioDoc | null | undefined): number => (doc?.film ? doc.pages.findIndex((_, n) => n > 0 && slotAt(doc, n) === doc.film!.slot) : -1)
export const canFilm = (series: SeriesKey, doc: StudioDoc | null | undefined): boolean => series === 'trend' && !!doc?.classic && !!slotAt(doc, FILM_PAGE)

/** 인스타그램 캐러셀이 받는 영상인지. 비율이 다르면 표지에 맞춰 잘리니 3:4 만 */
export function filmProblem(f: { name: string; type: string; size: number }, v?: { width: number; height: number; seconds: number }): string | null {
  if (f.type !== FILM_ACCEPT) return `${f.name}: MP4 영상만 넣을 수 있습니다.`
  if (f.size > CLIP_MAX) return `${f.name}: 40MB가 넘습니다.`
  if (!v) return null
  if (!v.width || Math.abs(v.width / v.height - 3 / 4) > 0.01) return `${f.name}: 세로 3:4 (1080×1440) 영상만 넣을 수 있습니다.`
  return v.seconds >= 3 && v.seconds <= 60 ? null : `${f.name}: 3초부터 60초까지만 넣을 수 있습니다.`
}
const look = (file: File) => new Promise<{ width: number; height: number; seconds: number }>((yes, no) => {
  const v = document.createElement('video'), url = URL.createObjectURL(file), end = (fn: () => void) => { window.clearTimeout(late); URL.revokeObjectURL(url); fn() }
  const late = window.setTimeout(() => end(() => no(new Error(`${file.name}: 이 영상을 읽지 못했습니다.`))), 15_000)
  v.preload = 'metadata'
  v.onloadedmetadata = () => end(() => yes({ width: v.videoWidth, height: v.videoHeight, seconds: v.duration }))
  v.onerror = () => end(() => no(new Error(`${file.name}: 이 영상을 읽지 못했습니다.`)))
  v.src = url
})
/** 영상을 넣거나(file) 뺌(null). 지금 저장된 것에 이어 고침 */
export async function putFilm(api: StudioApi, item: string, file: File | null): Promise<void> {
  const bad = file && (filmProblem(file) ?? filmProblem(file, await look(file)))
  if (bad) throw new Error(bad)
  const x = await api.studioItem(item)
  if (!x || !canFilm(x.series, x.doc)) throw new Error('영상을 넣을 수 없는 콘텐츠입니다. 새로고침해 주세요.')
  const { film: _, ...rest } = x.doc
  const doc: StudioDoc = file ? { ...rest, film: { slot: slotAt(x.doc, FILM_PAGE), path: await api.addStudioFilm(x.id, file) } } : rest
  await api.saveStudio({ id: x.id, series: x.series, week: x.week, revision: x.revision, doc, title: x.title })
}
/** n 번째 장이 영상이면 올릴 파일, 아니면 null */
export const filmFile = async (api: StudioApi, doc: StudioDoc, n: number): Promise<File | null> =>
  (filmPage(doc) === n ? new File([await api.studioFilm(doc.film!.path)], `${n + 1}.mp4`, { type: FILM_ACCEPT }) : null)

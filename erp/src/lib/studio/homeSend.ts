// '확인하고 배포' 한 번에: 검수에 올리고 → 승인하고 → 홈페이지 줄에 세움 (2026-12-27 대표 '홈페이지에는 자동으로 업데이트 할 수 있는 구조를 만들고')
//  사진과 글은 화면에서 본 것 그대로. 검수자가 누를 때만 부를 것
import type { Api } from '../api'
import { uploadProblem, type Review } from '../contentReview'
import { interviewRow, itemRows, photoIds, popupRow, publishAt, rowProblem, storyRow, trendRow, type HomeRow } from './homePost'
import { homeIssues, homeText, itemFile, itemIssues, itemsText, nextItems, partTitle, type Permit } from './popup'
import { heldItems, itemAt } from './itemPlan'
import type { PopupPart, PopupRow } from './popupApi'
import { itemJpg, popupBitmap } from './popupPhoto'
import { widePhoto } from './pictures'
import type { StudioDoc } from './model'
import { storyIssues, storyText } from './story'
import type { StoryRow } from './storyApi'
import { storyFiles } from './storyFiles'
import { articleText, homeIssues as trendIssues, homePhotoIds } from './trendArticle'
import type { TrendRow } from './trendApi'

export type HomeTarget = { kind: PopupPart; id: string } | { kind: 'trend' | 'story'; id: string }
/** 배포 전에 보는 것: 글 · 사진 · 고칠 것 */
export interface HomePack { title: string; caption: string; files: File[]; rows: HomeRow[]; at: string | null; review: string | null; block: string[]; warn: string[]; link(review: string): Promise<void> }

const NAMES = (n: number) => Array.from({ length: n }, (_, i) => String(i))
async function packPopup(api: Api, row: PopupRow, part: PopupPart, today: string, light: boolean): Promise<HomePack> {
  const posts = part === 'item' ? (await api.listItemPosts()).filter(p => p.source_id === row.id) : []
  const list = nextItems(row.doc.items, heldItems(row, posts)), d = part === 'item' ? { ...row.doc, items: list } : { ...row.doc, items: [] }
  const issues = part === 'item' ? itemIssues(row.doc, list) : homeIssues(row.doc, row.permit as Permit, today), files: File[] = []
  if (!light && !issues.some(x => x.block)) {
    if (part === 'item') for (const [n, i] of list.entries()) files.push(await itemJpg(await popupBitmap(api, i.photo), i, itemFile(n, i)))
    else {
      const [p] = await api.popupPhotos([d.cover])
      if (!p) throw new Error('대표 사진을 찾지 못했습니다.')
      files.push(new File([await api.popupPhotoFile(p)], '01_대표.jpg', { type: 'image/jpeg' }))
    }
  }
  return {
    title: partTitle(d.title, part).slice(0, 80), caption: part === 'item' ? itemsText(d, list) : homeText(d), files, at: part === 'item' ? itemAt() : null,
    // 앞 묶음이 이미 줄에 섰으면 새 검수로 보냄
    review: part !== 'item' ? row.home_review_id : posts.some(p => p.review_id === row.item_review_id) ? null : row.item_review_id,
    rows: part === 'item' ? itemRows(row.id, d, NAMES(files.length)) : [popupRow(row.id, d, NAMES(files.length))],
    block: issues.filter(x => x.block).map(x => x.text), warn: issues.filter(x => !x.block).map(x => x.text),
    link: rid => api.linkPopup(row.id, part, rid, d),
  }
}
async function packTrend(api: Api, row: TrendRow, studio: StudioDoc | null, light: boolean): Promise<HomePack> {
  const d = row.doc, issues = trendIssues(d), ids = homePhotoIds(studio), block = issues.filter(x => x.block).map(x => x.text), files: File[] = []
  if (ids.length < 3 || ids.some(x => !x)) block.push('캐러셀에 사진을 모두 넣어야 홈페이지 글을 올릴 수 있습니다.')
  if (!light && !block.length) {
    const list = await api.studioPhotos(ids as string[])
    for (const [i, id] of ids.entries()) {
      const p = list.find(x => x.id === id)
      if (!p) throw new Error('홈페이지에 넣을 사진을 찾지 못했습니다.')
      files.push(await widePhoto(await api.studioPhotoFile(p), `0${i + 1}_${['대표', '본문1', '본문2'][i]}.jpg`))
    }
  }
  return { title: d.title.trim().slice(0, 80), caption: articleText(d), files, at: publishAt(row.publish_on), review: row.home_review_id, rows: [trendRow(row.id, d, NAMES(files.length))], block, warn: issues.filter(x => !x.block).map(x => x.text), link: rid => api.linkTrendHome(row.id, rid, d) }
}
async function packStory(api: Api, row: StoryRow, light: boolean): Promise<HomePack> {
  const d = row.doc, issues = storyIssues(d), block = issues.filter(x => x.block).map(x => x.text)
  const files = light || block.length ? [] : await storyFiles(api, d)
  return { title: d.title.trim().slice(0, 80), caption: storyText(d), files, at: publishAt(row.publish_on), review: row.home_review_id, rows: [storyRow(row.id, d, NAMES(files.length))], block, warn: issues.filter(x => !x.block).map(x => x.text), link: rid => api.linkStoryHome(row.id, rid, d) }
}
/** light: 사진은 받지 않고 채울 것이 남았는지만 (이것으로 올리지 말 것) */
export async function packHome(api: Api, t: HomeTarget, today: string, light = false): Promise<HomePack> {
  if (t.kind === 'trend') {
    const row = await api.trend(t.id)
    if (!row) throw new Error('지워진 원고입니다. 새로고침해 주세요.')
    return packTrend(api, row, row.studio_id ? (await api.studioItem(row.studio_id))?.doc ?? null : null, light)
  }
  if (t.kind === 'story') {
    const row = await api.story(t.id)
    if (!row) throw new Error('지워진 기사입니다. 새로고침해 주세요.')
    return packStory(api, row, light)
  }
  const row = await api.popup(t.id)
  if (!row) throw new Error('지워진 팝업입니다. 새로고침해 주세요.')
  return packPopup(api, row, t.kind, today, light)
}

/** 승인된 검수에서 홈페이지 글을 만듦: 승인한 그때의 글과 사진만 */
export async function rowsOfReview(api: Api, r: Review): Promise<{ rows: HomeRow[]; at: string | null }> {
  const photos = photoIds(r), p = await api.popupOfReview(r.id)
  if (p?.home_review_id === r.id && p.home_doc) return { rows: [popupRow(p.id, p.home_doc, photos)], at: null }
  if (p?.item_review_id === r.id && p.item_doc) return { rows: itemRows(p.id, p.item_doc, photos), at: null }
  const t = await api.trendOfReview(r.id)
  if (t?.home_doc) return { rows: [trendRow(t.id, t.home_doc, photos)], at: publishAt(t.publish_on) }
  const s = await api.storyOfReview(r.id)
  if (s?.home_doc) return { rows: [storyRow(s.id, s.home_doc, photos)], at: publishAt(s.publish_on) }
  const a = await api.articleOfReview(r.id)
  if (a?.home_review_id === r.id && a.home_doc) return { rows: [interviewRow(a.interview_id, a.home_doc, photos)], at: null }
  throw new Error('이 글을 만든 자료를 찾지 못했습니다. 홈페이지에 직접 올린 뒤 주소를 적어 주세요.')
}
export async function queueHome(api: Api, review: string): Promise<number> {
  const r = (await api.listReviews()).find(x => x.id === review)
  if (!r) throw new Error('배포할 글을 찾지 못했습니다. 새로고침해 주세요.')
  const { rows, at } = await rowsOfReview(api, r), bad = rows.map(rowProblem).find(Boolean)
  if (bad) throw new Error(bad)
  return api.addHomePosts(review, rows, at)
}
export async function sendHome(api: Api, pack: HomePack, onStep: (s: string) => void): Promise<number> {
  const old = pack.review ? (await api.listReviews()).find(x => x.id === pack.review && x.status !== '내림' && x.status !== '게시함') : undefined
  const problem = uploadProblem(pack.title, pack.files)
  if (problem) throw new Error(problem)
  const id = old?.id ?? crypto.randomUUID(), version = (old?.version ?? 0) + 1
  if (old?.status === '승인') throw new Error('이미 확인한 글입니다. 아래 목록에서 올려 주세요.')
  await api.submitReview({ id, version, title: pack.title, kind: '홈페이지', caption: pack.caption, files: pack.files }, (a, b) => onStep(`올리는 중 ${a + 1} / ${b}`))
  await pack.link(id)
  await api.decideReview(id, version, true, '')
  onStep('줄에 넣는 중')
  return queueHome(api, id)
}

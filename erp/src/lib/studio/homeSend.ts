// '확인하고 배포' 한 번에: 검수에 올리고 → 승인하고 → 홈페이지 줄에 세움 (2026-12-27 대표 '홈페이지에는 자동으로 업데이트 할 수 있는 구조를 만들고')
//  사진과 글은 화면에서 본 것 그대로. 검수자가 누를 때만 부를 것
import type { Api } from '../api'
import { addDays } from '../date'
import { todayKst } from '../interviews'
import { uploadProblem, type Review } from '../contentReview'
import type { Draft } from './draftApi'
import { draftRow, interviewRow, itemRows, photoIds, popupRow, publishAt, rowProblem, seriesDoc, storyRow, trendRow, type HomeRow } from './homePost'
import { postText } from '../../../supabase/functions/auto-writer/rules.ts'
import { homeIssues, homeText, itemFile, itemIssues, itemsText, nextItems, partTitle, type Permit } from './popup'
import { heldItems, itemAt } from './itemPlan'
import type { PopupPart, PopupRow } from './popupApi'
import { itemJpg, popupBitmap } from './popupPhoto'
import { widePhoto } from './pictures'
import type { StudioDoc } from './model'
import type { Answers } from './legalRules'
import { articleText as interviewText, issues as interviewIssues, seedArticle } from './interviewArticle'
import type { AutoSlot } from './autoWeekApi'
import { storyIssues, storyText } from './story'
import type { StoryRow } from './storyApi'
import { storyFiles } from './storyFiles'
import { articleText, homeIssues as trendIssues, homePhotoIds } from './trendArticle'
import type { TrendRow } from './trendApi'

export type HomeTarget = { kind: PopupPart; id: string } | { kind: 'trend' | 'story' | /** 시리즈 편의 홈페이지 글 */ 'post'; id: string } | /** 인터뷰 편: id 는 그 인터뷰, files 는 이 창에서 고른 사진 */ { kind: 'interview'; id: string; slot: AutoSlot; files?: File[] }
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
/** 사진을 아주 작게 줄인 밝기 64칸. 이름이 달라도 같은 사진인지 봄 */
async function shot(blob: Blob): Promise<{ blob: Blob; w: number; h: number; tone: number[] }> {
  const img = await createImageBitmap(blob), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!
  c.width = c.height = 8; x.drawImage(img, 0, 0, 8, 8)
  const p = x.getImageData(0, 0, 8, 8).data, w = img.width, h = img.height
  img.close()
  return { blob, w, h, tone: Array.from({ length: 64 }, (_, i) => (p[i * 4] + p[i * 4 + 1] + p[i * 4 + 2]) / 3) }
}
type Shot = Awaited<ReturnType<typeof shot>> & { url: string; alt: string }
const same = (a: Shot, b: Shot) => a.tone.reduce((n, v, i) => n + Math.abs(v - b.tone[i]), 0) / 64 < 7
const EXT: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp' }
const asFile = (b: Blob, name: string) => new File([b], `${name}.${EXT[b.type] ?? 'jpg'}`, { type: EXT[b.type] ? b.type : 'image/jpeg' })
/** 캐러셀에 들어간 원본 사진. 글자까지 그려진 완성 카드(장을 꽉 채운 한 장)는 사진이 아니라 뺌 */
async function studioShots(api: Api, studio: string): Promise<Blob[]> {
  const doc = (await api.studioItem(studio))?.doc
  if (!doc) return []
  const cards = new Set((doc.free ?? []).flatMap(p => (p?.length === 1 && p[0].t === 'photo' && p[0].w >= 1080 && p[0].h >= 1340 ? [p[0].slot] : [])))
  const ids = [...new Set(Object.entries(doc.photos).filter(([k, v]) => v && !cards.has(k)).map(([, v]) => v as string))]
  return Promise.all((await api.studioPhotos(ids)).map(p => api.studioPhotoFile(p)))
}
/** 글에 적힌 홈페이지 사진 먼저, 세 장이 안 되면 같은 편의 인스타그램 사진(릴스는 커버)으로 채움 */
async function seriesShots(api: Api, row: Draft): Promise<{ list: Shot[]; by: string }> {
  const list: Shot[] = [], put = async (blob: Blob, url: string, alt: string) => { const s = { ...await shot(blob), url, alt }; if (!list.some(x => same(x, s))) list.push(s) }
  const got = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error('홈페이지 사진을 받지 못했습니다. 잠시 뒤 다시 열어 주세요.'); return r.blob() }
  for (const p of row.doc!.photos.slice(0, 18)) await put(await got(p.url), p.url, p.alt)
  const own = list.length
  if (own < 3 && row.slot?.studio_id) {
    for (const b of await studioShots(api, row.slot.studio_id)) if (list.length < 8) await put(b, '', '')
  }
  if (!list.length && row.slot) {
    const s = (await api.autoSlots(row.slot.day, row.slot.day)).find(x => x.id === row.slot_id)
    if (s?.job?.cover) await put(await got(await api.videoPreviewUrl(s.job.cover)), '', '')
  }
  return { list, by: [own && '더위클리 홈페이지에 먼저 올린 글의 사진이며 출처는 각 글에 적혀 있습니다', list.length > own && '같은 편의 인스타그램 게시물에 쓴 사진입니다'].filter(Boolean).join('. ') }
}
/** 브랜드가 준 키비주얼이 섞일 수 있는 시리즈는 사진에 손대지 않음(자르기 · 여백 채우기 금지). 직접 찍거나 공간이 준 사진만 가로판을 만듦 */
const OURS = ['howto', 'venue']
async function packPost(api: Api, row: Draft, light: boolean): Promise<HomePack> {
  const block = row.status === '고칠 것' ? (row.checks.length ? [...row.checks] : [row.error || '글을 고쳐야 합니다.']) : !row.doc ? ['글을 아직 쓰고 있습니다.'] : row.status === '게시함' ? ['이미 홈페이지에 올린 글입니다.'] : []
  const doc = row.doc ?? { title: row.title, lead: '', body: '', info: [], photos: [], tags: [] }, files: File[] = []
  let photos = doc.photos, by = ''
  if (!light && !block.length) {
    const s = await seriesShots(api, row), list = s.list
    by = s.by
    if (!list.length) block.push('사진이 한 장도 없습니다. SNS 편에 사진을 넣은 뒤 다시 열어 주세요.')
    else {
      const wide = OURS.includes(row.line) ? -1 : list.findIndex(x => x.w / x.h >= 1.2 && x.w >= 1200)
      if (wide > 0) list.unshift(...list.splice(wide, 1))
      files.push(OURS.includes(row.line) ? await widePhoto(list[0].blob, '01_대표.jpg') : asFile(list[0].blob, '01_대표'), ...list.map((x, i) => asFile(x.blob, `${String(i + 2).padStart(2, '0')}_사진`)))
      photos = list.map(x => ({ url: x.url, alt: x.alt }))
    }
  }
  const d = seriesDoc(row, doc, photos, by), when = row.slot ?? { day: row.day, hm: '10:00' }
  return { title: doc.title.trim().slice(0, 80), caption: postText(doc), files, at: publishAt(when.day, Date.now(), when.hm), review: row.home_review_id ?? null, rows: [draftRow(row.id, d, NAMES(files.length))], block, warn: [], link: rid => api.linkDraftHome(row.id, rid, row.revision, d) }
}
/** light: 사진은 받지 않고 채울 것이 남았는지만 (이것으로 올리지 말 것) */
/** 인터뷰 편의 홈페이지 글: 받은 답변 그대로(저장해 둔 글이 있으면 그 글). 사진은 그 편에 쓴 브랜드 사진을 손대지 않고 씀 */
async function packInterview(api: Api, t: Extract<HomeTarget, { kind: 'interview' }>, light: boolean): Promise<HomePack> {
  const iv = (await api.listInterviews()).find(x => x.id === t.id)
  if (!iv) throw new Error('지워진 인터뷰입니다. 새로고침해 주세요.')
  const row = await api.article(iv.id), d = row?.doc ?? seedArticle(iv), list = interviewIssues(d, iv, 'home'), text = interviewText(d)
  const block = list.filter(x => x.block).map(x => x.text), files: File[] = [], seen: Shot[] = []
  if (text.length <= (t.slot.studio?.doc.caption ?? '').length) block.push('인스타그램 글보다 짧습니다. 답변을 더 넣어 주세요.')
  if (!light) {
    for (const b of t.files?.length ? t.files : t.slot.studio_id ? await studioShots(api, t.slot.studio_id) : []) {
      const s = { ...await shot(b), url: '', alt: '' }
      if (seen.length < 8 && !seen.some(x => same(x, s))) { seen.push(s); files.push(asFile(b, `${String(seen.length).padStart(2, '0')}_사진`)) }
    }
    if (!files.length) block.push('브랜드가 보낸 사진이 없습니다. 아래에서 골라 주세요.')
  }
  return {
    title: d.title.trim().slice(0, 80), caption: text, files, at: publishAt(t.slot.day, Date.now(), t.slot.hm), review: row?.home_review_id ?? null, rows: [interviewRow(iv.id, d, NAMES(files.length))], block,
    warn: [...(/^(사용 )?가능/.test(iv.image_use ?? '') ? [] : [`사진 사용 허락이 '${iv.image_use || '미확인'}'입니다. 브랜드가 허락한 사진인지 확인해 주세요.`]), ...list.filter(x => !x.block).map(x => x.text)],
    link: async rid => { if (!row) await api.saveArticle(iv.id, 0, d); await api.linkArticle(iv.id, 'home', rid, d) },
  }
}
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
  if (t.kind === 'post') {
    const row = await api.draft(t.id)
    if (!row) throw new Error('지워진 글입니다. 새로고침해 주세요.')
    return packPost(api, row, light)
  }
  if (t.kind === 'interview') return packInterview(api, t, light)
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
  const g = await api.draftOfReview(r.id)
  if (g?.home_doc) { const when = g.slot ?? { day: g.day, hm: '10:00' }; return { rows: [draftRow(g.id, g.home_doc, photos)], at: publishAt(when.day, Date.now(), when.hm) } }
  const a = await api.articleOfReview(r.id)
  if (a?.home_review_id === r.id && a.home_doc) {
    const s = (await api.autoSlots(addDays(todayKst(), -7), addDays(todayKst(), 21))).find(x => x.line === 'interview' && x.status !== '쉼' && x.used?.[0] === a.interview_id)
    return { rows: [interviewRow(a.interview_id, a.home_doc, photos)], at: s ? publishAt(s.day, Date.now(), s.hm) : null }
  }
  throw new Error('이 글을 만든 자료를 찾지 못했습니다. 홈페이지에 직접 올린 뒤 주소를 적어 주세요.')
}
export async function queueHome(api: Api, review: string): Promise<number> {
  const r = (await api.listReviews()).find(x => x.id === review)
  if (!r) throw new Error('배포할 글을 찾지 못했습니다. 새로고침해 주세요.')
  const { rows, at } = await rowsOfReview(api, r), bad = rows.map(rowProblem).find(Boolean)
  if (bad) throw new Error(bad)
  return api.addHomePosts(review, rows, at)
}
export async function sendHome(api: Api, pack: HomePack, onStep: (s: string) => void, legal: Answers): Promise<number> {
  const old = pack.review ? (await api.listReviews()).find(x => x.id === pack.review && x.status !== '내림' && x.status !== '게시함') : undefined
  const problem = uploadProblem(pack.title, pack.files)
  if (problem) throw new Error(problem)
  const id = old?.id ?? crypto.randomUUID(), version = (old?.version ?? 0) + 1
  if (old?.status === '승인') throw new Error('이미 확인한 글입니다. 아래 목록에서 올려 주세요.')
  await api.submitReview({ id, version, title: pack.title, kind: '홈페이지', caption: pack.caption, files: pack.files }, (a, b) => onStep(`올리는 중 ${a + 1} / ${b}`))
  await pack.link(id)
  await api.legalOk(id, version, legal)
  await api.decideReview(id, version, true, '')
  onStep('줄에 넣는 중')
  return queueHome(api, id)
}

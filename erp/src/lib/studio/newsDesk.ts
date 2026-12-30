import { filesOf, type Review, type PostMedia } from '../contentReview.ts'
import { bodyFor, CLIP_MAX, IMAGE_MAX, PUBLISH_MAX, publishProblem, publishTo, type Service } from '../reelPublish.ts'
import { timeLabel, toDateKey } from '../date.ts'
import { rowProblem, storyRow, type HomeRow } from './homePost.ts'
import { storyIssues, storyShots, type StoryDoc } from './story.ts'
import type { StoryRow } from './storyApi.ts'
import { summarizeVisits, validateVisits, type Visit } from './newsField.ts'

export const stages = { draft: '작성 중', review: '검수 대기', returned: '수정 요청', approved: '승인', released: '발행 관리' }
export const relations = { none: '이해관계 없음', provided: '무상 제공', own: '자사 사례', ad: '광고·협찬' }
export const checks = { facts: '수치와 인용을 원문과 대조했습니다.', rights: '선택한 모든 채널의 사진·영상 사용권을 확인했습니다.', privacy: '얼굴·연락처·대기 번호 등 개인정보를 가렸습니다.', reply: '당사자의 입장과 반론 기회를 확인했습니다.' }
export interface Brief {
  question: string; evidence: string; memo: string; credit: string; disclosure: string; business_id: string
  relation: keyof typeof relations | ''; facts: boolean; rights: boolean; privacy: boolean; reply: boolean
}
export const emptyBrief: Brief = { question: '', evidence: '', memo: '', credit: '', disclosure: '', relation: '', business_id: '', facts: false, rights: false, privacy: false, reply: false }
export type Copy = { review_id: string; version: number; service: Service; body: string; title: string }
export type Head = { id: string; title: string; revision: number; status: keyof typeof stages; story_id: string; created_by: string; updated_by: string; updated_at: string; publish_at: string | null }
export type Draft = { brief: Brief; visits: Visit[]; rights_until: string | null; publish_at: string | null; social: Copy[] }
export type Package = { home_review_id: string | null; home_version: number | null; story_doc: StoryDoc | null; home_post: HomeRow | null }
export type Article = Head & Draft & Package & { approved_by: string | null; approved_at: string | null }
export type Decision = 'save' | 'submit' | 'approve' | 'return'
export type NewsLog = { id: number; action: string; revision: number; actor: string; at: string; note: string }
export type Channel = {
  service: PostMedia; status: string; url: string | null; error: string | null; publish_at: string | null; posted_at: string | null
  metrics: (Record<'views' | 'comments' | 'shares' | 'saves' | 'likes' | 'reach', number | null> & { measured_at: string }) | null
}
export type Progress = { channels: Channel[]; confirmed_at: string | null; held_at?: string | null; hold_reason?: string | null }
export const localTime = (iso: string | null) => iso && Number.isFinite(Date.parse(iso)) ? toDateKey(iso) + 'T' + timeLabel(iso) : ''
export function toInstant(s: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null
  const instant = s + ':00+09:00'
  // 2월 30일이나 24시를 다음 날로 자동 보정하지 않는다.
  return localTime(instant) === s ? new Date(instant).toISOString() : null
}
export function usable(r: Review, service: Service) {
  if (r.status !== '승인' || r.posts?.some(post => post.service === service && post.status !== '실패')) return false
  const files = filesOf(r, r.version)
  return publishTo(r.kind, files).includes(service) && files.every(file =>
    file.size <= (r.kind === '릴스' ? PUBLISH_MAX : file.mime === 'video/mp4' ? CLIP_MAX : IMAGE_MAX))
}
export function newCopy(service: Service, doc: StoryDoc, review?: Review): Copy {
  return { service, review_id: review?.id ?? '', version: review?.version ?? 0,
    title: service === 'youtube' ? [...doc.title].slice(0, 100).join('') : '', body: bodyFor(service, [doc.lead, doc.title, '원문 {{url}}'].filter(Boolean).join('\n\n')) }
}
export function visitFact(visits: Visit[]) {
  const v = summarizeVisits(visits)
  if (!v.valid) return null
  const details = [`방문 ${v.total}건 중 ${v.valid}건이 비교 조건에 맞았다.`, `평일과 토요일을 모두 비교할 수 있는 곳은 ${v.paired}곳이다.`]
  if (v.medianError !== null) details.push(`단일 안내 ${v.pointCount}건의 실제 대기 시간에서 안내 시간을 뺀 값의 중앙값은 ${v.medianError}분이다.`)
  if (v.rangeCount) details.push(`범위 안내 ${v.rangeCount}건 중 ${v.rangeInside}건이 안내 범위 안에 들었다.`)
  return { text: details.join(' '), asof: visits.map(v => v.date).sort().at(-1)!, from: '더위클리 현장 확인', url: '' }
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
}
function reviewedPhotos(home: Review, doc: StoryDoc) {
  const files = filesOf(home, home.version)
  if (files.length !== storyShots(doc) || files.some(file => !file.mime.startsWith('image/'))) return null
  const ids = files.map(file => file.id)
  return new Set(ids).size === ids.length ? ids : null
}
export function submission(d: Draft, s: StoryRow, reviews: Review[], today: string): Draft & Package {
  const doc = s.doc, b = d.brief
  const home = reviews.find(r => r.id === s.home_review_id && r.kind === '홈페이지' && ['검수 대기', '승인'].includes(r.status))
  if (!home || !same(doc, s.home_doc)) throw Error('글과 사진을 저장하고 최신 원고를 검수함에 보내 주세요.')
  const issue = storyIssues(doc).find(x => x.block)
  if (issue) throw Error(issue.text)
  const photos = reviewedPhotos(home, doc)
  if (!photos) throw Error('검수 사진의 수와 형식을 확인해 주세요.')
  const home_post = storyRow(s.id, doc, photos)
  const problem = rowProblem(home_post)
  if (problem) throw Error(problem)
  if (!d.publish_at || !Number.isFinite(Date.parse(d.publish_at)) || (d.rights_until !== null &&
      (!toInstant(d.rights_until + 'T00:00') || d.rights_until < today || d.rights_until < toDateKey(d.publish_at)))) {
    throw Error('발행 시각과 사용 기한을 확인하세요.')
  }
  if (!doc.writer.trim() || !b.evidence.trim() || !b.credit.trim() || !Object.hasOwn(relations, b.relation) || !b.facts || !b.privacy || !b.rights || !b.reply) throw Error('기자명·근거·권리·이해관계와 네 가지 확인 사항을 채워 주세요.')
  const notice = b.relation === 'none' ? '' : b.disclosure.trim()
  if (b.relation !== 'none' && (!notice || !doc.lead.startsWith(notice))) throw Error('첫 문단을 공시 문구로 시작해 주세요.')
  if (new Set(d.social.map(c => c.service)).size !== d.social.length) throw Error('채널은 한 번씩만 고를 수 있습니다.')
  const social = d.social.map(c => {
    if (!reviews.some(r => r.id === c.review_id && c.version === r.version && usable(r, c.service))) throw Error('채널에 맞는 최신 승인본을 선택해 주세요.')
    const body = bodyFor(c.service, c.body), title = c.title.trim()
    const bad = publishProblem(body, title, [c.service])
    if (bad) throw Error(bad)
    if (notice && !body.startsWith(notice)) throw Error('채널별 문구도 공시로 시작해 주세요.')
    return { ...c, body, title }
  })
  return { ...d, brief: { ...b }, visits: validateVisits(d.visits), social, home_review_id: home.id,
    home_version: home.version, home_post, story_doc: structuredClone(doc) }
}
/** 승인 버튼은 서버에 저장된 최종 HTML과 같은 내용·순서인지 비교한 후에만 연다. */
export function exactVersion(article: Article, s: StoryRow, reviews: Review[]) {
  const home = reviews.find(r => r.id === article.home_review_id)
  if (!home || home.kind !== '홈페이지' || home.version !== article.home_version || article.story_id !== s.id ||
      (home.status !== '승인' && !(home.status === '검수 대기' && article.status === 'review'))) return false
  const photos = reviewedPhotos(home, s.doc)
  return !!photos && same(article.story_doc, s.doc) && same(s.home_doc, s.doc) &&
    s.home_review_id === home.id && same(article.home_post, storyRow(s.id, s.doc, photos)) &&
    article.social.every(c => reviews.some(r => r.id === c.review_id && r.version === c.version && usable(r, c.service)))
}

/** 분자나 분모가 없거나 도달이 0일 때는 성과율을 만들지 않는다. */
export function perThousand(value: number | null, reach: number | null) {
  if (reach == null || reach <= 0 || value == null || value < 0 || !Number.isFinite(value) || !Number.isFinite(reach)) return '—'
  return (value * 1000 / reach).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '건'
}

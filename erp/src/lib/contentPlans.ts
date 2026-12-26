// 제작 › 만들 목록 (2026-12-25 대표 '지금 기획중인 우리 컨텐츠를 모두 리스트업해')
//  아직 작업물이 없는 기획은 표 content_plans 에서, 만들고 있는 것은 제작실 자료(영상 · 캐러셀 · 인터뷰 · 검수)에서 바로 읽어 한 줄씩. 옮겨 적지 않음
import { statusLabel, type Review } from './contentReview.ts'
import { partTitle } from './studio/popup.ts'
import type { SalesInterview } from './types.ts'
import type { VideoEditJob } from './videoEdits.ts'

export const PLAN_KINDS = ['릴스', '캐러셀', '홈페이지 글', '인터뷰', '뉴스레터', '백링크 기사', '광고 소재', '기타'] as const
export type PlanKind = (typeof PLAN_KINDS)[number]
export const PLAN_STATES = ['기획', '확인 대기', '보류', '완료'] as const
export type PlanState = (typeof PLAN_STATES)[number]
export interface PlanDraft { title: string; kind: PlanKind; state: PlanState; due_on: string | null; due_time: string | null; /** 날짜가 확정됐는지. false 면 '제안' */ due_sure: boolean; note: string; link: string }
export interface ContentPlan extends PlanDraft { id: string }
/** 제작실에서 만들던 캐러셀 가운데 아직 검수로 보내지 않은 것 */
export interface StudioDraft { id: string; title: string; updated_at: string }
/** 제작실 트렌드 나우 원고 */
export interface TrendDraft { id: string; title: string; publish_on: string | null; studio_id: string | null; home_review_id: string | null }
/** 제작실 팝업 하나 */
export interface PopupDraft { id: string; title: string; intro: string; items: { id: string }[]; permit: string; home_review_id: string | null; item_review_id: string | null; links: Record<string, string> }

export interface MakeRow {
  key: string; title: string; kind: PlanKind; state: string; tone: 'outline' | 'yellow' | 'red' | 'green' | 'gray'
  due_on: string | null; due_time: string | null; due_sure: boolean; note: string
  /** 누르면 여는 곳. 기획만 있고 주소가 없으면 빈 글 */ link: string; plan: ContentPlan | null
}
export const emptyPlan = (): PlanDraft => ({ title: '', kind: '릴스', state: '기획', due_on: null, due_time: null, due_sure: false, note: '', link: '' })

/** 저장 못 하는 까닭 (DB 의 check 와 같은 기준) */
export function planProblem(p: PlanDraft): string | null {
  if (!p.title.trim()) return '제목을 적어 주세요.'
  if (p.title.trim().length > 80) return '제목은 80자까지 적을 수 있습니다.'
  if (p.note.length > 300) return '메모는 300자까지 적을 수 있습니다.'
  if (p.link.trim() && !/^(https:\/\/|\/[a-z])/.test(p.link.trim())) return '주소는 https:// 로 시작해야 합니다.'
  if (p.link.trim().length > 500) return '주소가 너무 깁니다.'
  return null
}
/** 날짜를 비우면 시각 · 확정도 함께 비움 */
export const cleanPlan = (p: PlanDraft): PlanDraft => ({ title: p.title.trim(), kind: p.kind, state: p.state, due_on: p.due_on || null, due_time: p.due_on ? p.due_time || null : null, due_sure: !!p.due_on && p.due_sure, note: p.note.trim(), link: p.link.trim() })

/** 광고에 쓰는 이미지 묶음 (검수함에 '기타'로 들어온 것) */
export const isAdCreative = (r: Pick<Review, 'kind' | 'title'>) => r.kind === '기타' && /광고/.test(r.title) && /소재/.test(r.title)
const kindOf = (r: Review): PlanKind => (isAdCreative(r) ? '광고 소재' : r.kind === '릴스' ? '릴스' : r.kind === '피드' ? '캐러셀' : r.kind === '홈페이지' ? '홈페이지 글' : r.kind === '뉴스레터' ? '뉴스레터' : '기타')
const VIDEO_TONE: Partial<Record<VideoEditJob['status'], MakeRow['tone']>> = { 대기: 'outline', '편집 중': 'outline', '멘트 확인': 'yellow', 실패: 'red' }
const REVIEW_TONE: Partial<Record<Review['status'], MakeRow['tone']>> = { '검수 대기': 'yellow', '수정 요청': 'red', 승인: 'green' }

const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase(), DAY = 86400000
/** 기획한 날 앞뒤 사흘 안에 같은 종류 · 같은 이름으로 이미 올라간 것. 올린 뒤에도 '기획'으로 남아 있지 않게 목록에서 뺌 (2026-12-26) */
export const planPosted = (p: Pick<ContentPlan, 'title' | 'kind' | 'due_on'>, reviews: Review[]) => !!p.due_on && squash(p.title).length > 3 && reviews.some(r =>
  r.status === '게시함' && !!r.posted_at && kindOf(r) === p.kind && squash(r.title).startsWith(squash(p.title)) && Math.abs(Date.parse(r.posted_at) - Date.parse(p.due_on + 'T12:00:00+09:00')) <= 3 * DAY)

export function makeRows(x: { plans: ContentPlan[]; videos: VideoEditJob[]; interviews: SalesInterview[]; drafts: StudioDraft[]; trends?: TrendDraft[]; popups?: PopupDraft[]; reviews: Review[] }): MakeRow[] {
  const none = { due_on: null, due_time: null, due_sure: false, note: '', plan: null }
  // 원고가 검수에 가기 전에는 원고 한 줄만. 이어진 캐러셀을 따로 보이면 같은 글이 두 줄이 됨
  const trends = (x.trends ?? []).filter(t => !x.reviews.some(r => r.id === t.home_review_id && r.status !== '내림')), carried = new Set(trends.map(t => t.studio_id))
  const rows: MakeRow[] = [
    ...x.plans.filter(p => p.state !== '완료' && !planPosted(p, x.reviews)).map((p): MakeRow => ({ key: `plan:${p.id}`, title: p.title, kind: p.kind, state: p.state, tone: p.state === '확인 대기' ? 'yellow' : p.state === '보류' ? 'gray' : 'outline', due_on: p.due_on, due_time: p.due_time, due_sure: p.due_sure, note: p.note, link: p.link, plan: p })),
    ...x.videos.flatMap((v): MakeRow[] => (VIDEO_TONE[v.status] ? [{ ...none, key: `video:${v.id}`, title: v.title, kind: '릴스', state: v.status, tone: VIDEO_TONE[v.status]!, link: '/review?m=video' }] : [])),
    ...x.interviews.filter(i => i.stage === '자료 수령' || i.stage === '제작').map((i): MakeRow => ({ ...none, key: `interview:${i.id}`, title: i.brand, kind: '인터뷰', state: i.stage, tone: 'outline', due_on: i.upload_on, due_sure: !!i.upload_on, link: `/review?m=interview&iv=${i.id}` })),
    ...trends.map((t): MakeRow => ({ ...none, key: `trend:${t.id}`, title: t.title || '제목 없는 트렌드 나우', kind: '홈페이지 글', state: '작성 중', tone: 'outline', due_on: t.publish_on, due_sure: !!t.publish_on, note: t.studio_id ? '캐러셀과 함께' : '', link: `/review?m=trend&trend=${t.id}` })),
    // 팝업 하나에 스케줄 글과 아이템이 따로 나감. 검수에 간 것은 아래 검수 줄로
    ...(x.popups ?? []).flatMap((p): MakeRow[] => {
      const live = (id: string | null) => x.reviews.find(r => r.id === id && r.status !== '내림'), left = p.items.filter(i => !p.links[i.id]).length, title = p.title || '이름 없는 팝업', sent = live(p.item_review_id)
      return [
        ...(p.intro.trim() && !p.links.home && !live(p.home_review_id) ? [{ ...none, key: `popup:${p.id}`, title: partTitle(title, 'home'), kind: '홈페이지 글' as const, state: '작성 중', tone: 'outline' as const, note: p.permit === '허락' || p.permit === '필요 없음' ? '' : `이미지 허락: ${p.permit}`, link: `/review?m=popup&popup=${p.id}` }] : []),
        ...(left && (!sent || sent.status === '게시함') ? [{ ...none, key: `item:${p.id}`, title: partTitle(title, 'item'), kind: '홈페이지 글' as const, state: '작성 중', tone: 'outline' as const, note: `${left}건`, link: `/review?m=item&popup=${p.id}` }] : []),
      ]
    }),
    ...x.drafts.filter(d => !carried.has(d.id)).map((d): MakeRow => ({ ...none, key: `studio:${d.id}`, title: d.title, kind: '캐러셀', state: '작성 중', tone: 'outline', link: `/review?edit=${d.id}` })),
    ...x.reviews.flatMap((r): MakeRow[] => (REVIEW_TONE[r.status] ? [{ ...none, key: `review:${r.id}`, title: r.title, kind: kindOf(r), state: statusLabel(r), tone: REVIEW_TONE[r.status]!, link: `/review?id=${r.id}` }] : [])),
  ]
  return rows
}
export interface MakeGroup { key: 'date' | 'work' | 'idea'; label: string; rows: MakeRow[] }
/** 날짜가 확정된 것 → 만드는 중 · 확인할 것 → 기획. 한 줄은 한 묶음에만 */
export function makeGroups(rows: MakeRow[]): MakeGroup[] {
  const byDate = (a: MakeRow, b: MakeRow) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || (a.due_time ?? '').localeCompare(b.due_time ?? '') || Number(a.state === '보류') - Number(b.state === '보류')
  const date = rows.filter(r => r.due_on && r.due_sure).sort(byDate), rest = rows.filter(r => !(r.due_on && r.due_sure))
  return ([
    { key: 'date', label: '날짜가 정해진 것', rows: date },
    { key: 'work', label: '만드는 중 · 확인할 것', rows: rest.filter(r => !r.plan) },
    { key: 'idea', label: '기획 중', rows: rest.filter(r => r.plan).sort(byDate) },
  ] as MakeGroup[]).filter(g => g.rows.length)
}

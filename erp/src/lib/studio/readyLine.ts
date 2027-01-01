// 승인만 남은 것을 한 줄로: 인스타그램 · 릴스 → 홈페이지 글 → 레터 → 섭외 메일 → 이미지 허락 메일
//  (2027-01-01 대표 '모두 자동으로 제작하게 만들고 수정사항 있을때만 디테일 수정하게 … 모든 컨테츠는 간단하게 승인 배포 버튼만 눌러서 배포하게 만들어')
//  하나씩 보고 누르는 차례만 정한다. 보지 않은 것까지 한꺼번에 승인하는 길을 두지 말 것
import { START } from '../../../supabase/functions/auto-writer/rules.ts'
import type { Api } from '../api.ts'
import type { Review } from '../contentReview.ts'
import type { AutoSlot } from './autoWeekApi.ts'
import type { Draft } from './draftApi.ts'
import type { HomePost } from './homePostApi.ts'
import type { HomeTarget } from './homeSend.ts'
import { heldItems, itemAt } from './itemPlan.ts'
import { emptyLetter, fill, letterIssues, mondayFrom, type LetterDoc } from './letter.ts'
import { canBook, type LetterSend } from './letterSend.ts'
import { ITEMS_MAX, openItems } from './popup.ts'
import { permitStep } from './permitSend.ts'
import type { PopupHead } from './popupApi.ts'
import type { StoryHead } from './storyApi.ts'
import type { TrendHead } from './trendApi.ts'
import { lineName } from './weekPlan.ts'
import { waiting } from './weekTodo.ts'

export interface HomeTodo { key: string; target: HomeTarget; kind: string; title: string; text: string; edit: string }
export interface HomeHeads { popups: PopupHead[]; trends: TrendHead[]; stories: StoryHead[]; /** 시리즈 편마다 저절로 쓴 홈페이지 글 */ drafts?: Draft[] }

const md = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`
const at = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

/** 바로 확인할 수 있는 시리즈 글 */
export const postOpen = (d: Draft) => d.kind === 'post' && !!d.doc && (d.status === '확인 대기' || d.status === '확인함')
/** SNS 편은 확인이 끝났는데 홈페이지 글이 남은 것 */
export const postLeft = (d: Draft) => postOpen(d) && !!d.slot && ['승인', '올리는 중', '올림'].includes(d.slot.status)

/** 홈페이지에 아직 안 올린 글. 아이템 줄을 아직 못 읽었으면(null) 아이템은 세지 않음 */
export function homeTodo(heads: HomeHeads, reviews: Pick<Review, 'id' | 'status'>[], itemPosts: HomePost[] | null, today: string): HomeTodo[] {
  const queue = itemPosts ?? [], first = itemAt(), slot = first && at(first)
  const sent = (id: string | null) => reviews.some(r => r.id === id && (r.status === '승인' || r.status === '게시함'))
  // 확인은 끝났는데 아직 줄에 없는 묶음은 '확인한 글'에 나오니 여기서는 뺌. 줄에 선 뒤에는 남은 아이템이 다음 묶음으로 나옴
  const going = (id: string | null) => reviews.some(r => r.id === id && r.status === '승인') && !queue.some(p => p.review_id === id)
  return [
    ...heads.popups.filter(p => !p.links.home && !sent(p.home_review_id) && (!p.ends || p.ends >= today)).map(p => ({ key: `home-${p.id}`, target: { kind: 'home' as const, id: p.id }, kind: '팝업 스케줄', title: p.title || '제목 없음', text: [p.region, p.ends && `${md(p.ends)}까지`].filter(Boolean).join(' · '), edit: `/review?m=popup&popup=${p.id}` })),
    ...heads.trends.filter(t => t.publish_on && t.publish_on >= START && !sent(t.home_review_id)).map(t => ({ key: `trend-${t.id}`, target: { kind: 'trend' as const, id: t.id }, kind: '트렌드', title: t.title || '제목 없음', text: `${md(t.publish_on!)} 오전 10시`, edit: `/review?m=trend&trend=${t.id}` })),
    ...heads.stories.filter(s => !sent(s.home_review_id)).map(s => ({ key: `story-${s.id}`, target: { kind: 'story' as const, id: s.id }, kind: '특집기사', title: s.title || '제목 없음', text: [s.series, s.publish_on ? `${md(s.publish_on)} 공개` : ''].filter(Boolean).join(' · '), edit: `/review?m=article&story=${s.id}` })),
    // SNS 편을 확인할 때 함께 보고 누르는 글이라, 편은 이미 확인했는데 글만 남은 것만 (편이 확인 대기면 그 창에 함께 나옴)
    ...(heads.drafts ?? []).filter(d => postLeft(d) && !sent(d.home_review_id ?? null)).map(d => ({ key: `post-${d.id}`, target: { kind: 'post' as const, id: d.id }, kind: lineName(d.line, d.form), title: d.title || '제목 없음', text: `${md(d.slot!.day)} ${d.slot!.status === '올림' ? 'SNS 배포완료' : 'SNS 확인함'}`, edit: `/review?m=draft&d=${d.id}` })),
    ...heads.popups.flatMap(p => { const all = !itemPosts || going(p.item_review_id) ? 0 : openItems(p.items, heldItems(p, queue)).length, n = Math.min(all, ITEMS_MAX); return n ? [{ key: `item-${p.id}`, target: { kind: 'item' as const, id: p.id }, kind: '팝업 아이템', title: p.title || '제목 없음', text: `${all > n ? `${all}건 가운데 먼저 ${n}건` : `사진 ${n}장, 글 ${n}개`}${slot ? ` · ${slot}부터` : ''}`, edit: `/review?m=item&popup=${p.id}` }] : [] }),
  ]
}

export type ReadyKind = 'sns' | 'home' | 'letter' | 'mail' | 'permit'
/** 먼저 올린 팝업 스케줄의 이미지 허락 메일 한 통 */
export interface PermitTodo { id: string; title: string; url: string; email: string }
export const READY_NAME: Record<ReadyKind, [string, string]> = { sns: ['인스타그램과 릴스', '편'], home: ['홈페이지 글', '건'], letter: ['레터', '호'], mail: ['섭외 메일', '통'], permit: ['이미지 허락 메일', '통'] }
export type Ready = { key: string; kind: 'sns'; slot: AutoSlot } | { key: string; kind: 'home'; todo: HomeTodo } | { key: string; kind: 'letter'; issue: string } | { key: string; kind: 'mail'; n: number } | { key: string; kind: 'permit'; todo: PermitTodo }

/** 확인할 편: 오늘부터 여러 주의 것을 한 번씩만, 올라가는 때 순서로. 수정 요청을 보낸 편은 새 판이 올 때까지 뺌 */
export function readySlots(lists: AutoSlot[][], reviews: Pick<Review, 'id' | 'status'>[], today: string): AutoSlot[] {
  const all = new Map(lists.flat().map(s => [s.id, s])), asked = new Set(reviews.filter(r => r.status === '수정 요청').map(r => r.id))
  return waiting([...all.values()], today).filter(s => !s.review_id || !asked.has(s.review_id)).sort((a, b) => (a.day + a.hm).localeCompare(b.day + b.hm))
}
/** 이번에 확인할 레터: 보내는 월요일 사흘 전(금요일)부터 그날 오전 10시 전까지, 아직 예약하지 않은 호 */
export function letterDue(today: string, now: number, sent: (Pick<LetterSend, 'status'>) | null): string | null {
  const issue = mondayFrom(today)
  if (Date.parse(issue) - Date.parse(today) > 3 * 86400_000 || !canBook(issue, now)) return null
  return sent && sent.status !== '취소' ? null : issue
}
/** 지금 보낼 글: 이미 승인한 글이면 그대로, 아니면 그 주에 올라온 글로 빈 곳을 채움 (사람이 고친 글은 그대로) */
export async function letterNow(api: Pick<Api, 'letter' | 'letterWeek'>, issue: string, reviews: Pick<Review, 'id' | 'status'>[]): Promise<{ doc: LetterDoc; revision: number; asked: boolean; block: string[] }> {
  const row = await api.letter(issue), review = reviews.find(r => r.id === row?.review_id)
  const kept = review && ['승인', '게시함'].includes(review.status) ? row!.sent_doc : null, base = row?.doc ?? emptyLetter(issue)
  const doc = kept ?? fill(base, await api.letterWeek(base.from, base.to)), asked = review?.status === '수정 요청'
  return { doc, revision: row?.revision ?? 0, asked, block: [...(asked ? ['수정 요청을 받은 호입니다. 고친 뒤 다시 확인해 주세요.'] : []), ...letterIssues(doc).filter(x => x.block).map(x => x.text)] }
}
/** 트렌드는 SNS 창에서 홈페이지 글까지 함께 나가니, 그 편이 확인을 기다리는 동안은 글을 따로 세지 않음 (한 편이 두 건으로 보이지 않게) */
export const apartHome = (home: HomeTodo[], slots: Pick<AutoSlot, 'studio_id'>[], trends: Pick<TrendHead, 'id' | 'studio_id'>[]): HomeTodo[] => {
  const on = new Set(slots.map(s => s.studio_id).filter(Boolean)), with_ = new Set(trends.filter(t => on.has(t.studio_id)).map(t => t.id))
  return home.filter(t => t.target.kind !== 'trend' || !with_.has(t.target.id))
}
export function readyLine(slots: AutoSlot[], home: HomeTodo[], letter: string | null, mails: number, permits: PermitTodo[] = []): Ready[] {
  return [
    ...slots.map(slot => ({ key: slot.id, kind: 'sns' as const, slot })),
    ...home.map(todo => ({ key: todo.key, kind: 'home' as const, todo })),
    ...(letter ? [{ key: 'letter', kind: 'letter' as const, issue: letter }] : []),
    ...(mails > 0 ? [{ key: `mail-${mails}`, kind: 'mail' as const, n: mails }] : []),
    ...permits.map(todo => ({ key: `permit-${todo.id}`, kind: 'permit' as const, todo })),
  ]
}
/** 누르거나 넘긴 뒤 이어질 것. 끝까지 가면 앞에 남은 것으로 */
export function nextReady(list: Ready[], key: string): Ready | null {
  const i = list.findIndex(x => x.key === key)
  return list[i + 1] ?? list.find(x => x.key !== key) ?? null
}
/** 종류마다 몇 건인지. 메일은 통수로 */
export const readyCounts = (list: Ready[]) => (Object.keys(READY_NAME) as ReadyKind[]).map(kind => { const mine = list.filter(x => x.kind === kind); return { kind, n: mine.reduce((a, x) => a + (x.kind === 'mail' ? x.n : 1), 0), first: mine[0]?.key ?? '' } }).filter(x => x.n)

/** 올리기 전에 채울 것이 없는 글만. 사진은 받지 않고 글만 살펴봄 */
export async function readyHome(api: Api, list: HomeTodo[], today: string): Promise<HomeTodo[]> {
  const { packHome } = await import('./homeSend'), out: boolean[] = []
  for (let i = 0; i < list.length; i += 6) out.push(...await Promise.all(list.slice(i, i + 6).map(t => packHome(api, t.target, today, true).then(p => !p.block.length, () => false))))
  return list.filter((_, i) => out[i])
}

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** 받는 곳이 적혀 있어 바로 보낼 수 있는 허락 메일만. 먼저 끝나는 팝업부터. 주소가 없는 곳은 팝업 스케줄 화면에 남음 */
export async function readyPermits(api: Pick<Api, 'outreachDesk' | 'permitMails' | 'popup'>, popups: PopupHead[], today: string): Promise<PermitTodo[]> {
  const [desk, mails] = await Promise.all([api.outreachDesk(), api.permitMails()])
  if (!desk?.can) return []
  const asks = popups.filter(p => permitStep(p, mails.find(m => m.popup_id === p.id), today).kind === 'ask').sort((a, b) => (a.ends ?? '').localeCompare(b.ends ?? ''))
  const all = await Promise.all(asks.map(async p => {
    const known = mails.find(m => m.popup_id === p.id)?.email ?? '', email = (await api.popup(p.id))?.doc.contact.trim() || known
    return { id: p.id, title: p.title || '제목 없음', url: p.links.home, email }
  }))
  return all.filter(x => MAIL.test(x.email))
}

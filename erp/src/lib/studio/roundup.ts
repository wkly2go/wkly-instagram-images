// 결산 묶음 (2026-12-31 대표 '결산 자료 인트라넷에 이미지와 같은 위치에 만들어' · 한 주 편성의 '결산' 단추)
//  - 결산은 매주 있지 않으니 고른 주와 상관없이 지난 것과 예정된 것을 함께 보임
//  - 앞으로의 결산은 검수 건이나 편성 자리의 이름에 '결산'이 있으면 저절로 들어옴. 표지 문구가 아니라 인트라넷 안의 이름이라 표지는 자유롭게 써도 됨
//  - 여기에 보이는 것은 게시 승인이 아님. 확인은 늘 그 편의 확인 창이나 검수 화면에서
import { statusLabel, type Review } from '../contentReview.ts'
import type { AutoSlot } from './autoWeekApi'

const NAME = /결산|시크릿 노트|월간 트렌드|[상하]반기[^\n]*리포트/, WEEKLY = /주간 결산|한 주 결산/
export const isRoundup = (x: { title: string; form?: string }) => { const t = `${x.title} ${x.form ?? ''}`; return NAME.test(t) && !WEEKLY.test(t) }
/** 서버에서 결산 자리를 찾는 조건 (PostgREST or). NAME 과 함께 고칠 것 */
export const ROUNDUP_FILTER = ['결산', '시크릿 노트', '월간 트렌드', '반기*리포트'].map(w => `title.ilike.*${w}*`).concat('form.ilike.*결산*').join(',')

export type Place = '인스타그램' | '홈페이지'
export interface Round { key: string; place: Place; /** 편성에 자리가 있는 편 */ slot: AutoSlot | null; review: Review | null; done: boolean; /** 언제 올라가는지. 다 올라갔거나 쉬면 빈칸 */ how: string; at: string }

export const placeOf = (r: Pick<Review, 'title' | 'kind'>): Place => (r.kind === '홈페이지' || r.title.includes('홈페이지') ? '홈페이지' : '인스타그램')
/** 카드에 적는 이름과 내용. 앞의 '[디자인 고치는 중]' 같은 표시와 '홈페이지 글'은 다른 자리에 보이니 뺌 */
export function roundText(title: string): [string, string] {
  const t = title.replace(/^(\[[^\]]*\]\s*)+/, '').replace(/^홈페이지 글\s*·\s*|\s*홈페이지 글$/g, '').trim(), [a, ...b] = t.split(' · ')
  if (b.length) return [a, b.join(' · ')]
  const m = /^(.*?결산)\s+(.+)$/.exec(t)
  return m ? [m[1], m[2]] : [t, '']
}
/** 이름 앞에 적어 둔 표시 (예: 디자인 고치는 중) */
export const roundMark = (title: string) => /^\[([^\]]+)\]/.exec(title)?.[1] ?? ''
/** 같은 결산의 홈페이지 글. 이름의 연도와 매체 표시만 빼고 견줌 (없으면 null) */
export function homeOfRound<R extends Pick<Review, 'id' | 'title' | 'kind' | 'status'>>(title: string, reviews: R[]): R | null {
  const key = (t: string) => roundText(t).join(' ').replace(/\d{4}년|인스타그램|홈페이지|글$/g, '').replace(/[^0-9A-Za-z가-힣]/g, ''), want = key(title)
  return reviews.find(r => r.status !== '내림' && placeOf(r) === '홈페이지' && isRoundup(r) && key(r.title) === want) ?? null
}
/** 누르면 바로 올라가는지, 정한 시각에 올라가는지 */
export function howOut(slot: Pick<AutoSlot, 'status'> | null, r: Pick<Review, 'title' | 'kind' | 'status'> | null): string {
  if (slot) return slot.status === '승인' ? '적힌 시각에 올라감' : slot.status === '확인 대기' ? '확인하면 적힌 시각에 올라감' : ''
  if (!r || r.status === '게시함') return ''
  const mark = roundMark(r.title).replace('예시', '')
  if (mark) return mark
  if (r.status !== '검수 대기' && r.status !== '승인') return ''
  return placeOf(r) === '홈페이지' ? '승인한 뒤 홈페이지에 따로 올림' : '배포하기를 누르면 바로 올라감'
}
export const roundStatus = (x: Pick<Round, 'slot' | 'review'>) => x.slot?.status ?? (x.review ? statusLabel(x.review) : '')

/** 결산 목록: 날짜가 정해진 것부터 가까운 순서로, 날짜가 없는 것, 올린 것(새것부터) */
export function rounds(slots: AutoSlot[], reviews: Review[]): Round[] {
  const mine = slots.filter(isRoundup), held = new Set(mine.flatMap(s => [s.review_id, s.studio?.review_id]).filter(Boolean))
  const list: Round[] = [
    ...mine.map((slot): Round => {
      const review = reviews.find(r => r.id === (slot.review_id ?? slot.studio?.review_id)) ?? null
      return { key: slot.id, place: '인스타그램', slot, review, done: slot.status === '올림', how: howOut(slot, review), at: `${slot.day}T${slot.hm}` }
    }),
    ...reviews.filter(r => isRoundup(r) && r.status !== '내림' && !held.has(r.id)).map((review): Round => {
      const done = review.status === '게시함'
      return { key: review.id, place: placeOf(review), slot: null, review, done, how: howOut(null, review), at: done ? new Date(Date.parse(review.posted_at ?? review.updated_at) + 9 * 3600_000).toISOString().slice(0, 16) : '' }
    }),
  ]
  const turn = (x: Round) => (x.done ? 2 : x.at ? 0 : 1)
  return list.sort((a, b) => turn(a) - turn(b) || (a.done ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)) || a.key.localeCompare(b.key))
}

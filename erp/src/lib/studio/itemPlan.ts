// 팝업 아이템 배포 일정: 금 · 토 오전 10시부터, 하루 65건까지, 먼저 끝나는 팝업부터 (2026-12-31 대표 '팝업아이템 홈페이지는 금요일과 토요일로 배포 일정 잡아')
//  실제로 막고 꺼내는 곳은 DB 20261231235000 (item_slot · item_open · home_post_claim). 여기는 같은 규칙으로 보여 주기만 하니 함께 고칠 것
import type { HomePost } from './homePostApi.ts'
import type { PopupHead } from './popupApi.ts'

export const DAY_MAX = 65
const DAY = 86_400_000, kst = (t: number) => new Date(t + 9 * 3600_000), dayOf = (t: number) => kst(t).toISOString().slice(0, 10)
export const isItemDay = (day: string) => [5, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())
/** 이 때부터 올릴 수 있는 날 n개. 밤 9시가 지난 오늘은 뺌 */
export function itemDays(now: number, n: number): string[] {
  const out: string[] = []
  for (let i = 0; out.length < n; i++) { const d = dayOf(now + i * DAY); if (isItemDay(d) && (i || kst(now).getUTCHours() < 21)) out.push(d) }
  return out
}
/** 지금 확인하면 올라가기 시작하는 때. 바로면 null */
export function itemAt(now = Date.now()): string | null { const t = Date.parse(`${itemDays(now, 1)[0]}T10:00:00+09:00`); return t > now ? new Date(t).toISOString() : null }

export type ItemState = '확인 전' | '대기' | '올리는 중' | '올림' | '확인 필요' | '실패'
export interface PlanLine { id: string; heading: string; state: ItemState; url: string | null; why: string | null }
export interface PlanGroup { popup: string; title: string; ends: string | null; hand: boolean; lines: PlanLine[] }
export interface PlanDay { day: string; past: boolean; groups: PlanGroup[] }
type Row = Pick<PopupHead, 'id' | 'title' | 'ends' | 'links' | 'item_hand' | 'items'>
export type ItemPost = Pick<HomePost, 'source_id' | 'key' | 'status' | 'publish_at' | 'approved_at' | 'posted_at' | 'url' | 'error'>
/** 사람이 더 할 것이 없는 아이템: 올렸거나, 줄에 섰거나, 개발실에서 직접 올리는 것 */
export const heldItems = (row: { id: string; links: Record<string, string>; item_hand: Record<string, string> }, posts: Pick<HomePost, 'source_id' | 'key'>[]): Record<string, string> =>
  ({ ...Object.fromEntries(posts.filter(p => p.source_id === row.id).map(p => [p.key, 'post'])), ...row.item_hand, ...row.links })

/** 지난 8일과 앞으로의 배포 날. 앞으로의 날은 비어 있어도 둘은 보임 */
export function planItems(rows: Row[], posts: ItemPost[], now = Date.now()): PlanDay[] {
  const today = dayOf(now), late = kst(now).getUTCHours() >= 21, since = dayOf(now - 8 * DAY), days = new Map<string, PlanGroup[]>()
  const put = (day: string, r: Row, hand: boolean, line: PlanLine) => {
    if (day < since) return
    const list = days.get(day) ?? days.set(day, []).get(day)!, g = list.find(x => x.popup === r.id && x.hand === hand)
    if (g) g.lines.push(line)
    else list.push({ popup: r.id, title: r.title || '이름 없는 팝업', ends: r.ends, hand, lines: [line] })
  }
  const wait: { r: Row; line: PlanLine; at: string; ok: string }[] = [], used = (day: string) => (days.get(day) ?? []).reduce((n, g) => n + g.lines.filter(l => l.state === '올림' || l.state === '올리는 중' || g.hand).length, 0)
  const byEnd = [...rows].sort((a, b) => (a.ends ?? '9').localeCompare(b.ends ?? '9') || a.title.localeCompare(b.title))
  for (const r of byEnd) for (const i of r.items) {
    const p = posts.find(x => x.source_id === r.id && x.key === i.id), url = r.links[i.id] ?? p?.url ?? null, hand = r.item_hand[i.id], line: PlanLine = { id: i.id, heading: i.heading || i.cat, state: '올림', url, why: null }
    if (url) { const day = p?.posted_at ? dayOf(Date.parse(p.posted_at)) : hand; if (day) put(day, r, !p && !!hand, line) }
    else if (hand) { const gone = hand < today || (hand === today && late); put(hand, r, true, { ...line, state: gone ? '확인 필요' : '대기', why: gone ? '올린 주소를 아직 받지 못했습니다.' : null }) }
    else if (p && p.status !== '승인') put(dayOf(Date.parse(p.publish_at)), r, false, { ...line, state: p.status === '취소' ? '확인 전' : p.status, why: p.error })
    else wait.push({ r, line: { ...line, state: p ? '대기' : '확인 전' }, at: p?.publish_at ?? '9', ok: p?.approved_at ?? '9' })
  }
  // 확인한 것이 먼저, 그 안에서는 DB 가 꺼내는 차례 그대로 (Array.sort 는 같은 값의 순서를 지킴 · 앞에서 끝나는 날로 이미 세움)
  wait.sort((a, b) => a.at.localeCompare(b.at) || (a.r.ends ?? '9').localeCompare(b.r.ends ?? '9') || a.ok.localeCompare(b.ok))
  const next = itemDays(now, 2 + Math.ceil(wait.length / DAY_MAX) + new Set(rows.flatMap(r => Object.values(r.item_hand))).size), room = new Map(next.map(d => [d, DAY_MAX - used(d)]))
  for (const w of wait) { const d = next.find(x => room.get(x)! > 0)!; room.set(d, room.get(d)! - 1); put(d, w.r, false, w.line) }
  for (const d of next.slice(0, 2)) if (!days.has(d)) days.set(d, [])
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, groups]) => ({ day, past: day < today || (day === today && late), groups }))
}
const ORDER: ItemState[] = ['실패', '확인 필요', '올리는 중', '확인 전', '대기', '올림']
/** 팝업 한 줄에 보일 상태: 사람이 볼 것부터 */
export const stateCounts = (lines: PlanLine[]) => ORDER.map(s => [s, lines.filter(l => l.state === s).length] as const).filter(([, n]) => n)

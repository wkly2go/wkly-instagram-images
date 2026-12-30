// 게시물 현황 (2026-12-25 대표 '게시물 배포 자료를 한곳에서 확인할 수 있도록 만들어' · '다양한 측정 기록들을 기록 보고하고') — 계산만, 화면은 components/PostBoard.tsx
//  배포 기록(제작실 · 개발실)과 날마다 잰 숫자를 주소로 이어 게시물 한 건에 한 줄. 매체마다 조회를 세는 방법이 달라 더하지 않는다.
import { linksOf, mediaOf, type PostMedia, type Review } from './contentReview.ts'

export interface PerfDay { d: string; at: string; views: number | null; ad_views: number | null; reach: number | null; likes: number | null; comments: number | null; saves: number | null; shares: number | null; watch: number | null }
export interface PostPerf { ref: string; media: PostMedia; url: string; title: string; published_at: string | null; days: PerfDay[]; /** 매체에서 내려간 게시물 (DB 20261227015000) */ gone?: boolean }
/** 계정 숫자를 받는 매체 — 핀터레스트는 게시물 표가 아니라 계정 숫자만 받는다 */
export type ChannelMedia = PostMedia | 'pinterest'
export interface ChannelMetric { day: string; media: ChannelMedia; metric: string; value: number }
/** 매일 보고의 '개선할 것' 한 건 (DB 20261225090000). 반영하면 서버가 바로 적용: 제작 규칙은 새 릴스 지시서에, 할 일은 누른 사람의 오늘 할 일로 */
export interface Improvement { id: string; day: string; title: string; why: string; action: '제작 규칙' | '첫 3초 규칙' | '할 일'; url: string | null; status: '제안' | '반영' | '넘김'; task_id: string | null; decided_at: string | null; decider: { name: string } | null }
/** 단추 옆에 보이는, 반영하면 바뀌는 것 */
export const IMPROVE_EFFECT: Record<Improvement['action'], string> = { '제작 규칙': '다음 릴스부터 적용', '첫 3초 규칙': '다음 릴스부터 적용', '할 일': '내 오늘 할 일로' }
/** 반영을 누른 뒤의 알림 */
export const IMPROVE_DONE: Record<Improvement['action'], string> = { '제작 규칙': '다음 릴스부터 이 규칙으로 만듭니다', '첫 3초 규칙': '다음 릴스부터 첫 3초를 이렇게 만듭니다', '할 일': '내 오늘 할 일에 넣었습니다' }

export interface ContentReport { day: string; good: string; bad: string; next: string; body: string }

/** 주소가 조금 달라도 같은 게시물이면 같은 이름 (서버 private.post_ref 와 같은 규칙) */
export function postRef(raw: string): string | null {
  const url = raw.trim(), media = mediaOf(url)
  if (!media) return null
  const id = { instagram: /\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/, youtube: /(?:\/shorts\/|\/live\/|youtu\.be\/|[?&]v=)([A-Za-z0-9_-]{6,})/, tiktok: /\/(?:video|photo)\/(\d+)/, homepage: /[?&]idx=(\d+)/ }[media].exec(url)?.[1]
  return `${media}:${id ?? url}`
}

export interface BoardPost { ref: string; media: PostMedia; url: string; label: string; perf: PostPerf | null }
export interface BoardRow { key: string; title: string; kind: string; at: string | null; review: Review | null; posts: BoardPost[] }

/** 배포완료 콘텐츠마다 한 줄 + 제작실 기록에 없이 매체에만 있는 게시물도 한 줄씩. 최근 것부터 */
export function boardRows(reviews: Review[], perf: PostPerf[]): BoardRow[] {
  const byRef = new Map(perf.map(p => [p.ref, p])), used = new Set<string>()
  const rows: BoardRow[] = reviews.filter(r => r.status === '게시함').map(r => ({
    key: r.id, title: r.title, kind: r.kind, at: r.posted_at ?? r.updated_at, review: r,
    posts: linksOf(r).flatMap(l => {
      const ref = postRef(l.url)
      if (!ref || !l.media || used.has(ref)) return []
      used.add(ref)
      return [{ ref, media: l.media, url: l.url, label: l.label, perf: byRef.get(ref) ?? null }]
    }),
  }))
  // 배포 기록에도 없고 매체에서도 내려간 것은 보일 까닭이 없음
  for (const p of perf) if (!used.has(p.ref) && !p.gone) rows.push({ key: p.ref, title: p.title || '제목 없는 게시물', kind: '', at: p.published_at, review: null, posts: [{ ref: p.ref, media: p.media, url: p.url, label: '', perf: p }] })
  return rows.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
}

/** 게시물 카테고리 (2026-12-25 대표 '메뉴나 카타고리별로 구분해'). 화면에 보이는 차례 */
export const POST_CATS = ['릴스 · 쇼츠', 'TREND NOW', '브랜드 인터뷰', '팝업 아이템', '공간 소개', '팝업리스트', '루트', '큐레이션', '하우투', '그 밖의 게시물'] as const
export type PostCat = typeof POST_CATS[number]
/** 영상이면 릴스 · 쇼츠, 나머지는 제목의 정해진 말로. 말이 없으면 짐작하지 않고 '그 밖의 게시물' */
export function categoryOf(row: Pick<BoardRow, 'title' | 'kind' | 'posts'>): PostCat {
  if (row.kind === '릴스' || (!row.kind && row.posts.some(p => p.media === 'youtube' || p.media === 'tiktok' || /\/reels?\//.test(p.url)))) return '릴스 · 쇼츠'
  if (/^TREND NOW/i.test(row.title)) return 'TREND NOW'
  if (/인터뷰|(BRAND|WHAT.?S) INTERVIEW/i.test(row.title)) return '브랜드 인터뷰'
  if (/팝업 아이템/.test(row.title)) return '팝업 아이템'
  if (/공간이 있다고요|공간 소개|WHAT.?S VENUE/i.test(row.title)) return '공간 소개'
  if (/팝업 ?(리스트|순례)/.test(row.title)) return '팝업리스트'
  if (/WHAT.?S ROUTE/i.test(row.title)) return '루트'
  if (/큐레이션|WHAT.?S CURATION/i.test(row.title)) return '큐레이션'
  if (/하우투|HOW ?TO/i.test(row.title)) return '하우투'
  return '그 밖의 게시물'
}
/** 카테고리마다 묶음 (빈 묶음은 빼고, 묶음 안의 차례는 그대로) */
export function groupRows(rows: BoardRow[]): { cat: PostCat; rows: BoardRow[] }[] {
  const by = new Map<PostCat, BoardRow[]>()
  for (const r of rows) { const c = categoryOf(r); by.set(c, [...(by.get(c) ?? []), r]) }
  return POST_CATS.flatMap(cat => (by.has(cat) ? [{ cat, rows: by.get(cat)! }] : []))
}
/** 한 화면에 들어가게 묶음마다 보일 줄 수를 나눔: 두 줄씩 먼저 주고 남는 자리를 차례로. 다 못 보이는 묶음은 '더 보기' 한 줄이 더 듦 */
export function fitRows(counts: number[], lines: number): number[] {
  const show = counts.map(c => Math.min(2, c)), cost = (n: number, c: number) => n + (n < c ? 1 : 0)
  let left = lines - counts.reduce((s, c, i) => s + 1 + cost(show[i], c), 0)
  for (let moved = true; moved && left > 0;) {
    moved = false
    counts.forEach((c, i) => {
      if (show[i] >= c) return
      const add = cost(show[i] + 1, c) - cost(show[i], c)
      if (add <= left) { show[i]++; left -= add; moved = true }
    })
  }
  return show
}
/** 묶음 이름으로 이미 보이는 앞말은 줄에서 뺌 */
export const titleIn = (cat: PostCat, title: string) => (cat === 'TREND NOW' ? title.replace(/^TREND NOW\s+/i, '') : cat === '팝업 아이템' ? title.replace(/^팝업 아이템\s+/, '') : title) || title

export type PerfKey = Exclude<keyof PerfDay, 'd' | 'at'>
/** 마지막으로 확인한 값과 그 앞날 값. 한 번도 못 잰 값은 null (0 으로 보이지 않게) */
export function latest(p: PostPerf | null, key: PerfKey): { value: number; day: string; before: { value: number; day: string } | null } | null {
  const seen = (p?.days ?? []).filter(x => x[key] != null)
  const last = seen[seen.length - 1], prev = seen[seen.length - 2]
  return last ? { value: last[key]!, day: last.d, before: prev ? { value: prev[key]!, day: prev.d } : null } : null
}
/** 한 줄의 한 매체 조회. 같은 매체에 글이 여럿이면(팝업 아이템 12건) 그 글들만 더함 */
export function mediaViews(row: Pick<BoardRow, 'posts'>, media: PostMedia): { count: number; views: number | null; up: number | null; measured: number } {
  // 내려간 게시물의 마지막 숫자를 합에 넣지 않음
  const posts = row.posts.filter(p => p.media === media && !p.perf?.gone)
  const got = posts.flatMap(p => latest(p.perf, 'views') ?? [])
  const grew = got.filter(g => g.before)
  return { count: posts.length, measured: got.length, views: got.length ? got.reduce((s, g) => s + g.value, 0) : null, up: grew.length ? grew.reduce((s, g) => s + g.value - g.before!.value, 0) : null }
}

/** 조회가 비었을 때의 말: 세 시간마다 받으므로 올린 지 네 시간이 안 된 글은 아직 차례가 안 온 것. 0 은 숫자로 보임 */
export const noViews = (at: string | null, now = Date.now()) => (at && now - Date.parse(at) < 4 * 3600_000 ? '집계 전' : '확인 안 됨')

/** 매체에서 스스로 받은 마지막 시각 (세 시간마다). 틱톡은 하루 한 번 사람이 넣어 빼고 봄 */
export function measuredAt(perf: PostPerf[]): string | null {
  return perf.filter(p => p.media !== 'tiktok').flatMap(p => p.days.slice(-1).map(d => d.at)).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() ?? null
}

/** 올린 뒤 지난 시간 — 하루 된 것과 한 시간 된 것을 같이 견주지 않게 */
export function sinceLabel(at: string | null, now = Date.now()): string {
  if (!at) return ''
  const h = Math.max(0, Math.floor((now - Date.parse(at)) / 3600_000))
  return h < 1 ? '방금 올림' : h < 48 ? `${h}시간 지남` : `${Math.floor(h / 24)}일 지남`
}

/** 계정 숫자: 항목마다 마지막 값과 그 앞 기록 */
export function channelLatest(list: ChannelMetric[], media: ChannelMedia, metric: string): { value: number; day: string; up: number | null } | null {
  const seen = list.filter(x => x.media === media && x.metric === metric).sort((a, b) => a.day.localeCompare(b.day))
  const last = seen[seen.length - 1], prev = seen[seen.length - 2]
  return last ? { value: last.value, day: last.day, up: prev ? last.value - prev.value : null } : null
}

export function filterRows(rows: BoardRow[], f: { days: number | null; media: PostMedia | null; text: string; sort: 'new' | 'views' }, now = Date.now()): BoardRow[] {
  const from = f.days ? new Date(now - f.days * 86400_000).toISOString() : '', text = f.text.trim().toLocaleLowerCase('ko-KR')
  const out = rows.filter(r => (!from || (r.at != null && Date.parse(r.at) >= Date.parse(from))) && (!f.media || r.posts.some(p => p.media === f.media)) && (!text || r.title.toLocaleLowerCase('ko-KR').includes(text) || r.posts.some(p => p.label.toLocaleLowerCase('ko-KR').includes(text))))
  // 조회 순은 매체 하나를 골랐을 때만 (매체끼리는 견줄 수 없음)
  return f.sort === 'views' && f.media ? [...out].sort((a, b) => (mediaViews(b, f.media!).views ?? -1) - (mediaViews(a, f.media!).views ?? -1)) : out
}

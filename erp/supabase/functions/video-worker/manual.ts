// 직접 쓰는 릴스(look.manual) — AI 를 부르지 않고 장면과 컷만 채운 시작 지시서 (2026-12-30 대표 '릴스제작을 ai 사용안하고 할 수 없어?')
//  - 장면의 수와 차례는 reel.ts SERIES_PLAN · 처리기 reel-plan.mjs SPACES 와 같다
//  - 팝업 스케줄(popups · auto_popups)과 요청 글에 있는 것(이름 · 동네 · 주소 · 마지막 날 · 예약)만으로 말할 수 있는 장면은 채우고, 나머지는 안내로 둔다.
//    화면에 무엇이 보이는지는 규칙으로 알 수 없어 '볼 것'은 채우지 않는다. 공간 이름은 협력업체인지 여기서 알 수 없어 쓰지 않는다
//  - ROUTE 는 자동 만들기(autoMake.ts makeRoute)가 요청 글에 적은 번호 줄로 만든다
//  - 안내 글에는 GUIDE 표시를 붙인다. 이 표시가 남은 장면은 화면(reelEdit.ts planProblem · videoEdits.ts scriptProblem)과 DB(reel_plan_problem · video_script_confirm)가 만들지 못하게 막는다
//  - 네트워크 없는 함수만 (화면도 함께 씀 · 시험 tests/reel-manual.test.ts)

export type ManualSeries = 'curation' | 'tips' | 'spot'
type Role = 'open' | 'brand' | 'space' | 'close'
interface Scene { role: Role; name: string; ask: string; step?: number; frame?: boolean }

/** 아직 사람이 쓰지 않은 글의 표시 */
export const GUIDE = '(안내)'
export const isGuide = (s: unknown) => typeof s === 'string' && s.includes(GUIDE)
/** 멘트를 모두 더한 글자 수의 한도 (reel-plan.mjs TWO_LIMIT) · 한 칸의 글자 수 */
export const MANUAL_LIMIT = 340, SAY_MAX = 90
export const MANUAL_NOTE = '직접 쓴 멘트입니다. 기간과 장소를 올리기 전에 확인해 주세요.'
/** AI 를 못 쓸 때 알려 줄 다른 길 */
export const MANUAL_HINT = "요청할 때 '직접 쓰기'를 고르면 AI 없이 만들 수 있습니다."

const SCENES: Record<ManualSeries, Scene[]> = {
  curation: [
    { role: 'open', name: '여는 질문', ask: '장소와 고른 까닭이 든 질문 한 문장' },
    { role: 'brand', name: '입구와 이름', ask: '어떤 팝업인지 이름과 함께 한 문장' },
    { role: 'space', name: '볼 것 1', ask: '첫 번째 볼 것 하나를 한 문장으로' },
    { role: 'space', name: '볼 것 2', ask: '두 번째 볼 것 하나를 한 문장으로' },
    { role: 'space', name: '볼 것 3', ask: '세 번째 볼 것 하나를 한 문장으로' },
    { role: 'space', name: '가는 정보', ask: '동네와 마지막 날. 모르면 동네만' },
    { role: 'close', name: '닫는 말', ask: '한 마디로 닫고 댓글을 부르는 질문' },
  ],
  tips: [
    { role: 'open', name: '여는 질문', ask: '방문객이 겪는 일을 콕 집은 질문' },
    { role: 'brand', name: '1단계', ask: '먼저 할 일. 어디로 가는지까지', step: 1 },
    { role: 'space', name: '2단계', ask: '그다음 할 일 한 문장', step: 2 },
    { role: 'space', name: '3단계', ask: '마지막 할 일 한 문장', step: 3 },
    { role: 'close', name: '닫는 말', ask: '저장해 두면 언제 쓸모 있는지' },
  ],
  spot: [
    { role: 'open', name: '여는 질문', ask: '어느 동네 어떤 자리인지 담은 질문' },
    { role: 'brand', name: '팝업과 자리', ask: '팝업 이름과 그 자리 한 문장' },
    { role: 'space', name: '서는 자리', ask: '어디에 서면 되는지 한 문장' },
    { role: 'space', name: '담을 것', ask: '화면에 무엇을 담을지 한 문장', frame: true },
    { role: 'close', name: '닫는 말', ask: '같이 갈 사람에게 보내 달라는 말' },
  ],
}
const PLACE: Record<ManualSeries, string> = { curation: '더위클리가 고른 팝업', tips: '바로 따라 하는 법', spot: '사진 찍는 자리' }

export const manualSeries = (s: unknown): ManualSeries | null => (s === 'curation' || s === 'tips' || s === 'spot' ? s : null)
export const isManual = (look: unknown) => (look as { manual?: unknown } | null | undefined)?.manual === true
export const manualScenes = (s: ManualSeries) => SCENES[s].map(x => x.name)
/** 소리 내어 읽는 글자 수 (reel-plan.mjs syllables 와 같게) */
export const manualCount = (say: string) => say.replace(/[^0-9A-Za-z가-힣]/g, '').length

/** 지시를 장면 수와 똑같은 줄로 적었으면 그 줄이 멘트다. 줄 앞의 번호와 점은 뺀다. 줄 수가 다르면 null */
export function manualLines(text: string | null | undefined, series: ManualSeries): string[] | null {
  const rows = String(text ?? '').split(/\r?\n/).map(l => l.replace(/^\s*(?:\d{1,2}\s*[.)]\s*(?!\d)|[①-⑨]\s*|[-•·*]\s+)/, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  return rows.length === SCENES[series].length ? rows : null
}
/** 다시 요청할 때 채울 글: 편집 화면에서 다 적은 멘트가 있으면 그것(만들다 실패해도 다시 쓰지 않게), 없으면 처음 적은 글 */
export function manualAgain(plan: { blocks?: { say?: string }[] } | null | undefined, instructions: string | null | undefined): string {
  const says = (plan?.blocks ?? []).map(b => String(b.say ?? '').replace(/\s+/g, ' ').trim())
  return says.length && says.every(s => s && !isGuide(s)) ? says.join('\n') : instructions ?? ''
}
/** 줄로 적은 멘트가 너무 긴지. 잘라서 읽히지 않게 요청할 때 알린다 */
export function manualProblem(text: string | null | undefined, series: ManualSeries): string | null {
  const rows = manualLines(text, series)
  if (!rows) return null
  const long = rows.findIndex(r => r.length > SAY_MAX), total = rows.reduce((a, r) => a + manualCount(r), 0)
  if (long >= 0) return `${long + 1}번째 줄이 ${SAY_MAX}자를 넘습니다. 줄여 주세요.`
  return total > MANUAL_LIMIT ? `멘트가 모두 ${total}자입니다. 59초에 맞게 ${MANUAL_LIMIT}자까지 줄여 주세요.` : null
}

/** 낱말 중간에서 끊지 않고 n 자까지. 빈칸 없는 긴 낱말만 자른다 */
function fit(s: string, n: number): string {
  if (s.length <= n) return s
  const at = s.slice(0, n + 1).lastIndexOf(' ')
  return (at > 0 ? s.slice(0, at) : s.slice(0, n)).replace(/[\s·,/(&_-]+$/, '') || s.slice(0, n).trim()
}
/** 제목을 위쪽 두 줄로. 한 낱말이면 둘째 줄은 시리즈가 하는 일 */
function twoLines(title: string, series: ManualSeries): [string, string] {
  const words = title.split(' ')
  if (words.length < 2) return [fit(title, 18), PLACE[series]]
  let best = 1
  const widest = (i: number) => Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length)
  for (let i = 2; i < words.length; i++) if (widest(i) < widest(best)) best = i
  return [fit(words.slice(0, best).join(' '), 18), fit(words.slice(best).join(' '), 18)]
}

export interface ManualShot { clip: number; start: number; seconds: number; people: true }
/** 장면마다 다른 클립을 고르게. 클립이 모자라면 같은 클립의 다른 때를, 남으면 장면마다 하나씩 더. 자리가 모자라면 null
 *  people 은 늘 켠다: 누가 방문객인지 AI 로 가리지 않으니 맥이 찾은 얼굴을 모두 가린다 */
export function manualShots(durations: number[], scenes: number, single: number[] = []): ManualShot[][] | null {
  // 한 클립에서 1초씩 띄워 쓸 수 있는 자리의 수 (처리기는 같은 클립의 같은 초를 두 번 쓰지 않는다)
  const room = durations.map(d => (d >= 1 ? Math.max(1, Math.floor(d - 1)) : 0)), count = durations.length, main: number[] = [], uses = durations.map(() => 0)
  for (let i = 0; i < scenes; i++) {
    const want = count >= scenes ? Math.floor(i * count / scenes) : i % count
    const pick = durations.map((_, c) => c).filter(c => uses[c] < room[c]).sort((a, b) => uses[a] - uses[b] || Math.abs(a - want) - Math.abs(b - want) || a - b)[0]
    if (pick === undefined) return null
    uses[pick]++; main.push(pick)
  }
  const turn = durations.map(() => 0)
  const shot = (c: number): ManualShot => {
    const k = uses[c] > 1 ? Math.round(turn[c]++ * (room[c] - 1) / (uses[c] - 1)) : room[c] > 3 ? 1 : 0, start = k + 0.3
    return { clip: c + 1, start, seconds: Number(Math.max(0.8, Math.min(3, durations[c] - start - 0.1)).toFixed(2)), people: true }
  }
  const out = main.map(c => [shot(c)])
  for (let i = 0; i < scenes; i++) {
    if (single.includes(i)) continue
    const spare = durations.map((_, c) => c).filter(c => !uses[c] && room[c]).sort((a, b) => Math.abs(a - main[i]) - Math.abs(b - main[i]) || b - a)[0]
    if (spare === undefined) break
    uses[spare] = 1
    out[i].push(shot(spare))
  }
  return out
}

// ── 자료로 채우기
export interface ReelFacts { name: string; area: string; /** 길 이름과 번호까지만 */ road: string; open: string; until: string; hours: string; book: boolean; ended: boolean; venue: string; /** 홈페이지에 올린 볼거리 이름 (무엇을 적을지 알려 주는 데만 씀) */ items: { cat: string; heading: string }[] }
export interface PopupRow { doc: Record<string, unknown> | null; starts: string | null; ends: string | null }
export interface AutoPopupRow { title: string; region: string | null; start_on: string | null; end_on: string | null }
const text = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/팝업(스토어)?|pop-?up|[^0-9a-z가-힣]/g, '')
const folderOf = (path: string) => path.normalize('NFC').split('/').map(x => x.trim()).filter(x => x && !/^(원본|raw|video|영상|촬영본|편집본|사진|인터뷰 영상)$/i.test(x)).pop()?.replace(/^(\d{1,2}주차|\d{6,8})[_\s-]+/, '') ?? ''
const heading = (t: string) => t.replace(/\s*@.*$/, '').replace(/\s+[-–|:]\s+.*$/, '')
const AREAS = ['성수', '홍대', '한남', '여의도', '잠실', '용산', '북촌', '명동', '강남', '압구정', '신사', '이태원', '연남', '합정']
/** 말할 이름: 괄호와, 이름 끝에 붙은 동네 · 공간 이름을 뺀 것. 가운데 낱말은 브랜드 이름일 수 있어(공간 이름에 브랜드가 든 곳이 많음) 빼지 않는다 */
export function popupTitle(title: string, venue = '', area = ''): string {
  const drop = new Set([area, ...venue.split(/[\s·,]+/)].filter(w => w.length > 1).map(w => w.toLowerCase()))
  const words = text(heading(title).replace(/[([][^)\]]*[)\]]/g, ' ')).split(' '), end = words.length > 1 && /^팝업(스토어)?$/.test(words[words.length - 1]) ? [words.pop()!] : []
  while (words.length > 1 && drop.has(words[words.length - 1].toLowerCase())) words.pop()
  if (words.length > 1 && /^(in|at)$/i.test(words[words.length - 1])) words.pop()
  return [...words, ...end].join(' ')
}
/** 홈페이지의 지역 묶음을 말해도 되는 동네로: 타임스퀘어는 여의도가 아니라 영등포, 도심은 서울 도심 */
const areaOf = (region: string, near: string) => (region === '도심' ? '서울 도심' : region === '여의도' && /영등포 |영중로/.test(near) ? '영등포' : region)
/** 예약이 꼭 필요하다고 적힌 것만. 입장권 값, 현장 구매, 채널 추가처럼 예약이 아니거나 현장에서도 되는 곳은 말하지 않는다 */
const mustBook = (s: string) => /예약/.test(s) && !/없|안 ?함|불필요|불가|무료|자유|대기|현장|마감|선택|가능/.test(s)
const roadOf = (a: string) => /[가-힣0-9]+(?:로|길)\s*\d[\d-]*/.exec(a)?.[0] ?? ''
export const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`
const dot = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`
const isDay = (d: unknown): d is string => /^20\d\d-\d\d-\d\d$/.test(String(d ?? ''))
/** 촬영 폴더와 이름이 같은 팝업의 자료. 맞는 것이 둘 이상이거나 없으면 이름을 비운다(짐작하지 않음) */
export function factsOf(folder: string, instructions: string | null, today: string, popups: PopupRow[], autos: AutoPopupRow[]): ReelFacts | null {
  const n = bare(folderOf(folder)), same = (t: string) => { const v = bare(heading(t)); return n.length > 1 && !AREAS.includes(n) && v.length > 1 && (v.includes(n) || n.includes(v)) }
  const mine = popups.filter(p => same(text(p.doc?.title))), other = autos.filter(p => same(p.title)), p = mine.length === 1 ? mine[0] : null, a = !mine.length && other.length === 1 ? other[0] : null, d = p?.doc ?? {}
  const said = String(instructions ?? ''), place = roadOf(text(d.address)) || roadOf(/주소는 (.{2,60}?)입니다/.exec(said)?.[1] ?? ''), day = /(\d{1,2})월 (\d{1,2})일까지 열립니다/.exec(said)
  // 자동 요청 글에는 해가 없다: 오늘에서 가장 가까운 해로 본다
  const near = day && [0, 1, -1].map(k => `${Number(today.slice(0, 4)) + k}-${day[1].padStart(2, '0')}-${day[2].padStart(2, '0')}`).sort((x, y) => Math.abs(Date.parse(x) - Date.parse(today)) - Math.abs(Date.parse(y) - Date.parse(today)))[0]
  const until = [p?.ends, a?.end_on, near].find(isDay) ?? '', area = areaOf(text(d.region) || text(a?.region), `${text(d.title)} ${text(d.address)} ${a?.title ?? ''}`) || AREAS.find(x => folder.normalize('NFC').split(/[/_ ]/).includes(x)) || '', venue = text(d.venue), hours = text(d.hours), book = text(d.reserve)
  const name = p ? popupTitle(text(d.title), venue, area) : a ? popupTitle(a.title, '', area) : ''
  if (!name && !area && !until && !place) return null
  return { name, area, road: place, open: [p?.starts, a?.start_on].find(isDay) ?? '', until, hours: /^\d{1,2}:\d{2}\s*[-–~]\s*\d{1,2}:\d{2}$/.test(hours) ? hours : '', book: mustBook(book), ended: !!until && until < today, venue,
    items: (Array.isArray(d.items) ? d.items as Record<string, unknown>[] : []).map(i => ({ cat: text(i?.cat), heading: text(i?.heading) })).filter(i => i.heading) }
}
/** 요청마다 말이 달라지게, 같은 요청은 늘 같게 */
const seedOf = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
interface Line { say?: string; hint?: string; top?: [string, string]; card?: Record<string, unknown>; label?: string }
/** 장면 차례대로 채운 것. say 가 없으면 안내를 두고 hint 를 덧붙인다 */
function filled(series: ManualSeries, f: ReelFacts | null, seed: number): Line[] {
  const one = <T,>(...v: T[]) => v[seed % v.length], area = f?.area ?? '', name = f?.name ?? '', live = !!f && !f.ended
  const spots = (f?.items ?? []).filter(i => (series === 'spot' ? i.cat === '포토스팟' : true)).map(i => fit(i.heading, 24)), see = (i: number) => spots[(seed % Math.max(1, spots.length) + i) % Math.max(1, spots.length)]
  const past = f?.ended ? `${md(f.until)}에 끝난 팝업이라 지난 일로 적습니다` : ''
  const nameTop: [string, string] | undefined = name ? [fit(name, 18), area ? `${area}에서 만나요` : ''] : undefined
  if (series === 'curation') return [
    { say: live && area ? one(`${area}에서 팝업 한 곳만 간다면, 어디가 좋을까요?`, `${area}에 들른다면, 어떤 팝업부터 볼까요?`, `${area} 팝업 가운데 한 곳만 고른다면, 어디일까요?`) : undefined, hint: past },
    { say: name && live ? one(`더위클리가 고른 곳은 ${name}입니다.`, `오늘 소개할 곳은 ${name}입니다.`, `더위클리가 다녀온 ${name}입니다.`) : undefined, hint: name ? `이름: ${fit(name, 30)}` : past, top: live ? nameTop : undefined },
    ...['첫 번째 볼 것', '두 번째 볼 것', '세 번째 볼 것'].map((t, i): Line => ({ top: [t, ''], hint: spots.length > i ? `화면에 보이면 '${see(i)}'` : '화면에 보이는 것만' })),
    { say: live && area && f!.until ? `${area}에서 ${md(f!.until)}까지 열립니다.${f!.book ? ' 예약이 필요합니다.' : ''}` : undefined, hint: past, top: live && f!.until ? [`${dot(f!.until)}까지`, fit(f!.road, 18)] : undefined,
      card: live && f!.until ? { kind: 'when', open: f!.open || undefined, until: f!.until, hours: f!.hours || undefined, book: f!.book ? '예약 필요' : undefined } : undefined },
    { say: f?.ended ? '여러분은 무엇이 가장 궁금하세요? 댓글로 알려 주세요.' : one('여러분은 무엇이 가장 궁금하세요? 댓글로 알려 주세요.', '누구와 같이 가고 싶으세요? 댓글로 알려 주세요.', '여러분이라면 어디부터 보시겠어요? 댓글로 남겨 주세요.'), top: ['여러분의 생각은?', '댓글로 알려 주세요'] },
  ]
  if (series === 'tips') return [
    { say: live && area ? one(`${area} 팝업에 처음 간다면, 무엇부터 하면 될까요?`, `${area} 팝업, 가기 전에 무엇을 챙기면 될까요?`) : undefined, hint: past },
    { say: live && f!.book ? '먼저 가기 전에 예약부터 해 두세요.' : undefined, label: live && f!.book ? '예약하기' : undefined, top: ['가기 전에', '먼저 할 일'], hint: name ? `이름: ${fit(name, 30)}` : '' },
    { top: ['도착하면', '그다음 할 일'], hint: live && f!.road ? `주소는 ${f!.road}` : '' },
    { top: ['나오기 전에', '마지막 할 일'], hint: live && f!.until ? `${md(f!.until)}까지` : '' },
    f?.ended ? { hint: past } : { say: '가기 전에 다시 보시게 저장해 두세요.', top: ['저장해 두면', '가는 날 쓸모 있어요'] },
  ]
  return [
    { say: live && area ? one(`${area}에서 사진 한 장 남긴다면, 어디가 좋을까요?`, `${area}에서 사진 찍을 자리, 찾고 계신가요?`) : undefined, hint: past },
    { hint: [name && `이름: ${fit(name, 24)}`, spots.length && `자리: ${see(0)}`].filter(Boolean).join(', '), top: live ? nameTop : undefined },
    { top: ['여기 서세요', ''], hint: '화면에 보이는 바닥만' },
    { top: ['이렇게 담으세요', ''], hint: '화면에 보이는 것만' },
    f?.ended ? { hint: past } : { say: '같이 사진 찍을 사람에게 보내 주세요.', top: ['누구와 찍을까요?', '친구에게 보내기'] },
  ]
}

/** 장면마다 쓸 글자 수: 고른 길이에서 로고 · 쉬는 시간 4초를 빼고 고르게 (5자 단위) */
export const sayRoom = (seconds: number, scenes: number) => Math.max(10, Math.min(45, Math.round((Math.min(59, seconds) - 4) * 6.1 / scenes / 5) * 5))

export interface ManualJob { id?: string; title: string; instructions: string | null; target_seconds: number; look?: unknown }
/** facts: 팝업 스케줄에서 찾은 자료 · names: 클립 이름(ROUTE 는 앞의 번호로 장소를 앎) · directions: 요청 글이 멘트가 아니라 AI 에게 준 지시일 때 · today: 서울 날짜 */
export interface ManualMore { facts?: ReelFacts | null; names?: string[]; directions?: boolean; today?: string }
type Made = { plan: Record<string, unknown> } | { reason: string }
/** AI 없이 만드는 시작 지시서. 만들 수 없으면 까닭 */
export function manualPlan(job: ManualJob, durations: number[], more: ManualMore = {}): Made {
  const key = (job.look as { series?: unknown } | null)?.series, series = manualSeries(key)
  if (key === 'route') return routePlan(job, durations, more)
  if (!series) return { reason: '직접 쓰기는 CURATION, TIPS, SPOT, ROUTE 에서만 됩니다.' }
  const typed = more.directions ? null : job.instructions, why = manualProblem(typed, series)
  if (why) return { reason: why }
  const scenes = SCENES[series], shots = manualShots(durations, scenes.length, scenes.flatMap((s, i) => (s.frame ? [i] : [])))
  if (!shots) return { reason: `촬영 영상이 모자랍니다. 장면 ${scenes.length}개에 쓸 영상을 더 넣고 다시 요청해 주세요.` }
  // 사람이 장면마다 적었으면 그 글이 먼저다. 자료는 덧붙이지 않는다
  const lines = manualLines(typed, series), room = sayRoom(job.target_seconds, scenes.length), f = lines ? null : more.facts ?? null, got = lines ? [] : filled(series, f, seedOf(job.id ?? job.title))
  const title = text(job.title).replace(/^WHAT.?S (CURATION|TIPS|SPOT)\s+/i, '') || text(job.title), name = f?.name ?? '', [first, second] = name && name.length <= 18 ? [name, PLACE[series]] : twoLines(name || title, series)
  const about = f && !f.ended ? [f.area, f.until && `${dot(f.until)}까지`].filter(Boolean) : []
  return { plan: {
    form: 'two', title: first, place: second, note: MANUAL_NOTE, sources: [], partner: null,
    cover: { photos: shots.slice(0, 4).map(s => s[0]), series: { name: fit(name || title, 14), lines: [fit(name || title, 26), ...about], tags: [] } },
    blocks: scenes.map((s, i) => {
      const g = got[i], card = s.step ? { kind: 'steps', from: s.step, steps: [{ label: g?.label ?? `${GUIDE}할 일` }] } : g?.card
      return { role: s.role, label: '', say: lines?.[i] ?? g?.say ?? `${GUIDE} ${s.ask}. ${g?.hint || `${room}자쯤`}`.slice(0, SAY_MAX), shots: shots[i], ...(g?.top ? { top: g.top } : {}), ...(card ? { card } : {}), ...(s.frame ? { here: { frame: true } } : {}) }
    }),
  } }
}

const COUNT = ['', '한', '두', '세', '네', '다섯']
/** ROUTE: 요청 글의 'N번 이름 | 주소 … | M월 D일까지 (M.D)' · 'N번 맛집 가게 | 먹은 음식 … | 맛 …' 을 걷는 순서대로. 맛집 글은 다녀온 사람이 적은 것만 */
function routePlan(job: ManualJob, durations: number[], more: ManualMore): Made {
  const area = /^(\S+)에서 걷는 순서/.exec(job.instructions ?? '')?.[1] ?? '', rows = String(job.instructions ?? '').split(/\r?\n/).flatMap(l => { const m = /^(\d)번 (.+)$/.exec(l.trim()); return m ? [{ n: Number(m[1]), part: m[2].split('|').map(text) }] : [] })
  if (!area || rows.length < 2 || rows.some((r, i) => r.n !== i + 1)) return { reason: '걷는 순서를 읽지 못했습니다. 제작 첫 화면에서 ROUTE 를 다시 만들어 주세요.' }
  const [month, date] = (more.today ?? new Date().toISOString()).slice(5, 10).split('-').map(Number), seed = seedOf(job.id ?? job.title), last = rows.length - 1
  const stops = rows.map(({ n, part }) => {
    const meal = part[0].startsWith('맛집 '), at = part.map(p => /^(\d{1,2})월 (\d{1,2})일까지/.exec(p)).find(Boolean) ?? /년 (\d{1,2})월 (\d{1,2})일까지/.exec(part.join(' ')), after = (k: string) => part.find(p => p.startsWith(k))?.slice(k.length).trim() ?? ''
    // 아홉 달 넘게 남은 날은 이미 지난 날로 본다 (요청 글에는 해가 없음)
    const far = at ? (Number(at[1]) - month + 12) % 12 : 0, gone = !!at && (far >= 9 || (far === 0 && Number(at[2]) < date)), day = at && !gone ? { say: `${Number(at[1])}월 ${Number(at[2])}일`, dot: `${Number(at[1])}.${Number(at[2])}`, key: far * 100 + Number(at[2]) } : null
    return { n, meal, name: meal ? part[0].slice(3).trim() : popupTitle(part[0], '', area) || part[0], road: roadOf(after('주소')), day, gone: gone ? `${Number(at![1])}월 ${Number(at![2])}일` : '', dish: after('먹은 음식'), taste: after('맛 ').replace(/[.!\s]+$/, '') }
  })
  const popups = stops.filter(s => !s.meal), meal = stops.some(s => s.meal), count = `팝업 ${COUNT[popups.length] ?? popups.length} 곳`, near = popups.every(s => s.day) ? popups.map(s => s.day!).sort((a, b) => a.key - b.key)[0] : null
  // 컷은 그 번호가 붙은 클립에서만. 여는 질문은 첫 장소, 닫는 말은 마지막 장소의 다른 컷
  const shots: ManualShot[][] = []
  for (const [i, s] of stops.entries()) {
    const own = durations.map((_, c) => c).filter(c => String(more.names?.[c] ?? '').startsWith(`${s.n}번 `)), got = manualShots(own.map(c => durations[c]), 1 + Number(i === 0) + Number(i === last))
    if (!got) return { reason: `${s.n}번 장소(${s.name})의 촬영 영상이 모자랍니다. 영상을 더 넣고 다시 요청해 주세요.` }
    shots.push(...got.map(v => v.map(x => ({ ...x, clip: own[x.clip - 1] + 1 }))))
  }
  const next = ['그다음은', '이어서', '걷다 보면', '한 곳 더,'], stop = (s: typeof stops[number], i: number) => {
    if (s.meal) return { say: `중간에 들른 맛집은 ${s.name}입니다. ${s.dish}, ${s.taste}.`, top: [fit(s.name, 18), '걷다가 먹는 한 끼'] }
    const lead = i === 0 ? '첫 번째는' : i === last ? '마지막은' : next[(seed + i) % next.length]
    // 끝난 곳을 들르라고 말하지 않게 사람이 고치게 한다
    if (s.gone) return { say: `${GUIDE} ${fit(s.name, 24)}: ${s.gone}에 끝난 팝업입니다. 지난 일로 적거나 코스를 다시 만들어 주세요.`.slice(0, SAY_MAX), top: [`${s.n}번째 팝업`, fit(s.road || s.name, 18)] }
    return { say: `${lead} ${s.road ? `${s.road}에 있는 ` : ''}${s.name}입니다.${s.day ? ` ${s.day.say}까지 열립니다.` : ''}`, top: [s.day ? `${s.day.dot}까지` : `${s.n}번째 팝업`, fit(s.road || s.name, 18)] }
  }
  const open = [`${area} ${count}${meal ? '과 맛집 한 곳' : ''}, 어떤 순서로 걸으면 좋을까요?`, `${area}에서 ${count}${meal ? '을 돌고 밥까지 먹으려면' : '을 걸어서 돌려면'}, 어디부터 갈까요?`][seed % 2]
  const blocks = [{ role: 'open', label: '', say: open, shots: shots[0] },
    ...stops.map((s, i) => ({ role: i ? 'space' : 'brand', label: '', ...stop(s, i), card: { kind: 'steps', from: s.n, steps: [{ label: fit(s.name, 12) }] }, shots: shots[i + 1] })),
    { role: 'close', label: '', say: '여러분은 어디부터 들르고 싶으세요? 댓글로 골라 주세요.', top: ['어디부터 갈까요?', '댓글로 골라 주세요'], shots: shots[stops.length + 1] }]
  // 한 칸에 다 안 들어가는 말은 잘라 읽지 않고 사람이 줄이게 한다
  for (const b of blocks) if (b.say.length > SAY_MAX) b.say = `${GUIDE} ${b.say}`.slice(0, SAY_MAX)
  // 표지 첫 줄은 이번 코스의 이름난 두 곳. 한마디로 묶는 문구는 사람이 고쳐 적음 (2026-12-31 대표 '루트 이부분에 이번 팝업 루트의 키워드를 넣어')
  return { plan: {
    form: 'two', title: `${area} ${count}`, place: meal ? '맛집까지 걷는 코스' : '걷는 순서대로', note: MANUAL_NOTE, sources: [], partner: null,
    cover: { photos: shots.slice(1, 5).map(s => s[0]), series: { name: `${area} 한 바퀴`, lines: [popups.length > 1 ? `${fit(popups[0].name, 10)}부터 ${fit(popups.at(-1)!.name, 10)}까지` : fit(popups[0]?.name ?? area, 20), near ? `${near.dot}까지 볼 수 있어요` : ''], tags: stops.map(s => (s.meal ? '맛집' : fit(s.name, 10))) } }, blocks,
  } }
}

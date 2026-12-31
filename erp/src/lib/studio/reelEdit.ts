// 릴스를 화면에서 고치는 자료와 규칙 (2026-12-23 대표 '켄바와 같은 기능의 컨텐츠 제작소를 만들어' · '릴스를 포함하고')
//  - 고친 것은 지시서(video_edit_jobs.plan)에 덧붙는 칸이고, 없으면 늘 쓰는 모양. 영상은 맥이 같은 지시서로 만든다 (tools/video-worker/reel)
//  - timeline 은 reel/make.py timeline 과 같은 계산 — 한쪽을 고치면 함께 고칠 것 (tests/reel-edit.test.ts 가 파이썬 결과와 견줌)
import type { VideoPlan } from '../videoEdits'
import { isTwo, MARK2, NAME, SUB2, timelineTwo, type CardTime } from './reelTwo.ts'
import { SHERE, SLOGO, SSUB } from './reelSeries.ts'
import { isGuide } from '../../../supabase/functions/video-worker/manual.ts'

/** 시리즈 릴스: CURATION 골라서 소개하는 팝업 · TIPS 가는 법과 쓰는 법 · SPOT 사진 찍는 자리 (reelSeries.ts) */
export type ReelSeries = 'curation' | 'route' | 'tips' | 'spot'
export type ReelRole = 'open' | 'brand' | 'space' | 'close'
export type HitSound = 'label' | 'move' | 'click'
export type MuteKey = 'logo' | 'title' | 'label' | 'click' | 'end'
/** 글자 · 로고 자리: x · y (1080×1920) · k 크기 배율 · off 숨김. 없는 값은 늘 쓰는 자리 */
export interface Spot { x?: number; y?: number; k?: number; off?: boolean }
export interface ReelLook { logo?: Spot; note?: Spot; sub?: Spot; mute?: MuteKey[]; /** 요청할 때 고른 시리즈 모양 (지시서에는 series 로 적힘) */ series?: ReelSeries; /** ROUTE: 걷는 순서대로 놓은 촬영 폴더 */ folders?: string[]; /** 음식을 제공받아 촬영함 */ ad?: boolean; /** 완성본의 빠르기 (1 ~ 1.3) · 배경음악 (makeRules.ts) */ speed?: number; music?: 'arpent'; /** 직접 쓰기: AI 를 부르지 않는 요청 (2026-12-30). false 는 사람이 'AI가 초안 쓰기'를 고른 것 */ manual?: boolean; /** 웹에서 기사 찾기를 켬 */ research?: boolean; /** AI 를 못 써서 직접 쓰기로 바뀐 요청 (지시는 멘트가 아님) */ fell?: boolean }
export interface ReelShot { clip: number; start: number; seconds: number; people: boolean; /** 방문객이 아니어서 가리지 않을 자리 */ clear?: number[][]; focus?: number; sound?: HitSound }
export interface ReelText { s: string; x: number; y: number; k?: number }
/** 원리 · 순서의 한 단계: 이름(말에 나오는 낱말로 시작)과 그림 (tools/video-worker/reel/icons.json) */
export interface ReelStep { label: string; icon?: string }
/** 움직이는 그림 하나 (form 'two' · reel/two.py). 날짜는 2026-12-27 꼴 */
export type ReelCard =
  | { kind: 'number'; value: string; unit?: string; name?: string }
  | { kind: 'news'; press: string; date?: string; head: string; mark?: string; url?: string }
  | { kind: 'why' }
  | { kind: 'turn'; from: string; to: string }
  | { kind: 'steps'; steps: ReelStep[]; /** 이 장면의 첫 단계 번호 (시리즈 릴스) */ from?: number }
  | { kind: 'when'; open?: string; until: string; hours?: string; book?: string }
export interface Ring { x: number; y: number; w: number; h: number }
export interface CoverPhoto { clip: number; start: number; people: boolean; clear?: number[][]; /** 커버에서 가리킬 물건 (화면 비율 · 가운데와 크기) */ ring?: Ring }
export type CoverStyle = 'ask' | 'number' | 'grid' | 'lens' | 'band' | 'item' | ReelSeries
export type ReelCover = ReelPlan['cover']
export interface ReelBlock {
  role: ReelRole; label: string; say: string; read?: string; facts?: [string, string][]; shots: ReelShot[]
  /** 다시 녹음한 횟수 */ take?: number; /** 컷 길이를 적은 초 그대로 */ hold?: boolean; /** 이 장면의 효과음 끄기 */ quiet?: boolean
  point?: { shot: number; x: number; y: number; hand?: boolean }; nopoint?: boolean
  /** 이름표 옆 짧은 설명 · 자막 아래 출처 · 움직이는 그림 (form 'two') */ about?: string; source?: string; card?: ReelCard
  /** 이 장면의 위쪽 제목 두 줄 (form 'two' · 없으면 title · place) */ top?: [string, string]
  put?: { note?: Spot; sub?: Spot }; texts?: ReelText[]
  /** 노란 '여기 서세요' 표시 (시리즈 릴스). frame: 담을 자리를 점선 네모로 */ here?: Spot & { frame?: boolean }
  /** 앞서 녹음한 멘트의 길이와 낱말마다의 때 */ heard?: { say: string; take: number; at: number; seconds: number; words: number[] }
}
export interface ReelPlan extends Omit<VideoPlan, 'blocks' | 'cover'> {
  /** 'two': 질문으로 여는 릴스 (title 첫 줄 · place 둘째 줄). 없으면 예전 '왓츠 아이템' */ form?: 'two'
  /** 시리즈 모양 (form 'two'). 없으면 질문으로 여는 릴스 */ series?: ReelSeries
  /** 위쪽 제목의 바탕: 'light' 흰 · 노란 바탕에 검은 글씨. 없으면 예전 검정 바탕 */ bar?: 'light'
  title: string; place: string; blocks: ReelBlock[]; look?: ReelLook; outro?: boolean; clips: string[]
  cover: { name: string; tags: string[]; lines: string[]; photo: CoverPhoto; /** 커버 모양 (form 'two' · reelCovers.ts) */ style?: CoverStyle; /** 네 칸 커버의 나머지 사진 */ more?: CoverPhoto[]; /** SPOT 커버의 서는 자리 (1080×1920) */ here?: Spot; path?: string | null }
  /** 고를 수 있는 커버들 (모양마다 문구가 다름). cover 가 지금 고른 것 */ covers?: ReelCover[]
  /** 커버 사진들을 옆으로 이은 그림. 편집용 영상 없이도 고르는 화면을 그린다 */ photos?: { path: string; made: string; list: CoverPhoto[] }
  proxy?: { path: string; made: string; clips: { at: number; seconds: number }[] }
  voice_track?: string | null
}

export const W = 1080, H = 1920, FPS = 30
/** 질문으로 여는 릴스의 가장 긴 길이 (2026-12-24 대표 '59초로 만들어') */
export const LIMIT = 59 * FPS
const LEAD = 12, REST = 6, SHORT = 34, BEAT = 15, END = 66, OPENING = 48, MOVE = 15
export const CLICK = 20
export const NOTE = { x: 58, y: 400 }, SUB = { x: 540, y: 1400 }, LOGO = { x: 84, y: 298, w: 205 }
export const MUTES: { key: MuteKey; name: string }[] = [{ key: 'logo', name: '여는 로고' }, { key: 'title', name: '제목' }, { key: 'label', name: '아이템 이름' }, { key: 'click', name: '포인터 누르기' }, { key: 'end', name: '끝 화면' }]
export const HITS: { key: HitSound; name: string }[] = [{ key: 'label', name: '딩동' }, { key: 'move', name: '휙' }, { key: 'click', name: '딸깍' }]
export const ROLE: Record<ReelRole, string> = { open: '시작 멘트', brand: '브랜드 소개', space: '공간 · 아이템', close: '마지막 멘트' }
export const MAX_BLOCKS = 14, MAX_SHOTS = 8, MAX_TEXTS = 3

// ── 말과 글 (reel/words.py)
/** 파이썬처럼 .5 는 짝수로 */
export const round = (v: number) => { const f = Math.floor(v), d = v - f; return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f }
export const clip = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
export const syllables = (t: string) => Math.max(1, t.replace(/[^가-힣A-Za-z0-9]/g, '').length)
const weight = (w: string) => syllables(w) + (w.match(/\d/g)?.length ?? 0) * 0.8
const splitWords = (say: string) => say.trim().split(/\s+/).filter(Boolean)
export const fresh = (b: ReelBlock) => (b.heard && b.heard.say === b.say && b.heard.take === (b.take ?? 0) ? b.heard : null)

export function wordTimes(b: ReelBlock, pace = 6): { seconds: number; words: [string, number][] } {
  const list = splitWords(b.say), heard = fresh(b)
  if (heard && heard.words.length === list.length) return { seconds: heard.seconds, words: list.map((w, i) => [w, heard.words[i]]) }
  const seconds = syllables(b.say) / pace, total = list.reduce((a, w) => a + weight(w), 0)
  let at = 0
  return { seconds, words: list.map(w => { const t = at; at += seconds * weight(w) / total; return [w, t] }) }
}
function halve(words: string[], part: number[]): number[][] {
  const size = (p: number[]) => p.reduce((a, i) => a + syllables(words[i]), 0)
  if (size(part) <= 17 || part.length < 2) return [part]
  let n = 1, best = Infinity
  for (let i = 1; i < part.length; i++) { const d = Math.abs(size(part.slice(0, i)) - size(part.slice(i))); if (d < best) { best = d; n = i } }
  return [...halve(words, part.slice(0, n)), ...halve(words, part.slice(n))]
}
export function chunks(say: string): number[][] {
  const words = splitWords(say), out: number[][] = []
  let part: number[] = []
  words.forEach((w, i) => { part.push(i); if (/[.,!?…]$/.test(w) || i === words.length - 1) { out.push(...halve(words, part)); part = [] } })
  return out
}

// ── 시간표 (reel/make.py)
export function split(total: number, wants: number[], pin: number): number[] {
  const n = Math.min(wants.length, Math.max(1, Math.floor(total / SHORT))), use = wants.slice(0, n), sum = use.reduce((a, b) => a + b, 0), edges: number[] = []
  if (n > 1) {
    let run = 0
    for (let i = 0; i < n - 1; i++) { run += use[i]; edges.push(round(run / sum * total)) }
    if (pin) { let at = 0; for (let i = 1; i < n - 1; i++) if (Math.abs(edges[i] - pin) < Math.abs(edges[at] - pin)) at = i; edges[at] = pin }
    for (let i = 0; i < n - 1; i++) edges[i] = clip(edges[i], (i ? edges[i - 1] : 0) + SHORT, total - (n - 1 - i) * SHORT)
  }
  return [...edges, total].map((e, i) => e - (i ? edges[i - 1] : 0))
}
export function held(size: number, wants: number[]): number[] {
  const cuts = wants.map(w => Math.max(BEAT, round(w * FPS)))
  cuts[cuts.length - 1] += Math.max(0, size - cuts.reduce((a, b) => a + b, 0))
  return cuts
}
export interface CutTime { shot: ReelShot; index: number; at: number; frames: number; start: number; speed: number; push: number }
export interface Line { s: string; at: number; end: number }
export interface BlockTime { start: number; end: number; voice: number; seconds: number; cuts: CutTime[]; says: Line[]; note: { at: number; end: number } | null; intro: { leave: number; end: number } | null; click: number | null; /** form 'two': 움직이는 그림 · 물음표가 뜨는 때 · 말이 끝나는 때(그 뒤는 로고) */ card?: CardTime | null; ask?: number | null; stop?: number }
export interface Timing { blocks: BlockTime[]; total: number; sounds: [number, string][] }

export function pointOk(b: ReelBlock, cuts: { frames: number }[]): boolean {
  const p = b.point
  return !!p && !b.nopoint && (b.role === 'brand' || b.role === 'space') && p.shot >= 0 && p.shot < cuts.length && (!!p.hand || (p.x >= 0.05 && p.x <= 0.9 && p.y >= 0.33 && p.y <= 0.625)) && cuts[p.shot].frames > CLICK + 8
}

/** 컷마다 영상에서 가져올 자리와 속도 (reel/make.py shots_of) */
export function cutsOf(plan: ReelPlan, b: ReelBlock, frames: number[], at: number, turn: number): CutTime[] {
  let start = at
  return frames.map((f, n): CutTime => {
    const shot = b.shots[n], length = plan.proxy?.clips[shot.clip - 1]?.seconds ?? 999, need = f / FPS
    // 아이템 장면은 물건이 보이는 순간을 벗어나지 않게 먼저 느리게(0.5배까지) 하고, 그래도 모자라면 앞뒤로 고르게 넓힌다
    const stay = plan.form === 'two' && b.role === 'space' && !!b.label && !b.card, room = stay ? Math.min(length - shot.start, Math.max(0.5, shot.seconds || 2)) : length
    // 0.6배로도 못 채우는 짧은 파일만 0.4배까지 (그보다 모자라면 마지막 화면이 멈춰 있는다)
    const slow = clip(length / (need + 0.1), 0.4, 0.6), speed = clip(room / (need + 0.1), stay ? Math.min(slow, 0.5) : slow, 1), from = stay ? shot.start - Math.max(0, need * speed + 0.05 - room) / 2 : shot.start
    const cut = { shot, index: n, at: start, frames: f, start: clip(from, 0, Math.max(0, length - f / FPS * speed - 0.05)), speed, push: (turn + n) % 2 ? -0.04 : 0.04 }
    start += f
    return cut
  })
}
export function timeline(plan: ReelPlan): Timing {
  if (isTwo(plan)) return timelineTwo(plan)
  const last = plan.blocks.length - 1, look = plan.look ?? {}, blocks: BlockTime[] = []
  let at = 0, turn = 0
  plan.blocks.forEach((b, i) => {
    const { seconds, words } = wordTimes(b), lead = i ? 0 : LEAD, said = round(seconds * FPS)
    const turns = words.slice(1).filter((_, n) => /[.!?…]$/.test(words[n][0])).map(w => w[1])
    const wants = b.shots.map(s => Math.max(0.5, s.seconds || 2)), size = lead + said + (i === last ? 20 : REST)
    const frames = b.hold ? held(size, wants) : split(size, wants, turns.length ? lead + round(turns[0] * FPS) : 0), put = { ...look, ...b.put }
    const cuts = cutsOf(plan, b, frames, at, turn)
    turn += cuts.length
    const end = at + frames.reduce((a, f) => a + f, 0), times = words.map(([w, t]): [string, number] => [w, at + lead + round(t * FPS)]), parts = put.sub?.off ? [] : chunks(b.say)
    const says = parts.map((p, n): Line => ({ s: p.map(j => times[j][0]).join(' ').replace(/[.,]$/, ''), at: times[p[0]][1] - 1, end: n + 1 < parts.length ? times[parts[n + 1][0]][1] : at + lead + said + 5 }))
    const intro = i ? null : (() => { const leave = at + (turns.length ? Math.min(75, Math.max(36, lead + round(turns[0] * FPS))) : OPENING); return { leave, end: leave + MOVE } })()
    const click = pointOk(b, cuts) ? cuts[b.point!.shot].at + CLICK : null
    let note: BlockTime['note'] = null
    if (intro) note = { at: intro.end - 3, end }
    else if (i === 1 && b.role === 'brand') { note = blocks[0].note; if (note) note.end = end }
    else if (i === last && b.facts?.length) note = { at: at + 6, end: end + 99 }
    if (b.role === 'space' && b.label) note = { at: click != null && b.point!.shot === 0 ? click : at + 2, end }
    if (note && note !== blocks[0]?.note && put.note?.off) note = null
    blocks.push({ start: at, end, voice: at + lead, seconds, cuts, says, note, intro, click })
    at = end
  })
  const total = at + (plan.outro === false ? 0 : END)
  return { blocks, total, sounds: soundsOf(plan, blocks, total) }
}

function soundsOf(plan: ReelPlan, blocks: BlockTime[], total: number): [number, string][] {
  const out: [number, string][] = [], extra: [number, string][] = [], mute = plan.look?.mute ?? []
  let seen: BlockTime['note'] = null
  blocks.forEach((t, i) => {
    const b = plan.blocks[i]
    for (const c of t.cuts) if (c.shot.sound) extra.push([c.at, c.shot.sound])
    if (t.intro) { for (let n = 0; n < 5; n++) out.push([2 + n * 4, `letter${n}`]); out.push([t.intro.leave - 2, 'move']) }
    if (t.note && t.note !== seen) { seen = t.note; if (seen.at !== t.click && !b.quiet) out.push(t.intro ? [seen.at, 'title'] : [seen.at - 5, 'label']) }
    if (t.click != null && !b.quiet) out.push([t.click, 'click'])
  })
  if (total > blocks[blocks.length - 1].end) out.push([blocks[blocks.length - 1].end, 'end'])
  const group = (k: string) => (k === 'move' || k.startsWith('letter') ? 'logo' : k) as MuteKey
  return [...out.filter(([, k]) => !mute.includes(group(k))), ...extra]
}

// ── 고치기
/** 열 때: 화면에 보이는 포인터 자리는 본 그대로 만들게 사람이 찍은 것으로 둔다 */
export function openPlan(p: VideoPlan | null): ReelPlan | null {
  const plan = p as ReelPlan | null
  if (!plan?.blocks?.length || !plan.clips?.length || !plan.cover || plan.blocks.some(b => !b.role || !b.shots?.length)) return null
  return { ...plan, title: plan.title ?? '', place: plan.place ?? '', cover: { ...plan.cover, tags: plan.cover.tags ?? [], lines: plan.cover.lines ?? [], photo: plan.cover.photo ?? plan.blocks[0].shots[0] }, blocks: plan.blocks.map(b => (b.point ? { ...b, point: { ...b.point, hand: true } } : b)) }
}
export const setBlock = (p: ReelPlan, n: number, part: Partial<ReelBlock>): ReelPlan => ({ ...p, blocks: p.blocks.map((b, i) => (i === n ? { ...b, ...part } : b)) })
/** 위쪽 제목 고치기: 첫 장면은 지시서의 제목, 나머지는 그 장면만. 두 줄을 다 지우면 첫 제목으로 돌아간다 */
export function setTop(p: ReelPlan, n: number, row: 0 | 1, v: string): ReelPlan {
  const b = p.blocks[n]
  if (b.role === 'open') return { ...p, [row ? 'place' : 'title']: v }
  const top: [string, string] = [...(b.top ?? [p.title, p.place])]
  top[row] = v
  return setBlock(p, n, { top: top.some(s => s.trim()) ? top : undefined })
}
export const setSay = (p: ReelPlan, n: number, say: string) => setBlock(p, n, { say, read: '' })
/** 컷이 촬영본의 start 초에서 시작해 보이게. 아이템 장면은 앞뒤로 조금 넓혀 쓰므로 그만큼 맞춘다 */
export function trimShot(p: ReelPlan, n: number, shot: number, start: number): ReelPlan {
  const q = setShot(p, n, shot, { start }), got = timeline(q).blocks[n].cuts[shot]?.start ?? start
  return Math.abs(got - start) < 0.02 ? q : setShot(p, n, shot, { start: Math.round((start * 2 - got) * 100) / 100 })
}
/** 화면에 보이는 컷마다의 길이(초). 시작 멘트 끝에 붙는 로고 시간은 컷의 길이가 아니다 */
export const shown = (now: BlockTime, i: number) => { const c = now.cuts[i], tail = i === now.cuts.length - 1 ? now.end - (now.stop ?? now.end) : 0; return Math.round((c.frames - tail) / FPS * 100) / 100 }
const LEAST = BEAT / FPS
/** 보고 있는 길이 그대로 굳힌 컷들. 안 나오던 컷은 keep 까지만 남긴다 */
function frozen(b: ReelBlock, now: BlockTime, keep = 0): ReelShot[] {
  if (b.hold) return b.shots
  return b.shots.map((s, i) => (now.cuts[i] ? { ...s, seconds: shown(now, i) } : s)).slice(0, Math.max(now.cuts.length, keep + 1))
}
/** 보고 있는 길이 그대로 굳힌 뒤 한 컷만 바꾼다 */
export function setSeconds(p: ReelPlan, n: number, shot: number, seconds: number, now: BlockTime): ReelPlan {
  return setBlock(p, n, { shots: frozen(p.blocks[n], now, shot).map((s, i) => (i === shot ? { ...s, seconds: Math.round(clip(seconds, LEAST, 8) * 100) / 100 } : s)), hold: true })
}
/** 두 컷 사이를 끈다: 한쪽이 길어진 만큼 다른 쪽이 짧아져 장면의 길이는 그대로. 한 영상을 나눈 자리면 끊긴 곳이 함께 옮겨간다 */
export function rollCut(p: ReelPlan, n: number, i: number, by: number, now: BlockTime): ReelPlan {
  const a = now.cuts[i], c = now.cuts[i + 1]
  if (!a || !c) return p
  const x = shown(now, i), y = shown(now, i + 1), d = clip(by, Math.min(0, LEAST - x), Math.max(0, y - LEAST)), cent = (v: number) => Math.round(v * 100) / 100
  const joined = a.shot.clip === c.shot.clip && Math.abs(a.start + a.frames / FPS * a.speed - c.start) < 0.12
  return setBlock(p, n, { hold: true, shots: frozen(p.blocks[n], now).map((s, j) => (j === i ? { ...s, seconds: cent(x + d) } : j === i + 1 ? { ...s, seconds: cent(y - d), ...(joined ? { start: cent(Math.max(0, c.start + d * c.speed)) } : {}) } : s)) })
}
/** 재생 위치에서 이 컷을 둘로 나눌 수 있는가 (양쪽 모두 0.5초보다 길어야) */
export const canSplit = (b: ReelBlock, now: BlockTime, shot: number, frame: number) => { const c = now.cuts[shot]; return !!c && b.shots.length < MAX_SHOTS && frame - c.at >= BEAT && shown(now, shot) * FPS - (frame - c.at) >= BEAT }
export function splitShot(p: ReelPlan, n: number, shot: number, frame: number, now: BlockTime): ReelPlan {
  const b = p.blocks[n], c = now.cuts[shot]
  if (!canSplit(b, now, shot, frame)) return p
  const first = (frame - c.at) / FPS, cent = (v: number) => Math.round(v * 100) / 100, shots = [...frozen(b, now, shot)], one = shots[shot]
  shots.splice(shot, 1, { ...one, start: cent(c.start), seconds: cent(first) }, { ...one, seconds: cent(shown(now, shot) - first), sound: undefined })
  const next = setBlock(p, n, { shots, hold: true, ...(b.point && b.point.shot > shot ? { point: { ...b.point, shot: b.point.shot + 1 } } : {}) })
  // 뒤쪽은 앞쪽이 실제로 끝나는 화면에서 이어진다 (길이가 굳으면 느리게 틀던 속도가 달라질 수 있어 다시 잰다)
  const head = timeline(next).blocks[n].cuts[shot]
  return setShot(next, n, shot + 1, { start: cent(head.start + head.frames / FPS * head.speed) })
}
export function copyShot(p: ReelPlan, n: number, shot: number): ReelPlan {
  const b = p.blocks[n]
  if (b.shots.length >= MAX_SHOTS) return p
  return setBlock(p, n, { shots: [...b.shots.slice(0, shot + 1), { ...b.shots[shot], sound: undefined }, ...b.shots.slice(shot + 1)], ...(b.point && b.point.shot > shot ? { point: { ...b.point, shot: b.point.shot + 1 } } : {}) })
}
export const setShot = (p: ReelPlan, n: number, shot: number, part: Partial<ReelShot>) => setBlock(p, n, { shots: p.blocks[n].shots.map((s, i) => (i === shot ? { ...s, ...part } : s)) })
/** 컷의 순서를 바꾸거나 빼도 포인터는 가리키던 컷을 따라간다. 그 컷이 빠지면 자리도 지운다 */
function reshot(b: ReelBlock, order: number[]): Partial<ReelBlock> {
  const at = b.point ? order.indexOf(b.point.shot) : -1
  return { shots: order.map(i => b.shots[i]), point: at < 0 ? undefined : { ...b.point!, shot: at } }
}
export function moveShot(p: ReelPlan, n: number, from: number, to: number): ReelPlan {
  const order = p.blocks[n].shots.map((_, i) => i)
  if (to < 0 || to >= order.length) return p
  order.splice(to, 0, ...order.splice(from, 1))
  return setBlock(p, n, reshot(p.blocks[n], order))
}
export const dropShot = (p: ReelPlan, n: number, shot: number) => (p.blocks[n].shots.length < 2 ? p : setBlock(p, n, reshot(p.blocks[n], p.blocks[n].shots.map((_, i) => i).filter(i => i !== shot))))
export const addShot = (p: ReelPlan, n: number, clipNo: number) => (p.blocks[n].shots.length >= MAX_SHOTS ? p : setBlock(p, n, { shots: [...p.blocks[n].shots, newShot(clipNo)] }))
/** 멘트가 짧아 빠지는 컷이 있으면, 보이던 길이는 그대로 두고 빠지던 컷을 1초씩 붙여 모두 나오게 */
export function showAll(p: ReelPlan, n: number): ReelPlan {
  const b = p.blocks[n], now = timeline(p).blocks[n]
  if (now.cuts.length >= b.shots.length) return p
  return setBlock(p, n, { hold: true, shots: b.shots.map((s, i) => ({ ...s, seconds: now.cuts[i] ? shown(now, i) : 1 })) })
}
/** 새로 넣는 컷은 얼굴이 보일 수 있으니 흐리게부터 */
export const newShot = (clipNo: number): ReelShot => ({ clip: clipNo, start: 0.3, seconds: 2, people: true })
export function canMove(p: ReelPlan, n: number, by: number) { return p.blocks[n]?.role === 'space' && p.blocks[n + by]?.role === 'space' }
export function moveBlock(p: ReelPlan, n: number, by: number): ReelPlan {
  if (!canMove(p, n, by)) return p
  const blocks = [...p.blocks]; blocks.splice(n + by, 0, ...blocks.splice(n, 1))
  return { ...p, blocks }
}
export const canDrop = (p: ReelPlan, n: number) => p.blocks[n]?.role === 'space' && p.blocks.filter(b => b.role === 'space').length > 1
export const dropBlock = (p: ReelPlan, n: number) => (canDrop(p, n) ? { ...p, blocks: p.blocks.filter((_, i) => i !== n) } : p)
/** 마지막 멘트 앞에 아이템 장면을 넣는다. 새 자리의 번호를 함께 */
export function addBlock(p: ReelPlan, clipNo: number): { plan: ReelPlan; at: number } {
  const at = p.blocks.length - 1
  return { at, plan: { ...p, blocks: [...p.blocks.slice(0, at), { role: 'space', label: '', say: '', facts: [], shots: [newShot(clipNo)] }, ...p.blocks.slice(at)] } }
}

/** 옮기지 않은 것의 자리 */
export const homeSpot = (p: ReelPlan, id: ItemId): { x: number; y: number } => ({ logo: p.series ? SLOGO : isTwo(p) ? MARK2 : LOGO, note: isTwo(p) ? NAME : NOTE, sub: p.series ? SSUB : isTwo(p) ? SUB2 : SUB, here: SHERE } as Partial<Record<ItemId, { x: number; y: number }>>)[id] ?? { x: 0, y: 0 }
export type ItemId = 'logo' | 'note' | 'sub' | 'point' | 'here' | `text${number}`
/** 이 글의 자리가 적힌 장면. 브랜드 소개에는 시작 멘트의 제목이 이어지므로 시작 멘트에 적는다 */
export const noteHome = (p: ReelPlan, n: number) => (!isTwo(p) && n === 1 && p.blocks[1].role === 'brand' ? 0 : n)
export function spotOf(p: ReelPlan, n: number, id: ItemId): Spot {
  if (id === 'logo') return p.look?.logo ?? {}
  if (id === 'note') return p.blocks[noteHome(p, n)].put?.note ?? p.look?.note ?? {}
  if (id === 'sub') return p.blocks[n].put?.sub ?? p.look?.sub ?? {}
  if (id === 'point') { const q = p.blocks[n].point; return q ? { x: q.x * W, y: q.y * H } : {} }
  if (id === 'here') return p.blocks[n].here ?? {}
  return p.blocks[n].texts?.[Number(id.slice(4))] ?? {}
}
export function setSpot(p: ReelPlan, n: number, id: ItemId, part: Spot): ReelPlan {
  const next = { ...spotOf(p, n, id), ...part }
  if (next.x != null) next.x = Math.round(next.x)
  if (next.y != null) next.y = Math.round(next.y)
  if (id === 'logo') return { ...p, look: { ...p.look, logo: next } }
  if (id === 'point') { const b = p.blocks[n]; return b.point ? setBlock(p, n, { point: { ...b.point, x: clip(next.x! / W, 0.03, 0.97), y: clip(next.y! / H, 0.05, 0.93), hand: true } }) : p }
  if (id === 'here') return setBlock(p, n, { here: { ...p.blocks[n].here, ...next } })
  if (id === 'note' || id === 'sub') { const at = id === 'note' ? noteHome(p, n) : n; return setBlock(p, at, { put: { ...p.blocks[at].put, [id]: next } }) }
  return setBlock(p, n, { texts: p.blocks[n].texts!.map((t, i) => (i === Number(id.slice(4)) ? { ...t, ...next } : t)) })
}
/** 이 장면의 자리를 모든 장면에 */
export function spreadSpot(p: ReelPlan, n: number, id: 'note' | 'sub'): ReelPlan {
  return { ...p, look: { ...p.look, [id]: spotOf(p, n, id) }, blocks: p.blocks.map(b => ({ ...b, put: without(b.put, id) })) }
}
export function resetSpot(p: ReelPlan, n: number, id: 'logo' | 'note' | 'sub'): ReelPlan {
  if (id === 'logo') return { ...p, look: without(p.look, 'logo') }
  const at = id === 'note' ? noteHome(p, n) : n
  // 모든 장면에 적은 자리가 있으면 그것도 덮어 늘 쓰는 자리로
  return setBlock(p, at, { put: p.look?.[id] ? { ...p.blocks[at].put, [id]: {} } : without(p.blocks[at].put, id) })
}
function without<T extends object, K extends keyof T>(o: T | undefined, key: K): T | undefined {
  if (!o) return undefined
  const next = { ...o }; delete next[key]
  return Object.keys(next).length ? next : undefined
}

export const CARDS: { key: ReelCard['kind']; name: string }[] = [{ key: 'number', name: '큰 숫자' }, { key: 'news', name: '기사 제목' }, { key: 'why', name: '왜?' }, { key: 'turn', name: '바뀐 것 (앞 → 뒤)' }, { key: 'steps', name: '원리 · 순서' }, { key: 'when', name: '달력' }]
export const newCard = (kind: ReelCard['kind']): ReelCard => (kind === 'number' ? { kind, value: '' } : kind === 'news' ? { kind, press: '', head: '' } : kind === 'turn' ? { kind, from: '', to: '' } : kind === 'steps' ? { kind, steps: [{ label: '' }, { label: '' }, { label: '' }] } : kind === 'when' ? { kind, until: '' } : { kind })
export function cardProblem(c: ReelCard): string | null {
  if (c.kind === 'number' && !c.value.trim()) return '숫자를 적어 주세요.'
  if (c.kind === 'news' && (!c.press.trim() || !c.head.trim())) return '기사의 매체와 제목을 적어 주세요.'
  if (c.kind === 'turn' && (!c.from.trim() || !c.to.trim())) return '앞과 뒤를 모두 적어 주세요.'
  if (c.kind === 'steps' && c.steps.some(s => !s.label.trim() || isGuide(s.label))) return '단계마다 이름을 적어 주세요.'
  if (c.kind === 'when' && !/^\d{4}-\d\d-\d\d$/.test(c.until)) return '끝나는 날을 골라 주세요.'
  return null
}
export function planProblem(p: ReelPlan): { block: number; text: string } | null {
  if (!p.title.trim()) return { block: 0, text: '제목을 적어 주세요.' }
  for (const [i, b] of p.blocks.entries()) {
    if (!b.say.trim()) return { block: i, text: `${i + 1}번 장면의 멘트를 적어 주세요.` }
    if (b.say.length > 90) return { block: i, text: `${i + 1}번 장면의 멘트가 90자를 넘습니다.` }
    if (isGuide(b.say) || isGuide(b.read)) return { block: i, text: `${i + 1}번 장면의 멘트를 적어 주세요.` }
  }
  if (!p.cover.name.trim()) return { block: -1, text: isTwo(p) ? '커버의 첫 줄을 적어 주세요.' : '표지에 적을 이름을 적어 주세요.' }
  if (isTwo(p)) {
    const n = p.blocks.findIndex(b => b.card && cardProblem(b.card))
    if (n >= 0) return { block: n, text: `${n + 1}번 장면: ${cardProblem(p.blocks[n].card!)}` }
    if (timeline(p).total > LIMIT) return { block: p.blocks.length - 1, text: '59초를 넘습니다. 멘트를 줄이거나 장면을 하나 빼 주세요.' }
  }
  return null
}
/** 새로 녹음할 멘트 수 */
export const toRecord = (p: ReelPlan) => p.blocks.filter(b => !fresh(b)).length
export const clock = (frames: number) => { const s = Math.max(0, frames / FPS); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` }
/** 컷이 쓰는 촬영 영상의 길이(초). 편집용 영상이 없으면 모름 */
export const clipSeconds = (p: ReelPlan, clipNo: number) => p.proxy?.clips[clipNo - 1]?.seconds ?? 0
/** 편집용 영상(모든 촬영 영상을 이어 붙인 것)에서의 자리 */
export const filmAt = (p: ReelPlan, clipNo: number, start: number) => (p.proxy?.clips[clipNo - 1]?.at ?? 0) + start

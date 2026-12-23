// 릴스 지시서를 다듬는 규칙 (파일 · 네트워크를 쓰지 않는 함수만 · 시험 tests/video-reel.test.ts)
//  지시서: { place, title, cover: { name, tags, lines, photo }, outro, blocks: [{ role, label, say, read, facts, shots: [{ clip(1부터), start, seconds, people }] }] }
//  순서는 늘 같다 (2026-12-23 대표 지시): 시작 멘트(open) → 브랜드 소개(brand) → 공간 소개(space …) → 마지막 멘트(close) → 노란 끝 화면
//  시작은 늘 HELLO, 끝은 늘 BYE (2026-12-23 대표 '오프닝 멘트를 더위클리 왓츠 아이템으로 · 마감 멘트는 팔로우 요청 · 다음에는 어디를 갈까')
//  멘트는 처음부터 끝까지 존댓말 (2026-12-23 대표 '멘트를 존댓말로')
//  표지(cover)는 '왓츠 아이템' 한 가지 모양 (reel/cover.py)

/** 한 번에 살펴볼 클립 수 */
export const LOOK_CLIPS = 40
/** 받지 못한 파일이 이보다 많으면(비율) 만들지 않고 알린다 */
export const MISSING_LIMIT = 0.5

export const HELLO = '더위클리 왓츠 아이템!'
export const BYE = '팔로우하시고 다음 팝업도 같이 봐요. 더위클리 왓츠 아이템, 다음에는 어디를 갈까요?'

const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d)

/** 많으면 앞뒤로 고르게 뽑는다 */
export function spread(list, max = LOOK_CLIPS) {
  return list.length <= max ? list : Array.from({ length: max }, (_, i) => list[Math.floor(i * list.length / max)])
}

function cleanShots(raw, clips, used) {
  const out = []
  for (const s of Array.isArray(raw) ? raw : []) {
    const clip = clips[num(s?.clip, 0) - 1]
    if (!clip) continue
    const seconds = Math.max(0.8, Math.min(5, num(s.seconds, 1.8), clip.duration))
    const start = Math.max(0, Math.min(num(s.start, 0), clip.duration - seconds))
    const key = `${s.clip}:${Math.floor(start)}`
    if (used.has(key)) continue
    used.add(key)
    out.push({ clip: Number(s.clip), start: Number(start.toFixed(2)), seconds: Number(seconds.toFixed(2)), people: s.people !== false })
    if (out.length >= 5) break
  }
  return out
}

const ORDER = { open: 0, brand: 1, space: 2, close: 3 }

/** '왓츠 아이템' 표지에 들어갈 것. 사진을 고르지 않았으면 첫 컷에서 뽑는다 */
function cleanCover(raw, title, clips, first) {
  const list = (v, n, size) => (Array.isArray(v) ? v : []).map(x => line(x, size)).filter(Boolean).slice(0, n)
  const photo = cleanShots([raw?.photo], clips, new Set())[0] ?? first
  return { name: line(raw?.name, 14) || line(title, 14), tags: list(raw?.tags, 6, 10), lines: list(raw?.lines, 3, 30), photo: { clip: photo.clip, start: photo.start, people: photo.people } }
}

export function cleanFacts(raw) {
  return (Array.isArray(raw) ? raw : []).map(r => [line(r?.[0], 3), line(r?.[1], 26)]).filter(([k, v]) => k && v).slice(0, 3)
}

const DIGIT = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], UNIT = ['', '십', '백', '천']
const TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'], ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
function sino(n) {
  if (n === 0) return '영'
  if (n >= 10000) return `${n < 20000 ? '' : sino(Math.floor(n / 10000))}만${n % 10000 ? ` ${sino(n % 10000)}` : ''}`
  return String(n).split('').map((d, i, a) => { const u = a.length - 1 - i; return d === '0' ? '' : (d === '1' && u ? '' : DIGIT[d]) + UNIT[u] }).join('')
}
/** 사람이 고친 멘트를 소리 나는 대로: 숫자만 바꾼다 (영어는 목소리 도구가 읽는 대로) */
export function readAloud(say) {
  return say.replace(/(\d),(?=\d{3})/g, '$1').replace(/(\d+)(\s*)(개|명|시|살|곳|가지|벌|잔)?/g, (_, d, gap, unit) => {
    const n = Number(d)
    if (n > 99999999) return d + gap + (unit ?? '')
    if (unit && n > 0 && n < 100) return `${n === 20 ? '스무' : TENS[Math.floor(n / 10)] + ONES[n % 10]} ${unit}`
    return sino(n) + gap + (unit ?? '')
  }).replace(/육월/g, '유월').replace(/십월/g, '시월')
}

/** 사람이 확인한 지시서를 다시 쓸 때: 그사이 폴더가 바뀌었을 수 있으니 파일 이름으로 클립 번호를 다시 맞춘다. 못 맞추면 null */
export function rematch(plan, clips, name) {
  const at = (plan.clips ?? []).map(n => clips.findIndex(c => name(c.file) === n) + 1)
  const move = shots => (shots ?? []).map(s => ({ ...s, clip: at[s.clip - 1] })).filter(s => s.clip > 0)
  const blocks = (plan.blocks ?? []).map(b => ({ ...b, read: line(b.read, 160) || readAloud(b.say ?? ''), shots: move(b.shots) }))
  if (!blocks.length || blocks.some(b => !b.shots.length)) return null
  const { clip, start, people } = move([plan.cover?.photo ?? {}])[0] ?? blocks[0].shots[0]
  return { ...plan, blocks, cover: { ...plan.cover, photo: { clip, start, people } } }
}

/** 시작 · 마지막 멘트의 정해진 말을 붙인다 (AI 가 이미 적었으면 겹치지 않게) */
export function bookend(role, say, limit) {
  if (role === 'open') return `${HELLO} ${line(say.replace(/^(더위클리\s*)?왓츠\s*아이템\s*[!.,]?\s*/, ''), limit - HELLO.length - 1)}`.trim()
  if (role === 'close') {
    const body = say.replace(/\s*팔로우하(고|시고)[^]*$|\s*(더위클리\s*)?왓츠\s*아이템[^]*$/, '')
    return `${line(body, limit - BYE.length - 1)} ${BYE}`.trim()
  }
  return say
}

/** AI 가 준 지시서를 확인한다. 쓸 수 없으면 null (그때는 ruleReel) */
export function cleanReel(raw, clips) {
  const used = new Set(), blocks = []
  for (const b of Array.isArray(raw?.blocks) ? raw.blocks : []) {
    const say = bookend(b?.role, line(b?.say, 90), 90), shots = cleanShots(b?.shots, clips, used)
    if (!say || !shots.length) continue
    if (!(b.role in ORDER)) return null
    blocks.push({ role: b.role, label: line(b.label, b.role === 'brand' ? 18 : 14), say, read: line(b.read, 160) ? bookend(b.role, line(b.read, 160), 160) : readAloud(say), facts: b.role === 'close' ? cleanFacts(b.facts) : [], shots })
    if (blocks.length >= 12) break
  }
  const title = line(raw?.title, 18)
  // 순서가 섞여 와도 정해진 순서로. 네 가지가 다 있어야 한다
  blocks.sort((a, b) => ORDER[a.role] - ORDER[b.role])
  const count = role => blocks.filter(b => b.role === role).length
  if (!title || count('open') !== 1 || count('brand') !== 1 || !count('space') || count('close') !== 1) return null
  for (const b of blocks) {
    if (b.role === 'open' || b.role === 'close') b.label = ''
    else if (!b.label) return null
  }
  return { by: 'claude', place: line(raw.place, 24) || '팝업 아이템', title, note: line(raw.note, 300), voice: raw.voice !== false, music: raw.music !== false, cover: cleanCover(raw.cover, title, clips, blocks[0].shots[0]), outro: true, blocks }
}

/** AI 를 못 쓸 때: 말 없이 클립을 고르게 이어 붙인다 (제목만) */
export function ruleReel(clips, target, title) {
  const count = Math.max(4, Math.round((target - 3) / 1.6)), shots = []
  for (let i = 0; i < count; i++) {
    const at = i % clips.length, lap = Math.floor(i / clips.length), clip = clips[at]
    const seconds = Math.min(i < 3 ? 1.2 : i % 2 ? 1.5 : 2, clip.duration)
    const middle = clip.duration * (lap % 2 ? 0.25 : 0.5) + lap * 0.4
    shots.push({ clip: at + 1, start: Number(Math.max(0, Math.min(clip.duration - seconds, middle - seconds / 2)).toFixed(2)), seconds: Number(seconds.toFixed(2)), people: true })
  }
  const blocks = []
  for (let i = 0; i < shots.length; i += 4) {
    const part = shots.slice(i, i + 4)
    blocks.push({ role: 'space', label: '', say: '', read: '', facts: [], seconds: Number(part.reduce((a, s) => a + s.seconds, 0).toFixed(2)), shots: part })
  }
  const name = line(title, 18) || '팝업'
  return { by: 'rule', place: '팝업 아이템', title: name, note: '', voice: false, music: true, cover: cleanCover(null, name, clips, shots[0]), outro: true, blocks }
}

/** 녹음할 글 (멘트 순서 그대로) */
export const readLines = plan => plan.blocks.map(b => b.read)

/** 파이썬 편집기에 넘길 모양 (클립 번호를 0부터로) */
export function toRender(plan, clips, voices) {
  return {
    place: plan.place, title: plan.title, clips: clips.map(c => c.file), music: plan.music,
    voice: plan.blocks.map((_, i) => voices?.[i] ?? null), voice_ready: false, outro: !!plan.outro,
    blocks: plan.blocks.map(b => ({ ...b, shots: b.shots.map(s => ({ ...s, clip: s.clip - 1 })) })),
  }
}

/** 표지 그리기에 넘길 모양 */
export function toCover(plan, clips) {
  const { name, tags, lines, photo } = plan.cover
  return { name, tags, lines, people: photo.people, photo: { clip: clips[photo.clip - 1].file, at: photo.start } }
}

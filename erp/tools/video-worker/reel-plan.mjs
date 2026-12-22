// 릴스 지시서를 다듬는 규칙 (파일 · 네트워크를 쓰지 않는 함수만 · 시험 tests/video-reel.test.ts)
//  지시서: { place, title, blocks: [{ label, say, read, shots: [{ clip(1부터), start, seconds, people }] }] }  첫 블록은 여는 말, 마지막은 닫는 말

/** 한 번에 살펴볼 클립 수 */
export const LOOK_CLIPS = 40
/** 받지 못한 파일이 이보다 많으면(비율) 만들지 않고 알린다 */
export const MISSING_LIMIT = 0.5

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

/** AI 가 준 지시서를 확인한다. 쓸 수 없으면 null (그때는 ruleReel) */
export function cleanReel(raw, clips) {
  const used = new Set(), blocks = []
  for (const b of Array.isArray(raw?.blocks) ? raw.blocks : []) {
    const say = line(b?.say, 90), shots = cleanShots(b?.shots, clips, used)
    if (!say || !shots.length) continue
    blocks.push({ label: line(b.label, 14), say, read: line(b.read, 120) || say, shots })
    if (blocks.length >= 10) break
  }
  const title = line(raw?.title, 18)
  if (!title || blocks.length < 3) return null
  for (const [i, b] of blocks.entries()) {
    if (i === 0 || i === blocks.length - 1) b.label = ''
    else if (!b.label) return null
  }
  return { by: 'claude', place: line(raw.place, 24) || '팝업 아이템', title, note: line(raw.note, 300), voice: raw.voice !== false, music: raw.music !== false, blocks }
}

/** AI 를 못 쓸 때: 말 없이 클립을 고르게 이어 붙인다 (제목만) */
export function ruleReel(clips, target, title) {
  const count = Math.max(4, Math.round(target / 1.9)), shots = []
  for (let i = 0; i < count; i++) {
    const at = i % clips.length, lap = Math.floor(i / clips.length), clip = clips[at]
    const seconds = Math.min(i < 3 ? 1.2 : i % 2 ? 1.8 : 2.4, clip.duration)
    const middle = clip.duration * (lap % 2 ? 0.25 : 0.5) + lap * 0.4
    shots.push({ clip: at + 1, start: Number(Math.max(0, Math.min(clip.duration - seconds, middle - seconds / 2)).toFixed(2)), seconds: Number(seconds.toFixed(2)), people: true })
  }
  const blocks = []
  for (let i = 0; i < shots.length; i += 4) {
    const part = shots.slice(i, i + 4)
    blocks.push({ label: '', say: '', read: '', seconds: Number(part.reduce((a, s) => a + s.seconds, 0).toFixed(2)), shots: part })
  }
  return { by: 'rule', place: '팝업 아이템', title: line(title, 18) || '팝업', note: '', voice: false, music: true, blocks }
}

/** 파이썬 편집기에 넘길 모양 (클립 번호를 0부터로) */
export function toRender(plan, clips, voices) {
  return {
    place: plan.place, title: plan.title, clips: clips.map(c => c.file), music: plan.music,
    voice: plan.blocks.map((_, i) => voices?.[i] ?? null), voice_ready: true,
    blocks: plan.blocks.map(b => ({ ...b, shots: b.shots.map(s => ({ ...s, clip: s.clip - 1 })) })),
  }
}

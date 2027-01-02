// 릴스 지시서를 다듬는 규칙 (읽는 파일은 그림 이름표 reel/icons.json 뿐 · 시험 tests/video-reel.test.ts)
//  지시서: { place, title, cover: { name, tags, lines, photo }, outro, blocks: [{ role, label, say, read, facts, shots: [{ clip(1부터), start, seconds, people }] }] }
//  순서는 늘 같다 (2026-12-23 대표 지시): 시작 멘트(open) → 팝업 소개(brand) → 공간 · 아이템 소개(space …) → 마지막 멘트(close) → 노란 끝 화면
//  시작은 늘 HELLO, 끝은 늘 BYE (2026-12-23 대표 '오프닝 멘트를 더위클리 왓츠 아이템으로 · 마감 멘트는 팔로우 요청 · 다음에는 어디를 갈까')
//  멘트는 처음부터 끝까지 존댓말 (2026-12-23 대표 '멘트를 존댓말로')
//  표지(cover)는 '왓츠 아이템' 한 가지 모양 (reel/cover.py)
//  위는 예전 모양(form 이 없는 것)의 규칙이다. 2026-12-24 대표 '2안만 사용해' 부터 새 릴스는 모두 form 'two' — 질문으로 열고, 정해진 인사 · 포인터가 없고, 59초 안 (맨 아래 cleanTwo · reel/two.py)
//  blocks[].top: 그 장면의 위쪽 제목 두 줄 (2026-12-25 대표 '고정하지말고 카피문구를 다양하게'). 없으면 첫 제목(title · place)이 이어진다
//  bar: 위쪽 제목의 바탕 'light'(흰 · 노란 바탕에 검은 글씨 · 색은 two.py BARS 와 reelTwo.ts LIGHT). 없는 예전 지시서는 검정 바탕 그대로 (2026-12-25 대표 '검정바탕말고 다른 방법을 사용해')
//  hook: 첫 3초 규칙으로 쓴 지시서 (2026-12-25 · 서버 reel.ts HOOK_SWAPS). 첫 컷이 2.5초이고 첫 답 뒤에 로고가 나오며 큰 물음표가 없다. 없는 지시서는 예전 그대로
//  corner: 로고만 나오는 화면(40프레임) 없이 로고를 장면 위에 작게만 둔다 (2027-01-02 대표가 카드에서 고름). cleanTwo 가 새 지시서에 늘 붙이고, 없는 지시서는 예전 그대로
//  series: 'curation' · 'route' · 'tips' · 'spot' 이면 확정한 시리즈 모양 (2026-12-26 대표 '전체 확정' · reel/series.py). 없는 지시서는 예전 그대로. blocks[].here 노란 '여기 서세요' 자리 · card steps 는 한 단계씩도 되고 from 이 첫 번호
//  form 'two' 의 덧붙는 칸: blocks[].about 이름 옆 설명 · source 출처 · card 움직이는 그림 / cover.style · more · covers 고를 수 있는 커버들 (reel/hooks.py)

import { readFileSync } from 'node:fs'

/** 서버가 열쇠를 거절한 답인지 (폐기했거나 틀린 열쇠 · DB 오류 28000) */
export const keyRejected = (status, text) => status === 403 && /"code"\s*:\s*"28000"/.test(text)
/** 다음 확인까지 기다리는 시간. 열쇠를 거절당하면 다시 해도 같으니 한 시간 (2026-12-30 폐기한 열쇠로 1분마다 부르던 맥북) */
export const waitAfter = error => (error?.key ? 60 * 60e3 : 15e3)

/** 한 번에 살펴볼 클립 수 */
export const LOOK_CLIPS = 40
/** 받지 못한 파일이 이보다 많으면(비율) 만들지 않고 알린다 */
export const MISSING_LIMIT = 0.5

export const HELLO = '더위클리 왓츠 아이템!'
export const BYE = '팔로우하시고 다음 팝업도 같이 봐요! 더위클리 왓츠 아이템, 다음에는 어디를 갈까요?'

const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
/** 화면에 보이는 짧은 글: 길면 낱말 중간이 아니라 '·' 나 빈칸에서 줄인다 (2026-12-23 '홀리데이 위'에서 잘림). 빈칸 없는 긴 이름은 그대로 두고 그릴 때 글자를 줄인다 */
export function brief(v, n) {
  const text = line(v, 60)
  if (text.length <= n) return text
  const cut = (head, sep) => { const at = head.lastIndexOf(sep); return at > 1 ? head.slice(0, at) : '' }
  const head = text.slice(0, n + 1)
  return (cut(head, ' · ') || cut(head, ' ') || text.split(' ')[0]).replace(/[\s·,/(&-]+$/, '')
}
const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d)

/** 많으면 앞뒤로 고르게 뽑는다 */
export function spread(list, max = LOOK_CLIPS) {
  return list.length <= max ? list : Array.from({ length: max }, (_, i) => list[Math.floor(i * list.length / max)])
}

/** 촬영본을 찾는 뿌리: 설정에 적힌 것 + 2027년부터 해마다의 취재 자료와 영상 제작 폴더 (해가 바뀌어도 설정을 고치지 않게) */
export const yearRoots = (roots, year = new Date().getFullYear()) => [...new Set([...roots, ...Array.from({ length: Math.max(0, year - 2026) }, (_, i) => 2027 + i).flatMap(y => [`#WKLY_${y}/01. 취재 자료`, `#WKLY_${y}/03. 영상 제작`])].map(r => r.normalize('NFC')))]
/** 그 폴더가 있을 수 있는 자리: 내 드라이브 맨 위, 그다음 '#연도_보관' 안 (지난 해 묶음을 옮겨도 전에 적어 둔 주소가 그대로 열리게) */
export const spotsOf = rel => {
  const y = /^#[A-Z]+_(\d{4})(\/|$)/.exec(rel)?.[1]
  return [rel, ...(y ? [`#${y}_보관/${rel}`] : [])].flatMap(r => [r.normalize('NFC'), r.normalize('NFD')])
}

/** 한 릴스가 읽는 촬영 폴더. ROUTE 는 걷는 순서대로 여러 곳. 허락된 뿌리 밖이면 null */
export function jobFolders(job, roots) {
  const more = job.look?.series === 'route' && Array.isArray(job.look.folders) ? job.look.folders.map(String) : [], list = (more.length ? more : [job.source_folder]).map(f => f.normalize('NFC'))
  return list.length <= 6 && [...list, job.source_folder.normalize('NFC')].every(r => !r.includes('..') && roots.some(x => r === x || r.startsWith(x + '/'))) ? list : null
}
/** 여러 폴더에서 고르게 */
export const spreadEach = (lists, max = LOOK_CLIPS) => lists.flatMap(l => spread(l, Math.floor(max / lists.length)))
/** AI 와 화면에 보일 클립 이름. 폴더가 여럿이면 몇 번째로 들르는 어디인지 앞에 붙인다 */
export const clipTag = (n, folder, name) => `${n}번 ${folder.replace(/\/영상\/?$/, '').split('/').pop().trim().slice(0, 30)} · ${name}`.normalize('NFC')
/** 음식을 제공받은 릴스는 모든 장면의 자막 아래에 적는다 (공정위 표시: 처음부터 보여야 함) */
export const PAID = '음식을 제공받아 촬영했습니다'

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
  const list = (v, n, size) => (Array.isArray(v) ? v : []).map(x => brief(x, size)).filter(Boolean).slice(0, n)
  const photo = cleanShots([raw?.photo], clips, new Set())[0] ?? first
  return { name: brief(raw?.name, 14) || brief(title, 14), tags: list(raw?.tags, 6, 10), lines: list(raw?.lines, 3, 30), photo: { clip: photo.clip, start: photo.start, people: photo.people } }
}

export function cleanFacts(raw) {
  return (Array.isArray(raw) ? raw : []).map(r => [line(r?.[0], 3), brief(r?.[1], 26)]).filter(([k, v]) => k && v).slice(0, 3)
}

const DIGIT = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], UNIT = ['', '십', '백', '천']
const TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'], ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
function sino(n) {
  if (n === 0) return '영'
  if (n >= 10000) return `${n < 20000 ? '' : sino(Math.floor(n / 10000))}만${n % 10000 ? ` ${sino(n % 10000)}` : ''}`
  return String(n).split('').map((d, i, a) => { const u = a.length - 1 - i; return d === '0' ? '' : (d === '1' && u ? '' : DIGIT[d]) + UNIT[u] }).join('')
}
const LOUD = { mm: ' 밀리미터', cm: ' 센티미터', km: ' 킬로미터', kg: ' 킬로그램', m: ' 미터', '%': ' 퍼센트' }
/** 사람이 고친 멘트를 소리 나는 대로: 숫자만 바꾼다 (영어는 목소리 도구가 읽는 대로) */
export function readAloud(say) {
  return say.replace(/(\d),(?=\d{3})/g, '$1').replace(/(\d)\s*(mm|cm|km|kg|m|%)(?![a-z])/gi, (_, d, u) => d + LOUD[u.toLowerCase()]).replace(/(\d+)\.(\d+)/g, (_, a, b) => `${sino(Number(a))} 점 ${[...b].map(d => DIGIT[d] || '영').join(' ')}`).replace(/(\d+)(\s*)(개|명|시|살|곳|가지|벌|잔)?/g, (_, d, gap, unit) => {
    const n = Number(d)
    if (n > 99999999) return d + gap + (unit ?? '')
    if (unit && n > 0 && n < 100) return `${n === 20 ? '스무' : TENS[Math.floor(n / 10)] + ONES[n % 10]} ${unit}`
    return sino(n) + gap + (unit ?? '')
  }).replace(/육월/g, '유월').replace(/십월/g, '시월')
}

/** 사람이 확인한 지시서를 다시 쓸 때: 그사이 폴더가 바뀌었을 수 있으니 파일 이름으로 클립 번호를 다시 맞춘다. 못 맞추면 null */
export function rematch(plan, clips, name) {
  const at = (plan.clips ?? []).map(n => clips.findIndex(c => name(c.file) === n.normalize('NFC')) + 1)
  const move = shots => (shots ?? []).map(s => ({ ...s, clip: at[s.clip - 1] })).filter(s => s.clip > 0)
  const blocks = (plan.blocks ?? []).map(b => ({ ...b, read: line(b.read, 160) || readAloud(b.say ?? ''), shots: move(b.shots) }))
  if (!blocks.length || blocks.some(b => !b.shots.length)) return null
  const pick = p => { const m = move([p ?? {}])[0]; return m && drop({ clip: m.clip, start: m.start, people: m.people, clear: m.clear, ring: m.ring }) }
  const first = blocks[0].shots[0], recover = c => drop({ ...c, photo: pick(c?.photo) ?? { clip: first.clip, start: first.start, people: first.people }, more: c?.more?.map(pick).filter(Boolean) })
  // 편집 화면에 보일 작은 영상은 클립 순서가 그대로일 때만 다시 쓴다
  const proxy = plan.proxy?.clips?.length === clips.length && at.every((n, i) => n === i + 1) ? plan.proxy : undefined
  return drop({ ...plan, proxy, photos: proxy && plan.photos, blocks, cover: recover(plan.cover), covers: plan.covers?.map(recover) })
}

/** 편집 화면에서 끌 수 있는 효과음 · 컷이 바뀔 때 넣을 수 있는 소리 (reel/make.py cues) */
export const MUTES = ['logo', 'title', 'label', 'click', 'end']
export const HITS = ['label', 'move', 'click']
const within = (v, low, high, d) => Math.max(low, Math.min(high, num(v, d)))
const spot = v => (v && typeof v === 'object' ? { ...('x' in v ? { x: Math.round(within(v.x, 0, 1040, 58)) } : {}), ...('y' in v ? { y: Math.round(within(v.y, 40, 1800, 400)) } : {}), k: Number(within(v.k, 0.5, 2, 1).toFixed(2)), ...(v.off ? { off: true } : {}) } : undefined)
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))

/** 시리즈 릴스의 모양 이름 */
export const SERIES = ['curation', 'route', 'tips', 'spot']
const seriesOf = v => (SERIES.includes(v) ? v : undefined)
/** 볼 것 장면의 수를 늘 똑같이 두는 시리즈 (2026-12-27 대표 '구성은 항상 동일하게 만들어야해'). supabase/functions/video-worker/reel.ts 의 SPACES 와 같은 값 */
export const SPACES = { curation: 4, tips: 2 }
/** 노란 '여기 서세요' 자리. AI 는 화면 비율(0..1)로, 편집 화면은 1080×1920 자리로 적는다. 자리를 모르면 넣지 않는다 */
const cleanHere = v => {
  if (!v || typeof v !== 'object') return undefined
  const part = Number(v.x) > 0 && Number(v.x) <= 1 && Number(v.y) > 0 && Number(v.y) <= 1, at = spot(part ? { ...v, x: v.x * 1080, y: v.y * 1920 } : v)
  return at && 'x' in at && 'y' in at ? { ...at, ...(v.frame ? { frame: true } : {}) } : (v.k || v.frame) && !part ? { k: at.k, ...(v.frame ? { frame: true } : {}) } : undefined
}

/** 얼굴로 잘못 볼 수 있지만 방문객이 아닌 자리 [때, x1, y1, x2, y2] (1080×1920) */
const cleanClear = v => { const rows = (Array.isArray(v) ? v : []).filter(r => Array.isArray(r) && r.length === 5 && r.every(Number.isFinite)).slice(0, 60); return rows.length ? rows : undefined }

/** 릴스 전체의 글자 · 로고 자리와 끌 효과음. 고친 것이 없으면 빈 것 */
export function tidyLook(raw) {
  const mute = MUTES.filter(m => Array.isArray(raw?.mute) && raw.mute.includes(m))
  return drop({ logo: spot(raw?.logo), note: spot(raw?.note), sub: spot(raw?.sub), mute: mute.length ? mute : undefined, speed: within(raw?.speed, 1, 1.3, 1) > 1 ? within(raw.speed, 1, 1.3, 1) : undefined, music: raw?.music === 'arpent' ? 'arpent' : undefined })
}

/** 사람이 편집 화면에서 고친 지시서: 값이 넘치지 않게 다듬는다 (멘트 · 컷을 새로 고르지는 않음) */
export function tidy(plan, clips) {
  const blocks = (plan.blocks ?? []).slice(0, 14).map(b => {
    const shots = b.shots.slice(0, 8).map(s => {
      const length = clips[s.clip - 1].duration, seconds = Math.min(within(s.seconds, 0.5, 8, 2), length)
      return drop({ clip: s.clip, start: Number(within(s.start, 0, Math.max(0, length - seconds), 0).toFixed(2)), seconds: Number(seconds.toFixed(2)), people: s.people !== false, clear: s.focus == null ? cleanClear(s.clear) : undefined, focus: s.focus == null ? undefined : within(s.focus, 0, 1, 0.5), sound: HITS.includes(s.sound) ? s.sound : undefined })
    })
    const p = b.point, put = drop({ note: spot(b.put?.note), sub: spot(b.put?.sub) })
    const texts = (Array.isArray(b.texts) ? b.texts : []).map(t => ({ ...spot({ x: t?.x, y: t?.y, k: t?.k }), s: line(t?.s, 40) })).filter(t => t.s).slice(0, 3)
    return drop({
      top: b.role === 'open' ? undefined : cleanTop(b.top), about: brief(b.about, 18) || undefined, source: line(b.source, 40) || undefined, card: cleanCard(b.card, plan.series), here: plan.series ? cleanHere(b.here) : undefined,
      asked: b.asked === true ? true : undefined, role: b.role, label: brief(b.label, b.role === 'brand' ? 18 : 14), say: line(b.say, 90), read: line(b.read, 160) || readAloud(line(b.say, 90)), facts: b.role === 'close' ? cleanFacts(b.facts) : [], shots,
      take: within(b.take, 0, 99, 0) || undefined, hold: b.hold ? true : undefined, quiet: b.quiet ? true : undefined, nopoint: b.nopoint ? true : undefined,
      put: Object.keys(put).length ? put : undefined, texts: texts.length ? texts : undefined, heard: b.heard,
      point: p?.hand && shots[p.shot] ? { shot: p.shot, x: within(p.x, 0.03, 0.97, 0.5), y: within(p.y, 0.05, 0.93, 0.5), hand: true } : undefined,
    })
  })
  blocks.sort((a, b) => ORDER[a.role] - ORDER[b.role])
  const count = role => blocks.filter(b => b.role === role).length
  if (blocks.some(b => !b.say || !(b.role in ORDER)) || count('open') !== 1 || count('brand') !== 1 || !count('space') || count('close') !== 1) return null
  return { ...plan, title: brief(plan.title, 18), place: brief(plan.place, 32) || (plan.form === 'two' ? '' : '팝업 아이템'), look: tidyLook(plan.look), blocks }
}

/** 편집 화면용 작은 영상에 클립마다 담을 초. 모두 더해 limit 초 안에서 고르게, 쓰는 컷은 빠지지 않게 */
export function proxySeconds(clips, blocks, limit = 480) {
  const need = clips.map((_, i) => Math.max(0, ...(blocks ?? []).flatMap(b => b.shots.filter(s => s.clip === i + 1).map(s => s.start + s.seconds + 0.5))))
  let low = 0, high = Math.max(...clips.map(c => c.duration))
  if (clips.reduce((a, c) => a + c.duration, 0) > limit) {
    for (let n = 0; n < 30; n++) { const mid = (low + high) / 2; if (clips.reduce((a, c) => a + Math.min(c.duration, mid), 0) > limit) high = mid; else low = mid }
    high = low
  }
  return clips.map((c, i) => Number(Math.min(c.duration, Math.max(high, need[i])).toFixed(2)))
}

/** 같은 말을 다시 녹음하지 않게 녹음마다 붙이는 이름. take 를 올리면 새로 녹음한다 */
export const voiceKey = b => `${b.read}|${b.take ?? 0}`

/** 시작 · 마지막 멘트의 정해진 말을 붙인다 (AI 가 이미 적었으면 겹치지 않게) */
export function bookend(role, say, limit) {
  if (role === 'open') return `${HELLO} ${line(say.replace(/^(더위클리\s*)?왓츠\s*아이템\s*[!.,]?\s*/, ''), limit - HELLO.length - 1)}`.trim()
  if (role === 'close') {
    const body = say.replace(/\s*팔로우하(고|시고)[^]*$|\s*(더위클리\s*)?왓츠\s*아이템[^]*$/, '')
    return `${line(body, limit - BYE.length - 1)} ${BYE}`.trim()
  }
  return say
}

/** AI 가 준 지시서를 확인한다. 쓸 수 없으면 null (worker.mjs 가 한 번 더 묻고, 그래도 안 되면 실패로 알림) */
export function cleanReel(raw, clips) {
  const used = new Set(), blocks = []
  for (const b of Array.isArray(raw?.blocks) ? raw.blocks : []) {
    const say = bookend(b?.role, line(b?.say, 90), 90), shots = cleanShots(b?.shots, clips, used)
    if (!say || !shots.length) continue
    if (!(b.role in ORDER)) return null
    blocks.push({ role: b.role, label: brief(b.label, b.role === 'brand' ? 18 : 14), say, read: line(b.read, 160) ? bookend(b.role, line(b.read, 160), 160) : readAloud(say), facts: b.role === 'close' ? cleanFacts(b.facts) : [], shots })
    if (blocks.length >= 12) break
  }
  const title = brief(raw?.title, 18)
  // 순서가 섞여 와도 정해진 순서로. 네 가지가 다 있어야 한다
  blocks.sort((a, b) => ORDER[a.role] - ORDER[b.role])
  const count = role => blocks.filter(b => b.role === role).length
  if (!title || count('open') !== 1 || count('brand') !== 1 || !count('space') || count('close') !== 1) return null
  for (const b of blocks) {
    if (b.role === 'open' || b.role === 'close') b.label = ''
    else if (!b.label) return null
  }
  return { by: 'claude', place: brief(raw.place, 32) || '팝업 아이템', title, note: line(raw.note, 300), voice: raw.voice !== false, cover: cleanCover(raw.cover, title, clips, blocks[0].shots[0]), outro: true, blocks }
}

/** 녹음할 글 (멘트 순서 그대로) */
export const readLines = plan => plan.blocks.map(b => b.read)

/** 파이썬 편집기에 넘길 모양 (클립 번호를 0부터로). cover_frame: 맨 앞에 넣을 커버 그림 · keep: 사람이 고친 것이라 장면을 빼지 않음 */
export function toRender(plan, clips, voices, { cover_frame, keep } = {}) {
  return {
    place: plan.place, title: plan.title, look: plan.look ?? {}, clips: clips.map(c => c.file),
    voice: plan.blocks.map((_, i) => voices?.[i] ?? null), voice_ready: false, outro: !!plan.outro,
    ...(plan.form === 'two' ? { form: 'two', series: plan.series, hook: plan.hook, corner: plan.corner, bar: plan.bar, cover_frame, keep } : {}),
    blocks: plan.blocks.map(b => ({ ...b, shots: b.shots.map(s => ({ ...s, clip: s.clip - 1 })) })),
  }
}

/** 아직 자리를 정하지 않은 멘트가 있는지 (사람이 찍었거나 뺀 것은 묻지 않는다) */
export const wantsPoint = plan => plan.form !== 'two' && plan.blocks.some(b => (b.role === 'brand' || b.role === 'space') && !b.nopoint && !b.point?.hand)

/** 포인터로 누를 자리를 멘트에 붙인다. 사람이 찍은 자리(hand)와 뺀 것(nopoint)은 그대로 둔다. 앞서 붙어 있던 자리는 컷 길이가 달라졌을 수 있어 버린다. 붙인 수를 돌려준다
 *  answer: 서버가 준 [{ block, shot, x, y }] (화면 비율 0..1) · snaps: 물어본 화면 (reel.make --snaps) */
export function setPoints(plan, answer, snaps) {
  let count = 0
  plan.blocks.forEach((b, i) => {
    if (b.point?.hand) { count++; return }
    delete b.point
    if (b.nopoint) return
    const p = (Array.isArray(answer) ? answer : []).find(p => p?.block === i && snaps.some(s => s.block === i && s.shot === p.shot))
    if (!p || ![p.x, p.y].every(v => Number.isFinite(v) && v > 0 && v < 1)) return
    b.point = { shot: p.shot, x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)) }
    count++
  })
  return count
}

/** 표지 그리기에 넘길 모양 */
export function toCover(plan, clips) {
  const { name, tags, lines, photo, style, more } = plan.cover, still = p => drop({ clip: clips[p.clip - 1].file, at: p.start, people: p.people, clear: p.clear, ring: p.ring })
  if (SERIES.includes(style)) return drop({ style, name, tags, lines, here: plan.cover.here, ...(({ clip, at, ...rest }) => ({ ...rest, photo: { clip, at } }))(still(photo)) })
  if (plan.form === 'two' && style !== 'item') return { style: style ?? 'ask', name, tags, lines, photos: [photo, ...(style === 'grid' ? more ?? [] : [])].map(still) }
  return drop({ style: plan.form === 'two' ? 'item' : undefined, ring: plan.form === 'two' ? photo.ring : undefined, name, tags, lines, people: photo.people, clear: photo.clear, photo: { clip: clips[photo.clip - 1].file, at: photo.start } })
}

// ── 질문으로 여는 릴스 (form 'two' · 2026-12-24)

const ICONS = JSON.parse(readFileSync(new URL('./reel/icons.json', import.meta.url), 'utf8'))
const DAY = /^20\d\d-\d\d-\d\d$/
/** 움직이는 그림 하나를 다듬는다. 꼭 있어야 할 것이 없으면 undefined */
export function cleanCard(c, series) {
  const t = (v, n) => line(v, n) || undefined
  if (c?.kind === 'number' && t(c.value, 8)) return drop({ kind: 'number', value: t(c.value, 8), unit: t(c.unit, 5), name: t(c.name, 16) })
  if (c?.kind === 'news' && t(c.press, 14) && t(c.head, 90)) return drop({ kind: 'news', press: t(c.press, 14), date: t(c.date, 12), head: t(c.head, 90), mark: c.mark && line(c.head, 90).includes(line(c.mark, 60)) ? t(c.mark, 60) : undefined, url: /^https?:\/\//.test(c.url ?? '') ? String(c.url).slice(0, 400) : undefined })
  if (c?.kind === 'why') return { kind: 'why' }
  if (c?.kind === 'turn' && t(c.from, 8) && t(c.to, 8)) return { kind: 'turn', from: t(c.from, 8), to: t(c.to, 8) }
  if (c?.kind === 'steps') {
    const steps = (Array.isArray(c.steps) ? c.steps : []).slice(0, 3).map(s => drop({ label: t(s?.label, series === 'route' ? 14 : 8), icon: Object.hasOwn(ICONS, s?.icon ?? '') ? s.icon : undefined })).filter(s => s.label)
    // 시리즈 릴스는 장면마다 한 단계씩 보여도 된다
    const from = Math.round(num(c.from, 1))
    return steps.length > (series ? 0 : 1) ? drop({ kind: 'steps', steps, from: series && from > 1 && from < 10 ? from : undefined }) : undefined
  }
  if (c?.kind === 'when' && DAY.test(c.until ?? '')) return drop({ kind: 'when', open: DAY.test(c.open ?? '') ? c.open : undefined, until: c.until, hours: t(c.hours, 24), book: t(c.book, 16) })
  return undefined
}

/** 장면의 위쪽 제목 두 줄. 둘 다 비면 undefined */
export const cleanTop = v => { const rows = (Array.isArray(v) ? v : []).slice(0, 2).map(s => brief(s, 18)); return rows.some(Boolean) ? [rows[0] ?? '', rows[1] ?? ''] : undefined }

export const syllables = say => line(say, 200).replace(/[^0-9A-Za-z가-힣]/g, '').length
/** 59초에 들어가는 글자 수 (말하는 빠르기 6.2 · 로고와 쉬는 시간 4초) */
export const TWO_LIMIT = 340

/** 커버 여러 장: 모양마다 문구가 다르다. 문구나 사진이 모자란 모양은 뺀다. 첫 것이 기본 */
export function cleanCovers(raw, clips, first, title, series) {
  const photos = (Array.isArray(raw?.photos) ? raw.photos : []).slice(0, 4).map(p => cleanShots([p], clips, new Set())[0]).filter(Boolean).map(({ clip, start, people }) => ({ clip, start, people }))
  if (!photos.length) photos.push({ clip: first.clip, start: first.start, people: first.people })
  if (series) {
    // 시리즈 커버는 확정한 모양 하나: 이름 · 아래 상자 세 줄 · TIPS 할 일 셋 · SPOT 자리 이름과 서는 자리
    const c = raw?.series ?? {}, list = (v, n, size) => (Array.isArray(v) ? v : []).map(x => brief(x, size)).filter(Boolean).slice(0, n), lines = list(c.lines, 3, 26)
    const cover = drop({ style: series, name: brief(c.name, 14) || brief(title, 14), lines, tags: list(c.tags, { route: 5, tips: 3, spot: 1 }[series] ?? 0, series === 'route' ? 12 : 16), photo: photos[0], here: series === 'spot' ? cleanHere(c.here) : undefined })
    return { photos, covers: lines.length ? [cover] : [] }
  }
  const foot = brief(raw?.foot, 30), at = v => photos[num(v?.photo, 0)] ?? photos[0], out = []
  const add = (style, v, photo, tags = [], more) => {
    const [a, b] = Array.isArray(v?.lines) ? v.lines.map(l => line(l, 14)) : []
    if (a && b) out.push(drop({ style, name: a, lines: [b, foot], tags, photo, more }))
  }
  const badge = (Array.isArray(raw?.ask?.badge) ? raw.ask.badge : []).map(t => line(t, 8)).slice(0, 2), value = line(raw?.number?.value, 8)
  add('ask', raw?.ask, photos[0], badge[0] ? badge : [])
  if (value) add('number', raw.number, photos[0], [value, line(raw.number.unit, 5)].filter(Boolean))
  if (photos.length === 4) add('grid', raw?.grid, photos[0], [], photos.slice(1))
  add('lens', raw?.lens, at(raw?.lens))
  add('band', raw?.band, at(raw?.band))
  const item = cleanCover({ ...raw?.item, photo: undefined }, title, clips, photos[0])
  // 고르지 않으면 맨 앞의 What's · ROUTE (2026-12-24 대표 '이게 커버' → '첨부 이미지처럼 · 하단은 루트로'). 글은 브랜드명 · 슬로건 한 줄
  if (item.name) out.unshift({ style: 'item', ...item, tags: [], lines: item.lines.slice(0, 1), photo: photos[0] })
  return { photos, covers: out }
}

/** 커버 사진마다 찾은 물건의 자리를 붙인다. 돋보기는 물건을 모르면 뺀다 */
export function setRings(plan, photos, rings) {
  const key = p => `${p.clip}:${p.start}`, box = new Map((rings ?? []).flatMap(r => (photos[r.photo] ? [[key(photos[r.photo]), { x: r.x, y: r.y, w: r.w, h: r.h }]] : [])))
  const put = p => (box.has(key(p)) ? { ...p, ring: box.get(key(p)) } : p)
  plan.covers = plan.covers.filter(c => c.style !== 'lens' || box.has(key(c.photo))).map(c => drop({ ...c, photo: put(c.photo), more: c.more?.map(put) }))
  plan.cover = plan.covers[0]
}

/** 다시 확인할 장면: 컷마다 고른 순간의 앞뒤(아이템 4초 · 배경 3초), 커버 사진은 앞뒤 0.5초. item 이면 말하는 물건이 보이는지, 아니면 방문객 얼굴이 지나가는지 본다 */
export function shotViews(plan, clips) {
  const view = (at, s, mid, wide, name, item = false) => {
    const length = clips[s.clip - 1].duration, from = Math.max(0, Math.min(mid - wide / 2, length - wide))
    return { ...at, clip: s.clip, item, from: Number(from.toFixed(2)), to: Number(Math.min(length, from + wide).toFixed(2)), name: name.slice(0, 118) }
  }
  return [
    ...(plan.cover_photos ?? []).map((p, cover) => view({ cover }, p, p.start, 1, '배경: 커버 사진')),
    ...plan.blocks.flatMap((b, block) => b.card?.kind === 'when' ? [] : b.shots.map((s, shot) => {
      const item = b.role === 'space' && !!b.label && !b.card
      return view({ block, shot }, s, s.start + s.seconds / 2, item ? 8 : 6, item ? `아이템: ${b.label}${b.about ? ` (${b.about})` : ''} — ${b.say}` : `배경${b.card || !b.say ? '' : `: ${b.say}`}`, item)
    })),
  ].slice(0, 40)
}
/** 얼굴처럼 보이는 곳을 찾아 실제 방문객인지 한 번 더 물을 컷과 커버 사진 (faces.py). settle 에 조각의 자리(spots)와 실제 사람인 조각 번호(1부터)를 주면
    사람이 있을 때만 가리고, 사람이 아닌 조각의 자리(포스터 · 꽃 · 옷)는 가리지 않게 적는다. 더 가리게 됐으면 true */
export function faceShots(plan, clips) {
  const at = (s, seconds) => ({ clip: clips[s.clip - 1].file, start: s.start, seconds: Number(Math.max(0.1, Math.min(seconds, clips[s.clip - 1].duration - s.start - 0.1)).toFixed(2)) })
  const settle = twins => (spots, real) => {
    const more = real.length > 0 && !twins[0].people, person = real.flatMap(n => spots[n - 1] ?? [])
    // 실제 사람 가까이에 있는 조각은 그대로 가린다
    const close = (a, b) => Math.abs(a[0] - b[0]) < 0.7 && Math.abs(a[1] + a[3] - b[1] - b[3]) < 4 * (b[3] - b[1]) && Math.abs(a[2] + a[4] - b[2] - b[4]) < 4 * (b[4] - b[2])
    const clear = cleanClear(spots.flatMap((s, i) => (real.includes(i + 1) ? [] : s)).filter(s => !person.some(p => close(s, p))))
    for (const s of twins) { if (real.length) s.people = true; if (s.people && clear) s.clear = clear }
    return more
  }
  return [
    ...(plan.cover_photos ?? []).map(p => ({ ...at(p, 0.1), settle: settle([p, ...plan.covers.flatMap(c => [c.photo, ...(c.more ?? [])]).filter(q => q.clip === p.clip && q.start === p.start)]) })),
    ...plan.blocks.flatMap(b => b.card?.kind === 'when' ? [] : b.shots.map(s => ({ ...at(s, 4.5), settle: settle([s]) }))),
  ]
}

/** 물건이 보이는 때, 방문객 얼굴이 없는 때로 컷을 옮긴다. 얼굴을 피할 수 없으면 people 을 켜서 가린다.
    어느 장면에도 안 보이는 아이템은 뺀다(하나는 남긴다). 뺀 이름을 돌려준다 */
export function setSpans(plan, views, spans, clips) {
  // 장면 수가 정해진 시리즈는 빼지 않고 처음 고른 컷으로 두고, 이름만 돌려준다 (사람이 완성본에서 봄)
  const fixed = !!SPACES[plan.series], dim = new Set()
  // 처음에 '방문객이 보인다'고 한 컷은 다른 때로 옮겼을 때만 가림을 끈다
  const found = i => spans.find(s => s.view === i), hide = (s, old, start) => s.people === true || (old.people && Math.abs(start - old.start) < 1)
  views.forEach((v, i) => {
    const photo = v.cover == null ? null : plan.cover_photos[v.cover]
    if (!photo || !found(i)?.people) return
    for (const c of plan.covers) for (const p of [c.photo, ...(c.more ?? [])]) if (p.clip === photo.clip && p.start === photo.start) p.people = true
    photo.people = true
  })
  const blocks = plan.blocks.map((b, block) => {
    const mine = views.flatMap((v, i) => (v.block === block ? [i] : []))
    if (!mine.length) return b
    const shots = mine.flatMap(i => {
      const v = views[i], s = found(i), old = b.shots[v.shot], length = clips[old.clip - 1].duration
      if (!v.item) {
        const start = s ? Math.max(s.from, Math.min(old.start, s.to - 4), 0) : 0
        // 얼굴이 없는 때가 한 컷(3초 남짓)보다 짧으면 앞뒤의 얼굴까지 나오므로 가린다
        const few = s && s.to - s.from < 3 && v.to - v.from - (s.to - s.from) > 1.5
        return [s ? { ...old, start: Number(start.toFixed(2)), people: few || hide(s, old, start) } : old]
      }
      if (!s) { if (!fixed) return []; dim.add(b.label); return [old] }
      const start = Math.max(0, Math.min(s.from - 0.1, length - 0.8))
      return [{ ...old, start: Number(start.toFixed(2)), seconds: Number(Math.max(0.8, Math.min(5, s.to + 0.2 - start, length - start)).toFixed(2)), people: hide(s, old, start) }]
    })
    return shots.length ? { ...b, shots } : null
  })
  // 스치듯(1.2초 미만) 보이는 아이템은 다른 아이템이 둘 넘게 남으면 뺀다. 요청한 사람이 꼽은 것은 둔다
  const brief = b => !fixed && !b.asked && views.some(v => plan.blocks[v.block] === b && v.item) && views.every((v, i) => plan.blocks[v.block] !== b || !found(i) || found(i).to - found(i).from < 1.2)
  for (const [i, b] of plan.blocks.entries()) if (blocks[i] && brief(b) && blocks.filter((k, n) => k && views.some(v => v.block === n && v.item)).length > 2) blocks[i] = null
  // 짧게만 보이는 아이템은 2.4초로 넓힌다(0.6배로 늦춰 4초). 같은 파일의 이웃 아이템과는 0.4초를 띄운다
  const items = blocks.flatMap((b, i) => (b && views.some(v => v.block === i && v.item) ? b.shots : [])), seen = new Map(items.map(s => [s, s.seconds]))
  for (const s of items) {
    const end = s.start + s.seconds, near = items.filter(o => o !== s && o.clip === s.clip), short = 2.4 - s.seconds
    if (short <= 0) continue
    const before = Math.max(0, s.start - Math.max(0, ...near.filter(o => o.start < s.start).map(o => o.start + o.seconds + 0.4)))
    const after = Math.max(0, Math.min(clips[s.clip - 1].duration, ...near.filter(o => o.start >= s.start).map(o => o.start - 0.4)) - end)
    const left = Math.min(before, Math.max(short / 2, short - after)), right = Math.min(after, short - left)
    s.start = Number((s.start - left).toFixed(2)); s.seconds = Number((s.seconds + left + right).toFixed(2))
  }
  if (!blocks.some(b => b?.role === 'space')) { const keep = plan.blocks.findIndex(b => b.role === 'space'); if (keep >= 0) blocks[keep] = plan.blocks[keep] }
  const out = plan.blocks.filter((_, i) => !blocks[i]), clipsOf = list => new Set(list.flatMap(b => b.shots.map(s => s.clip))), left = blocks.filter(Boolean), stay = clipsOf(left), lost = clipsOf(out)
  // 뺀 아이템만 찍힌 사진의 커버도 뺀다 (맨 앞의 기본 커버는 둔다)
  if (out.length) plan.covers = plan.covers.filter((c, i) => !i || c.style === 'grid' || !lost.has(c.photo.clip) || stay.has(c.photo.clip))
  plan.blocks = left
  fillShort(plan, clips, seen)
  return fixed ? [...dim] : out.map(b => b.label)
}

/** 촬영본이 멘트보다 짧아 심하게 느려지거나 멈출 장면에, 이미 확인한 배경 컷을 이어 붙인다 (2026-12-24 시험 편: 2.2초 파일로 6초를 채움).
    아이템은 물건이 실제로 보이는 길이(seen)로 재고, 특징을 말하는 둘째 문장에 물건이 보이게 배경을 앞에 둔다 */
export function fillShort(plan, clips, seen = new Map()) {
  const isItem = b => b.role === 'space' && !!b.label && !b.card, length = s => clips[s.clip - 1].duration
  const spare = plan.blocks.flatMap((b, from) => (isItem(b) || b.card ? [] : b.shots.map(s => ({ s, from })))), used = new Map()
  // 이미 여러 번 나온 촬영본은 뒤로 미룬다 (같은 선반 영상이 세 번 나온 시험 편)
  for (const s of plan.blocks.flatMap(b => b.shots)) used.set(s.clip, (used.get(s.clip) ?? 0) + 1)
  plan.blocks.forEach((b, i) => {
    if (b.here) return // 서는 자리는 그 컷에서만 맞다
    const need = syllables(b.say) / 6.2, room = () => b.shots.reduce((a, s) => a + (isItem(b) ? (seen.get(s) ?? s.seconds) / 0.5 : length(s) / 0.6), 0)
    for (let n = 0; n < 2 && need - room() > 0.3; n++) {
      const near = new Set([...b.shots, plan.blocks[i - 1]?.shots.at(-1), plan.blocks[i + 1]?.shots[0]].filter(Boolean).map(s => s.clip))
      const pick = spare.filter(p => p.from !== i && !near.has(p.s.clip)).sort((x, y) => (used.get(x.s.clip) ?? 0) - (used.get(y.s.clip) ?? 0) || length(y.s) - length(x.s))[0]
      if (!pick) return
      used.set(pick.s.clip, (used.get(pick.s.clip) ?? 0) + 1)
      if (isItem(b)) { b.shots.unshift({ ...pick.s, seconds: 2 }); return }
      b.shots.push({ ...pick.s, seconds: 2 })
    }
  })
}

/** AI 가 쓴 새 모양의 지시서를 확인한다. 쓸 수 없으면 null */
export function cleanTwo(raw, clips, kind) {
  const series = seriesOf(kind), used = new Set(), blocks = []
  for (const b of Array.isArray(raw?.blocks) ? raw.blocks : []) {
    const say = line(b?.say, 90), shots = cleanShots(b?.shots, clips, used)
    if (!say || !shots.length) continue
    if (!(b.role in ORDER)) return null
    const middle = b.role === 'brand' || b.role === 'space', card = (middle || series) && (series !== 'curation' || b.card?.kind === 'when') ? cleanCard(b.card, series) : undefined
    const here = series === 'spot' ? cleanHere(b.here) : undefined
    if (here) shots.length = 1
    blocks.push(drop({ role: b.role, top: b.role === 'open' ? undefined : cleanTop(b.top), label: middle && !card ? brief(b.label, 14) : '', about: middle && !card ? brief(b.about, 18) || undefined : undefined, card, source: line(b.source, 40) || undefined, here, asked: b.role === 'space' && !card && b.asked === true ? true : undefined, say, read: line(b.read, 160) || readAloud(say), facts: [], shots }))
    if (blocks.length >= 14) break
  }
  // 날짜 카드는 마지막 질문 바로 앞으로
  blocks.sort((a, b) => ORDER[a.role] - ORDER[b.role] || (a.card?.kind === 'when') - (b.card?.kind === 'when'))
  const count = role => blocks.filter(b => b.role === role).length, title = brief(raw?.title, 18), place = brief(raw?.place, 18)
  // 구성을 늘 똑같이 두는 시리즈: 넘친 볼 것은 뒤에서 빼고 마지막 장면(가는 정보 · 고친 뒤)은 남긴다. 모자라거나 말이 길면 다시 쓰게 한다
  const want = SPACES[series]
  if (want) {
    while (count('space') > want) blocks.splice(blocks.findLastIndex(b => b.role === 'space') - 1, 1)
    if (count('space') < want || blocks.reduce((a, b) => a + syllables(b.say), 0) > TWO_LIMIT) return null
  }
  // 59초가 넘을 것 같으면 뒤쪽 아이템부터 뺀다
  while (blocks.reduce((a, b) => a + syllables(b.say), 0) > TWO_LIMIT) {
    const last = f => blocks.findLastIndex(b => b.role === 'space' && f(b)), spare = last(b => !b.card && !b.asked), why = last(b => b.card?.kind === 'turn' || b.card?.kind === 'why')
    const at = spare >= 0 ? spare : why >= 0 ? why : last(b => !b.card)
    if (at < 0 || count('space') < 2) break
    blocks.splice(at, 1)
  }
  if (!title || !place || count('open') !== 1 || count('brand') !== 1 || !count('space') || count('close') !== 1) return null
  const lead = blocks[0].shots[0], hook = raw.hook && !series ? 1 : undefined
  if (hook && blocks[0].shots.length > 1) { lead.seconds = Math.min(2.5, clips[lead.clip - 1].duration); lead.start = Number(Math.min(lead.start, clips[lead.clip - 1].duration - lead.seconds).toFixed(2)) }
  const { photos, covers } = cleanCovers(raw.cover, clips, blocks[0].shots[0], title, series)
  if (!covers.length) return null
  return { form: 'two', ...(series ? { series } : {}), ...(hook ? { hook } : {}), corner: 1, bar: 'light', by: 'claude', title, place, note: line(raw.note, 300), voice: raw.voice !== false, cover: covers[0], covers, cover_photos: photos, sources: (Array.isArray(raw.sources) ? raw.sources : []).slice(0, 4), partner: raw.partner ?? null, outro: true, blocks }
}

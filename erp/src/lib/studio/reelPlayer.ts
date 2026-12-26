// 릴스 편집 화면의 재생: 작은 촬영 영상 하나를 두 비디오로 번갈아 틀어 컷이 끊기지 않게 잇고, 멘트 · 효과음을 때에 맞춰 낸다
import { cutAt, blockAt } from './reelDraw'
import { FPS, fresh, type ReelPlan, type Timing } from './reelEdit'

const SOUNDS = ['letter0', 'letter1', 'letter2', 'letter3', 'letter4', 'move', 'title', 'label', 'click', 'end', 'chime', 'finish']
const quiet = (p: Promise<unknown> | undefined) => { p?.catch(() => undefined) }
function film(url: string) { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url; return v }

export class ReelPlayer {
  frame = 0
  playing = false
  private films: HTMLVideoElement[] = []
  private on = 0
  private cutKey = ''
  private raf = 0
  private from = { f: 0, t: 0 }
  private audio: AudioContext | null = null
  private voice: AudioBuffer | null = null
  private sounds: AudioBuffer | null = null
  private live: AudioBufferSourceNode[] = []
  private plan: ReelPlan
  private timing: Timing
  private paint: (f: number, source: HTMLVideoElement | null) => void
  private done: () => void
  constructor(plan: ReelPlan, timing: Timing, paint: ReelPlayer['paint'], done: () => void) { this.plan = plan; this.timing = timing; this.paint = paint; this.done = done }

  set(plan: ReelPlan, timing: Timing) { if (this.playing) this.pause(); this.plan = plan; this.timing = timing; this.seek(Math.min(this.frame, timing.total - 1)) }
  /** 촬영 영상 (받아 둔 파일의 주소) */
  open(url: string) {
    this.films = [film(url), film(url)]
    for (const v of this.films) { v.addEventListener('seeked', () => { if (!this.playing) this.draw() }); v.addEventListener('loadeddata', () => { if (!this.playing) this.seek(this.frame) }) }
    this.films.forEach(v => v.load())
  }
  async hear(voice: ArrayBuffer | null, sounds: ArrayBuffer | null) {
    const ctx = this.audio ??= new AudioContext()
    const read = (b: ArrayBuffer | null) => (b ? ctx.decodeAudioData(b).catch(() => null) : null)
    ;[this.voice, this.sounds] = await Promise.all([read(voice), read(sounds)])
  }
  private cut(f: number) {
    const n = blockAt(this.timing, f)
    if (n >= 0) return cutAt(this.timing.blocks[n], f)
    // 시리즈 릴스의 끝 화면은 마지막 장면을 흐리게 깐다
    const last = this.timing.blocks[this.timing.blocks.length - 1]
    return this.plan.series && last ? last.cuts[last.cuts.length - 1] : null
  }
  private spot(f: number) { const c = this.cut(f); if (c) f = Math.min(f, c.at + c.frames - 1); return c ? { c, time: (this.plan.proxy?.clips[c.shot.clip - 1]?.at ?? 0) + c.start + (f - c.at) / FPS * c.speed + 0.01 } : null }
  private draw() { const v = this.films[this.on]; this.paint(this.frame, v && v.readyState >= 2 ? v : null) }
  seek(f: number) {
    this.frame = Math.max(0, Math.min(this.timing.total - 1, Math.round(f)))
    const s = this.spot(this.frame), v = this.films[this.on]
    if (this.playing) { this.pause(); this.seek(f); return }
    if (s && v && v.readyState >= 1 && Math.abs(v.currentTime - s.time) > 0.015) v.currentTime = s.time
    this.draw()
  }
  async play() {
    if (this.playing) return
    if (this.frame >= this.timing.total - 2) this.frame = 0
    this.playing = true
    this.cutKey = ''
    // 소리 장치가 켜진 뒤에 함께 출발해야 말과 화면이 맞는다. 켜지지 않으면 소리 없이
    const ctx = this.audio
    if (ctx && ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => undefined), new Promise(r => setTimeout(r, 800))])
    if (!this.playing) return
    this.from = { f: this.frame, t: performance.now() + 60 }
    if (ctx) {
      const zero = ctx.currentTime + 0.06 - this.frame / FPS
      const put = (buffer: AudioBuffer | null, at: number, offset: number, length: number, gain: number) => {
        const when = zero + at, late = Math.max(0, ctx.currentTime - when)
        if (!buffer || late >= length) return
        const s = ctx.createBufferSource(), g = ctx.createGain()
        s.buffer = buffer; g.gain.value = gain; s.connect(g).connect(ctx.destination)
        s.start(Math.max(ctx.currentTime, when), offset + late, length - late)
        this.live.push(s)
      }
      this.timing.blocks.forEach((b, i) => { const h = fresh(this.plan.blocks[i]); if (h) put(this.voice, b.voice / FPS, h.at, h.seconds + 0.2, 1.1) })
      for (const [f, kind] of this.timing.sounds) { const n = SOUNDS.indexOf(kind); if (n >= 0) put(this.sounds, f / FPS, 1.6 * n + 0.2, 1.35, 0.8) }
    }
    const tick = () => {
      if (!this.playing) return
      this.frame = Math.max(this.from.f, Math.floor(this.from.f + (performance.now() - this.from.t) / 1000 * FPS))
      if (this.frame >= this.timing.total) { this.frame = this.timing.total - 1; this.pause(); this.draw(); return }
      this.follow()
      this.draw()
      this.raf = requestAnimationFrame(tick)
    }
    tick()
  }
  private follow() {
    const s = this.spot(this.frame)
    if (!s || !this.films.length || this.frame >= s.c.at + s.c.frames) { this.films.forEach(v => v.pause()); return }
    const key = String(s.c.at)
    if (key !== this.cutKey) {
      const first = !this.cutKey
      this.cutKey = key
      if (!first) { this.films[this.on].pause(); this.on = 1 - this.on }
      const v = this.films[this.on]
      if (Math.abs(v.currentTime - s.time) > 0.08) v.currentTime = s.time
      v.playbackRate = s.c.speed
      quiet(v.play())
      // 다음 컷을 미리 맞춰 둔다
      const next = this.spot(s.c.at + s.c.frames), other = this.films[1 - this.on]
      if (next && next.c !== s.c) { other.pause(); other.currentTime = next.time }
    } else {
      const v = this.films[this.on]
      if (Math.abs(v.currentTime - s.time) > 0.3 && !v.seeking) v.currentTime = s.time
    }
  }
  pause() {
    this.playing = false
    cancelAnimationFrame(this.raf)
    this.films.forEach(v => v.pause())
    for (const s of this.live) { try { s.stop() } catch { /* 이미 끝남 */ } }
    this.live = []
    this.done()
  }
  close() { if (this.playing) this.pause(); this.films.forEach(v => { v.removeAttribute('src'); v.load() }); this.films = []; if (this.audio) quiet(this.audio.close()); this.audio = null }
}

/** 컷마다의 작은 그림. 비디오 하나로 차례대로 뽑아 기억해 둔다 */
export class FrameStrip {
  private v: HTMLVideoElement
  private queue: { at: number; big: boolean; done: (b: ImageBitmap | null) => void }[] = []
  private kept = new Map<string, Promise<ImageBitmap | null>>()
  private busy = false
  constructor(url: string) { this.v = film(url); this.v.load() }
  /** big: 표지처럼 크게 볼 때 */
  get(seconds: number, big = false): Promise<ImageBitmap | null> {
    const at = Math.round(seconds * 10) / 10, key = `${at}${big ? 'b' : ''}`
    let p = this.kept.get(key)
    if (!p) { p = new Promise(done => this.queue.push({ at, big, done })); this.kept.set(key, p); void this.run() }
    return p
  }
  private async run() {
    if (this.busy) return
    this.busy = true
    const wait = (name: string) => new Promise<void>((ok, no) => { const t = setTimeout(no, 8000); this.v.addEventListener(name, () => { clearTimeout(t); ok() }, { once: true }) })
    for (let job = this.queue.shift(); job; job = this.queue.shift()) {
      try {
        if (this.v.readyState < 2) await wait('loadeddata')
        const seen = wait('seeked'); this.v.currentTime = job.at + 0.02; await seen
        job.done(await createImageBitmap(this.v, job.big ? {} : { resizeWidth: 180, resizeHeight: 320 }))
      } catch { this.kept.delete(`${job.at}${job.big ? 'b' : ''}`); job.done(null) }
    }
    this.busy = false
  }
  close() { this.queue.forEach(j => j.done(null)); this.queue = []; this.v.removeAttribute('src'); this.v.load() }
}

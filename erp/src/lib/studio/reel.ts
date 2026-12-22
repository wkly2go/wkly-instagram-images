// 사진으로 만드는 릴스 (2026-12-22) — 맥 편집실 publish.py 와 같은 길이 · 움직임을 브라우저에서 바로 그려 MP4(H.264)로.
//  - 서버 · 맥 없이 이 컴퓨터가 만듦. 영상 만들기를 누를 때만 불러옴(mediabunny · 무료 오픈소스)
//  - 음악은 고른 파일을 그대로 깔고 끝에서 줄임. 안 고르면 소리 없는 영상(인스타그램에서 음원을 고름)
import { AudioBufferSource, BufferTarget, CanvasSource, canEncodeAudio, canEncodeVideo, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny'
import { drawPage } from './engine'
import { CUTS, drawData, type Adjust, type SeriesKey, type StudioDoc } from './model'

const FPS = 30
type Pic = CanvasImageSource & { width: number; height: number }
const cover = (c: CanvasRenderingContext2D, im: Pic, adj: Adjust | undefined, more: number) => {
  const [z, ax, ay] = adj ?? [1, 0.5, 0.5]
  const s = Math.max(1080 / im.width, 1920 / im.height) * Math.max(1, z) * more
  c.drawImage(im, (1080 - im.width * s) * ax, (1920 - im.height * s) * ay, im.width * s, im.height * s)
}

/** 한 장면씩 그리는 함수. at = 0 … 끝 (1/30초) */
export function reelPainter(key: SeriesKey, doc: StudioDoc, photos: Record<string, Pic>, c: CanvasRenderingContext2D) {
  const cuts = CUTS[key]!, last = cuts.length - 2, data = drawData(key, doc, false)
  const plate = (n: number, frame = 100) => drawPage(key, data, n, photos, doc.adjust, { feed: false, alpha: n > 0 && n < last, frame }) as HTMLCanvasElement
  let have = -1, layer: HTMLCanvasElement
  const middle = (cv: HTMLCanvasElement, zoom: number) => c.drawImage(cv, 540 - 540 * zoom, 960 - 960 * zoom, 1080 * zoom, 1920 * zoom)
  const photo = (n: number, f: number) => { const im = photos[doc.pages[n][1]]; if (im) cover(c, im, doc.adjust[doc.pages[n][1]], 1 + Math.max(0, f) * 0.00087) }
  return (at: number) => {
    const n = Math.min(last, cuts.findIndex((b, i) => at >= b && at < (cuts[i + 1] ?? Infinity)))
    const f = at - cuts[n], len = cuts[n + 1] - cuts[n]
    c.globalAlpha = 1
    c.fillStyle = '#000'
    c.fillRect(0, 0, 1080, 1920)
    if (!n && key === 'items') return middle(plate(0, f), 1)
    if (have !== n) { layer = plate(n); have = n }
    if (n > 0 && n < last) {
      photo(n, f)
      c.globalAlpha = Math.min(1, (f + 1) / 4)
      c.drawImage(layer, 0, 64 * Math.max(0, 1 - f / 7) ** 3)
    } else {
      // 브랜드: 표지는 끝에서 첫 사진으로, 엔딩은 마지막 사진 위로 스며듦
      if (!n) { photo(1, f - len); c.globalAlpha = Math.max(0, Math.min(1, (len - f) / 4)) }
      else if (key === 'brand') { photo(last - 1, f + cuts[last] - cuts[last - 1]); c.globalAlpha = Math.min(1, (f + 1) / 4) }
      middle(layer, n && key === 'items' ? 1 + 0.015 * Math.min(1, f / 57) : 1)
    }
    c.globalAlpha = 1
  }
}

async function sound(file: File, seconds: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.round(48000 * seconds), 48000)
  let raw: AudioBuffer
  try { raw = await ctx.decodeAudioData(await file.arrayBuffer()) } catch { throw new Error('이 음악 파일을 읽지 못했습니다. MP3나 M4A 파일을 골라 주세요.') }
  const s = ctx.createBufferSource(), g = ctx.createGain()
  s.buffer = raw
  s.loop = true
  g.gain.setValueAtTime(1, Math.max(0, seconds - 0.6))
  g.gain.linearRampToValueAtTime(0, seconds)
  s.connect(g).connect(ctx.destination)
  s.start()
  return ctx.startRendering()
}

export async function makeReel(key: SeriesKey, doc: StudioDoc, photos: Record<string, Pic>, music: File | null, onStep: (ratio: number) => void, stop: AbortSignal): Promise<Blob> {
  const codec = 'VideoEncoder' in window && await canEncodeVideo('avc', { width: 1080, height: 1920, bitrate: QUALITY_HIGH })
  if (!codec) throw new Error('이 브라우저에서는 영상을 만들 수 없습니다. 컴퓨터의 크롬에서 열어 주세요.')
  if (music && !(await canEncodeAudio('aac'))) throw new Error('이 브라우저에서는 음악을 넣을 수 없습니다. 음악 없이 만들거나 컴퓨터의 크롬에서 열어 주세요.')
  const total = CUTS[key]!.at(-1)!
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const paint = reelPainter(key, doc, photos, canvas.getContext('2d', { alpha: false })!)
  const target = new BufferTarget()
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: 10_000_000, keyFrameInterval: 1 })
  out.addVideoTrack(video, { frameRate: FPS })
  const audio = music ? new AudioBufferSource({ codec: 'aac', bitrate: 192_000 }) : null
  if (audio) out.addAudioTrack(audio)
  const mix = music ? await sound(music, total / FPS) : null
  try {
    await out.start()
    if (audio && mix) { await audio.add(mix); audio.close() }
    for (let i = 0; i < total; i++) {
      stop.throwIfAborted()
      paint(i)
      await video.add(i / FPS, 1 / FPS)
      if (i % 10 === 0) { onStep(i / total); await new Promise(r => setTimeout(r)) }
    }
    await out.finalize()
  } catch (e) { await out.cancel().catch(() => undefined); throw e }
  return new Blob([target.buffer!], { type: 'video/mp4' })
}

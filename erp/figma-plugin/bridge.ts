// 플러그인의 중심: 이어 둔 프레임을 지켜보다가 바뀌면 보드로, 보드에서 온 일은 피그마에 (화면 · 통신은 ui.ts)
import type { BridgeFrame, FromBoard, FromPlugin } from '../src/lib/figmaBridge.ts'
import { readFrame, scopeOf, type N } from './read.ts'
import { applyOps } from './write.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Want = Extract<FromBoard, { t: 'want' }>
const MOVES = new Set(['x', 'y', 'relativeTransform', 'parent', 'name', 'locked', 'pluginData', 'constraints'])
export class FigmaSide {
  private figma: N
  private post: (m: FromPlugin) => void
  private want: Want | null = null
  private page: N = null
  private order: { id: string; name: string }[] = []
  private last = new Map<string, string>()
  private rasters = new Set<string>()
  private dirty = new Set<string>()
  private allDirty = false
  private pics = new Set<string>()
  private timer: any = null
  private since = 0
  private work: Promise<unknown> = Promise.resolve()
  private done = new Map<string, Extract<FromPlugin, { t: 'snap' }>['ack']>()
  private saved = false
  /** 보드에서 온 사진: 표 → 피그마 그림 번호 */
  private files = new Map<string, string>()
  /** 방금 보드의 사진을 넣은 것 — 그 바뀜을 보드로 되보내지 않음 (노드 → 언제까지) */
  private mute = new Map<string, number>()
  private on = (ev: any) => this.changed(ev)
  constructor(figma: N, post: (m: FromPlugin) => void) { this.figma = figma; this.post = post }

  hear(m: FromBoard): Promise<unknown> {
    // 한 번에 하나씩 (읽는 중에 쓰지 않게)
    this.work = this.work.then(() => this.run(m)).catch(e => this.post({ t: 'err', why: `피그마에서 처리하지 못했습니다 — ${String(e && e.message || e).slice(0, 120)}` }))
    return this.work
  }
  private async run(m: FromBoard) {
    if (m.t === 'want') return this.start(m)
    if (!this.want) return
    if (m.t === 'pics') return this.sendPics(m.ids)
    if (m.t === 'file') { if (/^image\/(png|jpeg)$/.test(m.mime) && !this.files.has(m.id)) this.files.set(m.id, this.figma.createImage(this.figma.base64Decode(m.data)).hash); return }
    if (m.t !== 'ops') return
    const old = this.done.get(m.b)
    if (old) { await this.flush(true, old, new Set(this.order.map(f => f.id))); return }
    if (!this.saved) { this.saved = true; try { await this.figma.saveVersionHistoryAsync('위클리 보드 양방향 연결 전') } catch { /* 버전 기록이 안 돼도 계속 */ } }
    const { ack, touched } = await applyOps(this.figma, m.ops, new Set(this.order.map(f => f.id)), this.files)
    for (const op of m.ops) if ((op.t === 'set' && op.pic) || (op.t === 'new' && op.make.pic) || (op.t === 'show' && (op.make?.pic || op.set.pic))) this.mute.set(ack.map[op.el] || (op.t === 'new' ? '' : op.id), Date.now() + 2_000)
    // 투명도만 바꾼 그림은 다시 그려 보내지 않음
    for (const op of m.ops) if (op.t === 'set' && op.o !== undefined) this.mute.set(op.id, Date.now() + 2_000)
    try { this.figma.commitUndo() } catch { /* 없으면 지나감 */ }
    const full = { b: m.b, ...ack }
    this.done.set(m.b, full)
    if (this.done.size > 30) this.done.delete(this.done.keys().next().value!)
    await this.flush(false, full, touched)
  }
  private async start(m: Want) {
    const key = this.figma.fileKey
    if (key ? key !== m.key : this.figma.root.name !== m.title) { this.post({ t: 'err', why: '이 피그마 파일은 보드에 이어 둔 파일이 아닙니다. 보드의 ‘피그마에서 열기’로 연 파일에서 플러그인을 켜 주세요.' }); return }
    this.want = m
    const s = await scopeOf(this.figma, m)
    if (!s.page || !s.frames.length) { this.post({ t: 'err', why: '보드에 이어 둔 프레임을 이 파일에서 찾지 못했습니다.' }); return }
    if (this.page !== s.page) {
      if (this.page) this.page.off('nodechange', this.on)
      this.page = s.page
      this.page.on('nodechange', this.on)
    }
    this.last.clear(); this.order = []
    await this.flush(true)
  }
  stop() { if (this.page) this.page.off('nodechange', this.on); this.page = null; this.want = null; if (this.timer) clearTimeout(this.timer) }
  private changed(ev: { nodeChanges: { type: string; id: string; node: N; properties?: string[] }[] }) {
    const mine = new Set(this.order.map(f => f.id))
    for (const c of ev.nodeChanges) {
      if (c.type === 'DELETE' || !c.node || c.node.removed) { this.allDirty = true; continue }
      const look = c.type === 'CREATE' || (c.properties || []).some(p => !MOVES.has(p))
      let hit = false
      for (let p = c.node; p && p.type !== 'PAGE'; p = p.parent) {
        if (look && this.rasters.has(p.id) && !((this.mute.get(p.id) ?? 0) > Date.now())) this.pics.add(p.id)
        if (mine.has(p.id)) { this.dirty.add(p.id); hit = true; break }
      }
      // 다른 프레임에서 옮겨 온 것 · 새 프레임
      if (!hit || (c.properties || []).indexOf('parent') >= 0) this.allDirty = true
    }
    const now = Date.now()
    if (!this.timer) this.since = now
    else clearTimeout(this.timer)
    // 끄는 동안에도 0.6초마다는 보냄
    this.timer = setTimeout(() => { this.timer = null; this.work = this.work.then(() => this.flush()).catch(() => undefined) }, Math.max(0, Math.min(200, this.since + 600 - now)))
  }
  private async flush(full = false, ack?: Extract<FromPlugin, { t: 'snap' }>['ack'], force?: ReadonlySet<string>) {
    if (!this.want || !this.page) return
    const was = this.order.map(f => f.id + f.name).join()
    const all = full || this.allDirty
    const dirty = new Set(this.dirty), pics = [...this.pics]
    this.dirty.clear(); this.allDirty = false; this.pics.clear()
    const s = await scopeOf(this.figma, this.want)
    this.order = s.frames
    const frames: BridgeFrame[] = []
    for (const f of s.frames) {
      if (!all && !dirty.has(f.id) && !(force && force.has(f.id)) && this.last.has(f.id)) continue
      const n = await this.figma.getNodeByIdAsync(f.id)
      if (!n) continue
      const got = readFrame(n), text = JSON.stringify(got)
      for (const e of got.els) if (e.kind === 'raster') this.rasters.add(e.id)
      if (!full && !(force && force.has(f.id)) && this.last.get(f.id) === text) continue
      this.last.set(f.id, text)
      frames.push(got)
    }
    for (const id of [...this.last.keys()]) if (!s.frames.some(f => f.id === id)) this.last.delete(id)
    const moved = s.frames.map(f => f.id + f.name).join() !== was
    if (!frames.length && !ack && !pics.length && !moved) return
    this.post({ t: 'snap', full, frames, order: s.frames, pics, ...(ack ? { ack } : {}) })
  }
  private async sendPics(ids: string[]) {
    for (const id of ids) {
      if (!this.rasters.has(id)) continue
      const n = await this.figma.getNodeByIdAsync(id)
      if (!n || n.removed || typeof n.exportAsync !== 'function') continue
      const photo = Array.isArray(n.fills) && n.fills.some((p: any) => p.type === 'IMAGE' && p.visible !== false)
      const side = Math.max(n.width, n.height, 1)
      for (const px of [1600, 900, 500]) {
        const bytes: Uint8Array = await n.exportAsync({ format: photo ? 'JPG' : 'PNG', constraint: { type: 'SCALE', value: Math.min(2, px / side) } })
        if (bytes.length > 2_500_000) continue
        this.post({ t: 'pic', id, mime: photo ? 'image/jpeg' : 'image/png', data: this.figma.base64Encode(bytes) }); break
      }
    }
  }
}

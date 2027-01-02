// 위클리 보드 ↔ 피그마 양방향 연결 — 보드 쪽 진행 (규칙은 figmaBridge.ts · 그리기는 편집기가 host 로 넘겨 줌)
//  - 피그마에서 온 모습(snap) → 보드에 맞춤 · 보드에서 고친 것 → ops 로 보내고, 답(ack)이 오면 피그마의 결과로 확정
//  - 같은 보드를 여럿이 열었으면 플러그인이 고른 한 화면(lead)만 주고받고, 나머지는 보드 저장을 따라감
//  - 같은 것을 양쪽에서 고치면 나중에 고친 것이 남음 · 연결 전에 보드에서 고쳐 둔 것은 저절로 보내지 않고 쥐고 있음(held)
import { followMovedFrames, imageTag, keptImages, linkId, linkPrefix, planSync, safeNode, stampIncoming, type FigmaLink, type LEl } from './figmaLink.ts'
import { allRestacks, holdSpots, movedAgain, putBack, restackKey, type ZSpot } from './figmaOrder.ts'
import { diffLink, type DiffItem } from './figmaDiff.ts'
import { lookAt, ownFont } from './figmaLook.ts'
import { figmaToSkeleton, type BoardFile, type FigmaContent, type TextBox } from './figmaToBoard.ts'
import { BOARD_V, editKey, findEdits, noText, PLUGIN_V, type BridgeFrame, type BridgeOp, type FromBoard, type FromPlugin, type Known } from './figmaBridge.ts'

export interface BridgeRoom { send(to: string | null, msg: unknown): void; close(): void }
export type OpenBridge = (code: string, me: string, on: (from: string, msg: { t: string }) => void) => BridgeRoom
export interface BridgeHost {
  me: string
  link(): FigmaLink | undefined
  elements(): readonly LEl[]
  hasFile(id: string): boolean
  addFiles(files: BoardFile[]): void
  /** 보드의 그림을 피그마에 넣을 사진으로 (보이는 만큼 자르고 줄임 · 못 만들면 null) */
  picture?(el: LEl): Promise<{ mime: string; data: string } | null>
  /** 손그림의 윤곽선 (편집기가 그리는 것) */
  outline?(el: LEl): string | null
  convert(skeleton: Record<string, unknown>[], boxes: Record<string, TextBox>): LEl[]
  apply(els: readonly LEl[]): void
  /** 지금 끌거나 쓰는 중이 아님 */
  free(): boolean
  frames(nodes: { id: string; name: string }[]): void
  say(text: string): void
  changed(): void
  /** 피그마 것을 보드에 넣었거나, 보드에서 고친 것을 피그마가 받았음 (연결 창의 '마지막 적용') */
  applied(): void
  focus(): boolean
}
export interface BridgeStatus { live: boolean; lead: boolean; who: string; waiting: number; only: number; note: string; /** 지금 것보다 앞선 판의 플러그인 */ old: boolean }
const STALE_MS = 50_000
const ACK_MS = 12_000
/** 플러그인 창이 닫혔다고 들은 뒤 정말 없는지 보는 시간 (인터넷이 잠깐 끊긴 것이면 그 안에 다시 인사함) */
const GONE_MS = 6_000
/** 한 번에 보내는 사진 */
const PICS_MAX = 3
const HIDE_MAX = 20
const picIn = (op: BridgeOp): string | undefined => (op.t === 'set' ? op.pic : op.t === 'new' ? op.make.pic : op.t === 'show' ? op.make?.pic ?? op.set.pic : undefined)
/** 피그마가 못 받았을 때 보드의 것을 되돌리지 않고 두는 일: 새로 만든 것 · 사진 바꾸기 */
const stays = (op: BridgeOp) => op.t === 'new' || op.t === 'show' || (op.t === 'set' && !!op.pic)

export class BridgeSession {
  status: BridgeStatus = { live: false, lead: false, who: '', waiting: 0, only: 0, note: '', old: false }
  private host: BridgeHost
  private room: BridgeRoom
  private plugs = new Map<string, { at: number; name: string; lead: string | null; v: number }>()
  private active: string | null = null
  private started = false
  private base = new Map<string, BridgeFrame>()
  private known = new Map<string, Known>()
  private held = new Map<string, string>()
  /** 보내지 않고 쥐고 있는 겹침 순서: 그 요소와 쥔 때의 자리 — 이웃이 바뀌어도 쥐고 있고, 사람이 그것을 또 옮기면 놓음 */
  private heldZ = new Map<string, ZSpot>()
  private bgs = new Map<string, string>()
  private pics = new Map<string, { mime: string; data: string }>()
  /** 피그마에 넣을 사진: 표 → 내용 (null = 못 만듦) · sent = 플러그인이 이미 받은 것 */
  private art = new Map<string, { mime: string; data: string } | null>()
  private baking = new Set<string>()
  private sent = new Set<string>()
  private late: ReturnType<typeof setTimeout> | null = null
  private queue: Extract<FromPlugin, { t: 'snap' }>[] = []
  private flight: { b: string; keys: Map<string, string>; z: Map<string, string>; ops: BridgeOp[]; at: number; tries: number } | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private beat: ReturnType<typeof setInterval>
  private closed = false
  private sure = false
  /** 플러그인이 나갔다고 들었고 아직 돌아오지 않음 — 이동안은 보내지 않고, 살피기(FigmaWatch)가 대신함 */
  private lost = false
  /** '피그마 내용으로' 바꾼 것들 (나중 것이 뒤) */
  private undos: { was: LEl[]; now: Map<string, number>; order: string[]; z: ReadonlySet<string> }[] = []
  constructor(host: BridgeHost, open: (on: (from: string, msg: { t: string }) => void) => BridgeRoom) {
    this.host = host
    this.room = open((from, msg) => { if (!this.closed) this.hear(from, msg as FromPlugin) })
    this.beat = setInterval(() => this.tick(), 5_000)
  }
  private set(p: Partial<BridgeStatus>) {
    const next = { ...this.status, ...p }
    if (JSON.stringify(next) === JSON.stringify(this.status)) return
    this.status = next
    this.host.changed()
  }
  private reset() { this.lost = false; this.started = false; this.flight = null; this.queue = []; this.base.clear(); this.known.clear(); this.held.clear(); this.heldZ.clear(); this.bgs.clear(); this.pics.clear(); this.sent.clear(); this.undos = [] }
  private choose(now = Date.now()) {
    for (const [id, p] of this.plugs) if (now - p.at > STALE_MS) this.plugs.delete(id)
    // 피그마를 연 컴퓨터가 둘이면 모든 보드가 같은 하나를 씀 (둘 다 쓰면 새로 그린 것이 두 번 만들어짐)
    const id = [...this.plugs.keys()].sort()[0] ?? null
    if (id !== this.active) { this.active = id; this.reset() }
    const p = id ? this.plugs.get(id)! : null
    const lead = p?.lead === this.host.me
    if (lead !== this.status.lead) this.reset()
    this.set({ live: !!p && !this.lost, lead, who: p?.name ?? '', old: !!p && p.v < PLUGIN_V, ...(p ? {} : { waiting: 0, only: 0 }), ...(lead === this.status.lead ? {} : { note: '' }) })
    if (lead && !this.started) this.want()
  }
  private want() {
    const l = this.host.link()
    if (l && this.active) this.tell({ t: 'want', key: l.key, title: l.title, page: l.page, nodes: l.nodes })
  }
  private tell(m: FromBoard) { this.room.send(this.active, m) }
  private hear(from: string, m: FromPlugin) {
    if (m.t === 'hi') {
      const fresh = !this.plugs.has(from)
      this.plugs.set(from, { at: Date.now(), name: String(m.name ?? '').slice(0, 40), lead: typeof m.lead === 'string' ? m.lead : null, v: Number(m.v) || 1 })
      this.room.send(from, { t: 'here', focus: this.host.focus(), v: BOARD_V } satisfies FromBoard)
      // 잠깐 끊겼다가 돌아옴 — 쥐고 있던 것은 그대로 두고, 그사이 피그마가 바뀐 것을 통째로 다시 받음
      if (from === this.active && this.lost) { this.lost = false; this.choose(); if (this.status.lead && this.started) this.want(); this.touched(); return }
      // 첫 모습을 부른 뒤 아직 못 받았으면 다음 인사 때 다시 부름
      if (fresh || !this.started || m.lead !== (this.status.lead ? this.host.me : null)) this.choose()
      return
    }
    if (m.t === 'bye') { this.plugs.delete(from); this.choose(); return }
    if (m.t === 'gone') {
      const p = this.plugs.get(from)
      if (!p) return
      p.at = Math.min(p.at, Date.now() - STALE_MS + GONE_MS)
      // 화면에는 바로 알리고(그래야 살피기가 바로 이어받음), 이어 두던 것을 버리는 것은 잠깐 기다린 뒤에
      if (from === this.active) { this.lost = true; this.set({ live: false }) }
      if (this.late) clearTimeout(this.late)
      this.late = setTimeout(() => { this.late = null; if (!this.closed) this.choose() }, GONE_MS + 100)
      return
    }
    if (from !== this.active || !this.status.lead) return
    if (m.t === 'err') { this.set({ note: String(m.why).slice(0, 200) }); return }
    if (m.t === 'pic') {
      const f = [...this.base.values()].find(b => b.els.some(e => e.id === m.id))
      if (!f || !/^image\/(png|jpeg)$/.test(m.mime) || typeof m.data !== 'string') return
      this.pics.set(m.id, { mime: m.mime, data: m.data })
      this.queue.push({ t: 'snap', full: false, frames: [f], order: [], pics: [] })
      this.pump(); return
    }
    if (m.t === 'snap' && Array.isArray(m.frames)) { this.queue.push(m); this.pump() }
  }
  private tick() {
    if (this.closed) return
    this.choose()
    const f = this.flight
    if (f && !this.lost && Date.now() - f.at > ACK_MS) {
      if (f.tries >= 3) { for (const [id, k] of f.keys) this.held.set(id, k); this.holdZ(f.z.keys()); this.flight = null; this.host.say('피그마가 답하지 않아 고친 것을 보내지 못했습니다. 피그마의 플러그인 창을 확인해 주세요.') }
      else { f.tries++; f.at = this.post(f.b, f.ops) }
    }
    this.pump()
  }
  /** 보드가 바뀌었을 때마다 (손을 뗀 뒤 조금 있다가 봄) */
  touched() {
    if (this.closed || !this.status.lead) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = null; this.pump() }, 250)
  }
  private pump() {
    if (this.closed || !this.status.lead || !this.host.free()) return
    while (this.queue.length) this.take(this.queue.shift()!)
    this.send()
  }
  /** 겹침 순서를 쥠 · 이미 쥔 것은 지금 자리로 다시 적음 */
  private holdZ(ids: Iterable<string> = []) { const l = this.host.link(); if (l) this.heldZ = holdSpots(this.host.elements(), linkPrefix(l.stamp), [...this.heldZ.keys(), ...ids], this.heldZ) }
  /** 쥐고 있던 것을 사람이 또 옮겼으면 놓음 (그때부터 보냄) */
  private sift() { const l = this.host.link(); if (l) for (const id of movedAgain(this.host.elements(), linkPrefix(l.stamp), this.heldZ)) this.heldZ.delete(id) }
  private restacked(els: readonly LEl[] = this.host.elements()) { return allRestacks(els, linkPrefix(this.host.link()!.stamp), e => !!this.known.get(linkId(e))?.live, this.heldZ) }
  private elId(raw: string) { return linkPrefix(this.host.link()!.stamp) + safeNode(raw) }
  private take(m: Extract<FromPlugin, { t: 'snap' }>) {
    const link = this.host.link()
    if (!link || (!this.started && !m.full)) return
    const first = !this.started
    this.sift()
    const all = this.host.elements()
    const changed = new Set(m.frames.map(f => f.id))
    if (m.full) this.base.clear()
    if (m.order.length) {
      const alive = new Set(m.order.map(f => f.id))
      for (const id of [...this.base.keys()]) if (!alive.has(id)) { this.base.delete(id); changed.add(id) }
      if (m.order.map(f => f.id + f.name).join() !== link.nodes.map(f => f.id + f.name).join()) this.host.frames(m.order)
    }
    for (const f of m.frames) this.base.set(f.id, f)
    // 이번에 받은 프레임의 것: 전에 알던 것은 일단 '없음'으로 두고 받은 것만 되살림
    for (const k of this.known.values()) if (m.full || changed.has(k.frame)) k.live = false
    for (const f of m.frames) for (const e of f.els) if (e.kind !== 'frame') this.known.set(this.elId(e.id), { id: e.id, frame: f.id, live: true })
    const frameIds = new Set([...changed].map(f => this.elId(f)))

    // 답: 보낸 뒤 또 고치지 않은 것은 피그마의 결과로 확정
    let sent = false, zWas: ReadonlyMap<string, string> = new Map()
    const accept = new Set<string>(), acceptZ = new Set<string>(), made = new Map<string, string>()
    const byId = new Map(all.map(e => [e.id, e])), byLink = new Map(all.map(e => [linkId(e), e]))
    const homeOf = (e: LEl) => { const k = this.known.get(linkId(e)); return (k ? byId.get(this.elId(k.frame)) : e.frameId ? byId.get(e.frameId) : null) ?? null }
    if (m.ack && this.flight?.b === m.ack.b) {
      const fl = this.flight
      this.flight = null
      sent = fl.ops.length > m.ack.no.length
      for (const [id, key] of fl.keys) { const e = byId.get(id); if (e && editKey(e, homeOf(e)) === key) accept.add(id) }
      zWas = fl.z
      if (fl.z.size) { const now = this.restacked(all); for (const [id, key] of fl.z) { const r = now.get(id); if (!r || restackKey(r) === key) acceptZ.add(id) } }
      for (const n of m.ack.no) {
        const e = byId.get(n.el), op = fl.ops.find(o => o.el === n.el)
        if (e && op && stays(op)) { this.held.set(n.el, editKey(e, homeOf(e))); accept.delete(n.el) }
      }
      for (const [el, raw] of Object.entries(m.ack.map)) if (this.elId(raw) !== el) made.set(el, this.elId(raw))
      for (const op of fl.ops) if (op.t === 'set' && op.id.endsWith(':bg')) { const e = byId.get(op.el); if (e?.customData?.frameBg) this.bgs.set(op.el, String(op.fill === null ? 'transparent' : e.backgroundColor)) }
      if (m.ack.no.length) this.host.say(`피그마로 옮기지 못한 것이 있습니다 — ${noText(m.ack.no)}. ${m.ack.no.every(n => { const op = fl.ops.find(o => o.el === n.el); return !!op && stays(op) }) ? '보드에는 그대로 둡니다.' : '보드에서 고친 것은 피그마 내용으로 되돌렸습니다.'}`)
      for (const op of fl.ops) { const k = picIn(op); if (k && !m.ack.no.some(n => n.el === op.el)) { this.sent.add(k); this.art.delete(k) } }
    }

    // 줄 간격이 '자동'인 글은 플러그인이 값을 모름 → 마지막으로 맞춘 값을 이어 씀 (보드에서 바꾼 값을 피그마의 것으로 적지 않게 · 받은 것은 그대로 두어 차이 목록에는 '자동'으로)
    const spaced = (e: BridgeFrame['els'][number]) => { if (e.kind !== 'text' || e.lineHeight) return e; const was = byLink.get(this.elId(e.id)); return { ...e, lineHeight: (was && lookAt(was)?.lh) ?? (was as { lineHeight?: number } | undefined)?.lineHeight ?? 1.2 } }
    const c: FigmaContent = { frames: m.frames.map(f => ({ ...f, els: f.els.map(spaced) })), images: {}, skipped: 0 }
    const flat = c.frames.flatMap(f => f.els)
    let incoming: LEl[] = []
    const need: string[] = [...m.pics]
    if (flat.length) {
      const kept = keptImages(all, link.stamp, f => this.host.hasFile(f))
      // 방금 피그마에 넣은 보드의 사진은 되받지 않고 보드의 것을 그대로
      for (const [el, as] of made) { const f = byId.get(el); if (f?.type === 'image' && f.fileId) kept.set(as.slice(linkPrefix(link.stamp).length), f.fileId) }
      const draws = new Map(all.filter(e => e.type === 'freedraw').map(e => [linkId(e), e]))
      for (const [el, as] of made) { const d = byId.get(el); if (d?.type === 'freedraw') draws.set(as, d) }
      // 보드에서 그려 넣은 벡터는 그림으로 받지 않음
      const formed = (e: typeof flat[number]) => !!e.more?.form && (e.more.form !== 'draw' || draws.has(this.elId(e.id)))
      for (const e of flat) if (formed(e)) { const i = need.indexOf(e.id); if (i >= 0) need.splice(i, 1); this.pics.delete(e.id) }
      for (const e of flat) if (e.kind === 'raster' && !formed(e)) { const p = this.pics.get(e.id); if (p) { c.images[e.id] = p; this.pics.delete(e.id) } else if (!kept.has(safeNode(e.id))) need.push(e.id) }
      const from = new Map([...made].map(([el, as]) => [as, byId.get(el)]))
      // 보드에만 있는 글꼴은 그대로 둠 ('피그마 내용으로'를 고른 것만 피그마의 글꼴로)
      const fontOf = (id: string) => { const e = from.get(this.elId(id)) ?? byLink.get(this.elId(id)); return e && !(m.ack?.b === 'pull' && accept.has(e.id)) ? ownFont(e) : null }
      const sk = figmaToSkeleton(c, { x: Math.min(...flat.map(e => e.x)) + link.ox, y: Math.min(...flat.map(e => e.y)) + link.oy }, link.stamp, { fileTag: imageTag, keepFile: id => kept.get(safeNode(id)), keepFont: fontOf, keepDraw: id => draws.get(this.elId(id)) as Record<string, unknown> | undefined })
      if (sk.files.length) this.host.addFiles(sk.files)
      incoming = stampIncoming(followMovedFrames(all, this.host.convert(sk.skeleton, sk.textBoxes)))
      // 보드에서 지운 프레임에는 새로 생긴 것도 넣지 않음
      const dead = new Set(all.filter(e => e.type === 'frame' && e.isDeleted && !e.customData?.fgGone).map(e => e.id))
      if (dead.size) incoming = incoming.filter(e => byLink.has(e.id) || !dead.has(e.frameId ?? ''))
    }
    // 보드에서 그린 것이 피그마의 무엇이 됐는지 표시 (보낸 뒤 더 고쳤으면 그 고침은 남고 다음에 바뀐 것만 보냄)
    const inc = new Map(incoming.map(e => [e.id, e]))
    const cur = made.size ? all.map(e => { const as = made.get(e.id); return as ? { ...e, customData: { ...(e.customData ?? {}), ...(inc.get(as)?.customData ?? {}), fgAs: { as, el: e.id } }, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2e9) + 1, updated: Date.now() } : e }) : all
    const plan = planSync(cur, incoming, link.stamp, { accept, acceptZ, heldZ: this.heldZ, made: new Set(made.keys()), keepDead: true, scope: m.full ? undefined : id => frameIds.has(id) || changed.has(this.known.get(id)?.frame ?? '') })
    const moved = plan.elements.length !== all.length || plan.elements.some((e, i) => e !== all[i])
    if (moved) this.host.apply(plan.elements)
    if (moved || sent) this.host.applied()
    // 피그마가 받았다는데 보드의 앞뒤가 보내기 전과 같으면 또 보내도 같음 → 쥐고 있음 (끝없이 주고받지 않게)
    const stuck = zWas.size ? [...this.restacked()].filter(([id, r]) => acceptZ.has(id) && !r.held && restackKey(r) === zWas.get(id)).map(([id]) => id) : []
    this.holdZ(stuck)
    if (need.length) this.tell({ t: 'pics', ids: [...new Set(need)].slice(0, 200) })
    if (first) {
      this.started = true
      const now = this.host.elements()
      for (const e of now) if (e.customData?.frameBg) this.bgs.set(e.id, String(e.backgroundColor ?? ''))
      // 연결하기 전에 보드에서 고쳐 둔 것은 쥐고 있음 — 사람이 '피그마로 보내기'를 눌러야 보냄
      const e = this.edits()
      this.held = new Map(e.keys); this.holdZ(this.restacked().keys())
      this.set({ note: '' })
    } else for (const e of this.host.elements()) if (e.customData?.frameBg && !e.isDeleted && !this.bgs.has(e.id)) this.bgs.set(e.id, String(e.backgroundColor ?? ''))
  }
  private edits() { this.sift(); return findEdits(this.host.elements(), { stamp: this.host.link()!.stamp, frames: [...this.base.keys()], known: this.known, held: this.held, bgs: this.bgs, heldZ: this.heldZ, v: this.active ? this.plugs.get(this.active)?.v ?? 1 : 1, outline: e => this.host.outline?.(e) ?? null, pic: e => this.picKey(e) }) }
  /** 사진의 표: 어느 그림을 어떻게 잘라 어떤 비율로 */
  private picKey(e: LEl): string | null {
    if (!this.host.picture || !e.fileId || !this.host.hasFile(e.fileId)) return null
    const k = `p${imageTag(JSON.stringify([e.fileId, (e as { crop?: unknown }).crop ?? null, (e as { scale?: unknown }).scale ?? null, Math.round(100 * e.width / Math.max(1, e.height))]))}-${e.fileId.slice(-8)}`
    return this.art.get(k) === null ? null : k
  }
  private bake(k: string, id: string) {
    const e = this.host.elements().find(v => v.id === id)
    if (!e || this.baking.has(k)) return
    this.baking.add(k)
    void this.host.picture!(e).then(p => { this.art.set(k, p) }, () => { this.art.set(k, null) }).then(() => { this.baking.delete(k); this.pump() })
  }
  /** 사진부터, 그다음 일 → 답을 기다리기 시작하는 때 (사진이 크면 그만큼 늦춰 셈) */
  private post(b: string, ops: BridgeOp[]): number {
    let size = 0
    for (const k of new Set(ops.map(picIn))) { const p = k && !this.sent.has(k) ? this.art.get(k) : null; if (k && p) { size += p.data.length; this.tell({ t: 'file', id: k, ...p }) } }
    this.tell({ t: 'ops', b, ops })
    return Date.now() + size / 50
  }
  private send() {
    if (!this.started || this.lost || this.flight || !this.host.link()) return
    const e = this.edits()
    this.set({ waiting: e.waiting.length, only: e.only.length })
    if (!e.ops.length) return
    // 한꺼번에 많이 지워진 것(지난 모습으로 되돌리기 · 전체 지우기)은 저절로 보내지 않음 — 사람이 '피그마로 보내기'를 눌러야 숨김
    const gone = e.ops.filter(o => o.t === 'hide')
    if (gone.length > HIDE_MAX && !this.sure) {
      for (const o of gone) this.held.set(o.el, e.keys.get(o.el)!)
      this.host.say(`보드에서 ${gone.length}개가 한꺼번에 지워져 피그마에는 아직 보내지 않았습니다. ‘피그마 연결’에서 보낼지 골라 주세요.`)
      this.send(); return
    }
    // 사진은 만들어진 것부터 몇 장씩 — 나머지는 준비되거나 답이 온 뒤에
    let pics = 0
    const able = e.ops.filter(o => { const k = picIn(o); if (!k || this.sent.has(k)) return true; if (!this.art.get(k)) { this.bake(k, o.el); return false } return ++pics <= PICS_MAX })
    if (!able.length) return
    const ops = able.slice(0, 400)
    this.sure = able.length > 400 && this.sure
    const ids = new Set(ops.map(o => o.el))
    this.flight = { b: Math.random().toString(36).slice(2, 12), keys: new Map([...e.keys].filter(([k]) => ids.has(k))), z: new Map([...e.z].filter(([k]) => ids.has(k))), ops, at: Date.now(), tries: 1 }
    this.flight.at = this.post(this.flight.b, ops)
  }
  /** 연결 전에 고쳐 둔 것을 피그마로 */
  push() { this.held.clear(); this.heldZ.clear(); this.sure = true; this.pump() }
  /** '피그마 내용으로'를 누르기 전에: 보내지 않고 쥐고 있는 것들이 피그마와 어떻게 다른지 (아직 못 보면 null) */
  differences(): DiffItem[] | null {
    const link = this.host.link()
    if (!link || !this.started || this.flight) return null
    const all = this.host.elements(), frames = [...this.base.values()], flat = frames.flatMap(f => f.els)
    if (!flat.length) return []
    const kept = keptImages(all, link.stamp, f => this.host.hasFile(f))
    const sk = figmaToSkeleton({ frames, images: {}, skipped: 0 }, { x: Math.min(...flat.map(e => e.x)) + link.ox, y: Math.min(...flat.map(e => e.y)) + link.oy }, link.stamp, { keepFile: id => kept.get(safeNode(id)), keepDraw: id => all.find(e => e.type === 'freedraw' && linkId(e) === this.elId(id)) as Record<string, unknown> | undefined })
    const incoming = stampIncoming(followMovedFrames(all, this.host.convert(sk.skeleton, sk.textBoxes)))
    return diffLink(all, incoming, link.stamp, e => (this.held.has(e.id) || this.heldZ.has(e.id)) && !!this.known.get(linkId(e))?.live, this.heldZ)
  }
  /** 마지막으로 '피그마 내용으로' 바꾼 것을 되돌림 (또 부르면 그 앞의 것) — 되돌린 것은 다시 쥐고만 있고 피그마로 저절로 보내지 않음 */
  unpull(): number {
    const u = this.undos.pop()
    if (!u) return 0
    const was = new Map(u.was.map(e => [e.id, e])), all = this.host.elements(), byId = new Map(all.map(e => [e.id, e]))
    let n = 0
    const next = all.map(e => {
      const w = was.get(e.id)
      if (!w || u.now.get(e.id) !== e.version) return e
      n++
      const back = { ...w, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2e9) + 1, updated: Date.now() }
      const k = this.known.get(linkId(back))
      this.held.set(e.id, editKey(back, (k ? byId.get(this.elId(k.frame)) : null) ?? null))
      return back
    })
    if (n) {
      const list = u.z.size ? putBack(next, u.order, u.z) : next
      this.host.apply(list)
      this.holdZ(u.z)
      this.send()
    }
    return n
  }
  /** 연결 전에 고쳐 둔 것을 버리고 피그마 내용으로 (보드에만 새로 얹은 것은 그대로 둠) · seen 이 있으면 그중 고른 것만, 본 뒤에 또 고친 것은 빼고 */
  pull(seen?: readonly DiffItem[], picked?: ReadonlySet<string>): boolean {
    const link = this.host.link()
    if (!link || !this.started) return false
    if (this.flight) { this.host.say('앞서 고친 것을 피그마로 보내는 중입니다. 잠시 뒤 다시 눌러 주세요.'); return false }
    const byId = new Map(this.host.elements().map(e => [e.id, e]))
    const back = [...new Set([...this.held.keys(), ...this.heldZ.keys()])].filter(id => byId.has(id) && this.known.get(linkId(byId.get(id)!))?.live && (!seen || (picked?.has(id) && seen.some(d => d.id === id && d.version === byId.get(id)!.version))))
    if (!back.length) { this.host.say('피그마 내용으로 되돌릴 것이 없습니다. 보드에만 있는 것은 그대로 둡니다.'); return false }
    const set = new Set(back), order = this.host.elements().map(e => e.id)
    const z = new Map<string, string>(), zs = back.filter(id => this.heldZ.has(id))
    for (const id of back) { this.held.delete(id); this.heldZ.delete(id) }
    const now = this.restacked()
    for (const id of zs) z.set(id, now.has(id) ? restackKey(now.get(id)!) : '')
    for (const [id, r] of now) if (set.has(id)) z.set(id, restackKey(r))
    this.flight = { b: 'pull', keys: new Map(this.host.elements().filter(e => set.has(e.id)).map(e => { const k = this.known.get(linkId(e))!; return [e.id, editKey(e, byId.get(this.elId(k.frame)) ?? null)] })), z, ops: [], at: Date.now(), tries: 1 }
    this.take({ t: 'snap', full: false, frames: [...this.base.values()], order: [], pics: [], ack: { b: 'pull', map: {}, no: [] } })
    this.undos = [...this.undos.slice(-19), { was: back.map(id => byId.get(id)!), now: new Map(this.host.elements().filter(e => set.has(e.id)).map(e => [e.id, e.version])), order, z: new Set(z.keys()) }]
    this.send()
    return true
  }
  /** 피그마의 지금 모습을 통째로 다시 */
  again() { if (this.status.lead) this.want() }
  close() {
    if (this.closed) return
    this.closed = true
    clearInterval(this.beat)
    if (this.late) clearTimeout(this.late)
    if (this.timer) clearTimeout(this.timer)
    this.room.send(null, { t: 'bye' } satisfies FromBoard)
    this.room.close()
  }
}

// 시험용 가짜 피그마 (플러그인이 쓰는 만큼만) — tests/figma-plugin.test.ts · 화면 확인
/* eslint-disable @typescript-eslint/no-explicit-any */
let seq = 100
const solid = (hex: string) => [{ type: 'SOLID', color: { r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255 } }]
export class Fake {
  id: string; type: string; name: string; parent: any = null; removed = false
  children?: Fake[]; x = 0; y = 0; width = 0; height = 0; rotation = 0; visible = true; locked = false; opacity = 1
  fills: any[] = []; strokes: any[] = []; strokeWeight = 1; cornerRadius = 0; strokeCap = 'NONE'; dashPattern: number[] = []
  layoutMode = 'NONE'; layoutPositioning = 'AUTO'; data: Record<string, string> = {}
  chars = ''; st: any[] = []; textAlignHorizontal = 'LEFT'; lineHeight: any = { unit: 'AUTO' }; list: string | null = null; hasMissingFont = false
  constructor(type: string, p: Partial<Record<string, any>> = {}) {
    this.id = p.id ?? `9:${seq++}`; this.type = type; this.name = p.name ?? type
    if (['FRAME', 'PAGE', 'GROUP', 'SECTION', 'DOCUMENT'].includes(type)) this.children = []
    else delete this.children
    const { children, fill, stroke, text, size, font, ...rest } = p
    Object.assign(this, rest)
    if (fill) this.fills = solid(fill)
    if (stroke) this.strokes = solid(stroke)
    if (type === 'TEXT') { this.st = []; this.base = { fontSize: size ?? 20, fontName: font ?? { family: 'Pretendard', style: 'Regular' }, fontWeight: 400 }; if (text) this.characters = text }
    for (const c of children ?? []) this.appendChild(c)
  }
  base: any = null
  get characters() { return this.chars }
  set characters(v: string) { this.chars = v; const f = this.st[0] ?? { ...this.base, fills: this.fills }; this.st = [...v].length ? Array.from({ length: v.length }, () => f) : []; this.fit() }
  fit() { const ls = this.chars.split('\n'), fs = this.fontSize; if (typeof fs === 'number') { this.width = Math.max(...ls.map(l => l.length)) * fs * 0.6; this.height = ls.length * fs * 1.2 } }
  get fontSize(): any { return this.one('fontSize') } set fontSize(v: any) { this.each(0, 1e9, 'fontSize', v) }
  get fontName(): any { return this.one('fontName') } set fontName(v: any) { this.setRangeFontName(0, 1e9, v) }
  get fontWeight(): any { return this.one('fontWeight') }
  private one(k: string) { const vs = new Set(this.st.map(s => JSON.stringify(s[k]))); return vs.size > 1 ? Symbol('mixed') : (this.st[0] ?? this.base)?.[k] }
  each(a: number, b: number, k: string, v: any) { if (this.base && a === 0) this.base[k] = v; this.st = this.st.map((s, i) => (i >= a && i < b ? { ...s, [k]: v } : s)); this.fit() }
  setRangeFontSize(a: number, b: number, v: number) { this.each(a, b, 'fontSize', v) }
  getRangeFontName() { return this.st[0].fontName }
  insertCharacters(at: number, t: string, how = 'BEFORE') { const f = how === 'BEFORE' ? this.st[at - 1] ?? this.st[at] : this.st[at] ?? this.st[at - 1]; this.chars = this.chars.slice(0, at) + t + this.chars.slice(at); this.st.splice(at, 0, ...Array.from({ length: t.length }, () => f)); this.fit() }
  deleteCharacters(a: number, b: number) { this.chars = this.chars.slice(0, a) + this.chars.slice(b); this.st.splice(a, b - a); this.fit() }
  getStyledTextSegments(keys: string[]) {
    const val = (i: number, k: string) => (k === 'listOptions' ? { type: this.list ?? 'NONE' } : k === 'indentation' ? (this.list ? 1 : 0) : k === 'fills' ? this.fills : k === 'lineHeight' ? this.lineHeight : this.st[i][k])
    const out: any[] = []
    for (let i = 0; i < this.chars.length; i++) { const v = Object.fromEntries(keys.map(k => [k, val(i, k)])), s = JSON.stringify(v), l = out[out.length - 1]; if (l && l.s === s) l.end = i + 1; else out.push({ s, ...v, start: i, end: i + 1 }) }
    return out
  }
  get abs(): { x: number; y: number } { const p = this.parent?.abs ?? { x: 0, y: 0 }; return { x: p.x + this.x, y: p.y + this.y } }
  get relativeTransform() { const a = this.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[c, s, this.x], [-s, c, this.y]] }
  get absoluteTransform(): number[][] { const q = this.relativeTransform, p = this.parent && this.type !== 'PAGE' ? this.parent.absoluteTransform : null; return !p || this.parent.type === 'DOCUMENT' ? q : [0, 1].map(i => [p[i][0] * q[0][0] + p[i][1] * q[1][0], p[i][0] * q[0][1] + p[i][1] * q[1][1], p[i][0] * q[0][2] + p[i][1] * q[1][2] + p[i][2]]) }
  get absoluteBoundingBox() {
    if (this.type === 'PAGE') return null
    const m = this.absoluteTransform, ps = [[0, 0], [this.width, 0], [0, this.height], [this.width, this.height]].map(([x, y]) => [m[0][0] * x + m[0][1] * y + m[0][2], m[1][0] * x + m[1][1] * y + m[1][2]])
    const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys)
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
  }
  insertChild(i: number, c: Fake) { const kids = c.parent === this ? this.children!.filter(k => k !== c) : this.children!; if (i > kids.length) throw new Error('Cannot insert node at index greater than the number of existing siblings'); this.appendChild(c); this.children!.pop(); this.children!.splice(i, 0, c) }
  setRangeFontName(a: number, b: number, v: any) { this.each(a, b, 'fontName', v); this.each(a, b, 'fontWeight', /bold|black/i.test(v.style) ? 700 : 400) }
  setRangeLineHeight(_a: number, _b: number, v: any) { this.lineHeight = v }
  appendChild(c: Fake) { c.parent?.children?.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children!.push(c) }
  remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); this.removed = true; this.parent = null }
  resize(w: number, h: number) { if (this.net) { const kx = this.width ? w / this.width : 1, ky = this.height ? h / this.height : 1; this.net = { ...this.net, vertices: this.net.vertices.map((v: any) => ({ ...v, x: v.x * kx, y: v.y * ky })) } } this.width = w; this.height = h }
  net: any = null
  get vectorNetwork() { return this.net }
  async setVectorNetworkAsync(v: any) { this.net = v; this.width = Math.max(...v.vertices.map((p: any) => p.x)); this.height = Math.max(...v.vertices.map((p: any) => p.y)) }
  paths: any[] = []
  get vectorPaths() { return this.paths }
  set vectorPaths(v: any[]) { this.paths = v; const ns = v[0].data.match(/-?[\d.]+/g).map(Number); this.width = Math.max(...ns.filter((_: number, i: number) => i % 2 === 0)); this.height = Math.max(...ns.filter((_: number, i: number) => i % 2)) }
  rescale(k: number) { this.width *= k; this.height *= k; for (const c of this.children ?? []) { c.x *= k; c.y *= k; c.rescale(k) } }
  findOne(f: (n: Fake) => boolean): Fake | null { for (const c of this.children ?? []) { if (f(c)) return c; const g = c.findOne(f); if (g) return g } return null }
  setSharedPluginData(_: string, k: string, v: string) { this.data[k] = v }
  getSharedPluginData(_: string, k: string) { return this.data[k] ?? '' }
  async loadAsync() {}
  async exportAsync() { return new Uint8Array([137, 80, 78, 71, 1]) }
  hear: ((e: any) => void)[] = []
  on(_: string, f: any) { this.hear.push(f) }
  off(_: string, f: any) { this.hear = this.hear.filter(h => h !== f) }
}
/** 가짜 피그마 하나 · poke(노드, 바뀐 칸) = 피그마에서 사람이 고쳤다고 알림 */
export function fakeFigma(page: Fake, key = 'rtWIhgScUBgrE114JCTlVd') {
  const root = new Fake('DOCUMENT', { id: '0:0', name: '시험 파일', children: [page] })
  root.parent = null
  const add = (n: Fake) => { page.appendChild(n); return n }
  return {
    fileKey: key as string | undefined, root, log: [] as string[],
    async getNodeByIdAsync(id: string) { return root.findOne(n => n.id === id) },
    async loadFontAsync(f: any) { if (f.family === '없는글꼴' || (f.family === '굵기없음' && f.style !== 'Regular')) throw new Error('font could not be loaded') },
    createText() { return add(new Fake('TEXT', { fill: '#000000' })) }, createRectangle() { return add(new Fake('RECTANGLE', { width: 100, height: 100 })) },
    createEllipse() { return add(new Fake('ELLIPSE', { width: 100, height: 100 })) }, createVector() { return add(new Fake('VECTOR')) }, createLine() { return add(new Fake('LINE', { width: 100 })) },
    async saveVersionHistoryAsync(t: string) { this.log.push(t) }, commitUndo() {},
    /** 넣은 사진들 (번호 → 내용) */
    images: new Map<string, Uint8Array>(),
    createImage(b: Uint8Array) { if (!(b instanceof Uint8Array) || !b.length) throw new Error('Image is not valid'); const hash = `img${this.images.size + 1}`; this.images.set(hash, b); return { hash } },
    base64Decode(s: string) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)) },
    base64Encode(b: Uint8Array) { return btoa(String.fromCharCode(...b)) },
    poke(node: Fake, properties: string[], type = 'PROPERTY_CHANGE') { for (const f of page.hear) f({ nodeChanges: [{ type, id: node.id, node, properties }] }) },
  }
}
export function samplePage() {
  const page = new Fake('PAGE', { id: '0:1', name: '연결 시험' })
  const a = new Fake('FRAME', { id: '1:2', name: '표지', x: 100, y: 200, width: 1920, height: 1080, fill: '#ffffff', children: [
    new Fake('FRAME', { id: '1:3', name: '카드', x: 100, y: 100, width: 600, height: 300, fill: '#eeeeee', children: [
      new Fake('TEXT', { id: '1:4', x: 40, y: 40, size: 40, fill: '#111111', text: '팝업 소개' }),
      new Fake('RECTANGLE', { id: '1:5', x: 40, y: 150, width: 200, height: 80, fill: '#ffcc00' }),
    ] }),
    new Fake('TEXT', { id: '1:6', x: 100, y: 500, size: 30, fill: '#222222', text: '아래 글' }),
  ] })
  const b = new Fake('FRAME', { id: '1:10', name: '둘째', x: 2200, y: 200, width: 1920, height: 1080, fill: '#ffffff', children: [new Fake('TEXT', { id: '1:11', x: 50, y: 50, size: 30, fill: '#222222', text: '둘째 글' })] })
  page.appendChild(a); page.appendChild(b)
  return page
}

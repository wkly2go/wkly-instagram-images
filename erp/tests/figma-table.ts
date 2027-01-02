// 시험용: 보드(BridgeSession)와 플러그인(FigmaSide)을 가짜 피그마로 이어 한 바퀴 돌려 봄
import { FigmaSide } from '../figma-plugin/bridge.ts'
import { fakeFigma, samplePage } from './fake-figma.ts'
import { BridgeSession, type BridgeHost } from '../src/lib/figmaBridgeBoard.ts'
import { PLUGIN_V } from '../src/lib/figmaBridge.ts'
import { placeTexts, type TextBox } from '../src/lib/figmaToBoard.ts'
import { linkPrefix, safeNode, type FigmaLink, type LEl } from '../src/lib/figmaLink.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const wait = (ms = 0) => new Promise(r => setTimeout(r, ms))
export const setup = () => { const page = samplePage(), f = fakeFigma(page); return { page, f, n: (id: string) => page.findOne(x => x.id === id)! } }
/** 손그림 윤곽선: 점들을 감싸는 상자에서 2씩 넓힌 것 (편집기의 꼴과 같게 M … Q … L … Z) */
export const outlineOf = (e: LEl) => `M -2 -2 Q ${e.width / 2} -2 ${e.width + 2} -2 ${e.width + 2} ${e.height / 2} ${e.width + 2} ${e.height + 2} -2 ${e.height + 2} -2 ${e.height + 2} L -2 -2 Z`
const open = new Set<() => void>()
export const closeTables = () => { for (const f of open) f(); open.clear() }
export function table(o: { first?: (els: LEl[]) => void; v?: number } = {}) {
  const { page, f, n } = setup()
  const link = { stamp: 'L1test00', key: f.fileKey!, title: '시험 파일', page: '연결 시험', nodes: [], ox: 0, oy: 0 } as unknown as FigmaLink
  const P = linkPrefix(link.stamp)
  let els: LEl[] = [], free = true
  const said: string[] = []
  let hearBoard: (from: string, m: any) => void = () => {}
  const side = new FigmaSide(f, m => queueMicrotask(() => hearBoard('plug', JSON.parse(JSON.stringify(m)))))
  const size = (ps: [number, number][]) => { const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]); return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) } }
  const convert = (sk: Record<string, any>[], boxes: Record<string, TextBox>): LEl[] => {
    const home = new Map<string, string>()
    for (const s of sk) if (s.type === 'frame') for (const c of s.children) home.set(c, s.id)
    const els = sk.map(s => ({ version: 1, versionNonce: 1, isDeleted: false, frameId: home.get(s.id) ?? null, textAlign: 'left', ...s, width: s.width ?? String(s.text ?? '').length * (s.fontSize ?? 1) * 0.6, height: s.height ?? (s.fontSize ?? 1) * 1.2, customData: s.customData ?? null, ...(s.points ? size(s.points) : {}) }) as unknown as LEl & { type: string })
    return placeTexts(els, Object.fromEntries(Object.entries(boxes).filter(([, b]) => b.turn)))
  }
  const hits = { n: 0 }, seen: boolean[] = []
  const host: BridgeHost = {
    me: 'board', link: () => link, elements: () => els, hasFile: () => true, addFiles() {}, convert, outline: e => outlineOf(e), free: () => free, focus: () => true, changed() { seen.push(s?.status.live ?? false) },
    picture: async e => ({ mime: 'image/jpeg', data: btoa(`사진 ${e.fileId}`.replace(/[^\x20-\x7e]/g, '')) }), applied() { hits.n++ },
    apply(next) { els = [...next]; s.touched() }, frames(x) { link.nodes = x as any }, say: t => said.push(t),
  }
  const s = new BridgeSession(host, on => { hearBoard = on; return { send: (_to, m: any) => { if (m.t !== 'here' && m.t !== 'bye') queueMicrotask(() => void side.hear(JSON.parse(JSON.stringify(m)))) }, close() {} } })
  const id = (raw: string) => P + safeNode(raw), get = (raw: string) => els.find(e => e.id === id(raw))!
  const edit = (i: string, p: Partial<LEl>) => { els = els.map(e => (e.id === i ? { ...e, ...p, version: e.version + 1 } : e)); s.touched() }
  open.add(() => { s.close(); side.stop() })
  return { convert, shuffle: (fn: (els: LEl[]) => LEl[]) => { els = fn(els); s.touched() }, seen, say: (m: any) => hearBoard('plug', m), hits, page, f, n, side, s, said, id, get, edit, els: () => els, add: (e: LEl) => { els = [...els, e]; s.touched() }, setFree: (v: boolean) => { free = v },
    start: async () => { hearBoard('plug', { t: 'hi', name: '보아', lead: 'board', v: o.v ?? PLUGIN_V }); await wait(20); if (o.first) { o.first(els) } }, stop: () => { s.close(); side.stop() } }
}

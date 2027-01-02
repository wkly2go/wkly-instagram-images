// 위클리 보드 편집기 ↔ 피그마 플러그인 양방향 연결을 켜고 끄는 곳 (진행은 lib/figmaBridgeBoard.ts · 2027-01-02)
import { useCallback, useEffect, useRef, useState } from 'react'
import { BridgeSession, type BridgeHost, type BridgeStatus, type OpenBridge } from '../lib/figmaBridgeBoard'
import { turnBridge } from '../lib/figmaBridge'
import type { FigmaLink, LEl } from '../lib/figmaLink'

/** 주고받은 시각은 이 간격으로만 저장함 (고칠 때마다 저장하지 않게 · 처음 것은 바로, 잇따른 것은 모아서 마지막 시각) */
const STAMP_MS = 15_000
/** 지금 손으로 하고 있는 일이 없음 */
export interface BridgeApp { selectedElementIds?: Record<string, boolean>; selectedElementsAreBeingDragged?: boolean; isResizing?: boolean; isRotating?: boolean; editingTextElement?: unknown; newElement?: unknown; resizingElement?: unknown }
const idle = (a: BridgeApp | undefined) => !a || !(a.selectedElementsAreBeingDragged || a.isResizing || a.isRotating || a.editingTextElement || a.newElement || a.resizingElement)
export interface BridgeBoard { elements(): readonly LEl[]; app(): BridgeApp | undefined; hasFile(id: string): boolean; addFiles: BridgeHost['addFiles']; convert: BridgeHost['convert']; outline: NonNullable<BridgeHost['outline']>; apply: BridgeHost['apply']; picture: NonNullable<BridgeHost['picture']> }

export function useFigmaBridge(o: {
  on: boolean; open: (() => Promise<OpenBridge>) | undefined; links: FigmaLink[]; board: BridgeBoard; ready: () => Promise<unknown>
  save: (change: (l: FigmaLink[]) => FigmaLink[]) => void; say: (t: string) => void
  /** 이어져 있던 플러그인이 나감 (그때부터는 살피기가 이어받음) */
  lost: (stamp: string) => void
}) {
  const [status, setStatus] = useState<Record<string, BridgeStatus>>({})
  const cur = useRef(o)
  cur.current = o
  const sessions = useRef(new Map<string, { code: string; s: BridgeSession }>())
  const stamps = useRef(new Map<string, { at: string; timer: number }>())
  /** '마지막 적용' — 여럿이 보는 연결에 함께 적음 */
  const applied = useCallback((stamp: string) => {
    const put = (at: string) => cur.current.save(ls => ls.map(l => (l.stamp === stamp ? { ...l, applied_at: at } : l)))
    const at = new Date().toISOString(), was = stamps.current.get(stamp)
    if (was) { was.at = at; return }
    const mine = { at, timer: window.setTimeout(() => { stamps.current.delete(stamp); if (mine.at !== at) put(mine.at) }, STAMP_MS) }
    stamps.current.set(stamp, mine)
    put(at)
  }, [])
  const last = useRef<{ els: unknown; free: boolean }>({ els: null, free: true })
  const pairs = o.on && o.open ? o.links.filter(l => l.bridge && !l.bridge.off).map(l => `${l.stamp} ${l.bridge!.code}`).join('\n') : ''
  useEffect(() => {
    let alive = true
    const want = new Map(pairs.split('\n').filter(Boolean).map(p => p.split(' ') as [string, string]))
    for (const [stamp, v] of sessions.current) if (want.get(stamp) !== v.code) { v.s.close(); sessions.current.delete(stamp); setStatus(p => { const q = { ...p }; delete q[stamp]; return q }) }
    // 글꼴이 준비된 뒤에 — 글 폭을 재어 놓으므로
    if (want.size) void Promise.all([cur.current.open!(), cur.current.ready().catch(() => undefined)]).then(([open]) => {
      if (!alive) return
      for (const [stamp, code] of want) {
        if (sessions.current.has(stamp)) continue
        const me = `b-${Math.random().toString(36).slice(2, 12)}`
        const host: BridgeHost = {
          me, link: () => cur.current.links.find(l => l.stamp === stamp),
          elements: () => cur.current.board.elements(), hasFile: f => cur.current.board.hasFile(f), addFiles: f => cur.current.board.addFiles(f),
          convert: (s, b) => cur.current.board.convert(s, b), outline: e => cur.current.board.outline(e), apply: e => cur.current.board.apply(e), picture: e => cur.current.board.picture(e), free: () => idle(cur.current.board.app()),
          frames: nodes => cur.current.save(ls => ls.map(l => (l.stamp === stamp ? { ...l, nodes } : l))),
          say: t => cur.current.say(t), focus: () => document.hasFocus(),
          applied: () => applied(stamp),
          changed: () => {
            const s = sessions.current.get(stamp)?.s
            if (!s) return
            setStatus(p => ({ ...p, [stamp]: s.status }))
            if (was && !s.status.live) cur.current.lost(stamp)
            was = s.status.live
          },
        }
        let was = false
        sessions.current.set(stamp, { code, s: new BridgeSession(host, on => open(code, me, on)) })
      }
    }, () => cur.current.say('양방향 연결을 켜지 못했습니다. 화면을 새로고침해 주세요.'))
    return () => { alive = false }
  }, [pairs, applied])
  useEffect(() => { const all = sessions.current, t = stamps.current; return () => { for (const v of t.values()) window.clearTimeout(v.timer); t.clear(); for (const v of all.values()) v.s.close(); all.clear() } }, [])
  /** 편집기가 바뀔 때마다 부름 (바뀐 것이 없으면 바로 지나감) */
  const notice = useCallback((els: unknown, app: BridgeApp | undefined) => {
    if (!sessions.current.size) return
    const free = idle(app)
    if (els === last.current.els && free === last.current.free) return
    last.current = { els, free }
    for (const v of sessions.current.values()) v.s.touched()
  }, [])
  const live = useCallback((stamp: string) => !!sessions.current.get(stamp)?.s.status.live, [])
  const session = useCallback((stamp: string) => sessions.current.get(stamp)?.s, [])
  const act = useCallback((stamp: string, what: 'push' | 'pull' | 'again') => sessions.current.get(stamp)?.s[what](), [])
  /** 켜고 끄기 — 껐다 켜도 번호는 그대로(피그마에 넣어 둔 번호를 다시 쓸 수 있게), fresh 일 때만 새 번호 */
  const turn = useCallback((stamp: string, on: boolean, fresh = false) => {
    // 먼저 통로를 닫음 — 연결을 끊으며 지우는 것이 피그마로 가지 않게
    const gone = !on && !!sessions.current.get(stamp)?.s.status.live
    if (!on) { const v = sessions.current.get(stamp); if (v) { v.s.close(); sessions.current.delete(stamp); setStatus(p => { const q = { ...p }; delete q[stamp]; return q }) } }
    cur.current.save(ls => ls.map(l => (l.stamp === stamp ? turnBridge(l, on, fresh) : l)))
    if (gone) cur.current.lost(stamp)
  }, [])
  return { status, notice, live, act, turn, session }
}

/** 플러그인 묶음(.zip) — 서버 주소와 공개 키를 받을 때 넣음 (저장소에 적지 않음) */
export async function pluginZip(): Promise<Blob> {
  const url = String(import.meta.env.VITE_SUPABASE_URL ?? ''), key = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
  const { zipSync, strToU8 } = await import('fflate')
  const names = ['manifest.json', 'code.js', 'ui.html']
  const files = await Promise.all(names.map(async n => {
    const r = await fetch(`/figma-plugin/${n}`, { cache: 'no-cache' })
    if (!r.ok) throw new Error('플러그인을 받지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
    const t = (await r.text()).replaceAll('__WKLY_SB_URL__', url).replaceAll('__WKLY_SB_WSS__', url.replace(/^http/, 'ws')).replaceAll('__WKLY_SB_KEY__', key)
    return [`위클리보드-피그마/${n}`, strToU8(t)] as const
  }))
  return new Blob([zipSync(Object.fromEntries(files)) as Uint8Array<ArrayBuffer>], { type: 'application/zip' })
}

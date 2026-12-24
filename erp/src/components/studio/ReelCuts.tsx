// 릴스 장면의 컷 시간표 (2026-12-24 대표 '켄바처럼 완벽하게'): 끌어서 순서 바꾸기, 사이를 끌어 길이 맞추기, 나누기 · 복사 · 빼기, 촬영본에서 쓸 구간 고르기
//  - 장면의 길이는 멘트가 정하므로 두 컷 사이를 끌면 한쪽이 길어진 만큼 다른 쪽이 짧아진다. 맨 끝을 끌면 장면이 길어진다
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { Copy, Plus, RefreshCw, Scissors, Trash2 } from 'lucide-react'
import { seconds } from '../../lib/studio/reelDraw'
import { canSplit, copyShot, dropShot, FPS, MAX_SHOTS, moveShot, rollCut, setSeconds, showAll, shown, splitShot, type BlockTime, type ReelPlan } from '../../lib/studio/reelEdit'

type Change = (fn: (p: ReelPlan) => ReelPlan, tag?: string) => void
type Drag = { kind: 'cut' | 'edge'; i: number; x: number; from: ReelPlan; time: BlockTime; tag: string; on: boolean; wide: number }

export function ReelCuts({ plan, n, time, picked, head, frame, thumb, onPick, onSeek, change, onAdd, onSwap }: {
  plan: ReelPlan; n: number; time: BlockTime; picked: number; /** 재생 위치 막대 */ head: RefObject<HTMLElement>; frame: () => number
  thumb: (clip: number, at: number) => ReactNode; onPick: (i: number) => void; onSeek: (f: number) => void; change: Change; onAdd: () => void; onSwap: () => void
}) {
  const row = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null), turn = useRef(0)
  const [slot, setSlot] = useState<number | null>(null)
  const [moved, setMoved] = useState<{ i: number; dx: number } | null>(null)
  const block = plan.blocks[n], cuts = time.cuts, all = time.end - time.start
  const begin = (e: PointerEvent, kind: Drag['kind'], i: number) => {
    if (e.button) return
    e.stopPropagation()
    drag.current = { kind, i, x: e.clientX, from: plan, time, tag: `drag-cut${++turn.current}`, on: false, wide: row.current!.clientWidth }
    row.current!.setPointerCapture(e.pointerId)
    row.current!.focus({ preventScroll: true })
    if (kind === 'cut') onPick(i)
  }
  /** 끄는 곳이 몇 번째 자리인가 (0 ~ 컷 수) */
  const slotAt = (x: number) => { const r = row.current!.getBoundingClientRect(), f = (x - r.left) / r.width * all; return cuts.filter(c => c.at - time.start + c.frames / 2 < f).length }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.on && Math.abs(dx) < 5) return
    d.on = true
    if (d.kind === 'cut') { if (cuts.length > 1) { setMoved({ i: d.i, dx }); setSlot(slotAt(e.clientX)) } return }
    const by = dx / d.wide * (d.time.end - d.time.start) / FPS, end = d.i === d.time.cuts.length - 1
    change(() => (end ? setSeconds(d.from, n, d.i, shown(d.time, d.i) + by, d.time) : rollCut(d.from, n, d.i, by, d.time)), d.tag)
  }
  const up = () => {
    const d = drag.current
    drag.current = null; setSlot(null); setMoved(null)
    // 누르기만 했으면 그 자리로 재생 위치를 옮긴다
    if (d && !d.on && d.kind === 'cut') { const r = row.current!.getBoundingClientRect(); onSeek(time.start + (d.x - r.left) / r.width * all); return }
    if (!d?.on || d.kind !== 'cut' || slot == null) return
    const to = slot > d.i ? slot - 1 : slot
    if (to !== d.i) { change(p => moveShot(p, n, d.i, to)); onPick(to) }
  }
  const split = () => { const f = Math.round(frame()); if (!canSplit(block, time, picked, f)) return; change(p => splitShot(p, n, picked, f, time)); onPick(picked + 1) }
  const copy = () => { if (block.shots.length >= MAX_SHOTS) return; change(p => showAll(copyShot(p, n, picked), n)); onPick(picked + 1) }
  const drop = () => { if (block.shots.length < 2) return; change(p => dropShot(p, n, picked)); onPick(Math.max(0, picked - 1)) }
  const keys = (e: KeyboardEvent) => {
    const cmd = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), done = () => { e.preventDefault(); e.stopPropagation() }
    if (cmd && key === 'd') { done(); copy() }
    else if (cmd) return
    else if (key === 's') { done(); split() }
    else if (e.key === 'Delete' || e.key === 'Backspace') { done(); drop() }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      done()
      const to = picked + (e.key === 'ArrowLeft' ? -1 : 1)
      if (to < 0 || to >= block.shots.length) return
      if (e.altKey) change(p => moveShot(p, n, picked, to))
      onPick(to)
    }
  }
  const cut = cuts[picked], hidden = block.shots.length - cuts.length
  return (
    <section className="rc" aria-label="이 장면의 컷">
      <div className="rc-bar">
        <Tool label="나누기" hint="재생 위치에서 둘로 나누기 (S)" onClick={split}><Scissors size={15} /></Tool>
        <Tool label="복사" hint="같은 컷 하나 더 (Ctrl D)" off={block.shots.length >= MAX_SHOTS} onClick={copy}><Copy size={15} /></Tool>
        <Tool label="영상 바꾸기" hint="다른 촬영 영상으로" onClick={onSwap}><RefreshCw size={15} /></Tool>
        <Tool label="빼기" hint="이 컷 빼기 (Delete)" off={block.shots.length < 2} onClick={drop}><Trash2 size={15} /></Tool>
        <Tool label="컷 더하기" hint="촬영 영상을 골라 뒤에 더하기" off={block.shots.length >= MAX_SHOTS} onClick={onAdd}><Plus size={15} /></Tool>
      </div>
      <div ref={row} className="rc-row" tabIndex={0} role="group" aria-label={`컷 ${cuts.length}개. 화살표로 고르고 Alt 와 화살표로 순서를 바꿉니다`} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setSlot(null); setMoved(null) }} onKeyDown={keys}>
        {cuts.map((c, i) => { const many = Math.max(1, Math.min(6, Math.round(c.frames / all * 9))); return (
          <button key={i} type="button" tabIndex={-1} className={`rc-cut${i === picked ? ' on' : ''}`} aria-pressed={i === picked} aria-label={`${i + 1}번 컷 ${seconds(Math.round(shown(time, i) * FPS))}`} style={{ flexGrow: c.frames, transform: moved?.i === i ? `translateX(${moved.dx}px)` : undefined, zIndex: moved?.i === i ? 3 : undefined }}
            onPointerDown={e => begin(e, 'cut', i)}
            onClick={e => { if (!e.detail) onPick(i) }}>
            <span className="rc-film">{Array.from({ length: many }, (_, k) => <i key={k}>{thumb(c.shot.clip, c.start + (k + 0.5) / many * c.frames / FPS * c.speed)}</i>)}</span>
            <span className="rc-time">{seconds(Math.round(shown(time, i) * FPS))}</span>
          </button>) })}
        {cuts.map((c, i) => <i key={i} className={`rc-edge${i === cuts.length - 1 ? ' end' : ''}`} style={{ left: `${(c.at + c.frames - time.start) / all * 100}%` }} title={i === cuts.length - 1 ? '끌어서 장면 길이 늘이기' : '끌어서 두 컷의 길이 맞추기'} onPointerDown={e => begin(e, 'edge', i)} />)}
        {slot != null && moved && slot !== moved.i && slot !== moved.i + 1 && <i className="rc-slot" style={{ left: `${(slot < cuts.length ? cuts[slot].at - time.start : all) / all * 100}%` }} />}
        <i ref={head} className="rc-head" />
      </div>
      {hidden > 0 && <p className="rv-sub rc-more">멘트가 짧아 컷 {hidden}개는 나오지 않습니다. <button type="button" className="rc-tool" onClick={() => change(p => showAll(p, n))}>장면을 늘여 모두 나오게</button></p>}
      {cut && cut.speed < 0.6 && <p className="rv-sub">촬영 영상이 이 컷보다 짧아 느리게 재생됩니다.</p>}
    </section>
  )
}

function Tool({ label, hint, off, onClick, children }: { label: string; hint: string; off?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="rc-tool" title={hint} disabled={off} onClick={onClick}>{children}<span>{label}</span></button>
}

/** 촬영본 전체를 펼쳐 놓고 쓸 구간을 끌어서 고른다 */
export function ReelTrim({ length, start, used, thumb, onChange }: { length: number; start: number; /** 이 컷이 쓰는 촬영본의 길이(초) */ used: number; thumb: (at: number) => ReactNode; onChange: (start: number) => void }) {
  const at = useRef<HTMLDivElement>(null), grab = useRef<number | null>(null)
  const most = Math.max(0, length - used), from = Math.min(start, most)
  const put = (v: number) => onChange(Math.round(Math.min(most, Math.max(0, v)) * 100) / 100)
  const where = (e: PointerEvent) => { const r = at.current!.getBoundingClientRect(); return (e.clientX - r.left) / r.width * length }
  return (
    <div className="rc-trim">
      <span className="re-between">촬영본에서 쓸 구간<span>{from.toFixed(1)}~{Math.min(length, from + used).toFixed(1)}초 / {length.toFixed(1)}초</span></span>
      <div ref={at} role="slider" tabIndex={0} aria-label="촬영본에서 쓸 구간" aria-valuemin={0} aria-valuemax={Math.round(most * 10) / 10} aria-valuenow={Math.round(from * 10) / 10} aria-valuetext={`${from.toFixed(1)}초부터`} aria-disabled={most < 0.05 || undefined}
        onPointerDown={e => { if (e.button) return; const v = where(e); e.currentTarget.setPointerCapture(e.pointerId); if (v < from || v > from + used) { put(v - used / 2); grab.current = used / 2 } else grab.current = v - from }}
        onPointerMove={e => { if (grab.current != null) put(where(e) - grab.current) }} onPointerUp={() => { grab.current = null }} onPointerCancel={() => { grab.current = null }}
        onKeyDown={e => { const by = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key]; if (by) { e.preventDefault(); put(from + by * (e.shiftKey ? 10 : 1)) } }}>
        <span className="rc-film">{Array.from({ length: 7 }, (_, k) => <i key={k}>{thumb((k + 0.5) / 7 * length)}</i>)}</span>
        <i className="rc-off" style={{ left: 0, width: `${from / length * 100}%` }} /><i className="rc-off" style={{ left: `${Math.min(100, (from + used) / length * 100)}%`, right: 0 }} />
        <i className="rc-win" style={{ left: `${from / length * 100}%`, width: `${Math.min(100, used / length * 100)}%` }} />
      </div>
      {most < 0.05 && <span className="rv-sub">이 영상은 처음부터 끝까지 모두 쓰고 있습니다.</span>}
    </div>
  )
}

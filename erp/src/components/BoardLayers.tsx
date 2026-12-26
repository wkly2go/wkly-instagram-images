// 화이트보드 레이어 목록 (2026-12-19 대표 '피그마와 동일한 사용성') — 피그마 왼쪽 '레이어' 칸처럼
//  - 페이지(프레임 · 섹션)마다 안의 요소를 위에 놓인 것부터 · 누르면 고름(Shift = 여러 개) · 페이지 이름을 누르면 그 페이지로
//  - 이름을 두 번 누르면 이름 붙이기 · 잠금 · 한 칸 앞으로 / 뒤로. 계산은 lib/boardLayers.ts
import { useState, type DragEvent } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, LockOpen, Presentation, X } from 'lucide-react'
import type { LayerGroup } from '../lib/boardLayers'

export function BoardLayers({ groups, selected, readOnly, onSelect, onGo, onLock, onMove, onDrop, onHide, onRename, onFind, onReplace, onSlides, onClose }: {
  groups: LayerGroup[]
  selected: readonly string[]
  readOnly: boolean
  onSelect: (id: string, add: boolean) => void
  onGo: (frameId: string) => void
  onLock: (id: string, locked: boolean) => void
  onMove: (id: string, dir: 'up' | 'down') => void
  onDrop: (id: string, target: string | null) => void
  onHide: (id: string, hidden: boolean) => void
  /** 글 찾기 → 그 글이 든 요소 · 몇 군데인지 */
  onFind: (q: string) => { roots: string[]; n: number }
  onReplace: (q: string, to: string) => number
  onRename: (id: string, name: string) => void
  onSlides: () => void
  onClose: () => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const sel = new Set(selected)
  const [q, setQ] = useState('')
  const [to, setTo] = useState('')
  const [said, setSaid] = useState('')
  const found = q.trim() ? onFind(q) : null
  const hit = new Set(found?.roots ?? [])
  const shown = found ? groups.map(g => ({ ...g, rows: g.rows.filter(r => hit.has(r.id)), more: 0 })).filter(g => g.rows.length) : groups
  // 끌어서 순서 바꾸기 (같은 프레임 안에서만)
  const [drag, setDrag] = useState<{ id: string; group: string | null } | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const dropOn = (g: string | null, key: string, target: string | null) => ({
    onDragOver: (e: DragEvent) => { if (drag && drag.group === g) { e.preventDefault(); setOver(key) } },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (drag && drag.group === g) onDrop(drag.id, target); setDrag(null); setOver(null) },
  })
  const total = groups.reduce((n, g) => n + g.rows.length + g.more, 0)
  const nameBox = (id: string, label: string) => (
    <input className="layer-name-in" defaultValue={label} autoFocus maxLength={60} aria-label="이름"
      onBlur={e => { setEditing(null); if (e.target.value.trim() !== label) onRename(id, e.target.value) }}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null) }} />
  )
  return (
    <aside className="slide-panel layer-panel" aria-label="레이어 목록">
      <div className="slide-panel-head">
        <b>레이어 {total}</b>
        <button type="button" className="icon-btn" onClick={onSlides} title="슬라이드 목록으로" aria-label="슬라이드 목록으로"><Presentation size={14} /></button>
        <button type="button" className="icon-btn" onClick={onClose} title="레이어 목록 닫기" aria-label="레이어 목록 닫기"><X size={14} /></button>
      </div>
      <div className="layer-find">
        <input type="search" className="input" value={q} onChange={e => { setQ(e.target.value); setSaid('') }} onKeyDown={e => e.stopPropagation()} placeholder="보드의 글 찾기" aria-label="보드의 글 찾기" />
        {found && !readOnly && <div className="layer-swap">
          <input className="input" value={to} onChange={e => setTo(e.target.value)} onKeyDown={e => e.stopPropagation()} placeholder="바꿀 글" aria-label="바꿀 글" />
          <button type="button" className="btn btn-outline btn-sm" disabled={!found.n} onClick={() => { const n = onReplace(q, to); setSaid(n ? `글 ${n}개를 바꿨습니다. Ctrl+Z 로 되돌립니다.` : '잠긴 글이라 바꾸지 않았습니다.') }}>모두 바꾸기</button>
        </div>}
        {found && <p className="layer-said" role="status">{said || (found.n ? `${found.n}곳에 있습니다.` : '찾는 글이 없습니다.')}</p>}
      </div>
      <div className="layer-list">
        {shown.map(g => (
          <section key={g.id ?? 'loose'} className="layer-group">
            <h6 className={g.id && sel.has(g.id) ? 'on' : ''}>
              {editing === g.id && g.id ? nameBox(g.id, g.label) : (
                <button type="button" className="layer-frame" disabled={!g.id} onClick={() => g.id && onGo(g.id)} onDoubleClick={() => g.id && !readOnly && setEditing(g.id)}
                  title={g.id ? `${g.label} 로 이동 · 두 번 누르면 이름 고치기` : '어느 프레임에도 들지 않은 요소'}>
                  <i>{g.section ? '섹션' : g.id ? '프레임' : ''}</i>{g.label}
                </button>
              )}
              <span className="layer-count">{g.rows.length + g.more}</span>
            </h6>
            <ul>
              {g.rows.map((r, i) => (
                <li key={r.id} className={`${sel.has(r.id) ? 'on' : ''}${r.hidden ? ' off' : ''}${over === r.id ? ' over' : ''}`} draggable={!readOnly && !found && editing !== r.id}
                  onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-layer', r.id); setDrag({ id: r.id, group: g.id }) }} onDragEnd={() => { setDrag(null); setOver(null) }} {...dropOn(g.id, r.id, r.id)}>
                  {editing === r.id ? nameBox(r.id, r.label) : (
                    <button type="button" className="layer-row" onClick={e => onSelect(r.id, e.shiftKey || e.metaKey || e.ctrlKey)} onDoubleClick={() => !readOnly && setEditing(r.id)}
                      title={`${r.kind} · 누르면 고름 (Shift = 여러 개) · 두 번 누르면 이름 붙이기`}>
                      {r.label !== r.kind && <i>{r.kind}</i>}<span>{r.label}</span>
                    </button>
                  )}
                  {!readOnly && <span className="layer-acts">
                    <button type="button" onClick={() => onMove(r.id, 'up')} disabled={i === 0} title="한 칸 앞으로 (위에 놓임)" aria-label="한 칸 앞으로"><ArrowUp size={11} /></button>
                    <button type="button" onClick={() => onMove(r.id, 'down')} disabled={i === g.rows.length - 1 && !g.more} title="한 칸 뒤로 (아래에 놓임)" aria-label="한 칸 뒤로"><ArrowDown size={11} /></button>
                    <button type="button" className={r.hidden ? 'on' : ''} onClick={() => onHide(r.id, !r.hidden)} title={r.hidden ? '보이기' : '숨기기 — 그림 · PDF 에서도 빠짐'} aria-label={r.hidden ? '보이기' : '숨기기'} aria-pressed={r.hidden}>{r.hidden ? <EyeOff size={11} /> : <Eye size={11} />}</button>
                    <button type="button" disabled={r.hidden} className={r.locked ? 'on' : ''} onClick={() => onLock(r.id, !r.locked)} title={r.locked ? '잠금 풀기' : '잠그기 — 실수로 움직이지 않게'} aria-label={r.locked ? '잠금 풀기' : '잠그기'} aria-pressed={r.locked}>{r.locked ? <Lock size={11} /> : <LockOpen size={11} />}</button>
                  </span>}
                </li>
              ))}
              {!g.rows.length && <li className="layer-empty">비어 있음</li>}
              {drag && drag.group === g.id && <li className={`layer-end${over === 'end' ? ' over' : ''}`} {...dropOn(g.id, 'end', null)}>맨 아래로</li>}
              {g.more > 0 && <li className="layer-empty">외 {g.more}개 (아래에 놓인 것)</li>}
            </ul>
          </section>
        ))}
        {!groups.length && <p className="layer-empty">아직 요소가 없습니다.</p>}
      </div>
    </aside>
  )
}

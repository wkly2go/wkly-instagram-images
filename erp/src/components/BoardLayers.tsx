// 화이트보드 레이어 목록 (2026-12-19 대표 '피그마와 동일한 사용성') — 피그마 왼쪽 '레이어' 칸처럼
//  - 페이지(프레임 · 섹션)마다 안의 요소를 위에 놓인 것부터 · 누르면 고름(Shift = 여러 개) · 페이지 이름을 누르면 그 페이지로
//  - 이름을 두 번 누르면 이름 붙이기 · 잠금 · 한 칸 앞으로 / 뒤로. 계산은 lib/boardLayers.ts
import { useState } from 'react'
import { ArrowDown, ArrowUp, Lock, LockOpen, Presentation, X } from 'lucide-react'
import type { LayerGroup } from '../lib/boardLayers'

export function BoardLayers({ groups, selected, readOnly, onSelect, onGo, onLock, onMove, onRename, onSlides, onClose }: {
  groups: LayerGroup[]
  selected: readonly string[]
  readOnly: boolean
  onSelect: (id: string, add: boolean) => void
  onGo: (frameId: string) => void
  onLock: (id: string, locked: boolean) => void
  onMove: (id: string, dir: 'up' | 'down') => void
  onRename: (id: string, name: string) => void
  onSlides: () => void
  onClose: () => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const sel = new Set(selected)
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
      <div className="layer-list">
        {groups.map(g => (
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
                <li key={r.id} className={sel.has(r.id) ? 'on' : ''}>
                  {editing === r.id ? nameBox(r.id, r.label) : (
                    <button type="button" className="layer-row" onClick={e => onSelect(r.id, e.shiftKey || e.metaKey || e.ctrlKey)} onDoubleClick={() => !readOnly && setEditing(r.id)}
                      title={`${r.kind} · 누르면 고름 (Shift = 여러 개) · 두 번 누르면 이름 붙이기`}>
                      {r.label !== r.kind && <i>{r.kind}</i>}<span>{r.label}</span>
                    </button>
                  )}
                  {!readOnly && <span className="layer-acts">
                    <button type="button" onClick={() => onMove(r.id, 'up')} disabled={i === 0} title="한 칸 앞으로 (위에 놓임)" aria-label="한 칸 앞으로"><ArrowUp size={11} /></button>
                    <button type="button" onClick={() => onMove(r.id, 'down')} disabled={i === g.rows.length - 1 && !g.more} title="한 칸 뒤로 (아래에 놓임)" aria-label="한 칸 뒤로"><ArrowDown size={11} /></button>
                    <button type="button" className={r.locked ? 'on' : ''} onClick={() => onLock(r.id, !r.locked)} title={r.locked ? '잠금 풀기' : '잠그기 — 실수로 움직이지 않게'} aria-label={r.locked ? '잠금 풀기' : '잠그기'} aria-pressed={r.locked}>{r.locked ? <Lock size={11} /> : <LockOpen size={11} />}</button>
                  </span>}
                </li>
              ))}
              {!g.rows.length && <li className="layer-empty">비어 있음</li>}
              {g.more > 0 && <li className="layer-empty">외 {g.more}개 (아래에 놓인 것)</li>}
            </ul>
          </section>
        ))}
        {!groups.length && <p className="layer-empty">아직 요소가 없습니다.</p>}
      </div>
    </aside>
  )
}

// 제안서 편집에만 있는 칸 (2026-12-24 대표): 글자 색을 한꺼번에 또는 하나씩 · 색상 칸 · 구역 장의 사진 여러 장
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Images, Trash2 } from 'lucide-react'
import { textOf, type Layer } from '../../lib/studio/layers'
import type { StudioDoc } from '../../lib/studio/model'
import { CELL_MAX, cellsOf, hasTint, tintOf } from '../../lib/studio/proposalModel'
import { PHOTO_ACCEPT } from '../../lib/studio/pictures'
import { Button } from '../ui'

/** 색 고르기: 눌러서 고르거나 컬러코드를 적음. 코드는 여섯 자리가 다 되면 바로 반영 */
export function ColorField({ label, bare, value, off, onPick, children }: { label: string; /** 이름이 이미 위에 있을 때 */ bare?: boolean; value: string; off?: boolean; onPick: (c: string) => void; children?: ReactNode }) {
  const [raw, setRaw] = useState(value)
  useEffect(() => setRaw(value), [value])
  const typed = (v: string) => { setRaw(v); if (/^#?[0-9a-f]{6}$/i.test(v.trim())) onPick(`#${v.trim().replace('#', '').toUpperCase()}`) }
  return (
    <div className={`dk-color${bare ? ' bare' : ''}`} role="group" aria-label={label}>
      <input type="color" aria-label={`${label} 고르기`} disabled={off} value={value.toLowerCase()} onChange={e => typed(e.target.value)} />
      {!bare && <span>{label}</span>}
      <input className="input" aria-label={`${label} 컬러코드`} disabled={off} maxLength={7} spellCheck={false} value={raw} onChange={e => typed(e.target.value)} onBlur={() => setRaw(value)} />
      {children}
    </div>
  )
}

/** 이 장에서 색이 들어간 글을 하나씩, 그리고 모든 장을 한꺼번에 */
export function TintPanel({ doc, names, page, layers, off, onOne, onAll }: { doc: StudioDoc; names: StudioDoc; page: number; layers: Layer[]; off: boolean; onOne: (key: string, c: string | null) => void; onAll: (c: string | null) => void }) {
  const mine = new Map<string, { base: string; texts: string[] }>()
  for (const l of layers) {
    if (l.t !== 'text' || !l.tint || '@~'.includes(l.tint[0][0])) continue
    const text = textOf(l, names, page).replaceAll('**', '').replace(/\s+/g, ' ').trim(), got = mine.get(l.tint[0])
    if (!text) continue
    if (got) got.texts.push(text); else mine.set(l.tint[0], { base: l.tint[1], texts: [text] })
  }
  const changed = !!doc.tint || doc.pages.some((_, n) => n === page && [...mine.keys()].some(k => hasTint(doc, n, k)))
  return (
    <details className="dk-tints" open>
      <summary>글자 색</summary>
      <div>
      <ColorField label="모든 장 한꺼번에" off={off} value={(doc.tint ?? '#A8705A').toUpperCase()} onPick={onAll} />
      {changed && <Button kind="outline" size="sm" disabled={off} onClick={() => onAll(null)}>모두 처음 색으로</Button>}
      {mine.size > 0 && <span className="rv-sub">이 장에서 하나씩</span>}
      {[...mine].map(([key, { base, texts }]) => (
        <ColorField key={key} label={texts.length > 1 ? `${texts[0]} 외 ${texts.length - 1}개` : texts[0].length > 14 ? `${texts[0].slice(0, 14)}…` : texts[0]} off={off} value={tintOf(doc, page, [key, base]).toUpperCase()} onPick={c => onOne(key, c)}>
          {hasTint(doc, page, key) && <button type="button" className="rv-spot" disabled={off} aria-label={`${texts[0]} 색 되돌리기`} onClick={() => onOne(key, null)}>되돌리기</button>}
        </ColorField>
      ))}
      </div>
    </details>
  )
}

/** 구역 장: 사진을 여러 장 넣으면 장수와 방향에 맞춰 저절로 나뉨 */
export function CellPicker({ page, off, onAdd }: { page: string[]; off: boolean; onAdd: (f: File[]) => void }) {
  const count = cellsOf(page).length
  return <>
    <span className="rv-sub">사진을 넣으면 장수와 가로 · 세로 방향에 맞춰 저절로 나뉩니다. {count ? `지금 ${count}장` : '한 번에 여러 장을 골라도 됩니다'} ({CELL_MAX}장까지)</span>
    <label className="btn btn-outline btn-sm st-pick"><Images size={13} /> {count ? '사진 더 넣기' : '사진 여러 장 넣기'}<input type="file" multiple accept={PHOTO_ACCEPT} disabled={off || count >= CELL_MAX} aria-label="구역 사진 여러 장 고르기" onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onAdd(f) }} /></label>
  </>
}
export function CellTools({ page, slot, off, onMove, onDrop }: { page: string[]; slot: string; off: boolean; onMove: (by: -1 | 1) => void; onDrop: () => void }) {
  const all = cellsOf(page), at = all.indexOf(slot)
  return <span className="ce-tools">
    <button type="button" className="ce-tool" aria-label={`사진 ${at + 1} 앞으로`} title="앞 자리로" disabled={off || !at} onClick={() => onMove(-1)}><ArrowUp size={16} /></button>
    <button type="button" className="ce-tool" aria-label={`사진 ${at + 1} 뒤로`} title="뒤 자리로" disabled={off || at === all.length - 1} onClick={() => onMove(1)}><ArrowDown size={16} /></button>
    <button type="button" className="ce-tool" aria-label={`사진 ${at + 1} 빼기`} title="이 사진 빼기" disabled={off} onClick={onDrop}><Trash2 size={16} /></button>
  </span>
}

// 아래 장 목록 (2026-12-24): 누르면 그 장으로, 끌면 순서를 바꿈. 고른 장에서 바로 복제 · 빼기 · 더하기
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react'
import { addable, canMove, removable } from '../../../lib/studio/classicModel'
import { maxPages, pageName, type SeriesKey, type StudioDoc } from '../../../lib/studio/model'
import type { Pictures } from '../../../lib/studio/pictures'
import { PageCanvas } from '../PageCanvas'
import { Pop, Tool } from './bits'

export function PageStrip({ series, doc, pics, page, holes, off, onGo, onMove, onCopy, onRemove, onAdd }: {
  series: SeriesKey; doc: StudioDoc; pics: Pictures; page: number; /** 남은 것이 있는 장 */ holes: Set<number>; off: boolean
  onGo: (n: number) => void; onMove: (from: number, to: number) => void; onCopy: () => void; onRemove: () => void; onAdd: (kind: string) => void
}) {
  const [held, setHeld] = useState<number | null>(null), [to, setTo] = useState<number | null>(null), at = useRef<HTMLOListElement>(null)
  const kinds = addable(series, doc), full = doc.pages.length >= maxPages(series), movable = (n: number) => !off && removable(series, doc, n)
  useEffect(() => { const li = at.current?.children[page] as HTMLElement | undefined, box = at.current; if (li && box) box.scrollTo({ left: li.offsetLeft - (box.clientWidth - li.clientWidth) / 2, behavior: 'smooth' }) }, [page])
  const canDrop = (n: number) => held != null && n !== held && canMove(series, doc, held, n > held ? 1 : -1) && removable(series, doc, n)
  return (
    <div className="dk-strip">
      <ol ref={at} aria-label="장 목록">
        {doc.pages.map((_, n) => { const name = pageName(series, doc, n); return (
          <li key={n} className={to === n ? (held! < n ? 'to after' : 'to') : ''}>
            <button type="button" className={n === page ? 'on' : ''} aria-current={n === page || undefined} aria-label={`${n + 1}번째 ${name}${holes.has(n) ? ', 채울 것이 있음' : ''}`} draggable={movable(n)}
              onDragStart={e => { setHeld(n); e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move' }} onDragOver={e => { if (canDrop(n)) { e.preventDefault(); setTo(n) } }} onDragLeave={() => setTo(t => (t === n ? null : t))}
              onDrop={e => { if (canDrop(n)) { e.preventDefault(); e.stopPropagation(); onMove(held!, n) } setHeld(null); setTo(null) }} onDragEnd={() => { setHeld(null); setTo(null) }}
              onClick={() => onGo(n)}><PageCanvas series={series} doc={doc} pics={pics} page={n} width={doc.size === 'a4' ? 240 : 160} wait={500} label="" /></button>
            <span>{n + 1}{series === 'free' ? '' : ` ${name}`}{holes.has(n) && <i className="dk-hole" title="채울 것이 있습니다" />}</span>
          </li>) })}
      </ol>
      <span className="dk-strip-tools">
        <Tool label="이 장을 앞으로" off={off || !canMove(series, doc, page, -1)} onClick={() => onMove(page, page - 1)}><ChevronLeft size={16} /></Tool>
        <Tool label="이 장을 뒤로" off={off || !canMove(series, doc, page, 1)} onClick={() => onMove(page, page + 1)}><ChevronRight size={16} /></Tool>
        <Tool label="이 장 복제" off={off || full || !kinds.some(k => k.kind === doc.pages[page]?.[0])} onClick={onCopy}><Copy size={16} /></Tool>
        <Tool label="이 장 빼기" off={off || !removable(series, doc, page)} onClick={onRemove}><Trash2 size={16} /></Tool>
        {kinds.length === 1 ? <Tool wide label={`${kinds[0].name} 장 넣기`} off={off || full} onClick={() => onAdd(kinds[0].kind)}><Plus size={15} /> 장 넣기</Tool>
          : kinds.length > 1 && <Pop wide right label="장 넣기" off={off || full} face={<><Plus size={15} /> 장 넣기</>}>{shut => <ul className="dk-list">{kinds.map(k => <li key={k.kind}><button type="button" onClick={() => { shut(); onAdd(k.kind) }}>{k.name}</button></li>)}</ul>}</Pop>}
      </span>
    </div>
  )
}

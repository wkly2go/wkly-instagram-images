// 고른 슬라이드 · 섹션의 크기 · 배경 · 선 (2026-11-29 대표 '슬라이드 내부 와 스트로크 색상을 바꿀수있게')
//  - 2027-01-02 까지는 고를 때마다 그리기 판 위에 한 줄이 생겨 판이 44 ~ 90px 내려갔음(누른 것이 손 밑에서 움직임) → 피그마처럼 오른쪽 속성 칸 안에.
//    판 위에 자리를 차지하는 줄로 되돌리지 말 것. 휴대폰은 속성 칸이 없으므로 '도구'를 펼쳤을 때 판 아래에 보임.
import { FRAME_FILLS, FRAME_SIZES, FRAME_STROKES, frameColors, isSection, sizeKey, type FEl } from '../lib/boardFrames'

export function BoardFrameTools({ els, id, pages, onPaint, onSize }: { els: readonly FEl[]; id: string; pages: number; onPaint: (c: { fill?: string; stroke?: string }) => void; onSize: (w: number, h: number, all?: boolean) => void }) {
  const fr = els.find(e => e.id === id)
  if (!fr) return null
  const cur = frameColors(els, id), section = isSection(fr), fw = Math.round(fr.width ?? 0), fh = Math.round(fr.height ?? 0)
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = e.currentTarget.defaultValue; e.currentTarget.blur() } e.stopPropagation() }
  const row = (kind: 'fill' | 'stroke', list: readonly string[], name: string) => (
    <>
      <h6>{kind === 'fill' ? '배경' : '선'}</h6>
      <div className="bpp-row bft-sw">
        {list.map(c => (
          <button key={c} type="button" className={`board-sw${cur[kind] === c ? ' on' : ''}${c === 'transparent' ? ' none' : ''}`} style={c === 'transparent' ? undefined : { background: c }}
            title={c === 'transparent' ? '없음' : c} aria-label={`${name} 색 ${c === 'transparent' ? '없음' : c}`} aria-pressed={cur[kind] === c} onClick={() => onPaint({ [kind]: c })} />
        ))}
        <input type="color" className="board-sw-pick" value={/^#[0-9a-f]{6}$/i.test(cur[kind]) ? cur[kind] : kind === 'fill' ? '#ffffff' : '#1e1e1e'} title={`${name} 색 직접 고르기`} aria-label={`${name} 색 직접 고르기`} onChange={e => onPaint({ [kind]: e.target.value })} />
      </div>
    </>
  )
  const size = (key: string, label: string, title: string, v: number, on: (n: number) => void) => (
    <label className="bpp-field" title={title}><span>{label}</span>
      <input key={`${key}${id}${v}`} type="number" defaultValue={v} min={100} max={8000} step={10} aria-label={title} onBlur={e => { const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n) && n !== v) on(n) }} onKeyDown={enter} /></label>
  )
  return (
    <section className="bpp-sec board-frame-colors" role="group" aria-label={`고른 ${section ? '섹션' : '슬라이드'} 크기 · 배경 · 선`}>
      <h5>{section ? '섹션' : '슬라이드'}</h5>
      <select className="bpp-select" value={sizeKey(fw, fh)} aria-label="크기 고르기" onChange={e => { const z = FRAME_SIZES.find(v => v.key === e.target.value); if (z) onSize(z.w, z.h) }}>
        <option value="">직접 {fw}×{fh}</option>
        {FRAME_SIZES.map(z => <option key={z.key} value={z.key}>{z.label} {z.w}×{z.h}</option>)}
      </select>
      <div className="bpp-row">
        {size('w', 'W', `${section ? '섹션' : '슬라이드'} 가로`, fw, n => onSize(n, fh))}
        {size('h', 'H', `${section ? '섹션' : '슬라이드'} 세로`, fh, n => onSize(fw, n))}
      </div>
      {!section && pages > 1 && <button type="button" className="bpp-none" onClick={() => onSize(fw, fh, true)} title="모든 페이지를 이 크기로 맞추고 가지런히 놓음">모든 페이지에 적용</button>}
      {row('fill', FRAME_FILLS, '내부')}
      {row('stroke', FRAME_STROKES, '선')}
    </section>
  )
}

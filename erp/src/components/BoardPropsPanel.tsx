// 화이트보드 오른쪽 속성 패널 — 피그마 차례 그대로: 정렬 · 위치 · 레이아웃 · 외형 · 글씨체 · 채우기 · 외곽선
// (2026-11-29 대표 '피그마와 동일한 사용자 환경을 만들어' · 계산은 lib/boardProps.ts)
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, List, SlidersHorizontal, Columns3, Rows3 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { autoBoxOf, autoOf, canWrap, setAuto, unwrapAuto, type AutoBox } from '../lib/boardFlow'
import { dropStyle, fitsSlot, putStyle, styleOfPicked, type BoardStyle, type StyleSlot } from '../lib/boardStyles'
import { BOARD_FONT } from '../lib/boardFonts'
import { FONT_SIZES, alignTo, angleOf, boxOf, bulletOf, toggleBullets, distribute, editable, fontSizeOf, gapOf, isColor, moveTo, resizeTo, rotateTo, setFontSize, setShapeStyle, setTextStyle, stack, styleOf, type Align, type PEl } from '../lib/boardProps'

type Edit = (fn: (els: readonly PEl[], ids: readonly string[]) => readonly PEl[]) => void
const FAMILIES: { id: number; name: string }[] = [
  { id: BOARD_FONT.regular, name: 'Pretendard' }, { id: BOARD_FONT.display, name: 'Gmarket Sans' }, { id: 5, name: '손글씨 (Excalifont)' }, { id: 6, name: 'Nunito' }, { id: 8, name: 'Comic Shanns (코드)' },
]
const hex = (v: string | null | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff')

export function BoardPropsPanel({ all, ids, selKey, frame, edit, more, onMore, onWrap, styles = [], tail }: { all: readonly PEl[]; ids: readonly string[]; selKey: string; frame: PEl | undefined; edit: Edit; more: boolean; onMore: () => void; onWrap: () => void; styles?: readonly BoardStyle[]; /** 맨 아래에 덧붙일 것 (이 요소가 든 슬라이드의 크기 · 색) */ tail?: ReactNode }) {
  // 쌓기 간격: 방금 적은 값 → 지금 틈이 고르면 그 값 → 마지막에 쓴 값 (피그마 자동 레이아웃의 '간격')
  const [gap, setGap] = useState(16)
  const [typed, setTyped] = useState<{ key: string; v: number } | null>(null)
  const b = boxOf(editable(all, ids))
  if (!b) return null
  const ox = frame ? frame.x : 0, oy = frame ? frame.y : 0          // 프레임 안이면 프레임 왼쪽 위가 0,0 (피그마와 같음)
  const fs = fontSizeOf(all, ids)
  const ang = angleOf(all, ids)
  const hGap = gapOf(all, ids, 'h'), vGap = gapOf(all, ids, 'v')
  const gapNow = (typed && typed.key === selKey ? typed.v : null) ?? hGap ?? vGap ?? gap
  /** 간격을 적으면: 이미 한 줄(한 칸)로 놓인 것은 그 자리에서 간격만 바꾸고, 아니면 값만 기억했다가 쌓기 단추가 씀 */
  const typeGap = (n: number) => {
    const g = Math.max(0, Math.min(2000, Math.round(n)))
    setGap(g)
    setTyped({ key: selKey, v: g })
    const axis = hGap != null && vGap == null ? 'h' : vGap != null && hGap == null ? 'v' : null
    if (axis) edit((els, s) => stack(els, s, axis, g, undefined, true))
  }
  const st = styleOf(all, ids)
  const bold = st.fontFamily === BOARD_FONT.bold
  /** Enter = 넣기 · Esc = 치던 것을 버리고 지금 값으로 */
  const stop = (e: React.KeyboardEvent) => { const t = e.target as HTMLInputElement; if (e.key === 'Escape') t.value = t.defaultValue; if (e.key === 'Enter' || e.key === 'Escape') t.blur(); e.stopPropagation() }
  const num = (label: string, title: string, v: number | null | undefined, on: (n: number) => void, o: { min?: number; max?: number; step?: number; unit?: string; list?: string } = {}) => (
    <label className="bpp-field" title={title}><span>{label}</span>
      <input key={`${title}${selKey}${v ?? 'x'}`} type="number" defaultValue={v == null ? '' : v} placeholder={v === null ? '여러 값' : ''} min={o.min} max={o.max} step={o.step ?? 1} list={o.list} aria-label={title}
        onBlur={e => { const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n) && n !== v) on(n) }} onKeyDown={stop} />
      {o.unit && <i>{o.unit}</i>}</label>
  )
  const color = (title: string, v: string | null | undefined, on: (c: string) => void, none = true) => (
    <div className="bpp-color">
      <input type="color" value={hex(v)} title={`${title} 고르기`} aria-label={`${title} 고르기`} onChange={e => on(e.target.value)} />
      <input key={`${title}${selKey}${v ?? 'x'}`} className="bpp-hex" defaultValue={v == null ? '' : v === 'transparent' ? '' : v.replace('#', '').toUpperCase()} placeholder={v === null ? '여러 값' : '없음'} maxLength={7} spellCheck={false} aria-label={`${title} 색 값`}
        onBlur={e => { const t = e.target.value.trim().replace(/^#/, ''); const c = t === '' ? 'transparent' : `#${t.toLowerCase()}`; if (c !== v && isColor(c) && (none || c !== 'transparent')) on(c) }} onKeyDown={stop} />
      {none && <button type="button" className="bpp-none" title={`${title} 없음`} onClick={() => on('transparent')}>없음</button>}
    </div>
  )
  const al = (how: Align, title: string, icon: ReactNode) => <button key={how} type="button" className="icon-btn" title={title} aria-label={title} disabled={ids.length < 2 && !frame}
    onClick={() => edit((els, s) => alignTo(els, s, how, frame ? { x: frame.x, y: frame.y, width: frame.width, height: frame.height } : null))}>{icon}</button>
  const one = !!frame && ids.length < 2
  // 자동 정렬 상자: 고른 것이 모두 든 상자
  const auto = autoBoxOf(all, ids), au = auto && autoOf(auto)
  const setA = (p: Partial<AutoBox>) => edit(els => setAuto(els, auto!.id, p))
  /** 함께 쓰는 색 · 글자 모양 고르기 (있을 때만) */
  const shared = (slot: StyleSlot, title: string, texts = false) => {
    const list = styles.filter(s => fitsSlot(s, slot))
    if (!list.length) return null
    const cur = styleOfPicked(all, ids, slot, texts)
    return <select className="bpp-select bpp-shared" value={cur ?? ''} aria-label={title} title={`${title} — 디자인 칸에서 값을 바꾸면 이어진 곳이 함께 바뀜`}
      onChange={e => { const s = list.find(v => v.id === e.target.value); edit((els, i) => (s ? putStyle(els, i, slot, s, texts) : dropStyle(els, i, slot, texts))) }}>
      <option value="">{slot === 'text' ? '함께 쓰는 글자 모양' : '함께 쓰는 색'} 없음</option>
      {cur && !list.some(s => s.id === cur) && <option value={cur}>지운 것</option>}
      {list.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  }
  const sec = (title: string, body: ReactNode) => <section className="bpp-sec"><h5>{title}</h5>{body}</section>
  return (
    <aside className="board-ppanel" aria-label="고른 요소 속성" onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
      {sec('정렬', <div className="bpp-row bpp-icons">
        {al('left', one ? '프레임 왼쪽에 맞춤' : '왼쪽 맞춤', <AlignStartVertical size={14} />)}
        {al('center', one ? '프레임 가로 가운데' : '가로 가운데 맞춤', <AlignCenterVertical size={14} />)}
        {al('right', one ? '프레임 오른쪽에 맞춤' : '오른쪽 맞춤', <AlignEndVertical size={14} />)}
        {al('top', one ? '프레임 위에 맞춤' : '위 맞춤', <AlignStartHorizontal size={14} />)}
        {al('middle', one ? '프레임 세로 가운데' : '세로 가운데 맞춤', <AlignCenterHorizontal size={14} />)}
        {al('bottom', one ? '프레임 아래에 맞춤' : '아래 맞춤', <AlignEndHorizontal size={14} />)}
        <button type="button" className="icon-btn" title="가로로 같은 간격 (3개 이상)" aria-label="가로로 같은 간격" disabled={ids.length < 3} onClick={() => edit((els, s) => distribute(els, s, 'h'))}><AlignHorizontalSpaceAround size={14} /></button>
        <button type="button" className="icon-btn" title="세로로 같은 간격 (3개 이상)" aria-label="세로로 같은 간격" disabled={ids.length < 3} onClick={() => edit((els, s) => distribute(els, s, 'v'))}><AlignVerticalSpaceAround size={14} /></button>
      </div>)}
      {sec('위치', <div className="bpp-row">
        {num('X', frame ? '가로 자리 (프레임 왼쪽에서)' : '가로 자리', Math.round(b.x - ox), n => edit((els, s) => moveTo(els, s, { x: n + ox })))}
        {num('Y', frame ? '세로 자리 (프레임 위에서)' : '세로 자리', Math.round(b.y - oy), n => edit((els, s) => moveTo(els, s, { y: n + oy })))}
      </div>)}
      {sec('레이아웃', <div className="bpp-row">
        {num('W', '가로 크기', Math.round(b.width), n => edit((els, s) => resizeTo(els, s, { width: n })), { min: 1 })}
        {num('H', '세로 크기', Math.round(b.height), n => edit((els, s) => resizeTo(els, s, { height: n })), { min: 1 })}
      </div>)}
      {au && sec('자동 정렬', <>
        <div className="bpp-row bpp-icons">
          <button type="button" className={`icon-btn${au.d === 'v' ? ' on' : ''}`} title="세로로 줄 세우기" aria-label="세로로 줄 세우기" aria-pressed={au.d === 'v'} onClick={() => setA({ d: 'v' })}><Rows3 size={14} /></button>
          <button type="button" className={`icon-btn${au.d === 'h' ? ' on' : ''}`} title="가로로 줄 세우기" aria-label="가로로 줄 세우기" aria-pressed={au.d === 'h'} onClick={() => setA({ d: 'h' })}><Columns3 size={14} /></button>
          <span className="bpp-gapline" aria-hidden="true" />
          {(au.d === 'v' ? [['start', '왼쪽에 맞춤', <AlignStartVertical size={14} key="s" />], ['center', '가운데에 맞춤', <AlignCenterVertical size={14} key="c" />], ['end', '오른쪽에 맞춤', <AlignEndVertical size={14} key="e" />]] as const
            : [['start', '위에 맞춤', <AlignStartHorizontal size={14} key="s" />], ['center', '가운데에 맞춤', <AlignCenterHorizontal size={14} key="c" />], ['end', '아래에 맞춤', <AlignEndHorizontal size={14} key="e" />]] as const).map(([k, t, icon]) => (
            <button key={k} type="button" className={`icon-btn${au.a === k ? ' on' : ''}`} title={`상자 ${t}`} aria-label={`상자 ${t}`} aria-pressed={au.a === k} onClick={() => setA({ a: k })}>{icon}</button>))}
        </div>
        <div className="bpp-row">
          {num('간격', '상자 안 간격', au.g, n => setA({ g: n }), { min: 0, max: 2000 })}
          {num('여백', '상자 안쪽 여백', au.p, n => setA({ p: n }), { min: 0, max: 1000 })}
        </div>
        <h6>상자 바탕</h6>
        {color('상자 바탕', String(auto!.backgroundColor ?? 'transparent'), c => edit(els => setShapeStyle(els, [auto!.id], { fill: c })))}
        <button type="button" className="bpp-more" onClick={() => edit(els => unwrapAuto(els, auto!.id))} title="자리는 그대로 두고 자동 정렬만 끔">자동 정렬 풀기</button>
      </>)}
      {canWrap(all, ids) && <button type="button" className="bpp-more" onClick={onWrap} title="한 상자로 묶어 간격을 늘 지킴 — 글이 길어지거나 넣고 빼면 저절로 다시 줄을 섬. 끌어다 놓으면 들어가고, 밖으로 끌면 빠짐"><Rows3 size={13} /> 자동 정렬 상자로 묶기</button>}
      {!au && ids.length > 1 && sec('쌓기', <div className="bpp-row">
        {num('간격', '요소 사이 간격 — 한 줄 · 한 칸으로 놓인 것은 적는 대로 간격이 바뀌고, 아니면 옆 단추로 쌓을 때 씀 (피그마 자동 레이아웃처럼)', gapNow, typeGap, { min: 0, max: 2000 })}
        <span className="bpp-icons">
          <button type="button" className="icon-btn" title={`가로로 쌓기 — 간격 ${gapNow} · 위를 맞춤`} aria-label="가로로 쌓기" onClick={() => edit((els, s) => stack(els, s, 'h', gapNow))}><Columns3 size={14} /></button>
          <button type="button" className="icon-btn" title={`세로로 쌓기 — 간격 ${gapNow} · 왼쪽을 맞춤`} aria-label="세로로 쌓기" onClick={() => edit((els, s) => stack(els, s, 'v', gapNow))}><Rows3 size={14} /></button>
        </span>
      </div>)}
      {sec('외형', <>
        <div className="bpp-row">
          {num('불투명도', '불투명도 (0 ~ 100)', st.opacity, n => edit((els, s) => setShapeStyle(els, s, { opacity: n })), { min: 0, max: 100, unit: '%' })}
          {st.radius !== undefined && num('모서리', '모서리 반경 (0 = 각짐)', st.radius, n => edit((els, s) => setShapeStyle(els, s, { radius: n })), { min: 0 })}
        </div>
        {ang !== undefined && <div className="bpp-row">{num('회전', '회전 각도 (0 ~ 359도 · 시계 방향)', ang, n => edit((els, s) => rotateTo(els, s, n)), { min: -360, max: 360, unit: '°' })}<span className="bpp-fill" /></div>}
      </>)}
      {fs !== undefined && sec('글씨체', <>
        {shared('text', '함께 쓰는 글자 모양')}
        <select className="bpp-select" aria-label="글꼴" value={st.fontFamily == null ? '' : String(bold ? BOARD_FONT.regular : st.fontFamily)} onChange={e => edit((els, s) => setTextStyle(els, s, { fontFamily: Number(e.target.value) }))}>
          {st.fontFamily === null && <option value="">여러 글꼴</option>}
          {FAMILIES.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <div className="bpp-row">
          <select className="bpp-select" aria-label="굵기" value={bold ? 'b' : 'r'} disabled={st.fontFamily !== BOARD_FONT.regular && !bold} title="굵기 (Pretendard 만)"
            onChange={e => edit((els, s) => setTextStyle(els, s, { fontFamily: e.target.value === 'b' ? BOARD_FONT.bold : BOARD_FONT.regular }))}>
            <option value="r">Regular</option><option value="b">Bold</option>
          </select>
          {num('크기', '글자 크기 (6 ~ 400)', fs, n => edit((els, s) => setFontSize(els, s, n)), { min: 6, max: 400, list: 'board-font-sizes' })}
          <datalist id="board-font-sizes">{FONT_SIZES.map(n => <option key={n} value={n} />)}</datalist>
        </div>
        <div className="bpp-row">
          {num('행간', '행간 (글자 크기의 %)', st.lineHeight == null ? st.lineHeight : Math.round(st.lineHeight * 100), n => edit((els, s) => setTextStyle(els, s, { lineHeight: n / 100 })), { min: 80, max: 400, step: 5, unit: '%' })}
          <span className="bpp-icons">
            {([['left', '왼쪽 정렬', <AlignLeft size={14} key="l" />], ['center', '가운데 정렬', <AlignCenter size={14} key="c" />], ['right', '오른쪽 정렬', <AlignRight size={14} key="r" />]] as const).map(([how, title, icon]) => (
              <button key={how} type="button" className={`icon-btn${st.textAlign === how ? ' on' : ''}`} title={title} aria-label={title} aria-pressed={st.textAlign === how} onClick={() => edit((els, s) => setTextStyle(els, s, { textAlign: how }))}>{icon}</button>
            ))}
            {(() => { const on = bulletOf(all, ids) === true; return <button type="button" className={`icon-btn${on ? ' on' : ''}`} title={on ? '글머리 빼기' : '글머리 기호 (· ) — 줄마다 앞에 붙임 · 다시 누르면 뺌'} aria-label="글머리 기호" aria-pressed={on} onClick={() => edit((els, s) => toggleBullets(els, s))}><List size={14} /></button> })()}
          </span>
        </div>
        <h6>글자 색</h6>
        {color('글자', st.textColor, c => edit((els, s) => setTextStyle(els, s, { color: c })), false)}
        {shared('line', '글자에 함께 쓰는 색', true)}
      </>)}
      {st.fill !== undefined && sec('채우기', <>{color('채우기', st.fill, c => edit((els, s) => setShapeStyle(els, s, { fill: c })))}{shared('bg', '채우기에 함께 쓰는 색')}</>)}
      {st.stroke !== undefined && sec('외곽선', <>
        {color('외곽선', st.stroke, c => edit((els, s) => setShapeStyle(els, s, { stroke: c })))}
        {shared('line', '외곽선에 함께 쓰는 색')}
        <div className="bpp-row">{num('굵기', '선 굵기', st.strokeWidth, n => edit((els, s) => setShapeStyle(els, s, { strokeWidth: n })), { min: 0.5, max: 40, step: 0.5 })}</div>
      </>)}
      <button type="button" className={`bpp-more${more ? ' on' : ''}`} onClick={onMore} aria-pressed={more} title="선 모양 · 화살표 머리 · 겹친 순서 · 링크 같은 나머지 값은 왼쪽 세부 패널에서"><SlidersHorizontal size={13} /> 세부 스타일 {more ? '닫기' : '열기'}</button>
      {tail}
    </aside>
  )
}

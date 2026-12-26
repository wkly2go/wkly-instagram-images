// 위클리 보드 › 디자인 칸 — 함께 쓰는 색 · 글자 모양 (2026-12-26 · 피그마의 스타일 · 규칙 lib/boardStyles.ts)
//  누르면 고른 것에 쓰고, 값을 바꾸면 이 보드의 이어진 곳이 바로 바뀜. 다른 보드는 그 보드에서 '맞추기'를 눌러야 바뀜(이미 내보낸 디자인이 모르게 바뀌지 않게)
import { useState } from 'react'
import { Check, Pencil, Trash2, X } from 'lucide-react'
import { BOARD_FONT } from '../lib/boardFonts'
import { styleOf, type PEl } from '../lib/boardProps'
import { lookKey, lookOf, putColor, putPageStyle, putStyle, styleUse, type BoardStyle, type NewBoardStyle } from '../lib/boardStyles'
import { ask } from './Ask'

export interface StyleSource {
  list: () => Promise<BoardStyle[]>
  add: (s: NewBoardStyle) => Promise<BoardStyle>
  edit: (id: string, s: Partial<NewBoardStyle>) => Promise<void>
  remove: (id: string) => Promise<void>
}
type Edit = (fn: (els: readonly PEl[], ids: readonly string[]) => readonly PEl[]) => void
const FONT: Record<number, string> = { [BOARD_FONT.regular]: 'Pretendard', [BOARD_FONT.bold]: 'Pretendard 굵게', [BOARD_FONT.display]: 'Gmarket Sans', 5: '손글씨', 6: 'Nunito', 8: '코드' }

export function BoardStyles({ kind, list, source, els, selIds, page, edit, commit, onChanged, onSync, toast }: {
  kind: '색' | '글자'; list: readonly BoardStyle[]; source: StyleSource; els: readonly PEl[]; selIds: readonly string[]; page: string | null
  edit: Edit; commit: (fn: (els: readonly PEl[]) => readonly PEl[]) => void; onChanged: () => void; onSync: (s: BoardStyle) => void; toast: (t: string) => void
}) {
  const color = kind === '색'
  const [busy, setBusy] = useState(false)
  const [naming, setNaming] = useState<string | null>(null)
  const [open, setOpen] = useState<{ id: string; name: string; color: string; was: string } | null>(null)
  const texts = els.filter(e => e.type === 'text' && !e.isDeleted && (selIds.includes(e.id) || (!!e.containerId && selIds.includes(e.containerId))))
  const st = styleOf(els, selIds), onlyText = !!selIds.length && st.onlyText
  // 저장할 값: 고른 것의 색(글이면 글자 색) · 고른 글의 모양. 여러 값이면 저장하지 않음
  const now = color ? (onlyText ? st.textColor : st.fill && st.fill !== 'transparent' ? st.fill : st.stroke) : undefined
  const nowColor = typeof now === 'string' && /^#[0-9a-f]{6}$/i.test(now) ? now : null
  const looks = [...new Set(texts.map(e => lookKey(lookOf(e))))], look = !color && looks.length === 1 ? lookOf(texts[0]) : null
  const ready = color ? !!nowColor : !!look
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try { await fn() } catch (e) { toast(e instanceof Error ? e.message : '바꾸지 못했습니다.') } finally { onChanged(); setBusy(false) }
  }
  const use = (s: BoardStyle) => {
    if (selIds.length) edit((e, ids) => (color ? putColor(e, ids, s) : putStyle(e, ids, 'text', s)))
    else if (color && page) commit(e => putPageStyle(e, page, s))
    else toast(color ? '색을 쓸 도형이나 글, 페이지를 먼저 골라 주세요.' : '글을 먼저 골라 주세요.')
  }
  const save = (s: BoardStyle) => run(async () => {
    // 이름만 고쳤으면 값은 보내지 않음 (그 사이 팀원이 바꾼 새 색을 예전 색으로 되돌리지 않게)
    const value = color ? (open!.color !== open!.was ? { color: open!.color } : null) : relook && look ? { look } : null
    await source.edit(s.id, { name: open!.name.trim() || s.name, ...value })
    if (value) onSync({ ...s, ...value })
    setOpen(null)
  })
  const [relook, setRelook] = useState(false)
  const remove = (s: BoardStyle) => run(async () => { if (await ask(`'${s.name}'을(를) 회사 공통 목록에서 지울까요? 이미 쓴 곳의 모양은 그대로 남습니다.`)) await source.remove(s.id) })
  return (
    <section className="bs" aria-label={`함께 쓰는 ${color ? '색' : '글자 모양'}`}>
      <h6 className="bd-h">함께 쓰는 {color ? '색' : '글자 모양'}</h6>
      {!list.length && <p className="bd-note">{color ? '도형이나 글을 고르고 저장하면' : '글을 고르고 저장하면'} 모든 보드에서 이름으로 쓰고, 한 번에 바꿀 수 있습니다.</p>}
      <ul className="bs-list">{list.map(s => {
        const u = styleUse(els, s)
        if (open?.id === s.id) return (
          <li key={s.id} className="bs-edit">
            {color && <input type="color" value={open.color} aria-label="색 바꾸기" onChange={e => setOpen({ ...open, color: e.target.value })} />}
            <input value={open.name} maxLength={40} aria-label="이름" onChange={e => setOpen({ ...open, name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save(s) }} />
            {!color && <label className="bs-look"><input type="checkbox" checked={relook && !!look} disabled={!look} onChange={e => setRelook(e.target.checked)} /> 고른 글의 모양으로 바꾸기</label>}
            <span className="bs-acts"><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void save(s)}><Check size={13} /> 바꾸기{u.n ? ` (${u.n}곳)` : ''}</button><button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(null)}><X size={13} /> 닫기</button></span>
          </li>)
        return (
          <li key={s.id}>
            <button type="button" className="bs-use" disabled={busy} onClick={() => use(s)} title="고른 것에 쓰기">
              {color ? <i style={{ background: s.color! }} aria-hidden="true" /> : <i className="bs-t" style={{ fontWeight: s.look!.f === BOARD_FONT.bold ? 700 : 400 }} aria-hidden="true">가</i>}
              <b>{s.name}</b><span>{color ? s.color!.toUpperCase() : `${FONT[s.look!.f] ?? '글꼴'} · ${s.look!.s}`}{u.n ? ` · ${u.n}곳` : ''}</span></button>
            <button type="button" className="icon-btn" title="이름 · 값 바꾸기" aria-label={`${s.name} 바꾸기`} onClick={() => { setRelook(false); const c = (s.color ?? '#141414').toLowerCase(); setOpen({ id: s.id, name: s.name, color: c, was: c }) }}><Pencil size={13} /></button>
            <button type="button" className="icon-btn" title="목록에서 지우기" aria-label={`${s.name} 지우기`} onClick={() => void remove(s)}><Trash2 size={13} /></button>
            {u.old > 0 && <button type="button" className="btn btn-outline btn-sm bs-old" onClick={() => onSync(s)}>예전 {color ? '색' : '모양'} {u.old}곳 맞추기</button>}
          </li>)
      })}</ul>
      {naming === null ? <button type="button" className="btn btn-outline btn-sm" disabled={!ready || busy} title={ready ? '회사 공통 목록에 이름을 붙여 저장' : color ? '색이 하나인 도형이나 글을 골라 주세요' : '모양이 같은 글을 골라 주세요'} onClick={() => setNaming('')}>고른 것의 {color ? '색' : '글자 모양'} 저장</button>
        : <form className="bd-save" onSubmit={e => { e.preventDefault(); const name = naming.trim(); if (!name || !ready) return; void run(async () => {
          const s = await source.add({ kind, name, color: color ? nowColor : null, look: color ? null : look })
          // 저장한 그것부터 이어 둠
          edit((v, ids) => (color ? putStyle(v, ids, onlyText || nowColor !== st.fill ? 'line' : 'bg', s, onlyText) : putStyle(v, ids, 'text', s))); setNaming(null)
        }) }}><input autoFocus value={naming} maxLength={40} placeholder={color ? '이름 — 브랜드 노랑' : '이름 — 큰 제목'} aria-label="이름" onChange={e => setNaming(e.target.value)} /><button type="submit" className="btn btn-primary btn-sm" disabled={!naming.trim() || !ready || busy}>저장</button><button type="button" className="btn btn-outline btn-sm" onClick={() => setNaming(null)}>닫기</button></form>}
    </section>
  )
}

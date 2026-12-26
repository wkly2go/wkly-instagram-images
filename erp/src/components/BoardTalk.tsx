// 위클리 보드 › 댓글 (2026-12-26 대표 '켄바와 노션, 피그마와 같게') — 보드 위 한 곳을 찍어 남기고 답글 · 해결 · @이름 알림
//  - 핀은 요소에 붙어 함께 움직임(lib/boardTalk.ts) · 그림에는 안 들어감(PDF · PPT 로 내보내도 안 나옴)
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, MessageCirclePlus, RotateCcw, Trash2, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { relativeLabel } from '../lib/date'
import type { BoardComment } from '../lib/boardExtraApi'
import { anchorAt, mentionQuery, pinSpot, putMention, threads, type TalkEl } from '../lib/boardTalk'
import { ask } from './Ask'
import './BoardTalk.css'

export interface TalkCanvas {
  getSceneElements(): readonly TalkEl[]
  getSceneElementsIncludingDeleted(): readonly TalkEl[]
  getAppState(): { scrollX: number; scrollY: number; zoom: { value: number }; width: number; height: number }
  updateScene(s: { appState: { scrollX: number; scrollY: number } }): void
  onChange(cb: () => void): () => void
}
export interface TalkProps { boardId: string; canvas: () => TalkCanvas | null; host: () => HTMLElement | null; open: boolean; onOpen: (on: boolean) => void; onCount: (n: number) => void }

export default function BoardTalk({ boardId, canvas, host, open, onOpen, onCount, link }: TalkProps & { link: string | null }) {
  const { api, me, profiles, profileName, toast } = useApp()
  const [list, setList] = useState<BoardComment[]>([])
  const [placing, setPlacing] = useState(false)
  const [draft, setDraft] = useState<{ element_id: string | null; x: number; y: number } | null>(null)
  const [picked, setPicked] = useState<string | null>(link)
  const [doneToo, setDoneToo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState(false)
  const load = useCallback(() => api.listBoardComments(boardId).then(l => { setList(l); setBad(false) }).catch(() => setBad(true)), [api, boardId])
  useEffect(() => { void load(); const t = window.setInterval(() => { if (!document.hidden) void load() }, open ? 8000 : 30000); return () => window.clearInterval(t) }, [load, open])
  const all = useMemo(() => threads(list), [list])
  const live = all.filter(t => !t.root.resolved_at)
  useEffect(() => onCount(live.length), [live.length, onCount])
  // 알림에서 온 댓글: 처음 한 번 그 자리로
  const linked = useRef<string | null>(null)
  useEffect(() => { if (link) { linked.current = link; setPicked(link); void load() } }, [link, load])
  const go = useCallback((c: BoardComment) => {
    const x = canvas()
    const at = x && pinSpot(new Map(x.getSceneElementsIncludingDeleted().map(e => [e.id, e])), c)
    if (!x || !at) return
    const a = x.getAppState()
    x.updateScene({ appState: { scrollX: a.width / a.zoom.value / 2 - at.x, scrollY: a.height / a.zoom.value / 2 - at.y } })
  }, [canvas])
  useEffect(() => {
    if (!linked.current || !list.length) return
    const c = list.find(v => v.id === linked.current)
    linked.current = null
    if (c) { if (c.resolved_at) setDoneToo(true); onOpen(true); window.setTimeout(() => go(c), 400) }
  }, [list, go, onOpen])

  // ── 핀 자리: 보드가 움직일 때마다 화면 자리로 옮김 (리액트를 다시 그리지 않고 자리만)
  const layer = useRef<HTMLDivElement>(null)
  const place = useCallback(() => {
    const x = canvas(), box = layer.current
    if (!x || !box) return
    const a = x.getAppState(), z = a.zoom.value
    const ex = box.parentElement?.querySelector('.excalidraw')?.getBoundingClientRect(), me0 = box.getBoundingClientRect()
    const dx = (ex?.left ?? me0.left) - me0.left, dy = (ex?.top ?? me0.top) - me0.top
    const map = new Map(x.getSceneElementsIncludingDeleted().map(e => [e.id, e]))
    for (const n of box.querySelectorAll<HTMLElement>('[data-pin]')) {
      const [eid, px, py] = JSON.parse(n.dataset.pin!) as [string | null, number, number]
      const at = pinSpot(map, { element_id: eid, x: px, y: py })
      n.hidden = !at
      if (at) n.style.transform = `translate(${(at.x + a.scrollX) * z + dx}px, ${(at.y + a.scrollY) * z + dy}px)`
    }
  }, [canvas])
  useLayoutEffect(place)
  useEffect(() => {
    let raf = 0
    const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; place() }) }
    let off: (() => void) | undefined
    const wait = window.setInterval(() => { const x = canvas(); if (x) { window.clearInterval(wait); off = x.onChange(soon); soon() } }, 200)
    window.addEventListener('resize', soon)
    return () => { window.clearInterval(wait); off?.(); cancelAnimationFrame(raf); window.removeEventListener('resize', soon) }
  }, [canvas, place])
  useEffect(() => {
    if (!placing) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setPlacing(false) } }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [placing])
  const put = (e: React.MouseEvent) => {
    const x = canvas(), r = layer.current?.parentElement?.querySelector('.excalidraw')?.getBoundingClientRect()
    if (!x || !r) return
    const a = x.getAppState()
    setDraft(anchorAt(x.getSceneElements(), (e.clientX - r.left) / a.zoom.value - a.scrollX, (e.clientY - r.top) / a.zoom.value - a.scrollY))
    setPlacing(false); setPicked(null); onOpen(true)
  }
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); await load(); return true } catch (e) { toast(e instanceof Error ? e.message : '저장하지 못했습니다.'); return false } finally { setBusy(false) } }
  const people = profiles.filter(p => p.active && !p.is_agent && p.id !== me.id)
  const author = (c: BoardComment) => c.author_id ? profileName(c.author_id) : '팀원'
  const target = host()
  const shown = doneToo ? all : live
  const pins = shown.map(t => t.root)
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation()
  return <>
    {target && createPortal(
      <div className={`btalk-layer${placing ? ' placing' : ''}`} ref={layer} onClick={placing ? put : undefined}>
        {placing && <p className="btalk-hint" role="status">댓글을 남길 곳을 누르세요. <button type="button" className="link-btn" onClick={e => { e.stopPropagation(); setPlacing(false) }}>그만두기</button></p>}
        {pins.map(c => {
          const t = all.find(v => v.root.id === c.id)!
          return <button key={c.id} type="button" hidden data-pin={JSON.stringify([c.element_id, c.x, c.y])} className={`btalk-pin${c.resolved_at ? ' done' : ''}${picked === c.id ? ' on' : ''}`} title={`${author(c)}: ${c.body.slice(0, 80)}`} aria-label={`댓글 ${t.no} — ${author(c)}`}
            onClick={e => { if (placing) return; e.stopPropagation(); setPicked(c.id); setDraft(null); onOpen(true) }}>{t.no}</button>
        })}
        {draft && <span className="btalk-pin new" hidden data-pin={JSON.stringify([draft.element_id, draft.x, draft.y])}>＋</span>}
      </div>, target)}
    {open && !placing && <aside className="bnotes btalk" aria-label="댓글" onKeyDown={stop} onKeyUp={stop} onPaste={stop} onCopy={stop} onCut={stop} onWheel={stop}>
      <div className="bnotes-head">
        <b>댓글</b><span className="bnotes-state">남은 것 {live.length}</span><span className="grow" />
        <button type="button" className="icon-btn" onClick={() => { onOpen(false); setDraft(null) }} title="댓글 닫기" aria-label="댓글 닫기"><X size={14} /></button>
      </div>
      <div className="bnotes-new">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setPlacing(true); setDraft(null) }}><MessageCirclePlus size={13} /> 댓글 달기</button>
        {all.length > live.length && <button type="button" className="btn btn-outline btn-sm" aria-pressed={doneToo} onClick={() => setDoneToo(v => !v)}>{doneToo ? '해결한 것 숨기기' : `해결한 것 ${all.length - live.length}`}</button>}
      </div>
      <div className="btalk-list">
        {draft && <div className="btalk-item on"><b>새 댓글</b><WriteBox people={people.map(p => p.name)} busy={busy} label="남기기" autoFocus onCancel={() => setDraft(null)} onSend={body => run(async () => { const c = await api.addBoardComment({ board_id: boardId, parent_id: null, ...draft, body }); setDraft(null); setPicked(c.id) })} /></div>}
        {!shown.length && !draft && bad && <p className="bnotes-empty" role="alert">댓글을 불러오지 못했습니다. 잠시 뒤 다시 불러옵니다.</p>}
        {!shown.length && !draft && !bad && <p className="bnotes-empty">아직 댓글이 없습니다. ‘댓글 달기’를 누른 뒤 보드에서 말할 곳을 누르세요. @이름을 넣으면 그 사람에게 알림이 갑니다.</p>}
        {[...shown].reverse().map(t => {
          const on = picked === t.root.id, mine = (c: BoardComment) => c.author_id === me.id || me.role === 'admin'
          const del = (c: BoardComment) => void ask(c.parent_id ? '이 답글을 지울까요?' : '이 댓글과 답글을 지울까요?').then(ok => ok && run(() => api.deleteBoardComment(c.id)))
          return (
            <div key={t.root.id} className={`btalk-item${on ? ' on' : ''}${t.root.resolved_at ? ' done' : ''}`}>
              <button type="button" className="btalk-main" aria-expanded={on} onClick={() => { setPicked(on ? null : t.root.id); if (!on) go(t.root) }}>
                <span className="btalk-no">{t.no}</span><b>{author(t.root)}</b><span className="btalk-when">{relativeLabel(t.root.created_at)}{t.root.resolved_at ? ' · 해결' : ''}{!on && t.replies.length ? ` · 답글 ${t.replies.length}` : ''}</span>
                <span className="btalk-text">{t.root.body}</span>
              </button>
              {on && <>
                {t.replies.map(r => <div key={r.id} className="btalk-reply"><b>{author(r)}</b><span className="btalk-when">{relativeLabel(r.created_at)}</span>{mine(r) && <button type="button" className="icon-btn" onClick={() => del(r)} title="답글 지우기" aria-label="답글 지우기"><Trash2 size={12} /></button>}<span className="btalk-text">{r.body}</span></div>)}
                <WriteBox people={people.map(p => p.name)} busy={busy} label="답글" onSend={body => run(() => api.addBoardComment({ board_id: boardId, parent_id: t.root.id, element_id: null, x: 0, y: 0, body }))} />
                <div className="btalk-acts">
                  <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void run(() => api.resolveBoardComment(t.root.id, !t.root.resolved_at))}>{t.root.resolved_at ? <><RotateCcw size={13} /> 다시 열기</> : <><Check size={13} /> 해결</>}</button>
                  {mine(t.root) && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => del(t.root)}><Trash2 size={13} /> 지우기</button>}
                </div>
              </>}
            </div>
          )
        })}
      </div>
    </aside>}
  </>
}

function WriteBox({ people, busy, label, autoFocus, onSend, onCancel }: { people: string[]; busy: boolean; label: string; autoFocus?: boolean; onSend: (body: string) => Promise<boolean>; onCancel?: () => void }) {
  const [v, setV] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const q = mentionQuery(v)
  const names = q === null ? [] : people.filter(n => n.includes(q)).slice(0, 6)
  const send = () => { const b = v.trim(); if (b && !busy) void onSend(b).then(ok => { if (ok) setV('') }) }
  return (
    <div className="btalk-write">
      <textarea ref={box} rows={2} value={v} maxLength={2000} autoFocus={autoFocus} placeholder="내용 · @이름" aria-label={`${label} 내용`} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      {names.length > 0 && <div className="btalk-names" role="group" aria-label="부를 사람">{names.map(n => <button key={n} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setV(putMention(v, n)); box.current?.focus() }}>{n}</button>)}</div>}
      <div className="btalk-acts"><button type="button" className="btn btn-primary btn-sm" disabled={busy || !v.trim()} onClick={send}>{label}</button>{onCancel && <button type="button" className="btn btn-outline btn-sm" onClick={onCancel}>취소</button>}</div>
    </div>
  )
}

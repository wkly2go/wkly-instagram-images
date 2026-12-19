// 슬라이드 목록 (파워포인트 왼쪽 칸처럼 · 2026-12-11 대표 'ppt와 같은 기능')
//  - 번호 · 이름 · 누르면 그 슬라이드로 · 앞뒤로 옮기기 · 복제 · 지우기 · 새 슬라이드 · 글 상자 · 파일 넣기 · 발표
//  - 그림 미리보기는 render 가 돌려준 주소를 한 번만 그림(슬라이드가 바뀌면 다시)
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, FileUp, Layers, Play, Plus, Trash2, Type, X } from 'lucide-react'
import { pageLabel, type PageBox } from '../lib/boardPages'

export function SlidePanel({ pages, current, readOnly, onGo, onMove, onDuplicate, onDelete, onNew, onText, onFiles, onPresent, onClose, onLayers, thumb, busy }: {
  pages: PageBox[]
  current: string | null
  readOnly: boolean
  onGo: (id: string) => void
  onMove: (id: string, by: -1 | 1) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onNew: () => void
  onText: () => void
  onFiles: () => void
  onPresent: (from: number) => void
  onClose: () => void
  /** 레이어 목록으로 바꾸기 (피그마 왼쪽 칸 · 2026-12-19) */
  onLayers?: () => void
  /** 슬라이드 그림 (작은 JPEG 주소) */
  thumb: (id: string) => Promise<string | null>
  busy: string
}) {
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const sig = useRef<Record<string, string>>({})
  // 미리보기: 슬라이드 자리 · 이름이 바뀐 것만, 한 장씩 차례로
  useEffect(() => {
    let alive = true
    void (async () => {
      for (const p of pages) {
        const k = `${Math.round(p.width)}x${Math.round(p.height)}:${(p as { version?: number }).version ?? ''}`
        if (sig.current[p.id] === k && thumbs[p.id]) continue
        const url = await thumb(p.id).catch(() => null)
        if (!alive) return
        sig.current[p.id] = k
        if (url) setThumbs(t => ({ ...t, [p.id]: url }))
      }
    })()
    return () => { alive = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, thumb])

  const curIdx = Math.max(0, pages.findIndex(p => p.id === current))
  return (
    <aside className="slide-panel" aria-label="슬라이드 목록">
      <div className="slide-panel-head">
        <b>슬라이드 {pages.length}</b>
        <button type="button" className="icon-btn" onClick={() => onPresent(curIdx)} disabled={!pages.length} title="발표 — 지금 슬라이드부터 화면 가득 (← → 로 넘김 · Esc 끝)" aria-label="발표"><Play size={14} /></button>
        {onLayers && <button type="button" className="icon-btn" onClick={onLayers} title="레이어 목록 — 요소를 이름으로 고르고 순서 · 잠금 (피그마 왼쪽 칸처럼)" aria-label="레이어 목록"><Layers size={14} /></button>}
        <button type="button" className="icon-btn" onClick={onClose} title="슬라이드 목록 닫기" aria-label="슬라이드 목록 닫기"><X size={14} /></button>
      </div>
      {!readOnly && <div className="slide-panel-tools">
        <button type="button" className="btn btn-primary btn-sm" onClick={onNew} title="틀을 골라 글을 적고 넣음 (회의록 · 제목 + 본문 · 두 칸 …)"><Plus size={13} /> 새 슬라이드</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={onText} disabled={!pages.length} title="지금 슬라이드에 글 상자 하나 — 넣은 뒤 바로 입력"><Type size={13} /> 글</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={onFiles} disabled={!!busy} title="어떤 파일이든 슬라이드로 (PDF · PPT · 사진 · 워드 · 한글 · 엑셀 · 글) — 보드에 끌어다 놓아도 됨"><FileUp size={13} /> {busy || '파일'}</button>
      </div>}
      <ol className="slide-list">
        {pages.map((p, i) => (
          <li key={p.id} className={p.id === current ? 'on' : ''}>
            <button type="button" className="slide-item" onClick={() => onGo(p.id)} onDoubleClick={() => onPresent(i)} title={`${pageLabel(p, i)} 로 이동 · 두 번 누르면 여기서부터 발표`}>
              <i>{i + 1}</i>
              <span className="slide-item-img" style={{ aspectRatio: `${Math.max(1, p.width)} / ${Math.max(1, p.height)}` }}>{thumbs[p.id] ? <img src={thumbs[p.id]} alt="" /> : null}</span>
              <small>{pageLabel(p, i)}</small>
            </button>
            {!readOnly && <span className="slide-item-acts">
              <button type="button" onClick={() => onMove(p.id, -1)} disabled={i === 0} title="앞으로" aria-label={`${i + 1}번 앞으로`}><ArrowUp size={12} /></button>
              <button type="button" onClick={() => onMove(p.id, 1)} disabled={i === pages.length - 1} title="뒤로" aria-label={`${i + 1}번 뒤로`}><ArrowDown size={12} /></button>
              <button type="button" onClick={() => onDuplicate(p.id)} title="복제 — 바로 뒤에 같은 슬라이드" aria-label={`${i + 1}번 복제`}><Copy size={12} /></button>
              <button type="button" onClick={() => onDelete(p.id)} title="슬라이드 지우기 (안의 것까지)" aria-label={`${i + 1}번 지우기`}><Trash2 size={12} /></button>
            </span>}
          </li>
        ))}
      </ol>
      {!pages.length && <p className="t-cap slide-empty">아직 슬라이드가 없습니다. '새 슬라이드'나 '파일'로 시작하세요.</p>}
    </aside>
  )
}

/** 발표 보기: 화면 가득 한 장씩 (← → · 스페이스 · 누르기 · Esc) */
export function SlidePresent({ count, start, render, onClose }: { count: number; start: number; render: (i: number) => Promise<string | null>; onClose: () => void }) {
  const [i, setI] = useState(start)
  const [url, setUrl] = useState<string | null>(null)
  const cache = useRef<Record<number, string>>({})
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    const show = async (n: number) => {
      if (!cache.current[n]) { const u = await render(n).catch(() => null); if (u) cache.current[n] = u }
      return cache.current[n] ?? null
    }
    void show(i).then(u => { if (alive) setUrl(u) })
    if (i + 1 < count) void show(i + 1)
    return () => { alive = false }
  }, [i, count, render])
  useEffect(() => {
    box.current?.focus()
    void box.current?.requestFullscreen?.().catch(() => {})
    const off = () => { if (!document.fullscreenElement) onClose() }
    document.addEventListener('fullscreenchange', off)
    return () => {
      document.removeEventListener('fullscreenchange', off)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [onClose])
  const go = (by: number) => setI(v => Math.min(count - 1, Math.max(0, v + by)))
  return (
    <div className="slide-present" ref={box} tabIndex={-1} role="dialog" aria-label="발표"
      onKeyDown={e => {
        if (e.key === 'Escape') onClose()
        else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go(1) }
        else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(-1) }
      }}
      onClick={e => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); go(e.clientX < r.left + r.width / 3 ? -1 : 1) }}>
      {url ? <img src={url} alt={`슬라이드 ${i + 1}`} /> : <p>슬라이드를 그리는 중입니다…</p>}
      <span className="slide-present-n">{i + 1} / {count}</span>
      <button type="button" className="slide-present-x" onClick={e => { e.stopPropagation(); onClose() }} aria-label="발표 끝">끝내기 (Esc)</button>
    </div>
  )
}

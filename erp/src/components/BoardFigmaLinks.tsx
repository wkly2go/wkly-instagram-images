// 화이트보드 › 피그마 연결 (2026-12-19 대표 '피그마 페이지 바로 연결할 수 있도록 만들고 연동 되도록')
//  - 피그마 주소를 붙여 넣고 페이지를 고르면 그 페이지의 프레임이 보드에 고칠 수 있는 요소로 놓이고, 연결로 남는다.
//  - 피그마가 바뀌면 '지금 맞추기'(또는 자동)로 보드의 그 요소들을 다시 맞춘다. 방향은 피그마 → 보드 하나뿐 · 피그마 원본은 바뀌지 않음.
//  - 보드에서 고친 요소 · 보드에 새로 얹은 요소는 그대로 둔다. 받아 오기 · 그리기는 편집기(BoardEditorCore)가 함.
import { useState } from 'react'
import { ExternalLink, Link2, RefreshCw, Unlink, X } from 'lucide-react'
import { LINK_MAX, LINK_MAX_FRAMES, pagesOf, type FigmaLink, type LinkFrame, holdLabel } from '../lib/figmaLink'

export interface LinkOutline { key: string; title: string; frames: LinkFrame[]; node: string | null; modified?: string | null }

const when = (iso: string | null) => {
  if (!iso) return '아직 안 맞춤'
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function BoardFigmaLinks({ links, pending, busy, outline, onAdd, onSync, onAuto, onRemove, onClose }: {
  links: FigmaLink[]
  /** 피그마가 바뀌어 맞출 것이 있는 연결 */
  pending: Record<string, boolean>
  /** 지금 맞추는 연결의 표 (없으면 null) */
  busy: string | null
  outline: (url: string) => Promise<LinkOutline>
  onAdd: (p: { url: string; outline: LinkOutline; page: string | null; nodes: { id: string; name: string }[] }) => void
  onSync: (link: FigmaLink, overwrite: boolean) => void
  onAuto: (link: FigmaLink, on: boolean) => void
  onRemove: (link: FigmaLink, withElements: boolean) => void
  onClose: () => void
}) {
  const [url, setUrl] = useState('')
  const [reading, setReading] = useState(false)
  const [err, setErr] = useState('')
  const [got, setGot] = useState<{ url: string; o: LinkOutline } | null>(null)
  const [pick, setPick] = useState('')
  const pages = got ? pagesOf(got.o.frames) : []
  const nodeFrame = got?.o.node ? got.o.frames.find(f => f.id === got.o.node) ?? null : null
  const read = async () => {
    const u = url.trim()
    if (!u) return
    setReading(true); setErr('')
    try {
      const o = await outline(u)
      setGot({ url: u, o })
      const ps = pagesOf(o.frames)
      const nf = o.node ? o.frames.find(f => f.id === o.node) : null
      // 주소가 프레임을 가리키면 그 프레임이 든 페이지를 먼저 고름
      setPick(nf ? `p:${nf.page}` : ps[0] ? `p:${ps[0].page}` : '')
      if (!ps.length) setErr('이 파일에서 프레임을 찾지 못했습니다. 피그마에서 프레임을 만든 뒤 다시 읽어 주세요.')
    } catch (e) { setGot(null); setErr(e instanceof Error ? e.message : '피그마 주소를 읽지 못했습니다.') } finally { setReading(false) }
  }
  const add = () => {
    if (!got || !pick) return
    if (pick === 'node' && nodeFrame) onAdd({ url: got.url, outline: got.o, page: null, nodes: [{ id: nodeFrame.id, name: nodeFrame.name }] })
    else onAdd({ url: got.url, outline: got.o, page: pick.slice(2), nodes: [] })
    setGot(null); setUrl(''); setPick('')
  }
  const count = pick === 'node' ? 1 : pages.find(p => `p:${p.page}` === pick)?.count ?? 0
  return (
    <div className="board-figma board-flinks" role="dialog" aria-label="피그마 연결">
      <div className="board-figma-head">
        <b>피그마 연결</b>
        <span className="grow" />
        <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기" title="닫기"><X size={14} /></button>
      </div>
      <p className="board-figma-note">피그마 페이지를 이 보드에 이어 두면, 피그마가 바뀔 때 보드의 그 요소들을 다시 맞춥니다. ‘실시간으로 맞추기’를 켜 두면 보드가 보이는 동안 누르지 않아도 15~20초 안팎으로 따라 바뀌고, 피그마에서 이 화면으로 돌아오면 바로 살핍니다. 피그마 → 보드 한 방향이고 피그마 원본은 바뀌지 않습니다.</p>
      {links.length > 0 && <ul className="board-flink-list">
        {links.map(l => (
          <li key={l.stamp} className={pending[l.stamp] ? 'pending' : ''}>
            <div className="board-flink-top">
              <b>{l.title || '피그마 파일'}</b>
              <span className="board-figma-meta">{l.page ? `페이지 ‘${l.page}’` : '고른 프레임'} · 프레임 {l.nodes.length}개 · {when(l.synced_at)}</span>
              {pending[l.stamp] && !holdLabel(l.hold) && <span className="board-flink-flag">피그마가 바뀜</span>}
              {holdLabel(l.hold) ? <span className="board-flink-flag">피그마 요청 한도로 쉬는 중 · {holdLabel(l.hold)}</span> : l.auto && <span className="board-flink-live">실시간</span>}
            </div>
            <div className="board-flink-acts">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onSync(l, false)} disabled={!!busy} title="피그마의 지금 내용으로 맞춤 — 보드에서 고친 요소 · 새로 얹은 요소는 그대로"><RefreshCw size={13} /> {busy === l.stamp ? '맞추는 중…' : '지금 맞추기'}</button>
              <a className="btn btn-outline btn-sm" href={l.url} target="_blank" rel="noopener noreferrer" title="이 페이지를 피그마에서 열기 (새 창)"><ExternalLink size={13} /> 피그마에서 열기</a>
              <label className="board-flink-auto" title="보드가 보이는 동안 15초쯤마다 피그마를 살펴 저절로 맞춤 (프레임이 많으면 더 걸림 · 그림은 새로 생긴 것만 받음 — 그림까지 다시 받으려면 ‘지금 맞추기’)"><input type="checkbox" checked={l.auto} onChange={e => onAuto(l, e.target.checked)} /> 실시간으로 맞추기</label>
            </div>
            <div className="board-flink-acts minor">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm('보드에서 고친 요소도 피그마 내용으로 되돌립니다. 맞출까요?')) onSync(l, true) }} disabled={!!busy} title="보드에서 고친 요소까지 피그마 내용으로">피그마 내용으로 모두 덮어쓰기</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRemove(l, false)} disabled={!!busy} title="연결만 끊음 — 보드의 요소는 그대로 남고 더는 맞추지 않음"><Unlink size={13} /> 연결 끊기</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm('이 연결로 보드에 놓인 요소를 모두 지우고 연결을 끊습니다. 지울까요?')) onRemove(l, true) }} disabled={!!busy} title="연결을 끊고 이 연결로 놓인 요소도 지움">요소까지 지우기</button>
            </div>
          </li>
        ))}
      </ul>}
      {links.length < LINK_MAX ? (
        <>
          <form className="board-figma-link" onSubmit={e => { e.preventDefault(); void read() }}>
            <input className="input" value={url} onChange={e => setUrl(e.target.value)} placeholder="피그마 주소 붙여 넣기 (figma.com/…)" aria-label="피그마 주소" />
            <button type="submit" className="btn btn-outline btn-sm" disabled={reading || !url.trim()}><Link2 size={13} /> {reading ? '읽는 중…' : '읽기'}</button>
          </form>
          {err && <p className="board-figma-note" role="alert">{err}</p>}
          {got && pages.length > 0 && (
            <div className="board-flink-new">
              <label className="board-figma-pick">
                <span className="board-figma-meta">‘{got.o.title || '피그마 파일'}’ 에서 이을 곳</span>
                <select className="input" value={pick} onChange={e => setPick(e.target.value)} aria-label="이을 페이지">
                  {pages.map(p => <option key={p.page} value={`p:${p.page}`}>페이지 ‘{p.page}’ · 프레임 {p.count}개</option>)}
                  {nodeFrame && <option value="node">주소의 프레임만 · {nodeFrame.name || nodeFrame.id}</option>}
                </select>
              </label>
              <div className="board-figma-foot">
                <span className="board-figma-meta">{count > LINK_MAX_FRAMES ? `프레임이 많아 앞의 ${LINK_MAX_FRAMES}개만 잇습니다` : '글 · 도형은 보드에서 고칠 수 있는 요소로 놓입니다'}</span>
                <span className="grow" />
                <button type="button" className="btn btn-primary btn-sm" onClick={add} disabled={!!busy || !pick}>{busy === 'new' ? '불러오는 중…' : '이 보드에 연결'}</button>
              </div>
            </div>
          )}
        </>
      ) : <p className="board-figma-note">한 보드에 연결은 {LINK_MAX}개까지입니다.</p>}
    </div>
  )
}

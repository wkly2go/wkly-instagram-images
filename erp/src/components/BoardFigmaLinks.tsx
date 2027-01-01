// 화이트보드 › 피그마 연결 (2026-12-19 대표 '피그마 페이지 바로 연결할 수 있도록 만들고 연동 되도록')
//  - 피그마 주소를 붙여 넣고 페이지를 고르면 그 페이지의 프레임이 보드에 고칠 수 있는 요소로 놓이고, 연결로 남는다.
//  - 피그마가 바뀌면 '지금 맞추기'(또는 자동)로 보드의 그 요소들을 다시 맞춘다. 여기까지는 피그마 → 보드 한 방향.
//  - 양방향(2027-01-02 대표 '양방향으로 실시간 연결되도록 만들어'): '양방향 켜기' → 피그마에서 회사 플러그인을 켜 두는 동안 보드에서 고친 것도 피그마에 바로 들어감(useFigmaBridge.ts).
//  - 보드에서 고친 요소 · 보드에 새로 얹은 요소는 그대로 둔다. 받아 오기 · 그리기는 편집기(BoardEditorCore)가 함.
import { useState } from 'react'
import { ArrowLeftRight, Copy, Download, ExternalLink, Link2, RefreshCw, Unlink, X } from 'lucide-react'
import { pairText } from '../lib/figmaBridge'
import type { BridgeStatus } from '../lib/figmaBridgeBoard'
import { copyText } from '../lib/board'
import { LINK_MAX, LINK_MAX_FRAMES, pagesOf, type FigmaLink, type LinkFrame, holdLabel } from '../lib/figmaLink'

export interface LinkOutline { key: string; title: string; frames: LinkFrame[]; node: string | null; modified?: string | null }

const when = (iso: string | null) => {
  if (!iso) return '아직 안 맞춤'
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 양방향: 켜기 → 준비 세 단계 → 이어지면 상태 한 줄 */
function TwoWay({ l, s, onBridge, onPush, onPull, onPlugin }: { l: FigmaLink; s: BridgeStatus | undefined; onBridge: (on: boolean) => void; onPush: () => void; onPull: () => void; onPlugin: () => Promise<void> }) {
  const [msg, setMsg] = useState('')
  if (!l.bridge) return (
    <div className="board-flink-two">
      <span>보드에서 고친 것도 피그마에 바로 넣으려면 켜세요. 피그마 원본이 바뀝니다.</span>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => onBridge(true)}><ArrowLeftRight size={13} /> 양방향 켜기</button>
    </div>
  )
  const copy = async () => setMsg(await copyText(pairText(l.key, l.bridge!.code)) ? '번호를 복사했습니다. 피그마의 플러그인 창에 붙여 넣으세요.' : '복사하지 못했습니다. 다시 눌러 주세요.')
  return (
    <div className="board-flink-two on">
      <div className="board-flink-top"><b>양방향</b>{s?.live ? <span className="board-flink-live">{s.who || '피그마'}의 피그마와 이어짐</span> : <span className="board-figma-meta">플러그인을 기다리는 중</span>}</div>
      {s?.live ? <>
        <span>{s.lead ? '보드와 피그마가 서로 바로 따라 바뀝니다. 같은 것을 함께 고치면 나중에 고친 것이 남습니다.' : '다른 화면이 피그마와 주고받고 있습니다. 여기서 고친 것은 저장될 때 함께 들어갑니다.'} 보드에서 지운 것은 피그마에서 숨김으로 바뀝니다.</span>
        {s.waiting > 0 && <div className="board-flink-acts">
          <span>아직 피그마에 보내지 않은 것 {s.waiting}개</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onPush}>피그마로 보내기</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { if (window.confirm('보드에서 고친 것을 버리고 피그마 내용으로 되돌립니다. 되돌릴까요?')) onPull() }}>피그마 내용으로</button>
        </div>}
        {s.only > 0 && <span>보드에만 있는 것 {s.only}개 (새 사진 · 손그림 · 돌린 것은 피그마로 가지 않습니다)</span>}
      </> : <ol className="board-flink-steps">
        <li><span>플러그인을 받아 압축을 풉니다. 컴퓨터마다 처음 한 번만 합니다.</span><button type="button" className="btn btn-outline btn-sm" onClick={() => { setMsg(''); void onPlugin().catch(e => setMsg(e instanceof Error ? e.message : '플러그인을 받지 못했습니다.')) }}><Download size={13} /> 플러그인 받기</button></li>
        <li><span>피그마 데스크톱 앱에서 이 파일을 열고, 메뉴의 플러그인 › 개발 › ‘매니페스트에서 플러그인 가져오기’로 푼 폴더의 manifest.json 을 고릅니다.</span></li>
        <li><span>플러그인 › 개발 › ‘위클리 보드 연결’을 켜고 번호를 붙여 넣습니다. 쓰는 동안 그 창을 켜 둡니다.</span><button type="button" className="btn btn-primary btn-sm" onClick={() => void copy()}><Copy size={13} /> 번호 복사</button></li>
      </ol>}
      {(s?.note || (!s?.live && msg)) && <span role="status">{s?.note || msg}</span>}
      <div className="board-flink-acts minor">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm('번호를 새로 만들면 지금 이어진 플러그인은 끊깁니다. 새로 만들까요?')) onBridge(true) }} title="번호를 아는 사람을 끊고 싶을 때">새 번호</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onBridge(false)}>양방향 끄기</button>
      </div>
    </div>
  )
}

export function BoardFigmaLinks({ links, pending, busy, bridge, outline, onAdd, onSync, onAuto, onRemove, onBridge, onPush, onPull, onPlugin, onClose }: {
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
  /** 양방향 상태 (없으면 이 화면에서는 켤 수 없음) */
  bridge?: Record<string, BridgeStatus>
  onBridge: (link: FigmaLink, on: boolean) => void
  onPush: (link: FigmaLink) => void
  onPull: (link: FigmaLink) => void
  onPlugin: () => Promise<void>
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
      <p className="board-figma-note">피그마 페이지를 이 보드에 이어 두면, 피그마가 바뀔 때 보드의 그 요소들을 다시 맞춥니다. ‘실시간으로 맞추기’를 켜 두면 보드가 보이는 동안 누르지 않아도 15~20초 안팎으로 따라 바뀌고, 피그마에서 이 화면으로 돌아오면 바로 살핍니다. ‘양방향’을 켜지 않은 연결은 피그마 원본을 바꾸지 않습니다.</p>
      {links.length > 0 && <ul className="board-flink-list">
        {links.map(l => (
          <li key={l.stamp} className={pending[l.stamp] ? 'pending' : ''}>
            <div className="board-flink-top">
              <b>{l.title || '피그마 파일'}</b>
              <span className="board-figma-meta">{l.page ? `페이지 ‘${l.page}’` : '고른 프레임'} · 프레임 {l.nodes.length}개 · {when(l.synced_at)}</span>
              {pending[l.stamp] && !holdLabel(l.hold) && <span className="board-flink-flag">피그마가 바뀜</span>}
              {holdLabel(l.hold) ? <span className="board-flink-flag">피그마 요청 한도로 쉬는 중 · {holdLabel(l.hold)}</span> : l.auto && !bridge?.[l.stamp]?.live && <span className="board-flink-live">실시간</span>}
            </div>
            <div className="board-flink-acts">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onSync(l, false)} disabled={!!busy} title="피그마의 지금 내용으로 맞춤 — 보드에서 고친 요소 · 새로 얹은 요소는 그대로"><RefreshCw size={13} /> {busy === l.stamp ? '맞추는 중…' : '지금 맞추기'}</button>
              <a className="btn btn-outline btn-sm" href={l.url} target="_blank" rel="noopener noreferrer" title="이 페이지를 피그마에서 열기 (새 창)"><ExternalLink size={13} /> 피그마에서 열기</a>
              <label className="board-flink-auto" title="보드가 보이는 동안 15초쯤마다 피그마를 살펴 저절로 맞춤 (프레임이 많으면 더 걸림 · 그림은 새로 생긴 것만 받음 — 그림까지 다시 받으려면 ‘지금 맞추기’)"><input type="checkbox" checked={l.auto} onChange={e => onAuto(l, e.target.checked)} /> 실시간으로 맞추기</label>
            </div>
            {bridge && <TwoWay l={l} s={bridge[l.stamp]} onBridge={on => onBridge(l, on)} onPush={() => onPush(l)} onPull={() => onPull(l)} onPlugin={onPlugin} />}
            <div className="board-flink-acts minor">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm('보드에서 고친 요소도 피그마 내용으로 되돌립니다. 맞출까요?')) onSync(l, true) }} disabled={!!busy || !!bridge?.[l.stamp]?.live} title="보드에서 고친 요소까지 피그마 내용으로">피그마 내용으로 모두 덮어쓰기</button>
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

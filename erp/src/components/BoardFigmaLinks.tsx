// 화이트보드 › 피그마 연결 (2026-12-19 대표 '피그마 페이지 바로 연결할 수 있도록 만들고 연동 되도록')
//  - 피그마 주소를 붙여 넣고 페이지를 고르면 그 페이지의 프레임이 보드에 고칠 수 있는 요소로 놓이고, 연결로 남는다.
//  - 피그마가 바뀌면 '지금 맞추기'(또는 자동)로 보드의 그 요소들을 다시 맞춘다. 여기까지는 피그마 → 보드 한 방향.
//  - 양방향(2027-01-02 대표 '양방향으로 실시간 연결되도록 만들어'): '양방향 켜기' → 피그마에서 회사 플러그인을 켜 두는 동안 보드에서 고친 것도 피그마에 바로 들어감(useFigmaBridge.ts).
//  - 보드에서 고친 요소 · 보드에 새로 얹은 요소는 그대로 둔다. 받아 오기 · 그리기는 편집기(BoardEditorCore)가 함.
import { useEffect, useState } from 'react'
import { ArrowLeftRight, Copy, Download, ExternalLink, Link2, RefreshCw, Undo2, Unlink, X } from 'lucide-react'
import { pairText } from '../lib/figmaBridge'
import type { BridgeStatus } from '../lib/figmaBridgeBoard'
import { copyText } from '../lib/board'
import type { CompareNext, DiffItem } from '../lib/figmaDiff'
import { clock, linkState, PACE, PACE_NOTE, type LinkSeen } from '../lib/figmaWatch'
import { BoardFigmaDiff } from './BoardFigmaDiff'
import { LINK_MAX, LINK_MAX_FRAMES, pagesOf, type FigmaLink, type LinkFrame } from '../lib/figmaLink'

export interface LinkOutline { key: string; title: string; frames: LinkFrame[]; node: string | null; modified?: string | null }

/** 양방향: 켜기 → 준비 세 단계 → 이어지면 상태 한 줄 */
function TwoWay({ l, s, onBridge, onPush, onCompare, onPlugin }: { l: FigmaLink; s: BridgeStatus | undefined; onBridge: (on: boolean, fresh?: boolean) => void; onPush: () => void; onCompare: () => void; onPlugin: () => Promise<void> }) {
  const [msg, setMsg] = useState('')
  const live = !!s?.live
  useEffect(() => { setMsg('') }, [live])
  const getPlugin = <button type="button" className="btn btn-outline btn-sm" onClick={() => { setMsg(''); void onPlugin().catch(e => setMsg(e instanceof Error ? e.message : '플러그인을 받지 못했습니다.')) }}><Download size={13} /> 플러그인 받기</button>
  if (!l.bridge || l.bridge.off) return (
    <div className="board-flink-two">
      <span>보드에서 고친 것도 피그마에 바로 넣으려면 켜세요. 피그마 원본이 바뀝니다.{l.bridge ? ' 전에 쓰던 번호를 그대로 씁니다.' : ''}</span>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => onBridge(true)}><ArrowLeftRight size={13} /> 양방향 켜기</button>
    </div>
  )
  const copy = async () => setMsg(await copyText(pairText(l.key, l.bridge!.code)) ? '번호를 복사했습니다. 피그마의 플러그인 창에 붙여 넣으세요.' : '복사하지 못했습니다. 다시 눌러 주세요.')
  return (
    <div className="board-flink-two on">
      <div className="board-flink-top"><b>양방향</b>{s?.live ? <span className="board-flink-live">{s.who || '피그마'}의 피그마와 이어짐</span> : <span className="board-figma-meta">플러그인을 기다리는 중</span>}</div>
      {s?.live ? <>
        <span>{s.lead ? '보드와 피그마가 서로 바로 따라 바뀝니다. 같은 것을 함께 고치면 나중에 고친 것이 남습니다.' : '다른 화면이 피그마와 주고받고 있습니다. 여기서 고친 것은 저장될 때 함께 들어갑니다.'} 보드에서 지운 것은 피그마에서 숨김으로 바뀝니다.</span>
        <span>프레임의 자리 · 크기 · 이름은 피그마에서 보드로만 옵니다. 오가지 않는 것: 돌린 사진, 사진의 둥근 모서리, 글 기울임, 손글씨 · Nunito · 코드 글꼴, 그림자와 그라데이션. 피그마에서 그린 벡터는 보드에 그림으로 보입니다.</span>
        {s.waiting > 0 && <div className="board-flink-acts">
          <span>아직 피그마에 보내지 않은 것 {s.waiting}개</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onPush}>피그마로 보내기</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={onCompare} title="무엇이 다른지 보고, 고른 것만 피그마 내용으로 바꿈">차이 보고 고르기</button>
        </div>}
        {s.only > 0 && <span>보드에만 있는 것 {s.only}개 ({s.old ? '지금 플러그인으로는 피그마로 가지 않습니다' : '돌린 사진과 그림, 다른 슬라이드로 옮긴 것은 피그마로 가지 않습니다'})</span>}
        {s.old && <div className="board-flink-acts" role="status"><span>피그마에서 쓰는 플러그인이 예전 것이라 자리 · 크기 · 색 · 글 말고는 피그마로 가지 않습니다. 새로 받아 압축을 풀고, 피그마에서 다시 가져와 주세요. 번호는 그대로 씁니다.</span>{getPlugin}</div>}
      </> : <ol className="board-flink-steps">
        <li><span>플러그인을 받아 압축을 풉니다. 컴퓨터마다 처음 한 번만 합니다.</span>{getPlugin}</li>
        <li><span>피그마 데스크톱 앱에서 이 파일을 열고, 메뉴의 플러그인 › 개발 › ‘매니페스트에서 플러그인 가져오기’로 푼 폴더의 manifest.json 을 고릅니다.</span></li>
        <li><span>플러그인 › 개발 › ‘위클리 보드 연결’을 켜고 번호를 붙여 넣습니다. 쓰는 동안 그 창을 켜 둡니다.</span><button type="button" className="btn btn-primary btn-sm" onClick={() => void copy()}><Copy size={13} /> 번호 복사</button></li>
      </ol>}
      {(s?.note || msg) && <span role="status">{s?.note || msg}</span>}
      <div className="board-flink-acts minor">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm('번호를 새로 만들면 지금 이어진 플러그인은 끊깁니다. 새로 만들까요?')) onBridge(true, true) }} title="번호를 아는 사람을 끊고 싶을 때">새 번호</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onBridge(false)}>양방향 끄기</button>
      </div>
    </div>
  )
}

export function BoardFigmaLinks({ links, pending, busy, seen, undo, bridge, outline, onAdd, onSync, onAuto, onRemove, onBridge, onPush, onCompare, onApply, onCompareEnd, onUndo, onPlugin, onClose }: {
  links: FigmaLink[]
  /** 피그마가 바뀌어 맞출 것이 있는 연결 */
  pending: Record<string, boolean>
  /** 지금 맞추는 연결의 표 (없으면 null) */
  busy: string | null
  outline: (url: string) => Promise<LinkOutline>
  onAdd: (p: { url: string; outline: LinkOutline; page: string | null; nodes: { id: string; name: string }[] }) => void
  /** 연결마다 마지막 확인 · 오류 (이 화면의 것) */
  seen: Record<string, LinkSeen>
  /** 방금 피그마 내용으로 덮어 되돌릴 수 있는 연결 */
  undo: string | null
  onSync: (link: FigmaLink) => void
  onAuto: (link: FigmaLink, on: boolean) => void
  onRemove: (link: FigmaLink, withElements: boolean) => void
  /** 양방향 상태 (없으면 이 화면에서는 켤 수 없음) */
  bridge?: Record<string, BridgeStatus>
  /** fresh = 짝 번호를 새로 만듦 (아니면 켜고 끌 때 그대로) */
  onBridge: (link: FigmaLink, on: boolean, fresh?: boolean) => void
  onPush: (link: FigmaLink) => void
  /** 피그마와 다른 것을 읽어 옴 (아직 바꾸지 않음 · 못 읽으면 null) */
  onCompare: (link: FigmaLink) => Promise<DiffItem[] | null>
  /** 고른 것을 넣고, 창에 이어서 보일 것을 돌려줌 (다 됐으면 null) */
  onApply: (link: FigmaLink, picked: Set<string>) => Promise<CompareNext | null>
  onCompareEnd: () => void
  onUndo: () => void
  onPlugin: () => Promise<void>
  onClose: () => void
}) {
  const [url, setUrl] = useState('')
  const [reading, setReading] = useState(false)
  const [err, setErr] = useState('')
  const [got, setGot] = useState<{ url: string; o: LinkOutline } | null>(null)
  const [pick, setPick] = useState('')
  const [diff, setDiff] = useState<(CompareNext & { stamp: string; n: number }) | null>(null)
  const compare = async (l: FigmaLink) => { setDiff(null); const items = await onCompare(l); if (items) setDiff({ stamp: l.stamp, items, keep: new Set(), again: new Set(), note: '', n: Date.now() }) }
  const apply = async (l: FigmaLink, p: Set<string>) => { const r = await onApply(l, p); setDiff(d => (d?.stamp === l.stamp ? r && { ...r, stamp: l.stamp, n: Date.now() } : d)) }
  const endCompare = () => { setDiff(null); onCompareEnd() }
  // 쉬는 시간 · 끊김이 바뀌면 상태 글도 따라 바뀌게
  const [now, setNow] = useState(() => Date.now())
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 5_000)
    const net = () => setOnline(navigator.onLine)
    window.addEventListener('online', net); window.addEventListener('offline', net)
    return () => { window.clearInterval(t); window.removeEventListener('online', net); window.removeEventListener('offline', net) }
  }, [])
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
      <p className="board-figma-note">‘실시간으로 맞추기’를 켜 두면 {PACE_NOTE} 보드에서 고친 것은 그대로 둡니다. ‘양방향’을 켜지 않은 연결은 피그마 원본을 바꾸지 않습니다.</p>
      {links.length > 0 && <ul className="board-flink-list">
        {links.map(l => {
          const s = seen[l.stamp], live = !!bridge?.[l.stamp]?.live, open = diff?.stamp === l.stamp
          const st = linkState(l, s, { now, busy: busy === l.stamp, bridged: live, online, picking: open && diff.items.length > 0 })
          return <li key={l.stamp} className={pending[l.stamp] ? 'pending' : ''}>
            <div className="board-flink-top">
              <b>{l.title || '피그마 파일'}</b>
              <span className="board-figma-meta">{l.page ? `페이지 ‘${l.page}’` : '고른 프레임'} · 프레임 {l.nodes.length}개</span>
              {pending[l.stamp] && <span className="board-flink-flag">피그마가 바뀜 · 아직 안 넣음</span>}
            </div>
            <div className={`board-flink-state ${st.tone}`} role="status"><b>{st.label}</b><span>{st.why}</span></div>
            <dl className="board-flink-times">
              <div><dt>마지막 확인</dt><dd>{live ? '계속 이어져 있음' : clock(Math.max(s?.checked ?? 0, Date.parse(l.synced_at ?? '') || 0) || null, now)}</dd></div>
              <div><dt>마지막 적용</dt><dd>{clock(l.applied_at ?? l.synced_at, now)}</dd></div>
              {s?.error && <div><dt>오류 난 때</dt><dd>{clock(s.error.at, now)}</dd></div>}
            </dl>
            <div className="board-flink-acts">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => { if (open) endCompare(); onSync(l) }} disabled={!!busy} title="피그마의 지금 내용으로 맞춤 — 보드에서 고친 요소 · 새로 얹은 요소는 그대로"><RefreshCw size={13} /> {busy === l.stamp ? '맞추는 중…' : '지금 맞추기'}</button>
              <a className="btn btn-outline btn-sm" href={l.url} target="_blank" rel="noopener noreferrer" title="이 페이지를 피그마에서 열기 (새 창)"><ExternalLink size={13} /> 피그마에서 열기</a>
              <label className="board-flink-auto" title={`보드가 보이는 동안 ${PACE} 피그마를 확인해 저절로 맞춤 (프레임이 많거나 여럿이 보면 더 걸림)`}><input type="checkbox" checked={l.auto} onChange={e => onAuto(l, e.target.checked)} /> 실시간으로 맞추기</label>
            </div>
            {bridge && <TwoWay l={l} s={bridge[l.stamp]} onBridge={(on, fresh) => onBridge(l, on, fresh)} onPush={() => onPush(l)} onCompare={() => void compare(l)} onPlugin={onPlugin} />}
            {open && <BoardFigmaDiff key={diff.n} items={diff.items} keep={diff.keep} again={diff.again} note={diff.note} busy={busy === l.stamp} onApply={p => void apply(l, p)} onClose={endCompare} />}
            {undo === l.stamp && <div className="board-flink-acts"><span>피그마 내용으로 바꿨습니다.</span><button type="button" className="btn btn-outline btn-sm" onClick={onUndo}><Undo2 size={13} /> 덮기 전으로 되돌리기</button></div>}
            <div className="board-flink-acts minor">
              {!live && !open && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void compare(l)} disabled={!!busy} title="보드에서 고치거나 지운 것이 피그마와 어떻게 다른지 보고, 고른 것만 피그마 내용으로">보드에서 고친 것과 비교{s?.kept ? ` (${s.kept}개)` : ''}</button>}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRemove(l, false)} disabled={!!busy} title="연결만 끊음 — 보드의 요소는 그대로 남고 더는 맞추지 않음"><Unlink size={13} /> 연결 끊기</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { if (window.confirm('이 연결로 보드에 놓인 요소를 모두 지우고 연결을 끊습니다. 지울까요?')) onRemove(l, true) }} disabled={!!busy} title="연결을 끊고 이 연결로 놓인 요소도 지움">요소까지 지우기</button>
            </div>
          </li>
        })}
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

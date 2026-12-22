// 견적 고객 확인 — 고객 화면 /e/<토큰> (2026-12-22)
//  - 로그인 없음 · 인트라넷 메뉴 없음 · 밝은 화면 · 휴대폰 우선. 만들 때 찍어 둔 사본 하나만 보이고 답은 한 번만 남긴다
//  - 보이는 것: 품목 · 규격 · 수량 · 단위 · 단가 · 금액 · 합계 (원가 · 업체 · 내부 메모는 사본에 없음 · lib/estimateShare.ts)
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { manwon } from '../lib/date'
import { SHARE_NAME_MAX, SHARE_NOTE_MAX, SHARE_TOKEN_RE, respondProblem, shareGroups, type ShareResponse, type ShareView } from '../lib/estimateShare'
import { respondShare, viewShare } from '../lib/estimateShareGuest'
import './EstimateSharePage.css'

export function mountEstimateShare(el: HTMLElement) {
  const token = window.location.pathname.match(/^\/e\/([^/?#]+)\/?$/)?.[1] ?? ''
  for (const [name, content] of [['robots', 'noindex, nofollow'], ['referrer', 'no-referrer']]) {
    const tag = document.createElement('meta')
    tag.name = name
    tag.content = content
    document.head.appendChild(tag)
  }
  document.querySelector('link[rel="manifest"]')?.remove()
  delete document.documentElement.dataset.theme // 고객 화면은 늘 밝게
  document.title = '견적 확인'
  createRoot(el).render(<ErrorBoundary area="견적 확인" full><EstimateSharePage token={SHARE_TOKEN_RE.test(token) ? token : null} /></ErrorBoundary>)
}

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }) : '')
type Phase = 'loading' | 'gone' | 'network' | 'open'

function EstimateSharePage({ token }: { token: string | null }) {
  const [phase, setPhase] = useState<Phase>(token ? 'loading' : 'gone')
  const [view, setView] = useState<ShareView | null>(null)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    if (!token) return
    setPhase('loading')
    const r = await viewShare(token)
    if (!r.ok) { setPhase(r.reason); return }
    setView(r.view)
    setPhase('open')
  }
  useEffect(() => { void load() }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (response: ShareResponse) => {
    if (!token || !view || busy) return
    const problem = respondProblem(response, name, note)
    if (problem) { setError(problem); return }
    setBusy(true)
    setError(null)
    const ok = await respondShare(token, response, name.trim(), note.trim())
    setBusy(false)
    if (ok === null) { setError('보내지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); return }
    if (!ok) { setError('답을 받을 수 없는 링크입니다. 이미 답을 보내셨거나 기한이 지났습니다.'); void load(); return }
    setView({ ...view, response, responded_at: new Date().toISOString() })
    window.scrollTo({ top: 0 })
  }

  if (phase === 'loading') return <div className="esp esp-center"><p role="status">견적을 불러오고 있습니다.</p></div>
  if (phase !== 'open' || !view)
    return (
      <div className="esp esp-center">
        <div className="esp-card esp-msg">
          <h1>{phase === 'network' ? '견적을 불러오지 못했습니다' : '열 수 없는 링크입니다'}</h1>
          <p>{phase === 'network' ? '인터넷 연결을 확인한 뒤 다시 시도해 주세요.' : '주소가 잘렸거나 확인 기한이 지났습니다. 견적을 보내 드린 담당자에게 알려 주세요.'}</p>
          {phase === 'network' && <button type="button" className="esp-btn" onClick={() => void load()}>다시 시도</button>}
        </div>
      </div>
    )

  const s = view.snapshot
  const groups = shareGroups(s.lines)
  return (
    <div className="esp">
      <main className="esp-wrap">
        <header className="esp-card esp-head">
          <span className="esp-kicker">견적 확인</span>
          <h1>{s.title}</h1>
          <p className="esp-meta"><span>{s.revision}차 견적</span><span>{day(view.expires_at)}까지 확인</span></p>
        </header>

        {view.response && (
          <p className="esp-banner" role="status">
            {view.response === '확인' ? '견적을 확인했다고 답하셨습니다.' : '수정 요청을 보내셨습니다.'} {day(view.responded_at)} · 담당자가 확인한 뒤 연락드립니다.
          </p>
        )}

        <section className="esp-card" aria-label="견적 내역">
          <div className="esp-lines" role="table" aria-label="견적 내역">
            <div className="esp-row esp-th" role="row">
              <span role="columnheader">품목</span><span role="columnheader">규격</span><span role="columnheader" className="num">수량</span>
              <span role="columnheader">단위</span><span role="columnheader" className="num">단가</span><span role="columnheader" className="num">금액</span>
            </div>
            {groups.map((g, gi) => (
              <div key={g.name} className="esp-group" role="rowgroup">
                <div className="esp-gname" role="row"><span role="cell">{String.fromCharCode(65 + (gi % 26))}. {g.name}</span></div>
                {g.rows.map((l, i) => (
                  <div key={i} className="esp-row" role="row">
                    <span role="cell" className="esp-item">{l.item}</span>
                    <span role="cell" className="esp-spec">{l.spec}</span>
                    <span role="cell" className="esp-qty num">{l.qty.toLocaleString('ko-KR')}</span>
                    <span role="cell" className="esp-unit">{l.unit}</span>
                    <span role="cell" className="esp-price num">{manwon(l.price)}</span>
                    <span role="cell" className="esp-amt num">{manwon(l.amount)}</span>
                  </div>
                ))}
                <div className="esp-sub" role="row"><span role="cell">소계</span><span role="cell" className="num">{manwon(g.sum)}</span></div>
              </div>
            ))}
          </div>
          <dl className="esp-totals">
            <div><dt>품목 합계</dt><dd>{manwon(s.totals.items)}</dd></div>
            {s.totals.extra !== 0 && <div><dt>제경비</dt><dd>{manwon(s.totals.extra)}</dd></div>}
            <div><dt>공급가액</dt><dd>{manwon(s.totals.supply)}</dd></div>
            <div><dt>부가세</dt><dd>{manwon(s.totals.vat)}</dd></div>
            <div className="total"><dt>합계</dt><dd>{manwon(s.totals.total)}</dd></div>
          </dl>
        </section>

        {!view.response && (
          <section className="esp-card esp-answer" aria-label="답 보내기">
            <h2>확인 결과 보내기</h2>
            <label><span>이름</span><input value={name} maxLength={SHARE_NAME_MAX} onChange={e => { setName(e.target.value); setError(null) }} placeholder="예: 홍길동 팀장" autoComplete="name" /></label>
            <label><span>남기실 말 <small>수정 요청이면 고칠 내용을 적어 주세요</small></span>
              <textarea value={note} maxLength={SHARE_NOTE_MAX} rows={4} onChange={e => { setNote(e.target.value); setError(null) }} /></label>
            {error && <p className="esp-error" role="alert">{error}</p>}
            <div className="esp-send">
              <button type="button" className="esp-btn" disabled={busy} onClick={() => void send('확인')}>{busy ? '보내는 중…' : '확인했습니다'}</button>
              <button type="button" className="esp-btn ghost" disabled={busy} onClick={() => void send('수정 요청')}>수정 요청</button>
            </div>
            <p className="esp-hint">답은 한 번만 보낼 수 있습니다.</p>
          </section>
        )}
        <footer className="esp-foot">이 화면은 링크를 받은 분만 볼 수 있습니다.</footer>
      </main>
    </div>
  )
}

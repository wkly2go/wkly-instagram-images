import { useEffect, useRef, useState } from 'react'
import { nanoMode, prepareNano, partnerProblem, partnerPrompt, partners, runNano, withContribution, addNanoReview, type BrowserModels, type NanoMode, type Partner } from '../lib/freePartners'
import { metaContribution, studioRpc } from '../lib/studioEditor'
import type { TalkGate } from '../lib/aiTalk'
import './FreePartners.css'

const device = () => window as unknown as BrowserModels
const demo = !import.meta.env.VITE_SUPABASE_URL
const nanoLabel: Record<NanoMode, string> = {
  ko: '기기에서 한국어로 실행', translate: '기기에서 한영 번역 후 실행',
  missing: '기기 모델 또는 번역팩 미설치', unavailable: '이 브라우저에서 기기 실행 불가',
}
type Props = {
  source: string
  limit: number
  disabled?: boolean
  onApply: (value: string) => void
  onRefresh?: () => void
}
export function FreePartners({ source, limit, disabled, onApply, onRefresh }: Props) {
  const [partner, pick] = useState<Partner>('google')
  const [nano, setNano] = useState<NanoMode | null>(null)
  const [meta, setMeta] = useState<TalkGate | null>(null)
  const [rev, refresh] = useState(0)
  const [web, setWeb] = useState(false)
  const [answer, setAnswer] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const [consent, setConsent] = useState(false)
  const [proofAt, setProof] = useState(0)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const active = useRef<AbortController | null>(null)
  const problem = partnerProblem(source)
  const resultProblem = answer.trim() ? partnerProblem(answer) : null
  const current = partners[partner]
  const metaOk = meta?.why === null && meta.model === 'Llama 4 Scout' && !demo
  const nanoOk = nano === 'ko' || nano === 'translate'
  const manual = partner === 'xai' || web || (partner === 'google' ? !nanoOk : !metaOk)
  const combined = withContribution(source, partner, answer, limit)
  const can = !problem && !busy && !disabled && consent
  const reset = () => { setConsent(false); setReviewed(false); setAnswer(''); setNote(''); setProof(0) }
  useEffect(() => {
    let alive = true
    nanoMode(device()).then(m => { if (alive) setNano(m) }).catch(() => { if (alive) setNano('unavailable') })
    const load = async () => {
      const rows = await studioRpc<TalkGate[]>('ai_talk_status').catch(() => [])
      if (!Array.isArray(rows)) { if (alive) setMeta(null); return }
      if (alive) setMeta(rows.find(g => g.provider === 'meta') ?? null)
    }
    if (!demo) void load()
    const update = () => { if (!document.hidden && !demo) void load() }
    document.addEventListener('visibilitychange', update)
    const timer = window.setInterval(update, 60000)
    return () => { alive = false; document.removeEventListener('visibilitychange', update); window.clearInterval(timer) }
  }, [rev])
  useEffect(() => {
    reset(); setBusy(false)
    return () => { active.current?.abort(); active.current = null }
  }, [source, partner, manual])
  useEffect(() => {
    if (!proofAt) return
    const timer = window.setTimeout(() => setProof(0), 600000)
    return () => window.clearTimeout(timer)
  }, [proofAt])
  async function perform(action: (signal: AbortSignal) => Promise<string>, useResult = false, timeout = 60000) {
    if (active.current || disabled) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true); setNote('')
    const timer = window.setTimeout(() => controller.abort(), timeout)
    try {
      const result = await action(controller.signal)
      if (active.current !== controller) return
      controller.signal.throwIfAborted()
      if (useResult) {
        const reason = partnerProblem(result)
        if (reason) { setNote('답변을 적용하지 않았습니다. ' + reason); return }
        setAnswer(result); setNote('결과를 검토한 후 필요한 문구만 반영하세요.')
      } else setNote(result)
    } catch {
      if (active.current === controller) setNote('완료하지 못했습니다. 기기 또는 무료 한도를 확인하세요. 다른 AI로 전송하거나 다시 요청하지 않았습니다.')
    } finally {
      clearTimeout(timer)
      if (active.current === controller) { active.current = null; setBusy(false) }
    }
  }
  function plan(on: boolean) {
    if (demo || (on && (!proofAt || Date.now() - proofAt > 600000))) return
    void perform(async () => {
      const rows = await studioRpc<TalkGate[]>('ai_meta_free_plan', { p_plan: on ? 'workers_free' : 'stop', p_no_overage: on })
      const g = rows.find(row => row.provider === 'meta')
      setMeta(g ?? null); setProof(0); setWeb(false); refresh(x => x + 1); onRefresh?.()
      return on ? g?.why ?? 'Workers Free 확인을 저장했습니다.' : 'Meta 자동 참여를 중지했습니다.'
    })
  }
  function request() {
    if (!can) return
    if (manual) {
      void perform(async () => {
        await navigator.clipboard.writeText(partnerPrompt(partner, source))
        return '요청문을 복사했습니다. 무료 웹 대화에 붙여 넣고 답변을 아래로 가져오세요.'
      })
      return
    }
    setAnswer(''); setReviewed(false)
    if (partner === 'google' && nanoOk) void perform(signal => runNano(device(), source, signal), true)
    if (partner === 'meta' && metaOk) void perform(() => metaContribution(source), true)
  }
  function apply(value: string) {
    if (!can || !value.trim() || value.length > limit || partnerProblem(value)) return
    onApply(value.trim()); reset()
  }
  return <details className="free-partners">
    <summary>무료 AI 의견 추가 <span>Gemini · Meta · Grok</span></summary>
    <div className="fp-body">
      <div className="fp-row" role="group" aria-label="추가 의견을 줄 AI">
        {(['google','meta','xai'] as const).map(p => <button key={p} type="button" disabled={busy || disabled} aria-pressed={partner === p} onClick={() => { if (partner !== p) { reset(); pick(p); setWeb(false) } }}>{partners[p].name}</button>)}
      </div>
      <b>{partner === 'google' ? 'Gemini Nano · ' + (nano ? nanoLabel[nano] : '기기 확인 중') :
        partner === 'meta' ? (demo ? '체험 모드 · 서버 호출 안 함' : metaOk ? 'Workers Free · 요청마다 한도 확인' : meta?.why || '무료 상태 확인 필요') :
        'Grok · 무료 웹 대화만 사용 (로그인이 필요할 수 있음)'}</b>
      {partner === 'google' && nano === 'missing' && <div>
        <p>Chrome이 기기용 모델과 번역팩을 내려받습니다. 수 GB가 필요할 수 있습니다. 한 번에 하나씩 준비합니다.</p>
        <div className="fp-row"><button type="button" disabled={busy || disabled} onClick={() => void perform(async signal => {
          await prepareNano(device(), signal, setNote)
          const mode = await nanoMode(device())
          setNano(mode)
          return mode === 'missing' ? '다음 구성 요소도 준비하세요.' : nanoLabel[mode]
        },false,900000)}>기기 모델 준비</button>
        {busy && <button type="button" onClick={()=>active.current?.abort()}>준비 취소</button>}</div>
      </div>}
      {partner === 'meta' && !demo && <details>
        <summary>Workers Free 확인 및 중지</summary>
        <p><a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare 열기 ↗</a> · 배포 계정의 Workers 요금제를 확인합니다. 최대 1시간 유효합니다.</p>
        <label><input type="checkbox" checked={!!proofAt} disabled={busy} onChange={e => setProof(e.target.checked ? Date.now() : 0)} />Workers Free이며 초과 요금이 차단되는 것을 방금 확인했습니다.</label>
        <div className="fp-row">
          <button type="button" disabled={!proofAt || busy || disabled} onClick={() => plan(true)}>무료 확인 저장</button>
          <button type="button" disabled={busy || disabled} onClick={() => plan(false)}>참여 중지</button>
        </div>
      </details>}
      {(partner === 'meta' ? metaOk : partner === 'google' && nanoOk) && <label><input type="checkbox" checked={web} disabled={busy} onChange={e => setWeb(e.target.checked)} />웹에서 직접 의견 가져오기</label>}
      <p>{current.role} {manual ? '무료 계정에서 직접 대화합니다. 한도에 닿으면 중단하세요. 웹에 자동 전송되지 않습니다.' : partner === 'google' ? '기기 안에서 처리합니다. Google API 키를 사용하지 않습니다.' : '확인한 문구만 Cloudflare의 Llama로 보냅니다.'}</p>
      {source.trim() && !problem && <details><summary>사용할 문구 확인 · {source.trim().length}자</summary><pre>{manual ? partnerPrompt(partner, source) : source.trim()}</pre></details>}
      {problem && <p role="status">{source.trim() ? problem : '위에 과제나 원문을 먼저 입력하세요.'}</p>}
      <label><input type="checkbox" checked={consent} disabled={busy || !!problem || disabled} onChange={e => setConsent(e.target.checked)} />{manual ? '무료 웹 사용이 가능하며 ' : ''}선택한 문구는 공개 가능한 자료입니다.</label>
      <div className="fp-row">
        {manual && <a href={current.web} target="_blank" rel="noreferrer">{current.name} 웹 열기 ↗</a>}
        <button type="button" disabled={!can} onClick={request}>{busy ? '진행 중' : manual ? '요청문 복사' : current.name + ' 의견 받기'}</button>
      </div>
      <p role="status">{note}</p>
      {(manual || answer) && <label className="fp-result">{current.name}{reviewed ? ' + Gemini Nano' : ''} 의견{manual ? ' 직접 입력' : ''}
        <textarea value={answer} readOnly={busy || disabled || !consent} maxLength={4500} rows={4} onChange={e => setAnswer(e.target.value)} placeholder="답변을 붙여 넣거나 편집하세요." /></label>}
      {resultProblem && <p role="alert">{resultProblem}</p>}
      {answer.trim() && !resultProblem && <>
        {nanoOk && partner !== 'google' && !reviewed && <div className="fp-row">
          <button type="button" disabled={!can || !combined} onClick={() => void perform(async signal => {
            const value = await addNanoReview(device(), source, partner, answer, limit, signal)
            if (!signal.aborted) setReviewed(true)
            return value
          },true)}>Gemini Nano로 의견 보완</button>
          <span>기기에서만 실행</span>
        </div>}
        <div className="fp-row">
          <button type="button" disabled={!can || !combined} onClick={() => combined && apply(combined)}>원문에 의견 추가</button>
          <button type="button" disabled={!can || answer.trim().length > limit} onClick={() => apply(answer)}>의견만 새 초안으로 사용</button>
        </div>
        <p>{!combined && '원문과 의견을 합쳐 ' + limit.toLocaleString() + '자 이내로 줄여 주세요. '}이 화면의 입력란만 바뀝니다. 저장·게시·추가 전송은 하지 않습니다.</p>
      </>}
    </div>
  </details>
}

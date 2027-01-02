import { FreePartners } from './FreePartners'
// 함께 묻기 — 여러 회사 AI 가 각자 답하고 서로 검토한 뒤 한 답으로 (2027-01-01 대표 '구글, 켓지피티, 클로드,메타, 그록의 api 연결하고, 모든 ai들이 협업할 수 있는 구조를 만들어')
// 관리자만. 사람이 누를 때만 묻고, 글만 주고받는다. 열쇠 등록은 외부 연결(/connect) 한 곳에서
import { useEffect, useState } from 'react'
import { ask } from './Ask'
import { Button, Empty, SectionHead } from './ui'
import { useAction, useApp, useAsync } from '../lib/app'
import { usd } from '../lib/adminConsole'
import { KINDS, NAMES, privateIn, progress, PROVIDERS, QUESTION_MAX, type AiAsk, type AiMember, type Kind, type Provider } from '../lib/aiTeam'
import { dateTimeLabel } from '../lib/date'
import { Link } from '../lib/router'
import { StudioMeter } from './StudioMeter'
import './AiTogether.css'

export function AiTogether() {
  const { api } = useApp()
  const { busy, run } = useAction()
  const members = useAsync(() => api.aiMembers(), [api], [] as AiMember[])
  const asks = useAsync(() => api.listAiAsks(), [api], [] as AiAsk[])
  const [off, setOff] = useState<Provider[]>(['meta'])
  const [kind, setKind] = useState<Kind>('opinion')
  const [text, setText] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const shown = asks.data.find(a => a.id === open) ?? asks.data[0]
  const going = asks.data.some(a => !a.done_at)
  const reload = asks.reload
  useEffect(() => {
    if (!going) return
    const t = window.setInterval(reload, 2500)
    return () => window.clearInterval(t)
  }, [going, reload])
  const spentAt = asks.data.filter(a => a.done_at).length
  const recent = asks.data.find(a => a.done_at)?.done_at
  const again = members.reload
  useEffect(() => { if (spentAt) again() }, [spentAt, recent, again])

  const can = members.data.filter(m => m.free && m.ready && m.use && !m.key && !m.shared && !m.error && ((m.provider === 'openai' && m.model === 'gpt-5.4-mini-2026-03-17' && (m as AiMember & {grant_only?:boolean}).grant_only === true) || (m.provider === 'meta' && m.model === 'Llama 4 Scout'))).map(m => m.provider)
  const who = PROVIDERS.filter(p => can.includes(p) && !off.includes(p))
  const secret = text ? privateIn(text) : null
  const go = () => run(async () => {
    if (!who.length || going || secret || text.trim().length < 2) return
    const id = await api.askAis({ question: text.trim(), kind, providers: who })
    setText(''); setOpen(id); reload()
  })
  const drop = async (a: AiAsk) => { if (await ask('이 물음과 답을 지울까요?')) await run(async () => { await api.removeAiAsk(a.id); setOpen(null); reload() }, '지웠습니다.') }

  return (
    <div className="ait">
      <div className="ait-left">
        <section className="section" aria-label="함께 묻기">
          <SectionHead title="함께 묻기" right={<button type="button" className="link" onClick={() => again()}>참여 상태 새로고침</button>} />
          <p className="ait-sub">ChatGPT는 제작소와 한도를 공유합니다. 무료분 다음에 승인한 기존 구매분을 씁니다. 한도나 결제 차단 상태를 확인할 수 없으면 요청이 중단됩니다.</p>
          <form className="ait-form" onSubmit={e => { e.preventDefault(); void go() }}>
            <div className="seg" role="group" aria-label="무엇을 맡길지">
              {(Object.keys(KINDS) as Kind[]).map(k => <button key={k} type="button" className={kind === k ? 'active' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{KINDS[k].label}</button>)}
            </div>
            <p className="ait-sub">{KINDS[kind].hint}</p>
            <textarea rows={6} maxLength={QUESTION_MAX} value={text} aria-label="물음" placeholder={kind === 'check' ? '검토할 글을 붙여 넣습니다' : '무엇이 궁금한지 적습니다'} onChange={e => setText(e.target.value)} />
            <div className="ait-who" role="group" aria-label="함께 답할 AI">
              {can.map(p => {
                const m = members.data.find(x => x.provider === p)
                return <label key={p}><input type="checkbox" checked={who.includes(p)} disabled={!m} onChange={() => setOff(off.includes(p) ? off.filter(x => x !== p) : [...off, p])} /> {NAMES[p]} {p === 'openai' ? '· 선불 잔액' : '· 무료'}</label>
              })}
            </div>
            {secret && <p className="ait-warn" role="alert">{secret}이(가) 들어 있어 전송할 수 없습니다. 민감한 내용을 지워 주세요.</p>}
            <div className="ait-go">
              <span className="ait-sub">{who.length > 1 ? `${who.length}곳이 답하고 서로 검토합니다. 1~2분 걸립니다.` : who.length ? '선택한 한 곳에만 전송합니다.' : '답할 AI를 골라 주세요.'}</span>
              <Button type="submit" disabled={busy || going || !who.length || text.trim().length < 2 || !!secret}>{going ? '답하는 중' : '함께 묻기'}</Button>
            </div>
          </form>
        </section>

        <FreePartners source={text} limit={QUESTION_MAX} disabled={busy || going} onApply={setText} onRefresh={again} />
        <section className="section" aria-label="협업 참여 상태">
          <SectionHead title="협업 참여 상태" right={<Link to="/review?s=pair">콘텐츠 제작소 ›</Link>} />
          {members.data.filter(m => m.provider === 'openai' || m.provider === 'meta').map(m =>
            <p className="ait-sub" key={m.provider}><b>{NAMES[m.provider]}</b> · {can.includes(m.provider) ? m.provider === 'openai' ? '승인된 선불 잔액만 사용' : '무료 사용 가능' : m.error || '참여 중지'}</p>)}
          <p className="ait-sub">추가 결제는 허용하지 않습니다. 다른 AI로 자동 전환하지 않습니다.</p>
        </section>
        <StudioMeter revision={recent ? Date.parse(recent) : 0} onSaved={again} />

        {asks.data.length > 1 && <section className="section" aria-label="지난 물음">
          <SectionHead title="지난 물음" count={asks.data.length} />
          <ul className="ait-past">
            {asks.data.map(a => <li key={a.id}><button type="button" className={a.id === shown?.id ? 'on' : ''} aria-current={a.id === shown?.id || undefined} onClick={() => setOpen(a.id)}><span>{a.question}</span><small>{dateTimeLabel(a.created_at)}</small></button></li>)}
          </ul>
        </section>}
      </div>

      <section className="section ait-right" aria-label="답">
        <SectionHead title="답" right={shown && <button type="button" className="link" onClick={() => void drop(shown)}>지우기</button>} />
        {members.error && <p className="ait-warn">{members.error}</p>}
        {asks.error ? <p className="ait-warn">{asks.error}</p> : !shown ? <Empty>아직 물은 것이 없습니다.</Empty> : <Answer a={shown} />}
      </section>
    </div>
  )
}

function Answer({ a }: { a: AiAsk }) {
  const m = a.merged
  return (
    <div className="ait-answer" aria-live="polite">
      <p className="ait-q">{a.question}</p>
      <p className="ait-sub">{KINDS[a.kind].label} · {dateTimeLabel(a.created_at)}{a.done_at && a.usd > 0 ? ` · ${usd(a.usd)}` : ''}</p>
      {!a.done_at && <p className="ait-going" role="status">{progress(a)}</p>}
      {a.error && <p className="ait-warn">{a.error}</p>}
      {m && <>
        <div className="ait-merged"><h3>정리한 답</h3><p>{m.answer}</p></div>
        <List title="의견이 갈린 곳" items={m.differ} />
        <List title="모두 같은 생각" items={m.agree} />
        <List title="사람이 확인할 것" items={m.check} />
        <p className="ait-sub">정리한 AI: {NAMES[m.by]}. AI의 답이니 중요한 일은 확인하고 쓰세요.</p>
      </>}
      {a.answers.some(t => t.first || t.error) && <h3 className="ait-each">각자의 답</h3>}
      {a.answers.filter(t => t.first || t.error).map(t => (
        <details key={t.provider} open={!m && !!t.first}>
          <summary><b>{NAMES[t.provider]}</b> <small>{t.first ? t.model : '답하지 못함'}</small></summary>
          {t.error && <p className="ait-warn">{t.error}</p>}
          {t.first && <p>{t.first}</p>}
          {t.second && <><h4>다른 답을 읽은 뒤</h4><p>{t.second}</p></>}
        </details>
      ))}
    </div>
  )
}
const List = ({ title, items }: { title: string; items: string[] }) => items.length > 0 && <div className="ait-list"><h3>{title}</h3><ul>{items.map(x => <li key={x}>{x}</li>)}</ul></div>

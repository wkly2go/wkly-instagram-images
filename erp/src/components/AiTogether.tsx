// 함께 묻기 — 여러 회사 AI 가 각자 답하고 서로 검토한 뒤 한 답으로 (2027-01-01 대표 '구글, 켓지피티, 클로드,메타, 그록의 api 연결하고, 모든 ai들이 협업할 수 있는 구조를 만들어')
// 관리자만. 사람이 누를 때만 묻고, 글만 주고받는다. 열쇠 등록은 외부 연결(/connect) 한 곳에서
import { useEffect, useState } from 'react'
import { ask } from './Ask'
import { Button, Empty, SectionHead } from './ui'
import { useAction, useApp, useAsync } from '../lib/app'
import { usd } from '../lib/adminConsole'
import { KINDS, NAMES, privateIn, progress, PROVIDERS, resting, QUESTION_MAX, type AiAsk, type AiMember, type Kind, type Provider } from '../lib/aiTeam'
import { dateTimeLabel } from '../lib/date'
import { Link } from '../lib/router'
import './AiTogether.css'

export function AiTogether() {
  const { api, toast } = useApp()
  const { busy, run } = useAction()
  const members = useAsync(() => api.aiMembers(), [api], [] as AiMember[])
  const asks = useAsync(() => api.listAiAsks(), [api], [] as AiAsk[])
  const [off, setOff] = useState<Provider[]>([])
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
  const again = members.reload
  useEffect(() => { if (spentAt) again() }, [spentAt, again])

  const can = members.data.filter(m => m.ready && m.use).map(m => m.provider)
  const who = PROVIDERS.filter(p => can.includes(p) && !off.includes(p))
  // 모두 쉬는 중이면 무료 AI(메타)의 까닭이 곧 다시 열리는 조건이다
  const rest = members.data.length > 0 && !can.length ? members.data.find(m => m.provider === 'meta') : undefined
  const why = rest && resting(rest) ? rest.error : null
  const secret = text && who.some(p => p !== 'claude') ? privateIn(text) : null
  const go = () => run(async () => {
    const id = await api.askAis({ question: text.trim(), kind, providers: who })
    setText(''); setOpen(id); reload()
  })
  const drop = async (a: AiAsk) => { if (await ask('이 물음과 답을 지울까요?')) await run(async () => { await api.removeAiAsk(a.id); setOpen(null); reload() }, '지웠습니다.') }

  return (
    <div className="ait">
      <div className="ait-left">
        <section className="section" aria-label="함께 묻기">
          <SectionHead title="함께 묻기" />
          <form className="ait-form" onSubmit={e => { e.preventDefault(); void go() }}>
            <div className="seg" role="group" aria-label="무엇을 맡길지">
              {(Object.keys(KINDS) as Kind[]).map(k => <button key={k} type="button" className={kind === k ? 'active' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{KINDS[k].label}</button>)}
            </div>
            <p className="ait-sub">{KINDS[kind].hint}</p>
            <textarea rows={6} maxLength={QUESTION_MAX} value={text} aria-label="물음" placeholder={kind === 'check' ? '검토할 글을 붙여 넣습니다' : '무엇이 궁금한지 적습니다'} onChange={e => setText(e.target.value)} />
            <div className="ait-who" role="group" aria-label="함께 답할 AI">
              {PROVIDERS.map(p => {
                const m = members.data.find(x => x.provider === p)
                if (m && resting(m)) return <span key={p} className="ait-no">{NAMES[p]} 쉼</span>
                if (m && !can.includes(p)) return m.ready ? <span key={p} className="ait-no">{NAMES[p]} 꺼 둠</span> : <Link key={p} to="/connect" className="ait-no">{NAMES[p]} 연결하기</Link>
                return <label key={p}><input type="checkbox" checked={who.includes(p)} disabled={!m} onChange={() => setOff(off.includes(p) ? off.filter(x => x !== p) : [...off, p])} /> {NAMES[p]}</label>
              })}
            </div>
            {secret && <p className="ait-warn" role="alert">{secret}이(가) 들어 있어 다른 회사 AI에는 보내지 않습니다. 그 부분을 지우거나 Claude만 골라 주세요.</p>}
            <div className="ait-go">
              <span className="ait-sub">{who.length > 1 ? `${who.length}곳이 답하고 서로 검토합니다. 1~2분 걸립니다.` : who.length ? '두 곳 이상 고르면 서로 검토합니다.' : why ?? '답할 AI를 골라 주세요.'}</span>
              <Button type="submit" disabled={busy || going || !who.length || text.trim().length < 2 || !!secret}>{going ? '답하는 중' : '함께 묻기'}</Button>
            </div>
          </form>
        </section>

        <section className="section" aria-label="AI별 이번 달 사용">
          <SectionHead title="이번 달 사용" right={<Link to="/connect">열쇠 등록 ›</Link>} />
          <ul className="ait-members">
            {members.data.map(m => <Member key={m.provider} m={m} save={async v => { if (await run(() => api.setAiMember(m.provider, v))) { members.reload(); toast(`${NAMES[m.provider]} 설정을 바꿨습니다.`) } }} busy={busy} />)}
          </ul>
          <p className="ait-sub">금액은 회사가 정한 값으로 계산한 달러입니다. 한도에 닿으면 그 AI만 쉽니다. 매달 1일 오전 9시에 다시 셉니다.</p>
        </section>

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

function Member({ m, save, busy }: { m: AiMember; save: (v: { use?: boolean; limit?: number }) => Promise<void>; busy: boolean }) {
  const [limit, setLimit] = useState(String(m.limit ?? ''))
  useEffect(() => setLimit(String(m.limit ?? '')), [m.limit])
  const put = () => { const n = Number(limit); if (limit.trim() && Number.isFinite(n) && n !== m.limit) void save({ limit: n }); else setLimit(String(m.limit ?? '')) }
  return (
    <li>
      <span className="ait-name"><b>{NAMES[m.provider]}</b><small>{m.model}</small></span>
      <span className="ait-spent">{m.free ? '무료' : usd(m.spent)}</span>
      {resting(m) ? <span className="ait-limit" /> : m.limit === null ? <span className="ait-limit">AI 한도 안</span> : m.free ? <span className="ait-limit">하루 몫 안</span>
        : <label className="ait-limit">한도 $<input inputMode="decimal" aria-label={`${NAMES[m.provider]} 한 달 한도(달러)`} value={limit} disabled={busy} onChange={e => setLimit(e.target.value)} onBlur={put} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>}
      {resting(m) ? <span className="ait-use ait-no">쉼</span> : m.ready ? <label className="ait-use"><input type="checkbox" checked={m.use} disabled={busy} onChange={e => void save({ use: e.target.checked })} /> 씀</label> : <Link to="/connect" className="ait-use">연결하기</Link>}
      {m.error && <span className={resting(m) ? 'ait-why' : 'ait-warn'}>{m.error}</span>}
    </li>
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

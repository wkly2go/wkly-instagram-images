import { FreePartners } from './FreePartners'
// 함께 만들기 — 두 AI 가 맡은 일을 이어받아 한 결과물을 만든다 (2027-01-02 대표 '서로 검증하는 구조가 아니고 각자 잘하는 콜라보형태' · '자동으로 대화할 수 있는 구조 … 중간 검증 단계만 보고')
// 관리자만. 한 번 시작하면 정해 둔 구간까지 스스로 이어 가고, 구간이 끝날 때마다 보고를 남긴다. 글만 주고받고 저장 · 게시 · 발송으로 잇지 않는다
import { useEffect, useRef, useState } from 'react'
import { ask } from './Ask'
import { Button, Empty, SectionHead } from './ui'
import { useAction, useApp, useAsync } from '../lib/app'
import { fitNote, GOAL_MAX, GOAL_MIN, marksOf, ORDER, sealed, seatsFor, STAGE_MAX, stageRows, stalled, STEPS, TALK_NAMES, talkProgress, TRACKS, type AiTalk as Talk, type Fit, type Talker, type TalkGate, type TalkMark, type Track } from '../lib/aiTalk'
import { dateTimeLabel } from '../lib/date'
import { StudioMeter } from './StudioMeter'
import './AiTalk.css'

/** 이어 가기를 연달아 못 불렀을 때 멈추는 횟수 */
const CARRY_TRIES = 3

export function AiTalk() {
  const { api } = useApp()
  const { busy, run } = useAction()
  const gates = useAsync(() => api.aiTalkGates(), [api], [] as TalkGate[])
  const fit = useAsync(() => api.aiTalkFit(), [api], [] as Fit)
  const talks = useAsync(() => api.listAiTalks(), [api], [] as Talk[])
  const [track, setTrack] = useState<Track>('wkly')
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<Talker[]>(['claude', 'openai'])
  const [lead, setLead] = useState<Talker>('claude')
  const [stages, setStages] = useState(1)
  const [open, setOpen] = useState<string | null>(null)
  const shown = talks.data.find(t => t.id === open) ?? talks.data[0]
  const live = talks.data.find(t => !t.done_at)
  const reload = talks.reload
  const ids = talks.data.map(t => t.id).join()
  const marks = useAsync(() => api.aiTalkMarks(ids ? ids.split(',') : []), [api, ids], [] as TalkMark[])
  // 앞의 조회가 끝난 뒤에 다음 조회를 건다 (느린 회선에서 앞 조회를 버리지 않게). 답이 오래 없으면 끊긴 것으로 보고 새로 조회한다
  const reading = talks.loading
  const [kick, setKick] = useState(0)
  useEffect(() => {
    if (!live) return
    if (!reading && kick) { setKick(0); return }
    // 답이 없을 때마다 기다리는 시간을 늘린다 (15 · 30 · 60초 — 느린 답을 매번 버리지 않게)
    const t = window.setTimeout(() => { reload(); if (reading) setKick(n => n + 1) }, reading ? Math.min(60_000, 15_000 * 2 ** kick) : 2500)
    return () => window.clearTimeout(t)
  }, [live, reading, reload, talks.data, kick])
  // 서버가 '이어 가기'로 넘기면 열어 둔 화면이 남은 차례를 잇는다 (예약 · 트리거는 없다). 한 번에 한 번만 부르고, 4초 뒤에도 그대로면 다시 부른다.
  // 다시 부르는 것은 '넘겨받기'뿐이라 AI 를 두 번 부르지 않는다 (DB 가 '이어 가기'인 것만 한 곳에 내준다). 연달아 세 번 못 부르면 멈추고 알린다
  const next = useRef<string | null>(null)
  const [beat, setBeat] = useState(0)
  const [missed, setMissed] = useState(0)
  const carry = live?.status === '이어 가기' ? live.id : null
  useEffect(() => { if (!carry) setMissed(0) }, [carry])
  useEffect(() => {
    if (!carry || next.current === carry || missed >= CARRY_TRIES) return
    next.current = carry
    let ok = true, t = 0
    // 답이 20초 안에 없으면 못 부른 것으로 센다. 목록은 위의 조회가 따로 읽는다 (여기서 다시 읽으면 느린 회선에서 앞 조회를 버림)
    // 부른 뒤 화면이 바뀌어도(넘겨받아 '진행 중'이 됨) 20초 확인은 끝까지 간다 — 답이 영영 안 오면 다음에 다시 부르지 못함
    let late = 0, gone = false
    void Promise.race([api.nextAiTalk(carry), new Promise<never>((_, no) => { late = window.setTimeout(() => no(new Error('late')), 20_000) })])
      .catch(() => { ok = false }).finally(() => { window.clearTimeout(late); if (gone) { next.current = null; setBeat(n => n + 1); return }; t = window.setTimeout(() => { next.current = null; if (ok) { setMissed(0); setBeat(n => n + 1) } else setMissed(n => n + 1) }, 4000) })
    return () => { gone = true; if (t) { window.clearTimeout(t); next.current = null } }
  }, [carry, api, reload, beat, missed])
  const ended = talks.data.filter(t => t.done_at).length
  const again = gates.reload
  useEffect(() => { if (ended) again() }, [ended, again])

  const openGate = (p: Talker) => gates.data.some(g => g.provider === p && !g.why)
  const who = picked.filter(openGate)
  const first = who.includes(lead) ? lead : who[0]
  const seats = who.length === 2 ? seatsFor(who, first, fit.data) : []
  const secret = text ? sealed(text) : null
  const ready = who.length === 2 && picked.length === 2 && !live && !secret && text.trim().length >= GOAL_MIN
  const pick = (p: Talker) => setPicked(who.includes(p) ? who.filter(x => x !== p) : [...who, p].slice(-2))
  const go = () => run(async () => {
    if (!ready) return
    const id = await api.startAiTalk({ goal: text.trim(), track, providers: who, lead: first, stages })
    setText(''); setOpen(id); reload()
  })
  const stop = (t: Talk) => run(async () => { await api.stopAiTalk(t.id); reload() }, '멈췄습니다.')
  const drop = async (t: Talk) => { if (await ask('이 작업과 대화를 지울까요? 차례마다 남긴 평가는 그대로 둡니다.')) await run(async () => { await api.removeAiTalk(t.id); setOpen(null); reload() }, '지웠습니다.') }
  const mark = async (t: Talk, seq: number, good: boolean | null) => { await api.markAiTalk(t.id, seq, good).catch(() => {}); marks.reload(); fit.reload() }

  return (
    <div className="atk">
      <div className="atk-left">
        <section className="section" aria-label="함께 만들기">
          <SectionHead title="함께 만들기" right={<button type="button" className="link" onClick={() => again()}>참여 상태 새로고침</button>} />
          <p className="atk-sub">두 AI가 서로 검토하지 않고, 맡은 일을 이어받아 한 결과물을 만듭니다. 시작하면 정해 둔 구간까지 스스로 이어 가고, 구간이 끝날 때마다 보고를 남깁니다.</p>
          <form className="atk-form" onSubmit={e => { e.preventDefault(); void go() }}>
            <div className="seg" role="group" aria-label="어느 일인지">
              {(Object.keys(TRACKS) as Track[]).map(k => <button key={k} type="button" className={track === k ? 'active' : ''} aria-pressed={track === k} onClick={() => setTrack(k)}>{TRACKS[k].title}</button>)}
            </div>
            <p className="atk-sub">결과물: {TRACKS[track].goal}</p>
            <textarea rows={5} maxLength={GOAL_MAX} value={text} aria-label="맡길 과제" placeholder="무엇을 만들지 적습니다. 사람 이름, 연락처, 금액은 적지 않습니다" onChange={e => setText(e.target.value)} />
            <button type="button" className="link atk-example" onClick={() => setText(TRACKS[track].example)}>예시 과제 넣기</button>

            <h3 className="atk-h">함께 만들 두 곳</h3>
            <ul className="atk-gates">
              {gates.data.map(g => (
                <li key={g.provider}>
                  <label><input type="checkbox" checked={!g.why && picked.includes(g.provider)} disabled={!!g.why} onChange={() => pick(g.provider)} /> <b>{TALK_NAMES[g.provider]}</b></label>
                  <span className="atk-route">{g.provider === 'openai' ? '무료분 우선 · 승인한 기존 선불 잔액' : g.route}</span>
                  <span className={g.why ? 'atk-warn' : 'atk-ok'}>{g.why ?? '참여 가능'}</span>
                </li>
              ))}
            </ul>
            {gates.data.some(g => g.provider === 'claude' && g.why === '참여가 꺼져 있습니다.') &&
              <button type="button" disabled={busy || !!live} onClick={() => void run(async () => { await api.setAiMember('claude', { use: true }); again() }, 'Claude 참여를 켰습니다. 지급 크레딧 확인이 필요합니다.')}>Claude 지급분으로 참여 켜기</button>}
            {gates.error && <p className="atk-warn">{gates.error}</p>}

            <div className="atk-row">
              <span className="atk-lbl">구간</span>
              <div className="seg" role="group" aria-label="구간 수">
                {Array.from({ length: STAGE_MAX }, (_, i) => i + 1).map(n => <button key={n} type="button" className={stages === n ? 'active' : ''} aria-pressed={stages === n} onClick={() => setStages(n)}>{n}구간</button>)}
              </div>
              <span className="atk-sub">모두 {stages * ORDER.length}번 묻고 {stages}번 보고합니다.</span>
            </div>
            {who.length === 2 && <div className="atk-row">
              <span className="atk-lbl">먼저 시작</span>
              <div className="seg" role="group" aria-label="먼저 시작할 곳">
                {who.map(p => <button key={p} type="button" className={first === p ? 'active' : ''} aria-pressed={first === p} onClick={() => setLead(p)}>{TALK_NAMES[p]}</button>)}
              </div>
            </div>}
            {seats.length > 0 && <ol className="atk-seats" aria-label="맡을 차례">
              {ORDER.map((s, i) => <li key={s}><span>{STEPS[s].label}</span><b>{TALK_NAMES[seats[i]]}</b></li>)}
            </ol>}

            {secret && <p className="atk-warn" role="alert">{secret}이(가) 들어 있어 보낼 수 없습니다. 민감한 내용을 지워 주세요.</p>}
            <div className="atk-go">
              <span className="atk-sub">{live ? '앞에 맡긴 것이 끝난 뒤에 시작할 수 있습니다.' : who.length === 2 && picked.length === 2 ? '이 화면을 열어 두면 끝까지 이어 갑니다. 멈출 까닭이 생기면 그 자리에서 멈추고 알립니다.' : '참여할 수 있는 두 곳을 골라 주세요.'}</span>
              <Button type="submit" kind="primary" disabled={busy || !ready}>{live ? '만드는 중' : '함께 만들기 시작'}</Button>
            </div>
          </form>
        </section>

        <section className="section" aria-label="누가 무엇을 잘했는지">
          <SectionHead title="누가 무엇을 잘했는지" />
          <p className="atk-sub">차례마다 남긴 평가로 다음부터 그 일을 더 잘한 쪽이 맡습니다. 둘 다 세 번 넘게 평가받아야 가립니다.</p>
          <ul className="atk-fit">{fitNote(fit.data, who.length === 2 ? who : ['claude', 'openai']).map(x => <li key={x}>{x}</li>)}</ul>
        </section>
        <FreePartners source={text} limit={GOAL_MAX} disabled={busy || !!live} onApply={setText} onRefresh={again} />
        <StudioMeter revision={ended} onSaved={again} />

        {talks.data.length > 1 && <section className="section" aria-label="지난 작업">
          <SectionHead title="지난 작업" count={talks.data.length} />
          <ul className="atk-past">
            {talks.data.map(t => <li key={t.id}><button type="button" className={t.id === shown?.id ? 'on' : ''} aria-current={t.id === shown?.id || undefined} onClick={() => setOpen(t.id)}><span>{t.goal}</span><small>{t.status} · {dateTimeLabel(t.created_at)}</small></button></li>)}
          </ul>
        </section>}
      </div>

      <section className="section atk-right" aria-label="진행과 보고">
        <SectionHead title="진행과 보고" right={shown && (shown.done_at ? <button type="button" className="link" onClick={() => void drop(shown)}>지우기</button> : <Button kind="outline" size="sm" disabled={busy} onClick={() => void stop(shown)}>멈추기</Button>)} />
        {carry && missed >= CARRY_TRIES && <p className="atk-warn" role="alert">남은 차례를 이어 가지 못했습니다. 연결을 확인한 뒤 눌러 주세요. <button type="button" className="link" onClick={() => setMissed(0)}>이어 가기</button></p>}
        {talks.error ? <p className="atk-warn">{talks.error}</p> : !shown ? <Empty>아직 맡긴 것이 없습니다.</Empty> : <Progress t={shown} marks={marksOf(marks.data, shown.id)} onMark={mark} />}
      </section>
    </div>
  )
}

function Progress({ t, marks, onMark }: { t: Talk; marks: Record<number, boolean>; onMark: (t: Talk, seq: number, good: boolean | null) => void }) {
  return (
    <div className="atk-talk" aria-live="polite">
      <p className="atk-q">{t.goal}</p>
      <p className="atk-sub">{TRACKS[t.track].title} · {t.stages}구간 · {dateTimeLabel(t.created_at)}</p>
      {!t.done_at && <p className="atk-going" role="status">{talkProgress(t)}</p>}
      {stalled(t) && <p className="atk-warn" role="alert">서버에서 소식이 끊겼습니다. '멈추기'를 누르고, 아래 크레딧 사용 기록을 확인한 뒤 새로 시작해 주세요. 저절로 다시 부르지 않습니다.</p>}
      {t.error && <p className="atk-warn" role="alert">{t.error}</p>}
      {t.status === '멈춤' && t.turns.length > 0 && <p className="atk-sub">여기까지 만든 것은 아래에 남아 있습니다. 이어서 하려면 같은 과제로 새로 시작해 주세요.</p>}
      {stageRows(t).map(r => (
        <div className="atk-stage" key={r.stage}>
          <h3>{r.stage}구간{r.report ? ' 보고' : ''}</h3>
          {r.report && <div className="atk-report">
            <p>{r.report.result}</p>
            <List title="만든 것" items={r.report.made} />
            <List title="다음에 이어 갈 일" items={r.report.next} />
            <List title="사람이 확인할 것" items={r.report.check} />
            <p className="atk-sub">묶은 곳: {TALK_NAMES[r.report.by]}. AI가 쓴 글이니 중요한 일은 확인하고 쓰세요.</p>
          </div>}
          {r.turns.map(x => (
            <details key={x.seq} open={!r.report}>
              <summary><b>{STEPS[x.step].label}</b> <small>{TALK_NAMES[x.provider]}</small></summary>
              <p>{x.step === 'wrap' && r.report ? '위 보고로 묶었습니다.' : x.text}</p>
              <div className="atk-mark" role="group" aria-label={`${STEPS[x.step].label} 평가`}>
                <button type="button" className={`chip${marks[x.seq] === true ? ' active' : ''}`} aria-pressed={marks[x.seq] === true} onClick={() => onMark(t, x.seq, marks[x.seq] === true ? null : true)}>도움 됨</button>
                <button type="button" className={`chip${marks[x.seq] === false ? ' active' : ''}`} aria-pressed={marks[x.seq] === false} onClick={() => onMark(t, x.seq, marks[x.seq] === false ? null : false)}>아쉬움</button>
              </div>
            </details>
          ))}
          {r.waiting.map(w => <p className="atk-wait" key={w.step}><b>{STEPS[w.step].label}</b> <small>{TALK_NAMES[w.provider]} · 차례를 기다립니다</small></p>)}
        </div>
      ))}
    </div>
  )
}
const List = ({ title, items }: { title: string; items: string[] }) => items.length > 0 && <div className="atk-list"><h4>{title}</h4><ul>{items.map(x => <li key={x}>{x}</li>)}</ul></div>

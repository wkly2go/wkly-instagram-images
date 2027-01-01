// 콘텐츠 제작실 › 제작 › 섭외 (2026-12-27 대표 '팝업스케줄 자료수집과 이미지사용허락, 인터뷰 요청, 현장 취재 요청을 인트라넷이 자동으로 수행하도록 만들고 제작소에 해당 공간을 만들어')
//  찾기 · 주소 확인 · 메일 글 · 답 읽기는 저절로. 보내기는 검수자가 여기서 글을 읽고 '배포하기'를 누른 것만(09:51 대표 '모두 최종 컨펌 후 배포하기 누르면 발송하도록 만들어') — 확인 없이 나가는 길을 만들지 말 것
import { Fragment, useState } from 'react'
import { ArrowLeft, ChevronRight, ExternalLink } from 'lucide-react'
import { Badge, Button, Empty, Field, Modal, ViewTabs } from '../ui'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { EXAMPLE_ALT, EXAMPLE_IMAGE, EXAMPLE_MARK } from '../../lib/mailExample'
import { relativeLabel } from '../../lib/date'
import { Link, useRouter } from '../../lib/router'
import { canSend, outreachTab, sortOutreach, type Outreach, type OutreachDesk as Desk, type OutreachTab } from '../../lib/studio/outreachApi'
import { ASK_NAME, askDm, ASKS, handleOf, TALK_MAX, type Pick as Talk } from '../../../supabase/functions/outreach/rules.ts'
import './BacklinkDesk.css'
import './OutreachDesk.css'

const TABS: { key: OutreachTab; label: string; none: string }[] = [
  { key: 'todo', label: '확인할 것', none: '지금 직접 보실 것이 없습니다.' },
  { key: 'ready', label: '보낼 것', none: '보낼 요청이 없습니다. 월요일 팝업순례를 올리면 여기에 들어옵니다.' },
  { key: 'wait', label: '답 기다림', none: '답을 기다리는 요청이 없습니다.' },
  { key: 'done', label: '답 옴', none: '아직 온 답이 없습니다.' },
]
const md = (d: string) => `${Number(d.slice(5, 7))}월\u00a0${Number(d.slice(8, 10))}일`
/** 나갈 때: '지금' 또는 '12월 28일(월) 10시' */
const when = (at: string | null) => { if (!at || Date.parse(at) <= Date.now() + 60_000) return '지금'; const k = new Date(Date.parse(at) + 9 * 3600_000); return `${k.getUTCMonth() + 1}월\u00a0${k.getUTCDate()}일(${'일월화수목금토'[k.getUTCDay()]})\u00a0${k.getUTCHours()}시` }
/** 인터뷰를 물을지 정한 까닭 */
const pickSay = (p: Talk) => p.volume === null || !p.rank ? '검색량은 확인 안 됨. 이미지 허가만 요청합니다.'
  : `네이버 월간 검색 ${p.volume.toLocaleString()}회(${p.word}), 순례 ${p.of}곳 중 ${p.rank}위. ${p.talk ? '서면 인터뷰도 요청합니다.' : p.had ? '앞서 인터뷰를 요청한 곳이라 이미지 허가만 요청합니다.' : '이미지 허가만 요청합니다.'}`
type Run = (work: () => Promise<string>) => Promise<void>

export default function OutreachDesk() {
  const { api, version, bump, toast } = useApp()
  const { query, navigate } = useRouter()
  const { data: desk, error } = useAsync(() => api.outreachDesk(), [api, version], null as Desk | null)
  const { data: list, loading } = useAsync(() => api.listOutreach(), [api, version], [] as Outreach[])
  const [busy, setBusy] = useState(false), [sending, setSending] = useState(false)
  if (error) return <p className="rv-sub" role="alert">{error}</p>
  if (!desk) return <Empty>불러오는 중</Empty>
  const run: Run = async work => {
    setBusy(true)
    try { toast(await work()) } catch (e) { toast(friendlyError(e)) } finally { setBusy(false); bump() }
  }
  const sorted = sortOutreach(list), of = (t: OutreachTab) => sorted.filter(o => outreachTab(o) === t)
  const id = query.get('o'), picked = sorted.find(o => o.popup_id === id), asked = query.get('ot') as OutreachTab | null
  const tab = picked ? outreachTab(picked) : TABS.some(t => t.key === asked) ? asked! : TABS.find(t => of(t.key).length)?.key ?? 'todo'
  const shown = of(tab), open = picked ?? (id ? null : shown[0] ?? null), ready = sorted.filter(canSend)
  const deploy = (seen: Outreach[]) => run(async () => { const r = await api.approveOutreach(seen); setSending(false); return `${r.n}통을 배포했습니다. ${when(r.at) === '지금' ? '지금 보냅니다.' : `${when(r.at)}에 나갑니다.`}` })
  return (
    <div className="bl ou">
      <section className="bl-top" aria-label="자동 섭외">
        <div>
          <h2>{ready.length ? `보낼 메일 ${ready.length}통이 준비됐습니다` : '보낼 메일이 없습니다'}</h2>
          <p className="rv-sub">주소 확인, 글 쓰기, 답 읽기는 저절로 합니다{desk.read ? '' : '(지금 멈춤)'}. 메일은 글을 확인하고 배포하기를 눌러야 나갑니다.</p>
          <p className="rv-sub">월요일 팝업순례에 올린 팝업 모두에 이미지 허가를, 그중 검색량 상위 {TALK_MAX}곳에 서면 인터뷰를 요청합니다.</p>
          <p className="rv-sub">메일은 평일 10시에 나갑니다. {ready.length > 0 && `지금 누르면 ${when(desk.next) === '지금' ? '바로 보냅니다' : `${when(desk.next)}에 보냅니다`}. `}{desk.today > 0 && `오늘 ${desk.today}통 보냈습니다. `}{desk.last?.at && `마지막 확인 ${relativeLabel(desk.last.at)}.`}</p>
          {desk.last?.error && <p className="bl-bad">{desk.last.error}</p>}
        </div>
        <span className="bl-btns">
          {desk.admin && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(async () => { await api.switchOutreach(!desk.read); return desk.read ? '섭외를 멈췄습니다.' : '섭외를 켰습니다.' })}>{desk.read ? '자동 섭외 멈추기' : '자동 섭외 켜기'}</Button>}
          {desk.can && <Button kind="outline" size="sm" disabled={busy || !desk.read} onClick={() => void run(async () => { await api.findPopups(); return '새 팝업을 찾고 있습니다. 몇 분 뒤 다시 열어 주세요.' })}>새 팝업 찾기 (AI)</Button>}
          {desk.can && <Button kind="primary" size="sm" disabled={busy || !ready.length} onClick={() => setSending(true)}>확인하고 배포하기</Button>}
        </span>
      </section>
      <div className="bl-bar">
        <ViewTabs<OutreachTab> label="섭외" active={tab} onPick={k => navigate(`/review?m=outreach&ot=${k}`)} items={TABS.map(t => ({ key: t.key, label: t.label, count: of(t.key).length || undefined }))} />
        <Link className="bl-old" to="/review?m=popup">팝업 스케줄</Link>
      </div>
      <div className={`bl-cols${id ? ' has-open' : ''}`}>
        <div className="bl-left"><ul className="bl-list" aria-label="팝업 목록">
          {shown.map(o => <li key={o.popup_id}><button type="button" className={`rv-row${o === open ? ' on' : ''}`} aria-current={o === open || undefined} onClick={() => navigate(`/review?m=outreach&ot=${tab}&o=${o.popup_id}`)}>
            <span><b>{o.title}</b><span className="rv-sub">{[`${md(o.ends)}까지`, ...(o.replied_at ? ASKS.filter(k => o[k]).map(k => `${ASK_NAME[k]} ${o[k]}`) : o.sent_at ? [`${relativeLabel(o.sent_at)} 보냄`] : [...(o.pick ? [o.pick.talk ? '인터뷰도 요청' : '이미지만 요청'] : []), ...(o.stage === '보낼 차례' ? [`${when(o.send_at)} 나감`] : [])])].map(t => t.replace(/ /g, '\u00a0')).join(' · ')}</span></span>
            <Badge tone={o.stage === '확인 필요' ? 'yellow' : 'gray'}>{o.stage}</Badge>
          </button></li>)}
          {!shown.length && <li><Empty>{loading ? '불러오는 중' : TABS.find(t => t.key === tab)!.none}</Empty></li>}
        </ul></div>
        <section className="bl-main" aria-label="요청 보기">
          {open ? <One key={`${open.popup_id}-${open.stage}-${open.email}`} o={open} busy={busy} run={run} deploy={desk.can ? deploy : null} next={desk.next} back={() => navigate(`/review?m=outreach&ot=${tab}`)} /> : <Found desk={desk} />}
        </section>
      </div>
      {sending && <Send list={ready} busy={busy} next={desk.next} deploy={deploy} close={() => setSending(false)} />}
    </div>
  )
}

/** 메일 글. 예시 이미지 자리에는 나가는 메일에 들어가는 것과 같은 파일을 보여 준다 */
function Mail({ body }: { body: string }) {
  const [head, ...rest] = body.split(`\n${EXAMPLE_MARK}\n`)
  return <div className="ou-body">{head}{rest.map((t, i) => <Fragment key={i}><img src={EXAMPLE_IMAGE} alt={EXAMPLE_ALT} width={1200} height={686} />{t}</Fragment>)}</div>
}

/** 여러 통을 한 번에 확인. 받는 곳과 글을 모두 보여 주고, 보내지 않을 곳은 뺀다 */
function Send({ list, busy, next, deploy, close, place = '', onSkip = null }: { list: Outreach[]; busy: boolean; next: string; /** 검수자만 */ deploy: ((seen: Outreach[]) => Promise<void>) | null; close: () => void; place?: string; onSkip?: (() => void) | null }) {
  // 연 때의 글로 고정: 그사이 글이 바뀌면 서버가 받지 않고 다시 읽게 한다
  const [seen] = useState(() => list.slice(0, 30)), [off, setOff] = useState<string[]>([])
  const go = seen.filter(o => !off.includes(o.popup_id))
  return (
    <Modal title="보낼 메일 확인" wide over={!place} onClose={close} actions={<>{onSkip ? <Button kind="outline" disabled={busy} onClick={onSkip}>다음 {place} <ChevronRight size={14} /></Button> : <Button kind="outline" onClick={close}>닫기</Button>}{deploy && <Button kind="primary" disabled={busy || !go.length} onClick={() => void deploy(go)}>{go.length}통 배포하기</Button>}</>}>
      <p className="rv-sub">{when(next) === '지금' ? '누르면 바로 보냅니다.' : `누르면 ${when(next)}에 나갑니다. 그 전에는 취소할 수 있습니다.`} 보내지 않을 곳은 체크를 풀어 주세요.</p>
      <ul className="ou-send">{seen.map(o => <li key={o.popup_id}>
        <label><input type="checkbox" checked={!off.includes(o.popup_id)} onChange={() => setOff(v => (v.includes(o.popup_id) ? v.filter(x => x !== o.popup_id) : [...v, o.popup_id]))} /> <b>{o.title}</b></label>
        <dl className="ou-mail"><dt>받는 곳</dt><dd>{o.email}</dd><dt>제목</dt><dd>{o.subject}</dd>{o.hold_until && <><dt>안내</dt><dd>{md(o.hold_until)} 뒤에 나갑니다</dd></>}</dl>
        <Mail body={o.body} />
      </li>)}</ul>
    </Modal>
  )
}

/** 제작 첫 화면에서 다른 콘텐츠와 이어서 확인할 때 */
export function MailCheck({ list, place, onSkip, onClose, onDone }: { list: Outreach[]; place: string; onSkip: (() => void) | null; onClose: () => void; onDone: () => void }) {
  const { api, toast } = useApp()
  const { data: desk } = useAsync(() => api.outreachDesk(), [api], null as Desk | null)
  const [busy, setBusy] = useState(false)
  if (!desk) return <Modal title="보낼 메일 확인" wide onClose={onClose}><Empty>불러오는 중</Empty></Modal>
  const deploy = async (seen: Outreach[]) => {
    setBusy(true)
    try { const r = await api.approveOutreach(seen); toast(`${r.n}통을 배포했습니다. ${when(r.at) === '지금' ? '지금 보냅니다.' : `${when(r.at)}에 나갑니다.`}`); onDone() } catch (e) { toast(friendlyError(e)); setBusy(false) }
  }
  return <Send list={list} busy={busy} next={desk.next} deploy={desk.can ? deploy : null} close={onClose} place={place} onSkip={onSkip} />
}

/** 고른 것이 없을 때: 오늘 새로 찾은 결과 */
function Found({ desk }: { desk: Desk }) {
  const f = desk.last?.found
  return <><h2>새로 찾은 팝업</h2>{f ? <><p>새로 넣은 팝업 {f.added + (desk.last?.home ?? 0)}곳</p>{f.dropped.length > 0 && <><h3>넣지 않은 것</h3><ul className="bl-src">{f.dropped.map(d => <li key={d}>{d}</li>)}</ul></>}</> : <p className="rv-sub">아직 찾지 않았습니다. '새 팝업 찾기 (AI)'를 누르면 찾습니다.</p>}</>
}

function One({ o, busy, run, deploy, next, back }: { o: Outreach; busy: boolean; run: Run; /** 검수자만 */ deploy: ((seen: Outreach[]) => Promise<void>) | null; next: string; back: () => void }) {
  const { api, toast } = useApp()
  const [mail, setMail] = useState(o.email)
  const set = (to: Parameters<typeof api.setOutreach>[1], said: string, value?: string, k?: (typeof ASKS)[number]) => void run(async () => { await api.setOutreach(o.popup_id, to, value, k); return said })
  const dm = !o.after_on && (o.tour ? o.pick : o.by_hand) && !o.email && !o.sent_at && !o.stopped && ['주소 찾기', '주소 없음'].includes(o.stage) && o.permit === '요청 전' && handleOf(o.instagram ?? '') ? askDm({ title: o.title, venue: o.venue, start: o.starts, end: o.ends }, o.tour, o.pick?.talk ?? true) : ''
  const openDm = async () => {
    window.open(`https://ig.me/m/${handleOf(o.instagram ?? '')}`, '_blank', 'noopener')
    try { await navigator.clipboard.writeText(dm); toast('DM 글을 복사했습니다. 열린 창에 붙여 넣고 보내 주세요.') } catch { toast('복사하지 못했습니다. 아래 글을 골라 복사해 주세요.') }
  }
  const unsure = o.stage === '확인 필요' && !o.replied_at, before = !o.sent_at && !unsure && o.stage !== '보내는 중' && o.permit !== '요청함'
  return (
    <>
      <header className="bl-head">
        <button type="button" className="icon-btn bl-back" aria-label="목록으로" onClick={back}><ArrowLeft size={18} /></button>
        <div><h2>{o.title}</h2><p className="rv-sub"><span>{o.venue}</span> · <span>{md(o.starts)}부터 {md(o.ends)}까지</span></p></div>
        <Link className="btn btn-outline btn-sm" to={`/review?m=popup&popup=${o.popup_id}`}>팝업 자료</Link>
      </header>
      {o.needs && <p className="ou-need"><b>확인할 것</b> {o.needs}</p>}
      <table className="ou-asks">
        <thead><tr><th>요청</th><th>답</th><th>근거가 된 문장</th></tr></thead>
        <tbody>{ASKS.filter(k => k !== 'visit' || o.visit || o.asks.includes(k)).map(k => <tr key={k}>
          <th scope="row">{ASK_NAME[k]}</th>
          <td><select className="select" aria-label={`${ASK_NAME[k]} 답`} value={o[k]} disabled={busy} onChange={e => set('answer', `${ASK_NAME[k]} 답을 적었습니다.`, e.target.value, k)}><option value="">답 없음</option><option>허락</option><option>조건</option><option>거절</option></select></td>
          <td>{o.quotes[k] ? `“${o.quotes[k]}”` : <span className="rv-sub">{o.asks.length && !o.asks.includes(k) ? '묻지 않았습니다' : '없음'}</span>}</td>
        </tr>)}</tbody>
      </table>
      {o.pick && <p className="rv-sub ou-pick">{pickSay(o.pick)}</p>}
      <div className="bl-body">
        <div className="bl-read">
          <h3>{dm || (o.sent_at && !o.subject) ? '보내는 DM' : '보내는 메일'}</h3>
          {dm || (o.sent_at && !o.subject && o.body) ? <p className="ou-body">{dm || o.body}</p> : o.subject ? <><dl className="ou-mail"><dt>받는 곳</dt><dd>{o.email}</dd><dt>제목</dt><dd>{o.subject}</dd></dl><Mail body={o.body} /></>
            : <p className="rv-sub">{o.permit === '요청함' ? '이 화면을 만들기 전에 직접 보낸 요청입니다.' : o.after_on ? `${md(o.after_on)} 팝업순례를 올린 뒤에 글을 씁니다.` : o.tour && !o.pick ? '순례가 모두 올라가면 검색량을 견주고 글을 씁니다.' : o.email ? '15분 안에 글을 씁니다.' : '주소를 찾으면 글을 씁니다.'}</p>}
        </div>
        <aside className="bl-side">
          {canSend(o) && <section><h3>최종 확인</h3><p className="rv-sub">{when(next) === '지금' && !o.hold_until ? '누르면 바로 보냅니다.' : `누르면 ${o.hold_until && o.hold_until > next.slice(0, 10) ? `${md(o.hold_until)} 뒤 평일 10시` : when(next)}에 나갑니다.`}</p>
            {deploy ? <Button kind="primary" size="sm" disabled={busy} onClick={() => void deploy([o])}>배포하기</Button> : <p className="rv-sub">검수자가 배포할 수 있습니다.</p>}</section>}
          {o.stage === '보낼 차례' && <section><h3>{when(o.send_at) === '지금' ? '차례를 기다립니다' : `${when(o.send_at)}에 나갑니다`}</h3><Button kind="outline" size="sm" disabled={busy} onClick={() => set('back', '배포를 취소했습니다.')}>배포 취소</Button></section>}
          {unsure && <section><h3>메일을 보냈나요?</h3><p className="rv-sub">보낸 메일함에서 확인해 주세요.</p><div className="bl-btns"><Button kind="outline" size="sm" disabled={busy} onClick={() => set('sent', '다시 보낼 차례에 넣었습니다.', '안 보냄')}>안 보냈습니다</Button><Button kind="primary" size="sm" disabled={busy} onClick={() => set('sent', '답을 기다립니다.', '보냄')}>보냈습니다</Button></div></section>}
          {o.needs && o.replied_at && <section><h3>답을 보셨나요?</h3><p className="rv-sub">왼쪽 표의 답이 맞으면 누르세요. 다르면 답을 바꿔 주세요.</p><Button kind="primary" size="sm" disabled={busy} onClick={() => set('ok', '확인했습니다.')}>이대로 맞습니다</Button></section>}
          {dm && <section><h3>DM으로 요청하기</h3><p className="rv-sub">인스타그램은 먼저 말을 건 상대에게만 자동 DM을 허용합니다. 배포하기를 누르면 글이 복사되고 대화창이 열립니다. 붙여 넣고 보낸 뒤 아래를 눌러 주세요. 답은 저절로 읽습니다.</p>
            <div className="bl-btns"><Button kind="primary" size="sm" disabled={busy} onClick={() => void openDm()}>배포하기</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => set('dm', '답을 기다립니다.', dm)}>DM 보냈습니다</Button></div></section>}
          {before && <section><h3>받는 주소</h3>
            {o.note && <p className="rv-sub">{o.note}</p>}
            {o.email_url && <p><a href={o.email_url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> 주소가 적힌 공식 쪽</a></p>}
            <Field label="메일 주소"><input className="input" type="email" value={mail} onChange={e => setMail(e.target.value)} /></Field>
            <Button kind="outline" size="sm" disabled={busy || !mail.trim() || mail.trim() === o.email} onClick={() => set('email', '주소를 바꿨습니다.', mail)}>주소 바꾸기</Button></section>}
          {before && <section><h3>{['보류', '주소 없음'].includes(o.stage) ? '다시 하기' : '보내지 않기'}</h3>
            {['보류', '주소 없음'].includes(o.stage) ? <Button kind="outline" size="sm" disabled={busy || o.stopped} onClick={() => set('again', '다시 시작합니다.')}>{o.email ? '보낼 차례에 넣기' : '주소 다시 찾기'}</Button>
              : <Button kind="outline" size="sm" disabled={busy} onClick={() => set('hold', '보류했습니다.')}>이 팝업은 보류</Button>}</section>}
          {!before && !unsure && <section><h3>진행</h3><dl className="ou-mail">
            <dt>보낸 때</dt><dd>{o.sent_at ? relativeLabel(o.sent_at) : '직접 보냄'}</dd><dt>답 온 때</dt><dd>{o.replied_at ? `${relativeLabel(o.replied_at)}${o.reply_from && ` · ${o.reply_from}`}` : '아직 없음'}</dd>
            {o.visit_on && <><dt>방문 희망일</dt><dd>{md(o.visit_on)}</dd></>}{o.credit && <><dt>출처 표시</dt><dd>{o.credit}</dd></>}</dl>{o.note && <p className="rv-sub">{o.note}</p>}</section>}
        </aside>
      </div>
    </>
  )
}

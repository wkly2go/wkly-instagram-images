// 콘텐츠 제작실 › 제작 › 섭외 (2026-12-27 대표 '팝업스케줄 자료수집과 이미지사용허락, 인터뷰 요청, 현장 취재 요청을 인트라넷이 자동으로 수행하도록 만들고 제작소에 해당 공간을 만들어')
//  찾기 · 주소 확인 · 메일 글 · 답 읽기는 저절로. 보내기는 관리자가 여기서 글을 읽고 '평일 10시 자동 발송'을 켠 뒤에만 — 코드나 마이그레이션으로 켜지 말 것
import { useState } from 'react'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import { ask } from '../Ask'
import { Badge, Button, Empty, Field, ViewTabs } from '../ui'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { relativeLabel } from '../../lib/date'
import { Link, useRouter } from '../../lib/router'
import { outreachTab, sortOutreach, type Outreach, type OutreachDesk as Desk, type OutreachTab } from '../../lib/studio/outreachApi'
import { ASK_NAME, askDm, ASKS, DAY_MAX, handleOf } from '../../../supabase/functions/outreach/rules.ts'
import './BacklinkDesk.css'
import './OutreachDesk.css'

const TABS: { key: OutreachTab; label: string; none: string }[] = [
  { key: 'todo', label: '확인할 것', none: '지금 직접 보실 것이 없습니다.' },
  { key: 'ready', label: '보낼 것', none: '보낼 요청이 없습니다. 새 팝업을 찾으면 여기에 들어옵니다.' },
  { key: 'wait', label: '답 기다림', none: '답을 기다리는 요청이 없습니다.' },
  { key: 'done', label: '답 옴', none: '아직 온 답이 없습니다.' },
]
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`
type Run = (work: () => Promise<string>) => Promise<void>

export default function OutreachDesk() {
  const { api, version, bump, toast } = useApp()
  const { query, navigate } = useRouter()
  const { data: desk, error } = useAsync(() => api.outreachDesk(), [api, version], null as Desk | null)
  const { data: list, loading } = useAsync(() => api.listOutreach(), [api, version], [] as Outreach[])
  const [busy, setBusy] = useState(false)
  if (error) return <p className="rv-sub" role="alert">{error}</p>
  if (!desk) return <Empty>불러오는 중</Empty>
  const run: Run = async work => {
    setBusy(true)
    try { toast(await work()) } catch (e) { toast(friendlyError(e)) } finally { setBusy(false); bump() }
  }
  const sorted = sortOutreach(list), of = (t: OutreachTab) => sorted.filter(o => outreachTab(o) === t)
  const id = query.get('o'), picked = sorted.find(o => o.popup_id === id), asked = query.get('ot') as OutreachTab | null
  const tab = picked ? outreachTab(picked) : TABS.some(t => t.key === asked) ? asked! : TABS.find(t => of(t.key).length)?.key ?? 'todo'
  const shown = of(tab), open = picked ?? (id ? null : shown[0] ?? null), ready = list.filter(o => o.stage === '보낼 준비').length
  const flipSend = async () => {
    if (!desk.send && !(await ask(`평일 10시 자동 발송을 켤까요? '보낼 준비'인 ${ready}곳부터 하루 ${DAY_MAX}통까지 보냅니다. 글과 받는 주소는 '보낼 것'에서 보이는 그대로입니다.`))) return
    await run(async () => { await api.switchOutreach(desk.read || !desk.send, !desk.send); return desk.send ? '자동 발송을 껐습니다.' : '자동 발송을 켰습니다. 다음 평일 10시부터 보냅니다.' })
  }
  return (
    <div className="bl ou">
      <section className="bl-top" aria-label="자동 섭외">
        <div>
          <h2>찾기와 답 읽기 {desk.read ? '켜짐' : '꺼짐'} · 발송 {desk.send ? '켜짐' : '꺼짐'}</h2>
          <p className="rv-sub">매일 새 팝업과 공식 메일 주소를 찾고, 메일과 DM으로 온 답을 읽어 허락 여부를 적습니다.</p>
          <p className="rv-sub">{desk.send ? `평일 10시에 하루 ${DAY_MAX}통까지 보냅니다. 오늘 ${desk.today}통 보냈습니다.` : `발송을 켜면 평일 10시에 하루 ${DAY_MAX}통까지 보냅니다. 켜기 전에 '보낼 것'의 글을 읽어 주세요.`}{desk.last?.at && ` 마지막 확인 ${relativeLabel(desk.last.at)}.`}</p>
          {desk.last?.error && <p className="bl-bad">{desk.last.error}</p>}
        </div>
        {desk.admin && <span className="bl-btns">
          <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(async () => { await api.switchOutreach(!desk.read, desk.read ? false : desk.send); return desk.read ? '모두 멈췄습니다.' : '찾기와 답 읽기를 켰습니다.' })}>{desk.read ? '모두 멈추기' : '찾기와 답 읽기 켜기'}</Button>
          <Button kind={desk.send ? 'outline' : 'primary'} size="sm" disabled={busy || (!desk.send && !ready)} onClick={() => void flipSend()}>{desk.send ? '자동 발송 끄기' : '평일 10시 자동 발송 켜기'}</Button>
        </span>}
      </section>
      <div className="bl-bar">
        <ViewTabs<OutreachTab> label="섭외" active={tab} onPick={k => navigate(`/review?m=outreach&ot=${k}`)} items={TABS.map(t => ({ key: t.key, label: t.label, count: of(t.key).length || undefined }))} />
        <Link className="bl-old" to="/review?m=popup">팝업 스케줄</Link>
      </div>
      <div className={`bl-cols${id ? ' has-open' : ''}`}>
        <div className="bl-left"><ul className="bl-list" aria-label="팝업 목록">
          {shown.map(o => <li key={o.popup_id}><button type="button" className={`rv-row${o === open ? ' on' : ''}`} aria-current={o === open || undefined} onClick={() => navigate(`/review?m=outreach&ot=${tab}&o=${o.popup_id}`)}>
            <span><b>{o.title}</b><span className="rv-sub">{[`${md(o.ends)}까지`, ...(o.replied_at ? ASKS.filter(k => o[k]).map(k => `${ASK_NAME[k]} ${o[k]}`) : o.sent_at ? [`${relativeLabel(o.sent_at)} 보냄`] : [])].map(t => t.replace(/ /g, '\u00a0')).join(' · ')}</span></span>
            <Badge tone={o.stage === '확인 필요' ? 'yellow' : 'gray'}>{o.stage}</Badge>
          </button></li>)}
          {!shown.length && <li><Empty>{loading ? '불러오는 중' : TABS.find(t => t.key === tab)!.none}</Empty></li>}
        </ul></div>
        <section className="bl-main" aria-label="요청 보기">
          {open ? <One key={`${open.popup_id}-${open.stage}-${open.email}`} o={open} busy={busy} run={run} back={() => navigate(`/review?m=outreach&ot=${tab}`)} /> : <Found desk={desk} />}
        </section>
      </div>
    </div>
  )
}

/** 고른 것이 없을 때: 오늘 새로 찾은 결과 */
function Found({ desk }: { desk: Desk }) {
  const f = desk.last?.found
  return <><h2>오늘 찾은 팝업</h2>{f ? <><p>새로 넣은 팝업 {f.added + (desk.last?.home ?? 0)}곳</p>{f.dropped.length > 0 && <><h3>넣지 않은 것</h3><ul className="bl-src">{f.dropped.map(d => <li key={d}>{d}</li>)}</ul></>}</> : <p className="rv-sub">매일 9시에 새 팝업을 찾습니다.</p>}</>
}

function One({ o, busy, run, back }: { o: Outreach; busy: boolean; run: Run; back: () => void }) {
  const { api, toast } = useApp()
  const [mail, setMail] = useState(o.email)
  const set = (to: Parameters<typeof api.setOutreach>[1], said: string, value?: string, k?: (typeof ASKS)[number]) => void run(async () => { await api.setOutreach(o.popup_id, to, value, k); return said })
  const dm = !o.email && !o.sent_at && !o.stopped && ['주소 찾기', '주소 없음'].includes(o.stage) && o.permit === '요청 전' && handleOf(o.instagram ?? '') ? askDm({ title: o.title, venue: o.venue, start: o.starts, end: o.ends }) : ''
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
        <tbody>{ASKS.map(k => <tr key={k}>
          <th scope="row">{ASK_NAME[k]}</th>
          <td><select className="select" aria-label={`${ASK_NAME[k]} 답`} value={o[k]} disabled={busy} onChange={e => set('answer', `${ASK_NAME[k]} 답을 적었습니다.`, e.target.value, k)}><option value="">답 없음</option><option>허락</option><option>조건</option><option>거절</option></select></td>
          <td>{o.quotes[k] ? `“${o.quotes[k]}”` : <span className="rv-sub">{o.asks.length && !o.asks.includes(k) ? '묻지 않았습니다' : '없음'}</span>}</td>
        </tr>)}</tbody>
      </table>
      <div className="bl-body">
        <div className="bl-read">
          <h3>{dm || (o.sent_at && !o.subject) ? '보내는 DM' : '보내는 메일'}</h3>
          {dm || (o.sent_at && !o.subject && o.body) ? <p className="ou-body">{dm || o.body}</p> : o.subject ? <><dl className="ou-mail"><dt>받는 곳</dt><dd>{o.email}</dd><dt>제목</dt><dd>{o.subject}</dd></dl><p className="ou-body">{o.body}</p></>
            : <p className="rv-sub">{o.permit === '요청함' ? '이 화면을 만들기 전에 직접 보낸 요청입니다.' : o.email ? '15분 안에 글을 씁니다.' : '주소를 찾으면 글을 씁니다.'}</p>}
        </div>
        <aside className="bl-side">
          {unsure && <section><h3>메일을 보냈나요?</h3><p className="rv-sub">보낸 메일함에서 확인해 주세요.</p><div className="bl-btns"><Button kind="outline" size="sm" disabled={busy} onClick={() => set('sent', '다시 보낼 차례에 넣었습니다.', '안 보냄')}>안 보냈습니다</Button><Button kind="primary" size="sm" disabled={busy} onClick={() => set('sent', '답을 기다립니다.', '보냄')}>보냈습니다</Button></div></section>}
          {o.needs && o.replied_at && <section><h3>답을 보셨나요?</h3><p className="rv-sub">왼쪽 표의 답이 맞으면 누르세요. 다르면 답을 바꿔 주세요.</p><Button kind="primary" size="sm" disabled={busy} onClick={() => set('ok', '확인했습니다.')}>이대로 맞습니다</Button></section>}
          {dm && <section><h3>DM으로 요청하기</h3><p className="rv-sub">인스타그램은 먼저 말을 건 상대에게만 자동 DM을 허용합니다. 첫 DM은 직접 보내 주세요. 답은 저절로 읽습니다.</p>
            <div className="bl-btns"><Button kind="primary" size="sm" disabled={busy} onClick={() => void openDm()}>글 복사하고 DM 열기</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => set('dm', '답을 기다립니다.', dm)}>DM 보냈습니다</Button></div></section>}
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

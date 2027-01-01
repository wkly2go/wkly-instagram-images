// 팝업 스케줄 '허락하기' 단추와 모음 칸 (2027-01-01) — 글과 받는 곳을 보고 한 번 누르면 평일 10시에 나감. 규칙은 lib/studio/permitSend.ts
//  보지 않고 한꺼번에 보내는 단추, 저절로 누르는 길을 두지 말 것
import { useEffect, useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { todayKst } from '../../lib/interviews'
import type { PermitMail } from '../../lib/studio/outreachApi'
import { permitStep, sendDay, type PermitRow } from '../../lib/studio/permitSend'
import { permitMail, shownName, type PopupDoc } from '../../lib/studio/popup'
import type { PopupHead } from '../../lib/studio/popupApi'
import type { PermitTodo } from '../../lib/studio/readyLine'
import { Button, Empty, Modal } from '../ui'
import './Popup.css'

function usePermits() {
  const { api, version } = useApp()
  return useAsync(async () => { const [desk, mails] = await Promise.all([api.outreachDesk(), api.permitMails()]); return { desk, mails } }, [api, version], null)
}

/** 팝업 하나: 허락하기 · 나갈 때와 취소 · 누를 수 없는 까닭 */
function Step({ id, row, mail, can, next }: { id: string; row: PermitRow; mail: PermitMail | undefined; can: boolean; next: string }) {
  const { api, bump, toast } = useApp()
  const [doc, setDoc] = useState<PopupDoc | null>(null), [busy, setBusy] = useState(false)
  const step = permitStep(row, mail, todayKst())
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) } }
  if (step.kind === 'none') return null
  if (step.kind === 'off') return <p className="rv-sub">{step.why}</p>
  if (step.kind === 'wait') return <div className="pop-ask"><span><Check size={13} aria-hidden="true" /> {sendDay(step.at) === '지금' ? '곧 나갑니다' : `${sendDay(step.at)}에 나갑니다`}</span>
    <Button kind="ghost" size="sm" disabled={busy} onClick={() => void run(async () => { await api.setOutreach(id, 'back'); bump(); toast('보내지 않습니다.') })}>취소</Button></div>
  if (!can) return <p className="rv-sub">검수자가 허락하면 나갑니다.</p>
  return <div className="pop-ask">
    <Button kind="primary" size="sm" disabled={busy} onClick={() => void run(async () => { const p = await api.popup(id); if (!p) throw new Error('팝업을 찾지 못했습니다.'); setDoc(p.doc) })}>허락하기</Button>
    {doc && <Confirm doc={doc} url={row.links.home} email={mail?.email ?? ''} next={next} busy={busy} close={() => setDoc(null)}
      send={(to, m) => run(async () => { const at = await api.sendPermitMail(id, to, m.subject, m.body); setDoc(null); bump(); toast(sendDay(at) === '지금' ? '지금 보냅니다.' : `${sendDay(at)}에 보냅니다.`) })} />}
  </div>
}

function Confirm({ doc, url, email, next, busy, close, send, line }: { doc: PopupDoc; url: string; email: string; next: string; busy: boolean; close: () => void; send: (to: string, m: { subject: string; body: string }) => Promise<void>; /** 제작 첫 화면에서 이어 볼 때 */ line?: { place: string; onSkip: (() => void) | null } }) {
  // 연 때의 글 그대로 보냄
  const [mail] = useState(() => permitMail(doc, url)), [to, setTo] = useState(doc.contact.trim() || email)
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())
  return <Modal title={line ? `이미지 허락 메일 · ${shownName(doc.title)}` : '이미지 사용 허락 메일'} wide over={!line} onClose={close} actions={<>
    {!line ? <Button kind="outline" onClick={close}>닫기</Button> : line.onSkip && <Button kind="outline" disabled={busy} onClick={line.onSkip}>다음 {line.place} <ChevronRight size={14} /></Button>}
    <Button kind="primary" disabled={busy || !ok} onClick={() => void send(to.trim(), mail)}>허락하기</Button></>}>
    <p className="rv-sub">{sendDay(next) === '지금' ? '누르면 이 글이 바로 나갑니다.' : `누르면 이 글이 ${sendDay(next)}에 저절로 나갑니다. 그 전에는 취소할 수 있습니다.`}</p>
    <div className="pop-mail">
      <label>받는 곳<input className="input" type="email" value={to} placeholder="브랜드가 공개한 공식 메일 주소" onChange={e => setTo(e.target.value)} /></label>
      <p><span>제목</span>{mail.subject}</p>
      <div>{mail.body}</div>
    </div>
  </Modal>
}

/** 제작 첫 화면의 '준비된 N건' 줄에서 여는 확인 창 */
export function PermitCheck({ todo, place = '', onSkip = null, onClose, onDone }: { todo: PermitTodo; place?: string; onSkip?: (() => void) | null; onClose: () => void; onDone: () => void }) {
  const { api, toast } = useApp()
  const [got, setGot] = useState<{ doc: PopupDoc; next: string } | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void Promise.all([api.popup(todo.id), api.outreachDesk()]).then(([p, desk]) => { if (!p) throw new Error('팝업을 찾지 못했습니다.'); if (live) setGot({ doc: p.doc, next: desk?.next ?? '' }) }).catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, todo.id])
  const send = async (to: string, m: { subject: string; body: string }) => {
    setBusy(true)
    try { const at = await api.sendPermitMail(todo.id, to, m.subject, m.body); toast(sendDay(at) === '지금' ? '지금 보냅니다.' : `${sendDay(at)}에 보냅니다.`); onDone() } catch (e) { toast(friendlyError(e)); setBusy(false) }
  }
  if (!got) return <Modal title="이미지 허락 메일" wide onClose={onClose}>{error ? <p className="rv-sub" role="alert">{error}</p> : <Empty>불러오는 중</Empty>}</Modal>
  return <Confirm doc={got.doc} url={todo.url} email={todo.email} next={got.next} busy={busy} close={onClose} send={send} line={{ place, onSkip }} />
}

/** 팝업 편집 화면의 '이미지 사용 허락' 안 */
export function PermitStepOf({ id, row }: { id: string; row: PermitRow }) {
  const { data, error, reload } = usePermits()
  if (error) return <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
  return data && <Step id={id} row={row} mail={data.mails.find(m => m.popup_id === id)} can={!!data.desk?.can} next={data.desk?.next ?? ''} />
}

const SHOW = 6
/** 팝업 스케줄 목록 옆: 허락을 물을 곳을 한데 모음. 먼저 끝나는 팝업부터 */
export function PermitList({ rows }: { rows: PopupHead[] }) {
  const { data, error, reload } = usePermits()
  const [all, setAll] = useState(false)
  const today = todayKst(), of = (id: string) => data?.mails.find(m => m.popup_id === id)
  const list = data ? rows.map(p => ({ p, step: permitStep(p, of(p.id), today) })).filter(x => x.step.kind === 'ask' || x.step.kind === 'wait' || (x.step.kind === 'off' && x.p.permit_note.includes('따로 나갑니다'))).sort((a, b) => (a.p.ends ?? '').localeCompare(b.p.ends ?? '')) : []
  const n = list.filter(x => x.step.kind === 'ask').length
  return <section>
    <h3>이미지 허락 메일{n > 0 && ` ${n}곳`}</h3>
    {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p> : !data ? <p className="rv-sub">불러오는 중</p> : list.length ? <>
      <p className="rv-sub">먼저 올린 글의 이미지 허락을 묻습니다. 글을 보고 누르면 평일 10시에 저절로 나갑니다.</p>
      <ul className="pop-asks">{(all ? list : list.slice(0, SHOW)).map(({ p }) => <li key={p.id}><b>{shownName(p.title)}</b><Step id={p.id} row={p} mail={of(p.id)} can={!!data.desk?.can} next={data.desk?.next ?? ''} /></li>)}</ul>
      {list.length > SHOW && <Button kind="outline" size="sm" onClick={() => setAll(!all)}>{all ? '줄여 보기' : `${list.length - SHOW}곳 더 보기`}</Button>}
    </> : <p className="rv-sub">허락을 물을 곳이 없습니다.</p>}
  </section>
}

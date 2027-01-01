// 회사 자료실 › 사업계획서 폴더 (2027-01-02 대표 '대표는 비밀번호 없이 사용하게 만들어 직원들은 별도의 승인을 받아 1회용 비번을 받아서 접근하고 복사나 다운 캡처는 금지시켜')
//  - 대표: 폴더 머리의 '열람 신청' · '열람 기록'. 팀원: 신청 → 번호 → 쪽 그림만 보기. 막는 일은 모두 서버(DB)가 한다
//  - 팀원 보기 창은 파일을 받지 않고 쪽 그림만 그린다. 캡처는 브라우저가 다 막을 수 없어 이름을 겹쳐 적고, 화면을 벗어나면 가린다
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronUp, Copy, History, Lock, UserCheck, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { copyText } from '../lib/board'
import type { CompanyDoc } from '../lib/companyApi'
import { dateTimeLabel } from '../lib/date'
import type { PlanAsk, PlanBoxApi, PlanDoc, PlanLog, PlanPages, PlanState } from '../lib/planBox'
import { codeText, isShut, leftText, sealKey } from '../lib/planRules'
import { canDraw, drawPages, sourceOf } from '../lib/planSeal'
import { Badge, Empty, Loading, Modal } from './ui'
import './DocViewer.css'
import './PdfPages.css'
import './PlanFolder.css'

const say = (e: unknown, other: string) => (e instanceof Error && e.message ? e.message : other)
function usePlan() {
  const { api, me } = useApp(), owner = me.role === 'admin'
  const [box, setBox] = useState<PlanBoxApi | null>(null), [st, setSt] = useState<PlanState | null>(null), [bad, setBad] = useState(''), [end, setEnd] = useState(0)
  const take = useCallback((s: PlanState) => { setSt(s); setEnd(s.left ? Date.now() + s.left * 1000 : 0) }, [])
  useEffect(() => { let on = true; void api.planBox(owner).then(async b => { const s = await b.state(); if (on) { setBox(b); take(s) } }).catch(e => on && setBad(say(e, '불러오지 못했습니다.'))); return () => { on = false } }, [api, owner, take])
  const again = useCallback(() => { if (box) void box.state().then(take, () => undefined) }, [box, take])
  return { box, st, bad, end, take, again, shut: useCallback(() => { setEnd(0); again() }, [again]) }
}

/* ── 팀원 ── */
export function PlanGate({ jump }: { jump: boolean }) {
  const { toast } = useApp()
  const { box, st, bad, end, take, again, shut } = usePlan()
  const [reason, setReason] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [more, setMore] = useState(false)
  const at = useRef<HTMLDivElement>(null), ready = !!st
  useEffect(() => { if (jump && ready) at.current?.scrollIntoView({ block: 'center' }) }, [jump, ready])
  // 기다리는 동안 대표가 승인하면 번호 칸이 저절로 나온다
  const waiting = st?.status === '대기'
  useEffect(() => { if (!waiting) return; const t = window.setInterval(() => { if (!document.hidden) again() }, 30_000); return () => window.clearInterval(t) }, [waiting, again])
  if (bad) return <p className="doc-none">불러오지 못했습니다. {bad}</p>
  if (!box || !st) return <p className="doc-none">확인 중</p>
  if (!st.allowed) return <p className="doc-none">대표가 승인한 사람만 볼 수 있습니다.</p>
  const run = async (go: () => Promise<void>) => { if (busy) return; setBusy(true); setMsg(''); try { await go() } catch (e) { setMsg(say(e, '다시 해 주세요.')) } finally { setBusy(false) } }
  const ask = (e: FormEvent) => { e.preventDefault(); void run(async () => { await box.ask(reason); setReason(''); setMore(false); take(await box.state()); toast('열람을 신청했습니다.') }) }
  const open = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await box.open(code)
    setCode(''); setMsg(r.left || r.wait ? '' : `비밀번호가 맞지 않습니다. ${r.fails ? `(${r.fails} / 5)` : ''}`); take(r)
  }) }
  const form = (text: string) => <form className="sec-gate" onSubmit={ask}><p>{text}</p>
    <div className="sec-row"><input className="input" value={reason} maxLength={200} aria-label="보려는 자료와 이유" placeholder="무엇을 왜 보려는지 (예: 제휴 미팅 준비)" onChange={e => setReason(e.target.value)} /><button type="submit" className="btn btn-blue" disabled={busy || !reason.trim()}>{busy ? '보내는 중' : '열람 신청'}</button></div></form>
  return (
    <div ref={at} className="plan-gate">
      {end ? <PlanOpened box={box} end={end} onShut={shut} />
        : waiting ? <div className="sec-gate"><p><b>대표 승인을 기다리고 있습니다.</b> {st.at && `${dateTimeLabel(st.at)} 신청`}{st.reason && ` · ${st.reason}`}</p><div><button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run(async () => { await box.cancel(); take(await box.state()) })}>신청 취소</button></div></div>
        : st.status === '승인' && st.code_until && !more ? <form className="sec-gate" onSubmit={open}>
          <p><b>승인되었습니다.</b> 대표에게 받은 1회용 비밀번호를 넣으면 이 기기에서 1시간 열립니다. {dateTimeLabel(st.code_until)}까지 한 번만 쓸 수 있습니다.</p>
          <div className="sec-row"><input className="input plan-code" inputMode="numeric" autoComplete="one-time-code" value={codeText(code)} aria-label="1회용 비밀번호" placeholder="숫자 8자리" disabled={!!st.wait} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} /><button type="submit" className="btn btn-blue" disabled={busy || code.length < 8 || !!st.wait}>{busy ? '확인 중' : '열기'}</button></div>
          {!!st.wait && <p role="alert" className="t-red">다섯 번 틀려 쉬고 있습니다. {Math.ceil(st.wait / 60)}분 뒤에 다시 넣어 주세요.</p>}</form>
        : form(st.status === '거절' ? '지난 신청은 돌아왔습니다. 필요하면 이유를 더 적어 다시 신청해 주세요.' : st.status === '승인' || st.status === '거둠' ? '열람이 끝났습니다. 더 봐야 하면 다시 신청해 주세요.' : '잠긴 폴더입니다. 대표가 승인하면 1회용 비밀번호를 받아 볼 수 있습니다.')}
      {msg && <p role="alert" className="t-red plan-msg">{msg}</p>}
    </div>
  )
}

function PlanOpened({ box, end, onShut }: { box: PlanBoxApi; end: number; onShut: () => void }) {
  const docs = useAsync<PlanDoc[]>(() => box.docs(), [box], [])
  const [left, setLeft] = useState(() => Math.ceil((end - Date.now()) / 1000)), [view, setView] = useState<PlanDoc | null>(null)
  useEffect(() => { const t = window.setInterval(() => { const s = Math.ceil((end - Date.now()) / 1000); setLeft(s); if (s <= 0) { window.clearInterval(t); onShut() } }, 1000); return () => window.clearInterval(t) }, [end, onShut])
  // 대표가 거두면 보던 화면도 1분 안에 닫힌다
  useEffect(() => { const t = window.setInterval(() => { void box.state().then(s => { if (!s.left) onShut() }, () => undefined) }, 60_000); return () => window.clearInterval(t) }, [box, onShut])
  useEffect(() => { if (/^잠겨 있습니다/.test(docs.error ?? '')) onShut() }, [docs.error, onShut])
  return (
    <div className="sec-gate">
      <p>승인받은 자료입니다. <b className={left <= 120 ? 't-red' : ''}>{leftText(left)}</b></p>
      {docs.error ? <p>{docs.error}</p> : <ul className="plan-docs">{docs.data.map(d => <li key={d.id}><span><b>{d.title}</b>{d.n ? ` ${d.n}쪽` : ' 파일이 바뀌어 다시 승인받아야 합니다'}</span>{d.n && <button type="button" className="btn btn-blue btn-sm" onClick={() => setView(d)}>보기</button>}</li>)}</ul>}
      {view && <PlanViewer box={box} doc={view} onClose={() => setView(null)} onShut={onShut} />}
    </div>
  )
}

/** 쪽 그림 한 장 — 보는 사람 이름과 시각을 겹쳐 그린다. 화면 가까이 있을 때만 */
function PlanPage({ box, dir, n, near, mark, onRatio, onFail }: { box: PlanBoxApi; dir: string; n: number; near: boolean; mark: string; onRatio: (n: number, r: number) => void; onFail: (e: unknown) => void }) {
  const at = useRef<HTMLCanvasElement>(null), cb = useRef({ onRatio, onFail })
  cb.current = { onRatio, onFail }
  const [bad, setBad] = useState(0)
  useEffect(() => {
    const c = at.current
    if (!c) return
    if (!near) { c.width = 0; return }
    let on = true
    void box.page(dir, n).then(b => createImageBitmap(b)).then(pic => {
      if (!on) { pic.close(); return }
      c.width = pic.width; c.height = pic.height; cb.current.onRatio(n, pic.height / pic.width)
      const g = c.getContext('2d')!
      g.drawImage(pic, 0, 0); pic.close()
      g.translate(c.width / 2, c.height / 2); g.rotate(-Math.PI / 7); g.textAlign = 'center'; g.font = `600 ${Math.round(c.width / 46)}px sans-serif`
      const w = g.measureText(mark).width + c.width / 12, far = Math.ceil(Math.hypot(c.width, c.height) / 2), step = c.width / 7
      for (let y = -far, row = 0; y <= far; y += step, row++) for (let x = -far - (row % 2 ? w / 2 : 0); x <= far; x += w) { g.fillStyle = 'rgb(255 255 255 / .2)'; g.fillText(mark, x + 1.5, y + 1.5); g.fillStyle = 'rgb(90 95 105 / .24)'; g.fillText(mark, x, y) }
    }).catch(e => { if (on) { cb.current.onFail(e); if (bad < 2) window.setTimeout(() => on && setBad(x => x + 1), 1500) } })
    return () => { on = false }
  }, [box, dir, n, near, mark, bad])
  return <canvas ref={at} role="img" aria-label={`${n}쪽`} />
}

function PlanViewer({ box, doc, onClose, onShut }: { box: PlanBoxApi; doc: PlanDoc; onClose: () => void; onShut: () => void }) {
  const { me, toast } = useApp()
  const [p, setP] = useState<PlanPages | null>(null), [bad, setBad] = useState(''), [at, setAt] = useState(1), [hide, setHide] = useState(false), [ratio, setRatio] = useState<Record<number, number>>({})
  const stage = useRef<HTMLDivElement>(null), [mark] = useState(() => `${me.name} · ${dateTimeLabel(new Date().toISOString())}`), [w, setW] = useState(0)
  const fns = useRef({ onClose, onShut, toast })
  fns.current = { onClose, onShut, toast }
  useEffect(() => { let on = true; void box.view(doc.id).then(x => on && setP(x), e => { if (!on) return; if (isShut(e)) fns.current.onShut(); else setBad(say(e, '열지 못했습니다.')) }); return () => { on = false } }, [box, doc.id])
  const go = (n: number) => { const k = Math.min(p?.n ?? 1, Math.max(1, n)); stage.current?.querySelector(`[data-n="${k}"]`)?.scrollIntoView({ block: 'start' }); setAt(k) }
  const move = useRef(go)
  move.current = go
  const atRef = useRef(at)
  atRef.current = at
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.min(1100, el.clientWidth - (el.clientWidth > 700 ? 40 : 0))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [p])
  useEffect(() => {
    const was = document.body.style.overflow, stop = (e: Event) => e.preventDefault(), cover = () => setHide(true), back = () => { if (!document.hidden) setHide(false) }
    let noted = 0
    const key = (e: KeyboardEvent) => {
      const hit = sealKey(e)
      if (e.type === 'keyup' && hit !== '캡처 키 누름') return // 윈도우의 캡처 키는 떼는 신호만 온다
      if (hit) {
        e.preventDefault(); e.stopPropagation()
        if (hit === 'block') return
        setHide(true)
        if (Date.now() - noted < 1500) return
        noted = Date.now(); void box.note(hit, doc.id).catch(() => undefined); fns.current.toast(hit === '인쇄 누름' ? '이 자료는 인쇄할 수 없습니다.' : '이 자료는 화면을 찍을 수 없습니다. 누른 기록이 대표에게 남습니다.')
        return
      }
      if (e.key === 'Escape') fns.current.onClose()
      const d = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0
      if (d) { e.preventDefault(); move.current(atRef.current + d) }
    }
    const see = () => (document.hidden ? cover() : back())
    document.body.style.overflow = 'hidden'; document.documentElement.classList.add('plan-sealed')
    window.addEventListener('keydown', key, true); window.addEventListener('keyup', key, true)
    window.addEventListener('blur', cover); window.addEventListener('focus', back); window.addEventListener('beforeprint', cover); document.addEventListener('visibilitychange', see)
    for (const t of ['copy', 'cut', 'dragstart', 'contextmenu']) document.addEventListener(t, stop, true)
    return () => {
      document.body.style.overflow = was; document.documentElement.classList.remove('plan-sealed')
      window.removeEventListener('keydown', key, true); window.removeEventListener('keyup', key, true)
      window.removeEventListener('blur', cover); window.removeEventListener('focus', back); window.removeEventListener('beforeprint', cover); document.removeEventListener('visibilitychange', see)
      for (const t of ['copy', 'cut', 'dragstart', 'contextmenu']) document.removeEventListener(t, stop, true)
    }
  }, [box, doc.id])
  const scroll = () => {
    const el = stage.current, list = el ? [...el.querySelectorAll<HTMLElement>('.pdfp-page')] : []
    const i = list.findIndex(x => x.offsetTop + x.offsetHeight > el!.scrollTop + Math.min(el!.clientHeight / 2, x.offsetHeight * 0.6))
    if (i >= 0) setAt(i + 1)
  }
  return createPortal(
    <div className="docv plan-view" role="dialog" aria-modal="true" aria-label={`${doc.title} 보기`}>
      <header className="docv-bar"><b>{doc.title}</b><button type="button" className="icon-btn" aria-label="닫기" title="닫기 (Esc)" onClick={onClose}><X size={18} /></button></header>
      {bad ? <div className="pdfp-msg"><b>자료를 열지 못했습니다.</b><span>{bad}</span></div> : !p ? <div className="pdfp-msg" role="status">자료를 불러오고 있습니다.</div> : <div className="pdfp">
        <div className={`pdfp-stage${hide ? ' plan-hide' : ''}`} ref={stage} tabIndex={0} aria-label="자료 내용" onScroll={scroll}>
          {Array.from({ length: p.n }, (_, i) => i + 1).map(n => <div key={n} data-n={n} className="pdfp-page" style={{ width: w, height: Math.round(w * (ratio[n] ?? p.ratio)) }}>
            <PlanPage box={box} dir={p.dir} n={n} near={w > 0 && Math.abs(n - at) <= 2} mark={mark} onRatio={(k, r) => setRatio(x => (x[k] === r ? x : { ...x, [k]: r }))} onFail={() => undefined} /></div>)}
        </div>
        {hide && <button type="button" className="plan-cover" onClick={() => setHide(false)}><Lock size={20} /><b>화면을 벗어나 가렸습니다.</b><span>누르면 다시 보입니다.</span></button>}
        <div className="pdfp-nav"><button type="button" aria-label="이전 쪽" disabled={at <= 1} onClick={() => go(at - 1)}><ChevronUp size={18} /></button><label>{at} / {p.n}</label><button type="button" aria-label="다음 쪽" disabled={at >= p.n} onClick={() => go(at + 1)}><ChevronDown size={18} /></button></div>
      </div>}
    </div>, document.body)
}

/* ── 대표 ── */
/** 폴더 머리의 단추 둘 */
export function PlanBoss({ docs, all, start, onStarted }: { /** 이 폴더의 자료 */ docs: CompanyDoc[]; all: CompanyDoc[]; /** 알림에서 바로 왔는가 */ start: boolean; onStarted: () => void }) {
  const { box, st, again } = usePlan()
  const [open, setOpen] = useState<'asks' | 'log' | null>(null), ready = !!box
  useEffect(() => { if (start && ready) { setOpen('asks'); onStarted() } }, [start, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!box || !st?.allowed) return null
  return <span className="plan-boss">
    <button type="button" className={`btn btn-sm${st.waiting ? ' btn-blue' : ''}`} onClick={() => setOpen('asks')}><UserCheck size={13} /> 열람 신청{st.waiting ? ` ${st.waiting}` : ''}</button>
    <button type="button" className="btn btn-sm" onClick={() => setOpen('log')}><History size={13} /> 열람 기록</button>
    {open === 'asks' && <Asks box={box} docs={docs} all={all} onClose={() => { setOpen(null); again() }} />}
    {open === 'log' && <Logs box={box} onClose={() => setOpen(null)} />}
  </span>
}

function Asks({ box, docs, all, onClose }: { box: PlanBoxApi; docs: CompanyDoc[]; all: CompanyDoc[]; onClose: () => void }) {
  const { api, profileName, toast } = useApp()
  const list = useAsync<PlanAsk[]>(() => box.asks(), [box], [])
  const [at, setAt] = useState<string | null>(null), [on, setOn] = useState<string[]>([]), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [got, setGot] = useState<{ who: string; code: string } | null>(null)
  const pick = (a: PlanAsk) => { setAt(a.id); setOn(a.docs.filter(id => docs.some(d => d.id === id))); setBad(''); setGot(null) }
  const run = async (text: string, go: () => Promise<void>) => { setBusy(text); setBad(''); try { await go(); list.reload() } catch (e) { setBad(say(e, '다시 해 주세요.')) } finally { setBusy('') } }
  const allow = (a: PlanAsk) => run('준비 중', async () => {
    await drawPages(api, box, docs.filter(d => on.includes(d.id)), all, setBusy)
    const code = await box.decide(a.id, true, on)
    if (code) setGot({ who: profileName(a.user_id), code })
    setAt(null); void box.sweep().catch(() => undefined)
  })
  const state = (a: PlanAsk) => a.status !== '승인' ? a.status : a.left ? `보는 중 · ${leftText(a.left)}` : a.code_until ? '번호 안 씀' : '끝남'
  return (
    <Modal title="사업계획서 열람 신청" onClose={busy ? () => undefined : onClose} wide>
      {got && <div className="plan-got" role="status"><span>{got.who}님에게 직접 알려 주세요. 이 창을 닫으면 다시 볼 수 없습니다.</span><b>{codeText(got.code)}</b>
        <span>24시간 안에 한 번만 쓸 수 있고, 넣은 기기에서 1시간 열립니다.</span><button type="button" className="btn btn-sm" onClick={() => void copyText(got.code).then(ok => toast(ok ? '비밀번호를 복사했습니다.' : '복사하지 못했습니다. 숫자를 직접 알려 주세요.'))}><Copy size={13} /> 복사</button></div>}
      {list.error ? <Empty>{list.error}</Empty> : list.loading && !list.data.length ? <Loading /> : !list.data.length ? <Empty>아직 들어온 신청이 없습니다.</Empty> : <ul className="plan-asks">{list.data.map(a => <li key={a.id}>
        <div className="plan-ask"><span><b>{profileName(a.user_id)}</b> {a.reason}<i>{dateTimeLabel(a.at)}</i></span><Badge>{state(a)}</Badge>
          {at !== a.id && a.status === '대기' && <span className="plan-acts"><button type="button" className="btn btn-blue btn-sm" disabled={!!busy} onClick={() => pick(a)}>승인하기</button><button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void run('돌려보내는 중', async () => { await box.decide(a.id, false) })}>돌려보내기</button></span>}
          {at !== a.id && a.status === '승인' && (a.left > 0 || a.code_until) && <span className="plan-acts"><button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => pick(a)}>새 번호</button><button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void run('거두는 중', () => box.revoke(a.id))}>거두기</button></span>}</div>
        {at === a.id && <div className="plan-pick"><p>{a.status === '승인' ? '앞 번호와 열려 있던 화면은 닫힙니다. ' : ''}보여 줄 자료를 골라 주세요. 고른 것만 쪽 그림으로 보입니다.</p>
          <div className="sec-people">{docs.map(d => { const ok = canDraw(sourceOf(d, all)); return <label key={d.id}><span>{d.title}{!ok && <i> · PDF 나 사진만 보여 줄 수 있습니다</i>}</span><input type="checkbox" checked={on.includes(d.id)} disabled={!ok || !!busy} onChange={e => setOn(p => (e.target.checked ? [...p, d.id] : p.filter(x => x !== d.id)))} /></label> })}</div>
          <div className="plan-acts"><button type="button" className="btn btn-blue" disabled={!on.length || !!busy} onClick={() => void allow(a)}>{busy ? '준비 중' : `${on.length}개 승인하고 번호 받기`}</button><button type="button" className="btn" disabled={!!busy} onClick={() => setAt(null)}>그만두기</button></div></div>}
      </li>)}</ul>}
      {busy && <p role="status">{busy}. 이 창을 닫지 말아 주세요.</p>}{bad && <p role="alert" className="t-red">{bad}</p>}
    </Modal>
  )
}

function Logs({ box, onClose }: { box: PlanBoxApi; onClose: () => void }) {
  const { profileName } = useApp()
  const log = useAsync(() => box.log(), [box], []), [more, setMore] = useState<PlanLog[]>([]), [end, setEnd] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState('')
  const rows = [...log.data, ...more]
  const next = async () => { setBusy(true); setBad(''); try { const r = await box.log(rows.at(-1)?.id); setMore(m => [...m, ...r]); setEnd(r.length < 200) } catch (e) { setBad(say(e, '더 불러오지 못했습니다.')) } finally { setBusy(false) } }
  return (
    <Modal title="열람 기록" onClose={onClose} wide>
      {log.error ? <Empty>{log.error}</Empty> : log.loading ? <Loading /> : !rows.length ? <Empty>아직 기록이 없습니다.</Empty> : <ul className="sec-log">{rows.map(l => <li key={l.id}><span>{dateTimeLabel(l.at)}</span><b>{profileName(l.user_id)}</b><span>{l.what}</span><span>{l.title}</span></li>)}</ul>}
      {log.data.length >= 200 && !end && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void next()}>{busy ? '불러오는 중' : '더 보기'}</button>}
      {bad && <p role="alert" className="t-red">{bad}</p>}
    </Modal>
  )
}

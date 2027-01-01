// 회사 자료실 › 보안 문서 (2027-01-01 대표 '승인받은 사람만 별도의 비밀번호를 입력해야 열람할 수 있게 만들어')
//  - 막는 일은 모두 서버(DB)가 한다. 화면은 남은 시간을 세고, 시간이 다 되면 보기 창까지 닫는다(고치던 편집 창은 쓰던 내용을 잃지 않게 그대로 둠)
//  - 첫 장 그림을 미리 받지 않는다(받은 것마다 기록이 남아야 하므로) — 그래서 늘 목록
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { FolderInput, History, KeyRound, Lock, Upload, UserCheck } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { COMPANIES, MAX_FILE, type CompanyDoc, type CompanyName } from '../lib/companyApi'
import { dateTimeLabel, toDateKey } from '../lib/date'
import { isImage, isPdf } from '../lib/docShare'
import { openOffice } from '../lib/office'
import { asDoc, isLocked, leftText, type SecureApi, type SecureDoc, type SecureInput, type SecureLog, type SecureState } from '../lib/secureDocs'
import { DocRow, DocTable, DocViewer } from './DocViewer'
import { Empty, Loading, Modal, SectionHead } from './ui'
import './SecureDocs.css'

const day = (iso: string) => { const k = toDateKey(iso); return `${k.slice(5, 7)}/${k.slice(8, 10)}` }
const say = (e: unknown, other: string) => (e instanceof Error && e.message ? e.message : other)
/** 파일 이름에서 만든 제목 (120자까지) */
const plain = (name: string) => name.normalize('NFC').replace(/\.[^.]+$/, '').slice(0, 120) || name.slice(0, 120)
/** 못 했다고 알리고, 잠겨서 그런 것이면 화면도 닫는다 */
type Fail = (message: string, e?: unknown) => void
const canView = (d: SecureDoc) => isPdf(d.file_name, d.mime) || isImage(d.file_name, d.mime)

export default function SecureDocs() {
  const { api } = useApp()
  const [sec, setSec] = useState<SecureApi | null>(null), [st, setSt] = useState<SecureState | null>(null), [bad, setBad] = useState('')
  const [end, setEnd] = useState(0)
  const take = useCallback((s: SecureState) => { setSt(s); setEnd(s.left ? Date.now() + s.left * 1000 : 0) }, [])
  useEffect(() => { let on = true; void api.secureDocs().then(async a => { const s = await a.state(); if (on) { setSec(a); take(s) } }).catch(e => on && setBad(say(e, '불러오지 못했습니다.'))); return () => { on = false } }, [api, take])
  if (bad) return <Empty>불러오지 못했습니다. {bad}</Empty>
  if (!sec || !st) return <Loading />
  if (!st.allowed) return <Empty>승인받은 사람만 볼 수 있습니다. 필요하면 대표님께 열람 승인을 요청해 주세요.</Empty>
  return (
    <section className="section" aria-label="보안 문서" data-no-fold>
      {!st.ready ? <><SectionHead title="보안 문서" />{st.owner ? <PassForm sec={sec} first onDone={() => void sec.state().then(take)} /> : <Empty>아직 비밀번호가 정해지지 않았습니다.</Empty>}</>
        : end ? <Opened sec={sec} owner={!!st.owner} end={end} onLock={() => { setEnd(0); void sec.state().then(take, () => undefined) }} />
        : <><SectionHead title="보안 문서" /><Unlock sec={sec} st={st} onState={take} /></>}
    </section>
  )
}

function Unlock({ sec, st, onState }: { sec: SecureApi; st: SecureState; onState: (s: SecureState) => void }) {
  const [pass, setPass] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [change, setChange] = useState(false)
  const go = async (e: FormEvent) => {
    e.preventDefault()
    if (!pass || busy) return
    setBusy(true); setMsg('')
    try {
      const r = await sec.unlock(pass)
      setMsg(r.left ? '' : r.wait ? `다섯 번 틀려 잠시 쉽니다. ${Math.ceil(r.wait / 60)}분 뒤에 다시 넣어 주세요.` : '비밀번호가 맞지 않습니다.')
      onState(r)
    } catch (x) { setMsg(say(x, '열지 못했습니다.')) } finally { setPass(''); setBusy(false) }
  }
  return (
    <form className="sec-gate" onSubmit={e => void go(e)}>
      <p>비밀번호를 넣으면 이 기기에서 20분 동안 열립니다. 누가 언제 보았는지 기록이 남습니다.</p>
      <div className="sec-row"><input className="input" type="password" autoComplete="off" autoFocus value={pass} aria-label="보안 문서 비밀번호" placeholder="비밀번호" onChange={e => setPass(e.target.value)} />
        <button type="submit" className="btn btn-blue" disabled={busy || !pass}>{busy ? '확인 중' : '열기'}</button></div>
      {(msg || !!st.wait) && <p role="alert" className="t-red">{msg || `여러 번 틀려 쉬고 있습니다. ${Math.ceil(st.wait! / 60)}분 뒤에 다시 넣어 주세요.`}</p>}
      {st.owner && <button type="button" className="sec-link" onClick={() => setChange(true)}>비밀번호를 잊으셨나요?</button>}
      {change && <Modal title="비밀번호 새로 정하기" onClose={() => setChange(false)}><PassForm sec={sec} lost onDone={() => { setChange(false); void sec.state().then(onState) }} /></Modal>}
    </form>
  )
}

/** first = 처음 정하기 · lost = 잊어서 새로 정하기(방금 다시 로그인한 때만) · 없으면 바꾸기 */
function PassForm({ sec, first = false, lost = false, onDone }: { sec: SecureApi; first?: boolean; lost?: boolean; onDone: () => void }) {
  const { toast } = useApp()
  const [now, setNow] = useState(''), [a, setA] = useState(''), [b, setB] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const go = async (e: FormEvent) => {
    e.preventDefault(); e.stopPropagation()
    if (a.length < 8) { setMsg('8자부터 정해 주세요.'); return }
    if (a !== b) { setMsg('두 칸이 서로 다릅니다.'); return }
    setBusy(true); setMsg('')
    try {
      const r = await sec.setPassword(a, now)
      if (r === '정함') { toast('비밀번호를 정했습니다. 새 비밀번호로 열어 주세요.'); onDone() }
      else setMsg(r === '틀림' ? '지금 비밀번호가 맞지 않습니다.' : '여러 번 틀려 잠시 쉽니다. 15분 뒤에 다시 해 주세요.')
    } catch (x) { setMsg(say(x, '저장하지 못했습니다.')) } finally { setBusy(false) }
  }
  return (
    <form className="sec-gate" onSubmit={e => void go(e)}>
      <p>{first ? '처음 한 번 비밀번호를 정해 주세요. 승인받은 사람에게는 직접 알려 주시면 됩니다.' : lost ? '본인 확인을 위해 로그아웃한 뒤 다시 로그인하고, 10분 안에 정해 주세요. 정하면 열려 있던 기기가 모두 잠깁니다.' : '바꾸면 열려 있던 기기가 모두 잠깁니다.'}</p>
      {!first && !lost && <input className="input" type="password" autoComplete="off" value={now} aria-label="지금 비밀번호" placeholder="지금 비밀번호" onChange={e => setNow(e.target.value)} />}
      <input className="input" type="password" autoComplete="off" value={a} aria-label="새 비밀번호" placeholder="새 비밀번호 (8자부터)" onChange={e => setA(e.target.value)} />
      <input className="input" type="password" autoComplete="off" value={b} aria-label="새 비밀번호 한 번 더" placeholder="한 번 더" onChange={e => setB(e.target.value)} />
      {msg && <p role="alert" className="t-red">{msg}</p>}
      <div><button type="submit" className="btn btn-blue" disabled={busy || !a || !b || (!first && !lost && !now)}>{busy ? '저장 중' : '정하기'}</button></div>
    </form>
  )
}

function Opened({ sec, owner, end, onLock }: { sec: SecureApi; owner: boolean; end: number; onLock: () => void }) {
  const { toast: say1, profileName } = useApp()
  const [tick, setTick] = useState(0), [left, setLeft] = useState(() => Math.ceil((end - Date.now()) / 1000))
  const docs = useAsync<SecureDoc[]>(() => sec.list(), [sec, tick], [])
  const [q, setQ] = useState(''), [files, setFiles] = useState<File[] | null>(null), [edit, setEdit] = useState<SecureDoc | null>(null), [view, setView] = useState<SecureDoc | null>(null)
  const [box, setBox] = useState<'people' | 'log' | 'pass' | 'move' | null>(null), [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null), lockRef = useRef(onLock)
  lockRef.current = onLock
  const shut = useCallback(() => lockRef.current(), [])
  useEffect(() => {
    const t = window.setInterval(() => { const s = Math.ceil((end - Date.now()) / 1000); setLeft(s); if (s <= 0) { window.clearInterval(t); shut() } }, 1000)
    return () => window.clearInterval(t)
  }, [end, shut])
  // 승인을 거두거나 비밀번호를 바꾸면 다른 기기의 화면도 닫힌다 (1분마다 한 번 묻고, 잠겼다는 답을 받으면 바로)
  useEffect(() => { const t = window.setInterval(() => { void sec.state().then(s => { if (!s.allowed || !s.left) shut() }, () => undefined) }, 60_000); return () => window.clearInterval(t) }, [sec, shut])
  useEffect(() => { if (/^잠겨 있습니다/.test(docs.error ?? '')) shut() }, [docs.error, shut])
  const toast = (m: string, e?: unknown) => { say1(m); if (isLocked(e)) shut() }
  const reload = () => setTick(t => t + 1)
  const pick = (list: FileList | null) => {
    const arr = [...(list ?? [])], big = arr.find(f => f.size > MAX_FILE)
    if (big) toast(`'${big.name}' 은 50MB 를 넘어 올릴 수 없습니다.`); else if (arr.length) { if (arr.length > 20) toast(`한 번에 20개까지 올립니다. 나머지 ${arr.length - 20}개는 이어서 다시 올려 주세요.`); setFiles(arr.slice(0, 20)) }
  }
  const download = async (d: SecureDoc) => {
    try { const a = document.createElement('a'), u = URL.createObjectURL(await sec.file(d.id, '내려받기')); a.href = u; a.download = d.file_name; a.click(); window.setTimeout(() => URL.revokeObjectURL(u), 60_000) }
    catch (e) { toast(say(e, '받지 못했습니다.'), e) }
  }
  // 엑셀 · 워드 같은 문서는 편집 창에서 열고, 고친 것은 드라이브가 아니라 이 PC 로만 받는다
  const open = (d: SecureDoc) => { if (canView(d)) setView(d); else if (openOffice({ name: d.file_name, file: () => sec.file(d.id, '보기'), local: true })) return; else void download(d) }
  const remove = async (d: SecureDoc) => {
    if (!window.confirm(`'${d.title}' 을 지울까요? 파일도 함께 지워지고 되돌릴 수 없습니다.`)) return
    try { await sec.remove(d.id); toast('지웠습니다.') } catch (e) { toast(say(e, '지우지 못했습니다.'), e) }
    reload()
  }
  const words = q.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean)
  const list = docs.data.filter(d => { const t = `${d.title} ${d.note} ${d.company} ${d.file_name}`.normalize('NFC').toLowerCase(); return words.every(w => t.includes(w)) })
  return (
    <>
      <SectionHead title="보안 문서" count={docs.data.length ? String(docs.data.length) : undefined}
        right={<><span className={`sec-left${left <= 120 ? ' t-red' : ''}`}>{leftText(left)}</span><button type="button" className="btn btn-sm" onClick={() => { void sec.lock().then(shut, e => toast(say(e, '잠그지 못했습니다.'))) }}><Lock size={13} /> 지금 잠그기</button>
          <button type="button" className="btn btn-blue btn-sm" onClick={() => input.current?.click()}><Upload size={13} /> 파일 올리기</button></>} />
      <input ref={input} type="file" multiple hidden onChange={e => { pick(e.target.files); e.target.value = '' }} />
      <div className={`company-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files) }}>
        승인받은 사람만 보는 파일을 여기에 끌어다 놓으세요. 드라이브에는 저장하지 않고, 비서와 검색에도 나오지 않습니다. (파일 하나 50MB 까지)
      </div>
      <div className="row gap-6 wrap company-filter">
        {owner && <><button type="button" className="btn btn-sm" onClick={() => setBox('people')}><UserCheck size={13} /> 열람할 사람</button><button type="button" className="btn btn-sm" onClick={() => setBox('log')}><History size={13} /> 열람 기록</button>
          <button type="button" className="btn btn-sm" onClick={() => setBox('pass')}><KeyRound size={13} /> 비밀번호 바꾸기</button><button type="button" className="btn btn-sm" onClick={() => setBox('move')}><FolderInput size={13} /> 회사 자료에서 옮기기</button></>}
        <input className="input company-q" value={q} placeholder="이름 · 메모로 찾기" aria-label="보안 문서 찾기" onChange={e => setQ(e.target.value)} />
      </div>
      {docs.error ? <Empty>불러오지 못했습니다. {docs.error}</Empty> : docs.loading && !docs.data.length ? <Empty>불러오는 중</Empty> : !list.length ? <Empty>{docs.data.length ? '맞는 문서가 없습니다.' : '아직 올린 보안 문서가 없습니다.'}</Empty>
        : <DocTable><tbody>{list.map(d => <DocRow key={d.id} doc={asDoc(d)} who={profileName(d.created_by)} day={day(d.created_at)} openLabel="보기" onView={() => open(d)} onDownload={() => void download(d)} onEdit={d.mine ? () => setEdit(d) : undefined} onRemove={d.mine ? () => void remove(d) : undefined} />)}</tbody></DocTable>}
      {(files || edit) && <FileForm sec={sec} files={files ?? undefined} doc={edit ?? undefined} onFail={toast} onClose={() => { setFiles(null); setEdit(null); reload() }} />}
      {view && <Viewer sec={sec} doc={view} onClose={() => setView(null)} onDownload={() => void download(view)} />}
      {box === 'people' && <People sec={sec} onFail={toast} onClose={() => setBox(null)} />}
      {box === 'log' && <Logs sec={sec} onClose={() => setBox(null)} />}
      {box === 'pass' && <Modal title="비밀번호 바꾸기" onClose={() => setBox(null)}><PassForm sec={sec} onDone={() => { setBox(null); shut() }} /></Modal>}
      {box === 'move' && <Move sec={sec} onFail={toast} onClose={() => { setBox(null); reload() }} />}
    </>
  )
}

/** 파일을 받아 이 화면 안에서만 여는 주소로 보인다. 닫으면 그 주소도 없앤다 */
function Viewer({ sec, doc, onClose, onDownload }: { sec: SecureApi; doc: SecureDoc; onClose: () => void; onDownload: () => void }) {
  const made = useRef(''), d = useMemo(() => asDoc(doc), [doc])
  const load = useCallback(async () => { const b = await sec.file(doc.id, '보기'); URL.revokeObjectURL(made.current); return (made.current = URL.createObjectURL(b.type ? b : new Blob([b], { type: doc.mime }))) }, [sec, doc])
  useEffect(() => () => URL.revokeObjectURL(made.current), [])
  return <DocViewer doc={d} load={load} onClose={onClose} onDownload={onDownload} />
}

function FileForm({ sec, files, doc, onFail, onClose }: { sec: SecureApi; files?: File[]; doc?: SecureDoc; onFail: Fail; onClose: () => void }) {
  const { toast } = useApp()
  const one = files?.length === 1
  const [v, setV] = useState<SecureInput>(doc ? { title: doc.title, note: doc.note, company: doc.company } : { title: one ? plain(files![0].name) : '', note: '', company: '공통' }), [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    let done = 0
    try {
      if (doc) await sec.edit(doc.id, v)
      else for (const f of files!) { await sec.add(f, { ...v, title: (one ? v.title.trim() : '') || plain(f.name) }); done++ }
      toast(doc ? '고쳤습니다.' : `${done}개를 올렸습니다.`); onClose()
    } catch (e) { onFail(`${done ? `${done}개는 올렸습니다. ` : ''}${say(e, '저장하지 못했습니다.')}`, e); setBusy(false); if (done) onClose() }
  }
  return (
    <Modal title={doc ? '문서 고치기' : `보안 문서 ${files!.length}개 올리기`} onClose={onClose} actions={<button type="button" className="btn btn-blue" disabled={busy || (!!doc && !v.title.trim())} onClick={() => void go()}>{busy ? '저장 중' : doc ? '저장' : '올리기'}</button>}>
      <div className="company-form">
        {(doc || one) && <label className="field"><span>이름</span><input className="input" value={v.title} maxLength={120} onChange={e => setV({ ...v, title: e.target.value })} /></label>}
        <label className="field"><span>회사</span><select className="input" value={v.company} onChange={e => setV({ ...v, company: e.target.value as CompanyName })}>{COMPANIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span>메모</span><input className="input" value={v.note} maxLength={200} onChange={e => setV({ ...v, note: e.target.value })} /></label>
      </div>
    </Modal>
  )
}

function People({ sec, onFail, onClose }: { sec: SecureApi; onFail: Fail; onClose: () => void }) {
  const { profiles } = useApp()
  const [tick, setTick] = useState(0), on = useAsync<string[]>(() => sec.people(), [sec, tick], []), [busy, setBusy] = useState('')
  const flip = async (id: string, next: boolean) => { setBusy(id); try { await sec.allow(id, next) } catch (e) { onFail(say(e, '바꾸지 못했습니다.'), e) } finally { setBusy(''); setTick(t => t + 1) } }
  const team = profiles.filter(p => p.active && !p.is_agent)
  return (
    <Modal title="열람할 사람" onClose={onClose}>
      <p className="t-cap">켠 사람에게만 보안 문서 탭이 보이고, 비밀번호를 넣어야 열립니다. 끄면 그 뒤로는 아무것도 열리지 않고, 보던 화면도 1분 안에 닫힙니다.</p>
      <div className="sec-people">{team.map(p => { const boss = p.role === 'admin'; return (
        <label key={p.id}><span><b>{p.name}</b> {p.title}</span>{boss ? <i>늘 승인</i> : <input type="checkbox" className="nm-switch" checked={on.data.includes(p.id)} disabled={!!busy || on.loading && !on.data.length} aria-label={`${p.name} 열람 승인`} onChange={e => void flip(p.id, e.target.checked)} />}</label>) })}</div>
    </Modal>
  )
}

function Logs({ sec, onClose }: { sec: SecureApi; onClose: () => void }) {
  const { profileName } = useApp()
  const log = useAsync(() => sec.log(), [sec], []), [more, setMore] = useState<SecureLog[]>([]), [end, setEnd] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState('')
  useEffect(() => { setMore([]); setEnd(false) }, [log.data])
  const rows = [...log.data, ...more]
  const next = async () => { setBusy(true); setBad(''); try { const r = await sec.log(rows.at(-1)?.id); setMore(m => [...m, ...r]); setEnd(r.length < 200) } catch (e) { setBad(say(e, '더 불러오지 못했습니다.')) } finally { setBusy(false) } }
  return (
    <Modal title="열람 기록" onClose={onClose} wide>
      {log.error ? <Empty>{log.error}</Empty> : log.loading ? <Loading /> : <ul className="sec-log">{rows.map(l => <li key={l.id}><span>{dateTimeLabel(l.at)}</span><b>{profileName(l.user_id)}</b><span>{l.what}</span><span>{l.title}</span></li>)}</ul>}
      {log.data.length >= 200 && !end && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void next()}>{busy ? '불러오는 중' : '더 보기'}</button>}
      {bad && <p role="alert" className="t-red">{bad}</p>}
    </Modal>
  )
}

/** '관리자만 보기'로 둔 회사 자료를 보안 문서로. 새 자리에 다 올린 것을 확인한 뒤에만 회사 자료에서 지운다 */
function Move({ sec, onFail, onClose }: { sec: SecureApi; onFail: Fail; onClose: () => void }) {
  const { api, bump, toast } = useApp()
  const docs = useAsync<CompanyDoc[]>(() => api.listCompanyDocs(), [api], [])
  const [on, setOn] = useState<string[]>([]), [busy, setBusy] = useState('')
  const list = docs.data.filter(d => d.admin_only)
  const go = async () => {
    if (!window.confirm(`${on.length}개를 보안 문서로 옮길까요? 회사 자료에서는 사라집니다.`)) return
    let n = 0
    try {
      for (const d of list.filter(x => on.includes(x.id))) {
        setBusy(`${n + 1} / ${on.length} 옮기는 중`)
        if (d.note.length > 200) throw new Error(`'${d.title}' 의 메모가 200자를 넘습니다. 줄인 뒤 옮겨 주세요.`)
        const b = await api.companyDocBlob(d)
        if (b.size !== d.file_size && d.file_size > 0) throw new Error(`'${d.title}' 파일을 다 받지 못했습니다.`)
        await sec.add(new File([b], d.file_name, { type: d.mime || b.type }), { title: d.title.slice(0, 120), note: d.note, company: d.company })
        n++; await api.dropCompanyDoc(d)
      }
      toast(`${n}개를 옮겼습니다.`)
    } catch (e) { onFail(`${n}개를 옮기고 멈췄습니다. ${say(e, '다시 해 주세요.')}`, e) }
    bump(); onClose()
  }
  return (
    <Modal title="회사 자료에서 옮기기" onClose={busy ? () => undefined : onClose} actions={<button type="button" className="btn btn-blue" disabled={!on.length || !!busy} onClick={() => void go()}>{busy || `${on.length}개 옮기기`}</button>}>
      <p className="t-cap">‘관리자만 보기’로 둔 자료만 옮길 수 있습니다. 팀원에게 보이는 자료는 이미 드라이브에도 있어 여기에 나오지 않습니다.</p>
      {docs.loading ? <Loading /> : !list.length ? <Empty>옮길 자료가 없습니다.</Empty> : <div className="sec-people">
        {list.length > 1 && <label><b>모두 고르기</b><input type="checkbox" checked={on.length === list.length} disabled={!!busy} onChange={e => setOn(e.target.checked ? list.map(d => d.id) : [])} /></label>}
        {list.map(d => <label key={d.id}><span>{d.title}</span><input type="checkbox" checked={on.includes(d.id)} disabled={!!busy} onChange={e => setOn(p => (e.target.checked ? [...p, d.id] : p.filter(x => x !== d.id)))} /></label>)}</div>}
    </Modal>
  )
}

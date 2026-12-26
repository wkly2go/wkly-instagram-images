// 문서 편집 창 — 엑셀 · 워드 · 파워포인트 · 한글을 인트라넷 안에서 열고 고친다 (여는 곳 lib/office.ts · 저장 규칙 lib/officeDrive.ts)
// 편집기는 다른 주소의 iframe 이라 이 화면의 로그인 정보를 볼 수 없다. 문서는 이 브라우저 안에서만 다루고 편집기 서버로 보내지 않는다
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, ExternalLink, Pencil, Save, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { serverDriveToken } from '../lib/gdrive'
import { closeOffice, officeKind, OFFICE_URL, setOfficeLeave, type OfficeDoc, type OfficeKind, type OfficeSaved } from '../lib/office'
import { docUrl, driveBytes, driveDoc, editsOf, saveEdited, type DriveDoc } from '../lib/officeDrive'
import { DrivePreview, saveBlob } from './DrivePreview'
import { openPopup } from './WebSearch'
import { Button } from './ui'
import './OfficeWindow.css'

const MAX = 60 * 1024 * 1024
const phone = () => window.innerWidth < 700
type State = { at: 'load'; say: string } | { at: 'edit' } | { at: 'view'; url: string } | { at: 'google'; url: string } | { at: 'fail'; say: string }
type Answer = { file?: File; message?: string }

export default function OfficeWindow({ doc }: { doc: OfficeDoc }) {
  const { api, toast } = useApp()
  const [state, setState] = useState<State>({ at: 'load', say: '문서를 받는 중입니다.' })
  const [name, setName] = useState(doc.name || '문서')
  const [kind, setKind] = useState<OfficeKind | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(!phone())
  const [later, setLater] = useState<DriveDoc | null>(null)
  const from = useRef<DriveDoc | null>(null), frame = useRef<HTMLIFrameElement>(null), box = useRef<HTMLDivElement>(null)
  const last = useRef<OfficeSaved | null>(null)
  const original = useRef<Blob | null>(null)
  const wait = useRef(new Map<string, { ok: (a: Answer) => void; no: (e: Error) => void }>())
  const ready = useRef<{ p: Promise<void>; go: () => void }>()
  if (!ready.current) { let go = () => {}; const p = new Promise<void>(r => { go = r }); ready.current = { p, go } }
  const canSave = useRef(false)
  const opened = useRef(false), saving = useRef(false), dirtyNow = useRef(false), alive = useRef(true)
  const mark = (v: boolean) => { dirtyNow.current = v; setDirty(v) }

  const ask = useCallback((type: string, payload: object = {}, ms = 60_000) => new Promise<Answer>((ok, no) => {
    const id = crypto.randomUUID()
    const t = window.setTimeout(() => { wait.current.delete(id); no(new Error('편집기가 답하지 않습니다. 잠시 뒤 다시 눌러 주세요.')) }, ms)
    const end = <T,>(f: (v: T) => void) => (v: T) => { window.clearTimeout(t); f(v) }
    wait.current.set(id, { ok: end(ok), no: end(no) })
    frame.current?.contentWindow?.postMessage({ id, type, payload }, OFFICE_URL!)
  }), [])

  const token = useCallback(async () => {
    const t = await serverDriveToken(() => api.driveAccessToken()).catch(() => null)
    if (!t) throw new Error('회사 구글 드라이브 연결을 확인하지 못했습니다.')
    return t
  }, [api])

  const keep = useCallback(async (file: File) => {
    if (doc.local) { original.current = file; if (alive.current) setName(file.name); saveBlob({ blob: file, name: file.name }); toast('이 자료는 드라이브에 두지 않아 내 기기에 내려받았습니다.'); return }
    const fromId = from.current?.id ?? doc.driveId ?? null
    const { doc: made, how } = await saveEdited(await token(), file, kind ?? officeKind(name) ?? 'word', from.current?.name ?? name, from.current)
    from.current = made; original.current = file
    if (alive.current) { setName(made.name); setLater(null) }
    const saved = { fromId, id: made.id, name: made.name, url: docUrl(made), file: new File([file], made.name, { type: file.type }) }
    if (alive.current) last.current = saved
    else doc.onDone?.(saved) // 저장하는 사이에 창이 닫혔으면 바로 넘김
    toast(how === 'same' ? '저장했습니다.' : how === 'apart' ? `다른 사람이 먼저 고쳐서 새 파일로 저장했습니다: ${made.name}` : `원본은 그대로 두고 새 파일로 저장했습니다: ${made.name}`)
  }, [doc, kind, name, token, toast])

  /** 편집기가 준 파일을 저장. 저장하는 사이에 더 고쳤으면 '저장 안 됨'으로 남는다 */
  const store = useCallback(async (get: () => Promise<Answer>) => {
    if (saving.current) return false
    saving.current = true; setBusy(true)
    try {
      const a = await get()
      if (!a.file?.size) throw new Error('편집기에서 파일을 받지 못했습니다.')
      mark(false)
      try { await keep(a.file) } catch (e) { mark(true); throw e }
      return true
    } catch (e) { toast(e instanceof Error ? e.message : '저장하지 못했습니다. 다시 눌러 주세요.'); return false } finally { saving.current = false; if (alive.current) setBusy(false) }
  }, [keep, toast])
  const save = useCallback(() => store(() => ask('document:save', {}, 200_000)), [store, ask])
  const storeRef = useRef(store); storeRef.current = store

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== new URL(OFFICE_URL!).origin || e.source !== frame.current?.contentWindow) return
      const { id, type, payload } = (e.data ?? {}) as { id?: string; type?: string; payload?: Answer & { userInitiated?: boolean } }
      if (type === 'document:ready') ready.current!.go()
      if (type === 'document:revision' || type === 'document:modified') { if (opened.current) mark(true) }
      const w = id ? wait.current.get(id) : undefined
      if (w && id && /^document:(opened|saved|error|readonly-changed|state)$/.test(type ?? '')) {
        wait.current.delete(id)
        return type === 'document:error' ? w.no(new Error('편집기가 이 문서를 처리하지 못했습니다.')) : w.ok(payload ?? {})
      }
      // 편집기 안에서 Ctrl+S
      if (type === 'document:saved' && payload?.userInitiated && payload.file) { const file = payload.file; void storeRef.current(async () => ({ file })) }
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])

  useEffect(() => {
    alive.current = true
    let on = true
    void (async () => {
      let blob: Blob, called = doc.name, mime = ''
      if (doc.driveId) {
        const t = await token(), d = await driveDoc(t, doc.driveId)
        called = d.name; mime = d.mimeType
        if (!on) return
        setName(called)
        if (/^application\/vnd\.google-apps\./.test(mime)) return setState({ at: 'google', url: docUrl(d) })
        if (!officeKind(called, mime)) return setState({ at: 'view', url: `https://drive.google.com/file/d/${d.id}/view` })
        if (Number(d.size ?? 0) > MAX) throw new Error('파일이 60MB를 넘어 여기서 열 수 없습니다. 내려받아 열어 주세요.')
        from.current = d
        blob = await driveBytes(t, d.id)
        void editsOf(t, d).then(l => { const n = l.find(x => x.id !== d.id && (x.modifiedTime ?? '') > (d.modifiedTime ?? '')); if (on && n) setLater(n) }).catch(() => undefined)
      } else blob = await doc.file!()
      if (!on) return
      if (blob.size > MAX) throw new Error('파일이 60MB를 넘어 여기서 열 수 없습니다. 내려받아 열어 주세요.')
      original.current = blob
      const k = officeKind(called, mime || blob.type)
      if (!k) throw new Error('이 형식은 편집 창에서 열 수 없습니다.')
      setKind(k)
      let file = new File([blob], called)
      if (k === 'hwp') file = await (await import('../lib/hwpDocx')).hwpToDocx(blob, called)
      if (!on) return
      setState({ at: 'load', say: '편집기를 여는 중입니다. 처음 한 번은 10초쯤 걸립니다.' })
      await Promise.race([ready.current!.p, new Promise((_, no) => window.setTimeout(() => no(new Error('편집기에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.')), 60_000))])
      if (!on) return
      await ask('document:open-buffer', { fileName: file.name, buffer: await file.arrayBuffer(), readonly: phone() }, 120_000)
      if (!on) return
      opened.current = true
      setState({ at: 'edit' })
    })().catch(e => { if (on) setState({ at: 'fail', say: e instanceof Error ? e.message : '문서를 열지 못했습니다.' }) })
    return () => { on = false; alive.current = false; if (last.current) doc.onDone?.(last.current); last.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const leave = useCallback(() => saving.current ? window.confirm('아직 저장하는 중입니다. 지금 닫으면 저장되지 않을 수 있습니다. 닫을까요?') : !dirtyNow.current || window.confirm('저장하지 않은 내용이 있습니다. 저장하지 않고 닫을까요?'), [])
  const close = useCallback(() => { if (leave()) closeOffice() }, [leave])
  useEffect(() => {
    setOfficeLeave(leave)
    const stay = (e: BeforeUnloadEvent) => { if (dirtyNow.current || saving.current) e.preventDefault() }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (canSave.current) void save() }
    }
    const back = document.activeElement as HTMLElement | null
    box.current?.focus()
    window.addEventListener('beforeunload', stay); window.addEventListener('keydown', key, true)
    return () => { setOfficeLeave(null); window.removeEventListener('beforeunload', stay); window.removeEventListener('keydown', key, true); back?.focus?.() }
  }, [leave, close, save])

  canSave.current = state.at === 'edit' && editing
  const startEdit = () => void ask('document:set-readonly', { readonly: false }).then(() => setEditing(true)).catch(e => toast(e.message))
  const download = async () => {
    try {
      if (dirtyNow.current && state.at === 'edit') { const a = await ask('document:save', {}, 200_000); if (a.file) return saveBlob({ blob: a.file, name: a.file.name }) }
      if (original.current) saveBlob({ blob: original.current, name })
    } catch (e) { toast(e instanceof Error ? e.message : '내려받지 못했습니다.') }
  }
  const google = state.at === 'google' || state.at === 'view' ? state.url : from.current ? docUrl(from.current) : doc.url && doc.driveId ? doc.url : null
  const edit = state.at === 'edit'
  return createPortal(
    <div className="scrim ofw-scrim">
      <div className="ofw" ref={box} role="dialog" aria-modal="true" aria-label={`${name} 편집`} tabIndex={-1}>
        <header className="ofw-head">
          <b title={name}>{name}</b>
          <span className="ofw-state" role="status">{busy ? '저장하는 중' : edit ? dirty ? '저장 안 됨' : editing ? '' : '보기' : ''}</span>
          {edit && !editing && <Button size="sm" kind="outline" onClick={startEdit}><Pencil size={14} /> 고치기</Button>}
          {/* 편집기가 고친 것을 못 알릴 때가 있어(열자마자 친 글자) 저장은 늘 누를 수 있게 둔다 */}
          {edit && editing && <Button size="sm" kind="blue" disabled={busy} onClick={() => void save()}><Save size={14} /> 저장</Button>}
          {original.current && <button type="button" className="icon-btn" onClick={() => void download()} aria-label="내려받기" title="내려받기"><Download size={16} /></button>}
          {google && !doc.local && <button type="button" className="icon-btn" onClick={() => openPopup(google)} aria-label="구글 드라이브에서 열기" title="구글 드라이브에서 열기"><ExternalLink size={16} /></button>}
          <button type="button" className="icon-btn" onClick={close} aria-label="닫기" title="닫기"><X size={18} /></button>
        </header>
        {edit && kind === 'hwp' && <p className="ofw-note">한글 파일은 글과 표만 옮겨 엽니다. 원본은 그대로 두고 워드 파일로 저장합니다.</p>}
        {edit && later && <p className="ofw-note">이 문서를 고친 새 파일이 있습니다: {later.name} <button type="button" className="link-btn" onClick={() => { if (leave()) { mark(false); later && reopen(later, doc) } }}>그 파일 열기</button></p>}
        <div className="ofw-body">
          {(state.at === 'load' || edit) && <iframe ref={frame} className={edit ? '' : 'ofw-wait'} title="문서 편집기" allow="clipboard-read; clipboard-write" src={`${OFFICE_URL}/editor?embed=1&locale=ko&embedOrigin=${encodeURIComponent(location.origin)}`} />}
          {state.at === 'load' && <p className="ofw-say" role="status">{state.say}</p>}
          {state.at === 'view' && <DrivePreview url={state.url} name={name} />}
          {state.at === 'google' && <div className="ofw-say"><p>구글 문서로 만든 파일입니다. 함께 고치던 내용이 갈라지지 않게 구글 편집기로 엽니다.</p><Button kind="blue" onClick={() => { openPopup(state.url); closeOffice() }}><ExternalLink size={14} /> 구글 편집기로 열기</Button></div>}
          {state.at === 'fail' && <div className="ofw-say"><p>{state.say}</p>{google && <Button kind="outline" onClick={() => openPopup(google)}><ExternalLink size={14} /> 구글 드라이브에서 열기</Button>}</div>}
        </div>
        <footer className="ofw-foot">
          <span>{doc.local ? '저장하면 내 기기에 내려받습니다.' : '원본은 바꾸지 않고, 고친 것은 드라이브에 ‘_수정’ 파일로 저장합니다.'}</span>
          <a href="https://github.com/wkly2go/wkly-instagram-images/blob/main/erp/docs/OFFICE_EDITOR.md" target="_blank" rel="noreferrer">편집기: Euro-Office (AGPL)</a>
        </footer>
      </div>
    </div>, document.body)
}
function reopen(d: DriveDoc, old: OfficeDoc) {
  closeOffice()
  void import('../lib/office').then(o => o.openOffice({ name: d.name, driveId: d.id, onDone: old.onDone }))
}

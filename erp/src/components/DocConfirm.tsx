// 견적서 · 제안서 · 계약서 대표 확인 화면 (2026-12-31 · 결재 상세에서 종류가 '제출 자료'일 때 본문)
//  - 휴대폰이 먼저: 파일의 모든 쪽이 화면 흐름 안에 바로 펼쳐지고(스크롤은 하나), '고칠 것 · 승인'은 아래에 늘 붙어 있음
//  - '승인'은 파일이 실제로 열린 뒤에만. 본 파일(드라이브 id + 고친 때)을 함께 보내고, 그 사이 바뀌었으면 다시 열어 보게 함 — 마지막 막음은 DB doc_confirm_decide
//  - 파일은 회사 계정 서버 열쇠로 이 브라우저에만 받음 (DrivePreview 와 같은 길 · 저장 안 함)
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, FileText, PencilLine } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { dateTimeLabel, manwon, shortDate } from '../lib/date'
import { fileKey, fileSettling, lookChange, shownAmount } from '../lib/docConfirm'
import { driveIdOf, retryServerToken, serverDriveToken } from '../lib/gdrive'
import { OFFICE_URL, officeKind, openOffice } from '../lib/office'
import { Link } from '../lib/router'
import type { Approval } from '../lib/types'
import { ApprovalThread } from './ApprovalThread'
import { DueTag } from './ApprovalParts'
import { saveBlob } from './DrivePreview'
import { Badge, Button, KindTag, StatusBadge } from './ui'
import { openLink } from './WebSearch'
import './DocConfirm.css'

const PdfPages = lazy(() => import('./PdfPages'))
const API = 'https://www.googleapis.com/drive/v3/files/'
const GOOGLE = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation|drawing)$/
type Meta = { mimeType: string; size?: string; name?: string; modifiedTime?: string }
type Shown =
  | { k: 'load' }
  | { k: 'pdf'; url: string; size: number }
  | { k: 'image'; url: string }
  | { k: 'text'; text: string }
  /** 화면 안에 못 펼치는 형식 — '문서 열기'를 누른 뒤에 승인 */
  | { k: 'open'; office: boolean; name: string; src: string }
  | { k: 'fail'; reason: string }

export default function DocConfirm({ a, onBack }: { a: Approval; onBack: () => void }) {
  const { api, me, profileName, toast, bump, version } = useApp()
  const { data: look, loading, error, reload } = useAsync(() => api.lookDocConfirm(a.id), [a.id, a.status, version], null)
  const auth = useCallback(async () => {
    const token = await serverDriveToken(() => api.driveAccessToken()).catch(() => null)
    if (!token) throw new Error('회사 구글 계정 연결을 확인하지 못했습니다.')
    return { Authorization: `Bearer ${token}` }
  }, [api])
  const metaOf = useCallback(async (id: string): Promise<Meta> => {
    const r = await fetch(`${API}${encodeURIComponent(id)}?fields=mimeType,size,name,modifiedTime&supportsAllDrives=true`, { headers: await auth() })
    if (!r.ok) throw new Error('파일 정보를 받지 못했습니다.')
    return (await r.json()) as Meta
  }, [auth])

  const doc = look?.doc ?? null
  const key = fileKey(look)
  const [round, setRound] = useState(0)
  /** 실제로 열린 파일의 이름표 — 지금 파일과 같을 때만 승인 */
  const [opened, setOpened] = useState<string | null>(null)
  const [modified, setModified] = useState<string | null>(null)
  const [page, setPage] = useState({ n: 1, total: 0 })
  const [moved, setMoved] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  /** 방금 처리한 때의 상태 — 새 상태를 받을 때까지 단추를 잠금 (두 번 눌림 막기) */
  const [sent, setSent] = useState<string | null>(null)
  const lock = useRef(false)
  const box = useRef<HTMLTextAreaElement>(null)
  // 휴대폰에서 목록을 내려 보다가 열어도 문서 머리부터 보이게
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if ((root.current?.getBoundingClientRect().top ?? 0) < 0) root.current?.scrollIntoView({ block: 'start' }) }, [])

  // 보고 있는 동안 파일이 바뀌면(5분 동기화) 다시 엶
  const last = useRef('')
  useEffect(() => {
    if (last.current && key && last.current !== key) setMoved(true)
    if (key) last.current = key
  }, [key])
  const reopen = () => {
    setOpened(null)
    setRound(n => n + 1)
    setMoved(true)
    reload()
  }
  // 드라이브에서 방금 고친 파일은 목록에 들어올 때까지 기다림 (지금 승인하면 곧 풀림)
  const settling = !!look && fileSettling(look.mark, modified)
  useEffect(() => {
    if (!settling) return
    const t = window.setInterval(reload, 20_000)
    return () => window.clearInterval(t)
  }, [settling, reload])

  const can = !!a.can_decide && (a.requested_by !== me.id || me.role === 'admin')
  const waiting = a.status === '대기'
  const ready = !!doc && !loading && opened === `${key}#${round}` && !settling
  const held = busy || sent === a.status

  const decide = async (ok: boolean) => {
    if (lock.current || held || !look?.doc || (ok ? !ready : !text.trim())) return
    lock.current = true
    setBusy(true)
    try {
      const id = look.doc.drive_id
      // 읽는 동안 드라이브에서 고쳤는지 한 번 더 (못 물어보면 DB 가 확인)
      if (ok && id && modified) {
        const now = await metaOf(id).catch(() => null)
        if (now?.modifiedTime && now.modifiedTime !== modified) throw new Error('파일이 바뀌었습니다.')
      }
      await api.decideDocConfirm(a.id, ok, ok ? null : text.trim(), { drive: id, mark: look.mark, amount: shownAmount(look.doc) })
      setSent(a.status)
      setFixing(false)
      setText('')
      toast(ok ? '승인했습니다. 이 파일이 확정되었습니다.' : '고칠 것을 보냈습니다. 올린 사람에게 할 일로 갑니다.')
      bump()
    } catch (e) {
      const m = friendlyError(e)
      if (/파일이 바뀌/.test(m)) {
        reopen()
        toast('파일이 바뀌어 다시 열었습니다. 다시 보고 눌러 주세요.')
      } else {
        if (/공급가가 바뀌/.test(m)) reload()
        toast(m)
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const cancel = async () => {
    if (lock.current || held) return
    lock.current = true
    setBusy(true)
    try {
      await api.cancelApproval(a.id)
      setSent(a.status)
      toast('요청을 취소했습니다.')
      bump()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const openFix = () => {
    setFixing(true)
    window.setTimeout(() => box.current?.focus(), 30)
  }

  const admin = me.role === 'admin'
  const amount = (r: { amount_supply: number | null; amount_read?: number | null }) =>
    r.amount_supply != null ? manwon(r.amount_supply) : r.amount_read != null ? `${manwon(r.amount_read)} (읽은 금액 · 확인 전)` : '확인 안 됨'
  const diff = look ? lookChange(look) : null
  const note = typeof a.payload?.note === 'string' ? a.payload.note.trim() : ''
  const canSend = can && (waiting || a.status === '승인')

  return (
    <div className="box dc" ref={root}>
      <div className="row wrap gap-6">
        <button type="button" className="icon-btn back-btn" onClick={onBack} aria-label="목록으로">
          <ArrowLeft size={18} />
        </button>
        <KindTag kind={a.kind} />
        {a.status === '반려' ? <Badge tone="yellow">고칠 것</Badge> : <StatusBadge status={a.status} />}
        <DueTag a={{ ...a, due: typeof a.payload?.due === 'string' ? a.payload.due : null }} />
      </div>
      <h3 className="t-title dc-title">{a.title}</h3>
      <dl className="dc-info">
        {look?.project && (
          <div>
            <dt>프로젝트</dt>
            <dd><Link to={`/projects?id=${look.project.id}`}>{[look.project.code, look.project.name].filter(Boolean).join(' · ')}</Link></dd>
          </div>
        )}
        <div>
          <dt>요청</dt>
          <dd>{profileName(a.requested_by)} · <span className="nowrap">{dateTimeLabel(a.created_at)}</span></dd>
        </div>
        {note && <div><dt>한마디</dt><dd className="pre">{note}</dd></div>}
        {admin && doc && doc.kind !== '제안서' && (
          <div>
            <dt>공급가</dt>
            <dd className="dc-money">
              <b className="nowrap">{amount(doc)}</b>
              {diff != null && <span className="nowrap">{diff ? `앞 차수보다 ${diff > 0 ? '+' : ''}${manwon(diff)}` : '앞 차수와 같음'}</span>}
            </dd>
          </div>
        )}
      </dl>
      {look?.last_comment && waiting && <div className="panel t-small"><b>지난번에 고칠 것</b><div className="pre">{look.last_comment}</div></div>}
      {a.status !== '대기' && a.status !== '취소' && (
        <div className="panel t-small">
          <b>{profileName(a.decided_by)} · {a.status === '승인' ? '확인함' : '고칠 것'}</b> <span className="t-cap">{a.decided_at && dateTimeLabel(a.decided_at)}</span>
          {a.decision_comment && <div className="pre">{a.decision_comment}</div>}
        </div>
      )}
      {look?.newer && <p className="dc-band" role="status">새 차수가 올라와 있습니다. 아래는 앞 차수입니다.</p>}
      {moved && waiting ? <p className="dc-band" role="status">파일이 바뀌어 다시 열었습니다. 다시 보고 눌러 주세요.</p>
        : look?.changed_since_request && waiting && <p className="dc-band" role="status">요청한 뒤 파일이 고쳐졌습니다. 지금 파일을 보여 드립니다.</p>}
      {settling && <p className="dc-band" role="status">드라이브에서 방금 고친 파일입니다. 5분 안에 반영되면 승인할 수 있습니다.</p>}

      {doc ? (
        <DocFile
          key={`${key}#${round}`}
          url={doc.url}
          driveId={doc.drive_id ?? driveIdOf(doc.url)}
          name={doc.file_name ?? doc.title}
          auth={auth}
          metaOf={metaOf}
          onMeta={m => setModified(m.modifiedTime ?? null)}
          onOpened={() => setOpened(`${key}#${round}`)}
          onPage={(n, total) => setPage({ n, total })}
          onRetry={reopenQuiet(setOpened, setRound, reload)}
        />
      ) : (
        <div className="dc-msg">
          {loading ? '문서를 찾는 중입니다.' : error ?? '문서가 지워졌거나 볼 수 없습니다.'}
          {!loading && <Button kind="outline" size="sm" onClick={reload}>다시 시도</Button>}
        </div>
      )}

      {!!look?.prev.length && (
        <div className="col gap-4">
          <span className="t-bodyb">앞 차수</span>
          {look.prev.map(p => (
            <button key={p.id} type="button" className="dc-prev" onClick={() => openLink(p.url)}>
              <FileText size={14} aria-hidden="true" />
              <span className="nowrap">{p.version || '차수 이름 없음'}</span>
              <span className="nowrap dc-sub">{shortDate(p.doc_date)} · {p.status}</span>
              {admin && doc?.kind !== '제안서' && <span className="nowrap dc-amt">{amount(p)}</span>}
            </button>
          ))}
        </div>
      )}
      <ApprovalThread a={a} />

      {(canSend || (waiting && a.requested_by === me.id)) && (
        <div className={`dc-bar${fixing ? ' writing' : ''}`}>
          {fixing ? (
            <>
              <textarea ref={box} className="textarea" rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} placeholder="무엇을 고칠지 적어 주세요" aria-label="고칠 것" />
              {page.total > 1 && (
                <Button kind="ghost" onClick={() => { setText(t => `${t}${t && !t.endsWith('\n') ? '\n' : ''}${page.n}쪽: `); box.current?.focus() }}>{page.n}쪽 넣기</Button>
              )}
              <span className="grow" />
              <Button kind="ghost" disabled={busy} onClick={() => setFixing(false)}>닫기</Button>
              <Button kind="primary" disabled={held || !text.trim()} onClick={() => void decide(false)}>{a.status === '승인' ? '확정 풀고 보내기' : '보내기'}</Button>
            </>
          ) : (
            <>
              <span className="t-cap grow">{page.total > 0 ? `${page.n} / ${page.total}쪽` : waiting && can && doc && !ready ? '파일을 열어 본 뒤 승인할 수 있습니다' : ''}</span>
              {waiting && a.requested_by === me.id && <Button kind="ghost" disabled={held} onClick={() => void cancel()}>요청 취소</Button>}
              {canSend && <Button kind="outline" disabled={held || !doc} onClick={openFix}><PencilLine size={14} /> 고칠 것</Button>}
              {can && waiting && <Button kind="primary" disabled={held || !ready} onClick={() => void decide(true)}><Check size={14} /> 승인</Button>}
            </>
          )}
        </div>
      )}
    </div>
  )
}

const reopenQuiet = (setOpened: (v: null) => void, setRound: (f: (n: number) => number) => void, reload: () => void) => () => { retryServerToken(); setOpened(null); setRound(n => n + 1); reload() }

/** 파일 한 부: PDF(구글 문서는 PDF 로)는 모든 쪽 · 사진 · 글은 그대로, 엑셀 · 워드 · 한글은 '문서 열기' */
function DocFile({ url, driveId, name, auth, metaOf, onMeta, onOpened, onPage, onRetry }: {
  url: string
  driveId: string | null
  name: string
  auth: () => Promise<Record<string, string>>
  metaOf: (id: string) => Promise<Meta>
  onMeta: (m: Meta) => void
  onOpened: () => void
  onPage: (n: number, total: number) => void
  onRetry: () => void
}) {
  const { toast } = useApp()
  const [shown, setShown] = useState<Shown>({ k: 'load' })
  const [saving, setSaving] = useState(false)
  const cb = useRef({ onMeta, onOpened, onPage })
  cb.current = { onMeta, onOpened, onPage }
  const get = async (src: string) => {
    const r = await fetch(src, { headers: await auth() })
    if (!r.ok) throw new Error('파일을 받지 못했습니다.')
    return r.blob()
  }
  useEffect(() => {
    let alive = true
    let made: string | null = null
    const put = (s: Shown) => { if (alive) setShown(s) }
    cb.current.onPage(1, 0)
    void (async () => {
      // 체험 모드의 보기 파일은 이 브라우저가 만든 주소
      if (url.startsWith('blob:')) return put({ k: 'pdf', url, size: 0 })
      if (!driveId) return put({ k: 'open', office: false, name, src: '' })
      const m = await metaOf(driveId)
      if (!alive) return
      cb.current.onMeta(m)
      const file = m.name ?? name
      const src = `${API}${encodeURIComponent(driveId)}?alt=media&supportsAllDrives=true`
      if (m.mimeType === 'application/pdf') return put({ k: 'pdf', url: src, size: Number(m.size ?? 0) })
      const google = GOOGLE.test(m.mimeType)
      const image = /^image\/(png|jpe?g|webp|gif)$/.test(m.mimeType)
      if (google || image) {
        const b = await get(google ? `${API}${encodeURIComponent(driveId)}/export?mimeType=application/pdf` : src)
        if (!alive) return
        made = URL.createObjectURL(google ? new Blob([b], { type: 'application/pdf' }) : b)
        return put(google ? { k: 'pdf', url: made, size: 0 } : { k: 'image', url: made })
      }
      if (m.mimeType.startsWith('text/')) {
        const t = (await (await get(src)).text()).slice(0, 500_000)
        put({ k: 'text', text: t })
        if (alive) cb.current.onOpened()
        return
      }
      put({ k: 'open', office: !!OFFICE_URL && !!officeKind(file, m.mimeType), name: file, src })
    })().catch(e => put({ k: 'fail', reason: e instanceof Error && !/fetch/i.test(e.message) ? e.message : '인터넷 연결을 확인해 주세요.' }))
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
    // 파일이 바뀌면 부르는 쪽이 key 를 바꿔 새로 그림
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const fail = (reason: string) => setShown({ k: 'fail', reason })
  const open = async () => {
    if (shown.k !== 'open' || saving) return
    if (!shown.src) { openLink(url); return onOpened() }
    if (shown.office && openOffice({ name: shown.name, driveId: driveId ?? undefined, url })) return onOpened()
    setSaving(true)
    try {
      saveBlob({ blob: await get(shown.src), name: shown.name })
      onOpened()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }
  const wait = <div className="dc-msg" role="status">파일을 불러오는 중입니다.</div>
  if (shown.k === 'load') return wait
  if (shown.k === 'pdf') return <Suspense fallback={wait}><PdfPages flow url={shown.url} size={shown.size} auth={url.startsWith('blob:') || !shown.url.startsWith(API) ? undefined : auth} onReady={onOpened} onPage={onPage} onFail={() => fail('파일을 끝까지 받지 못했습니다.')} /></Suspense>
  if (shown.k === 'image') return <img className="dc-img" src={shown.url} alt={name} onLoad={onOpened} onError={() => fail('사진을 열지 못했습니다.')} />
  if (shown.k === 'text') return <pre className="dc-text">{shown.text}</pre>
  return (
    <div className="dc-msg">
      <span>{shown.k === 'fail' ? `파일을 열지 못했습니다. ${shown.reason}` : `${shown.name} — 이 형식은 따로 열어서 봅니다.`}</span>
      {shown.k === 'fail' ? (
        <span className="row gap-6">
          <Button kind="outline" size="sm" onClick={onRetry}>다시 불러오기</Button>
          {/* 회사 계정 연결이 끊긴 날에도 확인이 막히지 않게 — 본인 계정으로 열어 본 뒤 승인 (바뀐 파일은 DB 가 거름) */}
          {/^https?:/.test(url) && <Button kind="outline" size="sm" onClick={() => { openLink(url); onOpened() }}>드라이브에서 열기</Button>}
        </span>
      )
        : <Button kind="outline" size="sm" disabled={saving} onClick={() => void open()}>{saving ? '받는 중입니다' : shown.src && !shown.office ? '내려받아 열기' : '문서 열기'}</Button>}
    </div>
  )
}

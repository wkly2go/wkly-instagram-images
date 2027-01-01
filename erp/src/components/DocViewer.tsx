// 회사 자료 보기 · 공유 (2026-12-27 대표 '인트라넷에서 볼수 있도록 만들어 보고 필요하면 공유하고 다운받게 하는 시스템')
//  - 보기: PDF 는 아래로 내려 보고(PdfPages) 사진은 그대로. 공유: 받는 분이 로그인 없이 여는 링크 — 기한이 있고 언제든 끌 수 있다
import { Suspense, lazy, useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Download, FileText, Link2, Pencil, Trash2, X } from 'lucide-react'
import type { DocMove } from './DocFolders'
import { useApp, useAsync } from '../lib/app'
import { copyText } from '../lib/board'
import { fileSize, type CompanyDoc } from '../lib/companyApi'
import { DOC_SHARE_DAYS, docShareLive, docSharePath, isImage, isPdf, isWeb, type DocShare } from '../lib/docShare'
import { webDeckPath } from '../lib/webDeck'
import { Chip, Modal } from './ui'
import { WebDeck } from './WebDeck'
import './DocViewer.css'

const PdfPages = lazy(() => import('./PdfPages'))
const PdfCover = lazy(() => import('./PdfCover'))
const day = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' })

function useDocUrl(doc: CompanyDoc, on = true, load?: () => Promise<string>) {
  const { api } = useApp()
  const [url, setUrl] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  useEffect(() => {
    if (!on) return
    let alive = true
    setUrl(null); setBad(false) // '파일 바꾸기' 뒤에는 옛 파일이 지워져 있으니 새 파일의 주소를 다시 받는다
    const from = load ? load() : api.companyDocUrl(doc)
    from.then(u => alive && setUrl(u), () => alive && setBad(true))
    return () => { alive = false }
  }, [api, doc.id, doc.file_path, on, load]) // eslint-disable-line react-hooks/exhaustive-deps
  return { url, bad }
}

export function DocViewer({ doc, load, onClose, onShare, onDownload }: { doc: CompanyDoc; /** 주소를 따로 받는 자료(보안 문서) */ load?: () => Promise<string>; onClose: () => void; onShare?: () => void; onDownload: () => void }) {
  const { url, bad } = useDocUrl(doc, true, load)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.scrim')) onClose() }
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = was; window.removeEventListener('keydown', key) }
  }, [onClose])
  return createPortal(
    <div className="docv" role="dialog" aria-modal="true" aria-label={`${doc.title} 보기`}>
      <header className="docv-bar">
        <b>{doc.title}</b>
        {onShare && <button type="button" className="btn btn-sm" onClick={onShare}><Link2 size={14} /> 공유</button>}
        <button type="button" className="btn btn-sm" onClick={onDownload}><Download size={14} /> 내려받기</button>
        <button type="button" className="icon-btn" aria-label="닫기" title="닫기 (Esc)" onClick={onClose}><X size={18} /></button>
      </header>
      {bad ? <div className="pdfp-msg"><b>자료를 열지 못했습니다.</b><span>잠시 뒤 다시 열어 주세요.</span></div>
        : !url ? <div className="pdfp-msg" role="status">자료를 불러오고 있습니다.</div>
        : isPdf(doc.file_name, doc.mime) ? <Suspense fallback={<div className="pdfp-msg" role="status">자료를 불러오고 있습니다.</div>}><PdfPages url={url} size={doc.file_size} onDownload={onDownload} /></Suspense>
        : isWeb(doc.file_name) ? <WebDeck url={url} title={doc.title} />
        : <div className="docv-img"><img src={url} alt={doc.title} /></div>}
    </div>, document.body)
}

/** 카드의 첫 장 그림. onView 가 없으면 그림만 (폴더 정리) */
export function DocCover({ doc, label, onView }: { doc: CompanyDoc; label?: string; onView?: () => void }) {
  const box = useRef<HTMLElement>(null)
  const [seen, setSeen] = useState(false)
  const web = isWeb(doc.file_name), pdf = isPdf(doc.file_name, doc.mime), ext = doc.file_name.split('.').pop()?.toUpperCase()
  const pic = web || pdf || isImage(doc.file_name, doc.mime)
  useEffect(() => {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect() } })
    if (box.current) io.observe(box.current)
    return () => io.disconnect()
  }, [])
  const { url } = useDocUrl(doc, seen && pic)
  const inside = !pic ? <span className="doc-card-ext"><FileText size={26} />{ext}</span>
    : url && (pdf ? <Suspense fallback={null}><PdfCover url={url} size={doc.file_size} /></Suspense> : <img src={web ? webDeckPath(url, 'cover.jpg') : url} alt="" draggable={false} />)
  return onView ? <button type="button" className="doc-card-cover" ref={box as RefObject<HTMLButtonElement>} title={doc.file_name} aria-label={label} onClick={onView}>{inside}</button>
    : <div className="doc-card-cover still" ref={box as RefObject<HTMLDivElement>} title={doc.file_name}>{inside}</div>
}

/** 자료 카드(모든 자료가 이 모양): 첫 장 그림 · 이름 · 보기 · 공유 · 내려받기. 화면에 들어올 때만 첫 장을 받는다. 그림이 없는 형식은 형식 이름 */
/** 목록의 표 — 열 자리는 자료실 모든 탭에서 같다 */
export function DocTable({ children, move }: { children: ReactNode; /** 폴더 옮기기 단추가 하나 더 있는 목록 */ move?: boolean }) {
  return (
    <div className={`doc-list${move ? ' mv' : ''}`}><table>
      <colgroup><col className="c-name" /><col className="c-cat" /><col className="c-type" /><col className="c-size" /><col className="c-co" /><col className="c-who" /><col className="c-day" /><col className="c-acts" /></colgroup>
      <thead><tr><th>이름</th><th>분류</th><th>형식</th><th className="dl-num">크기</th><th>회사</th><th>올린 사람</th><th className="dl-num">날짜</th><th aria-label="할 수 있는 일" /></tr></thead>
      {children}
    </table></div>
  )
}
export interface DocItemProps { doc: CompanyDoc; /** 내려받는 파일이 다르면(효과 버전의 PDF) 그것 */ down?: CompanyDoc; who: string; day: string; openLabel?: string; children?: ReactNode; onView: () => void; onShare?: () => void; onDownload: () => void; onEdit?: () => void; onRemove?: () => void; /** 폴더로 옮기기 (components/DocFolders.tsx) */ move?: DocMove }
/** 목록의 한 줄 (2027-01-01 대표 '카드형태와 목록형태로 볼수 있게') — 카드와 같은 정보 · 같은 단추. 좁은 칸에서는 분류 · 형식 · 회사 · 올린 사람이 이름 아래 한 줄로 내려감 */
export function DocRow({ doc, down, who, day, openLabel, children, onView, onShare, onDownload, onEdit, onRemove, move }: DocItemProps) {
  const type = isWeb(doc.file_name) ? '효과 버전' : doc.file_name.split('.').pop()?.toUpperCase(), cat = doc.category || doc.kind
  return (
    <tr {...(move?.row as HTMLAttributes<HTMLTableRowElement> | undefined)}>
      <td className="dl-name">
        {move?.naming ?? <div>{move?.grip}<button type="button" title={openLabel ?? '내려받기'} onClick={onView}>{doc.title}</button>{children}</div>}
        <span className="dl-meta">{[cat, type, fileSize(doc.file_size), doc.company, who, day].map((x, i) => <span key={i}>{x}</span>)}</span>
        {doc.note && <span className="dl-note" title={doc.note}>{doc.note}</span>}
      </td>
      <td className="dl-wide">{cat}</td>
      <td className="dl-wide">{type}</td>
      <td className="dl-wide dl-num">{fileSize((down ?? doc).file_size)}</td>
      <td className="dl-wide">{doc.company}</td>
      <td className="dl-wide">{who}</td>
      <td className="dl-wide dl-num">{day}</td>
      <td className="dl-acts"><div>
        {onShare && <button type="button" className="icon-btn" title="공유 링크" aria-label={`${doc.title} 공유`} onClick={onShare}><Link2 size={15} /></button>}
        <button type="button" className="icon-btn" title={down ? '내려받기 (PDF)' : '내려받기'} aria-label={`${doc.title} 내려받기`} onClick={onDownload}><Download size={15} /></button>
        {move?.pick}
        {onEdit && <button type="button" className="icon-btn" title={move ? '이름 바꾸기' : '이름 · 분류 고치기'} aria-label={`${doc.title} ${move ? '이름 바꾸기' : '고치기'}`} onClick={move?.onName ?? onEdit}><Pencil size={14} /></button>}
        {onRemove && <button type="button" className="icon-btn" title="지우기" aria-label={`${doc.title} 지우기`} onClick={onRemove}><Trash2 size={14} /></button>}
      </div></td>
    </tr>
  )
}

export function DocCard({ doc, down, who, day, openLabel, children, onView, onShare, onDownload, onEdit, onRemove, move }: DocItemProps) {
  const web = isWeb(doc.file_name), ext = doc.file_name.split('.').pop()?.toUpperCase()
  return (
    <article {...move?.row} className={`doc-card ${move?.row.className ?? ''}`}>
      <DocCover doc={doc} label={`${doc.title} ${openLabel ?? '내려받기'}`} onView={onView} />
      <div className="doc-card-body">
        {move?.naming ?? <b>{doc.title}</b>}
        <span>{doc.category || doc.kind} · {web ? '효과 버전' : ext} · {fileSize(doc.file_size)}{down && ` · 내려받기 PDF ${fileSize(down.file_size)}`}</span>
        <span>{doc.company} · {who} · {day}</span>
        {doc.note && <p>{doc.note}</p>}
        <div className="doc-card-foot">
          <span className="doc-card-tags">{children}</span>
          {move?.pick}
          {onEdit && <button type="button" className="icon-btn" title={move ? '이름 바꾸기' : '이름 · 분류 고치기'} aria-label={`${doc.title} ${move ? '이름 바꾸기' : '고치기'}`} onClick={move?.onName ?? onEdit}><Pencil size={14} /></button>}
          {onRemove && <button type="button" className="icon-btn" title="지우기" aria-label={`${doc.title} 지우기`} onClick={onRemove}><Trash2 size={14} /></button>}
        </div>
        <div className="doc-card-acts">
          {openLabel && <button type="button" className="btn btn-blue btn-sm" onClick={onView}>{openLabel}</button>}
          {onShare && <button type="button" className="btn btn-sm" onClick={onShare}><Link2 size={14} /> 공유</button>}
          <button type="button" className="btn btn-sm" onClick={onDownload}><Download size={14} /> 내려받기</button>
        </div>
      </div>
    </article>
  )
}

export function DocShareModal({ doc, pdf, over, onClose }: { doc: CompanyDoc; /** 내려받기가 짝 PDF 인가 */ pdf?: boolean; over: boolean; onClose: () => void }) {
  const { api, me, toast, profileName } = useApp()
  const [tick, setTick] = useState(0)
  const list = useAsync<DocShare[]>(() => api.listDocShares(doc.id), [api, doc.id, tick], [])
  const [days, setDays] = useState<number>(30)
  const [made, setMade] = useState<{ id: string; link: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const live = list.data.filter(s => docShareLive(s))
  const copy = async (link: string) => toast((await copyText(link)) ? '링크를 복사했습니다.' : '복사하지 못했습니다. 주소를 길게 눌러 복사해 주세요.')
  const make = async () => {
    setBusy(true)
    try {
      const r = await api.createDocShare(doc.id, days)
      const link = `${window.location.origin}${docSharePath(r.token)}`
      setMade({ id: r.share.id, link }); setTick(t => t + 1)
      await copy(link)
    } catch (e) { toast(e instanceof Error ? e.message : '링크를 만들지 못했습니다.') } finally { setBusy(false) }
  }
  const off = async (s: DocShare) => {
    try { await api.revokeDocShare(s.id); if (made?.id === s.id) setMade(null); setTick(t => t + 1); toast('링크를 껐습니다. 이제 열리지 않습니다.') }
    catch (e) { toast(e instanceof Error ? e.message : '링크를 끄지 못했습니다.') }
  }
  return createPortal(
    <div className="docv-over"><Modal title="공유 링크" over={over} onClose={onClose}
      actions={<button type="button" className="btn btn-blue" disabled={busy} onClick={() => void make()}>{busy ? '만드는 중' : '링크 만들기'}</button>}>
      <div className="doc-share">
        <p><b>{doc.title}</b><br />{isWeb(doc.file_name) ? `링크를 받은 분은 로그인 없이 움직이는 효과 버전을 보고, ${pdf ? 'PDF 로' : '그 파일을'} 내려받을 수 있습니다.` : '링크를 받은 분은 로그인 없이 이 자료를 보고 내려받을 수 있습니다.'}</p>
        <div className="doc-share-days"><span>열어 둘 기간</span>{DOC_SHARE_DAYS.map(d => <Chip key={d} active={days === d} onClick={() => setDays(d)}>{d}일</Chip>)}</div>
        {made && <div className="doc-share-new"><input className="input" readOnly aria-label="공유 주소" value={made.link} onFocus={e => e.target.select()} /><button type="button" className="btn" onClick={() => void copy(made.link)}>링크 복사</button>
          <small>주소는 지금만 보입니다. 잃어버리면 새로 만들어 주세요.</small></div>}
        {list.error ? <p>링크 목록을 불러오지 못했습니다.</p> : live.length > 0 && <ul className="doc-share-list" aria-label="열려 있는 링크">
          {live.map(s => <li key={s.id}><span><b>{day(s.expires_at)}까지</b><small>{s.created_by ? `${profileName(s.created_by)} · ` : ''}{day(s.created_at)} 만듦 · {s.views ? `${s.views}번 열림` : '아직 열지 않음'}</small></span>
            {(me.role === 'admin' || s.created_by === me.id) && <button type="button" className="btn btn-sm" onClick={() => void off(s)}>링크 끄기</button>}</li>)}
        </ul>}
      </div>
    </Modal></div>, document.body)
}

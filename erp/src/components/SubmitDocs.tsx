// 제출 · 계약 자료 (2026-12-17 대표 '최종 견적서와 계약서 디자인시안등 우리가 제출하고 계약하는 자료를 모아 두는 곳을 따로 만들어
//  그리고 구글드라이브와 연동시키는 화면을 맨 위로')
//  - 프로젝트 화면 맨 위 · 칸 다섯: 계약서 · 최종 견적서 · 입찰제안서 · 디자인 시안 · 기타 제출
//  - 올리면 프로젝트 드라이브 01.협의자료/04.계약서 · 02.발신/<YYYYMMDD> - <종류> 에 새 파일 (드라이브 연동 규칙)
//    · 드라이브에 직접 넣은 파일도 5분 동기화 뒤 같은 칸에 보임 (자리 · 이름으로 칸을 정함 — lib/submitDocs.ts)
//  - 계약서 · 최종 견적서는 예전 '계약서 · 견적서' 칸 기록(project_docs)에도 남김 → 발주 리스트 · 업체별 결제 발주처 줄 · 비서가 그대로 읽음
//  - 2026-12-31 올리면 차수까지: 계약서 · 최종 견적서 · 입찰제안서는 올리는 즉시 차수 한 줄(project_documents) · 파일에서 읽은 공급가는 사람이 '맞음'을 눌러야 금액이 됨
//    (매출 계약 금액에는 저절로 넣지 않음 · 지난 자료는 '지난 자료도 차수로 정리' 한 번)
//  - 2026-12-31 대표 확인: 문서마다 최신 차수에 '대표 확인 받기' → 결재 화면에서 파일을 보고 확인해야 '확정' (팀원은 확정을 고를 수 없음 · 막는 곳은 DB)
//  - 업체 견적서는 업체 줄(협력업체 관리)에서만 · 드라이브 파일은 고치거나 지우지 않음 (목록에서 빼기는 예전 기록만)
import { Suspense, lazy, useMemo, useRef, useState } from 'react'
import { useRouter } from '../lib/router'
import { FileText, FolderCheck, Upload, X } from 'lucide-react'
import { breakName } from '../lib/breakName'
import { useApp, useAsync } from '../lib/app'
import { friendlyError, type ProjectDoc } from '../lib/api'
import { uploadLarge } from '../lib/gdrive'
import { saveOrderList } from '../lib/orderListFile'
import { manwon } from '../lib/date'
import type { DocConfirm } from '../lib/docConfirm'
import { openCompose } from '../lib/mailCompose'
import { commaInput } from '../lib/moneyInput'
import { quoteTotalOfFile } from '../lib/quoteTotal'
import {
  SUBMIT_KINDS, canConfirm, confirmAsk, confirmView, confirmedQuoteTotal, docStatusChoices, kstDay, newVersionOf, projectDocKind, renameVersions, submitItems, unpricedQuotes, unversioned, vendorNamesOf, versionChange, versionExtras, versionGroups, versionKindOf, withoutVersioned,
  type DocVersion, type DocVersionStatus, type SubmitItem, type SubmitKind, type VersionGroup,
} from '../lib/submitDocs'
import type { DriveIndexFile, Project } from '../lib/types'
import { ask } from './Ask'
import { DocConfirmAsk, DueText } from './DocConfirmAsk'
import { Badge, SectionHead } from './ui'
import { openLink } from './WebSearch'
import './SubmitDocs.css'

const BidDue = lazy(() => import('./BidDue'))
const QuoteFollow = lazy(() => import('./QuoteFollow'))
const AfterContract = lazy(() => import('./AfterContract'))

/** 드라이브 안 자리 (프로젝트 폴더 › 01.협의자료 아래) */
const HINT: Record<SubmitKind, string> = {
  계약서: '04.계약서',
  '최종 견적서': '02.발신 › 날짜 - 최종 견적서',
  입찰제안서: '02.발신 › 날짜 - 입찰제안서',
  '디자인 시안': '02.발신 › 날짜 - 디자인 시안',
  '기타 제출': '02.발신 › 날짜 - 기타 제출',
}
const SHOW = 4
const NO_FOLDER = "이 프로젝트는 드라이브 폴더가 아직 없습니다. 위 '드라이브 찾기'로 폴더를 연결한 뒤 올려 주세요."

/** 긴 파일 이름은 빈칸 · _ · · 뒤에서만 줄을 바꿈 (날짜 · 연번 AR2612-01 · 확장자가 한 덩어리로 남게) */
const dayLabel = (at: string | null) => {
  if (!at) return ''
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const k = new Date(d.getTime() + 9 * 3600_000).toISOString()
  const thisYear = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 4)
  return k.slice(0, 4) === thisYear ? `${k.slice(5, 7)}.${k.slice(8, 10)}` : `${k.slice(2, 4)}.${k.slice(5, 7)}.${k.slice(8, 10)}`
}

/** 날짜 뒤에 파일 이름의 연번 · 차수 글 ('20261218_16' → '12.18_16' · '20261221 수정' → '12.21 · 수정') — 팀이 그 번호로 파일을 찾음 */
const versionDay = (r: DocVersion) => {
  const rest = (r.version ?? '').replace(/^20\d{6}/, '').trim()
  return `${dayLabel(r.doc_date)}${!rest || /^\d{1,2}차$/.test(rest) ? '' : rest.startsWith('_') ? rest : ` · ${rest}`}`
}

export function SubmitDocs({ project }: { project: Project }) {
  const { api, me, profiles, profileName, toast, version, bump } = useApp()
  const { navigate: nav } = useRouter()
  const [tick, setTick] = useState(0)
  const { data } = useAsync(
    async () => {
      const [files, docs, pays, lines, versions, finances, confirms] = await Promise.all([
        api.listDriveIndex(project.id).catch(() => [] as DriveIndexFile[]),
        api.listProjectDocs(project.id).catch(() => [] as ProjectDoc[]),
        api.listPayments({ projectId: project.id }).catch(() => []),
        api.listBudgetLines(project.id).catch(() => []),
        api.listProjectDocuments(project.id).catch(() => [] as DocVersion[]),
        api.listFinances().catch(() => []),
        api.listDocConfirms(project.id).catch(() => [] as DocConfirm[]),
      ])
      return { files, docs, vendors: vendorNamesOf(pays, lines), versions, confirms, contract: finances.find(f => f.project_id === project.id)?.contract_amount ?? null }
    },
    [api, project.id, version, tick],
    null as null | { files: DriveIndexFile[]; docs: ProjectDoc[]; vendors: string[]; versions: DocVersion[]; confirms: DocConfirm[]; contract: number | null },
  )
  // 차수 기록(project_documents)에 든 파일은 파일 목록에서 빼고 '차수 이력'으로만 보임 (2026-12-20)
  const versions = data?.versions ?? []
  const confirms = data?.confirms ?? []
  const { items, extras, history, loose } = useMemo(() => {
    const rows = data?.versions ?? []
    const all = submitItems(data?.files ?? [], data?.docs ?? [], data?.vendors ?? [])
    const groups: Partial<Record<SubmitKind, VersionGroup[]>> = { 계약서: versionGroups(rows, '계약서'), '최종 견적서': versionGroups(rows, '견적서'), 입찰제안서: versionGroups(rows, '제안서') }
    return { items: withoutVersioned(all, rows), extras: versionExtras(all, rows), history: groups, loose: unversioned({ id: project.id, code: project.code, old_code: project.old_code }, data?.files ?? [], rows) }
  }, [data, project.id, project.code, project.old_code])
  const verCount = (k: SubmitKind) => (history[k] ?? []).reduce((n, g) => n + 1 + g.older.length, 0)
  const total = SUBMIT_KINDS.reduce((n, k) => n + items[k].length + verCount(k), 0)
  const confirmed = confirmedQuoteTotal(versions)
  const unpriced = unpricedQuotes(versions)
  const [old, setOld] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false)
  /** 금액 적는 줄 · 이름 고치는 문서 · 지난 자료 정리 (몇 개째) */
  const [typing, setTyping] = useState<string | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [tidying, setTidying] = useState<number | null>(null)
  /** 확인을 요청하는 문서 · 방금 올린 줄 (그 줄의 단추를 눈에 띄게) */
  const [asking, setAsking] = useState<{ id: string; label: string } | null>(null)
  const [fresh, setFresh] = useState<string[]>([])
  const [up, setUp] = useState<{ kind: SubmitKind; ratio: number; n: number; of: number } | null>(null)
  const [drag, setDrag] = useState<SubmitKind | null>(null)
  const [more, setMore] = useState<Partial<Record<SubmitKind, boolean>>>({})
  const pick = useRef<HTMLInputElement>(null)
  const want = useRef<SubmitKind>('계약서')

  const upload = async (kind: SubmitKind, list: File[]) => {
    const files = list.slice(0, 10)
    if (!files.length || up) return
    if (!project.drive_url) return toast(NO_FOLDER)
    let done = 0
    let note = ''
    let where = ''
    try {
      const day = kstDay()
      for (const [i, file] of files.entries()) {
        setUp({ kind, ratio: 0, n: i + 1, of: files.length })
        const mime = file.type || 'application/octet-stream'
        const s = await api.submitDocStart(project.id, kind, { name: file.name, mime, size: file.size, day })
        if (!s) throw new Error(NO_FOLDER)
        where = s.path
        const g = await uploadLarge('', file, s.folder_id, async () => s.url, r => setUp({ kind, ratio: r, n: i + 1, of: files.length }))
        if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
        await api.submitDocDone(project.id, { file_id: g.id, folder_id: s.folder_id })
        const url = g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view`
        const dk = projectDocKind(kind)
        if (dk) {
          const docId = await api.addProjectDoc({ project_id: project.id, kind: dk, name: file.name, url })
          // 최종 견적서는 품목 줄을 읽어 발주 리스트로도 (예전 '견적서' 칸과 같음 · 2026-12-03)
          if (dk === '견적서') note += await saveOrderList(api, project.id, docId, file, null, toast)
        }
        // 차수 한 줄 (2026-12-31) — 공급가는 읽히면 '읽은 금액'으로만 · 못 적어도 올리기는 성공으로 둠
        const vk = versionKindOf(kind)
        if (vk) {
          const read = vk === '제안서' ? null : await quoteTotalOfFile(file).catch(() => null)
          await api.addProjectDocument(newVersionOf(project.id, vk, { name: file.name, drive_id: g.id, url, day: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}` }, '올림', read?.supply ?? null)).then(
            id => { if (id) setFresh(l => [...l, id]); if (read) note += ` 읽은 금액 ${manwon(read.supply)} 을(를) 확인해 주세요.` },
            () => { note += ' 차수에는 적지 못했습니다.' },
          )
        }
        done++
      }
      toast(`${kind} ${done}개를 드라이브 ${where.replace(/\//g, ' › ')} 에 저장했습니다.${note}`)
    } catch (e) {
      const msg = friendlyError(e)
      toast(done ? `${done}개는 저장했고 나머지는 못 올렸습니다 — ${msg}` : msg)
    } finally {
      setUp(null)
      setTick(t => t + 1)
      if (done) bump()
    }
  }
  const remove = async (it: SubmitItem) => {
    if (!it.doc || !window.confirm(`'${it.name}' 을(를) 목록에서 뺄까요? 드라이브의 파일은 그대로 남습니다.`)) return
    await api.removeProjectDoc(it.doc.id).catch(e => toast(friendlyError(e)))
    setTick(t => t + 1)
    bump()
  }

  // 상태 · 금액이 바뀌면 제출 마감 · 계약 뒤 준비 · 금액 대조도 다시 읽게
  const reread = () => {
    setTick(t => t + 1)
    bump()
  }
  const setStatus = async (r: DocVersion, status: DocVersionStatus) => {
    if (saving || status === r.status) return
    setSaving(true)
    try {
      await api.setProjectDocumentStatus(r.id, status)
      toast(`${r.version ? `${r.version} · ` : ''}${status}(으)로 바꿨습니다.`)
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setSaving(false)
      reread()
    }
  }
  /** 저장 한 번 (누르는 동안 막고, 끝나면 다시 읽음) */
  const save = async (work: () => Promise<unknown>, done: string) => {
    if (saving) return
    setSaving(true)
    try {
      await work()
      toast(done)
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setSaving(false)
      reread()
    }
  }
  const cancelAsk = async (c: DocConfirm) => {
    if (!(await ask('이 확인 요청을 취소할까요? 파일은 그대로 있습니다.'))) return
    await save(() => api.cancelApproval(c.id), '확인 요청을 취소했습니다.')
  }
  const saveAmount = (r: DocVersion, n: number) => {
    setTyping(null)
    void save(() => api.setProjectDocumentAmount(r.id, n), `공급가 ${manwon(n)} 으로 적었습니다.`)
  }
  const rename = (g: VersionGroup, title: string) => {
    setNaming(null)
    if (!title.trim() || title.trim() === g.title) return
    const n = renameVersions(versions, g, title)
    void save(() => api.renameProjectDocument(n.ids, n.title), `'${n.title}'(으)로 정리했습니다.`)
  }
  const tidyPast = async () => {
    if (tidying != null || !loose.length) return
    let done = 0
    let kept = 0
    try {
      for (const v of loose) {
        setTidying(done + kept + 1)
        if (await api.addProjectDocument(v)) done++
        else kept++
      }
      toast(`지난 자료 ${done}개를 차수로 정리했습니다. 드라이브 파일은 그대로입니다.${kept ? ` 다른 프로젝트에 적힌 ${kept}개는 그대로 두었습니다.` : ''}`)
    } catch (e) {
      toast(`${done ? `${done}개는 정리했고 나머지는 못 했습니다 — ` : ''}${friendlyError(e)}`)
    } finally {
      setTidying(null)
      setTick(t => t + 1)
    }
  }
  // 확정 견적 합계 → 매출 계약 금액 (사람이 누를 때만 · 부가세 별도)
  const applyContract = async () => {
    if (!(await ask(`확정된 견적 합계 ${manwon(confirmed)} 을(를) 매출 계약 금액(부가세 별도)으로 넣을까요?\n지금 값: ${data?.contract ? manwon(data.contract) : '없음'}`))) return
    setSaving(true)
    try {
      await api.saveFinance({ project_id: project.id, contract_amount: confirmed })
      toast('매출 계약 금액에 넣었습니다. 협력업체 관리의 발주처 줄 계약 · 목표 마진이 이 금액으로 계산됩니다.')
      bump()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setSaving(false)
      setTick(t => t + 1)
    }
  }
  /** 공급가 칸: 확인한 금액 / 읽은 금액 + '맞음' / 금액 확인 안 됨 (제안서는 금액이 없음) */
  const amount = (r: DocVersion) => {
    if (typing === r.id)
      return (
        <form
          className="sd-type"
          onSubmit={e => {
            e.preventDefault()
            const n = Number(String(new FormData(e.currentTarget).get('n') ?? '').replace(/\D/g, ''))
            if (n > 0) saveAmount(r, n)
            else setTyping(null)
          }}
        >
          <input name="n" inputMode="numeric" autoFocus defaultValue={manwon(r.amount_supply ?? r.amount_read)} onInput={commaInput} onKeyDown={e => e.key === 'Escape' && setTyping(null)} placeholder="공급가" aria-label={`${r.title} 공급가 (부가세 별도)`} />
          <button type="submit" className="btn btn-outline btn-sm">저장</button>
        </form>
      )
    if (r.amount_supply != null) return null
    if (r.kind === '제안서') return null
    return (
      <div className="sd-read">
        {r.amount_read != null ? (
          <>
            <span>읽은 금액 <b>{manwon(r.amount_read)}</b></span>
            <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={() => saveAmount(r, r.amount_read!)} title="파일에서 읽은 금액이 맞으면 이 차수의 공급가로 적습니다. 매출 계약 금액은 바뀌지 않습니다.">맞음</button>
          </>
        ) : (
          <span>금액 확인 안 됨</span>
        )}
        <button type="button" className="link-btn t-cap" onClick={() => setTyping(r.id)}>직접 적기</button>
      </div>
    )
  }
  // 확인해 줄 다른 관리자가 없는 대표 본인에게는 '확인 받기'가 필요 없음 (상태를 바로 고름)
  const canAsk = me.role !== 'admin' || profiles.some(p => p.role === 'admin' && p.active && !p.is_agent && p.id !== me.id)
  /** 대표 확인 한 줄: 마감 · 의견 · 다음에 누를 단추 (없으면 줄도 없음) */
  const confirmLine = (r: DocVersion, g: VersionGroup) => {
    const { state, req } = confirmView(r, confirms)
    const next = r === g.latest && data ? confirmAsk(g, confirms) : null
    const open = (c: DocConfirm) => canConfirm(me, c) && <button type="button" className="btn btn-primary btn-sm" onClick={() => nav(`/approvals?id=${c.id}`)}>확인하기</button>
    const button = next && canAsk && (
      <button type="button" className={`btn btn-sm ${fresh.includes(r.id) ? 'btn-primary' : 'btn-outline'}`} disabled={saving} onClick={() => setAsking({ id: r.id, label: `${g.nth[r.id]}차` })}>
        {next.again ? '다시 확인 받기' : '대표 확인 받기'}
      </button>
    )
    if (state === 'wait' && req)
      return (
        <div className="sd-cf">
          <span className="sd-cf-t">{req.due && <DueText due={req.due} />}{req.requested_by && req.requested_by !== me.id && <span>{profileName(req.requested_by)} 요청</span>}</span>
          {open(req)}
          {req.requested_by === me.id && <button type="button" className="link-btn t-cap" disabled={saving} onClick={() => void cancelAsk(req)}>요청 취소</button>}
        </div>
      )
    const waiting = next?.waiting
    const note = state === 'undone' && next && !waiting ? '확정한 뒤 바뀌어 확정이 풀렸습니다' : null
    if (state !== 'fix' && !button && !waiting && !note) return null
    return (
      <div className="sd-cf">
        {state === 'fix' && <span className="sd-cf-t"><Badge tone="yellow">고칠 것</Badge>{req?.comment && <span className="sd-note" title={req.comment}>{req.comment}</span>}</span>}
        {note && <span className="sd-cf-t">{note}</span>}
        {waiting && <span className="sd-cf-t"><span>{g.nth[waiting.doc.id]}차가 확인 대기 중</span></span>}
        {waiting && open(waiting.req)}
        {button}
      </div>
    )
  }
  const statusCell = (r: DocVersion, g: VersionGroup) => {
    const { state, on } = confirmView(r, confirms)
    const done = on ? `확정 ${dayLabel(on)}` : '확정'
    if (state === 'wait') return <Badge tone="yellow">확인 대기</Badge>
    if (state === 'done' && me.role !== 'admin') return <span className="sd-ok"><Badge tone="acid">확정</Badge>{on && dayLabel(on)}</span>
    return (
      <select className="sd-vst" value={r.status} disabled={saving} onChange={e => void setStatus(r, e.target.value as DocVersionStatus)} aria-label={`${r.title} ${g.nth[r.id]}차 상태`}>
        {docStatusChoices(me.role === 'admin').map(st => (
          <option key={st} value={st}>
            {st === '확정' && state === 'done' ? done : st}
          </option>
        ))}
      </select>
    )
  }
  const verRow = (r: DocVersion, g: VersionGroup) => {
    const latest = r === g.latest
    // 앞 차수와 달라진 금액은 관리자에게만 (2026-12-31)
    const diff = latest && me.role === 'admin' ? versionChange(g) : null
    return (
      <div key={r.id} className={`sd-vr${latest ? ' latest' : ''}${r.status === '폐기' ? ' off' : ''}`}>
        <span className="sd-vn">
          <button type="button" className="link-btn sd-vname" onClick={() => openLink(r.url)} title={`${r.file_name ?? r.title}${r.version ? ` · ${r.version}` : ''} 열기`}>
            {g.nth[r.id]}차
          </button>
          {(extras[r.id] ?? []).map(x => (
            <button key={x.ext} type="button" className="link-btn t-cap" onClick={() => openLink(x.url)} title={`${x.name} 열기`}>
              {x.ext}
            </button>
          ))}
          <span className="sd-vday">{versionDay(r)}</span>
          {latest && r.drive_id && r.status !== '폐기' && (
            <button type="button" className="link-btn t-cap sd-mail" onClick={() => openCompose({ projectId: project.id, files: [{ src: 'drive', id: r.drive_id!, name: r.file_name ?? r.title }], start: r.kind })} title="이 파일을 붙인 메일을 씁니다. 보내기 전에 한 번 더 확인합니다.">메일로 보내기</button>
          )}
        </span>
        {r.amount_supply != null && typing !== r.id ? (
          // 확정된 금액은 관리자만 고침
          r.source && (r.status !== '확정' || me.role === 'admin') ? (
            <button type="button" className="link-btn sd-vamt" onClick={() => setTyping(r.id)} title="공급가 고치기">{manwon(r.amount_supply)}</button>
          ) : (
            <b className="sd-vamt">{manwon(r.amount_supply)}</b>
          )
        ) : (
          <span />
        )}
        {statusCell(r, g)}
        {amount(r)}
        {(diff != null || r.note) && <span className="sd-vmeta">
          {diff != null && <span className="sd-diff">{diff ? <>앞 차수보다 <b>{diff > 0 ? '+' : ''}{manwon(diff)}</b></> : '앞 차수와 금액 같음'}</span>}
          {r.note && <span className="sd-note">{r.note}</span>}
        </span>}
        {confirmLine(r, g)}
      </div>
    )
  }
  const asked = asking && versions.find(r => r.id === asking.id)

  return (
    <section className="sdocs" aria-label="제출 · 계약 자료">
      <SectionHead title="제출 · 계약 자료" count={total ? String(total) : undefined} right={<span className="t-cap">구글 드라이브 › 01.협의자료 와 늘 연동 · 직접 넣은 파일도 5분 안에</span>} />
      <Suspense fallback={null}><BidDue project={project} onChanged={reread} /></Suspense>
      <Suspense fallback={null}><QuoteFollow key={project.id} project={project} onChanged={reread} /></Suspense>
      {loose.length > 0 && (
        <div className="sd-tidy">
          <span>차수로 정리하지 않은 지난 견적서 · 계약서 · 제안서 <b>{loose.length}</b>개</span>
          <button type="button" className="btn btn-outline btn-sm" disabled={tidying != null} onClick={() => void tidyPast()} title="드라이브에 있는 파일을 읽어 차수 이력에 적습니다. 파일은 옮기거나 고치지 않습니다.">
            <FolderCheck size={12} /> {tidying != null ? `${tidying}/${loose.length} 정리 중` : '지난 자료도 차수로 정리'}
          </button>
        </div>
      )}
      <div className="sd-grid">
        {SUBMIT_KINDS.map(kind => {
          const list = items[kind]
          const groups = history[kind] ?? []
          const open = !!more[kind]
          const shown = open ? list : list.slice(0, SHOW)
          return (
            <div
              key={kind}
              className={`sd-box${versionKindOf(kind) ? '' : ' wide'}${drag === kind ? ' drag' : ''}`}
              onDragOver={e => {
                e.preventDefault()
                setDrag(kind)
              }}
              onDragLeave={() => setDrag(null)}
              onDrop={e => {
                e.preventDefault()
                setDrag(null)
                void upload(kind, [...e.dataTransfer.files])
              }}
            >
              <div className="sd-head">
                <b>{kind}</b>
                <span className="sd-n">{list.length + verCount(kind)}</span>
                <span className="grow" />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={!!up}
                  onClick={() => {
                    want.current = kind
                    pick.current?.click()
                  }}
                  title={`${kind} 올리기 — 드라이브 01.협의자료 › ${HINT[kind]} 에 저장 (끌어다 놓아도 됩니다)`}
                >
                  <Upload size={12} /> {up?.kind === kind ? `${up.of > 1 ? `${up.n}/${up.of} · ` : ''}${Math.round(up.ratio * 100)}%` : '올리기'}
                </button>
              </div>
              <div className="sd-where">드라이브 › {HINT[kind]}</div>
              {/* 차수 이력 (2026-12-20): 같은 제목의 견적 · 계약을 차수 · 상태 · 공급가로 — 최신 차수가 위, 이전 차수는 접어 둠 */}
              {groups.length > 0 && (
                <div className="sd-ver">
                  <div className="sd-ver-h">
                    <b>차수 이력</b>
                    {kind !== '입찰제안서' && <span className="t-cap">금액은 부가세 별도</span>}
                  </div>
                  {groups.map(g => {
                    const key = g.latest.id
                    const showOld = !!old[key]
                    return (
                      <div key={key} className="sd-vg">
                        {naming === key ? (
                          <form
                            className="sd-rename"
                            onSubmit={e => {
                              e.preventDefault()
                              rename(g, String(new FormData(e.currentTarget).get('title') ?? ''))
                            }}
                          >
                            <input name="title" autoFocus maxLength={200} defaultValue={g.title} onKeyDown={e => e.key === 'Escape' && setNaming(null)} aria-label="문서 이름" />
                            <button type="submit" className="btn btn-outline btn-sm">저장</button>
                            <button type="button" className="link-btn t-cap" onClick={() => setNaming(null)}>취소</button>
                            {groups.length > 1 && (
                              <select value="" onChange={e => rename(g, e.target.value)} aria-label="다른 문서에 합치기">
                                <option value="">다른 문서에 합치기</option>
                                {groups.filter(x => x !== g).map(x => <option key={x.latest.id} value={x.title}>{x.title}</option>)}
                              </select>
                            )}
                          </form>
                        ) : (
                          <div className="sd-vt">
                            <span>{breakName(g.title)}</span>
                            <button type="button" className="link-btn t-cap" onClick={() => setNaming(key)} title="문서 이름을 고치거나, 따로 나뉜 문서를 한 문서로 합칩니다">이름 고치기</button>
                          </div>
                        )}
                        {verRow(g.latest, g)}
                        {showOld && g.older.map(r => verRow(r, g))}
                        {g.older.length > 0 && (
                          <button type="button" className="link-btn t-cap sd-more" onClick={() => setOld(o => ({ ...o, [key]: !showOld }))}>
                            {showOld ? '이전 차수 접기' : `이전 차수 ${g.older.length}개 보기`}
                          </button>
                        )}
                      </div>
                    )
                  })}
                  {kind === '최종 견적서' && (unpriced > 0 || (confirmed > 0 && confirmed !== (data?.contract ?? 0))) && (
                    <div className="sd-vsum">
                      {unpriced > 0 && <span className="sd-vwait">금액 확인 안 된 확정 견적 <b>{unpriced}</b>개</span>}
                      <span>확정 견적 합계 <b>{confirmed ? manwon(confirmed) : '확인 안 됨'}</b></span>
                      <span>매출 계약 <b>{data?.contract ? manwon(data.contract) : '없음'}</b></span>
                      <button type="button" className="btn btn-outline btn-sm" disabled={saving || unpriced > 0} onClick={() => void applyContract()} title={unpriced ? '확정한 견적의 금액을 모두 확인하면 넣을 수 있습니다' : '확정된 견적 합계를 매출 계약 금액(부가세 별도)으로 넣습니다'}>
                        매출 계약에 넣기
                      </button>
                    </div>
                  )}
                </div>
              )}
              {shown.map(it => (
                <div key={it.key} className="sd-file">
                  <FileText size={13} aria-hidden="true" />
                  <button type="button" className="link-btn sd-name" onClick={() => openLink(it.url)} title={`${it.name} 열기`}>
                    {breakName(it.name)}
                  </button>
                  <span className="sd-meta">
                    {dayLabel(it.at)}
                    {it.where ? ` · ${it.where}` : ''}
                  </span>
                  {it.where === '수신방' && it.doc && (it.doc.created_by === me.id || me.role === 'admin') && (
                    <button type="button" className="sd-x" onClick={() => void remove(it)} title="목록에서 빼기 (드라이브 파일은 그대로)" aria-label={`${it.name} 목록에서 빼기`}>
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
              {!list.length && !groups.length && <span className="tx-sub sd-empty">{data ? '없음 · 끌어다 놓아도 됩니다' : '불러오는 중…'}</span>}
              {list.length > SHOW && (
                <button type="button" className="link-btn t-cap sd-more" onClick={() => setMore(m => ({ ...m, [kind]: !open }))}>
                  {open ? '접기' : `${list.length - SHOW}개 더 보기`}
                </button>
              )}
            </div>
          )
        })}
      </div>
      {versions.some(r => r.kind === '계약서' && r.status === '확정') && <Suspense fallback={null}><AfterContract project={project} contractConfirmed onChanged={reread} /></Suspense>}
      {asked && asking && (
        <DocConfirmAsk
          key={asked.id}
          doc={asked}
          label={asking.label}
          saving={saving}
          onAmount={() => saveAmount(asked, asked.amount_read!)}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null)
            reread()
          }}
        />
      )}
      <input
        ref={pick}
        type="file"
        hidden
        multiple
        onChange={e => {
          void upload(want.current, [...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </section>
  )
}

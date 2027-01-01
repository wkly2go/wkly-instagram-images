// 회사 자료실 /company (2026-11-29 대표 '프로그램 구독정보 와 회사 자료, 양식을 저장 페이지를 만들어')
//  - 회사 자료 · 양식(따로 둔 탭 · 2027-01-01 대표 '문서 양식들은 별도로 보관할거야'): 팀원 모두 보고 올림 ('관리자만 보기'로 올린 파일은 관리자에게만)
//  - 사업계획서는 회사 자료 안의 한 묶음(2027-01-01 대표 '사업계획서를 회사 양식에 포함시켜'). 예전 주소 ?tab=plans 도 여기를 연다. 팀별 계획이 있으면 관리자에게만 아래에 이어 보임(components/BusinessPlans.tsx)
//  - 사업계획서 폴더는 잠긴 폴더: 관리자는 그대로 열고, 팀원은 승인과 1회용 비밀번호로 쪽 그림만 봄(2027-01-02 · components/PlanFolder.tsx)
//  - 프로그램 구독: 관리자만 (요금 · 결제일 · 계정 · 비밀번호는 넣지 않음)
import { OFFICE_URL, officeKind, openOffice } from '../lib/office'
import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { FolderCheck, FolderUp, LayoutGrid, FolderPlus, List, Lock, Plus, RefreshCw, Upload } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { toDateKey, todayKey } from '../lib/date'
import { useRouter } from '../lib/router'
import { COMPANIES, CYCLES, SUB_GROUPS, DOC_CATEGORIES, DOC_KINDS, docsOfTab, groupsOfTab, tabOf, MAX_FILE, PLAN_CATEGORY, daysLeft, docsFilter, docsGrouped, defaultGroups, isPlan, looksLikePlan, driveWanted, fileSize, isAccountOnly, isBought, money, subGroup, subProblem, subTotal,
  type CompanyDoc, type DocGroupRow, type DocTab, type CompanyDocInput, type CompanyName, type CompanySub, type CompanySubInput, type DocKind, type SubGroup } from '../lib/companyApi'
import { docToDownload, docsShown, sameKindFile } from '../lib/companyPairs'
import { DocFolderHead, DocFolderNew, LOCK_SAY, useDocFolders } from '../components/DocFolders'
import { toSeal } from '../lib/planRules'
import { DocCard, DocRow, DocShareModal, DocTable, DocViewer, type DocItemProps } from '../components/DocViewer'
import { isImage, isPdf, isWeb } from '../lib/docShare'
import { SubMailLog, SubsSyncBar } from '../components/CompanySubsSync'
import { Chip, Empty, Loading, Modal, SectionHead } from '../components/ui'
import { SubCancel, SubGo } from '../components/CompanySubGo'
import './Company.css'

/** 카드 · 목록 가운데 고른 것은 이 기기에 남는다 (두 탭이 같은 모양) */
const VIEW_KEY = 'wkly-company-view'
const savedList = () => { try { return localStorage.getItem(VIEW_KEY) === 'list' } catch { return false } }
const canView = (d: CompanyDoc) => isPdf(d.file_name, d.mime) || isImage(d.file_name, d.mime) || isWeb(d.file_name)
const fileTitle = (name: string) => name.normalize('NFC').replace(/(\.web)?\.[^.]+$/i, '')
const BusinessPlans = lazy(() => import('../components/BusinessPlans'))
const PlanGate = lazy(() => import('../components/PlanFolder').then(m => ({ default: m.PlanGate })))
const PlanBoss = lazy(() => import('../components/PlanFolder').then(m => ({ default: m.PlanBoss })))
const DocArrange = lazy(() => import('../components/DocArrange'))
const PortfolioUpdate = lazy(() => import('../components/PortfolioUpdate'))
const NONE = '빈 폴더입니다. 자료를 여기로 끌어다 놓거나, 자료의 폴더 단추에서 이 폴더를 고르세요.'
const day = (s: string | null) => (s ? `${s.slice(5, 7)}/${s.slice(8, 10)}` : '–')
const BLANK_SUB: CompanySubInput = { name: '', company: '공통', plan: '', amount: 0, currency: 'KRW', cycle: '월', renew_on: null, account: '', pay_with: '', used_by: '', url: '', memo: '', active: true }

export default function CompanyPage() {
  const { me } = useApp()
  const admin = me.role === 'admin'
  const { query, navigate } = useRouter()
  const want = query.get('tab')
  const tab = want === 'forms' || (want === 'subs' && admin) ? want : 'docs'
  return (
    <div className="col gap-12 company-page">
      <div className="row wrap gap-6" role="tablist" aria-label="회사 자료실">
        <Chip active={tab === 'docs'} onClick={() => navigate('/company')}>회사 자료</Chip>
        <Chip active={tab === 'forms'} onClick={() => navigate('/company?tab=forms')}>양식</Chip>
        {admin && <Chip active={tab === 'subs'} onClick={() => navigate('/company?tab=subs')}>프로그램 구독</Chip>}
      </div>
      {tab === 'subs' ? <Subs /> : tab === 'forms' ? <Docs key="forms" tab="forms" admin={admin} /> : <><Docs key="docs" tab="docs" admin={admin} />{admin && <Suspense fallback={null}><BusinessPlans /></Suspense>}</>}
    </div>
  )
}

function Docs({ tab, admin }: { tab: DocTab; admin: boolean }) {
  const forms = tab === 'forms'
  const { api, version, bump, toast, me, profileName } = useApp()
  const docs = useAsync<CompanyDoc[]>(() => api.listCompanyDocs(), [api, version], [])
  const rows0 = useAsync<DocGroupRow[]>(() => api.listDocGroups(), [api, version], [])
  const { query, navigate } = useRouter()
  const saved = groupsOfTab(rows0.data, tab), groups = saved.length ? saved : defaultGroups(tab)
  const [asList, setAsList] = useState(savedList)
  const pickView = (list: boolean) => { setAsList(list); try { localStorage.setItem(VIEW_KEY, list ? 'list' : 'card') } catch { /* 저장이 막힌 브라우저에서는 이번만 */ } }
  const [arranging, setArranging] = useState(false)
  const [company, setCompany] = useState<CompanyName | '전체'>('전체')
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<File[] | null>(null)
  const [edit, setEdit] = useState<CompanyDoc | null>(null)
  const [over, setOver] = useState(false)
  const [view, setView] = useState<CompanyDoc | null>(null)
  const [share, setShare] = useState<CompanyDoc | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const mine = docsOfTab(docsShown(docs.data), tab), name = forms ? '양식' : '회사 자료'
  const list = docsFilter(mine, { kind: '전체', company, q })

  const take = (files: FileList | File[] | null) => {
    const arr = [...(files ?? [])]
    if (!arr.length) return
    const big = arr.find(f => f.size > MAX_FILE)
    if (big) { toast(`'${big.name}' 은 50MB 를 넘어 올릴 수 없습니다.`); return }
    setPicked(arr.slice(0, 20))
  }
  const [sending, setSending] = useState(''), [updating, setUpdating] = useState(admin && !forms && query.get('portfolio') === '1')
  const toDrive = async (d: CompanyDoc) => {
    if (sending) return
    setSending(d.id)
    try { await api.companyDocToDrive(d); toast('드라이브 회사 자료실 폴더에 저장했습니다.'); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '드라이브에 저장하지 못했습니다.') } finally { setSending('') }
  }
  /** 효과 버전은 짝 PDF 를 받는다 */
  const download = async (doc: CompanyDoc) => {
    const d = docToDownload(doc, docs.data)
    try {
      const a = document.createElement('a'); a.href = await api.companyDocUrl(d, true); a.download = d.file_name; a.click()
    } catch (e) { toast(e instanceof Error ? e.message : '받지 못했습니다.') }
  }
  /** 엑셀 · 워드 · PPT · 한글은 편집 창에서. 관리자만 보는 파일은 고친 것도 드라이브에 두지 않음 */
  const openDoc = (d: CompanyDoc) => { if (canView(d)) setView(d); else if (!officeKind(d.file_name) || !openOffice({ name: d.file_name, file: () => api.companyDocBlob(d), local: d.admin_only })) void download(d) }
  const remove = async (d: CompanyDoc) => {
    if (!window.confirm(`'${d.title}' 을 지울까요? 파일도 함께 지워지고 되돌릴 수 없습니다.${d.pdf_doc_id ? ' 내려받기 PDF 는 지우지 않고 따로 카드로 남습니다.' : ''}`)) return
    try { await api.deleteCompanyDoc(d); toast('지웠습니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '지우지 못했습니다.') }
  }

  // 잠긴 폴더에 팀 공개로 들어온 자료는 관리자가 열었을 때 관리자만 읽는 자리로 옮긴다 (그 전에도 DB 가 팀원에게는 막음)
  const sealing = useRef(false)
  useEffect(() => {
    if (!admin || forms || sealing.current || docs.loading || rows0.loading || !saved.length || api.mode === 'demo') return
    sealing.current = true
    const list = toSeal(docs.data, rows0.data)
    void (list.length ? import('../lib/planSeal') : Promise.resolve(null)).then(async m => {
      if (!m) return
      await m.sealAll(api, await api.planBox(true), list)
      toast(`${list.length}개 파일을 사업계획서 폴더에 잠갔습니다.`); bump()
    }).then(() => { sealing.current = false }, e => toast(`사업계획서 파일을 잠그다 멈췄습니다. ${e instanceof Error ? e.message : ''} 새로 고치면 다시 합니다.`)) // 실패하면 되풀이하지 않음
  }, [docs.data, docs.loading, rows0.data, rows0.loading]) // eslint-disable-line react-hooks/exhaustive-deps

  // 묶음 정리: 관리자만 보는 화면이라 모든 자료가 보일 때만 연다 (찾기 · 거르기를 건 채로 차례를 바꾸지 않게 따로 보임)
  const fold = useDocFolders({ tab, admin, groups })
  if (arranging) return <Suspense fallback={<Loading />}><DocArrange tab={tab} name={name} docs={mine} groups={saved} onClose={() => setArranging(false)} /></Suspense>
  const boxId = forms ? undefined : groups.find(g => g.auto === PLAN_CATEGORY)?.id
  const canArrange = admin && saved.length > 0 && mine.length > 0 && !docs.loading, whole = company === '전체' && !q.trim()
  // 비어도 보이는 폴더: 관리자가 만들었거나 이름을 지은 것 (거르는 중에는 맞는 자료가 있는 폴더만)
  const canFolder = admin && saved.length > 0 && !docs.loading && !docs.error
  const blocks = docsGrouped(list, toDateKey, groups, (canFolder || (!!boxId && !docs.loading && !docs.error)) && whole).filter(b => b.docs.length || b.group.id === boxId || (canFolder && (!b.group.auto || b.group.name !== b.group.auto)))
  const head = (g: DocGroupRow, n: number) => <DocFolderHead fold={fold} group={g} count={n} shown={blocks.map(b => b.group.id)} editable={canFolder} lock={g.id === boxId}>{updateBtn(g.id)}
    {admin && g.id === boxId && <Suspense fallback={null}><PlanBoss docs={docsGrouped(mine, toDateKey, groups).find(b => b.group.id === boxId)?.docs ?? []} all={docs.data} start={query.get('plan') === 'asks'} onStarted={() => navigate('/company', { replace: true })} /></Suspense>}</DocFolderHead>
  const gate = !admin && boxId ? <Suspense fallback={<p className="doc-none">확인 중</p>}><PlanGate jump={query.get('plan') === 'open'} /></Suspense> : null
  const newFolder = () => { setCompany('전체'); setQ(''); fold.startNew() }
  const updateAt = blocks.find(b => b.docs.some(d => d.pdf_doc_id && d.category === '포트폴리오'))?.group.id
  const updateBtn = (id: string) => admin && id === updateAt && <button type="button" className="btn btn-sm doc-group-act" onClick={() => setUpdating(true)}><RefreshCw size={13} /> 포트폴리오 자동 업데이트</button>
  /** 카드와 목록이 같은 정보 · 같은 단추를 쓴다 */
  const item = (d: CompanyDoc): DocItemProps => {
    const down = d.pdf_doc_id ? docs.data.find(x => x.id === d.pdf_doc_id) : undefined, toSend = [d, ...(down ? [down] : [])].find(driveWanted)
    const edits = admin || d.created_by === me.id, openable = canView(d) || (!!OFFICE_URL && !!officeKind(d.file_name))
    return {
      doc: d, down, who: d.created_by ? profileName(d.created_by) : '–', day: day(toDateKey(d.created_at)), openLabel: canView(d) ? '보기' : openable ? '열기' : undefined,
      onView: () => openDoc(d), onShare: d.admin_only ? undefined : () => setShare(d), onDownload: () => void download(d), onEdit: edits ? () => setEdit(d) : undefined, onRemove: edits ? () => void remove(d) : undefined,
      move: edits && saved.length > 0 ? fold.item(d, blocks, () => setEdit(d)) : undefined,
      children: <>
        {d.admin_only && <span className="company-lock" title="관리자만 볼 수 있는 파일"><Lock size={11} /> 관리자만</span>}
        {d.drive_file_id && !toSend && <span className="company-lock" title="구글 드라이브 '회사 자료실 (인트라넷)' 폴더에도 저장돼 있습니다"><FolderCheck size={11} /> 드라이브</span>}
        {toSend && <button type="button" className="company-lock company-todrive" disabled={!!sending} title="구글 드라이브 '회사 자료실 (인트라넷)' 폴더에도 저장합니다" onClick={() => void toDrive(toSend)}><FolderUp size={11} /> {sending === toSend.id ? '저장 중' : '드라이브에 저장'}</button>}
      </>,
    }
  }
  return (
    <section className="section" aria-label={name} data-no-fold>
      <SectionHead title={name} count={mine.length ? String(mine.length) : undefined}
        right={<>{canFolder && <button type="button" className="btn btn-sm" title="새 폴더를 맨 위에 만듭니다" onClick={newFolder}><FolderPlus size={13} /> 새 폴더</button>}{canArrange && <button type="button" className="btn btn-sm" title="여러 자료의 폴더 · 이름 · 순서를 한꺼번에 바꾸고 저장합니다" onClick={() => setArranging(true)}><LayoutGrid size={13} /> 한꺼번에 정리</button>}<button type="button" className="btn btn-blue btn-sm" title="파일 올리기" onClick={() => input.current?.click()}><Upload size={13} /> 파일 올리기</button></>} />
      <input ref={input} type="file" multiple hidden onChange={e => { take(e.target.files); e.target.value = '' }} />
      <div className={`company-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}>
        {forms ? '견적서 · 계약서 · 보고서 양식' : '사업자등록증 · 회사 소개서 · 포트폴리오'} 같은 파일을 여기에 끌어다 놓으세요. 첫 장이 보이는 카드로 저장되고 모두가 여기서 봅니다. (파일 하나 50MB 까지)
      </div>
      <div className="row gap-6 wrap company-filter">
        {(['전체', ...COMPANIES] as const).map(c => <Chip key={c} active={company === c} onClick={() => setCompany(c)}>{c === '전체' ? '모든 회사' : c}</Chip>)}
        <input className="input company-q" value={q} placeholder="이름 · 분류로 찾기" aria-label="자료 찾기" onChange={e => setQ(e.target.value)} />
        <span className="row gap-6" role="group" aria-label="보는 모양"><Chip active={!asList} title="첫 장이 보이는 카드로" onClick={() => pickView(false)}><LayoutGrid size={13} /> 카드</Chip><Chip active={asList} title="한 줄에 하나씩 목록으로" onClick={() => pickView(true)}><List size={13} /> 목록</Chip></span>
      </div>
      {canFolder && <p className="doc-how">자료와 폴더는 끌어다 놓아 옮기고, 이름은 연필을 눌러 바꿉니다. 바로 저장되고 이미 보낸 공유 링크는 그대로 열립니다.</p>}
      {docs.error ? <Empty>불러오지 못했습니다. {docs.error}</Empty> : docs.loading ? <Empty>불러오는 중</Empty>
        : !list.length && !blocks.length && !fold.making ? <Empty>{mine.length ? '맞는 자료가 없습니다.' : forms ? '아직 보관한 양식이 없습니다. 자주 쓰는 견적서 · 계약서 양식부터 올려 보세요.' : '아직 올린 자료가 없습니다. 자주 찾는 회사 서류부터 올려 보세요.'}</Empty>
        : asList ? <DocTable move>
          {fold.making && <tbody><tr className="grp"><th colSpan={8} scope="rowgroup"><DocFolderNew fold={fold} /></th></tr></tbody>}
          {blocks.map(({ group, docs: rows }) => <tbody key={group.id} {...fold.area(group.id, blocks)}>
            <tr className="grp" {...fold.handle(group.id, canFolder)}><th colSpan={8} scope="rowgroup">{head(group, rows.length)}</th></tr>
            {gate && group.id === boxId ? <tr className="dl-none"><td colSpan={8}>{gate}</td></tr> : !rows.length && <tr className="dl-none"><td colSpan={8}>{NONE}</td></tr>}
            {!(gate && group.id === boxId) && rows.map(d => <DocRow key={d.id} {...item(d)} />)}
          </tbody>)}
        </DocTable>
        : <>{fold.making && <div className="doc-group doc-group-h"><DocFolderNew fold={fold} /></div>}{blocks.map(({ group, docs: rows }) => { const area = fold.area(group.id, blocks); return <section key={group.id} {...area} className={`doc-group ${area.className ?? ''}`} aria-label={group.name}>
          <div className="doc-group-h" {...fold.handle(group.id, canFolder)}>{head(group, rows.length)}</div>
          {gate && group.id === boxId ? gate : rows.length ? <div className={`doc-cards${rows.length > 2 ? ' fill' : ''}`}>{rows.map(d => <DocCard key={d.id} {...item(d)} />)}</div> : <p className="doc-none">{NONE}</p>}</section> })}</>}
      {updating && <Suspense fallback={null}><PortfolioUpdate onClose={() => { setUpdating(false); if (query.get('portfolio')) navigate('/company', { replace: true }) }} /></Suspense>}
      {picked && <DocForm files={picked} groups={rows0.data} admin={admin} kind={forms ? '양식' : '자료'} onClose={() => setPicked(null)} />}
      {edit && <DocForm doc={edit} docs={docs.data} groups={rows0.data} admin={admin} onClose={() => setEdit(null)} />}
      {view && <DocViewer doc={view} onClose={() => setView(null)} onShare={view.admin_only ? undefined : () => setShare(view)} onDownload={() => void download(view)} />}
      {share && <DocShareModal doc={share} pdf={docToDownload(share, docs.data) !== share} over={!!view} onClose={() => setShare(null)} />}
    </section>
  )
}

function DocForm({ files, doc, docs = [], groups, admin, kind = '자료', onClose }: { files?: File[]; doc?: CompanyDoc; docs?: CompanyDoc[]; groups: DocGroupRow[]; admin: boolean; kind?: DocKind; onClose: () => void }) {
  const { api, bump, toast } = useApp()
  const one = files?.length === 1
  const plan0 = !doc && kind === '자료' && looksLikePlan((files ?? []).map(f => f.name))
  const [v, setV] = useState<CompanyDocInput>(doc
    ? { kind: doc.kind, category: doc.category, company: doc.company, title: doc.title, note: doc.note, admin_only: doc.admin_only }
    : { kind, category: plan0 ? PLAN_CATEGORY : '', company: '공통', title: one ? fileTitle(files![0].name) : '', note: '', admin_only: plan0 && admin })
  const [busy, setBusy] = useState(false)
  // 효과 버전은 보는 파일과 내려받는 PDF 가 한 카드에 있어 둘 다 여기서 바꾼다
  const web = !!doc && isWeb(doc.file_name), pdf0 = web ? docs.find(d => d.id === doc!.pdf_doc_id) : undefined
  const [pdfId, setPdfId] = useState(pdf0?.id ?? '')
  const pdf = docs.find(d => d.id === pdfId)
  const taken = new Set(docs.map(d => d.pdf_doc_id).filter(Boolean))
  const pdfs = web ? docs.filter(d => isPdf(d.file_name, d.mime) && d.admin_only === doc!.admin_only && (d.id === pdf0?.id || !taken.has(d.id))) : []
  const [swap, setSwap] = useState<{ doc: CompanyDoc; file: File }[]>([])
  const swapRow = (d: CompanyDoc, label: string) => {
    const f = swap.find(x => x.doc.id === d.id)?.file
    return <div className="field"><span>{label}</span><div className="doc-swap"><span>{f ? `${f.name} · ${fileSize(f.size)}` : `${d.file_name} · ${fileSize(d.file_size)}`}</span>
      <button type="button" className="btn btn-sm" aria-label={`${label} ${f ? '다시 고르기' : '바꾸기'}`} onClick={e => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>{f ? '다시 고르기' : '파일 바꾸기'}</button>
      <input type="file" hidden onChange={e => { const n = e.target.files?.[0]; e.target.value = ''; if (!n) return
        if (n.size > MAX_FILE) { toast('50MB 를 넘는 파일은 올릴 수 없습니다.'); return }
        if (!sameKindFile(d.file_name, n.name)) { toast('같은 형식의 파일로만 바꿀 수 있습니다.'); return }
        setSwap(p => [...p.filter(x => x.doc.id !== d.id), { doc: d, file: n }]) }} /></div></div>
  }
  const choices = groupsOfTab(groups, tabOf(v.kind)).filter(g => admin || g.auto !== PLAN_CATEGORY), at = v.group_id !== undefined ? v.group_id : doc?.group_id
  const set = <K extends keyof CompanyDocInput>(k: K, x: CompanyDocInput[K]) => setV(p => ({ ...p, [k]: x }))
  // 새로 올리는 자료의 분류를 '사업계획서'로 고르면 '관리자만 보기'를 켜 둔다 (끄는 것은 사람이)
  const setCategory = (category: string) => setV(p => ({ ...p, category, ...(!doc && admin && p.kind === '자료' && isPlan({ category }) && !isPlan(p) ? { admin_only: true } : {}) }))
  const setGroup = (id: string) => { setV(p => ({ ...p, group_id: id || null, group_sort: null })); if (choices.find(g => g.id === id)?.auto === PLAN_CATEGORY) setCategory(PLAN_CATEGORY) }
  /** 잠긴 폴더에 바로 올리면 처음부터 관리자만 읽는 자리에 */
  const locked = v.kind === '자료' && choices.find(g => g.id === at)?.auto === PLAN_CATEGORY
  const save = async () => {
    if (doc && locked && !doc.admin_only && doc.group_id !== at && !window.confirm(LOCK_SAY)) return
    setBusy(true)
    try {
      let missed = 0
      if (doc) {
        await api.updateCompanyDoc(doc.id, v)
        if (web && pdfId !== (doc.pdf_doc_id ?? '')) await api.pairCompanyDoc(doc.id, pdfId || null)
        for (const s of swap) if (s.doc.id === doc.id || s.doc.id === pdfId) {
          if ((await api.replaceCompanyDocFile(s.doc, s.file)).drive === false) missed++
          const seal = await import('../lib/planSeal')
          if (admin && s.doc.admin_only && s.file.name === seal.NEWS_FILE) { const u = URL.createObjectURL(s.file); await seal.keepNews(await api.planBox(true), u, 0).catch(() => undefined); URL.revokeObjectURL(u) }
        }
      }
      if (!doc) for (const f of files ?? []) if ((await api.addCompanyDoc(f, { ...v, admin_only: v.admin_only || locked, title: one ? v.title : fileTitle(f.name) })).drive === false) missed++
      toast(doc ? (missed ? '고쳤습니다. 드라이브에는 저장하지 못했습니다. 카드의 \'드라이브에 저장\'을 눌러 주세요.' : '고쳤습니다.') : missed ? `${files?.length ?? 0}개를 올렸습니다. ${missed}개는 드라이브에 저장하지 못했습니다 — 목록의 '드라이브에 저장'으로 다시 해 주세요.` : `${files?.length ?? 0}개를 올렸습니다.`); bump(); onClose()
    } catch (e) { toast(e instanceof Error ? e.message : '저장하지 못했습니다.'); bump() } finally { setBusy(false) }
  }
  return (
    <Modal title={doc ? '자료 고치기' : `파일 ${files?.length ?? 0}개 올리기`} onClose={onClose}
      actions={<button type="button" className="btn btn-blue" disabled={busy || (!!doc && !v.title.trim())} onClick={() => void save()}>{busy ? '저장 중' : doc ? '저장' : '올리기'}</button>}>
      <div className="company-form">
        {!doc && <p className="t-cap">{files!.slice(0, 4).map(f => f.name).join(' · ')}{files!.length > 4 ? ` 외 ${files!.length - 4}개` : ''}</p>}
        <div className="row gap-6">{DOC_KINDS.map(k => <Chip key={k} active={v.kind === k} onClick={() => { if (k !== v.kind) setV(p => ({ ...p, kind: k, group_id: null, group_sort: null })) }}>{k}</Chip>)}</div>
        <label className="field"><span>분류</span>
          <input className="input" list="company-cats" value={v.category} maxLength={30} placeholder="고르거나 직접 적기" onChange={e => setCategory(e.target.value)} />
          <datalist id="company-cats">{DOC_CATEGORIES[v.kind].map(c => <option key={c} value={c} />)}</datalist>
        </label>
        {choices.length > 0 && <label className="field"><span>폴더</span>
          <select className="input" value={choices.some(g => g.id === at) ? at! : ''} onChange={e => setGroup(e.target.value)}>
            <option value="">{v.kind === '양식' ? '저절로 (파일 형식대로)' : admin ? '저절로 (관리자만 보는 사업계획서가 아니면 파일 형식대로)' : '저절로 (파일 형식대로)'}</option>{choices.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        </label>}
        <label className="field"><span>회사</span>
          <select className="input" value={v.company} onChange={e => set('company', e.target.value as CompanyName)}>{COMPANIES.map(c => <option key={c}>{c}</option>)}</select>
        </label>
        {(doc || one) && <label className="field"><span>이름</span><input className="input" value={v.title} maxLength={120} onChange={e => set('title', e.target.value)} /></label>}
        <label className="field"><span>메모</span><input className="input" value={v.note} maxLength={200} placeholder="예: 2026년 갱신본 · 제출용" onChange={e => set('note', e.target.value)} /></label>
        {doc && swapRow(doc, web ? '보는 파일 (효과 버전)' : '파일')}
        {web && <label className="field"><span>내려받는 PDF</span><select className="input" value={pdfId} onChange={e => setPdfId(e.target.value)}><option value="">없음 (효과 버전 파일을 받음)</option>{pdfs.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>}
        {pdf && swapRow(pdf, 'PDF 파일')}
        {admin && !doc && (
          <label className="company-switch"><input type="checkbox" className="nm-switch" checked={v.admin_only || locked} disabled={locked} onChange={e => set('admin_only', e.target.checked)} />
            <span>관리자만 보기 {locked ? '— 잠긴 폴더라 늘 켜져 있습니다. 직원은 승인받아야 봅니다' : v.admin_only ? '— 팀원에게는 보이지 않고 드라이브에는 올리지 않습니다' : '— 꺼 두면 팀원 모두가 봅니다'}</span></label>
        )}
      </div>
    </Modal>
  )
}

function Subs() {
  const { api, version } = useApp()
  const subs = useAsync<CompanySub[]>(() => api.listCompanySubs(), [api, version], [])
  const [edit, setEdit] = useState<CompanySub | 'new' | null>(null)
  const [ending, setEnding] = useState<CompanySub | null>(null)
  const today = todayKey()
  const [only, setOnly] = useState<SubGroup | '전체'>('전체')
  const live = subs.data.filter(s => s.active && !isAccountOnly(s) && !isBought(s))
  // 2026-12-25 대표 '월구독과 년간구독 무료들 구분해': 묶음마다 줄 하나로 나누고 합계도 따로 (월 = 한 달 · 연 = 1년, 서로 나누거나 섞지 않음)
  const groups = SUB_GROUPS.map(g => ({ g, rows: subs.data.filter(s => subGroup(s) === g) })).filter(x => x.rows.length)
  const shown = groups.filter(x => only === '전체' || x.g === only)
  const sumOf = (g: SubGroup) => {
    const rows = groups.find(x => x.g === g)?.rows ?? [], t = subTotal(rows)
    const parts = [t.KRW > 0 || !t.USD ? money(t.KRW, 'KRW') : '', t.USD > 0 ? money(t.USD, 'USD') : ''].filter(Boolean)
    return { n: rows.length, parts, blank: t.blank }
  }
  const month1 = sumOf('월 구독'), year1 = sumOf('연간 구독'), bought = sumOf('구입한 프로그램')
  const sumText = (x: typeof month1) => x.parts.map((p, i) => <span key={p}>{i > 0 && ' + '}<b>{p}</b></span>)
  const GROUP_NOTE: Partial<Record<SubGroup, string>> = { '확인 필요': '결제 주기나 요금제를 아직 확인하지 못함', '구입한 프로그램': '한 번 사서 계속 씀', '그 밖': '쓴 만큼 내거나 여러 해 치를 낸 것' }
  // 2026-11-29 대표 '테이블 고도화 · 한눈에 식별 · 여백 금지': one compact two-line row per subscription — the long memo used to sit
  // in a narrow last column and stretch every row to hundreds of px. The memo now rides under the name on one clipped line.
  const dueText = (left: number | null) => (left == null ? '날짜 없음' : left === 0 ? '오늘' : left > 0 ? `D-${left}` : `${-left}일 지남`)
  const cycleText = (c: CompanySub['cycle']) => (c === '기타' ? '주기 기타' : c === '구입' ? '한 번 구입' : `${c}마다`)
  const boughtOn = (d: string) => `${d.slice(0, 4)}/${day(d)}`
  const row = (s: CompanySub) => {
    const left = daysLeft(s.renew_on, today)
    const perMonth = s.amount > 0 && s.cycle === '연' ? money(Math.round((s.amount / 12) * 100) / 100, s.currency) : ''
    return (
      <tr key={s.id} className={s.active ? undefined : 'ended'} onClick={() => setEdit(s)} title="눌러서 고치기">
        <td className="s-due">{s.active && isBought(s) ? <><b>구입</b><span>{s.last_paid_on ? boughtOn(s.last_paid_on) : '날짜 미입력'}</span></>
          : s.active
          ? <><b className={left != null && left <= 7 ? 'soon' : left != null && left <= 30 ? 'near' : undefined}>{dueText(left)}</b><span>{s.ends_on ? `${day(s.ends_on)} 종료` : `${day(s.renew_on)}${s.renew_on && s.renew_source === '계산' ? ' 예상' : ''}`}</span></>
          : <><b>해지</b><span>–</span></>}</td>
        <td className="s-name"><div><b>{s.name}</b>{s.plan && <i>{s.plan}</i>}</div>{s.active && s.check_note ? <span className="check" title={s.check_note}>{s.check_note}</span>
          : <span title={s.memo || undefined}>{s.active && s.last_paid_on && !isBought(s) ? `${s.last_paid_on.slice(0, 4) === today.slice(0, 4) ? '' : `${s.last_paid_on.slice(0, 4)}/`}${day(s.last_paid_on)} 결제 확인${s.memo ? ' · ' : ''}` : ''}{s.memo || (s.last_paid_on ? '' : '메모 없음')}</span>}<div className="go-in"><SubGo sub={s} onCancel={setEnding} /></div></td>
        <td className="s-co">{s.company}</td>
        <td className="s-amt num">{s.amount > 0 ? <><b>{money(s.amount, s.currency)}</b><span>{cycleText(s.cycle)}{perMonth && <em className="pm"> · 월 {perMonth}</em>}</span></>
          : s.last_paid_amount && s.last_paid_currency ? <><b>{money(s.last_paid_amount, s.last_paid_currency)}</b><span>{isBought(s) ? '구입 금액' : '최근 결제'}</span></>
          : <><b className="none">{isAccountOnly(s) ? '요금 없음' : '금액 미입력'}</b><span>{cycleText(s.cycle)}</span></>}</td>
        <td className="s-acct"><div title={s.account || undefined}>{s.account || '계정 미입력'}</div><span title={s.pay_with || undefined}>{s.pay_with || '결제 수단 미입력'}</span></td>
        <td className="s-who" title={s.used_by || undefined}>{s.used_by || '–'}</td>
        <td className="s-go"><SubGo sub={s} onCancel={setEnding} /></td>
      </tr>
    )
  }
  const soon = live.filter(s => { const l = daysLeft(s.renew_on, today); return l != null && l <= 7 }).length
  const month = live.filter(s => { const l = daysLeft(s.renew_on, today); return l != null && l <= 30 }).length
  const blank = live.filter(s => !(s.amount > 0) && !s.last_paid_amount).length
  const check = live.filter(s => s.check_note).length
  return (
    <section className="section" aria-label="프로그램 구독" data-no-fold>
      <SectionHead title="프로그램 구독" count={live.length ? String(live.length) : undefined}
        right={<button type="button" className="btn btn-blue btn-sm" title="구독 추가" onClick={() => setEdit('new')}><Plus size={13} /> 구독 추가</button>} />
      <p className="company-sum">
        월 구독 <b>{month1.n}</b>개, 한 달 {sumText(month1)}<i> · </i>연간 구독 <b>{year1.n}</b>개, 1년 {sumText(year1)}
        {month1.blank + year1.blank > 0 && <i> (금액을 모르는 {month1.blank + year1.blank}개는 빠짐)</i>}
        {bought.n > 0 && <><i> · </i>구입한 프로그램{'\u00a0'}<b>{bought.n}</b>개</>}
      </p>
      <SubsSyncBar />
      {subs.error ? <Empty>불러오지 못했습니다. {subs.error}</Empty> : subs.loading ? <Empty>불러오는 중</Empty>
        : !subs.data.length ? <Empty>아직 적은 구독이 없습니다. 쓰고 있는 프로그램을 하나씩 넣어 두면 갱신 3일 전에 알려 드립니다.</Empty> : (
          <>
            <div className="subs-chips">
              <span className={soon ? 'warn' : undefined}>7일 안 결제 <b>{soon}</b></span>
              <span>30일 안 결제 <b>{month}</b></span>
              <span className={blank ? 'warn' : undefined}>금액 미입력 <b>{blank}</b></span>
              {check > 0 && <span className="warn">살펴볼 줄 <b>{check}</b></span>}
            </div>
            <div className="subs-pick" role="group" aria-label="구독 종류 고르기">
              {[{ g: '전체' as const, n: subs.data.length }, ...groups.map(x => ({ g: x.g, n: x.rows.length }))].map(x =>
                <button key={x.g} type="button" aria-pressed={only === x.g} onClick={() => setOnly(x.g)}>{x.g} <b>{x.n}</b></button>)}
            </div>
            <div className="company-scroll subs-wrap">
              <table className="subs-table">
                <thead><tr><th className="s-due">다음 결제</th><th>프로그램 · 메모</th><th className="s-co">회사</th><th className="s-amt">금액</th><th className="s-acct">계정 · 결제 수단</th><th className="s-who">쓰는 사람</th><th className="s-go">바로 가기</th></tr></thead>
                {shown.map(({ g, rows }) => {
                  const x = g === '월 구독' ? month1 : g === '연간 구독' ? year1 : g === '구입한 프로그램' && bought.blank < bought.n ? bought : null
                  return (
                    <tbody key={g}>
                      <tr className="grp">
                        <th colSpan={2} scope="rowgroup"><b>{g}</b> {rows.length}개{GROUP_NOTE[g] && <i>{GROUP_NOTE[g]}</i>}</th><th className="s-co" />
                        <th className="s-amt">{x && <>{x.parts.map(p => <b key={p}>{p}</b>)}<span>{g === '월 구독' ? '한 달 합계' : g === '연간 구독' ? '1년 합계' : '구입 금액 합계'}</span></>}</th>
                        <th className="s-acct" /><th className="s-who" /><th className="s-go" />
                      </tr>
                      {rows.map(row)}
                    </tbody>
                  )
                })}
              </table>
            </div>
          </>
        )}
      <p className="t-cap">관리자만 보는 칸입니다. 비밀번호와 카드 번호 전체는 적지 않습니다. 금액과 결제일은 메일에 적힌 것만 넣고, 다음 결제일을 주기로 계산한 것은 '예상'이라고 적습니다. 직접 고친 값은 그 뒤에 온 결제 메일만 바꿉니다. 갱신 3일 전(연 구독은 14일 전에도) 관리자에게 알림이 갑니다.</p>
      {edit && <SubForm sub={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {ending && <SubCancel sub={ending} onClose={() => setEnding(null)} />}
    </section>
  )
}

/** 치는 대로 콤마 (달러는 소수점 아래 두 자리까지) */
const commaMoney = (v: string) => {
  const [a, ...b] = v.replace(/[^0-9.]/g, '').split('.')
  return a.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b.length ? `.${b.join('').slice(0, 2)}` : '')
}

function SubForm({ sub, onClose }: { sub: CompanySub | null; onClose: () => void }) {
  const { api, bump, toast } = useApp()
  const [v, setV] = useState<CompanySubInput>(sub ? { ...BLANK_SUB, ...sub } : BLANK_SUB)
  const [amount, setAmount] = useState(sub ? commaMoney(String(sub.amount)) : '')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof CompanySubInput>(k: K, x: CompanySubInput[K]) => setV(p => ({ ...p, [k]: x }))
  const next: CompanySubInput = { ...v, amount: Number(amount.replace(/,/g, '')) || 0 }
  const bad = subProblem(next)
  const save = async () => {
    setBusy(true)
    try {
      await api.saveCompanySub(sub?.id ?? null, next); toast('저장했습니다.'); bump(); onClose()
    } catch (e) { toast(e instanceof Error ? e.message : '저장하지 못했습니다.') } finally { setBusy(false) }
  }
  const text = (k: 'name' | 'plan' | 'account' | 'pay_with' | 'used_by' | 'url' | 'memo', label: string, ph: string, max = 80) => (
    <label className="field"><span>{label}</span><input className="input" value={v[k]} maxLength={max} placeholder={ph} onChange={e => set(k, e.target.value)} /></label>
  )
  return (
    <Modal title={sub ? '구독 고치기' : '구독 추가'} onClose={onClose}
      actions={<button type="button" className="btn btn-blue" disabled={busy || !!bad} onClick={() => void save()}>{busy ? '저장 중' : '저장'}</button>}>
      <div className="company-form two">
        {text('name', '프로그램', '예: 피그마')}
        {text('plan', '요금제', '예: 프로페셔널 3명')}
        <label className="field"><span>회사</span><select className="input" value={v.company} onChange={e => set('company', e.target.value as CompanyName)}>{COMPANIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="field"><span>금액</span>
          <span className="sub-amt">
            <input className="input" inputMode="decimal" value={amount} placeholder="0" onChange={e => setAmount(commaMoney(e.target.value))} />
            <select className="input" aria-label="통화" value={v.currency} onChange={e => set('currency', e.target.value as 'KRW' | 'USD')}><option value="KRW">원</option><option value="USD">달러</option></select>
            <select className="input" aria-label="결제 주기" value={v.cycle} onChange={e => set('cycle', e.target.value as CompanySub['cycle'])}>{CYCLES.map(c => <option key={c} value={c}>{c === '기타' || c === '구입' ? c : `${c}마다`}</option>)}</select>
          </span>
        </label>
        {isBought(v)
          ? <label className="field"><span>구입한 날</span><input className="input" type="date" value={v.last_paid_on ?? ''} onChange={e => set('last_paid_on', e.target.value || null)} /></label>
          : <label className="field"><span>다음 결제일</span><input className="input" type="date" value={v.renew_on ?? ''} onChange={e => set('renew_on', e.target.value || null)} /></label>}
        {text('account', '계정 (아이디)', '예: info@… · 비밀번호는 적지 않음')}
        {text('url', '계정 주소', '예: https://… · 계정 열기를 누르면 열림', 300)}
        {text('pay_with', '결제 수단', '예: 법인카드 끝 1234')}
        {text('used_by', '쓰는 사람', '예: 디자인팀 3명')}
        {text('memo', '메모', '예: 연 결제로 바꾸면 할인', 200)}
        <label className="company-switch"><input type="checkbox" className="nm-switch" checked={v.active} onChange={e => set('active', e.target.checked)} /><span>{v.active ? '쓰는 중' : '해지함 — 합계 · 알림에서 빠집니다'}</span></label>
        {sub && <SubMailLog subId={sub.id} />}
      </div>
      {bad && (v.name || amount) && <p className="t-red">{bad}</p>}
    </Modal>
  )
}

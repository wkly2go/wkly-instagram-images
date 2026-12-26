import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {contactKind} from '../lib/contactKind'
import { useApp, useAsync } from '../lib/app'
import { friendlyError } from '../lib/api'
import { Link, useRouter } from '../lib/router'
import { requestViewChange } from '../lib/navigationGuard'
import { useDraftNavigation } from '../lib/useDraftNavigation'
import { contactImportIdentity, saveContactImportBatch, type ContactImportCandidate } from '../lib/contactImport'
import { Button, Field, Modal } from './ui'
import { ask } from './Ask'
import { textKeepReason } from '../lib/studio/trash'
import { AiAssist } from './GrowthAi'
import { InstagramContacts } from './InstagramContacts'
import { InstagramPublish } from './InstagramPublish'
import { PublishKit } from './PublishKit'
import { TenderSearch } from './TenderSearch'
import { DiscoveryIntake } from './DiscoveryIntake'
import { CHANNELS, GROWTH_LABELS, GROWTH_STATUSES, koreaDateTimeInput, appendGrowthNote, changeChannel, patchGrowthDocument, withAllChannels, contactCandidates, newGrowth, safeWebUrl, validateGrowth, type GrowthDraft, type GrowthItem, type GrowthKind, type GrowthDocument, type ChannelDraft } from '../lib/growth'
import { tagContentVersions } from '../lib/utmLinks'
import { methodInputFromGrowth, recommendSalesMethod } from '../lib/salesMethods'
import './GrowthWorkspace.css'

type PlanCandidate = (candidate: GrowthItem, salesId: string) => void
type RenderContactPlan = (candidate: GrowthItem, actions: {
  close: () => void
  refresh: (row: GrowthItem) => void
  editCandidate: () => void
}) => ReactNode
const REVIEW_ORDER = { ready: 0, verify: 1, linked: 2, closed: 3, expired: 4, blocked: 5 }

export function GrowthWorkspace({ kind, embedded = false, onPlanCandidate, renderContactPlan }: {
  kind: GrowthKind
  embedded?: boolean
  onPlanCandidate?: PlanCandidate
  renderContactPlan?: RenderContactPlan
}) {
  const { api, me, profileName } = useApp()
  const router = useRouter()
  const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [page, setPage] = useState(0), [status, setStatus] = useState('')
  const [selected, setSelected] = useState<string | null>(null), [adding, setAdding] = useState(false), [importing, setImporting] = useState(false)
  const [researchImporting, setResearchImporting] = useState(false)
  const [tenderSearching, setTenderSearching] = useState(false), [seed, setSeed] = useState<GrowthDraft | null>(null)
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  const [channel, setChannel] = useState(0)
  const contact = kind === 'contact'
  const inlineContact = contact ? renderContactPlan : undefined
  const searchInput = useRef<HTMLInputElement>(null)
  const openTrigger = useRef<HTMLButtonElement | null>(null)
  const openPanel = (target: string) => {
    if ((target === 'research-import' && researchImporting) || (target === 'new' && adding) || (target === 'import' && importing) || (target === 'tender-search' && tenderSearching) || target === selected) return false
    if (!requestViewChange(`growth:${kind}:${target}`)) return false
    const special = ['new', 'import', 'tender-search', 'research-import'].includes(target)
    setSelected(special ? null : target)
    if (special) openTrigger.current = null
    setAdding(target === 'new')
    setImporting(target === 'import')
    setTenderSearching(target === 'tender-search')
    setResearchImporting(target === 'research-import')
    setSeed(null)
    setChannel(0)
    return true
  }
  const closeContactPlan = () => {
    setSelected(null)
    const trigger = openTrigger.current
    if (trigger?.isConnected) trigger.focus()
    else searchInput.current?.focus()
  }
  const chooseTender=(draft:GrowthDraft)=>{if(!requestViewChange('growth:tender:prefill'))return false;setSelected(null);setImporting(false);setTenderSearching(false);setResearchImporting(false);setSeed(draft);setAdding(true);return true}
  useEffect(() => { const t=setTimeout(()=>{setQuery(search);setPage(0)},350);return ()=>clearTimeout(t) },[search])
  // 서면 인터뷰 '콘텐츠 열기'(/ads?tab=content&item=<id>) → 그 콘텐츠를 바로 펼침 (2026-11-18)
  const deepItem = kind === 'content' ? router.query.get('item') : null
  const deepOpened = useRef<string | null>(null)
  useEffect(() => { if (!deepItem || deepOpened.current === deepItem) return; deepOpened.current = deepItem; openPanel(deepItem) }, [deepItem]) // eslint-disable-line react-hooks/exhaustive-deps
  const list=useAsync(()=>api.listGrowth({kind,page,search:query,status}),[kind,page,query,status],{items:[],hasMore:false})
  const backfill=async()=>{if(busy)return;setBusy(true);try{const n=await api.backfillMailLeads();setNotice(`과거 메일 ${n}건 확인 · 새 발신자는 검토함에 저장됩니다.`);list.reload()}catch(e){setNotice(friendlyError(e))}finally{setBusy(false)}}
  const Heading = embedded ? 'h2' : 'h1'
  const orderedRows = kind === 'content' ? list.data.items : [...list.data.items].sort((a, b) => {
    const first = a.sales_review, second = b.sales_review
    const order = REVIEW_ORDER[first?.bucket ?? 'verify'] - REVIEW_ORDER[second?.bucket ?? 'verify']
    if (order || first?.bucket !== 'ready' || !first.deadline || !second?.deadline) return order
    return first.deadline.localeCompare(second.deadline)
  })
  return <div className={`growth-workspace${contact ? ' growth-contact-workspace' : ''}`}>
    <header className="growth-heading">
      <div>
        <Heading>{contact && embedded ? '민간 영업 후보' : GROWTH_LABELS[kind]}</Heading>
        {!contact && <p>{kind === 'tender' ? '공고 확인부터 참가 조건 검토, 영업 연결까지.' : '원본 하나에서 채널별 글을 만들고 광고 기획과 연결합니다.'}</p>}
      </div>
      <div className="row wrap">
        {!contact && <a href={`/manual/growth.html#${kind}`} className="btn btn-outline" target="_blank" rel="noreferrer">화면 사용설명</a>}
        <Button onClick={()=>openPanel('new')}>+ {kind==='tender'?'공고 등록':kind==='content'?'콘텐츠 만들기':'연락처 등록'}</Button>
      </div>
    </header>
    {!contact && <p className="growth-notice">{api.mode==='demo'?'체험 모드 · 이 브라우저에만 저장됩니다. ':''}{kind==='tender'?'공고 원문과 참가 자격을 확인해 주세요. 실제 투찰은 담당자가 진행합니다.':'발행 상태는 실제 게시 결과를 기록합니다. 매체 자동 게시 기능은 아직 구현·계정 권한 확인·운영 검증이 필요합니다.'}</p>}
    {contact && api.mode === 'demo' && <p className="t-cap growth-demo">체험 모드 · 이 브라우저에만 저장됩니다.</p>}
    {kind==='tender'&&<div className="row wrap"><Button kind="outline" onClick={()=>openPanel('research-import')}>발굴 보고서 가져오기</Button>{!embedded&&!inlineContact&&<Link className="btn btn-outline" to="/sales">수주 파이프라인</Link>}<span className="t-cap">조사한 출처·확인일·제안 이유를 검토 후 저장합니다.</span></div>}
    {kind==='tender'&&<div className="row wrap"><Button kind="outline" onClick={()=>openPanel('tender-search')}>나라장터 공식 공고 조회</Button><span className="t-cap">조회 후보를 검토한 뒤 등록 · 예약 자동 수집은 미지원</span></div>}
    <div className={inlineContact && selected ? 'growth-contact-desk is-open' : 'growth-contact-desk'}>
      <div className="growth-contact-layout">
        <div className="growth-contact-queue">
    <div className="growth-filters"><Field label="검색"><input ref={searchInput} className="input" value={search} onChange={e=>setSearch(e.target.value)} placeholder={kind==='contact'?'제목·이메일·인스타·브랜드·담당자':kind==='tender'?'제목·공고번호·발주처':'찾을 자료 이름'} /></Field><Field label="상태"><select className="select" value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}}><option value="">전체</option>{GROWTH_STATUSES[kind].map(s=><option key={s}>{s}</option>)}</select></Field></div>
    {list.error&&<p role="alert">{list.error} <Button kind="outline" onClick={list.reload}>다시 확인</Button></p>}
    {list.loading?<p role="status">자료를 불러오는 중…</p>:!list.error&&<>
      {contact ? <div className="growth-contact-list-scroll"><table className="growth-contact-list"><caption className="sr-only">민간 영업 후보 목록</caption><thead><tr><th scope="col">이름·회사</th><th scope="col">연락처</th><th scope="col">영업 내용 검토</th><th scope="col">원문 단서</th><th scope="col">검토 상태</th></tr></thead><tbody>{orderedRows.map(row=>{
        const method=recommendSalesMethod(methodInputFromGrowth(row)),kind=contactKind({title:row.title,...row.document})
        return <tr key={row.id} aria-selected={selected===row.id}><th scope="row"><button type="button" aria-expanded={inlineContact?selected===row.id:undefined} onClick={event=>{if(openPanel(row.id)&&inlineContact)openTrigger.current=event.currentTarget}}>{row.title}</button><small>{[row.document?.brand,row.document?.name].filter(v=>v&&v!==row.title).join(' · ')||'소속·역할 확인 필요'}</small><small>{profileName(row.owner_id)} · {new Date(row.updated_at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})}</small></th><td>{row.document?.email||row.document?.instagram||'미등록'}<small className="growth-contact-kind" data-kind={kind}>{kind==='미분류'?'사람·회사 구분 필요':kind}</small></td><td>{method.title}<small>{method.nextAction}</small></td><td><span className="growth-contact-excerpt">{row.document?.note||'원문 기록 없음'}</span><small>{[row.document?.segment,row.document?.source].filter(Boolean).join(' · ')||'출처 확인 필요'}</small></td><td><strong>{row.sales_review?.label??row.status}</strong><small>{row.linked_sales_id?'영업 연결됨':row.status}</small></td></tr>
      })}</tbody></table>{!orderedRows.length&&<p className="growth-empty">{query||status?'조건에 맞는 자료가 없습니다.':'등록된 후보가 없습니다.'}</p>}</div> : <div className="growth-list">
        {orderedRows.map(row => {
          const review = row.sales_review
          const deadline = review?.deadline && new Date(review.deadline).toLocaleString('ko-KR', {
            timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
          })
          const badgeColor = !review || review.bucket === 'ready' || review.bucket === 'linked' ? 'green' : review.bucket === 'verify' ? 'outline' : 'growth-status-excluded'
          return <button type="button" key={row.id} className={`growth-row${review ? ' growth-review-row' : ''}`}
            aria-current={inlineContact && selected === row.id ? 'true' : undefined}
            aria-expanded={inlineContact ? selected === row.id : undefined}
            onClick={event => {
              if (openPanel(row.id) && inlineContact) openTrigger.current = event.currentTarget
            }}>
            <span><strong>{row.title}</strong><small>{profileName(row.owner_id)} · {deadline ? `마감 ${deadline}` : new Date(row.updated_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}{review && ` · ${row.status}`}</small></span>
            <span className={`badge ${badgeColor}`}>{review?.label ?? row.status}</span>
            <span>{review?.nextAction ?? (row.linked_sales_id ? '영업 연결됨' : row.campaign_id ? '광고 연결됨' : contact ? '후보 검토 →' : '상세 보기 →')}</span>

          </button>
        })}
        {!list.data.items.length&&<div className="growth-empty">
          <strong>{query || status ? '조건에 맞는 자료가 없습니다.' : contact ? '등록된 후보가 없습니다.' : '등록된 자료가 없습니다.'}</strong>
          <p>{query || status ? '검색어나 상태 필터를 변경해 주세요.' : contact ? '연락처를 직접 등록하거나 자료를 가져올 수 있습니다.' : '위의 등록 버튼으로 시작해 주세요. 사용설명에서 연습 순서를 볼 수 있습니다.'}</p>
        </div>}
      </div>}
      {(!contact || page > 0 || list.data.hasMore) && <div className="row wrap"><Button kind="outline" disabled={!page} onClick={()=>setPage(p=>p-1)}>이전</Button><span>{page+1}페이지 · {list.data.items.length}건</span><Button kind="outline" disabled={!list.data.hasMore} onClick={()=>setPage(p=>p+1)}>다음</Button></div>}
    </>}
    {contact && <details className="growth-intake">
      <summary>가져오기·수집 설정</summary>
      <div className="growth-intake-body">
        <p className="t-cap">메일에서 수집하거나 직접 가져온 후보의 출처와 연락 맥락을 확인한 뒤 영업으로 연결합니다. 처음 연락하기 전에 담당자와 연락 경로를 확인해 주세요.</p>
        <div className="row wrap">
          <Button kind="outline" onClick={()=>openPanel('research-import')}>발굴 보고서 가져오기</Button>
          <Button kind="outline" onClick={()=>openPanel('import')}>메일·인스타 자료에서 추출</Button>
          {me.role==='admin'&&<Button kind="outline" disabled={busy||api.mode==='demo'} onClick={backfill}>{busy?'가져오는 중…':'기존 메일 500건 확인'}</Button>}
          {!embedded&&!inlineContact&&<Link className="btn btn-outline" to="/sales">수주 파이프라인</Link>}
        </div>
        {me.role==='admin'&&<InstagramContacts onChanged={list.reload} inline={!!inlineContact}/>}
        {notice&&<p role="status" className="growth-notice">{notice}</p>}
      </div>
    </details>}
        </div>
        {inlineContact && selected && <InlineContactPlan key={selected} id={selected} render={inlineContact} onClose={closeContactPlan} onChanged={list.reload} />}
      </div>
    </div>
    {adding&&<GrowthEditor inline={!!inlineContact} kind={kind} initial={null} seed={seed??undefined} channel={channel} onChannelChange={setChannel} onClose={()=>{setAdding(false);setSeed(null)}} onSaved={r=>{setAdding(false);setSeed(null);setSelected(r.id);list.reload()}}/>}
    {selected&&!inlineContact&&<GrowthDetail key={selected} id={selected} channel={channel} onChannelChange={setChannel} onClose={()=>setSelected(null)} onChanged={list.reload} onPlanCandidate={onPlanCandidate}/>}
    {importing&&<ContactImport onClose={()=>setImporting(false)} onSaved={list.reload}/>}
    {researchImporting&&kind!=='content'&&<DiscoveryIntake kind={kind} onClose={()=>setResearchImporting(false)} onChoose={chooseTender} onSaved={list.reload}/>}
    {tenderSearching&&<TenderSearch onClose={()=>setTenderSearching(false)} onChoose={chooseTender}/>}
  </div>
}

interface ChannelSelection { channel: number; onChannelChange: (channel: number) => void }

function InlineContactPlan({ id, render, onClose, onChanged }: {
  id: string
  render: RenderContactPlan
  onClose: () => void
  onChanged: () => void
}) {
  const { api } = useApp()
  const state = useAsync(() => api.getGrowth(id), [id], null)
  const [editing, setEditing] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const editTrigger = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus()
  }, [])
  const refresh = (row: GrowthItem) => {
    if (row.id !== id) return
    state.setData(row)
    onChanged()
  }
  const row = state.data
  const editCandidate = () => {
    editTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEditing(true)
  }
  const closeCandidate = () => {
    setEditing(false)
    requestAnimationFrame(() => {
      if (editTrigger.current?.isConnected) editTrigger.current.focus({ preventScroll: true })
    })
  }
  return <div className="growth-contact-plan" ref={panel} tabIndex={-1}>
    {row && !state.error ? <div {...(editing ? { inert: '' } : {})}>
      <section className="growth-candidate-detail" aria-label="후보 상세 정보">
        <h3 className="t-sub">후보 상세 정보</h3>
        <dl>
          <dt>브랜드·담당자</dt><dd>{[row.document.brand, row.document.name].filter(Boolean).join(' · ') || '미등록'}</dd>
          <dt>연락처</dt><dd>{[row.document.email, row.document.instagram].filter(Boolean).join(' · ') || '미등록'}</dd>
          <dt>고객군·수집 경로</dt><dd>{[row.document.segment, row.document.source].filter(Boolean).join(' · ') || '미등록'}</dd>
          <dt>관리 상태</dt><dd>{row.status}</dd>
          <dt>연락 맥락·확인할 사항</dt><dd className="growth-copy">{row.document.note || '미등록'}</dd>
          <dt>원문·출처 주소</dt><dd className="growth-copy">{row.document.source_url || '미등록'}</dd>
        </dl>
      </section>
      {render(row, { close: onClose, refresh, editCandidate })}
    </div> : <section className="growth-contact-plan-message" aria-label="민간 영업 후보 계획">
        {state.loading ? <p role="status">후보 정보를 불러오는 중…</p> : <p role="alert">{state.error ?? '후보 정보를 찾지 못했습니다.'}</p>}
        <div className="row wrap">
          <Button kind="outline" onClick={onClose}>닫기</Button>
          {!state.loading && <Button kind="outline" onClick={state.reload}>다시 확인</Button>}
        </div>
      </section>}
    {row && editing && <GrowthEditor inline key={row.revision} kind="contact" initial={row} channel={0} onChannelChange={() => undefined}
      onSaved={refresh} onClose={closeCandidate} onPlanCandidate={closeCandidate} contactPlanOpen />}
  </div>
}

function GrowthDetail({id,channel,onChannelChange,onClose,onChanged,onPlanCandidate}:{id:string;onClose:()=>void;onChanged:()=>void;onPlanCandidate?:PlanCandidate}&ChannelSelection){
  const {api,toast}=useApp(),state=useAsync(()=>api.getGrowth(id),[id],null)
  if(state.loading)return <Modal title="자료 열기" onClose={onClose}><p>불러오는 중…</p></Modal>
  if(!state.data||state.error)return <Modal title="자료 열기" onClose={onClose}><p role="alert">{state.error??'자료가 없습니다.'}</p><Button onClick={state.reload}>다시 확인</Button></Modal>
  return <GrowthEditor key={state.data.revision} kind={state.data.kind} initial={state.data} channel={channel} onChannelChange={onChannelChange} onClose={onClose} onSaved={row=>{state.setData(row);onChanged()}} onRemoved={()=>{toast('드랍했습니다. 일주일 뒤 삭제됩니다.');onChanged();onClose()}} onPlanCandidate={onPlanCandidate}/>
}

function GrowthEditor({kind,initial,seed,channel,onChannelChange,onClose,onSaved,onRemoved,onPlanCandidate,contactPlanOpen=false,inline=false}:{kind:GrowthKind;initial:GrowthItem|null;seed?:GrowthDraft;onClose:()=>void;onSaved:(row:GrowthItem)=>void;onRemoved?:()=>void;onPlanCandidate?:PlanCandidate;contactPlanOpen?:boolean;inline?:boolean}&ChannelSelection){
  const {api,me,profiles}=useApp()
  const channelId=useId()
  const [draft,setDraft]=useState<GrowthDraft>(()=>initial?{kind:initial.kind,title:initial.title,owner_id:initial.owner_id,status:initial.status,document:withAllChannels(structuredClone(initial.document)),campaign_id:initial.campaign_id}:seed?structuredClone(seed):newGrowth(kind,me.id))
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[aiBusy,setAiBusy]=useState(false),[aiDirty,setAiDirty]=useState(false)
  const [confirmedSalesId,setConfirmedSalesId]=useState<string|null>(initial?.linked_sales_id??null),[linkNeedsRefresh,setLinkNeedsRefresh]=useState(false)
  const working=busy||aiBusy
  const lock=useRef(false),id=useRef(initial?.id??crypto.randomUUID()),original=useRef(JSON.stringify(seed?newGrowth(kind,me.id):draft))
  const dirty=original.current!==JSON.stringify(draft)||aiDirty,editable=me.active&&(me.role==='admin'||draft.owner_id===me.id)
  const campaigns=useAsync(()=>kind==='content'?api.listMarketingCampaigns():Promise.resolve([]),[kind],[])
  const patch=(p:Partial<GrowthDraft>)=>setDraft(d=>({...d,...p})),doc=(p:Partial<GrowthDocument>)=>patch({document:patchGrowthDocument(draft.document,p)})
  const x=draft.document,v=x.versions?.[channel]
  const channelPatch=(p:Partial<ChannelDraft>)=>doc({versions:x.versions?.map((a,i)=>i===channel?changeChannel(a,p):a)})
  const close=()=>{if(!lock.current&&!aiBusy&&(!dirty||window.confirm('저장하지 않은 변경이 있습니다. 닫을까요?')))onClose()}
  useDraftNavigation(dirty,working)
  const save=async()=>{if(lock.current||aiBusy||linkNeedsRefresh)return;if(aiDirty&&!window.confirm('AI 요청문·결과를 편집 내용에 적용하지 않았습니다. 적용하지 않고 현재 문서만 저장할까요?'))return;const e=validateGrowth(draft);if(e){setError(e);return}lock.current=true;setBusy(true);setError('');try{const versions=draft.kind==='content'&&draft.document.versions?tagContentVersions(draft.title,draft.document.versions):draft.document.versions;const toSave=versions===draft.document.versions?draft:{...draft,document:{...draft.document,versions}};const r=await api.saveGrowth(id.current,toSave,initial?.revision??0);original.current=JSON.stringify(toSave);onSaved(r)}catch(e){setError(friendlyError(e))}finally{lock.current=false;setBusy(false)}}
  // 콘텐츠 글 지우기 (2026-12-23) — 저장된 것 기준 · 서버가 다시 확인
  const keep = initial && kind === 'content' ? textKeepReason(initial) : null
  const removeText = async () => {
    if (!initial || lock.current || aiBusy || !(await ask(`'${initial.title}' 글을 드랍할까요? 일주일 뒤 삭제되고, 그전에는 '드랍한 게시물'에서 되살릴 수 있습니다.`))) return
    lock.current=true;setBusy(true);setError('')
    try { await api.removeText(initial.id);onRemoved?.() }
    catch(e){setError(friendlyError(e))}
    finally{lock.current=false;setBusy(false)}
  }
  const refreshLinked = async () => {
    if (!initial || lock.current || aiBusy) return
    lock.current=true;setBusy(true);setError('')
    try { onSaved(await api.getGrowth(initial.id));setLinkNeedsRefresh(false) }
    catch(e){setError(`영업 연결은 완료됐습니다. 상세 갱신을 다시 확인해 주세요. ${friendlyError(e)}`)}
    finally{lock.current=false;setBusy(false)}
  }
  const openPlan = () => {
    if (!initial || !confirmedSalesId || dirty || lock.current || aiBusy) return
    onPlanCandidate?.(initial, confirmedSalesId)
  }
  const link=async()=>{
    if(!initial||!editable||dirty||lock.current||aiBusy||confirmedSalesId||(kind==='contact'&&initial.status!=='확인'))return
    lock.current=true;setBusy(true);setError('')
    let linked=false
    try{
      const salesId=await api.linkGrowthSales(initial.id,initial.revision)
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(salesId))throw new Error('연결 응답을 확인하지 못했습니다. 자료를 다시 열어 연결 상태를 확인해 주세요.')
      linked=true;setConfirmedSalesId(salesId);setLinkNeedsRefresh(true)
      onSaved(await api.getGrowth(initial.id));setLinkNeedsRefresh(false)
    }catch(e){setError(linked?`영업 연결은 완료됐습니다. 연결 영업 기회는 열 수 있으며, 이 자료를 수정하려면 상세 갱신을 다시 확인해 주세요. ${friendlyError(e)}`:friendlyError(e))}
    finally{lock.current=false;setBusy(false)}
  }
  const input=(label:string,key:keyof GrowthDocument,opts:{type?:string;max?:number;area?:boolean}={})=>{
    const value=String(x[key]??'')
    return <Field label={label} className={opts.area?'full':''}>{opts.area?<textarea className="textarea" rows={4} maxLength={opts.max??10000} value={value} onChange={e=>doc({[key]:e.target.value})}/>:<input className="input" type={opts.type??'text'} maxLength={opts.max??200} value={opts.type==='datetime-local'?koreaDateTimeInput(value):value} onChange={e=>doc({[key]:opts.type==='datetime-local'&&e.target.value?e.target.value+':00+09:00':e.target.value})}/>}</Field>
  }
  const salesAction = initial && kind !== 'content' && (confirmedSalesId
    ? onPlanCandidate ? <Button kind="outline" disabled={working || dirty} onClick={openPlan}>영업 계획 열기</Button> : <Link to={`/sales?id=${confirmedSalesId}`} className="btn btn-outline">연결 영업 기회 보기</Link>
    : editable && !contactPlanOpen && <Button kind="outline" disabled={working || dirty || (kind === 'contact' && initial.status !== '확인')} onClick={link}>영업 기회로 연결</Button>)

  return <GrowthEditorPanel inline={inline} title={initial?draft.title:`새 ${GROWTH_LABELS[kind]}`} onClose={close} wide actions={<><Button kind="ghost" onClick={close} disabled={working}>닫기</Button>{onPlanCandidate && salesAction}{editable&&<Button onClick={save} disabled={working||linkNeedsRefresh}>{busy?'처리 중…':'저장'}</Button>}</>}>
    {error&&<p role="alert" className="growth-error">{error}</p>}
    {kind === 'contact' && <ContactReview draft={draft} linked={!!confirmedSalesId} editable={editable} inline={inline} />}
    <fieldset className="growth-fieldset form-grid" disabled={working||!editable||linkNeedsRefresh}>
      <Field label="제목 *" className="full"><input className="input" maxLength={160} value={draft.title} onChange={e=>patch({title:e.target.value})}/></Field>
      <Field label="수행 회사"><select className="select" value={x.division} onChange={e=>patch({campaign_id:null,document:patchGrowthDocument(x,{division:e.target.value as 'TW'|'AR'})})}><option value="TW">더위클리</option><option value="AR">아트리어</option></select></Field>
      <Field label="담당자"><select className="select" value={draft.owner_id} disabled={me.role!=='admin'} onChange={e=>patch({owner_id:e.target.value})}>{profiles.filter(p=>p.active&&!p.is_agent).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="관리 상태"><select className="select" value={draft.status} onChange={e=>patch({status:e.target.value})}>{GROWTH_STATUSES[kind].map(s=><option key={s}>{s}</option>)}</select></Field>
      {input('원문·출처 주소','source_url',{type:'url',max:2000})}
      {kind==='tender'&&<>{input('공고번호 *','number')}{input('공고 차수 *','round')}{input('발주처 *','agency')}{input('마감 시각 (한국시간)','deadline',{type:'datetime-local'})}<Field label="공고 금액 (원 · 미확인 빈칸)"><input className="input" type="number" min={0} step={1} value={x.amount??''} onChange={e=>doc({amount:e.target.value===''?null:Number(e.target.value)})}/></Field><Field label="참가 조건"><select className="select" value={x.qualification} onChange={e=>doc({qualification:e.target.value})}>{['추가 확인','충족','불충족'].map(s=><option key={s}>{s}</option>)}</select></Field>{input('검토 근거·필요 서류','evidence',{area:true})}</>}
      {kind==='contact'&&<>{input('브랜드','brand')}{input('담당자 이름','name')}{input('이메일','email',{type:'email',max:254})}{input('인스타 계정명','instagram',{max:31})}<Field label="고객군"><select className="select" value={x.segment} onChange={e=>doc({segment:e.target.value})}>{['미분류','브랜드 마케팅','팝업·공간','콘텐츠·광고','공공기관','협력사'].map(s=><option key={s}>{s}</option>)}</select></Field>{input('수집 경로','source')}</>}
      {kind==='content'&&<><Field label="원본 사실·출처 요약 *" className="full"><textarea className="textarea" rows={5} maxLength={20000} value={x.original} onChange={e=>doc({original:e.target.value})}/></Field><Field label="연결 광고 캠페인" className="full"><select className="select" value={draft.campaign_id??''} onChange={e=>patch({campaign_id:e.target.value||null})}><option value="">미연결</option>{campaigns.data.filter(c=>c.brand===(x.division==='TW'?'wkly':'arterior')).map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select>{campaigns.error&&<span role="alert">{campaigns.error}</span>}</Field>
      </>}
    </fieldset>
    {kind==='content'&&<>
      {!editable&&<p className="growth-notice">읽기 전용 · 채널별 내용을 확인할 수 있습니다. 수정은 담당자 또는 관리자에게 요청해 주세요.</p>}
      <div className="growth-channel-tabs" role="tablist" aria-label="콘텐츠 채널">{CHANNELS.map((c,i)=><button type="button" role="tab" id={`${channelId}-${i}`} aria-selected={i===channel} aria-controls={`${channelId}-panel`} tabIndex={i===channel?0:-1} disabled={working} className={`btn ${i===channel?'':'btn-outline'}`} key={c} onClick={()=>onChannelChange(i)} onKeyDown={e=>{
        if(working||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
        e.preventDefault()
        const next=e.key==='Home'?0:e.key==='End'?CHANNELS.length-1:(i+(e.key==='ArrowRight'?1:CHANNELS.length-1))%CHANNELS.length
        onChannelChange(next)
        e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
      }}>{c}</button>)}</div>
      <fieldset id={`${channelId}-panel`} role="tabpanel" aria-labelledby={`${channelId}-${channel}`} className="growth-fieldset form-grid" disabled={working||!editable||linkNeedsRefresh}>
      {v&&<><Field label="채널 제목" className="full"><input className="input" maxLength={300} value={v.title} onChange={e=>channelPatch({title:e.target.value})}/></Field><Field label="채널 본문" className="full"><textarea className="textarea" rows={7} maxLength={10000} value={v.body} onChange={e=>channelPatch({body:e.target.value})}/></Field><Field label="태그"><input className="input" maxLength={500} value={v.tags} onChange={e=>channelPatch({tags:e.target.value})}/></Field><Field label="채널 상태"><select className="select" value={v.status} onChange={e=>channelPatch({status:e.target.value as ChannelDraft['status']})}>{['초안','검수','승인','발행'].map(s=><option key={s} disabled={s==='승인'&&me.role!=='admin'}>{s}</option>)}</select></Field><label className="full row"><input type="checkbox" checked={v.rights} onChange={e=>channelPatch({rights:e.target.checked})}/>이미지·영상·문구 사용 권리 확인</label><Field label="실제 발행 주소"><input className="input" type="url" maxLength={2000} value={v.publication_url} onChange={e=>channelPatch({publication_url:e.target.value})}/></Field><Field label="외부 게시물 ID"><input className="input" maxLength={300} value={v.external_id} onChange={e=>channelPatch({external_id:e.target.value})}/></Field><p className="full t-cap">내용·수행 회사·출처 수정 시 승인이 해제됩니다. 초안 저장 → 관리자 승인 → 실제 게시 후 발행 주소를 기록해 주세요. 게시 승인과 광고비 승인은 별개입니다.</p></>}
      </fieldset>
      {initial&&me.role==='admin'&&v?.channel==='인스타그램'&&<InstagramPublish item={initial} dirty={dirty} onPublished={onSaved}/>}
      {v&&(v.channel==='네이버 블로그'||v.channel==='홈페이지')&&<PublishKit channel={v.channel} title={v.title} body={v.body} tags={v.tags}/>}
    </>}
    <fieldset className="growth-fieldset form-grid" disabled={working||!editable||linkNeedsRefresh}>
      {input(kind==='contact'?'연락 맥락·확인할 사항':'메모·체크리스트','note',{area:true})}
    </fieldset>
    {kind==='tender'&&<aside className="growth-notice"><strong>입찰 전 확인</strong><p>공고 원문·정정 여부, 업종·지역·실적·직접생산 자격, 수행 인력과 원가를 확인하세요. 검색 결과만으로 참가 가능을 확정하지 않습니다.</p><p>가격입찰·방문 제안서·참가 등록·질의 마감이 다를 수 있습니다. 위 마감 시각에는 가장 이른 필수 마감을 넣고, 검토 근거에 각 마감과 제출 방식을 따로 기록하세요.</p><p>영업 연결은 ‘발굴’ 단계이며 입찰 제출이나 수주 확정이 아닙니다. 공고 금액은 계약 매출로 자동 반영하지 않습니다. 메모의 조사 당시 정보는 마감·금액을 편집해도 자동 갱신되지 않습니다. 연결 전에 메모도 최신 원문과 대조하고, 연결 후 영업 상세에 다음 행동과 연락일을 지정하세요.</p></aside>}
    {initial&&<div className="row wrap growth-links">
      {!onPlanCandidate && salesAction}
      {draft.campaign_id&&<Link to={`/review?s=ads&tab=plan&plan=${draft.campaign_id}`} className="btn btn-outline">연결 광고 캠페인</Link>}
      {linkNeedsRefresh&&<Button kind="outline" disabled={working} onClick={refreshLinked}>연결 자료 다시 확인</Button>}
      <small>저장 버전 {initial.revision}{dirty?' · 저장 후 연결 가능':''}</small>
      {kind==='content'&&editable&&onRemoved&&(keep?<small>{keep}</small>:<Button kind="outline" size="sm" disabled={working} onClick={()=>void removeText()}>드랍</Button>)}
    </div>}
    {editable&&<AiAssist disabled={busy||linkNeedsRefresh} onBusyChange={setAiBusy} onDraftChange={setAiDirty} resultScope={v?.channel??kind} task={kind==='contact'?'classify':'write'} context={kind==='content'?`${v?.channel}\n원본: ${x.original}`:JSON.stringify(x)} onResult={text=>kind==='content'?channelPatch({body:text}):doc({note:appendGrowthNote(x.note,text)})}/>}
  </GrowthEditorPanel>
}

function GrowthEditorPanel({ inline, title, actions, children, onClose }: { inline: boolean; title: string; actions: ReactNode; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => { if (inline) panel.current?.focus() }, [inline])
  if (!inline) return <Modal title={title} onClose={onClose} wide actions={actions}>{children}</Modal>
  return <section ref={panel} tabIndex={-1} className="growth-inline-editor" aria-label={title}><header className="growth-heading"><h3>{title}</h3><div className="row wrap">{actions}</div></header>{children}</section>
}

function ContactReview({ draft, linked, editable, inline }: { draft: GrowthDraft; linked: boolean; editable: boolean; inline: boolean }) {
  const { brand, source, source_url, email, segment } = draft.document
  const sourceUrl = source_url?.trim()
  const checks: string[] = []
  if (!brand?.trim()) checks.push('브랜드나 소속을 확인해 주세요.')
  if (!sourceUrl) checks.push('공식 채널, 행사 공지 또는 대화 원문을 출처로 남겨 주세요.')
  if (!segment || segment === '미분류') checks.push('고객군을 지정하면 필요한 제안을 정하기 쉽습니다.')
  if (segment === '팝업·공간') checks.push('행사 일정·장소와 필요한 기획·시공·운영 범위를 확인해 주세요.')
  if (/^(?:no[-_.]?reply|do[-_.]?not[-_.]?reply|notifications?|mailer-daemon|postmaster)(?:[+_.-][^@]*)?@/i.test(email?.trim() ?? '')) {
    checks.push('자동 알림에 쓰이는 주소 형식입니다. 담당자나 공식 문의 채널을 확인해 주세요.')
  } else if (source === '받은 메일') {
    checks.push('메일 발신 이력에서 제안과 관련된 대화나 일정이 있었는지 확인해 주세요.')
  }
  const next = linked ? '연결한 영업 계획에서 제안과 다음 행동을 정할 수 있습니다.'
    : !editable ? '후보 수정과 영업 연결은 담당자 또는 관리자가 할 수 있습니다.'
    : draft.status === '확인' ? '확인 상태로 저장한 뒤 영업 기회로 연결할 수 있습니다.'
    : draft.status === '제외' ? '현재 제외 상태입니다.' : '확인한 후보는 관리 상태를 ‘확인’으로 저장하면 영업 기회로 연결할 수 있습니다.'
  return <aside className="growth-contact-review" aria-label="발굴 근거 점검">
    <div className="row wrap">
      <strong>발굴 근거 점검</strong>
      {!inline && sourceUrl && safeWebUrl(sourceUrl) && <a href={sourceUrl} target="_blank" rel="noreferrer">근거 원문 열기</a>}
    </div>
    {checks.length > 0 && <ul>{checks.map(check => <li key={check}>{check}</li>)}</ul>}
    <p>{next}</p>
  </aside>
}

function ContactImport({onClose,onSaved}:{onClose:()=>void;onSaved:()=>void}){
 const {api,me}=useApp(),[text,setText]=useState(''),[source,setSource]=useState<'받은 메일'|'인스타그램'>('받은 메일'),[rows,setRows]=useState<ContactImportCandidate[]>([]),[result,setResult]=useState(''),[busy,setBusy]=useState(false),[attempted,setAttempted]=useState(false)
 const lock=useRef(false),processed=useRef(''),previewed=useRef(''),known=useRef(new Map<string,ContactImportCandidate>()),saved=useRef(new Set<string>())
 const signature=JSON.stringify([source,text]),dirty=rows.length>0||(!!text.trim()&&processed.current!==signature)
 useDraftNavigation(dirty,busy)
 const close=()=>{if(!lock.current&&(!dirty||window.confirm('저장하지 않은 가져오기 자료가 있습니다. 닫을까요?')))onClose()}
 const changeInput=(nextSource:typeof source,nextText:string)=>{
  if(lock.current||JSON.stringify([nextSource,nextText])===signature)return
  if(attempted&&rows.length&&!window.confirm(`확인이 필요한 후보 ${rows.length}개가 남아 있습니다. 현재 후보 목록을 닫고 자료를 바꿀까요? 이미 저장된 연락처는 유지됩니다.`))return
  setSource(nextSource);setText(nextText);setRows([]);setAttempted(false);setResult('');previewed.current=''
 }
 const preview=()=>{
  if(lock.current)return
  if(attempted&&previewed.current===signature){setResult(rows.length?`확인이 필요한 후보 ${rows.length}개를 유지했습니다. 아래 버튼으로 남은 후보만 다시 확인·저장해 주세요.`:'이 자료에서 선택한 후보는 모두 처리했습니다. 이미 저장된 연락처는 다시 넣지 않습니다.');return}
  try{
   const drafts=contactCandidates(text,source,me.id),next:ContactImportCandidate[]=[]
   let alreadySaved=0
   for(const draft of drafts){const key=contactImportIdentity(draft);if(saved.current.has(key)){alreadySaved++;continue}const candidate={id:known.current.get(key)?.id??crypto.randomUUID(),draft};known.current.set(key,candidate);next.push(candidate)}
   setRows(next);setAttempted(false);previewed.current=signature
   setResult(`${next.length}개 후보 · 최대 50개.${alreadySaved?` 이 창에서 이미 저장한 ${alreadySaved}개는 제외했습니다.`:''} 이름·브랜드는 저장 후 확인해 주세요.`)
  }catch(e){setResult(friendlyError(e))}
 }
 const save=async()=>{
  if(lock.current||!rows.length)return
  lock.current=true;setBusy(true)
  try{
   const outcome=await saveContactImportBatch(rows,api)
   for(const candidate of outcome.saved){const key=contactImportIdentity(candidate.draft);saved.current.add(key);known.current.set(key,candidate)}
   for(const candidate of outcome.pending)known.current.set(contactImportIdentity(candidate.draft),candidate)
   setRows(outcome.pending);setAttempted(true)
   if(!outcome.pending.length)processed.current=signature
   setResult(`${outcome.saved.length}개 저장 확인${outcome.recovered?` (응답 재확인 ${outcome.recovered}개 포함)`:''}, ${outcome.pending.length}개 확인 필요\n${outcome.pending.map(candidate=>`${candidate.draft.title}: ${friendlyError(candidate.error)}`).join('\n')}`)
   onSaved()
  }catch(e){setResult(`처리 결과를 모두 확인하지 못했습니다. 남은 후보는 유지됩니다. ${friendlyError(e)}`)}finally{lock.current=false;setBusy(false)}
 }
 const exclude=(id:string)=>{if(lock.current)return;const next=rows.filter(candidate=>candidate.id!==id);setRows(next);if(attempted&&!next.length)processed.current=signature}
 return <Modal title="연락처 자료 가져오기" onClose={close} wide actions={<><Button kind="ghost" disabled={busy} onClick={close}>닫기</Button><Button disabled={busy||!rows.length} onClick={save}>{busy?'저장·확인 중…':attempted?'남은 후보만 다시 확인·저장':'후보를 검토함에 저장'}</Button></>}><p>업무용으로 보관한 메일 또는 인스타 내보내기 자료를 붙여넣습니다. 추출 후보를 확인한 뒤 저장합니다.</p><Field label="자료 종류"><select className="select" disabled={busy} value={source} onChange={e=>changeInput(e.target.value as typeof source,text)}><option>받은 메일</option><option>인스타그램</option></select></Field><Field label="가져온 텍스트"><textarea className="textarea" rows={7} maxLength={100000} value={text} disabled={busy} onChange={e=>changeInput(source,e.target.value)}/></Field><Button kind="outline" disabled={busy||!text.trim()} onClick={preview}>추출 미리보기</Button>{attempted&&rows.length>0&&<p className="t-cap">저장을 확인한 후보는 제외했습니다. 오류를 확인한 뒤 남은 후보만 재시도하거나 제외해 주세요. 같은 연락처가 이미 있다는 오류는 기존 검토함 항목을 먼저 확인해 주세요.</p>}<ul>{rows.map(candidate=><li key={candidate.id}>{candidate.draft.title} <button type="button" disabled={busy} onClick={()=>exclude(candidate.id)}>제외</button>{attempted&&<small className="growth-error"> {friendlyError(candidate.error)}</small>}</li>)}</ul><p role="status" className="growth-copy">{result}</p></Modal>
}

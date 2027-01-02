// 콘텐츠 제작실 /review (2026-12-22 대표 '편집실을 인트라넷에 만드는걸로 해' · '컨텐츠 제작실에서 광고 집행까지') — 제작 → 배포 → 광고 한 화면
// 2026-12-25 광고·콘텐츠 메뉴를 여기로 합침(대표 '광고 기획 제작 집행 배포 관리 테스트 분석 보고, 소재 제작까지 모두 관장하게'): 대시보드 · 제작 · 검수 · 배포 · 광고 · 리서치. 안쪽 탭은 lib/adsMoved · components/studio/AdsWork
// 2026-12-27 '검수' 단계를 없애고 배포에 합침(대표 '제작소에 검수 페이지가 필요한지 검토 후 삭제 가능하면 삭제해'): 올리기 전에 한 번 보고 누르는 것은 그대로, 화면만 하나로. 예전 주소 s=check 는 배포로
// 제작은 components/studio/StudioMake · 광고는 components/studio/ContentAds, 검수와 게시는 이 파일.
// 왼쪽에서 고르고 오른쪽에서 결정. 완성본은 드라이브 '올리기' 폴더에 넣으면 저절로 올라오고(review-sync), 급하면 여기에 바로 끌어다 놓음.
// 승인 단추는 검수자에게만 보이고 서버도 다시 확인한다. 릴스는 검수자가 '배포하기'로 바로 올리고(2026-12-24), 나머지는 사람이 앱에서 올린 뒤 주소만 남김.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, Film, FolderOpen, Images, Megaphone, Pencil, RefreshCw, Trash2, Upload, X } from 'lucide-react'
import { ask } from '../components/Ask'
import { Shell } from '../components/Shell'
import { Avatar, Badge, Button, Empty, Linkify, ViewTabs, type Tone } from '../components/ui'
import { friendlyError } from '../lib/api'
import { useAction, useApp, useAsync } from '../lib/app'
import { copyText } from '../lib/board'
import { canBook } from '../lib/studio/letterSend'
import { canAdvertise, canDecide, clock, driveFileUrl, driveFolderUrl, filesLabel, filesOf, isReviewer, isVideo, linksOf, MEDIA_NAME, REVIEW_KINDS, REVIEW_TABS, shownAt, spotLabel, statusLabel, uploadProblem, type Review as Item, type ReviewFile, type ReviewKind, type ReviewNote, type ReviewRoles, type ReviewStatus } from '../lib/contentReview'
import { relativeLabel } from '../lib/date'
import { useRouter } from '../lib/router'
import { planMoved } from '../lib/studio/makeTabs'
import { ContentAds } from '../components/studio/ContentAds'
import { StudioTrash } from '../components/studio/StudioTrash'
import { PostedLinks } from '../components/studio/PostedLinks'
import { FirstComment } from '../components/studio/FirstComment'
import { BrandMail } from '../components/studio/BrandMail'
import { PostList, ReelPublish } from '../components/studio/ReelPublish'
import { publishTo } from '../lib/reelPublish'
import { InterviewPost } from '../components/studio/InterviewPost'
import { TrendPost } from '../components/studio/TrendPost'
import { LegalResult } from '../components/studio/LegalResult'
import '../components/studio/Studio.css'
import '../components/studio/Interview.css'
import './Review.css'

const NewsDesk = lazy(() => import('../components/studio/newsroom/NewsDesk'))
const StudioMake = lazy(() => import('../components/studio/StudioMake'))
const CommentDesk = lazy(() => import('../components/studio/CommentDesk'))
const LetterFrame = lazy(() => import('../components/studio/LetterFrame').then(m => ({ default: m.LetterFrame })))
const LetterPost = lazy(() => import('../components/studio/LetterFrame').then(m => ({ default: m.LetterPost })))
const PopupPost = lazy(() => import('../components/studio/PopupPost').then(m => ({ default: m.PopupPost })))
const AdsWork = lazy(() => import('../components/studio/AdsWork'))
const LabDesk = lazy(() => import('../components/studio/LabDesk'))

const TONE: Record<ReviewStatus, Tone> = { '검수 대기': 'yellow', '수정 요청': 'red', 승인: 'green', 게시함: 'gray', 내림: 'gray' }
/** 배포 단계의 탭 이름 (DB 값은 그대로) */
const TAB_NAME: Record<(typeof REVIEW_TABS)[number], string> = { '검수 대기': '확인할 것', '수정 요청': '수정 요청', 승인: '승인', 게시함: '배포완료' }
const ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4'
const StudioPair = lazy(() => import('../components/StudioPair'))
type Step = 'pair' | 'news' | 'board' | 'make' | 'post' | 'lab' | 'ads' | 'research'
const STEPS: { key: Step; label: string; tabs: (typeof REVIEW_TABS)[number][] }[] = [
  { key: 'board', label: '대시보드', tabs: [] }, { key: 'pair', label: 'AI 업무', tabs: [] }, { key: 'news', label: '취재·기사', tabs: [] }, { key: 'make', label: '제작', tabs: [] },
  { key: 'post', label: '배포', tabs: ['검수 대기', '수정 요청', '승인', '게시함'] }, { key: 'lab', label: '분석실', tabs: [] }, { key: 'ads', label: '광고', tabs: [] }, { key: 'research', label: '리서치', tabs: [] },
]

export default function Review() {
  const { api, me, version, bump, toast } = useApp()
  const { query, navigate } = useRouter()
  const { data: list, loading, error, reload } = useAsync(() => api.listReviews(), [api, version], [] as Item[])
  const roles = useAsync(() => api.reviewRoles(), [api, version], { makers: [], reviewers: [] } as ReviewRoles).data
  const id = query.get('id')
  // '광고 기획 · 소재'는 광고 단계의 '기획 자료'로 옮김 (예전 링크)
  const oldPlan = query.get('m') === 'plan'
  useEffect(() => { if (oldPlan) navigate(planMoved(query), { replace: true }) }, [oldPlan, query, navigate])
  const open = list.find(r => r.id === id) ?? null
  const [picked, setTab] = useState<(typeof REVIEW_TABS)[number] | null>(null)
  const [upload, setUpload] = useState<{ files: File[]; of: Item | null } | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [drag, setDrag] = useState(false)
  // 알림에서 바로 열면 그 항목이 든 탭으로
  const step: Step = id ? STEPS.find(s => s.tabs.some(t => t === open?.status))?.key ?? 'post' : oldPlan ? 'ads' : STEPS.find(s => (s.key !== 'pair' || me.role === 'admin') && s.key === (query.get('s') === 'check' ? 'post' : query.get('s')))?.key ?? (['m', 'edit', 'iv', 'week', 'pick'].some(k => query.get(k)) ? 'make' : 'board')
  const tabs = STEPS.find(s => s.key === step)!.tabs
  const tab = picked && tabs.includes(picked) ? picked : open && open.status !== '내림' ? open.status : tabs.find(t => list.some(r => r.status === t)) ?? '검수 대기'
  // 배포 단계의 '댓글': 우리 게시물에 달린 댓글과 자동 답글
  const talk = step === 'post' && !id && query.get('t') === 'comments'
  const desk = tabs.length > 0 && query.get('s') !== 'trash' && !talk
  const shown = list.filter(r => r.status === tab).sort((a, b) => (tab === '게시함' ? shownAt(b).localeCompare(shownAt(a)) : 0))
  // PC 에서는 고르지 않아도 맨 위 항목이 바로 보임 (휴대폰은 목록부터)
  const [wide] = useState(() => window.matchMedia('(min-width: 1000px)').matches)
  const view = open ?? (wide && !id ? shown[0] ?? null : null)
  const go = (next: string | null) => navigate(next ? `/review?id=${next}` : '/review?s=post')
  const trash = !id && query.get('s') === 'trash'
  const tabItems = [...tabs.map(k => ({ key: k as string, label: TAB_NAME[k], count: k === '게시함' ? undefined : list.filter(r => r.status === k).length || undefined })), ...(step === 'post' ? [{ key: 'comments', label: '댓글' }] : [])]
  const pickTab = (k: string) => {
    if (k === 'comments') { setUpload(null); navigate('/review?s=post&t=comments'); return }
    setTab(k as (typeof REVIEW_TABS)[number])
    if (talk) navigate('/review?s=post')
  }
  const editing = step === 'make' && (!!query.get('edit') || !!query.get('iv') || !!query.get('letter') || !!query.get('trend') || !!query.get('story') || !!query.get('popup'))

  const sync = async () => {
    setSyncing(true)
    try {
      const r = await api.syncReviews()
      bump()
      toast(r.added ? `새로 ${r.added}건이 올라왔습니다.` : '드라이브에 새로 올라온 것이 없습니다. 방금 넣었다면 3분쯤 뒤에 다시 눌러 주세요.')
    } catch (e) { toast(friendlyError(e)) } finally { setSyncing(false) }
  }

  return (
    <Shell active="review">
      <div
        className={`rv${desk && (open || upload) ? ' has-open' : ''}${drag ? ' drag' : ''}`} data-no-fold
        onDragOver={e => { if (desk && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true) } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false) }}
        onDrop={e => { if (!desk) return; e.preventDefault(); setDrag(false); const files = [...e.dataTransfer.files]; if (files.length) setUpload(u => ({ files: [...(u?.files ?? []), ...files], of: u?.of ?? null })) }}
      >
        {!editing && <div className="rv-top">
        <header className="rv-head">
          <h1>{trash ? '드랍한 게시물' : '콘텐츠 제작실'}</h1>
          <span className="rv-head-btns">
            {trash ? <Button kind="outline" size="sm" onClick={() => navigate('/review?s=make')}><ArrowLeft size={13} /> 제작실로</Button> : <Button kind="outline" size="sm" onClick={() => { setUpload(null); navigate('/review?s=trash') }}><Trash2 size={13} /> 드랍한 게시물</Button>}
            {desk && <><Button kind="outline" size="sm" disabled={syncing} onClick={() => void sync()}><RefreshCw size={13} /> {syncing ? '확인 중' : '드라이브 확인'}</Button>
            <Button kind="primary" size="sm" onClick={() => setUpload({ files: [], of: null })}><Upload size={13} /> 완성본 올리기</Button></>}
          </span>
        </header>
        {!trash && <ViewTabs label="단계" active={step} onPick={k => { setUpload(null); setTab(null); navigate(`/review?s=${k}`) }} items={STEPS.filter(s => s.key !== 'pair' || me.role === 'admin').map(s => ({ key: s.key, label: s.label, count: s.key === 'post' ? list.filter(r => r.status === '검수 대기' || r.status === '수정 요청').length || undefined : undefined }))} />}
        </div>}
        {!trash && step === 'post' && <ViewTabs<string> label="배포 상태" active={talk ? 'comments' : tab} onPick={pickTab} items={tabItems} />}
        {trash ? <StudioTrash /> : step === 'pair' && me.role === 'admin' ? <Suspense fallback={<Empty>불러오는 중</Empty>}><StudioPair reviews={list} /></Suspense> : step === 'news' ? <Suspense fallback={<Empty>불러오는 중</Empty>}><NewsDesk reviews={list} roles={roles} /></Suspense> : talk ? <Suspense fallback={<Empty>불러오는 중</Empty>}><CommentDesk roles={roles} /></Suspense> : step === 'make' ? <Suspense fallback={<Empty>불러오는 중</Empty>}><StudioMake reviews={list} onUpload={() => { navigate('/review?s=post'); setUpload({ files: [], of: null }) }} /></Suspense> : step === 'lab' ? <Suspense fallback={<Empty>불러오는 중</Empty>}><LabDesk roles={roles} /></Suspense> : step === 'board' || step === 'ads' || step === 'research' ? <Suspense fallback={<Empty>불러오는 중</Empty>}><AdsWork key={step} stage={step} boost={<ContentAds reviews={list} />} /></Suspense> : <div className="rv-cols">
          <section className="rv-list" aria-label="배포 목록">
            {error ? <p className="rv-sub">{error} <button type="button" className="btn btn-outline btn-sm" onClick={reload}>다시 불러오기</button></p>
              : shown.length ? (
                <ul>
                  {shown.map(r => {
                    const files = filesOf(r, r.version)
                    const Icon = files.some(isVideo) || r.kind === '릴스' ? Film : Images
                    return (
                      <li key={r.id} className={r.status === '게시함' ? `rv-sent${r.id === view?.id ? ' on' : ''}` : undefined}>
                        <button type="button" className={`rv-row${r.id === view?.id ? ' on' : ''}`} aria-current={r.id === view?.id || undefined} onClick={() => { setUpload(null); setTab(tab); go(r.id) }}>
                          <Icon size={18} aria-hidden="true" />
                          <span><b>{r.title}</b><span className="rv-sub"><span>{r.kind}</span>{files.length > 0 && <> · <span>{filesLabel(files)}</span></>}{r.version > 1 && <> · <span>{r.version}번째 버전</span></>} · <span>{relativeLabel(shownAt(r))}</span></span></span>
                          {r.status === '게시함' && <Badge tone={statusLabel(r) === '일부 배포' ? 'yellow' : 'gray'}>{statusLabel(r)}</Badge>}
                        </button>
                        {r.status === '게시함' && <PostedLinks item={r} onMore={() => { setUpload(null); setTab(tab); go(r.id) }} />}
                      </li>
                    )
                  })}
                </ul>
              ) : <Empty>{loading ? '불러오는 중' : tab === '검수 대기' ? '확인할 것이 없습니다.' : `${tab === '게시함' ? '배포한 콘텐츠가' : `'${TAB_NAME[tab]}' 항목이`} 없습니다.`}</Empty>}
            {me.role === 'admin' && tab === '검수 대기' && <Roles roles={roles} />}
          </section>
          <section className="rv-main" aria-label="고른 콘텐츠">
            {upload ? <UploadForm key={upload.of?.id ?? 'new'} start={upload.files} of={upload.of} onClose={() => setUpload(null)} onDone={next => { setUpload(null); setTab(null); go(next) }} />
              : view ? <Detail key={`${view.id}-${view.version}`} item={view} roles={roles} onBack={() => go(null)} onUpload={() => setUpload({ files: [], of: view })} onMoved={() => setTab(null)} />
              : id && !loading ? <Empty>지웠거나 찾을 수 없는 항목입니다.</Empty>
              : <div className="rv-guide"><b>목록에서 하나를 고르세요.</b><span>완성본은 드라이브 보관 폴더의 '콘텐츠 검수함 (인트라넷) › 올리기' 안에 제목으로 폴더를 만들어 넣으면 15분 안에 올라옵니다. 게시 문구는 같은 폴더의 '글.txt'에 적습니다.</span><span>파일을 이 화면에 끌어다 놓아도 됩니다.</span></div>}
          </section>
        </div>}
      </div>
    </Shell>
  )
}

function Detail({ item, roles, onBack, onUpload, onMoved }: { item: Item; roles: ReviewRoles; onBack: () => void; onUpload: () => void; onMoved: (s: '승인' | '수정 요청' | '게시함') => void }) {
  const { api, me, profiles, toast, version: turn } = useApp()
  const { navigate, query } = useRouter()
  const { run, busy } = useAction()
  // 제작 탭에서 만든 것이면 거기서 바로 이어 고침
  const made = useAsync(() => api.studioOfReview(item.id), [api, item.id], null as string | null).data
  const article = useAsync(() => api.articleOfReview(item.id), [api, item.id], null).data
  const letter = useAsync(() => (item.kind === '뉴스레터' ? api.letterOfReview(item.id) : Promise.resolve(null)), [api, item.id, item.kind], null).data
  const letterDoc = letter?.sent_doc ?? null
  const trend = useAsync(() => (item.kind === '홈페이지' ? api.trendOfReview(item.id) : Promise.resolve(null)), [api, item.id, item.kind], null).data
  const story = useAsync(() => (item.kind === '홈페이지' ? api.storyOfReview(item.id) : Promise.resolve(null)), [api, item.id, item.kind], null).data
  const popup = useAsync(() => (item.kind === '홈페이지' ? api.popupOfReview(item.id) : Promise.resolve(null)), [api, turn, item.id, item.kind], null).data, things = popup?.item_review_id === item.id
  const fixAt = popup ? `/review?m=${things ? 'item' : 'popup'}&popup=${popup.id}` : story ? `/review?m=article&story=${story.id}` : trend ? `/review?m=trend&trend=${trend.id}` : letter ? `/review?m=letter&letter=${letter.id}` : made ? `/review?edit=${made}` : article ? `/review?m=interview&iv=${article.interview_id}&t=${article.home_review_id === item.id ? 'home' : 'feed'}` : null
  const homeDoc = article?.home_review_id === item.id ? article.home_doc : null
  const [version, setVersion] = useState(item.version)
  const files = useMemo(() => filesOf(item, version), [item, version])
  const [at, setAt] = useState(0)
  const file = files[Math.min(at, files.length - 1)] as ReviewFile | undefined
  const video = useRef<HTMLVideoElement>(null)
  const jump = useRef<number | null>(null)
  const [fixing, setFixing] = useState(false)
  const [fix, setFix] = useState('')
  const [body, setBody] = useState('')
  const [spot, setSpot] = useState(true)
  const [sec, setSec] = useState(0)
  const [url, setUrl] = useState('')
  // 채널에 올린 기록은 PostList 가 보이고, 그 밖의 주소는 여기 목록에
  const more = linksOf(item).filter(l => !item.posts?.some(p => p.url === l.url))
  const top = useRef<HTMLElement>(null)
  // 휴대폰에서 긴 목록 아래쪽을 눌러도 위에서부터 보이게
  useEffect(() => { if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView() }, [])
  const now = item.version === version
  const may = canDecide(me, roles, item) && now
  const name = (u: string | null) => profiles.find(p => p.id === u)?.name ?? '드라이브'
  const notes = item.notes.filter(n => n.version === version)
  // 고친 버전을 볼 때 무엇을 고쳐 달라고 했는지 바로 보이게
  const asked = version > 1 ? [...item.notes].reverse().find(n => n.version === version - 1 && n.kind === '수정 요청') : undefined

  const show = (n: ReviewNote) => {
    const i = files.findIndex(f => f.id === n.file_id)
    if (i < 0) return
    if (n.at_sec != null && i === at && video.current) { video.current.pause(); video.current.currentTime = n.at_sec } else { jump.current = n.at_sec; setAt(i) }
  }
  const slot = item.slots?.find(s => !s.studio_id && !s.job_id && ['확인 대기', '승인'].includes(s.status)), slotAt = slot ? `${slot.day.slice(5).replace('-', '.')} ${slot.hm}` : ''
  const [legal, setLegal] = useState(false)
  const decide = async (ok: boolean) => {
    if (await run(async () => { if (ok) await api.legalOk(item.id, item.version); await api.decideReview(item.id, item.version, ok, ok ? '' : fix) }, ok ? '승인했습니다.' : '수정 요청을 보냈습니다.')) { setFixing(false); setFix(''); onMoved(ok ? '승인' : '수정 요청') }
  }
  const say = async () => {
    const t = file && isVideo(file) && spot ? Math.round(sec * 10) / 10 : null
    if (await run(() => api.noteReview(item.id, version, body, spot && file && item.kind !== '뉴스레터' ? file.id : null, t), '의견을 남겼습니다.')) setBody('')
  }
  // 영상 하나짜리 릴스는 세 채널에, 사진 피드는 인스타그램에 검수자가 여기서 바로 올린다
  const canPublish = now && isReviewer(me, roles) && publishTo(item.kind, files).length > 0 && (item.status !== '검수 대기' || may)
  const pub = canPublish && item.status === '검수 대기' && query.get('pub') === '1'
  // 관리자의 레터 확인은 '확인하고 월요일 10시에 보내기' 하나로(그 단추가 승인까지 적음)
  const books = !!letterDoc && me.role === 'admin' && canBook(letter!.id, Date.now())
  const save = async (f: ReviewFile) => {
    try {
      const a = document.createElement('a')
      a.href = await api.reviewFileUrl(f, true)
      a.download = f.name
      a.click()
    } catch (e) { toast(friendlyError(e)) }
  }
  // 게시할 때: 휴대폰은 공유 창(인스타그램 · 사진에 저장), PC 는 한꺼번에 받기
  const [pack, setPack] = useState<File[] | null>(null)
  const [packing, setPacking] = useState(false)
  const all = files.filter(f => f.path)
  const takeAll = async () => {
    setPacking(true)
    try {
      let got = pack
      if (!got) {
        got = []
        for (const f of all) got.push(new File([await (await fetch(await api.reviewFileUrl(f))).blob()], f.name, { type: f.mime }))
        setPack(got)
      }
      if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: got })) {
        try { await navigator.share({ files: got }) } catch (e) {
          const why = e instanceof DOMException ? e.name : ''
          if (why === 'NotAllowedError') toast('준비됐습니다. 한 번 더 눌러 주세요.'); else if (why !== 'AbortError') throw e
        }
        return
      }
      for (const f of got) {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(f); a.download = f.name; a.click()
        await new Promise(ok => window.setTimeout(ok, 400))
        URL.revokeObjectURL(a.href)
      }
    } catch (e) { toast(friendlyError(e)) } finally { setPacking(false) }
  }
  const posted = async () => {
    if (item.status === '승인' && !url.trim() && item.kind !== '뉴스레터' && !(await ask('게시물 주소 없이 표시할까요? 주소를 적으면 올린 게시물 그대로 광고할 수 있습니다. 주소는 나중에도 적을 수 있습니다.'))) return
    if (await run(() => api.postedReview(item.id, url), '배포완료로 표시했습니다.')) onMoved('게시함')
  }
  const addPost = async () => { if (await run(() => api.addPost(item.id, url), '주소를 적었습니다.')) setUrl('') }
  const remove = async () => {
    if (!(await ask(`'${item.title}'을 드랍할까요? 일주일 뒤 삭제되고, 그전에는 '드랍한 게시물'에서 되살릴 수 있습니다.`))) return
    if (await run(() => api.removeReview(item.id), '드랍했습니다. 일주일 뒤 삭제됩니다.')) onBack()
  }

  return (
    <article className="rv-detail" ref={top}>
      <header>
        <button type="button" className="icon-btn rv-back" onClick={onBack} aria-label="목록으로"><ArrowLeft size={18} /></button>
        <h2>{item.title}</h2>
        <Badge tone={statusLabel(item) === '일부 배포' ? 'yellow' : TONE[item.status]}>{statusLabel(item)}</Badge>
        {item.version > 1 && (
          <select className="select rv-ver" aria-label="버전" value={version} onChange={e => { setVersion(Number(e.target.value)); setAt(0) }}>
            {Array.from({ length: item.version }, (_, i) => item.version - i).map(v => <option key={v} value={v}>{v === item.version ? `지금 버전 (${v})` : `${v}번째 버전`}</option>)}
          </select>
        )}
      </header>
      <div className="rv-body">
        <div className="rv-view">
          {letter && letterDoc && version === item.version ? <Suspense fallback={<Empty>불러오는 중</Empty>}><LetterFrame doc={letterDoc} issue={letter.id} /></Suspense> : file ? <Media key={file.id} file={file} video={video} jump={jump} onTime={setSec} /> : <Empty>{item.status === '게시함' ? '제작실 밖에서 올린 콘텐츠라 파일이 없습니다. 게시물 주소로 열어 주세요.' : '파일이 없습니다.'}</Empty>}
          {files.length > 1 && (
            <nav className="rv-pages" aria-label="사진 넘기기">
              <button type="button" className="icon-btn" aria-label="앞 사진" disabled={at === 0} onClick={() => setAt(at - 1)}><ChevronLeft size={18} /></button>
              <span>{at + 1} / {files.length}</span>
              <button type="button" className="icon-btn" aria-label="다음 사진" disabled={at >= files.length - 1} onClick={() => setAt(at + 1)}><ChevronRight size={18} /></button>
            </nav>
          )}
        </div>
        <div className="rv-side">
          {letter && letterDoc && now && ['검수 대기', '승인', '게시함'].includes(item.status) && <section><h3>메일 발송</h3><Suspense fallback={null}><LetterPost key={`${item.id}-${item.version}`} doc={letterDoc} issue={letter.id} review={item.id} version={item.version} open={item.status !== '게시함'} onDone={() => onMoved('승인')} /></Suspense></section>}
          {/* '배포하기'로 들어오면 올리는 칸이 맨 위에 (글은 그 칸에서 고친다) */}
          {pub ? <section><h3>배포</h3><ReelPublish key={item.id} item={item} start onPosted={() => onMoved('게시함')} /></section> : <section>
            <h3>게시 문구 {item.caption && <Button kind="outline" size="sm" onClick={() => void copyText(item.caption).then(ok => toast(ok ? '게시 문구를 복사했습니다.' : '복사하지 못했습니다. 글을 직접 선택해 주세요.'))}><Copy size={13} /> 복사</Button>}</h3>
            <p className="rv-cap">{item.caption || <span className="rv-sub">적힌 문구가 없습니다.</span>}</p>
          </section>}
          {(item.kind === '피드' || item.kind === '릴스') && <FirstComment key={`${item.id}-${item.comment?.status}-${item.comment?.body}`} item={item} reviewer={isReviewer(me, roles)} />}
          {/* 한 주 편성에 이어 둔 편: 여기서 승인만 하면 정한 시각에 올라가지 않으니 편성으로 안내 */}
          {slot && !pub && item.status !== '게시함' && <section>
            <h3>한 주 편성</h3>
            <p className="rv-sub rv-how">{slot.status === '승인' ? `${slotAt}에 올라갑니다.` : `${slotAt} 자리에 있습니다. 편성에서 배포를 눌러야 그 시각에 올라갑니다.`}</p>
            <Button kind={slot.status === '확인 대기' && may ? 'primary' : 'outline'} size="sm" onClick={() => navigate(`/review?s=make&of=${slot.day}&open=${slot.id}`)}>편성에서 보기</Button>
          </section>}
          {item.mail && <BrandMail key={`${item.id}-${item.mail.version}-${item.mail.status}`} item={item} reviewer={isReviewer(me, roles)} front={query.get('part') === 'mail'} />}
          <section>
            <h3>의견과 기록</h3>
            {asked && <p className="rv-asked"><b>지난 수정 요청</b> {asked.body}</p>}
            <ul className="rv-notes">
              {notes.map(n => {
                const where = spotLabel(n, files)
                return (
                  <li key={n.id}>
                    <Avatar name={name(n.user_id)} size="xs" />
                    <div>
                      <span className="rv-sub"><b>{name(n.user_id)}</b> {n.kind !== '의견' && <span>{n.kind === '올림' ? '올렸습니다' : n.kind === '게시' ? '배포완료로 표시했습니다' : n.kind === '승인' ? '승인했습니다' : '수정을 요청했습니다'}</span>} <span>{relativeLabel(n.created_at)}</span></span>
                      {(where || n.body) && <p>{where && <button type="button" className="rv-spot" onClick={() => show(n)}>{where}</button>} <Linkify text={n.body} /></p>}
                    </div>
                  </li>
                )
              })}
            </ul>
            <form className="rv-say" onSubmit={e => { e.preventDefault(); void say() }}>
              <textarea className="input" rows={2} maxLength={2000} value={body} placeholder="의견을 적어 주세요" aria-label="의견" onChange={e => setBody(e.target.value)} />
              <div>
                {file && item.kind !== '뉴스레터' && <label><input type="checkbox" checked={spot} onChange={e => setSpot(e.target.checked)} /> <span>{isVideo(file) ? `지금 장면 ${clock(sec)}에` : `${at + 1}번째 사진에`}</span></label>}
                <Button kind="outline" size="sm" type="submit" disabled={busy || !body.trim()}>의견 남기기</Button>
              </div>
            </form>
          </section>
          {(item.status === '승인' || item.status === '게시함') && now && (
            <section>
              <h3>게시</h3>
              {canPublish && <ReelPublish key={item.id} item={item} start={query.get('pub') === '1'} onPosted={() => onMoved('게시함')} />}
              {!canPublish && !!item.posts?.length && <PostList posts={item.posts} />}
              {more.length > 0 && <ul className="rv-places">{more.map(l => <li key={l.url}>
                <span><b>{l.media ? MEDIA_NAME[l.media] : '게시물'}</b>{l.label && <span>{l.label}</span>}</span>
                <a className="rv-link" href={l.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 게시물 열기</a>
                {(l.id ? me.role === 'admin' || l.created_by === me.id : item.status === '게시함') && <button type="button" className="icon-btn" disabled={busy} aria-label={`${l.media ? MEDIA_NAME[l.media] : '게시물'} ${l.label} 주소 빼기`} title="주소 빼기" onClick={() => void (l.id ? run(() => api.dropPost(l.id!), '주소를 뺐습니다.') : run(() => api.postedReview(item.id, ''), '주소를 뺐습니다.'))}><X size={14} /></button>}
              </li>)}</ul>}
              {canPublish && item.status === '승인' && <p className="rv-sub rv-how">직접 올렸으면 게시물 주소만 적어 주세요.</p>}
              {!canPublish && !things && item.status === '승인' && all.length > 0 && <p className="rv-sub rv-how">{item.kind === '뉴스레터' ? '위 메일 발송 칸에서 보내면 저절로 배포완료로 바뀝니다. 웹에서 보는 주소가 있으면 적어 주세요.' : item.kind === '홈페이지' ? '사진을 받고 글을 옮겨 홈페이지에 올린 뒤, 게시물 주소를 적어 주세요.' : '파일을 받고 게시 문구를 복사해 인스타그램에 올린 뒤, 게시물 주소를 적어 주세요.'}</p>}
              {item.status === '승인' && item.kind === '홈페이지' && <p className="rv-sub rv-how"><Button kind="primary" size="sm" onClick={() => navigate('/review?m=home')}>홈페이지에 저절로 올리기</Button> 직접 올리려면 아래 순서대로 하세요.</p>}
              {item.status === '승인' && homeDoc && <InterviewPost doc={homeDoc} />}
              {item.status === '승인' && trend?.home_doc && <TrendPost doc={trend.home_doc} />}
              {(item.status === '승인' || things) && popup && <Suspense fallback={null}><PopupPost key={popup.id} row={popup} part={things ? 'item' : 'home'} open={item.status === '승인'} onDone={async first => { if (await run(() => api.postedReview(item.id, first), '배포완료로 표시했습니다.')) onMoved('게시함') }} /></Suspense>}
              {all.length > 0 && item.kind !== '뉴스레터' && <Button kind="outline" size="sm" disabled={packing} onClick={() => void takeAll()}><Download size={13} /> {packing ? '준비하는 중' : all.length > 1 ? `파일 ${all.length}개 모두 받기` : '파일 받기'}</Button>}
              {!things && <div className="rv-post">
                <input className="input" type="url" inputMode="url" value={url} placeholder={item.status === '게시함' ? '다른 매체에도 올렸으면 그 주소' : '게시물 주소 (https://)'} aria-label="게시물 주소" onChange={e => setUrl(e.target.value)} />
                {item.status === '승인' ? <Button kind={canPublish || letterDoc ? 'outline' : 'primary'} disabled={busy} onClick={() => void posted()}>배포완료로 표시</Button> : <Button kind="outline" disabled={busy || !url.trim()} onClick={() => void addPost()}>주소 더하기</Button>}
              </div>}
            </section>
          )}
          <div className="rv-more">
            {fixAt && ['검수 대기', '수정 요청'].includes(item.status) && now && <Button kind={item.status === '수정 요청' ? 'primary' : 'outline'} size="sm" onClick={() => navigate(fixAt)}><Pencil size={13} /> 제작에서 고치기</Button>}
            {canAdvertise(item) && now && <Button kind="outline" size="sm" onClick={() => navigate(`/review?s=ads&new=${item.id}`)}><Megaphone size={13} /> 광고 만들기</Button>}
            {file?.path && item.kind !== '뉴스레터' && !(all.length === 1 && (item.status === '승인' || item.status === '게시함') && now) && <Button kind="outline" size="sm" onClick={() => void save(file)}><Download size={13} /> {files.length > 1 ? '이 파일 받기' : '파일 받기'}</Button>}
            {item.drive_folder_id && <a className="btn btn-outline btn-sm" href={driveFolderUrl(item.drive_folder_id)} target="_blank" rel="noreferrer"><FolderOpen size={13} /> 드라이브 폴더</a>}
            {!fixAt && ['검수 대기', '수정 요청'].includes(item.status) && now && <Button kind="outline" size="sm" onClick={onUpload}><Upload size={13} /> 고친 버전 올리기</Button>}
            {item.status !== '게시함' && (me.role === 'admin' || item.created_by === me.id) && <Button kind="outline" size="sm" disabled={busy} onClick={() => void remove()}><Trash2 size={13} /> 드랍</Button>}
          </div>
        </div>
      </div>
      {may && item.status === '검수 대기' && !pub && !books && <LegalResult target={`review:${item.id}`} stamp={`${item.version}`} onReady={setLegal} />}
      {may && (item.status === '검수 대기' || item.status === '승인') && (
        <footer className="rv-decide">
          {fixing ? (
            <>
              <textarea className="input" rows={3} autoFocus maxLength={2000} value={fix} placeholder="고칠 점을 적어 주세요" aria-label="고칠 점" onChange={e => setFix(e.target.value)} />
              <Button kind="outline" onClick={() => setFixing(false)}>취소</Button>
              <Button kind="primary" disabled={busy || !fix.trim()} onClick={() => void decide(false)}>수정 요청 보내기</Button>
            </>
          ) : (
            <>
              <Button kind="outline" disabled={busy} onClick={() => setFixing(true)}>수정 요청</Button>
              {item.status === '검수 대기' && !pub && !books && <Button kind="primary" disabled={busy || !legal} onClick={() => void decide(true)}><Check size={16} /> 승인</Button>}
            </>
          )}
        </footer>
      )}
    </article>
  )
}

function Media({ file, video, jump, onTime }: { file: ReviewFile; video: React.RefObject<HTMLVideoElement>; jump: React.MutableRefObject<number | null>; onTime: (s: number) => void }) {
  const { api } = useApp()
  const [src, setSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(file.path ? null : '파일이 커서 미리보기가 없습니다.')
  useEffect(() => {
    onTime(0)
    if (!file.path) return
    let alive = true
    api.reviewFileUrl(file).then(u => alive && setSrc(u)).catch(e => alive && setError(friendlyError(e)))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, file.id])
  if (error) return <div className="rv-media none"><p>{error}</p>{file.drive_file_id && <a className="btn btn-outline btn-sm" href={driveFileUrl(file.drive_file_id)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 드라이브에서 보기</a>}</div>
  if (!src) return <div className="rv-media none" aria-busy="true"><p>불러오는 중</p></div>
  return (
    <div className="rv-media">
      {isVideo(file)
        ? <video ref={video} src={src} controls playsInline preload="metadata" aria-label={file.name} onError={() => setError('이 영상을 열지 못했습니다.')} onTimeUpdate={e => onTime(e.currentTarget.currentTime)} onSeeked={e => onTime(e.currentTarget.currentTime)} onLoadedMetadata={e => { if (jump.current != null) { e.currentTarget.currentTime = jump.current; jump.current = null } }} />
        : <img src={src} alt={file.name} onError={() => setError('이 사진을 열지 못했습니다.')} />}
    </div>
  )
}

function UploadForm({ start, of, onClose, onDone }: { start: File[]; of: Item | null; onClose: () => void; onDone: (id: string) => void }) {
  const { api, toast } = useApp()
  const { run, busy } = useAction()
  const [files, setFiles] = useState<File[]>(start)
  const [title, setTitle] = useState(of?.title ?? '')
  const [kind, setKind] = useState<ReviewKind | null>(of?.kind ?? null)
  const [caption, setCaption] = useState(of?.caption ?? '')
  const [step, setStep] = useState(0)
  const seen = useRef(start)
  // 이 창이 열린 채로 화면에 더 끌어다 놓은 것
  useEffect(() => {
    if (seen.current === start) return
    const more = start.slice(seen.current.length)
    seen.current = start
    setFiles(f => [...f, ...more])
  }, [start])
  const auto: ReviewKind = files.some(f => f.type.startsWith('video/')) ? '릴스' : '피드'
  const problem = uploadProblem(title, files)
  const send = async () => {
    if (problem) { toast(problem); return }
    const id = of?.id ?? crypto.randomUUID()
    if (await run(() => api.submitReview({ id, version: (of?.version ?? 0) + 1, title: title.trim(), kind: kind ?? auto, caption, files }, setStep), '올렸습니다.')) onDone(id)
  }
  return (
    <form className="rv-up" onSubmit={e => { e.preventDefault(); void send() }}>
      <h2>{of ? '고친 버전 올리기' : '완성본 올리기'}</h2>
      <label className="rv-drop"><Upload size={18} aria-hidden="true" /><span>사진이나 영상을 고르거나 끌어다 놓으세요</span><span className="rv-sub">JPG, PNG, WEBP, MP4 · 한 개 100MB까지</span><input type="file" multiple accept={ACCEPT} disabled={busy} onChange={e => { const more = [...(e.target.files ?? [])]; e.target.value = ''; setFiles(f => [...f, ...more]) }} /></label>
      {files.length > 0 && (
        <ol className="rv-files">
          {files.map((f, i) => <li key={`${f.name}-${i}`}><span>{f.name}</span><span className="rv-sub">{(f.size / 1e6).toFixed(1)}MB</span><button type="button" className="icon-btn" aria-label={`${f.name} 빼기`} disabled={busy} onClick={() => setFiles(files.filter((_, x) => x !== i))}><X size={14} /></button></li>)}
        </ol>
      )}
      <label>제목<input className="input" value={title} maxLength={80} onChange={e => setTitle(e.target.value)} /></label>
      <label>종류<select className="select" value={kind ?? auto} onChange={e => setKind(e.target.value as ReviewKind)}>{REVIEW_KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
      <label>게시 문구<textarea className="input" rows={7} maxLength={5000} value={caption} onChange={e => setCaption(e.target.value)} /></label>
      {files.length > 0 && problem && <p className="rv-sub" role="status">{problem}</p>}
      <div className="rv-up-btns"><Button kind="outline" disabled={busy} onClick={onClose}>취소</Button><Button kind="primary" type="submit" disabled={busy || !!problem}>{busy ? `올리는 중 ${Math.min(step + 1, files.length)} / ${files.length}` : '올리기'}</Button></div>
    </form>
  )
}

/** 관리자만: 만드는 사람 · 검수자 고르기 */
function Roles({ roles }: { roles: ReviewRoles }) {
  const { api, profiles } = useApp()
  const { run, busy } = useAction()
  const people = profiles.filter(p => p.active && !p.is_agent)
  const flip = (k: 'makers' | 'reviewers', id: string) => void run(() => api.saveReviewRoles({ ...roles, [k]: roles[k].includes(id) ? roles[k].filter(x => x !== id) : [...roles[k], id] }), '담당을 저장했습니다.')
  return (
    <details className="rv-roles">
      <summary>담당 정하기</summary>
      {([['reviewers', '검수자', '승인과 수정 요청을 하고 알림을 받습니다. 관리자는 늘 할 수 있습니다.'], ['makers', '만드는 사람', '드라이브로 올라온 것의 결과 알림을 받습니다.']] as const).map(([k, label, help]) => (
        <fieldset key={k} disabled={busy}>
          <legend>{label}</legend>
          <p className="rv-sub">{help}</p>
          <div>{people.map(p => <label key={p.id}><input type="checkbox" checked={roles[k].includes(p.id)} onChange={() => flip(k, p.id)} /> <span>{p.name}</span></label>)}</div>
        </fieldset>
      ))}
    </details>
  )
}

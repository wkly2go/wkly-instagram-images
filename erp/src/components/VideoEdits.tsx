// 영상 편집 요청 (2026-11-27 대표 지시 '인트라넷에서 명령을 내려 완성 · 폰으로도 사용 가능 · 완전 자동')
// 광고·콘텐츠 › 콘텐츠·배포 › 영상 편집 (팀원 모두)
// ① 드라이브 촬영 폴더와 틀을 골라 요청 (영상은 올리지 않음) ② 항상 켜 둔 맥이 편집 ③ 완성본은 드라이브 '편집본' 폴더 + 여기서 미리보기 · 내려받기
// 2026-12-23 대표 '릴스 퀄리티가 너무 낮아' → 대사 · AI 목소리 · 기존 인스타 릴스 모양 제목 (tools/video-worker/reel)
// 2026-12-23 대표 '시작멘트 · 브랜드 소개 · 공간소개 · 마지막멘트' → 순서를 고정하고, 만들기 전에 멘트를 보고 고친다 (끌 수 있음)
// 2026-12-25 대표 '여백을 만들지 마 다른 컨템츠 넣어' · '완성한 자료는 오른쪽에 배치해' → 넓으면 두 칸: 왼쪽 만드는 중 · 요청 · 채널 연결, 오른쪽 완성한 영상(커버 · 재생 · 배포하기 · 목록) · 최근 배포 조회. 좁으면 만드는 중 · 완성한 영상 · 요청 순서로 쌓고 줄을 펼침
// 2026-12-24 대표 '2안만 사용해' → 질문으로 여는 59초 릴스(form 'two')로만 만들고, 커버는 여러 장 가운데 고른다 (studio/CoverPicker.tsx). 예전 '왓츠 아이템' 요청은 그대로 열리고 고칠 수 있음
import { useEffect, useMemo, useRef, useState } from 'react'
import { Clapperboard, Download, RefreshCw, RotateCcw, Send, SquarePen, Trash2, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { dateTimeLabel } from '../lib/date'
import { VIDEO_SECONDS, VIDEO_TEMPLATES, folderLabel, failHelp, folderMismatch, lastMade, remakable, roleLabel, scriptOf, scriptProblem, scriptSeconds, secondsLabel, videoInputProblem, videoMadeLine, workerState, type VideoCover, type VideoEditInput, type VideoEditJob, type VideoPlan, type VideoSourceFolder } from '../lib/videoEditsApi'
import { PostedLinks } from './studio/PostedLinks'
import { isReviewer, releaseOf, statusLabel, type Review, type ReviewRoles } from '../lib/contentReview'
import { canRemoveVideo } from '../lib/studio/trash'
import { SERIES } from '../lib/studio/reelSeries'
import { LabNote } from './studio/LabNote'
import { PACE, ruleOf } from '../lib/studio/makeRules'
import { canRemoveTemplate, reelBody, withReel, type ReelTemplate } from '../lib/studio/templates'
import { useRouter } from '../lib/router'
import { pickCover } from '../lib/studio/reelCovers'
import { openPlan, type ReelPlan } from '../lib/studio/reelEdit'
import { useWide } from '../lib/useWide'
import { ask } from './Ask'
import { CoverFields, CoverPicker, useCoverPhotos } from './studio/CoverPicker'
import { ChannelSetup } from './studio/ChannelSetup'
import { MANUAL_LIMIT, isManual, manualAgain, manualLines, manualScenes, manualSeries } from '../../supabase/functions/video-worker/manual.ts'
import { RecentResults } from './studio/RecentResults'
import { SaveTemplate } from './studio/SaveTemplate'
import { Button, SectionHead } from './ui'
import { hasWords } from '../lib/nfc'
import './VideoEdits.css'

/** 새 릴스는 모두 확정 디자인으로 (2026-12-26 대표 '제작소의 모든 디자인은 오늘 완성한 디자인으로'). 시리즈 없이 요청하는 길을 되살리지 말 것 */
const inSeries = (f: VideoEditInput, key?: typeof SERIES[number]['key']): VideoEditInput => (f.look?.series ? f : { ...f, look: { ...f.look, series: key ?? 'curation' } })
const EMPTY: VideoEditInput = { title: '', source_folder: '', template: 'cuts', instructions: '', target_seconds: 30, review_script: true, look: { series: 'curation', manual: true } }
const gb = (n: number | null) => (n == null ? '' : n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.max(1, Math.round(n / 1e6))}MB`)

/** '제작 규칙' 창에서 고른 시리즈로 열기 (/review?m=video&series=spot) */
const startOf = (s: string | null): VideoEditInput => s === 'curation' || s === 'tips' || s === 'spot' ? { ...EMPTY, target_seconds: ruleOf(s).seconds ?? 30, look: { series: s, manual: true } } : EMPTY

export function VideoEdits({ reviews }: { reviews: Review[] }) {
  const { api, me, version, bump, toast } = useApp()
  const { navigate, query } = useRouter()
  const jobs = useAsync<VideoEditJob[]>(() => api.videoJobs().catch(() => []), [api, version], [])
  const folders = useAsync<VideoSourceFolder[]>(() => api.videoFolders().catch(() => []), [api, version], [])
  const seen = useAsync<string | null>(() => api.videoWorkerSeen().catch(() => null), [api, version], null)
  // 배포하기(2026-12-24 대표): 검수자면 '배포하기', 아니면 '검수 올리기'. 목록에서 바로 보이게 한 번만 받는다
  const [all, setAll] = useState(false)
  const roles = useAsync<ReviewRoles | null>(() => api.reviewRoles().catch(() => null), [api, version], null)
  const templates = useAsync<ReelTemplate[]>(() => api.studioTemplates('reel'), [api, version], [])
  const [form, setForm] = useState<VideoEditInput>(() => startOf(query.get('series')))
  const [used, setUsed] = useState<ReelTemplate | null>(null)
  const [find, setFind] = useState('')
  const [busy, setBusy] = useState(false)
  // 펼친 줄(만드는 중 · 좁은 화면의 완성본)과 오른쪽 위에 보일 완성본은 따로
  const [open, setOpen] = useState<string | null>(null), [pick, setPick] = useState<string | null>(null)
  const { ref: room, wide } = useWide<HTMLDivElement>(WIDE)

  // 대기 · 편집 중인 요청이 있으면 화면이 보일 때 20초마다 다시 읽음
  const waiting = jobs.data.some(j => j.status === '대기' || j.status === '편집 중')
  useEffect(() => {
    if (!waiting) return
    const t = window.setInterval(() => { if (!document.hidden) bump() }, 20_000)
    return () => window.clearInterval(t)
  }, [waiting, bump])

  const shown = useMemo(() => {
    return folders.data.filter(f => hasWords([f.path], find)).slice(0, 40)
  }, [folders.data, find])
  // 한 편을 만드는 동안에는 다녀간 시각이 멈춰 있으니, 편집 중이면 켜진 것으로 본다
  const worker = jobs.data.some(j => j.status === '편집 중') ? 'on' : workerState(seen.data)
  const problem = videoInputProblem(form)
  // 직접 쓰기 (2026-12-30 대표 '릴스제작을 ai 사용안하고 할 수 없어?'): AI 를 부르지 않고 사람이 멘트를 적는다. ROUTE 는 자동 만들기 몫이라 고르지 않음
  // 2026-12-30 대표 '인트라넷의 ai 사용을 최소한으로 만들어' → 처음부터 '직접 쓰기'가 골라져 있고, AI 를 고른 것(manual: false)만 사람이 부탁한 것으로 서버가 본다
  const own = isManual(form.look) ? manualSeries(form.look?.series) : null, hand = { manual: isManual(form.look) }
  const scenes = own ? manualScenes(own) : [], rows = form.instructions.split('\n').filter(l => l.trim()).length
  const setHand = (on: boolean) => { const { research: _, ...look } = form.look ?? {}; setForm({ ...form, review_script: true, look: { ...look, manual: on } }) }
  const before = lastMade(jobs.data, form.source_folder, form.look?.series)
  /** 템플릿을 골라도 방금 고른 '직접 쓰기'는 그대로. 직접 쓰기로 저장한 템플릿은 직접 쓰기로 */
  const keepHand = (f: VideoEditInput): VideoEditInput => { const { manual: _, ...look } = f.look ?? {}; return (own || isManual(f.look)) && look.series !== 'route' ? { ...f, review_script: true, look: { ...look, manual: true } } : { ...f, look: { ...look, manual: look.series === 'route' } } }

  const submit = async () => {
    if (problem) { toast(problem); return }
    setBusy(true)
    try {
      await api.videoRequest({ ...form, look: { ...form.look, ...PACE } })
      toast(worker === 'on' ? (form.review_script ? '요청했습니다. 멘트가 준비되면 알림이 옵니다.' : '요청했습니다. 끝나면 알림이 옵니다.') : '요청을 쌓아 두었습니다. 작업 처리기(맥)가 켜지면 편집합니다.')
      setForm(EMPTY); setUsed(null); setFind(''); bump()
    } catch (e) { toast(e instanceof Error ? e.message : '요청하지 못했습니다.') } finally { setBusy(false) }
  }
  /** 새로 쓰지 않고 지난번에 확인한 멘트와 컷을 복사해 연다 (AI 를 부르지 않음) */
  const remake = async (id: string) => {
    setBusy(true)
    try { const next = await api.videoEditAgain(id); bump(); navigate(`/review?m=video&reel=${next}`) } catch (e) { toast(e instanceof Error ? e.message : '열지 못했습니다.'); setBusy(false) }
  }
  const asking = useRef<HTMLElement>(null)
  const again = (job: VideoEditJob) => {
    setUsed(null)
    setForm(inSeries({ title: job.title, source_folder: job.source_folder, template: job.template, instructions: job.look?.series === 'route' ? job.instructions ?? '' : isManual(job.look) ? manualAgain(job.plan, job.look?.fell ? '' : job.instructions) : '', target_seconds: VIDEO_SECONDS.includes(job.target_seconds) ? job.target_seconds : 30, review_script: true, look: job.look ? { ...job.look, manual: job.look.manual !== false, fell: undefined, research: undefined } : { series: 'curation', manual: true }, parent_id: job.status === '완료' ? job.id : null }))
    asking.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  const dropTemplate = async (t: ReelTemplate) => {
    if (!(await ask(`'${t.name}' 템플릿을 지울까요? 이 템플릿으로 요청한 영상은 그대로 있고, '드랍한 게시물'에서 되살릴 수 있습니다.`))) return
    try { await api.removeStudioTemplate(t.id); setUsed(null); toast('템플릿을 지웠습니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '지우지 못했습니다.') }
  }
  const remove = async (job: VideoEditJob) => {
    if (!(await ask(`'${job.title}' ${job.status === '완료' ? '영상을' : '요청을'} 드랍할까요? 일주일 뒤 삭제되고, 그전에는 '드랍한 게시물'에서 되살릴 수 있습니다. 촬영 원본은 그대로 있습니다.`))) return
    try { await api.removeVideo(job.id); toast('드랍했습니다. 일주일 뒤 삭제됩니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '드랍하지 못했습니다.') }
  }

  const doing = jobs.data.filter(j => j.status !== '완료'), made = jobs.data.filter(j => j.status === '완료')
  const few = wide ? FEW_WIDE : FEW, list = all ? made : made.slice(0, few)
  // 고르지 않았으면 볼 수 있는 가장 최근 완성본이 오른쪽 위에 보인다
  const picked = wide ? made.find(j => j.id === pick) ?? made.find(j => j.preview_path) ?? made[0] ?? null : null
  const rowOf = (job: VideoEditJob) => ({ job, release: releaseOf(job, reviews), reviewer: !!roles.data && isReviewer(me, roles.data), mine: job.created_by === me.id || me.role === 'admin', onAgain: () => again(job),
    onCancel: async () => { try { await api.videoCancel(job.id); toast('요청을 취소했습니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '취소하지 못했습니다.') } } })

  const row = (job: VideoEditJob, aside: boolean) => <JobRow key={job.id} {...rowOf(job)} open={aside ? picked?.id === job.id : open === job.id} aside={aside} onToggle={() => (aside ? setPick(job.id) : setOpen(open === job.id ? null : job.id))}
    onRemove={canRemoveVideo(me, job) && !reviews.some(r => r.reel_job_id === job.id) ? () => void remove(job) : undefined} />
  const making = (
    <section className="card ve-card">
      <SectionHead title="만드는 중" count={doing.length || undefined} />
      {doing.length ? <ul className="ve-jobs">{doing.map(j => row(j, false))}</ul> : <p className="ve-empty">지금 만드는 영상이 없습니다. 끝난 영상은 완성한 영상에 모입니다.</p>}
    </section>
  )
  // 완성본과 '배포하기'가 바로 보이게: 넓으면 오른쪽 맨 위, 좁으면 요청 칸보다 위 (2026-12-24 대표 '배포하기가 없어')
  const finished = (
    <section className="card ve-card" aria-label="완성한 영상">
      <SectionHead title="완성한 영상" count={made.length || undefined} />
      {picked && <><h3 className="ve-now">{picked.title}</h3><JobBody key={picked.id} {...rowOf(picked)} aside /></>}
      {made.length ? <ul className="ve-jobs">{list.map(j => row(j, wide))}</ul> : <p className="ve-empty">아직 완성한 영상이 없습니다.</p>}
      {made.length > few && <Button kind="outline" size="sm" onClick={() => setAll(!all)}>{all ? '최근 것만 보기' : `전체 ${made.length}개 보기`}</Button>}
    </section>
  )
  const request = (
    <section ref={asking} className="card ve-card">
      <SectionHead title="영상 편집 요청" right={<Button kind="outline" size="sm" onClick={bump}><RefreshCw size={13} /> 새로고침</Button>} />
      <p className={`ve-worker ${worker}`} role="status">
        {worker === 'on' ? '작업 처리기(맥)가 켜져 있습니다. 요청하면 몇 분 안에 편집을 시작합니다.'
          : worker === 'off' ? `작업 처리기(맥)가 꺼져 있습니다 (마지막 확인 ${seen.data ? dateTimeLabel(seen.data) : '–'}). 요청은 쌓였다가 켜지면 처리됩니다.`
          : '작업 처리기(맥)가 아직 연결되지 않았습니다. 요청은 쌓였다가 연결되면 처리됩니다.'}
      </p>
      {form.parent_id && <p className="ve-note">{own ? "직접 쓰기는 장면을 처음부터 다시 나눕니다. 앞 영상의 멘트와 컷을 이어 고치려면 완성본의 '화면에서 고치기'를 눌러 주세요. " : "완성본을 고쳐 다시 만듭니다. 아래 '지시'에 고칠 곳을 적어 주세요. "}<button type="button" className="ve-link" onClick={() => setForm({ ...form, parent_id: null })}>새 요청으로 바꾸기</button></p>}

      <label className="ve-field"><span>제목</span>
        <input value={form.title} maxLength={120} placeholder="예: 성수 ○○ 팝업 둘러보기" onChange={e => setForm({ ...form, title: e.target.value })} />
      </label>

      <div className="ve-field"><span>촬영 폴더 (구글 드라이브)</span>
        {form.source_folder ? <>
          <div className="ve-picked">
            <div><b>{folderLabel(form.source_folder).name}</b><small>{folderLabel(form.source_folder).parent}</small></div>
            <Button kind="outline" size="sm" onClick={() => setForm({ ...form, source_folder: '' })}><X size={13} /> 다시 고르기</Button>
          </div>
          {folderMismatch(form.title, form.source_folder) && <p className="ve-note" role="status">제목과 폴더 이름이 다릅니다. 이 폴더가 맞는지 한 번 더 확인해 주세요.</p>}
        </> : <>
          <input value={find} placeholder="폴더 이름으로 찾기 (예: 성수, 4주차)" onChange={e => setFind(e.target.value)} />
          {folders.data.length === 0
            ? <p className="ve-empty">아직 폴더 목록이 없습니다. 작업 처리기가 드라이브의 촬영본 폴더를 읽으면 여기에 나옵니다.</p>
            : <ul className="ve-folders">
              {shown.map(f => { const l = folderLabel(f.path); return (
                <li key={f.path}><button type="button" onClick={() => setForm({ ...form, source_folder: f.path, title: form.title || l.name.replace(/ \/ .*$/, '') })}>
                  <b>{l.name}</b><small>{l.parent}</small><em>영상 {f.files}개{f.bytes ? ` · ${gb(f.bytes)}` : ''}</em>
                </button></li>) })}
              {shown.length === 0 && <li className="ve-empty">맞는 폴더가 없습니다.</li>}
            </ul>}
        </>}
      </div>

      <div className="ve-field"><span>시리즈</span>
        <div className={`ve-tpl${form.look?.series === 'route' ? ' two' : ''}`} role="radiogroup" aria-label="릴스 시리즈">
          {SERIES.filter(s => s.key !== 'route' || form.look?.series === 'route').map(s => <button key={s.key} type="button" role="radio" aria-checked={form.look?.series === s.key} onClick={() => setForm({ ...form, look: { ...form.look, series: s.key }, target_seconds: s.seconds })}><b>{s.name}</b><small>{s.hint} · {secondsLabel(s.seconds)}</small></button>)}
        </div>
      </div>

      <div className="ve-field"><span>템플릿</span>
        <div className="ve-tpl" role="radiogroup" aria-label="릴스 템플릿">
          {VIDEO_TEMPLATES.map(t => <button key={t.key} type="button" role="radio" aria-checked={!used && form.template === t.key} onClick={() => { setForm(withReel(form, { ...reelBody(form), template: t.key, instructions: '', look: { series: form.look?.series ?? 'curation', ...hand } }, used?.body)); setUsed(null) }}><b>{t.label}</b><small>{t.help}</small></button>)}
          {templates.data.map(t => <button key={t.id} type="button" role="radio" aria-checked={used?.id === t.id} onClick={() => { setForm(keepHand(inSeries(withReel(form, t.body, used?.body), form.look?.series))); setUsed(t) }}><b>{t.name}</b><small>저장한 템플릿 · {VIDEO_TEMPLATES.find(v => v.key === t.body.template)!.label} · {secondsLabel(t.body.target_seconds)}{t.body.instructions ? ' · 지시 포함' : ''}</small></button>)}
        </div>
        {templates.error && <small className="ve-help">저장한 템플릿을 불러오지 못했습니다. {templates.error}</small>}
        {used && canRemoveTemplate(me, used) && <button type="button" className="ve-link ve-tpl-del" onClick={() => void dropTemplate(used)}>'{used.name}' 템플릿 지우기</button>}
      </div>

      <div className="ve-field"><span>길이</span>
        <div className="ve-chips" role="radiogroup" aria-label="목표 길이">
          {VIDEO_SECONDS.map(s => <button key={s} type="button" role="radio" aria-checked={form.target_seconds === s} className={`chip${form.target_seconds === s ? ' active' : ''}`} onClick={() => setForm({ ...form, target_seconds: s })}>{secondsLabel(s)}</button>)}
        </div>
      </div>

      {form.look?.series !== 'route' && <div className="ve-field"><span>멘트 쓰기</span>
        <div className="ve-tpl two" role="radiogroup" aria-label="멘트 쓰기">
          <button type="button" role="radio" aria-checked={!!own} onClick={() => setHand(true)}><b>직접 쓰기 (AI 안 씀)</b><small>아는 것은 채워 드리고 나머지 장면만 적습니다.</small></button>
          <button type="button" role="radio" aria-checked={!own} onClick={() => setHand(false)}><b>AI가 초안 쓰기</b><small>영상을 보고 씁니다. 이번 달 AI 한도를 씁니다.</small></button>
        </div>
        {!own && <label className="ve-check"><input type="checkbox" checked={form.look?.research === true} onChange={e => setForm({ ...form, look: { ...form.look, research: e.target.checked || undefined } })} /> 웹에서 사실 찾아보기 (AI 비용이 더 듭니다)</label>}
      </div>}
      {before && before.id !== form.parent_id && <div className="ve-field"><p className="ve-note">이 폴더로 만든 같은 시리즈의 릴스가 있습니다. 확인한 멘트와 컷을 그대로 이어 고칩니다.</p>
        <Button kind="outline" size="sm" className="ve-again" disabled={busy} onClick={() => void remake(before.id)}><RotateCcw size={13} /> 지난 글로 다시 만들기</Button></div>}

      {own ? <label className="ve-field"><span>멘트 (장면마다 한 줄, 비워 두고 나중에 적어도 됩니다)</span>
        <textarea rows={scenes.length} maxLength={2000} value={form.instructions} placeholder={scenes.map((s, i) => `${i + 1}. ${s}`).join('\n')} onChange={e => setForm({ ...form, instructions: e.target.value })} />
        <small className="ve-help" role="status">{!rows ? `비워 두면 이름, 동네, 마지막 날을 팝업 스케줄에서 찾아 채우고, 나머지 장면에는 무엇을 적을지 안내가 나옵니다.` : manualLines(form.instructions, own) ? videoInputProblem({ ...form, title: '.', source_folder: '.' }) ?? `${rows}줄을 그대로 멘트로 씁니다.` : `지금 ${rows}줄입니다. ${scenes.length}줄이면 그대로 멘트로 쓰고, 아니면 장면마다 다시 적습니다.`}</small>
      </label> : <label className="ve-field"><span>{form.look?.series === 'route' ? '걷는 순서 (번호 줄을 그대로 멘트로 옮깁니다)' : '브랜드 · 기간 · 장소, 그 밖의 지시 (아는 만큼)'}</span>
        <textarea rows={3} maxLength={2000} value={form.instructions} placeholder="예: 하이브 공식 응원봉 팝업. 12월 27일까지, 용산, 12:00 – 20:00. 굿즈 장면을 길게." onChange={e => setForm({ ...form, instructions: e.target.value })} />
      </label>}

      {!isManual(form.look) && <label className="ve-check"><input type="checkbox" checked={form.review_script} onChange={e => setForm({ ...form, review_script: e.target.checked })} /> 만들기 전에 멘트를 먼저 보고 고치기</label>}
      <div><SaveTemplate kind="reel" series={null} label="이 설정을 템플릿으로 저장" hint="구성, 길이, 지시, 멘트 먼저 보기를 저장합니다. 제목과 촬영 폴더는 담지 않습니다. 기간이나 장소처럼 이번에만 쓰는 내용은 지시에서 빼고 저장해 주세요." make={name => ({ kind: 'reel', series: null, name, body: reelBody(form) })} /></div>

      <div className="ve-actions">
        <Button kind="blue" disabled={busy || !!problem} onClick={() => void submit()}><Clapperboard size={14} /> {busy ? '요청 중…' : '편집 요청'}</Button>
        <small className="ve-help">{own ? `맥이 촬영 영상을 장면 ${scenes.length}개로 나누면 알림이 옵니다. 멘트를 다 적고 '이대로 만들기'를 누르면 맥이 읽어 녹음하고 완성합니다. 멘트는 모두 더해 ${MANUAL_LIMIT}자까지입니다. 영상을 보고 확인하지 않으니 기간과 장소, 방문객 얼굴은 올리기 전에 직접 확인해 주세요. 원본은 고치지 않습니다.` : <>고른 시리즈의 확정 디자인으로 릴스와 커버를 만듭니다. 팝업 이름과 기간은 팝업 스케줄에 있는 것만 쓰고, 웹에서 찾기를 켜면 기사도 찾아 출처를 화면에 적습니다. AI 를 쓸 수 없으면 직접 쓰기로 바꿔 드립니다. 공간 이름과 소개는 홈페이지에 공개된 협력업체일 때만 넣고, 그 밖에는 동네와 주소만 씁니다. 원본은 고치지 않고 '편집본' 폴더에 새 파일로 저장합니다.</>}</small>
      </div>
    </section>
  )
  const results = <RecentResults kind="reel" reviews={reviews} />, channels = me.role === 'admin' && <ChannelSetup />
  return (
    <div className={`ve${wide ? ' two' : ''}`} ref={room}>
      {wide ? <><div className="ve-col">{making}{request}{channels}</div><div className="ve-col">{finished}{results}</div></> : <>{making}{finished}{request}{results}{channels}</>}
    </div>
  )
}

/** 어느 시리즈인지. 질문 릴스와 예전 형식은 빈 글 */
const seriesName = (job: VideoEditJob) => { const key = job.plan?.series ?? job.look?.series, s = SERIES.find(x => x.key === key); return s ? `${s.name} · ` : '' }

/** 처음에 보이는 완성본 수 · 두 칸으로 나누는 폭 */
const FEW = 5, FEW_WIDE = 7, WIDE = 900

interface RowProps { job: VideoEditJob; release: ReturnType<typeof releaseOf>; reviewer: boolean; mine: boolean; onAgain: () => void; onCancel: () => void }
/** 지금 형식이고 아직 배포 전이면 '배포하기'가 줄에 바로 보인다. 예전 형식과 같은 촬영본이 이미 배포된 것은 펼친 안에만 둔다 */
const readyNow = (job: VideoEditJob, release: RowProps['release']) => job.plan?.form === 'two' && !release

/** 완성본의 '배포하기'. 파일을 옮기지 않고 바로 검수 · 게시 화면으로 이어진다 */
function SendButton({ job, release, reviewer, kind }: Pick<RowProps, 'job' | 'release' | 'reviewer'> & { kind: 'primary' | 'outline' }) {
  const { api, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [sending, setSending] = useState(false)
  if (job.status !== '완료' || !job.result_path || (release && !release.other)) return null
  const publish = async () => {
    if (release?.other && !(await ask(`같은 촬영본으로 만든 '${release.item.title}'이 이미 배포됐습니다. 이 영상을 따로 하나 더 올릴까요?`))) return
    setSending(true)
    try { const id = await api.reelToReview(job.id); bump(); navigate(`/review?id=${id}${reviewer ? '&pub=1' : ''}`); if (!reviewer) toast('검수를 부탁했습니다. 승인되면 알림이 옵니다.') } catch (e) { toast(e instanceof Error ? e.message : '열지 못했습니다.'); setSending(false) }
  }
  return <Button kind={kind} size="sm" disabled={sending} aria-label={`${job.title} ${reviewer ? '배포하기' : '검수 올리기'}`} onClick={() => void publish()}><Send size={13} /> {sending ? '여는 중' : reviewer ? '배포하기' : '검수 올리기'}</Button>
}

function JobRow({ open, aside, onToggle, onRemove, ...row }: RowProps & { open: boolean; aside: boolean; onToggle: () => void; onRemove?: () => void }) {
  const { navigate } = useRouter()
  const { job, release, reviewer } = row, done = release && !release.other ? release.item : null
  const template = VIDEO_TEMPLATES.find(t => t.key === job.template)?.label ?? job.template
  return (
    <li className={`ve-job s-${job.status.replace(' ', '')}${open ? ' on' : ''}`}>
      <div className="ve-job-top"><button type="button" className="ve-job-head" {...(aside ? { 'aria-pressed': open } : { 'aria-expanded': open })} onClick={onToggle}>
        <span className={`ve-status${done ? ' out' : ''}`}>{done ? statusLabel(done) : job.status}</span>
        <b>{job.title}</b>
        <small>{seriesName(job)}{template}{job.plan?.hook ? ' · 첫 3초 규칙' : ''} · {job.duration_seconds ? `${job.duration_seconds}초` : `목표 ${secondsLabel(job.target_seconds)}`} · {dateTimeLabel(job.created_at)}{job.status === '완료' && release?.other && ' · 다른 버전 배포완료'}</small>
      </button>{readyNow(job, release) && !(aside && open) && <SendButton job={job} release={release} reviewer={reviewer} kind="outline" />}{onRemove && <button type="button" className="ve-del" aria-label={`${job.title} 드랍`} title="드랍" onClick={onRemove}><Trash2 size={16} /></button>}</div>
      {done && !(aside && open) && <PostedLinks item={done} onMore={() => navigate(`/review?id=${done.id}`)} />}
      {open && !aside && <JobBody {...row} aside={false} />}
    </li>
  )
}

/** 요청의 내용: 영상과 할 일이 먼저, 긴 지시와 기록은 접어 둠. 줄 아래에 펼치거나, 넓으면 고른 완성본을 오른쪽 위(aside)에 */
function JobBody({ job, release, reviewer, mine, onAgain, onCancel, aside }: RowProps & { aside: boolean }) {
  const { api, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [opening, setOpening] = useState(false)
  const done = release && !release.other ? release.item : null
  /** 완성본은 그대로 두고 복사한 요청을 연다 */
  const onScreen = async () => {
    if (job.status === '멘트 확인') { navigate(`/review?m=video&reel=${job.id}`); return }
    setOpening(true)
    try { const next = await api.videoEditAgain(job.id); bump(); navigate(`/review?m=video&reel=${next}`) } catch (e) { toast(e instanceof Error ? e.message : '열지 못했습니다.'); setOpening(false) }
  }
  const screen = !!openPlan(job.plan) && (job.status === '멘트 확인' || remakable(job))
  // 직접 쓰는 요청은 단계 이름과 컷까지 적어야 해서 편집 화면 한 곳에서
  const own = isManual(job.look), byScene = own && screen && job.status === '멘트 확인'
  const [url, setUrl] = useState<string | null>(null)
  const [lost, setLost] = useState(false)
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const coverPath = job.plan?.cover?.path
  useEffect(() => {
    if (!job.preview_path) return
    let alive = true
    setLost(false)
    api.videoPreviewUrl(job.preview_path).then(u => { if (alive) setUrl(u) }).catch(() => { if (alive) setLost(true) })
    return () => { alive = false }
  }, [job.preview_path, api])
  useEffect(() => {
    if (!coverPath) return
    let alive = true
    api.videoPreviewUrl(coverPath).then(u => { if (alive) setCoverUrl(u) }).catch(() => {})
    return () => { alive = false }
  }, [coverPath, api])
  const l = folderLabel(job.source_folder)
  return (
    <div className="ve-job-body">
        {job.status === '실패' && <div role="alert"><p className="ve-error">{failHelp(job.error).why}</p><p className="ve-meta">{failHelp(job.error, !own && job.look?.series !== 'route').todo}</p></div>}
        {job.status === '편집 중' && <p className="ve-meta">{own && !job.script_ok_at ? '맥이 촬영 영상을 내려받아 장면을 나누고 있습니다. 끝나면 멘트를 적으라는 알림이 옵니다.' : '맥이 편집하고 있습니다. 원본을 내려받고 목소리를 녹음하느라 십여 분 걸립니다.'}</p>}
        {byScene && <p className="ve-meta">{job.look?.fell ? 'AI 를 쓸 수 없어 멘트를 직접 확인하는 요청으로 바꿨습니다. ' : ''}장면을 나눠 두었습니다. '멘트 쓰기'를 눌러 채워진 글을 확인하고, 빈 장면을 적고, 컷과 커버를 고른 뒤 '이대로 만들기'를 눌러 주세요.</p>}
        {job.status === '멘트 확인' && job.plan && <LabNote plan={job.plan} caption="" />}
        {job.status === '멘트 확인' && job.plan && !byScene && <Script key={`${job.id}-${job.rev ?? 0}`} job={job} plan={job.plan} />}
        {job.status === '완료' && <>
          {(coverUrl || url) && <div className="ve-show">
            {coverUrl && <img className="ve-video" src={coverUrl} alt={`${job.title} 표지`} />}
            {url && <video className="ve-video" src={url} controls playsInline preload="metadata" aria-label={`${job.title} 영상`} />}
          </div>}
          {!url && <p className="ve-meta">{!job.preview_path ? '미리보기는 없습니다. 드라이브에서 열어 주세요.' : lost ? '미리보기를 열지 못했습니다. 만든 지 2주가 지났으면 드라이브에서 열어 주세요.' : '미리보기를 여는 중…'}</p>}
          {!!job.plan?.unread?.length && <p className="ve-error">드라이브에서 내려받지 못해 빠진 영상 {job.plan.unread.length}개: {job.plan.unread.join(', ')}</p>}
        </>}
        <div className="ve-actions">
          {(aside || !readyNow(job, release)) && <SendButton job={job} release={release} reviewer={reviewer} kind={release ? 'outline' : 'primary'} />}
          {done && <Button kind="outline" size="sm" onClick={() => navigate(`/review?id=${done.id}`)}><Send size={13} /> 배포 기록 보기</Button>}
          {screen && <Button kind={byScene ? 'primary' : 'outline'} size="sm" disabled={opening} onClick={() => void onScreen()}><SquarePen size={13} /> {byScene ? '멘트 쓰기' : job.status === '실패' ? '지난 글로 다시 만들기' : '화면에서 고치기'}</Button>}
          {job.status === '완료' && url && <a className="btn btn-outline btn-sm" href={url} download={`${job.title}.mp4`}><Download size={13} /> 미리보기 내려받기</a>}
          {(job.status === '완료' || job.status === '실패' || job.status === '취소') && <Button kind="outline" size="sm" onClick={onAgain}><RotateCcw size={13} /> {job.status === '완료' ? '고쳐서 다시 요청' : '다시 요청'}</Button>}
          {(job.status === '대기' || job.status === '멘트 확인') && mine && <Button kind="outline" size="sm" onClick={onCancel}><X size={13} /> 요청 취소</Button>}
        </div>
        {aside && done && <PostedLinks item={done} onMore={() => navigate(`/review?id=${done.id}`)} />}
        <details className="ve-more">
          <summary>{job.status === '완료' ? '지시와 멘트, 저장한 곳 보기' : '요청한 내용 보기'}</summary>
          <p className="ve-meta">촬영 폴더: {l.parent ? `${l.parent} › ` : ''}{l.name}</p>
          {job.status === '완료' && <>
            {job.result_path && <p className="ve-meta">완성본 (드라이브): {job.result_path}{coverPath ? ' · 표지는 같은 폴더의 _표지.png' : ''}</p>}
            {job.plan?.segments && <p className="ve-meta">{videoMadeLine(job.plan, own)}{job.plan.note ? ` · ${job.plan.note}` : ''}</p>}
            {job.plan?.blocks?.some(b => b.say) && <ol className="ve-says">{job.plan.blocks.map((b, i) => <li key={i}><b>{roleLabel(job.plan!.blocks!, i, job.plan!.form === 'two')}</b>{b.say}</li>)}</ol>}
            {job.plan && <Sources plan={job.plan} />}
            {job.plan?.voice_note && <p className="ve-meta">{own ? job.plan.voice_note.replace(/(이 팝업의 )?기사를 찾지 못해[^.]*\.\s*|마지막 날을 확인하지 못해[^.]*\.\s*올리기 전에 확인해 주세요\.\s*/g, '') : job.plan.voice_note}</p>}
          </>}
          {job.instructions && <p className="ve-meta">{own && !job.look?.fell && job.look?.series !== 'route' ? '적은 멘트' : '지시'}: {job.instructions}</p>}
        </details>
    </div>
  )
}

const COVER_LINES = ['소개', '기간', '태그']

/** 멘트 확인: 자리마다 보고 고친 뒤 '이대로 만들기' */
function Script({ job, plan }: { job: VideoEditJob; plan: VideoPlan }) {
  const { api, bump, toast } = useApp()
  const [script, setScript] = useState(() => scriptOf(plan))
  const [tags, setTags] = useState(script.cover.tags.join(', '))
  const [busy, setBusy] = useState(false)
  const blocks = plan.blocks ?? [], cover = script.cover, two = plan.form === 'two' ? openPlan(plan) : null
  const [draft, setDraft] = useState(two), photoOf = useCoverPhotos(two?.photos)
  /** 고른 커버와 고친 문구를 보낼 것에도 옮긴다 */
  const dress = (p: ReelPlan) => { setDraft(p); setScript({ ...script, cover: p.cover }) }
  const setCover = (part: Partial<VideoCover>) => setScript({ ...script, cover: { ...cover, ...part } })
  const problem = scriptProblem(plan, script)
  const make = async () => {
    setBusy(true)
    try { await api.videoScriptConfirm(job.id, script); toast('이 멘트로 만듭니다. 끝나면 알림이 옵니다.'); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '보내지 못했습니다.'); setBusy(false) }
  }
  return (
    <div className="ve-script">
      <p className="ve-meta">AI 가 영상을 보고 쓴 멘트입니다. 사실과 다른 곳이 없는지 보고 고쳐 주세요. {two ? '아이템 멘트는' : '공간 소개는'} 비우면 그 장면이 빠집니다.</p>
      {two && <Sources plan={plan} />}
      {blocks.map((_, i) => <label key={i} className="ve-field"><span>{roleLabel(blocks, i, !!two)}</span>
        <textarea className="ve-say" rows={Math.max(2, Math.ceil(script.says[i].length / 24))} maxLength={90} value={script.says[i]} onChange={e => setScript({ ...script, says: script.says.map((t, n) => (n === i ? e.target.value : t)) })} />
      </label>)}
      {draft ? <div className="ve-field"><span>커버 고르기</span>
        <CoverPicker plan={draft} photoOf={photoOf} onPick={style => dress(pickCover(draft, style))} />
        <CoverFields cover={draft.cover} onChange={part => dress({ ...draft, cover: { ...draft.cover, ...part } })} />
      </div> : <><div className="ve-field"><span>'왓츠 아이템' 표지</span>
        <label className="ve-fact"><em>이름</em><input maxLength={14} value={cover.name} onChange={e => setCover({ name: e.target.value })} /></label>
        <label className="ve-fact"><em>볼거리</em><input maxLength={70} value={tags} onChange={e => { setTags(e.target.value); setCover({ tags: e.target.value.split(',').map(t => t.trim().slice(0, 10)).filter(Boolean).slice(0, 6) }) }} /></label>
        {COVER_LINES.map((name, i) => <label key={name} className="ve-fact"><em>{name}</em>
          <input maxLength={30} value={cover.lines[i] ?? ''} onChange={e => setCover({ lines: COVER_LINES.map((_, n) => (n === i ? e.target.value : cover.lines[n] ?? '')) })} />
        </label>)}
      </div>
      <div className="ve-field"><span>마지막 장면에 적을 정보</span>
        {script.facts.map(([name, value], i) => <label key={name} className="ve-fact"><em>{name}</em>
          <input maxLength={26} value={value} onChange={e => setScript({ ...script, facts: script.facts.map((f, n) => (n === i ? [f[0], e.target.value] : f)) })} />
        </label>)}
      </div></>}
      <div className="ve-actions">
        <Button kind="blue" disabled={busy || !!problem} onClick={() => void make()}><Clapperboard size={14} /> {busy ? '보내는 중…' : '이대로 만들기'}</Button>
        <small className="ve-help" role="status">{problem ?? `약 ${scriptSeconds(script.says, !!two)}초${two && scriptSeconds(script.says, true) > 59 ? '. 59초를 넘으면 뒤쪽 아이템 장면이 빠집니다.' : ''}`}</small>
      </div>
    </div>
  )
}

/** 멘트에 쓴 기사. 사람이 바로 열어 맞는지 볼 수 있게 */
function Sources({ plan }: { plan: VideoPlan }) {
  const list = (plan.sources ?? []).filter(s => /^https?:\/\//.test(s.url))
  if (!list.length) return null
  return <div className="ve-meta">참고한 기사<ul className="ve-src">{list.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.press} · {s.title}</a></li>)}</ul></div>
}

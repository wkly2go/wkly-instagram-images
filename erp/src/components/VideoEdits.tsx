// 영상 편집 요청 (2026-11-27 대표 지시 '인트라넷에서 명령을 내려 완성 · 폰으로도 사용 가능 · 완전 자동')
// 광고·콘텐츠 › 콘텐츠·배포 › 영상 편집 (팀원 모두)
// ① 드라이브 촬영 폴더와 틀을 골라 요청 (영상은 올리지 않음) ② 항상 켜 둔 맥이 편집 ③ 완성본은 드라이브 '편집본' 폴더 + 여기서 미리보기 · 내려받기
// 2026-12-23 대표 '릴스 퀄리티가 너무 낮아' → 대사 · AI 목소리 · 음악 · 기존 인스타 릴스 모양 제목 (tools/video-worker/reel)
import { useEffect, useMemo, useState } from 'react'
import { Clapperboard, Download, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { dateTimeLabel } from '../lib/date'
import { VIDEO_SECONDS, VIDEO_TEMPLATES, folderLabel, folderMismatch, videoInputProblem, videoMadeLine, workerState, type VideoEditInput, type VideoEditJob, type VideoSourceFolder } from '../lib/videoEditsApi'
import { canRemoveVideo } from '../lib/studio/trash'
import { ask } from './Ask'
import { Button, SectionHead } from './ui'
import './VideoEdits.css'

const EMPTY: VideoEditInput = { title: '', source_folder: '', template: 'cuts', instructions: '', target_seconds: 30 }
const gb = (n: number | null) => (n == null ? '' : n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.max(1, Math.round(n / 1e6))}MB`)

export function VideoEdits() {
  const { api, me, version, bump, toast } = useApp()
  const jobs = useAsync<VideoEditJob[]>(() => api.videoJobs().catch(() => []), [api, version], [])
  const folders = useAsync<VideoSourceFolder[]>(() => api.videoFolders().catch(() => []), [api, version], [])
  const seen = useAsync<string | null>(() => api.videoWorkerSeen().catch(() => null), [api, version], null)
  const [form, setForm] = useState<VideoEditInput>(EMPTY)
  const [find, setFind] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  // 대기 · 편집 중인 요청이 있으면 화면이 보일 때 20초마다 다시 읽음
  const waiting = jobs.data.some(j => j.status === '대기' || j.status === '편집 중')
  useEffect(() => {
    if (!waiting) return
    const t = window.setInterval(() => { if (!document.hidden) bump() }, 20_000)
    return () => window.clearInterval(t)
  }, [waiting, bump])

  const shown = useMemo(() => {
    const q = find.trim().toLowerCase()
    return folders.data.filter(f => !q || f.path.toLowerCase().includes(q)).slice(0, 40)
  }, [folders.data, find])
  // 한 편을 만드는 동안에는 다녀간 시각이 멈춰 있으니, 편집 중이면 켜진 것으로 본다
  const worker = jobs.data.some(j => j.status === '편집 중') ? 'on' : workerState(seen.data)
  const problem = videoInputProblem(form)

  const submit = async () => {
    if (problem) { toast(problem); return }
    setBusy(true)
    try {
      await api.videoRequest(form)
      toast(worker === 'on' ? '요청했습니다. 끝나면 알림이 옵니다.' : '요청을 쌓아 두었습니다. 작업 처리기(맥)가 켜지면 편집합니다.')
      setForm(EMPTY); setFind(''); bump()
    } catch (e) { toast(e instanceof Error ? e.message : '요청하지 못했습니다.') } finally { setBusy(false) }
  }
  const again = (job: VideoEditJob) => {
    setForm({ title: job.title, source_folder: job.source_folder, template: job.template, instructions: '', target_seconds: job.target_seconds, parent_id: job.status === '완료' ? job.id : null })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const remove = async (job: VideoEditJob) => {
    if (!(await ask(`'${job.title}' 요청을 지울까요?${job.status === '완료' ? ' 드라이브의 완성본과 촬영 원본은 그대로 있습니다.' : ''} '지운 자료'에서 되돌릴 수 있습니다.`))) return
    try { await api.removeVideo(job.id); toast("지웠습니다. '지운 자료'에서 되돌릴 수 있습니다."); bump() } catch (e) { toast(e instanceof Error ? e.message : '지우지 못했습니다.') }
  }

  return (
    <div className="ve">
      <section className="card ve-card">
        <SectionHead title="영상 편집 요청" right={<Button kind="outline" size="sm" onClick={bump}><RefreshCw size={13} /> 새로고침</Button>} />
        <p className={`ve-worker ${worker}`} role="status">
          {worker === 'on' ? '작업 처리기(맥)가 켜져 있습니다. 요청하면 몇 분 안에 편집을 시작합니다.'
            : worker === 'off' ? `작업 처리기(맥)가 꺼져 있습니다 (마지막 확인 ${seen.data ? dateTimeLabel(seen.data) : '–'}). 요청은 쌓였다가 켜지면 처리됩니다.`
            : '작업 처리기(맥)가 아직 연결되지 않았습니다. 요청은 쌓였다가 연결되면 처리됩니다.'}
        </p>
        {form.parent_id && <p className="ve-note">완성본을 고쳐 다시 만듭니다. 아래 '지시'에 고칠 곳을 적어 주세요. <button type="button" className="ve-link" onClick={() => setForm({ ...form, parent_id: null })}>새 요청으로 바꾸기</button></p>}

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

        <div className="ve-field"><span>틀</span>
          <div className="ve-chips" role="radiogroup" aria-label="편집 틀">
            {VIDEO_TEMPLATES.map(t => <button key={t.key} type="button" role="radio" aria-checked={form.template === t.key} className={`chip${form.template === t.key ? ' active' : ''}`} onClick={() => setForm({ ...form, template: t.key })}>{t.label}</button>)}
          </div>
          <small className="ve-help">{VIDEO_TEMPLATES.find(t => t.key === form.template)!.help}</small>
        </div>

        <div className="ve-field"><span>길이</span>
          <div className="ve-chips" role="radiogroup" aria-label="목표 길이">
            {VIDEO_SECONDS.map(s => <button key={s} type="button" role="radio" aria-checked={form.target_seconds === s} className={`chip${form.target_seconds === s ? ' active' : ''}`} onClick={() => setForm({ ...form, target_seconds: s })}>{s}초</button>)}
          </div>
        </div>

        <label className="ve-field"><span>알려 줄 내용 · 지시 (선택)</span>
          <textarea rows={3} maxLength={2000} value={form.instructions} placeholder="예: 12월 27일까지 운영. 굿즈 장면을 길게. 목소리는 빼 주세요." onChange={e => setForm({ ...form, instructions: e.target.value })} />
        </label>

        <div className="ve-actions">
          <Button kind="blue" disabled={busy || !!problem} onClick={() => void submit()}><Clapperboard size={14} /> {busy ? '요청 중…' : '편집 요청'}</Button>
          <small className="ve-help">제목 · 대사 · AI 목소리 · 음악까지 넣어 세로 9:16 으로 만듭니다. 운영 기간이나 가격처럼 영상에 안 보이는 내용은 위에 적은 것만 씁니다. 원본은 고치지 않고 '편집본' 폴더에 새 파일로 저장합니다.</small>
        </div>
      </section>

      <section className="card ve-card">
        <SectionHead title={`요청 기록${jobs.data.length ? ` ${jobs.data.length}` : ''}`} />
        {jobs.data.length === 0 ? <p className="ve-empty">아직 요청이 없습니다.</p> : (
          <ul className="ve-jobs">
            {jobs.data.map(job => <JobRow key={job.id} job={job} open={open === job.id} mine={job.created_by === me.id || me.role === 'admin'}
              onToggle={() => setOpen(open === job.id ? null : job.id)} onAgain={() => again(job)} onRemove={canRemoveVideo(me, job) ? () => void remove(job) : undefined}
              onCancel={async () => { try { await api.videoCancel(job.id); toast('요청을 취소했습니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '취소하지 못했습니다.') } }} />)}
          </ul>
        )}
      </section>
    </div>
  )
}

function JobRow({ job, open, mine, onToggle, onAgain, onRemove, onCancel }: { job: VideoEditJob; open: boolean; mine: boolean; onToggle: () => void; onAgain: () => void; onRemove?: () => void; onCancel: () => void }) {
  const { api, toast } = useApp()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!open || !job.preview_path || url) return
    let alive = true
    api.videoPreviewUrl(job.preview_path).then(u => { if (alive) setUrl(u) }).catch(e => toast(e instanceof Error ? e.message : '미리보기를 열지 못했습니다.'))
    return () => { alive = false }
  }, [open, job.preview_path, url, api, toast])
  const l = folderLabel(job.source_folder)
  const template = VIDEO_TEMPLATES.find(t => t.key === job.template)?.label ?? job.template
  return (
    <li className={`ve-job s-${job.status.replace(' ', '')}${open ? ' on' : ''}`}>
      <div className="ve-job-top"><button type="button" className="ve-job-head" aria-expanded={open} onClick={onToggle}>
        <span className="ve-status">{job.status}</span>
        <b>{job.title}</b>
        <small>{template} · {job.duration_seconds ? `${job.duration_seconds}초` : `목표 ${job.target_seconds}초`} · {dateTimeLabel(job.created_at)}</small>
      </button>{onRemove && <button type="button" className="ve-del" aria-label={`${job.title} 지우기`} title="지우기" onClick={onRemove}><Trash2 size={16} /></button>}</div>
      {open && <div className="ve-job-body">
        <p className="ve-meta">촬영 폴더: {l.parent ? `${l.parent} › ` : ''}{l.name}</p>
        {job.instructions && <p className="ve-meta">지시: {job.instructions}</p>}
        {job.status === '실패' && <p className="ve-error">실패한 이유: {job.error ?? '알 수 없음'}</p>}
        {job.status === '편집 중' && <p className="ve-meta">맥이 편집하고 있습니다. 원본을 내려받고 목소리를 녹음하느라 십여 분 걸립니다.</p>}
        {job.status === '완료' && <>
          {job.preview_path ? (url ? <video className="ve-video" src={url} controls playsInline preload="metadata" /> : <p className="ve-meta">미리보기를 여는 중…</p>) : <p className="ve-meta">미리보기는 없습니다. 드라이브에서 열어 주세요.</p>}
          {job.result_path && <p className="ve-meta">완성본 (드라이브): {job.result_path}</p>}
          {job.plan?.segments && <p className="ve-meta">{videoMadeLine(job.plan)}{job.plan.note ? ` · ${job.plan.note}` : ''}</p>}
          {job.plan?.blocks?.some(b => b.say) && <ol className="ve-says">{job.plan.blocks.map((b, i) => <li key={i}>{b.label && <b>{b.label}</b>}{b.say}</li>)}</ol>}
          {job.plan?.voice_note && <p className="ve-meta">{job.plan.voice_note}</p>}
          {!!job.plan?.unread?.length && <p className="ve-error">드라이브에서 내려받지 못해 빠진 영상 {job.plan.unread.length}개: {job.plan.unread.join(', ')}</p>}
        </>}
        <div className="ve-actions">
          {job.status === '완료' && url && <a className="btn btn-outline btn-sm" href={url} download={`${job.title}.mp4`}><Download size={13} /> 미리보기 내려받기</a>}
          {(job.status === '완료' || job.status === '실패' || job.status === '취소') && <Button kind="outline" size="sm" onClick={onAgain}><RotateCcw size={13} /> {job.status === '완료' ? '고쳐서 다시 요청' : '다시 요청'}</Button>}
          {job.status === '대기' && mine && <Button kind="outline" size="sm" onClick={onCancel}><X size={13} /> 요청 취소</Button>}
        </div>
      </div>}
    </li>
  )
}

// 2026-11-29 대표 '하단에 카메라를 넣고 사진을 찍으면 … 이 폴더에 자동저장되고 자동 분류 되도록':
// the phone's bottom-menu camera. Shots go straight to the 취재 자료 drive folder as <YYMMDD>_<분류>/원본 and are
// logged in field_uploads (same record the 취재 자료 upload writes). Classification = the project screen being
// viewed → the project picked last time → '<이름> 현장 사진'. Loaded only after the first shot.
import { useEffect, useRef, useState } from 'react'
import { Camera, Check, Images, Video, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { ensureDriveFolder, folderUrl, uploadLarge } from '../lib/gdrive'
import { previewOf } from '../lib/fieldPreview'
import { CAMERA_PROJECT_KEY, cameraFileName, cameraFolder, cameraLabel, isVideo, projectFromUrl, shotCount, shotDays, shotOn } from '../lib/cameraSave'
import type { Project } from '../lib/types'
import { ProjectOptions } from './ProjectOptions'

type Step = { state: 'saving' | 'done' | 'fail'; text: string }

export default function CameraSave({ shots, onMore, onVideo, onAlbum, onBurst, onClose }: { shots: File[]; onMore: () => void; onVideo?: () => void; onAlbum?: () => void; onBurst?: () => void; onClose: () => void }) {
  const { api, me, toast, bump } = useApp()
  const { data: projects } = useAsync(() => api.listProjects(), [], [] as Project[])
  const [project, setProject] = useState(() => {
    try {
      return projectFromUrl(window.location.pathname, window.location.search) ?? localStorage.getItem(CAMERA_PROJECT_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [step, setStep] = useState<Step>({ state: 'saving', text: '저장 준비 중…' })
  const [saved, setSaved] = useState(0)
  const seen = useRef<File[] | null>(null)
  const projectRef = useRef(project)
  projectRef.current = project
  const chain = useRef<Promise<void>>(Promise.resolve())
  const projectsRef = useRef(projects)
  projectsRef.current = projects

  useEffect(() => {
    if (!shots.length || seen.current === shots) return
    seen.current = shots
    let alive = true
    // batches are saved one after another: the next shot can be taken while the last one is still uploading
    const before = chain.current
    chain.current = (async () => {
      await before.catch(() => undefined)
      setStep({ state: 'saving', text: `${shotCount(shots)} 저장 중…` })
      const done: { id: string; name: string; mime: string; size: number }[] = []
      const folders: string[] = []
      try {
        const [tok, root] = await Promise.all([api.driveAccessToken(), api.fieldUploadFolder()])
        if (!tok?.token || !root) throw new Error('회사 구글 드라이브가 연결되지 않았습니다.')
        const now = Date.now()
        const p = projectsRef.current.find(x => x.id === projectRef.current) ?? null
        const label = cameraLabel(p, me.name)
        const memo = shots.some(x => !x.lastModified || now - x.lastModified > 10 * 60_000) ? '휴대폰 앨범' : '휴대폰 카메라'
        // album photos can be from earlier days: one <YYMMDD>_<분류> folder per shooting day
        for (const day of shotDays(shots, now)) {
          const name = cameraFolder(day.ms, label)
          const shoot = await ensureDriveFolder(tok.token, name, root)
          const orig = await ensureDriveFolder(tok.token, '원본', shoot)
          // each file is recorded as soon as it reaches the drive (2026-12-12): if the phone sleeps or the page closes
          // mid-batch, everything uploaded so far is already in the list. A record that failed is retried with the next file.
          let pending: typeof done = []
          const record = async () => {
            if (!pending.length) return
            const rows = pending
            await api.saveFieldUpload({ shot_on: shotOn(day.ms), place: null, memo, project_id: p?.id ?? null, folder_id: shoot, folder_url: folderUrl(shoot), files: rows })
            pending = pending.filter(x => !rows.includes(x))
          }
          const send = (f: File) => uploadLarge(tok.token, f, orig, (x: { name: string; mime: string; size: number; parent: string }) => api.fieldUploadSession(x))
          try {
            for (let i = 0; i < day.files.length; i++) {
              const src = day.files[i]
              const f = new File([src], cameraFileName(src.lastModified || now, src.name, i, src.type), { type: src.type || (isVideo(src) ? 'video/mp4' : 'image/jpeg') })
              const big = f.size > 20 * 1024 * 1024 ? ` (${Math.round(f.size / 1048576)}MB · 화면을 켜 두세요)` : ''
              if (alive) setStep({ state: 'saving', text: `${shotCount(shots)} 저장 중… ${done.length + 1}/${shots.length}${big}` })
              // one more try when the network drops for a moment
              const g = await send(f).catch(() => new Promise<void>(r => setTimeout(r, 1500)).then(() => send(f)))
              const row = { id: g.id, name: f.name, mime: f.type, size: f.size }
              done.push(row)
              if (g.id) {
                pending.push(row)
                await record().catch(() => undefined)
                // small preview for the intranet list (best effort · never blocks the next shot)
                void previewOf(f).then(b => (b ? api.saveFieldPreview(g.id, b) : undefined)).catch(() => undefined)
              }
            }
          } finally {
            await record().catch(() => undefined)
          }
          if (pending.length) await record()
          folders.push(name)
        }
        setSaved(n => n + done.length)
        bump()
        if (alive) setStep({ state: 'done', text: folders.length > 1 ? `${folders.length}개 날짜 폴더에 ${done.length}개 저장했습니다` : `${folders[0]} 에 저장했습니다` })
      } catch (e) {
        setStep({ state: 'fail', text: `${done.length ? `${done.length}개까지 저장 · ` : ''}${e instanceof Error ? e.message : '저장하지 못했습니다.'}` })
        toast('저장하지 못했습니다. 다시 찍어 주세요.')
      }
    })()
    return () => {
      alive = false
    }
  }, [shots])

  const pick = (id: string) => {
    setProject(id)
    try {
      localStorage.setItem(CAMERA_PROJECT_KEY, id)
    } catch {
      /* 저장 못 해도 이번 화면에서는 적용 */
    }
  }

  return (
    <div className="cam-sheet" role="dialog" aria-label="사진 · 영상 저장">
      <div className="cam-row">
        <span className={`cam-state ${step.state}`}>{step.state === 'done' ? <Check size={15} /> : <Camera size={15} />}</span>
        <span className="cam-text">{step.text}{saved > shots.length ? ` · 지금까지 ${saved}개` : ''}</span>
        <button type="button" className="icon-btn sm" onClick={onClose} title="닫기" aria-label="닫기"><X size={14} /></button>
      </div>
      <div className="cam-row">
        <label className="cam-label" htmlFor="cam-project">다음 촬영 분류</label>
        <select id="cam-project" className="select" value={project} onChange={e => pick(e.target.value)}>
          <option value="">프로젝트 없음 (현장 사진)</option>
          <ProjectOptions projects={projects} />
        </select>
      </div>
      <div className="cam-row">
        <button type="button" className="btn btn-primary cam-more" onClick={onMore} title="휴대폰 카메라로 한 장 더 (저장은 뒤에서 이어집니다)"><Camera size={14} aria-hidden="true" /> 사진</button>
        {onVideo && <button type="button" className="btn btn-primary cam-more" onClick={onVideo} title="휴대폰 카메라로 영상 찍기 (드라이브 같은 폴더에 저장)"><Video size={14} aria-hidden="true" /> 영상</button>}
        {onAlbum && <button type="button" className="btn btn-primary cam-more" onClick={onAlbum} title="휴대폰 앨범에서 찍어 둔 사진 · 영상을 여러 개 골라 올리기 (찍은 날짜별 폴더)"><Images size={14} aria-hidden="true" /> 앨범</button>}
        {onBurst && <button type="button" className="btn" onClick={onBurst} title="화면 안 카메라로 여러 장을 이어서 찍기 (화질은 기본 카메라보다 낮을 수 있음)">연속 촬영</button>}
      </div>
    </div>
  )
}

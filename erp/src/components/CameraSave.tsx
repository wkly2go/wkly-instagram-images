// 2026-11-29 대표 '하단에 카메라를 넣고 사진을 찍으면 … 이 폴더에 자동저장되고 자동 분류 되도록':
// the phone's bottom-menu camera. Shots go straight to the 취재 자료 drive folder as <YYMMDD>_<분류>/원본 and are
// logged in field_uploads (same record the 취재 자료 upload writes). Classification = the project screen being
// viewed → the project picked last time → '<이름> 현장 사진'. Loaded only after the first shot.
import { useEffect, useRef, useState } from 'react'
import { Camera, Check, Images, Video, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { ensureDriveFolder, folderUrl, uploadLarge } from '../lib/gdrive'
import { previewOf } from '../lib/fieldPreview'
import { CAMERA_MEMOS, CAMERA_NO_PROJECT, CAMERA_PROJECT_KEY, PENDING_KEY, cameraFileName, cameraFolder, cameraLabel, hasDriveFolder, isVideo, pendingAdd, pendingDrop, pendingRead, projectFromUrl, recentProject, shotCount, shotDays, shotOn, siteDay, type PendingRecord } from '../lib/cameraSave'
import type { FieldUpload, Project } from '../lib/types'
import { ProjectOptions } from './ProjectOptions'

type Step = { state: 'saving' | 'done' | 'fail'; text: string }

// records waiting on this phone (file is in the drive, the list entry is not yet) — see lib/cameraSave PendingRecord
const pendingLoad = (): PendingRecord[] => {
  try {
    return pendingRead(localStorage.getItem(PENDING_KEY))
  } catch {
    return []
  }
}
const pendingStore = (list: PendingRecord[]) => {
  try {
    if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list))
    else localStorage.removeItem(PENDING_KEY)
  } catch {
    /* private mode: the record is still tried right away */
  }
}
const storedProject = (): string | null => {
  try {
    return localStorage.getItem(CAMERA_PROJECT_KEY)
  } catch {
    return null
  }
}

export default function CameraSave({ shots, onMore, onVideo, onAlbum, onBurst, onClose }: { shots: File[]; onMore: () => void; onVideo?: () => void; onAlbum?: () => void; onBurst?: () => void; onClose: () => void }) {
  const { api, me, toast, bump } = useApp()
  const { data: projects } = useAsync(() => api.listProjects(), [], [] as Project[])
  const [project, setProject] = useState(() => {
    const s = storedProject()
    return projectFromUrl(window.location.pathname, window.location.search) ?? (s === CAMERA_NO_PROJECT ? '' : s) ?? ''
  })
  // true once the classification is known on purpose (project screen · picked before · picked now) — otherwise the recent project is used
  const chosen = useRef(!!project || storedProject() === CAMERA_NO_PROJECT)
  const asked = useRef(false)
  // 2026-12-13 '현장 사진 ↔ 팝업 취재 구분': when it is not known where the shot belongs, nothing is saved until the user says
  const [needPick, setNeedPick] = useState(false)
  const waiter = useRef<(() => void) | null>(null)
  const [step, setStep] = useState<Step>({ state: 'saving', text: '저장 준비 중…' })
  const [saved, setSaved] = useState(0)
  const seen = useRef<File[] | null>(null)
  const projectRef = useRef(project)
  projectRef.current = project
  const chain = useRef<Promise<void>>(Promise.resolve())
  const projectsRef = useRef(projects)
  projectsRef.current = projects

  // records left over from an earlier session (upload finished, list entry did not): send them again once
  useEffect(() => {
    const left = pendingLoad()
    if (!left.length) return
    void (async () => {
      for (const e of left) {
        const ok = await api.saveFieldUpload({ shot_on: e.shot_on, place: null, memo: e.memo, project_id: e.project_id, folder_id: e.folder_id, folder_url: e.folder_url, files: e.files, in_project: e.in_project }).then(() => true, () => false)
        if (ok) pendingStore(pendingDrop(pendingLoad(), e.folder_id, e.files.map(f => f.id)))
      }
      bump()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
      let fieldTok = ''
      let fellBack = false
      try {
        const now = Date.now()
        // 2026-12-13 '두명이 현장사진을 촬영 … 모두': this sheet is loaded by the first shot, so the project list was still empty when
        // that shot was saved and it went to a separate no-project folder. Wait for the list, and when nothing was ever
        // picked use the project this person shot for in the last day and a half.
        const list = projectsRef.current.length ? projectsRef.current : await api.listProjects().catch(() => [] as Project[])
        if (!projectRef.current && !chosen.current && !asked.current) {
          asked.current = true
          const recent = await Promise.race([api.listFieldUploads(12).catch(() => [] as FieldUpload[]), new Promise<FieldUpload[]>(r => setTimeout(() => r([]), 2500))])
          const d = recentProject(recent, me.id, now)
          if (d && !projectRef.current && !chosen.current && list.some(x => x.id === d)) {
            projectRef.current = d
            setProject(d)
          }
        }
        // still unknown: ask instead of guessing (a field photo must not land in the 팝업 취재 folder, nor the other way round)
        if (!projectRef.current && !chosen.current) {
          setNeedPick(true)
          setStep({ state: 'saving', text: `${shotCount(shots)} — 저장할 곳을 골라 주세요` })
          await new Promise<void>(r => (waiter.current = r))
          setNeedPick(false)
          setStep({ state: 'saving', text: `${shotCount(shots)} 저장 중…` })
        }
        const p = list.find(x => x.id === projectRef.current) ?? null
        // 2026-12-13 대표 '폰으로 촬영한 현장사진을 구글드라이브 현장사진폴더에 자동 저장': a project with a drive folder gets its shots in
        // <project folder>/03.현장일보/01.현장사진/<YYMMDD>_현장사진 (the server finds or makes it). No project · no folder → 취재 자료 folder as before.
        let toProject = hasDriveFolder(p)
        const [tok, root] = toProject ? [null, null] : await Promise.all([api.driveAccessToken(), api.fieldUploadFolder()])
        if (!toProject && (!tok?.token || !root)) throw new Error('회사 구글 드라이브가 연결되지 않았습니다.')
        const label = cameraLabel(p, me.name)
        const memo = shots.some(x => !x.lastModified || now - x.lastModified > 10 * 60_000) ? CAMERA_MEMOS[1] : CAMERA_MEMOS[0]
        // album photos can be from earlier days: one <YYMMDD>_<분류> folder per shooting day
        for (const day of shotDays(shots, now)) {
          let name = cameraFolder(day.ms, label)
          let shoot = ''
          let orig = ''
          let site: { url: string; folder_id: string; folder_name: string } | null = null
          const siteStart = (f: { name: string; type: string; size: number }) => api.siteUploadStart(p!.id, { name: f.name, mime: f.type, size: f.size, day: siteDay(day.ms) })
          if (toProject) {
            const first = day.files[0]
            const probe = { name: cameraFileName(first.lastModified || now, first.name, 0, first.type), type: first.type || (isVideo(first) ? 'video/mp4' : 'image/jpeg'), size: first.size }
            // if the project folder cannot be prepared the shots still go to the 취재 자료 folder — never lost
            site = await siteStart(probe).catch(() => ((fellBack = true), null))
            if (site) {
              shoot = site.folder_id
              name = `${p!.code ?? p!.name} 현장사진 › ${site.folder_name}`
            } else toProject = false
          }
          if (!toProject) {
            const [t2, r2] = tok?.token && root ? [tok, root] : await Promise.all([api.driveAccessToken(), api.fieldUploadFolder()])
            if (!t2?.token || !r2) throw new Error('회사 구글 드라이브가 연결되지 않았습니다.')
            shoot = await ensureDriveFolder(t2.token, cameraFolder(day.ms, label), r2)
            orig = await ensureDriveFolder(t2.token, '원본', shoot)
            fieldTok = t2.token
          }
          // each file is recorded as soon as it reaches the drive (2026-12-12): if the phone sleeps or the page closes
          // mid-batch, everything uploaded so far is already in the list. A record that failed is retried with the next file.
          let pending: typeof done = []
          const record = async () => {
            if (!pending.length) return
            const rows = pending
            await api.saveFieldUpload({ shot_on: shotOn(day.ms), place: null, memo, project_id: p?.id ?? null, folder_id: shoot, folder_url: folderUrl(shoot), files: rows, in_project: toProject })
            pending = pending.filter(x => !rows.includes(x))
            pendingStore(pendingDrop(pendingLoad(), shoot, rows.map(x => x.id)))
          }
          const send = async (f: File, i: number) => {
            if (!toProject) return uploadLarge(fieldTok, f, orig, (x: { name: string; mime: string; size: number; parent: string }) => api.fieldUploadSession(x))
            // the address made for the first file is used once; every other file asks for its own
            const s = i === 0 && site && !siteUsed ? ((siteUsed = true), site) : await siteStart(f)
            if (!s) throw new Error('프로젝트 드라이브 폴더를 찾지 못했습니다.')
            return uploadLarge('', f, s.folder_id, async () => s.url)
          }
          let siteUsed = false
          try {
            for (let i = 0; i < day.files.length; i++) {
              const src = day.files[i]
              const f = new File([src], cameraFileName(src.lastModified || now, src.name, i, src.type), { type: src.type || (isVideo(src) ? 'video/mp4' : 'image/jpeg') })
              const big = f.size > 20 * 1024 * 1024 ? ` (${Math.round(f.size / 1048576)}MB · 화면을 켜 두세요)` : ''
              if (alive) setStep({ state: 'saving', text: `${shotCount(shots)} 저장 중… ${done.length + 1}/${shots.length}${big}` })
              // one more try when the network drops for a moment
              const g = await send(f, i).catch(() => new Promise<void>(r => setTimeout(r, 1500)).then(() => send(f, i)))
              const row = { id: g.id, name: f.name, mime: f.type, size: f.size }
              done.push(row)
              if (g.id) {
                pending.push(row)
                // kept on this phone until the server took the record (sent again next time if the page closes now)
                pendingStore(pendingAdd(pendingLoad(), { shot_on: shotOn(day.ms), memo, project_id: p?.id ?? null, folder_id: shoot, folder_url: folderUrl(shoot), in_project: toProject, files: [row] }))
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
        const where = folders.length > 1 ? `${folders.length}개 날짜 폴더에 ${done.length}개 저장했습니다` : `${folders[0]} 에 저장했습니다`
        // a project shot that could not go straight to the project folder is kept safe and moved there by the server (every 10 minutes)
        const temp = fellBack ? '프로젝트 폴더에 바로 넣지 못해 임시로 저장했습니다 · 10분 안에 프로젝트 현장사진 폴더로 옮겨집니다' : p && !hasDriveFolder(p) ? '이 프로젝트는 드라이브 폴더가 아직 없어 임시로 저장했습니다 · 폴더가 연결되면 현장사진 폴더로 옮겨집니다' : ''
        if (alive) setStep({ state: 'done', text: temp || where })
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
    projectRef.current = id
    chosen.current = true
    waiter.current?.()
    waiter.current = null
    try {
      localStorage.setItem(CAMERA_PROJECT_KEY, id || CAMERA_NO_PROJECT)
    } catch {
      /* 저장 못 해도 이번 화면에서는 적용 */
    }
  }

  return (
    <div className="cam-sheet" role="dialog" aria-label="사진 · 영상 저장">
      <div className="cam-row">
        <span className={`cam-state ${step.state}`}>{step.state === 'done' ? <Check size={15} /> : <Camera size={15} />}</span>
        <span className="cam-text">{step.text}{saved > shots.length ? ` · 지금까지 ${saved}개` : ''}</span>
        <button type="button" className="icon-btn sm" onClick={onClose} disabled={needPick} title={needPick ? '저장할 곳을 먼저 골라 주세요' : '닫기'} aria-label="닫기"><X size={14} /></button>
      </div>
      <div className="cam-row">
        <label className="cam-label" htmlFor="cam-project">저장할 곳</label>
        <select id="cam-project" className="select" value={needPick ? '?' : project || '-'} onChange={e => pick(e.target.value === '-' ? '' : e.target.value)}>
          {needPick && <option value="?" disabled>골라 주세요</option>}
          <option value="-">팝업 취재 자료 (취재 자료 폴더)</option>
          <option value="!" disabled>── 현장 사진 (프로젝트 현장사진 폴더) ──</option>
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

// 프로젝트 폴더 — 드라이브 표준 폴더와 같은 차례의 칸 (2027-01-02 대표 '폴더 내부 구조도 인트라넷과 연동되게 만들어')
//  - 폴더마다 건수 · 최근 날짜 · 올리기(끌어다 놓아도 됨) · 드라이브에서 열기 · 누르면 그 자리에서 파일이 펼쳐짐
//  - 드라이브에 직접 넣은 파일도 5분 안에 같은 칸에 · 인트라넷에서 올린 것은 바로
//  - 이미 있는 칸과 겹치지 않게: 발신 · 계약서는 위 '제출 · 계약 자료', 사진은 '현장 사진' 탭으로 이어 줌 (같은 파일을 두 번 펼치지 않음)
//  - 자리 규칙은 supabase/functions/drive-upload/projectFolders.ts 한 곳 · 기존 파일은 고치거나 지우지 않음
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, ExternalLink, FileText, Upload } from 'lucide-react'
import { ELSE, FOLDER_GROUPS, slotKeyOf, sumSlots, type FolderCount, type FolderSlot, type SlotSum } from '../../supabase/functions/drive-upload/projectFolders.ts'
import { useApp, useAsync } from '../lib/app'
import { friendlyError } from '../lib/api'
import { breakName } from '../lib/breakName'
import { folderUrl, uploadLarge } from '../lib/gdrive'
import type { DriveIndexFile, Project } from '../lib/types'
import { jumpTo } from './ProjectJump'
import './ProjectFolders.css'

type Only = 'all' | 'own' | 'docs'
const SHOW = 10
const MAX = 200
const num = (n: number) => n.toLocaleString('ko-KR')
/** 한국 날짜 '27.01.02' — 어느 줄이나 같은 폭 */
const day = (at: string | null) => (at ? new Date(Date.parse(at) + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '.') : '')

export default function ProjectFolders({ project, inbox, onFile }: { project: Project; /** 수신방 분류 목록 — '01.수신' 을 펼치면 그 안에 */ inbox: ReactNode; onFile: (f: DriveIndexFile) => void }) {
  const { api, version, toast, bump } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const want = useRef<FolderSlot | null>(null)
  const [tick, setTick] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [up, setUp] = useState<{ key: string; n: number; of: number; ratio: number } | null>(null)
  const { data, error, reload } = useAsync(() => api.projectFolders(project.id), [project.id, version, tick], null as { mail: number; rows: FolderCount[] } | null)
  const sums = sumSlots(data?.rows ?? [])

  // 이름으로 찾기 — 오래된 파일까지 서버에서
  const [q, setQ] = useState('')
  const words = q.trim()
  const [found, setFound] = useState<{ words: string; rows: DriveIndexFile[]; error?: boolean } | null>(null)
  useEffect(() => {
    if (!words) return
    let off = false
    const t = window.setTimeout(() => {
      api.findDriveIndex(project.id, words).then(rows => !off && setFound({ words, rows }), () => !off && setFound({ words, rows: [], error: true }))
    }, 300)
    return () => { off = true; window.clearTimeout(t) }
  }, [api, words, project.id, version])

  const upload = async (slot: FolderSlot, files: File[]) => {
    if (!files.length || up) return
    let done = 0
    try {
      for (const [i, file] of files.entries()) {
        const show = (ratio: number) => setUp({ key: slot.key, n: i + 1, of: files.length, ratio })
        show(0)
        const s = await api.folderUploadStart(project.id, slot.key, { name: file.name, mime: file.type || 'application/octet-stream', size: file.size })
        if (!s) throw new Error("드라이브 폴더가 아직 없습니다. '드라이브 폴더 만들기'를 먼저 눌러 주세요.")
        const g = await uploadLarge('', file, s.folder_id, async () => s.url, show)
        if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
        await api.submitDocDone(project.id, { file_id: g.id, folder_id: s.folder_id, slot: slot.key })
        done++
      }
      toast(`${done}개를 드라이브 ${slot.dirs.join(' › ')} 에 저장했습니다.`)
      setOpen(o => (slot.view === 'here' ? slot.key : o))
    } catch (e) {
      toast(done ? `${done}개는 저장했고 나머지는 못 올렸습니다. ${friendlyError(e)}` : friendlyError(e))
    } finally {
      setUp(null)
      setTick(t => t + 1)
      if (done) bump()
    }
  }
  const go = (view: 'submit' | 'photo') => {
    if (view === 'photo') document.querySelector<HTMLElement>('.proj-site [data-tab="field"]')?.click()
    jumpTo(box.current, view === 'photo' ? '.proj-site' : '.sdocs')
  }

  const row = (key: string, name: string, sum: SlotSum | undefined, slot?: FolderSlot) => {
    const view = slot?.view ?? 'here'
    const files = (view === 'inbox' ? (sum?.own ?? 0) + (data?.mail ?? 0) : sum?.files) ?? 0
    const away = view === 'submit' || view === 'photo'
    const extra = view === 'photo' ? sum?.docs ?? 0 : 0 // 사진 폴더에 든 문서는 사진 탭에 없으니 여기서
    const on = open === key
    const toggle = () => setOpen(on ? null : key)
    const sending = up?.key === key
    return (
      <li
        key={key}
        className={`pf-item${over === key ? ' drag' : ''}`}
        onDragOver={e => { if (slot?.put && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); setOver(key) } }}
        onDragLeave={() => setOver(null)}
        onDrop={e => {
          setOver(null)
          if (!slot || view === 'inbox' || !e.dataTransfer.files.length) return // 수신 · 그 밖은 바깥(수신방 분류)이 받음
          e.preventDefault()
          e.stopPropagation()
          if (slot.put) void upload(slot, [...e.dataTransfer.files])
          else toast(view === 'photo' ? "현장 사진은 휴대폰 '촬영'이나 '현장 사진' 탭에서 올려 주세요." : "이 자료는 위 '제출 · 계약 자료'의 칸에 놓아 주세요.")
        }}
      >
        <div className="pf-row">
          <button type="button" className="pf-name" disabled={!files} aria-expanded={away ? undefined : on} onClick={away ? () => go(view as 'submit' | 'photo') : toggle}
            title={away ? (view === 'photo' ? "'현장 사진'에서 보기" : "위 '제출 · 계약 자료'에서 보기") : '파일 펼치기'}>
            {!away && files > 0 ? on ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : <i />}
            <span>{name}</span>
          </button>
          <b className={`pf-n${files ? '' : ' none'}`}>{data ? num(files) : ''}</b>
          <span className="pf-day">{day(sum?.latest ?? null)}</span>
          <span className="pf-act">
            {slot?.put ? (
              <button type="button" className="btn btn-outline btn-sm" disabled={!!up} title={`드라이브 ${slot.dirs.join(' › ')} 에 올리기 (끌어다 놓아도 됩니다)`} onClick={() => { want.current = slot; pick.current?.click() }}>
                <Upload size={12} /> {sending ? `${up.of > 1 ? `${up.n}/${up.of} · ` : ''}${Math.round(up.ratio * 100)}%` : '올리기'}
              </button>
            ) : away ? (
              <button type="button" className="link-btn t-cap" onClick={() => go(view as 'submit' | 'photo')}>{view === 'photo' ? '현장 사진에서' : '제출 · 계약에서'}</button>
            ) : null}
          </span>
          {sum?.folder ? <a className="icon-btn sm" href={folderUrl(sum.folder)} target="_blank" rel="noreferrer" aria-label={`${name} 드라이브에서 열기`} title="드라이브에서 이 폴더 열기"><ExternalLink size={13} /></a> : <i className="pf-gap" />}
        </div>
        {extra > 0 && <button type="button" className="link-btn t-cap pf-extra" aria-expanded={on} onClick={toggle}>사진이 아닌 파일 {num(extra)}개 {on ? '접기' : '보기'}</button>}
        {on && sum && (
          <div className="pf-open">
            {view === 'inbox' && inbox}
            {(view !== 'inbox' || sum.own > 0) && <SlotFiles project={project} sum={sum} only={view === 'inbox' ? 'own' : view === 'photo' ? 'docs' : 'all'} total={view === 'inbox' ? sum.own : view === 'photo' ? extra : files} depth={slot?.dirs.length ?? 0} tick={tick} onFile={onFile} />}
          </div>
        )}
        {on && !sum && view === 'inbox' && <div className="pf-open">{inbox}</div>}
      </li>
    )
  }
  const else_ = (key: string, name: string) => { const s = sums.get(key); return s?.files ? row(key, name, s) : null }

  return (
    <div className="pf" ref={box}>
      <div className="pf-top">
        <span className="t-cap">드라이브 프로젝트 폴더와 같은 차례 · 드라이브에 직접 넣은 파일도 5분 안에 보입니다</span>
        <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="파일 · 폴더 이름 찾기" aria-label="프로젝트 폴더에서 찾기" />
      </div>
      {words ? (
        <div className="pf-find" role="status">
          {found?.words !== words ? <span className="t-cap">찾는 중</span>
            : found.error ? <span className="t-cap">찾지 못했습니다. 잠시 뒤 다시 해 주세요.</span>
            : !found.rows.length ? <span className="t-cap">맞는 파일이 없습니다.</span>
            : <><span className="t-cap">{found.rows.length >= 300 ? '최근에 고친 300개까지 보입니다. 낱말을 더 넣어 좁혀 주세요.' : `${num(found.rows.length)}개`}</span><FileList key={words} rows={found.rows} depth={0} onFile={onFile} /></>}
        </div>
      ) : error && !data ? (
        <p className="t-cap" role="alert">폴더 목록을 불러오지 못했습니다. <button type="button" className="link-btn" onClick={reload}>다시 불러오기</button></p>
      ) : (
        <div className="pf-grid">
          {[0, 1].map(side => <div key={side} className="pf-col">{FOLDER_GROUPS.map((g, at) => at % 2 !== side ? null : (
            <section key={g.key} className="pf-group" style={{ order: at }} aria-label={g.dir}>
              {g.slots.length > 1 && <h3>{g.dir}</h3>}
              <ul>
                {g.slots.map(s => row(s.key, s.dirs[s.dirs.length - 1], sums.get(s.key), s))}
                {else_(`${g.key}/${ELSE}`, '그 밖')}
                {g.key === '납품도서' && else_(ELSE, '그 밖')}
              </ul>
            </section>
          ))}</div>)}
        </div>
      )}
      <input ref={pick} type="file" multiple hidden onChange={e => { const s = want.current; if (s) void upload(s, [...(e.target.files ?? [])]); e.target.value = '' }} />
    </div>
  )
}

/** 펼친 자리의 파일 — 최근 고친 순 */
function SlotFiles({ project, sum, only, total, depth, tick, onFile }: { project: Project; sum: SlotSum; only: Only; total: number; depth: number; tick: number; onFile: (f: DriveIndexFile) => void }) {
  const { api, version } = useApp()
  const keys = sum.keys.join('\n')
  const { data, error, reload } = useAsync(() => api.projectFolderFiles(project.id, sum.keys, only), [project.id, keys, only, tick, version], null as DriveIndexFile[] | null)
  if (!data) return <span className="t-cap">{error ? <>파일을 불러오지 못했습니다. <button type="button" className="link-btn" onClick={reload}>다시 불러오기</button></> : '불러오는 중'}</span>
  return <>
    <FileList rows={data} depth={depth} onFile={onFile} />
    {total > MAX && <span className="t-cap">최근 {MAX}개까지 보입니다. 오래된 파일은 위 칸에서 이름으로 찾습니다.</span>}
  </>
}

function FileList({ rows, depth, onFile }: { rows: DriveIndexFile[]; /** 이미 제목으로 보이는 앞 폴더 수 */ depth: number; onFile: (f: DriveIndexFile) => void }) {
  const [all, setAll] = useState(false)
  return <>
    <ul className="pf-files">
      {(all ? rows : rows.slice(0, SHOW)).map(f => {
        const segs = (f.path ?? '').normalize('NFC').split('/').filter(Boolean)
        // 맨 위의 견적서 폴더처럼 표준 자리보다 얕은 곳에 있으면 폴더를 모두 보임
        const where = (depth && slotKeyOf(segs[0] ?? '', '') === '협의자료/견적서' ? segs : segs.slice(depth)).join(' › ')
        return (
          <li key={f.id}>
            <FileText size={13} aria-hidden="true" />
            <button type="button" className="link-btn" disabled={!f.url} onClick={() => onFile(f)} title="눌러서 원본 보기">{breakName(f.name.normalize('NFC'))}</button>
            <span className="t-meta">{[day(f.modified_at), where].filter(Boolean).join(' · ')}</span>
          </li>
        )
      })}
    </ul>
    {rows.length > SHOW && <button type="button" className="link-btn t-cap" onClick={() => setAll(v => !v)}>{all ? '접기' : `${num(rows.length - SHOW)}개 더 보기`}</button>}
  </>
}

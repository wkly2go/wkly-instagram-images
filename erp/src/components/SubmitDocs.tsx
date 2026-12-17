// 제출 · 계약 자료 (2026-12-17 대표 '최종 견적서와 계약서 디자인시안등 우리가 제출하고 계약하는 자료를 모아 두는 곳을 따로 만들어
//  그리고 구글드라이브와 연동시키는 화면을 맨 위로')
//  - 프로젝트 화면 맨 위 · 칸 넷: 계약서 · 최종 견적서 · 디자인 시안 · 기타 제출
//  - 올리면 프로젝트 드라이브 01.협의자료/04.계약서 · 02.발신/<YYYYMMDD> - <종류> 에 새 파일 (드라이브 연동 규칙)
//    · 드라이브에 직접 넣은 파일도 5분 동기화 뒤 같은 칸에 보임 (자리 · 이름으로 칸을 정함 — lib/submitDocs.ts)
//  - 계약서 · 최종 견적서는 예전 '계약서 · 견적서' 칸 기록(project_docs)에도 남김 → 발주 리스트 · 업체별 결제 발주처 줄 · 비서가 그대로 읽음
//  - 업체 견적서는 업체 줄(협력업체 관리)에서만 · 드라이브 파일은 고치거나 지우지 않음 (목록에서 빼기는 예전 기록만)
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { FileText, Upload, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import type { ProjectDoc } from '../lib/api'
import { uploadLarge } from '../lib/gdrive'
import { saveOrderList } from '../lib/orderListFile'
import { SUBMIT_KINDS, kstDay, projectDocKind, submitItems, vendorNamesOf, type SubmitItem, type SubmitKind } from '../lib/submitDocs'
import type { DriveIndexFile, Project } from '../lib/types'
import { SectionHead } from './ui'
import { openLink } from './WebSearch'
import './SubmitDocs.css'

/** 드라이브 안 자리 (프로젝트 폴더 › 01.협의자료 아래) */
const HINT: Record<SubmitKind, string> = {
  계약서: '04.계약서',
  '최종 견적서': '02.발신 › 날짜 - 최종 견적서',
  '디자인 시안': '02.발신 › 날짜 - 디자인 시안',
  '기타 제출': '02.발신 › 날짜 - 기타 제출',
}
const SHOW = 4
const NO_FOLDER = "이 프로젝트는 드라이브 폴더가 아직 없습니다. 위 '드라이브 찾기'로 폴더를 연결한 뒤 올려 주세요."

/** 긴 파일 이름은 빈칸 · _ · · 뒤에서만 줄을 바꿈 (날짜 · 연번 AR2612-01 · 확장자가 한 덩어리로 남게) */
function nameParts(name: string): ReactNode[] {
  return name.split(/(?<=[_·])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]))
}
const dayLabel = (at: string | null) => {
  if (!at) return ''
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const k = new Date(d.getTime() + 9 * 3600_000).toISOString()
  const thisYear = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 4)
  return k.slice(0, 4) === thisYear ? `${k.slice(5, 7)}.${k.slice(8, 10)}` : `${k.slice(2, 4)}.${k.slice(5, 7)}.${k.slice(8, 10)}`
}

export function SubmitDocs({ project }: { project: Project }) {
  const { api, me, toast, version, bump } = useApp()
  const [tick, setTick] = useState(0)
  const { data } = useAsync(
    async () => {
      const [files, docs, pays, lines] = await Promise.all([
        api.listDriveIndex(project.id).catch(() => [] as DriveIndexFile[]),
        api.listProjectDocs(project.id).catch(() => [] as ProjectDoc[]),
        api.listPayments({ projectId: project.id }).catch(() => []),
        api.listBudgetLines(project.id).catch(() => []),
      ])
      return { files, docs, vendors: vendorNamesOf(pays, lines) }
    },
    [api, project.id, version, tick],
    null as null | { files: DriveIndexFile[]; docs: ProjectDoc[]; vendors: string[] },
  )
  const items = useMemo(() => submitItems(data?.files ?? [], data?.docs ?? [], data?.vendors ?? []), [data])
  const total = SUBMIT_KINDS.reduce((n, k) => n + items[k].length, 0)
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
        const dk = projectDocKind(kind)
        if (dk) {
          const docId = await api.addProjectDoc({ project_id: project.id, kind: dk, name: file.name, url: g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view` })
          // 최종 견적서는 품목 줄을 읽어 발주 리스트로도 (예전 '견적서' 칸과 같음 · 2026-12-03)
          if (dk === '견적서') note += await saveOrderList(api, project.id, docId, file, null, toast)
        }
        done++
      }
      toast(`${kind} ${done}개를 드라이브 ${where.replace(/\//g, ' › ')} 에 저장했습니다.${note}`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : `${kind}를 올리지 못했습니다.`
      toast(done ? `${done}개는 저장했고 나머지는 못 올렸습니다 — ${msg}` : msg)
    } finally {
      setUp(null)
      setTick(t => t + 1)
      if (done) bump()
    }
  }
  const remove = async (it: SubmitItem) => {
    if (!it.doc || !window.confirm(`'${it.name}' 을(를) 목록에서 뺄까요? 드라이브의 파일은 그대로 남습니다.`)) return
    await api.removeProjectDoc(it.doc.id).catch(e => toast(e instanceof Error ? e.message : '빼지 못했습니다.'))
    setTick(t => t + 1)
    bump()
  }

  return (
    <section className="sdocs" aria-label="제출 · 계약 자료">
      <SectionHead title="제출 · 계약 자료" count={total ? String(total) : undefined} right={<span className="t-cap">구글 드라이브 › 01.협의자료 와 늘 연동 · 직접 넣은 파일도 5분 안에</span>} />
      <div className="sd-grid">
        {SUBMIT_KINDS.map(kind => {
          const list = items[kind]
          const open = !!more[kind]
          const shown = open ? list : list.slice(0, SHOW)
          return (
            <div
              key={kind}
              className={`sd-box${drag === kind ? ' drag' : ''}`}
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
                <span className="sd-n">{list.length}</span>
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
              {shown.map(it => (
                <div key={it.key} className="sd-file">
                  <FileText size={13} aria-hidden="true" />
                  <button type="button" className="link-btn sd-name" onClick={() => openLink(it.url)} title={`${it.name} 열기`}>
                    {nameParts(it.name)}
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
              {!list.length && <span className="tx-sub sd-empty">{data ? '없음 · 끌어다 놓아도 됩니다' : '불러오는 중…'}</span>}
              {list.length > SHOW && (
                <button type="button" className="link-btn t-cap sd-more" onClick={() => setMore(m => ({ ...m, [kind]: !open }))}>
                  {open ? '접기' : `${list.length - SHOW}개 더 보기`}
                </button>
              )}
            </div>
          )
        })}
      </div>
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

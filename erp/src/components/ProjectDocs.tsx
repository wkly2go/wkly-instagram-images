// 프로젝트 계약서 · 견적서 보관 (2026-12-02 대표 '계약서와 견적서 저장공간 만들어')
//  - 협력업체 관리 위 '매출 계약' 줄 아래. 종류마다 여러 개 · 끌어다 놓거나 골라서 올림
//  - 파일은 드라이브 수신방(프로젝트 폴더)에 저장하고 표 project_docs 에는 이름 · 주소만 둠
//  - 견적서(엑셀 · PDF · 한글 · 워드 · 사진 · 압축)는 올릴 때 품목 줄을 읽어 아래 '현장 발주 리스트' 표로도 저장 (2026-12-03)
//  - 열기는 인트라넷 창 안에서, 빼기는 올린 사람 · 관리자 (드라이브 파일은 지우지 않음)
import { useRef, useState } from 'react'
import { FileText, Upload, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import type { ProjectDoc } from '../lib/api'
import { uploadLarge } from '../lib/gdrive'
import { saveOrderList } from '../lib/orderListFile'
import { OrderList } from './OrderList'
import { openLink } from './WebSearch'
import './ProjectDocs.css'

const KINDS: ProjectDoc['kind'][] = ['계약서', '견적서']

export function ProjectDocs({ projectId }: { projectId: string }) {
  const { api, me, toast } = useApp()
  const [tick, setTick] = useState(0)
  const { data } = useAsync(() => api.listProjectDocs(projectId), [projectId, tick], [] as ProjectDoc[])
  const [up, setUp] = useState<{ kind: string; ratio: number } | null>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const pick = useRef<HTMLInputElement>(null)
  const want = useRef<ProjectDoc['kind']>('계약서')

  const upload = async (kind: ProjectDoc['kind'], files: File[]) => {
    if (!files.length || up) return
    let note = ''
    try {
      for (const file of files.slice(0, 10)) {
        setUp({ kind, ratio: 0 })
        const s = await api.inboxUploadStart(projectId, { name: file.name, mime: file.type || 'application/octet-stream', size: file.size })
        const g = await uploadLarge('', file, s.folder_id, async () => s.url, r => setUp({ kind, ratio: r }))
        if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
        await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
        const docId = await api.addProjectDoc({ project_id: projectId, kind, name: file.name, url: g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view` })
        // 견적서는 품목 줄을 읽어 현장 발주 리스트로도 저장 (2026-12-03)
        if (kind === '견적서') note += await saveOrderList(api, projectId, docId, file, null, toast)
      }
      toast(`${kind}를 저장했습니다.${note}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : `${kind}를 올리지 못했습니다.`)
    } finally {
      setUp(null)
      setTick(t => t + 1)
    }
  }
  const remove = async (d: ProjectDoc) => {
    if (!window.confirm(`'${d.name}' 을(를) 목록에서 뺄까요? 드라이브의 파일은 그대로 남습니다.`)) return
    await api.removeProjectDoc(d.id).catch(e => toast(e instanceof Error ? e.message : '빼지 못했습니다.'))
    setTick(t => t + 1)
  }

  return (
    <div className="proj-docs">
      {KINDS.map(kind => {
        // 업체 줄에서 올린 견적서('[업체] 파일')는 그 업체 줄에서만 보임 — 여기에 모으지 않음 (2026-12-12 대표 '여기에 문서들을 취합할 필요없어')
        const list = data.filter(d => d.kind === kind && !/^\[[^\]]+\]\s/.test(d.name))
        return (
          <div
            key={kind}
            className={`proj-docs-box${drag === kind ? ' drag' : ''}`}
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
            <b>{kind}</b>
            {list.map(d => (
              <span key={d.id} className="proj-docs-file">
                <button type="button" className="link-btn" onClick={() => openLink(d.url)} title={`${d.name} · ${d.created_at.slice(0, 10)} 열기`}>
                  <FileText size={13} /> <span>{d.name}</span>
                </button>
                {(d.created_by === me.id || me.role === 'admin') && (
                  <button type="button" className="proj-docs-x" onClick={() => void remove(d)} title="목록에서 빼기" aria-label={`${d.name} 목록에서 빼기`}>
                    <X size={12} />
                  </button>
                )}
              </span>
            ))}
            {!list.length && <span className="tx-sub">없음</span>}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={!!up}
              onClick={() => {
                want.current = kind
                pick.current?.click()
              }}
              title={`${kind} 올리기 (끌어다 놓아도 됩니다)`}
            >
              <Upload size={12} /> {up?.kind === kind ? `올리는 중 ${Math.round(up.ratio * 100)}%` : '올리기'}
            </button>
          </div>
        )
      })}
      <OrderList projectId={projectId} tick={tick} docs={data} />
      <input ref={pick} type="file" hidden multiple accept=".pdf,image/*,.heic,.heif,.doc,.docx,.hwp,.hwpx,.xls,.xlsx,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.zip" onChange={e => (void upload(want.current, [...(e.target.files ?? [])]), (e.target.value = ''))} />
    </div>
  )
}

// 발주 리스트 화면 /order-list?project=<프로젝트 id> (2026-12-05 대표 지시 '별도의 페이지에서 열리게만들어' · 2026-12-17 이름 '발주 리스트')
//  - 프로젝트 화면에서는 한 줄 요약만 보이고, 표는 이 넓은 화면에서 엶. 내용 · 고치기는 components/OrderList 그대로
import { ArrowLeft } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { Link, useRouter } from '../lib/router'
import type { ProjectDoc } from '../lib/api'
import type { Project } from '../lib/types'
import { OrderList } from '../components/OrderList'
import { projectOptionLabel } from '../components/ProjectOptions'

export default function OrderListPage() {
  const { api, version } = useApp()
  const { query } = useRouter()
  const id = query.get('project') ?? ''
  const { data: projects } = useAsync(() => api.listProjects().catch(() => [] as Project[]), [api, version], [] as Project[])
  const { data: docs } = useAsync(() => (id ? api.listProjectDocs(id).catch(() => [] as ProjectDoc[]) : Promise.resolve([] as ProjectDoc[])), [api, id, version], [] as ProjectDoc[])
  const project = projects.find(p => p.id === id)
  if (!id) return <p className="tx-sub">프로젝트를 고르지 않았습니다. 프로젝트 화면의 ‘발주 리스트 · 열기’로 들어와 주세요.</p>
  return (
    <div className="col gap-12" data-no-fold>
      <div className="olp-head">
        <Link to={`/projects?id=${id}`} className="btn btn-outline btn-sm" title="이 프로젝트 화면으로 돌아가기"><ArrowLeft size={12} /> 프로젝트로</Link>
        <h1>{project ? projectOptionLabel(project) : '프로젝트'}</h1>
      </div>
      <OrderList projectId={id} tick={0} docs={docs} page />
    </div>
  )
}

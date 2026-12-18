// 발주 리스트 자리 (협력업체 관리 위 '매출 계약' 줄 아래)
//  - 2026-12-02 '계약서와 견적서 저장공간' 칸이 있던 곳 → 2026-12-17 대표 '우리가 제출하고 계약하는 자료를 모아 두는 곳을 따로 · 맨 위로'로
//    계약서 · 최종 견적서는 프로젝트 화면 맨 위 '제출 · 계약 자료'(SubmitDocs · 드라이브 01.협의자료 연동)로 옮김 — 여기에는 발주 리스트 요약만
//  - 견적서 기록(project_docs)은 그대로 읽음 (발주 리스트 줄의 근거 파일 이름) · 업체 견적서는 업체 줄에서
import { useApp, useAsync } from '../lib/app'
import type { ProjectDoc } from '../lib/api'
import { OrderList } from './OrderList'
import './ProjectDocs.css'

export function ProjectDocs({ projectId }: { projectId: string }) {
  const { api, version } = useApp()
  const { data } = useAsync(() => api.listProjectDocs(projectId).catch(() => [] as ProjectDoc[]), [projectId, version], [] as ProjectDoc[])
  return (
    <div className="proj-docs">
      <OrderList projectId={projectId} tick={0} docs={data} />
    </div>
  )
}

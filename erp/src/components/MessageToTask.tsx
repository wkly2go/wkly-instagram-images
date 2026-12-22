import { useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { dueHint, titleOf } from '../lib/msgTask'
import type { ChatMessage } from '../lib/types'
import { TaskAssignModal } from '../pages/Schedule'

/**
 * 채팅 메시지 → 할 일 (2026-12-22 · 그룹웨어 리서치 1번: Swit · NAVER WORKS · 두레이)
 * 원문 첫 줄 = 제목 · 글 속 '내일 · 12/28 · 30일까지' = 기한 · 붙은 프로젝트 = 프로젝트 · 원문은 메모에.
 * 출처는 origin_ref 'chat:<메시지 번호>' (tasks.origin 은 건드리지 않음 — 12/19 규칙)
 */
export default function MessageToTask({ m, projectId, onClose }: { m: ChatMessage; projectId?: string | null; onClose: () => void }) {
  const { api, me, profiles } = useApp()
  const { data, loading } = useAsync(async () => {
    const [projects, tasks] = await Promise.all([api.listProjects(), api.listTasks()])
    return { projects, tasks }
  }, [api], { projects: [], tasks: [] })
  if (loading) return null
  const due = dueHint(m.content, todayKey())
  // @이름 이 있으면 그 사람이 담당 · 없으면 나
  const named = profiles.find(p => p.active && !p.is_agent && m.content.includes(`@${p.name}`))
  return (
    <TaskAssignModal
      projects={data.projects}
      tasks={data.tasks}
      presetTitle={titleOf(m.content)}
      presetMemo={`채팅에서: ${m.content.trim().slice(0, 500)}`}
      presetRef={`chat:${m.id}`}
      presetProject={projectId ?? null}
      presetAssignee={named?.id ?? me.id}
      presetDate={due}
      onClose={onClose}
    />
  )
}

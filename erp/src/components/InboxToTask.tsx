import { useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { taskPreset } from '../lib/inboxTriage'
import type { AppNotification } from '../lib/types'
import { TaskAssignModal } from '../pages/Schedule'

/**
 * 활동 받은함 → 할 일 (2026-12-22 · 리서치 3차)
 * 알림 제목 · 본문으로 할 일 창을 미리 채움 — 사람이 고치고 '저장'을 눌러야 만들어진다.
 * 출처는 origin_ref ('chat:<스레드 첫 글>' · 'notif:<알림 번호>') — tasks.origin 은 건드리지 않음.
 */
export default function InboxToTask({ n, projectId, onClose }: { n: AppNotification; projectId?: string | null; onClose: () => void }) {
  const { api, me } = useApp()
  const { data, loading } = useAsync(async () => {
    const [projects, tasks] = await Promise.all([api.listProjects(), api.listTasks()])
    return { projects, tasks }
  }, [api], { projects: [], tasks: [] })
  if (loading) return null
  const p = taskPreset(n, todayKey())
  return (
    <TaskAssignModal
      projects={data.projects}
      tasks={data.tasks}
      presetTitle={p.title}
      presetMemo={p.memo}
      presetRef={p.ref}
      presetProject={projectId ?? null}
      presetAssignee={me.id}
      presetDate={p.due}
      onClose={onClose}
    />
  )
}

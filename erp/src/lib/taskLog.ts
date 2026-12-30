/**
 * 할 일 → 업무 일지 연동 (2026-11-17 대표 지시 '내할일을 수정하면 업무일지 까지 연동되게 만들어')
 * 할 일을 '진행 중' · '완료'로 바꾸면 서버(트리거 tasks_work_log · private.task_to_work_log)가 그날 업무 일지에 한 줄을 적는다.
 * 여기 글 모양은 SQL private.task_log_text 와 같아야 한다 — 한쪽을 바꾸면 다른 쪽도 함께 바꿀 것.
 */
const TASK_LOG_DONE = ' — 완료'
const TASK_LOG_DOING = ' — 진행 중'

/** 일지에 자동으로 적히는 글: '제목 — 완료' / '제목 — 진행 중' */
export const taskLogText = (title: string, status: string): string => `${(title ?? '').trim().slice(0, 300)}${status === '완료' ? TASK_LOG_DONE : TASK_LOG_DOING}`

/**
 * 쓴 일지 글에 제목이 들어 있는 내 할 일(가장 긴 제목 하나) — 그 할 일도 완료로 바꾸기 위해 찾는다.
 * 서버가 일지와 할 일을 잇는 조건(제목 네 글자 이상 · 글에 통째로 들어 있음)과 같아야 줄이 두 번 적히지 않는다.
 */
export const taskInLog = <T extends { title: string; status: string }>(content: string, open: T[]): T | undefined => {
  const text = content.toLowerCase()
  return open
    .filter(t => t.status !== '완료' && t.title.trim().length >= 4 && text.includes(t.title.trim().toLowerCase()))
    .sort((a, b) => b.title.trim().length - a.title.trim().length)[0]
}

/** 사람이 고치지 않은 자동 기록인지 (고친 기록은 서버가 덮어쓰거나 지우지 않는다) */
export const isTaskLogText = (content: string, title: string): boolean => content === taskLogText(title, '완료') || content === taskLogText(title, '진행 중')

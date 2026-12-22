// 프로젝트 종류별 할 일 템플릿: 할 일이 하나도 없는 프로젝트에서 '템플릿으로 시작' — 시작일을 고르면 단계별 할 일(제목 · 시작 · 마감)을 미리 보여 주고, 만들기를 눌러야 넣음.
// 지난 프로젝트에서 옮겨 오는 틀(lib/taskTemplate.ts)과 다름 — 이것은 코드에 적어 둔 기본 순서.
import { addDays } from './date.ts'

export interface TemplateStep {
  title: string
  /** 일정표 단계 */
  phase: string
  /** 시작일에서 며칠 뒤에 시작 */
  offset: number
  /** 걸리는 날 수 (1 = 하루) */
  days: number
}
export interface TaskTemplateDef { key: string; name: string; note: string; steps: TemplateStep[] }
export interface TemplateLine { key: string; title: string; phase: string; start_date: string; due_date: string }

export const TASK_TEMPLATES: TaskTemplateDef[] = [
  {
    key: 'popup',
    name: '팝업스토어',
    note: '기획 → 디자인 → 제작 발주 → 설치 → 운영 → 철수',
    steps: [
      { title: '기획', phase: '기획', offset: 0, days: 5 },
      { title: '디자인', phase: '디자인', offset: 5, days: 7 },
      { title: '제작 발주', phase: '제작', offset: 12, days: 9 },
      { title: '설치', phase: '설치', offset: 21, days: 2 },
      { title: '운영', phase: '운영', offset: 23, days: 14 },
      { title: '철수', phase: '철수', offset: 37, days: 1 },
    ],
  },
  {
    key: 'interior',
    name: '인테리어',
    note: '실측 → 설계 → 견적 → 발주 → 시공 → 준공 점검',
    steps: [
      { title: '실측', phase: '실측', offset: 0, days: 1 },
      { title: '설계', phase: '설계', offset: 1, days: 10 },
      { title: '견적', phase: '견적', offset: 11, days: 3 },
      { title: '발주', phase: '발주', offset: 14, days: 4 },
      { title: '시공', phase: '시공', offset: 18, days: 21 },
      { title: '준공 점검', phase: '준공', offset: 39, days: 1 },
    ],
  },
  {
    key: 'festival',
    name: '페스티벌 · 행사',
    note: '기획 → 섭외 → 제작 → 리허설 → 본행사 → 정산',
    steps: [
      { title: '기획', phase: '기획', offset: 0, days: 7 },
      { title: '섭외', phase: '섭외', offset: 7, days: 10 },
      { title: '제작', phase: '제작', offset: 17, days: 10 },
      { title: '리허설', phase: '리허설', offset: 27, days: 1 },
      { title: '본행사', phase: '본행사', offset: 28, days: 2 },
      { title: '정산', phase: '정산', offset: 30, days: 5 },
    ],
  },
]

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const isSunday = (key: string) => new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10))).getUTCDay() === 0

/** 템플릿 + 시작일 → 할 일 줄. 날짜는 계산한 그대로 두되 시작이 일요일이면 월요일로(마감이 시작보다 앞서면 시작일에 맞춤). 시작일이 날짜 꼴이 아니면 빈 목록 */
export function planFrom(tpl: TaskTemplateDef, start: string): TemplateLine[] {
  if (!DATE_RE.test(start) || addDays(start, 0) !== start) return []
  return tpl.steps.map((s, i) => {
    const raw = addDays(start, Math.max(0, s.offset))
    const begin = isSunday(raw) ? addDays(raw, 1) : raw
    const end = addDays(raw, Math.max(1, s.days) - 1)
    return { key: `${tpl.key}:${i}`, title: s.title, phase: s.phase, start_date: begin, due_date: end < begin ? begin : end }
  })
}

/** 프로젝트 분류 · 이름으로 먼저 골라 둘 템플릿 (못 고르면 첫 번째) */
export function suggestTemplate(project: { category?: string | null; name?: string | null }): string {
  const s = `${project.name ?? ''} ${project.category ?? ''}`
  if (/페스티벌|축제|행사|festival/i.test(s)) return 'festival'
  if (/인테리어|시공|설계|리모델링|interior/i.test(s)) return 'interior'
  return 'popup'
}

/** 만든 할 일의 출처 (tasks.origin_ref — origin 은 건드리지 않음) */
export const templateRef = (key: string) => `template:${key}`

/** 처음 보여 줄 시작일: 프로젝트 시작일과 오늘 중 늦은 날 (지난 프로젝트 시작일 그대로면 미리 보기가 전부 지연으로 보임 · 화면에서 고칠 수 있음) */
export function defaultStart(projectStart: string | null | undefined, today: string): string {
  return projectStart && DATE_RE.test(projectStart) && projectStart > today ? projectStart : today
}

/** 저장할 할 일 한 줄. 담당은 비워 둠 — 담당이 있으면 서버가 현장 단계 · 제목의 평일마다 '현장 직출' 출근 계획을 넣고 '새 할 일 배정' 알림을 보내는데, 템플릿 날짜는 짐작이라 만든 뒤 사람이 정함 */
export function templateTask(projectId: string, tplKey: string, l: TemplateLine) {
  return { project_id: projectId, title: l.title, phase: l.phase, start_date: l.start_date, due_date: l.due_date, status: '할 일' as const, assignee_id: null, origin_ref: templateRef(tplKey) }
}

/** 만든 뒤 알림 글. made = 앞에서부터 만든 건수 — 중간에 멈췄으면 만든 것 · 못 만든 것을 이름으로 알려 줌 */
export function savedMessage(titles: string[], made: number): string {
  if (made >= titles.length) return `할 일 ${titles.length}건을 만들었습니다. 프로젝트 일정에서 보입니다.`
  return `${titles.length}건 중 ${made}건을 만들었습니다(${titles.slice(0, made).join(' · ')}). 나머지(${titles.slice(made).join(' · ')})는 직접 추가해 주세요.`
}

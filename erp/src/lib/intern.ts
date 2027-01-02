// 인턴은 승인받은 프로젝트만 (2027-01-02 · 20270102080000_intern_access.sql) — 통신은 api.intern(이름, 값) 하나 (첫 화면 묶음 한도)
import type { TaskStatus } from './types'

export interface InternProject { id: string; code: string | null; name: string; status: string; start: string | null; end: string | null; place: string | null }
export interface InternTask { id: string; project: string; title: string; status: TaskStatus; start: string | null; due: string | null; who: string | null; mine: boolean }
export interface InternLog { id: string; day: string; content: string; project: string | null }
export interface InternDesk { me: { id: string; name: string; title: string | null }; boss: string | null; ask: string | null; projects: InternProject[]; tasks: InternTask[]; logs: InternLog[] }
/** 부서장이 보는 인턴 한 사람 (projects = 승인한 프로젝트 id) */
export interface InternPerson { id: string; name: string; title: string | null; stopped: boolean; dept: string | null; ask: string | null; projects: string[] }

/** DB 함수 intern_<이름> */
export type InternFn = 'desk' | 'task_add' | 'task_set' | 'log_add' | 'ask' | 'list' | 'project_set' | 'ask_close' | 'stop'

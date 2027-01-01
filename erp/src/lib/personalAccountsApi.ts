// 대표 개인 계정 (2026-12-20 대표 지시 '내 개인 계정을 넣고 외부에 노출 안되게' · '여러가지 계정' · '네이버도 연결해')
// 목록은 본인 것만 · 열쇠는 서버 금고에만 · 내용은 비서가 주인과의 1:1 대화에서만 읽음.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { addDays, todayKey } from './date'
import type { EventRef, MyEvent } from '../../supabase/functions/my-calendar/rules'
import type { Code, EventDetail, EventForm, WriteCalendar } from '../../supabase/functions/my-calendar/edit'

export type { EventDetail, EventForm, EventRef, MyEvent, WriteCalendar }
/** 내 구글 캘린더 일정 (본인에게만 · 저장하지 않음) */
export interface MyCalendar { events: MyEvent[]; errors: { account: string; error: string }[]; accounts: number; /** 일정을 만들고 고칠 수 있는 계정 수 */ writable?: number; /** 로그인했지만 보기만 허용한 계정 */ readonly?: string[] }
/** 까닭(code)에 따라 화면이 다르게 움직임 — conflict 는 최신 내용 다시 불러오기 */
export class CalendarError extends ApiError {
  code: Code | ''
  constructor(message: string, code: Code | '' = '') { super(message); this.code = code }
}

/** 개인 계정을 연결하거나 끊으면 window 에 알림 — 달력이 다시 읽음 */
export const ACCOUNTS_CHANGED = 'wkly-my-accounts'

const UNSURE = '저장됐는지 확인하지 못했습니다. 달력에서 확인해 주세요. 이 창에서 다시 눌러도 두 번 들어가지 않습니다.'

export interface PersonalAccount {
  id: string
  provider: 'google' | 'naver'
  email: string
  label: string | null
  connected_at: string
  last_used_at: string | null
  last_error: string | null
}

export interface PersonalAccountsApi {
  myPersonalAccounts(): Promise<PersonalAccount[]>
  addNaverPersonal(user: string, pass: string, label: string): Promise<{ account: string }>
  /** 구글 계정 연결 — 팀원은 캘린더만, 관리자는 메일 · 드라이브 읽기까지 허락한 코드로 */
  addMyCalendar(code: string): Promise<{ account: string }>
  /** 개인 지메일 — 일정은 구글 캘린더의 비공개 주소, 메일은 앱 비밀번호(관리자). 둘 중 하나만 넣어도 됨 (회사 로그인 창은 회사 계정만 받음) */
  addMyGmail(v: { email: string; url: string; pass: string }): Promise<{ account: string }>
  myCalendarEvents(from: string, to: string): Promise<MyCalendar>
  /** 내 구글 일정 만들기 · 고치기 · 지우기 — 내가 누를 때만. was = 연 때의 내용(그 뒤 구글에서 바뀌었으면 멈춤) · all = 반복 전체 */
  myGoogleCalendars(): Promise<{ calendars: WriteCalendar[]; errors: { account: string; error: string }[] }>
  myGoogleEvent(ref: EventRef): Promise<EventDetail>
  createGoogleEvent(to: Pick<WriteCalendar, 'account' | 'calendar'>, id: string, form: EventForm): Promise<void>
  updateGoogleEvent(ref: EventRef, was: EventDetail, form: EventForm, all: boolean): Promise<void>
  deleteGoogleEvent(ref: EventRef, was: EventDetail, all: boolean): Promise<void>
  labelPersonalAccount(id: string, label: string): Promise<void>
  removePersonalAccount(id: string): Promise<void>
}

export function createSupabasePersonalAccountsApi(sb: SupabaseClient): PersonalAccountsApi {
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const r = await sb.rpc(fn, args)
    if (r.error) throw new ApiError(r.error.message)
    return r.data as T
  }
  const invoke = async (fn: string, body: Record<string, unknown>, writes = false): Promise<Record<string, unknown>> => {
    const { data, error } = await sb.functions.invoke(fn, { body })
    if (error) {
      let msg = '네트워크 연결을 확인해 주세요.', code: Code | '' = '', told = false
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) { msg = j.error; code = j.code ?? ''; told = true } } catch { /* 그대로 */ }
      // 서버의 말을 듣지 못했으면 됐는지 모르는 것 — 안 됐다고 하면 또 넣게 됨
      if (!told && writes) throw new CalendarError(UNSURE, 'unsure')
      if (!told && (error as { context?: unknown }).context instanceof Response) msg = error.message
      throw new CalendarError(msg, code)
    }
    if (!data || data.ok === false || data.error) throw new ApiError(data?.error ?? '넣지 못했습니다.')
    return data
  }
  const call = async (fn: string, body: Record<string, unknown>) => ({ account: String((await invoke(fn, body)).account ?? '') })
  return {
    async myPersonalAccounts() { const d = await rpc<PersonalAccount[] | null>('my_personal_accounts'); return Array.isArray(d) ? d : [] },
    addNaverPersonal: (user, pass, label) => call('naver-mail', { action: 'personal_add', user, pass, label }),
    addMyCalendar: code => call('my-calendar', { action: 'connect', code }),
    addMyGmail: v => call('my-calendar', { action: 'gmail', ...v }),
    async myCalendarEvents(from, to) {
      const d = (await invoke('my-calendar', { action: 'events', from, to })) as Partial<MyCalendar>
      return { events: d.events ?? [], errors: d.errors ?? [], accounts: d.accounts ?? 0, writable: d.writable ?? 0, readonly: d.readonly ?? [] }
    },
    async myGoogleCalendars() { const d = await invoke('my-calendar', { action: 'calendars' }) as { calendars?: WriteCalendar[]; errors?: { account: string; error: string }[] }; return { calendars: d.calendars ?? [], errors: d.errors ?? [] } },
    async myGoogleEvent(ref) { return (await invoke('my-calendar', { action: 'event', ...ref })).event as EventDetail },
    async createGoogleEvent({ account, calendar }, id, form) { await invoke('my-calendar', { action: 'create', account, calendar, id, form }, true) },
    async updateGoogleEvent(ref, was, form, all) { await invoke('my-calendar', { action: 'update', ...ref, etag: was.etag, series: was.series?.etag, form, all }, true) },
    async deleteGoogleEvent(ref, was, all) { await invoke('my-calendar', { action: 'delete', ...ref, etag: was.etag, series: was.series?.etag, all }, true) },
    async labelPersonalAccount(id, label) { await rpc('my_personal_account_label', { p_id: id, p_label: label }) },
    async removePersonalAccount(id) { await rpc('my_personal_account_remove', { p_id: id }) },
  }
}

export function createDemoPersonalAccountsApi(): PersonalAccountsApi {
  const none = async (): Promise<never> => { throw new ApiError('개인 계정은 운영 계정에서만 넣을 수 있습니다.') }
  let on = true
  const day = todayKey(), base = { place: '', memo: '', start: null, end: null }
  let rows: { id: string; form: EventForm; etag: string; series?: string }[] = [
    { id: 'demo1', etag: '1', form: { ...base, title: '[예시] 치과 예약', from: day, to: day, start: '18:30', end: '19:00' } },
    { id: 'demo2', etag: '1', form: { ...base, title: '[예시] 가족 모임', from: addDays(day, 2), to: addDays(day, 2) } },
    ...[3, 10, 17].map(n => ({ id: `demo3-${n}`, etag: '1', series: 'demo3', form: { ...base, title: '[예시] 운동', from: addDays(day, n), to: addDays(day, n), start: '07:00', end: '08:00' } })),
  ]
  const find = (ref: EventRef) => { const r = rows.find(x => x.id === ref.event); if (!r) throw new CalendarError('구글에서 이미 지워진 일정입니다.', 'gone'); return r }
  const account: PersonalAccount = { id: 'demo-cal', provider: 'google', email: 'my-mail@example.com', label: null, connected_at: new Date().toISOString(), last_used_at: null, last_error: null }
  return {
    async myPersonalAccounts() { return on ? [{ ...account }] : [] },
    addMyCalendar: none,
    addMyGmail: none,
    async myCalendarEvents(from, to) {
      if (!on) return { accounts: 0, errors: [], events: [], writable: 0, readonly: [] }
      const events = rows.map((r): MyEvent => ({ key: r.id, title: r.form.title, from: r.form.from, to: r.form.to, time: r.form.start, place: r.form.place || null, link: null, account: account.email, ref: { account: account.id, calendar: 'demo', event: r.id } }))
      return { accounts: 1, errors: [], events: events.filter(e => e.to >= from && e.from <= to), writable: 1, readonly: [] }
    },
    async myGoogleCalendars() { return { errors: [], calendars: [{ account: account.id, email: account.email, calendar: 'demo', name: account.email, primary: true, shared: false }, { account: account.id, email: account.email, calendar: 'demo-family', name: '[예시] 가족', primary: false, shared: true }] } },
    async myGoogleEvent(ref) { const r = find(ref); return { form: { ...r.form }, etag: r.etag, link: null, calendar: account.email, zone: null, rich: false, shared: false, repeats: !!r.series, series: r.series ? { etag: r.etag, title: r.form.title, place: r.form.place, memo: r.form.memo, rich: false } : null } },
    async createGoogleEvent(_, id, form) { if (!rows.some(r => r.id === id)) rows.push({ id, form: { ...form, title: form.title.trim() }, etag: '1' }) },
    async updateGoogleEvent(ref, was, form, all) {
      const r = find(ref)
      if (r.etag !== was.etag) throw new CalendarError('그사이 구글에서 바뀐 일정입니다. 최신 내용을 불러온 뒤 다시 고쳐 주세요.', 'conflict')
      for (const x of all ? rows.filter(y => y.series === r.series) : [r]) { x.form = all ? { ...x.form, title: form.title, place: form.place, memo: form.memo } : { ...form }; x.etag = String(Number(x.etag) + 1) }
    },
    async deleteGoogleEvent(ref, _, all) { const r = find(ref); rows = rows.filter(x => (all ? x.series !== r.series : x !== r)) },
    addNaverPersonal: none,
    async labelPersonalAccount(_, label) { account.label = label.trim() || null },
    async removePersonalAccount() { on = false },
  }
}

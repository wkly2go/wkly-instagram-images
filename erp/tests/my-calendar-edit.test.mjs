// 내 구글 일정 만들기 · 고치기 · 지우기 — 서버 함수 전체를 가짜 로그인 · 가짜 금고 · 가짜 구글로 돌려 봄.
// 실제 주소로 나가는 요청이 하나라도 있으면 실패한다. 적힌 사람 · 일정은 모두 지어낸 것.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
import { createClient } from '@supabase/supabase-js'
import ICAL from 'ical.js'
import * as rules from '../supabase/functions/my-calendar/rules.ts'
import * as edit from '../supabase/functions/my-calendar/edit.ts'
import * as dav from '../supabase/functions/my-calendar/dav.ts'
import * as ics from '../supabase/functions/my-calendar/ics.ts'
import * as gcal from '../supabase/functions/my-calendar/gcal.ts'

const source = await readFile(new URL('../supabase/functions/my-calendar/index.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const res = (v, status = 200) => new Response(status === 204 ? null : JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } })
const copy = v => JSON.parse(JSON.stringify(v))
const RO = edit.READ, RW = `${edit.READ} ${edit.WRITE}`
const FEED = id => `https://calendar.google.com/calendar/ical/${encodeURIComponent(id)}/private-${'a'.repeat(32)}/basic.ics`
const timed = (id, d, a, b, more = {}) => ({ id, iCalUID: `${id}@google.com`, summary: id, status: 'confirmed', start: { dateTime: `${d}T${a}:00+09:00`, timeZone: 'Asia/Seoul' }, end: { dateTime: `${d}T${b}:00+09:00`, timeZone: 'Asia/Seoul' }, ...more })
const allDay = (id, from, until, more = {}) => ({ id, iCalUID: `${id}@google.com`, summary: id, status: 'confirmed', start: { date: from }, end: { date: until }, ...more })

/** people: 로그인 이름 → 그 사람의 계정 · google: 열쇠 → 권한과 보이는 캘린더 · cals: 캘린더 → 일정 */
function world({ people, secrets, google, cals, feeds = {} }) {
  let rev = 1
  const store = Object.fromEntries(Object.entries(cals).map(([id, list]) => [id, new Map(list.map(e => [e.id, { etag: `"${rev++}"`, organizer: { email: id, self: true }, ...e }]))]))
  const calls = [], marks = [], hooks = {}
  // 하루만 따로 고친 칸은 반복 전체를 고쳐도 남음
  const own = new Map(Object.values(cals).flat().filter(e => e.recurringEventId && e.own).map(e => [e.id, new Set(e.own)]))
  const bump = e => { e.etag = `"${rev++}"` }
  const merge = (e, p) => { for (const [k, v] of Object.entries(p)) { if (v === null) delete e[k]; else if (typeof v === 'object' && !Array.isArray(v)) { e[k] = { ...(e[k] ?? {}) }; merge(e[k], v) } else e[k] = v } }
  const okWhen = e => [e.start, e.end].every(w => !!w?.date !== !!w?.dateTime)
  async function googleApi(url, method, headers, body) {
    const key = headers.get('authorization')?.replace('Bearer token:', ''), g = google[key]
    if (!g || g.revoked) return res({ error: { code: 401 } }, 401)
    const path = url.pathname.replace('/calendar/v3/', '').split('/').map(decodeURIComponent)
    const fail = hooks.fail?.(method, path)
    if (fail) return fail
    if (path[2] === 'calendarList') {
      const min = { reader: 0, writer: 1, owner: 2 }, need = min[url.searchParams.get('minAccessRole')]
      return res({ items: g.list.filter(c => min[c.accessRole] >= need) })
    }
    assert.equal(path[0], 'calendars'); assert.equal(path[2], 'events')
    const row = g.list.find(c => c.id === path[1]), events = store[path[1]]
    if (!row || !events) return res({ error: { code: 404 } }, 404)
    const e = path[3] && events.get(path[3])
    if (method === 'GET' && !path[3] && url.searchParams.has('iCalUID')) {
      // 반복의 원본과, 따로 고친 날(own)만
      assert.equal(url.searchParams.get('singleEvents'), 'false')
      return res({ items: [...events.values()].filter(x => x.iCalUID === url.searchParams.get('iCalUID') && (!x.recurringEventId || own.has(x.id))) })
    }
    if (method === 'GET' && !path[3]) {
      const a = Date.parse(url.searchParams.get('timeMin')), b = Date.parse(url.searchParams.get('timeMax')), ms = w => Date.parse(w.dateTime ?? `${w.date}T00:00:00+09:00`)
      return res({ items: [...events.values()].filter(x => x.status !== 'cancelled' && !x.recurrence && ms(x.start) < b && ms(x.end) > a) })
    }
    if (method === 'GET') return e ? res(e) : res({ error: { code: 404 } }, 404)
    // 여기부터 쓰기
    assert.equal(url.searchParams.get('sendUpdates'), 'none', '안내 메일이 나가지 않아야 함')
    if (!g.scope.includes(edit.WRITE)) return res({ error: { errors: [{ reason: 'insufficientPermissions' }] } }, 403)
    if (row.accessRole === 'reader') return res({ error: { errors: [{ reason: 'forbidden' }] } }, 403)
    if (method === 'POST') {
      if (events.has(body.id)) return res({ error: { errors: [{ reason: 'duplicate' }] } }, 409)
      const n = { iCalUID: `${body.id}@google.com`, status: 'confirmed', organizer: { email: path[1], self: true }, ...body }
      if (!okWhen(n)) return res({}, 400)
      bump(n); events.set(n.id, n)
      return hooks.lost?.(method) ?? res(n)
    }
    assert.ok(headers.get('if-match'), '고치고 지울 때는 본 내용 그대로인지 확인해야 함')
    hooks.race?.(e)
    if (!e || e.status === 'cancelled') return res({ error: { code: 410 } }, 410)
    if (headers.get('if-match') !== e.etag) return res({ error: { code: 412 } }, 412)
    const kids = [...events.values()].filter(x => x.recurringEventId === e.id)
    if (method === 'DELETE') { for (const x of [e, ...kids]) { x.status = 'cancelled'; bump(x) } return hooks.lost?.(method) ?? res(null, 204) }
    assert.equal(method, 'PATCH')
    const next = copy(e); merge(next, body)
    if (!okWhen(next)) return res({}, 400)
    if (e.recurringEventId) own.set(e.id, new Set([...(own.get(e.id) ?? []), ...Object.keys(body)]))
    for (const x of [e, ...kids]) { merge(x, Object.fromEntries(Object.entries(body).filter(([k]) => x === e || !own.get(x.id)?.has(k)))); bump(x) }
    return hooks.lost?.(method) ?? res(e)
  }
  const fetch = async (input, init = {}) => {
    const req = input instanceof Request ? input : null
    const url = new URL(req?.url ?? String(input)), method = init.method ?? req?.method ?? 'GET', headers = new Headers(init.headers ?? req?.headers)
    const raw = init.body ?? null
    calls.push({ host: url.hostname, method, path: url.pathname, body: raw && url.hostname === 'www.googleapis.com' ? JSON.parse(raw) : null })
    if (url.hostname === 'www.googleapis.com') return googleApi(url, method, headers, raw ? JSON.parse(raw) : null)
    if (url.hostname === 'oauth2.googleapis.com') {
      const p = new URLSearchParams(String(raw)), g = google[p.get('refresh_token')]
      return g && !g.revoked ? res({ access_token: `token:${p.get('refresh_token')}`, expires_in: 3600, scope: g.scope }) : res({ error: 'invalid_grant' }, 400)
    }
    if (url.hostname === 'calendar.google.com') return feeds[url.href] ? new Response(feeds[url.href]) : new Response('', { status: 404 })
    assert.equal(url.hostname, 'mock.supabase.test', `모르는 주소로 나감: ${url.hostname}`)
    const who = headers.get('authorization')?.replace('Bearer ', ''), body = raw ? JSON.parse(raw) : {}
    if (url.pathname === '/auth/v1/user') return people[who] ? res({ id: who, aud: 'authenticated' }) : res({ message: 'bad jwt' }, 401)
    const rpc = url.pathname.split('/rpc/')[1]
    if (rpc === 'is_active_member') return res(!!people[who] && people[who].active !== false)
    if (rpc === 'my_personal_accounts') return res((people[who]?.accounts ?? []).map(a => ({ last_error: null, label: null, ...a })))
    // 금고와 표시는 서버 열쇠로만
    if (rpc) assert.equal(who, 'service', `${rpc} 는 서버만 부름`)
    if (rpc === 'personal_account_secret') return res(secrets[body.p_id] ?? null)
    if (rpc === 'personal_account_mark') { marks.push(body); return res(null, 204) }
    if (rpc === 'gdrive_secret_get') return res('client-secret')
    if (url.pathname.endsWith('/app_settings')) return res({ value: 'client-id' })
    assert.fail(`모르는 요청: ${url.pathname}`)
  }
  let handler
  const mods = { 'npm:@supabase/supabase-js@2.117.3': { createClient: (u, k, o) => createClient(u, k, { ...o, global: { ...(o?.global ?? {}), fetch } }) }, 'npm:ical.js@2.2.1': { default: ICAL, __esModule: true }, './rules.ts': rules, './edit.ts': edit, './dav.ts': dav, './ics.ts': ics, './gcal.ts': { ...gcal, readFeeds: (f, use) => gcal.readFeeds(f, use, fetch) }, '../agent-chat/personal.ts': { naverCheck: () => assert.fail('메일은 건드리지 않음') } }
  vm.runInNewContext(js, { exports: {}, module: {}, require: n => mods[n] ?? assert.fail(n), fetch, URL, URLSearchParams, Response, Headers, Request, AbortSignal, Promise, Date, Error, Map, Set, Number, String, Object, Array, JSON, console, Deno: { env: { get: k => ({ SUPABASE_URL: 'https://mock.supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon' })[k] }, serve: h => { handler = h } } })
  const call = async (who, body) => { const r = await handler(new Request('https://fn.test/my-calendar', { method: 'POST', headers: who ? { Authorization: `Bearer ${who}` } : {}, body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) } }
  const writes = () => calls.filter(c => c.host === 'www.googleapis.com' && c.method !== 'GET')
  return { call, writes, calls, store, hooks, marks, google, secrets }
}

const WORK = 'kim@company.example', HOME = 'kim.home@example.com', OTHER = 'lee@company.example'
const base = (over = {}) => world({
  people: { kim: { accounts: [{ id: 'a-kim', provider: 'google', email: WORK }] }, lee: { accounts: [{ id: 'a-lee', provider: 'google', email: OTHER }] }, out: { active: false, accounts: [] } },
  secrets: { 'a-kim': 'r-kim', 'a-lee': 'r-lee' },
  google: {
    'r-kim': { scope: RW, list: [{ id: WORK, summary: WORK, primary: true, selected: true, accessRole: 'owner' }, { id: HOME, summary: '집', selected: true, accessRole: 'writer' }, { id: 'kr.holiday@group.v.calendar.google.com', selected: true, accessRole: 'reader' }, { id: 'wkly@import.calendar.google.com', selected: true, accessRole: 'owner' }] },
    'r-lee': { scope: RW, list: [{ id: OTHER, summary: OTHER, primary: true, selected: true, accessRole: 'owner' }] },
  },
  cals: {
    [WORK]: [timed('meeting01', '2027-01-05', '10:00', '11:00', { description: '준비물', location: '성수' })],
    [HOME]: [allDay('familyday', '2027-01-09', '2027-01-10')],
    [OTHER]: [timed('leesecret', '2027-01-05', '10:00', '11:00')],
    'wkly@import.calendar.google.com': [allDay('dupfromfeed', '2027-01-07', '2027-01-08')],
  }, ...over,
})
const JAN = { action: 'events', from: '2027-01-01', to: '2027-01-31' }
const find = async (w, title, who = 'kim') => (await w.call(who, JAN)).events.find(e => e.title === title)
const openIt = async (w, title, who = 'kim') => { const e = await find(w, title, who), d = await w.call(who, { action: 'event', ...e.ref }); return { ref: e.ref, ...d.event } }
const save = (w, o, form, more = {}, who = 'kim') => w.call(who, { action: 'update', ...o.ref, etag: o.etag, series: o.series?.etag, form: { ...o.form, ...form }, ...more })

test('조회: 본인 일정만, 공유받은 캘린더까지 보이고 구독한 달력과 메모는 나가지 않는다', async () => {
  const w = base(), r = await w.call('kim', JAN)
  assert.deepEqual(r.events.map(e => e.title).sort(), ['familyday', 'meeting01'])
  assert.equal(r.writable, 1)
  assert.ok(r.events.every(e => e.ref.account === 'a-kim'))
  assert.ok(!JSON.stringify(r).includes('준비물') && !('uid' in r.events[0]) && !('cal' in r.events[0]))
  assert.deepEqual((await w.call('lee', JAN)).events.map(e => e.title), ['leesecret'])
  assert.equal(w.writes().length, 0)
})

test('만들기 · 고치기 · 지우기: 바뀐 칸만 보내고 나머지는 그대로', async () => {
  const w = base(), id = 'ab'.repeat(16)
  const cals = (await w.call('kim', { action: 'calendars' })).calendars
  assert.deepEqual(cals.map(c => [c.calendar, c.shared]), [[WORK, false], [HOME, true]])
  const made = await w.call('kim', { action: 'create', account: 'a-kim', calendar: HOME, id, form: { title: ' 치과 ', from: '2027-01-12', to: '2027-01-12', start: '18:30', end: '19:00', place: '', memo: '' } })
  assert.equal(made.ok, true)
  const e = w.store[HOME].get(id)
  assert.deepEqual([e.summary, e.start, e.end, e.attendees], ['치과', { dateTime: '2027-01-12T18:30:00+09:00', timeZone: 'Asia/Seoul' }, { dateTime: '2027-01-12T19:00:00+09:00', timeZone: 'Asia/Seoul' }, undefined])
  const o = await openIt(w, 'meeting01')
  assert.equal(o.form.memo, '준비물')
  assert.equal((await save(w, o, { title: '회의' })).ok, true)
  assert.deepEqual(w.writes().at(-1).body, { summary: '회의' })
  const again = await openIt(w, '회의')
  assert.equal((await w.call('kim', { action: 'delete', ...again.ref, etag: again.etag })).ok, true)
  assert.equal(await find(w, '회의'), undefined)
  // 바뀐 것이 없으면 구글에 쓰지 않음
  const n = w.writes().length, c = await openIt(w, '치과')
  assert.equal((await save(w, c, {})).same, true)
  assert.equal(w.writes().length, n)
})

test('계정 격리: 남의 계정 번호 · 남의 캘린더로는 조회도 쓰기도 안 된다', async () => {
  const w = base(), lee = await openIt(w, 'leesecret', 'lee')
  const form = { ...lee.form, title: '바꿈' }, id = 'cd'.repeat(16)
  for (const [who, body] of [
    ['kim', { action: 'event', ...lee.ref }], ['kim', { action: 'update', ...lee.ref, etag: lee.etag, form }], ['kim', { action: 'delete', ...lee.ref, etag: lee.etag }], ['kim', { action: 'create', account: 'a-lee', calendar: OTHER, id, form }],
    // 내 계정 번호에 남의 캘린더를 붙여도
    ['kim', { action: 'event', ...lee.ref, account: 'a-kim' }], ['kim', { action: 'create', account: 'a-kim', calendar: OTHER, id, form }], ['kim', { action: 'delete', ...lee.ref, account: 'a-kim', etag: lee.etag }],
    // 읽기만 되는 달력 · 구독한 달력 · 이상한 주소
    ['kim', { action: 'create', account: 'a-kim', calendar: 'kr.holiday@group.v.calendar.google.com', id, form }], ['kim', { action: 'create', account: 'a-kim', calendar: 'wkly@import.calendar.google.com', id, form }], ['kim', { action: 'create', account: 'a-kim', calendar: '../users/me', id, form }],
  ]) { const r = await w.call(who, body); assert.deepEqual([r.status, r.code], [404, 'not_found'], JSON.stringify(body)); assert.ok(!JSON.stringify(r).includes('leesecret')) }
  for (const who of [null, 'stranger', 'out']) for (const action of ['calendars', 'event', 'create', 'update', 'delete', 'events']) assert.equal((await w.call(who, { action, ...lee.ref })).status, 401)
  assert.equal(w.writes().length, 0)
})

test('권한: 보기만 허용한 계정은 예전처럼 보이고 쓰기는 막힌다 · 다시 허용하면 바로 됨', async () => {
  const w = base(), o = await openIt(w, 'meeting01')
  w.google['r-old'] = { ...w.google['r-kim'], scope: RO }; w.secrets['a-kim'] = 'r-old'
  const r = await w.call('kim', JAN)
  // 공유받은 캘린더는 수정을 허용한 뒤에만 더해짐 — 앞서 연결한 사람의 달력이 달라지지 않게
  assert.deepEqual([r.events.map(e => [e.title, e.ref]), r.writable, r.readonly], [[['meeting01', undefined]], 0, [WORK]])
  assert.deepEqual((await w.call('kim', { action: 'calendars' })).calendars, [])
  assert.equal((await save(w, o, { title: 'x' })).code, 'no_write')
  assert.equal(w.writes().length, 0)
  // 열쇠가 바뀌면 앞의 출입증을 쓰지 않음
  w.secrets['a-kim'] = 'r-kim'
  assert.equal((await save(w, o, { title: 'x' })).ok, true)
  w.google['r-kim'].revoked = true
  assert.match((await save(w, o, { title: 'y' })).error, /끊겼습니다/)
  assert.equal((await save(w, o, { title: 'y' })).status >= 400, true)
})

test('비공개 주소로 넣은 계정은 읽기만 되고, 같은 캘린더가 로그인으로도 보이면 한 번만 보인다', async () => {
  const file = ev => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...ev.flatMap(([uid, d, t]) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${uid.split('@')[0]}`, `DTSTART:202701${d}T${t}00Z`, `DTEND:202701${d}T${t}30Z`, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n')
  const people = { kim: { accounts: [{ id: 'a-kim', provider: 'google', email: WORK }, { id: 'a-app', provider: 'google', email: HOME }] } }
  const w = base({ people, secrets: { 'a-kim': 'r-kim', 'a-app': JSON.stringify({ feeds: [FEED(HOME), FEED('club@group.calendar.google.com')] }) }, feeds: { [FEED(HOME)]: file([['familyday@google.com', '08', '0100']]), [FEED('club@group.calendar.google.com')]: file([['club@google.com', '20', '0100'], ['meeting01@google.com', '05', '0100'], ['task-1@wkly-erp', '21', '0100'], ['plan-1@wkly-erp', '22', '0100']]) } })
  const r = await w.call('kim', JAN)
  // familyday 는 주소 쪽이 옛 날짜(8일)로 늦어 있어도 로그인 쪽(9일) 하나만 · meeting01 은 두 달력에 있어도 고칠 수 있는 하나만 · 인트라넷이 내보낸 할 일은 빠지고, 달력이 따로 그리지 않는 외근(plan)은 남음
  assert.deepEqual(r.events.map(e => [e.title, e.from, !!e.ref]).sort(), [['club', '2027-01-20', false], ['familyday', '2027-01-09', true], ['meeting01', '2027-01-05', true], ['plan-1', '2027-01-22', false]])
  assert.equal((await w.call('kim', { action: 'create', account: 'a-app', calendar: HOME, id: 'ef'.repeat(16), form: { title: 'x', from: '2027-01-01', to: '2027-01-01' } })).code, 'no_write')
  // 로그인 쪽을 못 읽으면 주소 쪽은 그대로 보임
  w.google['r-kim'].revoked = true
  const only = await w.call('kim', JAN)
  assert.ok(only.events.some(e => e.title === 'familyday' && e.from === '2027-01-08')); assert.equal(only.errors.length, 1)
})

test('충돌: 그사이 구글에서 바뀐 일정은 덮지도 지우지도 않는다', async () => {
  const w = base(), o = await openIt(w, 'meeting01'), e = w.store[WORK].get('meeting01')
  e.summary = '휴대폰에서 바꿈'; e.etag = '"phone"'
  for (const r of [await save(w, o, { title: '내 것' }), await w.call('kim', { action: 'delete', ...o.ref, etag: o.etag })]) assert.deepEqual([r.status, r.code], [409, 'conflict'])
  assert.equal(w.writes().length, 0)
  // 확인과 저장 사이에 바뀐 것은 구글이 막아 줌
  const p = await w.call('kim', { action: 'event', ...o.ref })
  w.hooks.race = x => { x.etag = '"race"'; w.hooks.race = null }
  assert.equal((await save(w, { ref: o.ref, ...p.event }, { title: '내 것' })).code, 'conflict')
  assert.equal(e.summary, '휴대폰에서 바꿈')
  // 확인값 없이 · 무엇이든 덮는 값으로는 못 함
  for (const etag of [undefined, '', '*']) assert.equal((await w.call('kim', { action: 'delete', ...o.ref, etag })).code, 'bad')
  e.status = 'cancelled'
  assert.equal((await save(w, { ref: o.ref, ...p.event }, { title: '내 것' })).code, 'gone')
  assert.equal((await w.call('kim', { action: 'delete', ...o.ref, etag: p.event.etag })).ok, true)
})

test('반복 일정: 이 날만과 전체가 섞이지 않고, 전체의 날짜와 시각은 바꾸지 않는다', async () => {
  const kid = d => timed(`gym_${d}`, `2027-01-${d}`, '07:00', '08:00', { summary: '운동', iCalUID: 'gym00@google.com', recurringEventId: 'gym00' })
  const w = base({ cals: { [WORK]: [timed('gym00', '2026-12-07', '07:00', '08:00', { summary: '운동', recurrence: ['RRULE:FREQ=WEEKLY'] }), kid('04'), kid('11'), kid('18')], [HOME]: [], [OTHER]: [] } })
  const list = async () => (await w.call('kim', JAN)).events.filter(e => e.ref.event.startsWith('gym')).map(e => [e.from, e.time, e.title])
  const at = async d => { const e = (await w.call('kim', JAN)).events.find(x => x.ref.event === `gym_${d}`), r = await w.call('kim', { action: 'event', ...e.ref }); return { ref: e.ref, ...r.event } }
  assert.equal((await list()).length, 3)
  const a = await at('04'); assert.ok(a.series.etag)
  assert.equal((await save(w, a, { from: '2027-01-05', to: '2027-01-05', start: '09:00', end: '10:00' })).ok, true)
  assert.deepEqual(await list(), [['2027-01-05', '09:00', '운동'], ['2027-01-11', '07:00', '운동'], ['2027-01-18', '07:00', '운동']])
  const b = await at('11')
  assert.equal((await save(w, b, { start: '06:00' }, { all: true })).code, 'bad')
  assert.equal((await save(w, b, { title: '수영' }, { all: true, series: '"old"' })).code, 'conflict')
  assert.equal((await save(w, b, { title: '수영' }, { all: true })).ok, true)
  assert.deepEqual(w.writes().at(-1).body, { summary: '수영' })
  assert.deepEqual((await list()).map(x => x[2]), ['수영', '수영', '수영'])
  const c = await at('18')
  assert.equal((await w.call('kim', { action: 'delete', ...c.ref, etag: c.etag })).ok, true)
  assert.equal((await list()).length, 2)
  const d = await at('11')
  assert.equal((await w.call('kim', { action: 'delete', ...d.ref, etag: d.etag, series: d.series.etag, all: true })).ok, true)
  assert.equal((await list()).length, 0)
})

test('반복 전체: 하루에만 초대한 손님이 있으면 막고, 그날만 다르게 적은 글이 모든 날로 퍼지지 않는다', async () => {
  const kid = (d, more) => timed(`gym_${d}`, `2027-01-${d}`, '07:00', '08:00', { summary: '운동', description: '준비물: 수건', iCalUID: 'gym00@google.com', recurringEventId: 'gym00', ...more })
  const master = timed('gym00', '2026-12-07', '07:00', '08:00', { summary: '운동', description: '준비물: 수건', recurrence: ['RRULE:FREQ=WEEKLY'] })
  const w = base({ cals: { [WORK]: [master, kid('04', { description: '오늘은 3층', own: ['description'] }), kid('11')], [HOME]: [], [OTHER]: [] } })
  const at = async d => { const ref = { account: 'a-kim', calendar: WORK, event: `gym_${d}` }, r = await w.call('kim', { action: 'event', ...ref }); return { ref, ...r.event } }
  const a = await at('04')
  assert.deepEqual([a.form.memo, a.series.memo, a.repeats, a.shared], ['오늘은 3층', '준비물: 수건', true, false])
  assert.equal((await save(w, a, { memo: `${a.series.memo}\n매주 회비` }, { all: true })).ok, true)
  assert.deepEqual(w.writes().at(-1).body, { description: '준비물: 수건\n매주 회비' })
  assert.deepEqual(['gym_04', 'gym_11'].map(i => w.store[WORK].get(i).description), ['오늘은 3층', '준비물: 수건\n매주 회비'])
  // 11일에만 손님 — 다른 날을 열어도 전체는 못 건드림
  const g = base({ cals: { [WORK]: [master, kid('04'), kid('11', { own: ['attendees'], attendees: [{ email: 'guest@example.com' }] })], [HOME]: [], [OTHER]: [] } })
  const r = (await g.call('kim', { action: 'event', account: 'a-kim', calendar: WORK, event: 'gym_04' })).event
  assert.deepEqual([r.series, r.repeats], [null, true])
  for (const action of ['update', 'delete']) assert.equal((await g.call('kim', { action, account: 'a-kim', calendar: WORK, event: 'gym_04', etag: r.etag, series: g.store[WORK].get('gym00').etag, all: true, form: { ...r.form, title: 'x' } })).code, 'locked')
  assert.equal(g.writes().length, 0)
  // 따로 고친 날의 목록을 읽다 끊기면 '손님 없음'으로 보지 않음
  const series = g.store[WORK].get('gym00').etag, all = { action: 'delete', account: 'a-kim', calendar: WORK, event: 'gym_04', etag: r.etag, series, all: true }
  g.hooks.fail = (m, p) => m === 'GET' && p[2] === 'events' && !p[3] ? new Response('{"items":[', { status: 200 }) : null
  assert.equal((await g.call('kim', all)).code, 'busy')
  assert.equal((await g.call('kim', JAN)).errors.length, 1)
  g.hooks.fail = null
  assert.equal(g.writes().length, 0)
  assert.equal((await g.call('kim', { action: 'delete', account: 'a-kim', calendar: WORK, event: 'gym_04', etag: r.etag })).ok, true)
  // 연 날만 먼저 지워졌으면 전체를 지웠다고 하지 않음
  assert.equal((await g.call('kim', all)).code, 'gone')
})

test('보이지 않는 캘린더는 고르게 하지 않고, 원래 그랬던 칸은 탓하지 않는다', async () => {
  const w = base({ cals: { [WORK]: [timed('notitle', '2027-01-05', '10:00', '11:00', { summary: undefined, description: `<p>${'가'.repeat(9000)}</p>` })], [HOME]: [], [OTHER]: [] } })
  w.google['r-kim'].list.push({ id: 'off@group.calendar.google.com', summary: '꺼 둔 것', accessRole: 'owner' })
  assert.deepEqual((await w.call('kim', { action: 'calendars' })).calendars.map(c => c.calendar), [WORK, HOME])
  const o = await openIt(w, '(제목 없음)')
  assert.equal((await save(w, o, { start: '09:00' })).ok, true)
  assert.deepEqual(Object.keys(w.writes().at(-1).body), ['start', 'end'])
})

test('시간대: 한국 시각으로 보이고, 다른 시간대 일정은 그 시간대를 지킨다 · 종일과 시각을 오갈 수 있다', async () => {
  const w = base({ cals: { [WORK]: [timed('nycall', '2027-01-06', '10:00', '11:00', { start: { dateTime: '2027-01-05T20:00:00-05:00', timeZone: 'America/New_York' }, end: { dateTime: '2027-01-05T21:00:00-05:00', timeZone: 'America/New_York' } }), timed('lateone', '2027-01-08', '22:00', '23:00', { end: { dateTime: '2027-01-09T00:00:00+09:00', timeZone: 'Asia/Seoul' } }), allDay('tripday', '2027-01-20', '2027-01-23')], [HOME]: [], [OTHER]: [] } })
  const ny = await openIt(w, 'nycall')
  assert.deepEqual([ny.form.from, ny.form.start, ny.form.end, ny.zone], ['2027-01-06', '10:00', '11:00', 'America/New_York'])
  await save(w, ny, { start: '12:00', end: '13:00' })
  assert.deepEqual(w.store[WORK].get('nycall').start, { dateTime: '2027-01-06T12:00:00+09:00', timeZone: 'America/New_York' })
  const late = await openIt(w, 'lateone')
  assert.deepEqual([late.form.to, late.form.end], ['2027-01-09', '00:00'])
  assert.equal((await save(w, late, { title: '늦은 약속' })).ok, true)
  assert.deepEqual(w.writes().at(-1).body, { summary: '늦은 약속' })
  const trip = await openIt(w, 'tripday')
  assert.deepEqual([trip.form.from, trip.form.to, trip.form.start], ['2027-01-20', '2027-01-22', null])
  assert.equal((await save(w, trip, { to: '2027-01-20', start: '09:00', end: '10:00' })).ok, true)
  assert.deepEqual(w.store[WORK].get('tripday').start, { dateTime: '2027-01-20T09:00:00+09:00', timeZone: 'Asia/Seoul' })
  assert.equal((await save(w, await openIt(w, 'tripday'), { start: null, end: null, to: '2027-01-21' })).ok, true)
  assert.deepEqual([w.store[WORK].get('tripday').start, w.store[WORK].get('tripday').end], [{ date: '2027-01-20' }, { date: '2027-01-22' }])
})

test('손대지 않는 일정: 참석자 · 남이 만든 것 · 생일 · 꾸민 메모', async () => {
  const one = (id, more) => timed(id, '2027-01-14', '10:00', '11:00', more)
  const w = base({ cals: { [WORK]: [one('guests', { attendees: [{ self: true }, { email: 'x@example.com' }] }), one('theirs', { organizer: { email: 'x@example.com' } }), one('birth', { eventType: 'birthday' }), one('fancy', { description: '<b>중요</b>' })], [HOME]: [], [OTHER]: [] } })
  const ev = (await w.call('kim', JAN)).events
  assert.deepEqual(ev.filter(e => e.ref).map(e => e.title), ['fancy'])
  const form = { title: 'x', from: '2027-01-14', to: '2027-01-14', start: '10:00', end: '11:00' }
  for (const id of ['guests', 'theirs', 'birth']) for (const action of ['event', 'update', 'delete']) assert.equal((await w.call('kim', { action, account: 'a-kim', calendar: WORK, event: id, etag: w.store[WORK].get(id).etag, form })).code, 'locked', `${id} ${action}`)
  const f = await openIt(w, 'fancy')
  assert.equal(f.rich, true)
  assert.equal((await save(w, f, { memo: '중요' })).code, 'locked')
  assert.equal(w.writes().length, 0)
  assert.equal((await save(w, f, { title: '제목만' })).ok, true)
  assert.equal(w.store[WORK].get('fancy').description, '<b>중요</b>')
})

test('답이 끊기면: 됐는지 확인하고, 다시 눌러도 두 개가 되지 않는다', async () => {
  const w = base(), id = '12'.repeat(16), form = { title: '약속', from: '2027-01-15', to: '2027-01-15', start: null, end: null, place: '', memo: '' }, make = f => w.call('kim', { action: 'create', account: 'a-kim', calendar: WORK, id, form: f })
  const cut = () => { throw new TypeError('network') }
  w.hooks.lost = cut
  assert.equal((await make(form)).ok, true)
  w.hooks.lost = null
  assert.equal((await make(form)).ok, true)
  assert.equal([...w.store[WORK].values()].filter(e => e.summary === '약속').length, 1)
  assert.equal((await make({ ...form, title: '다른 것' })).code, 'exists')
  const o = await openIt(w, '약속')
  w.hooks.lost = cut
  assert.equal((await save(w, o, { title: '바꾼 약속' })).ok, true)
  const p = await openIt(w, '바꾼 약속')
  assert.equal((await w.call('kim', { action: 'delete', ...p.ref, etag: p.etag })).ok, true)
  // 구글에 닿지도 못했으면 안 된 것으로
  w.hooks.lost = null
  const q = await openIt(w, 'meeting01')
  w.hooks.fail = m => m === 'GET' ? null : res({}, 503)
  for (const r of [await save(w, q, { title: 'z' }), await w.call('kim', { action: 'delete', ...q.ref, etag: q.etag }), await w.call('kim', { action: 'create', account: 'a-kim', calendar: WORK, id: '34'.repeat(16), form })]) assert.deepEqual([r.status, r.code], [503, 'busy'])
  assert.equal(w.store[WORK].get('meeting01').summary, 'meeting01')
  // 확인조차 안 되면 됐다고도 안 됐다고도 하지 않음
  let wrote = false
  w.hooks.fail = m => { if (m !== 'GET') { wrote = true; return res({}, 500) } return wrote ? res({}, 500) : null }
  assert.equal((await save(w, q, { title: 'z' })).code, 'unsure')
})

test('구글 오류는 할 일로 바꿔 말하고, 구글이 보낸 글을 옮기지 않는다', async () => {
  const w = base(), o = await openIt(w, 'meeting01')
  for (const [status, reason, code] of [[403, 'rateLimitExceeded', 'busy'], [429, 'x', 'busy'], [403, 'accessNotConfigured', 'google'], [403, 'insufficientPermissions', 'no_write'], [403, 'forbidden', 'locked'], [412, 'conditionNotMet', 'conflict'], [400, 'invalid', 'google']]) {
    w.hooks.fail = m => m === 'PATCH' ? res({ error: { message: '비밀 글', errors: [{ reason }] } }, status) : null
    const r = await save(w, o, { title: 'z' })
    assert.equal(r.code, code, reason); assert.ok(!r.error.includes('비밀 글'))
  }
  // 캘린더 하나가 막혀도 나머지는 보임
  w.hooks.fail = (m, p) => p[1] === HOME ? res({}, 404) : null
  const r = await w.call('kim', JAN)
  assert.deepEqual([r.events.map(e => e.title), r.errors.length], [['meeting01'], 1])
})

test('적은 값 확인: 없는 날짜 · 거꾸로 된 시각 · 빈 제목은 구글에 보내기 전에 멈춘다', async () => {
  const w = base(), ok = { title: '가', from: '2027-02-01', to: '2027-02-01', start: '10:00', end: '11:00' }
  for (const bad of [{ title: ' ' }, { from: '2027-02-30', to: '2027-03-01' }, { to: '2027-01-31' }, { end: '09:00' }, { start: '25:00' }, { end: null }, { from: '2027-01-01', to: '2029-01-01' }, { title: '가'.repeat(1001) }, { title: 7 }]) assert.equal((await w.call('kim', { action: 'create', account: 'a-kim', calendar: WORK, id: '56'.repeat(16), form: { ...ok, ...bad } })).code, 'bad', JSON.stringify(bad).slice(0, 60))
  assert.equal((await w.call('kim', { action: 'create', account: 'a-kim', calendar: WORK, id: 'NOT-HEX', form: ok })).code, 'bad')
  for (const event of ['..', 'a/b/c/d', '', 5]) assert.equal((await w.call('kim', { action: 'event', account: 'a-kim', calendar: WORK, event })).code, 'bad')
  assert.equal(w.calls.filter(c => c.host === 'www.googleapis.com' && c.method !== 'GET').length, 0)
})

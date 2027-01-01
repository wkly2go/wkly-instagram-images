import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ICAL from 'ical.js'
import { checkRange, slim } from '../supabase/functions/my-calendar/rules.ts'
import { calendarsOf, davUrl, NAVER_REFUSED, readNaver } from '../supabase/functions/my-calendar/dav.ts'
import { icsEvents } from '../supabase/functions/my-calendar/ics.ts'

test('one calendar page at a time', () => {
  assert.deepEqual(checkRange('2026-12-01', '2026-12-31'), { from: '2026-12-01', to: '2026-12-31' })
  for (const [a, b] of [['2026-12-31', '2026-12-01'], ['2026-01-01', '2026-12-31'], ['2026-12-1', '2026-12-31'], [null, '2026-12-31'], ['2026-13-01', '2026-13-02']]) assert.equal(checkRange(a, b), null)
})

test('all-day, timed and midnight events land on the right Korean days', () => {
  const day = (start: object, end: object) => { const [e] = slim([{ id: 'x', summary: 's', start, end }], 'me@example.com'); return [e.from, e.to, e.time] }
  assert.deepEqual(day({ date: '2026-12-28' }, { date: '2026-12-29' }), ['2026-12-28', '2026-12-28', null])
  assert.deepEqual(day({ date: '2026-12-30' }, { date: '2027-01-02' }), ['2026-12-30', '2027-01-01', null])
  assert.deepEqual(day({ dateTime: '2026-12-28T22:00:00+09:00' }, { dateTime: '2026-12-29T00:00:00+09:00' }), ['2026-12-28', '2026-12-28', '22:00'])
  assert.deepEqual(day({ dateTime: '2026-12-27T23:30:00Z' }, { dateTime: '2026-12-28T00:30:00Z' }), ['2026-12-28', '2026-12-28', '08:30'])
})

test('cancelled and declined events are left out and only safe links pass', () => {
  const start = { date: '2026-12-28' }, end = { date: '2026-12-29' }
  const list = slim([
    { id: '1', status: 'cancelled', start, end }, { id: '2', attendees: [{ self: true, responseStatus: 'declined' }], start, end },
    { id: '3', summary: ' ', htmlLink: 'javascript:alert(1)', start, end }, { id: '4', summary: '약속', htmlLink: 'https://www.google.com/calendar/event?eid=1', start, end },
  ], 'me@example.com')
  assert.deepEqual(list.map(e => [e.title, e.link]), [['(제목 없음)', null], ['약속', 'https://www.google.com/calendar/event?eid=1']])
})

const ics = (...ev: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE', ...ev.flatMap(e => ['BEGIN:VEVENT', ...e.split('\n'), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
const days = (...ev: string[]) => icsEvents(ICAL, ics(...ev), 'me@naver.com', '2027-01-01', '2027-01-31').map(e => [e.from, e.to, e.time, e.title])

test('Naver events: timed, all-day and floating times land on Korean days', () => {
  assert.deepEqual(days('UID:a\nSUMMARY:치과\nDTSTART;TZID=Asia/Seoul:20270105T093000\nDTEND;TZID=Asia/Seoul:20270105T103000'), [['2027-01-05', '2027-01-05', '09:30', '치과']])
  assert.deepEqual(days('UID:b\nSUMMARY:여행\nDTSTART;VALUE=DATE:20261230\nDTEND;VALUE=DATE:20270103'), [['2026-12-30', '2027-01-02', null, '여행']])
  assert.deepEqual(days('UID:c\nSUMMARY:밤\nDTSTART:20270106T230000Z\nDTEND:20270107T000000Z'), [['2027-01-07', '2027-01-07', '08:00', '밤']])
  assert.deepEqual(days('UID:d\nSUMMARY:떠\nDTSTART:20270108T070000\nDTEND:20270108T080000'), [['2027-01-08', '2027-01-08', '07:00', '떠']])
  assert.deepEqual(days('UID:e\nSUMMARY:지난달\nDTSTART;VALUE=DATE:20261201\nDTEND;VALUE=DATE:20261202'), [])
})

test('Naver repeats: only this month, skipping removed, moved and cancelled days', () => {
  const weekly = 'UID:w\nSUMMARY:수업\nDTSTART;TZID=Asia/Seoul:20240105T190000\nDTEND;TZID=Asia/Seoul:20240105T200000\nRRULE:FREQ=WEEKLY;BYDAY=FR\nEXDATE;TZID=Asia/Seoul:20270108T190000'
  const moved = 'UID:w\nSUMMARY:수업(옮김)\nRECURRENCE-ID;TZID=Asia/Seoul:20270115T190000\nDTSTART;TZID=Asia/Seoul:20270116T100000\nDTEND;TZID=Asia/Seoul:20270116T110000'
  const off = 'UID:w\nSUMMARY:수업\nSTATUS:CANCELLED\nRECURRENCE-ID;TZID=Asia/Seoul:20270122T190000\nDTSTART;TZID=Asia/Seoul:20270122T190000\nDTEND;TZID=Asia/Seoul:20270122T200000'
  // 2월 회차를 1월로 당긴 것도 보임
  const pulled = 'UID:w\nSUMMARY:당김\nRECURRENCE-ID;TZID=Asia/Seoul:20270205T190000\nDTSTART;TZID=Asia/Seoul:20270130T190000\nDTEND;TZID=Asia/Seoul:20270130T200000'
  assert.deepEqual(days(weekly, moved, off, pulled).map(e => [e[0], e[3]]).sort(), [['2027-01-01', '수업'], ['2027-01-16', '수업(옮김)'], ['2027-01-29', '수업'], ['2027-01-30', '당김']])
  // 끝을 날짜로만 준 되풀이: 마지막 날 수업도 보임
  assert.deepEqual(days('UID:u\nSUMMARY:끝\nDTSTART;TZID=Asia/Seoul:20261204T190000\nDTEND;TZID=Asia/Seoul:20261204T200000\nRRULE:FREQ=WEEKLY;UNTIL=20270115').map(e => e[0]), ['2027-01-01', '2027-01-08', '2027-01-15'])
  assert.deepEqual(days('UID:y\nSUMMARY:생일\nDTSTART;VALUE=DATE:19900120\nDTEND;VALUE=DATE:19900121\nRRULE:FREQ=YEARLY'), [['2027-01-20', '2027-01-20', null, '생일']])
  assert.equal(days('UID:z\nSUMMARY:약\nDTSTART;VALUE=DATE:20150101\nDTEND;VALUE=DATE:20150102\nRRULE:FREQ=DAILY').length, 31)
})

const multi = (...r: string[]) => `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">${r.join('')}</D:multistatus>`
const cal = (path: string, type: string, comp = 'VEVENT') => `<D:response><D:href>${path}</D:href><D:propstat><D:prop><D:resourcetype>${type}</D:resourcetype><C:supported-calendar-component-set><C:comp name="${comp}"/></C:supported-calendar-component-set></D:prop></D:propstat></D:response>`

test('Naver calendar list: only event calendars on Naver itself', () => {
  const xml = multi(cal('/caldav/me/calendar/', '<D:collection/>'), cal('/caldav/me/calendar/1/', '<D:collection/><C:calendar/>'), cal('/caldav/me/calendar/2/', '<D:collection/><C:calendar/>', 'VTODO'), cal('https://evil.example.com/x/', '<C:calendar/>'), cal('//evil.example.com/y/', '<C:calendar/>'))
  assert.deepEqual(calendarsOf(xml), ['https://caldav.calendar.naver.com/caldav/me/calendar/1/'])
  assert.equal(davUrl('http://caldav.calendar.naver.com/x'), null)
})

test('Naver read: bare id, read-only methods, one try when refused', async () => {
  const sent: [string, string, string | null][] = []
  const send = (status: number, body: (u: string) => string) => (async (u: string, o: RequestInit) => {
    sent.push([o.method!, u, new Headers(o.headers).get('authorization')])
    return new Response(body(u), { status })
  }) as unknown as typeof fetch
  const file = ics('UID:a\nSUMMARY:A &amp; B\nDTSTART;VALUE=DATE:20270105\nDTEND;VALUE=DATE:20270106')
  const ok = send(207, u => u.endsWith('.com/') ? multi('<D:response><D:href>/</D:href><D:propstat><D:prop><D:current-user-principal><D:href>/principals/users/me</D:href></D:current-user-principal></D:prop></D:propstat></D:response>')
    : u.includes('/principals/') ? multi('<D:response><D:href>/p</D:href><D:propstat><D:prop><C:calendar-home-set><D:href>/caldav/me/calendar/</D:href></C:calendar-home-set></D:prop></D:propstat></D:response>')
    : u.endsWith('/calendar/') ? multi(cal('/caldav/me/calendar/1/', '<C:calendar/>'))
    : multi(`<D:response><D:href>/1.ics</D:href><D:propstat><D:prop><C:calendar-data>${file}</C:calendar-data></D:prop></D:propstat></D:response>`))
  const list = await readNaver('me@naver.com', 'PASS', '2027-01-01', '2027-01-31', s => icsEvents(ICAL, s, 'me@naver.com', '2027-01-01', '2027-01-31'), ok)
  assert.deepEqual(list.map(e => [e.title, e.from, e.link]), [['A & B', '2027-01-05', 'https://calendar.naver.com/']])
  assert.equal(sent[0][2], `Basic ${btoa('me:PASS')}`)
  assert.ok(sent.every(([m, u]) => ['PROPFIND', 'REPORT'].includes(m) && u.startsWith('https://caldav.calendar.naver.com/')))
  sent.length = 0
  await assert.rejects(readNaver('me@naver.com', 'bad', '2027-01-01', '2027-01-31', () => [], send(401, () => '')), new RegExp(`^Error: ${NAVER_REFUSED}`))
  assert.equal(sent.length, 1)
})

test('Naver read: one blocked calendar does not hide the others or look like a refused login', async () => {
  const send = (bad: string[]) => (async (u: string) => u.endsWith('/calendar/') ? new Response(multi(cal('/caldav/me/calendar/1/', '<C:calendar/>'), cal('/caldav/me/calendar/2/', '<C:calendar/>')), { status: 207 })
    : bad.some(b => u.endsWith(b)) ? new Response('', { status: 401 })
    : new Response(multi(`<D:response><C:calendar-data>${ics('UID:a\nSUMMARY:A\nDTSTART;VALUE=DATE:20270105\nDTEND;VALUE=DATE:20270106')}</C:calendar-data></D:response>`), { status: 207 })) as unknown as typeof fetch
  const read = (bad: string[]) => readNaver('me@naver.com', 'PASS', '2027-01-01', '2027-01-31', s => icsEvents(ICAL, s, 'me@naver.com', '2027-01-01', '2027-01-31'), send(bad))
  assert.equal((await read(['/2/'])).length, 1)
  await assert.rejects(read(['/1/', '/2/']))
})

test('a refused Naver login stays marked until the account is connected again', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270101030000_my_accounts.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes(`like '${NAVER_REFUSED}%'`))
})

test('개인 지메일: 비공개 주소만 받고, 그 기간 일정만 읽는다', async () => {
  const { addFeed, appPass, icalOf, keptOf, near, readFeeds, readIcal } = await import('../supabase/functions/my-calendar/gcal.ts')
  const url = `https://calendar.google.com/calendar/ical/me%40example.com/private-${'0a'.repeat(16)}/basic.ics`
  assert.deepEqual(icalOf(` ${url}\n`), { url, account: 'me@example.com' })
  for (const bad of ['https://calendar.google.com/calendar/ical/me%40example.com/public/basic.ics', url.replace('calendar.google.com', 'calendar.google.com.evil.kr'), `${url}?x=1`, '1//refresh', '', null]) assert.equal(icalOf(bad), null)
  const ev = (...l: string[]) => ['BEGIN:VEVENT', ...l, 'END:VEVENT', ''].join('\r\n')
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${ev('UID:a', 'DTSTART:20270105T010000Z', 'DTEND:20270105T020000Z', 'SUMMARY:치과')}${ev('UID:b', 'DTSTART:20200105T010000Z', 'DTEND:20200105T020000Z', 'SUMMARY:옛일')}${ev('UID:c', 'DTSTART;VALUE=DATE:20200107', 'DTEND;VALUE=DATE:20200108', 'RRULE:FREQ=YEARLY', 'SUMMARY:생일')}${ev('UID:d', 'DTSTART:20200105T010000Z', 'RRULE:FREQ=WEEKLY;UNTIL=20210101T000000Z', 'SUMMARY:끝난 모임')}${ev('UID:e', 'DTSTART:20280105T010000Z', 'SUMMARY:내년')}END:VCALENDAR\r\n`
  const cut = near(ics, '2027-01-01', '2027-01-31')
  assert.ok(!/옛일|끝난 모임|내년/.test(cut))
  const got = icsEvents(ICAL, cut, 'me@example.com', '2027-01-01', '2027-01-31', 'https://calendar.google.com/calendar/r')
  assert.deepEqual(got.map(e => [e.title, e.from, e.time, e.link]), [['치과', '2027-01-05', '10:00', 'https://calendar.google.com/calendar/r'], ['생일', '2027-01-07', null, 'https://calendar.google.com/calendar/r']])
  await assert.rejects(readIcal(url, async () => new Response('no', { status: 404 })), (e: Error) => /바뀌었거나/.test(e.message) && !e.message.includes('private-'))
  assert.deepEqual(keptOf(JSON.stringify({ feed: url, pass: 'abcdabcdabcdabcd' })), { feeds: [url], pass: 'abcdabcdabcdabcd' })
  assert.deepEqual(keptOf(JSON.stringify({ feed: 'https://evil.kr/x.ics' })), { feeds: [], pass: undefined })
  assert.equal(keptOf('1//refresh'), null)
  // 다른 캘린더의 주소는 더하고, 같은 캘린더의 새 주소는 바꾼다
  const family = url.replace('me%40example.com', 'fam%40group.calendar.google.com'), fresh = url.replace('0a0a', '0b0b')
  assert.deepEqual(addFeed(addFeed([url], family), fresh), [family, fresh])
  const some = await readFeeds([url, family], t => [t.length], async u => (String(u) === url ? new Response(ics) : new Response('no', { status: 404 })))
  assert.deepEqual([some.events.length, /바뀌었거나/.test(some.error!)], [1, true])
  assert.equal(appPass('abcd efgh ijkl mnop'), 'abcdefghijklmnop')
  assert.equal(appPass('MyPassw0rd!'), null)
})

test('개인 지메일: 거절한 초대는 빼고, 못 읽는 일정 하나가 나머지를 가리지 않는다', async () => {
  const { near } = await import('../supabase/functions/my-calendar/gcal.ts')
  const ev = (...l: string[]) => ['BEGIN:VEVENT', ...l, 'END:VEVENT', ''].join('\r\n')
  const cal = (...e: string[]) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${e.join('')}END:VCALENDAR\r\n`
  const good = ev('UID:a', 'DTSTART:20270105T010000Z', 'DTEND:20270105T020000Z', 'SUMMARY:치과')
  const titles = (t: string) => icsEvents(ICAL, near(t, '2027-01-01', '2027-01-31'), 'me@example.com', '2027-01-01', '2027-01-31', 'L').map(e => e.title)
  const who = (stat: string) => ev('UID:b', 'DTSTART:20270106T010000Z', 'DTEND:20270106T020000Z', `ATTENDEE;PARTSTAT=${stat};CN=me:mailto:Me@example.com`, 'SUMMARY:초대')
  assert.deepEqual(titles(cal(good, who('DECLINED'))), ['치과'])
  assert.deepEqual(titles(cal(good, who('ACCEPTED'))), ['치과', '초대'])
  for (const bad of ['RRULE:FREQ=WEEKLY;BYDAY=XX', 'RRULE:FREQ=YEARLY;BYWEEKNO=2;BYMONTHDAY=3', '콜론이 없는 줄']) assert.deepEqual(titles(cal(ev('UID:x', 'DTSTART:20270104T010000Z', 'DTEND:20270104T020000Z', bad, 'SUMMARY:깨진 것'), good)).filter(t => t !== '깨진 것'), ['치과'], bad)
  // 기간 앞에서 시작해 걸쳐 있는 되풀이와, 끝 대신 길이를 준 일정
  assert.deepEqual(titles(cal(ev('UID:c', 'DTSTART;VALUE=DATE:20261201', 'DTEND;VALUE=DATE:20261213', 'RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20261229', 'SUMMARY:긴 일'), ev('UID:d', 'DTSTART:20261229T000000Z', 'DURATION:P5D', 'SUMMARY:길이'))).sort(), ['긴 일', '길이'])
})

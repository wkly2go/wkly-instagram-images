// 아티스트 일정: 사이트마다의 읽기 규칙과 화면 계산 (지어낸 이름만)
import test from 'node:test'
import assert from 'node:assert/strict'
import { read, when, type Source } from '../supabase/functions/artist-schedule/rules.ts'
import { canVisit, clash, decideBy, mentions, moved, pick, recommend, START, starsOf, suggest, teamsOf, toEvent, weeksOf, type StarPerson, type StarRow, type StarSource } from '../src/lib/studio/stars.ts'

const T = '2027-01-02' // 토요일
const src = (parser: Source['parser'], more: Partial<Source> = {}): Source => ({ id: 's', name: '시험', url: 'https://example.com/', parser, owner: '팬', kind: '아이돌', who: '', agency: '', sport: '', ...more })
const ics = (...v: string[]) => `BEGIN:VCALENDAR\r\n${v.map(x => `BEGIN:VEVENT\r\n${x}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR`

test('모음 자료: 가수와 소속사, 드라마와 영화, 음식 축제 제외, 공항 제외', () => {
  const raw = JSON.stringify({ artists: [{ name: 'TESTA', name_ko: '시험에이', slug: 'a', kind: 'group', agency: 'SM Entertainment' }, { name: 'Solo', slug: 'b', kind: 'soloist', agency: '처음 보는 회사' }], events: [
    { id: '1', category: 'kpop', type: 'tour', title: 'A', title_ko: '시험에이 서울 공연', date: '2027-01-10', end_date: '2027-01-11', time_kst: '18:00', location: 'KSPO Dome, Seoul', location_ko: '서울 KSPO돔', artist: { slug: 'a', name: 'TESTA' }, source_url: 'javascript:alert(1)' },
    { id: '2', category: 'kpop', type: 'tour', title: 'Solo in Tokyo', date: '2027-02-01', location: 'Tokyo', artist: { slug: 'b', name: 'Solo' }, confirmed: false },
    { id: '3', category: 'kfood', type: 'festival', title: '김치 축제', date: '2027-02-01', artist: null }, { id: '4', category: 'kmovie', type: 'premiere', title: '영화 시험', date: '2027-01-20', artist: null, description_ko: '시험배우 주연' },
    { id: '5', category: 'kpop', type: 'event', title: '시험에이 인천공항 출국', date: '2027-01-09', artist: { slug: 'a', name: 'TESTA' } }, { id: '6', category: 'kpop', type: 'release', title: '날짜 없음', date: '2027-02-31', artist: null }, { id: '7', category: 'kpop', type: 'tour', title: '지난 공연', date: '2026-12-01', artist: null },
  ] })
  const { events, people } = read(raw, src('kpopcal'), T)
  assert.deepEqual(events.map(e => e.uid), ['1', '4', '2'])
  assert.deepEqual([events[0].who, events[0].agency, events[0].home, events[0].ends_on, events[0].url], ['시험에이', 'SM엔터테인먼트', true, '2027-01-11', 'https://example.com/'])
  assert.deepEqual([events[1].kind, events[1].cat], ['배우', '개봉·첫 방송']); assert.equal(events[2].home, false); assert.match(events[2].title, /미확정/)
  assert.deepEqual(people.map(p => [p.name, p.kind, p.agency]), [['시험에이', '아이돌', 'SM엔터테인먼트'], ['Solo', '솔로 가수', '처음 보는 회사']])
  assert.throws(() => read('{"events":[]}', src('kpopcal'), T)); assert.throws(() => read('<html>', src('kpopcal'), T))
})
test('소속사 공식 화면: 이달 일정과 투어', () => {
  const li = (d: string, icon: string, t: string, p: string) => `<li><div class="date"><span class="f20">${d}</span></div><p class="time f20">18:00</p><img src="/schedule_ic_${icon}.svg"><h3 class="f24"><b>${t}</b><em>${p}</em></h3></li>`
  const html = `<!-- <ul class="schedule_list"></ul> --><p id="current-month">2027.01</p><ul class="schedule_list">${li('01.09', 'concert', 'TEST &amp; TOUR IN HONG KONG', 'ARENA')}${li('01.15', 'concert', '시험 콘서트', '서울 시험홀')}</ul>`
  const e = read(html, src('yg', { who: '시험비' }), T).events
  assert.deepEqual(e.map(x => [x.title, x.starts_on, x.time, x.home, x.cat]), [['TEST & TOUR IN HONG KONG', '2027-01-09', '18:00', false, '공연'], ['시험 콘서트', '2027-01-15', '18:00', true, '공연']])
  assert.throws(() => read('<html>점검 중</html>', src('yg'), T))
  const row = (d: string, c: string) => `<p class="TourItem_tour-item__date__x">${d}</p><p class="TourItem_tour-item__city__x">${c}</p><p class="TourItem_tour-item__venue__x">TBD</p>`
  const t = read(`<div class="TourList_tour-list">${row('FEBRUARY 6, 2027', 'SEOUL')}${row('FEBRUARY 7, 2027', 'SEOUL')}${row('MARCH 1, 2027', 'OSAKA')}</div>`, src('bighit', { who: '시험씨' }), T).events
  assert.deepEqual(t.map(x => [x.starts_on, x.ends_on, x.home, x.place]), [['2027-02-06', '2027-02-07', true, 'SEOUL'], ['2027-03-01', '2027-03-01', false, 'OSAKA']])
})
test('구독 캘린더: 시각, 종일, 줄 접힘, 경기 기간, 취소, 해마다 오는 날', () => {
  assert.deepEqual(when(';TZID=Asia/Seoul:20270320T140000'), { day: '2027-03-20', time: '14:00' }); assert.deepEqual(when(':20270320T150000Z'), { day: '2027-03-21', time: '00:00' }); assert.equal(when(':20270231'), null)
  const game = read(ics('UID:1\r\nDTSTART:20270320T050000Z\r\nDTEND:20270320T080000Z\r\nSUMMARY:[1R] 🏡 가나 vs\r\n  다라\r\nLOCATION:시험구장 (서울)', 'UID:2\r\nDTSTART:20270801T050000Z\r\nSUMMARY:먼 경기', 'UID:3\r\nDTSTART:20270321T050000Z\r\nSTATUS:CANCELLED\r\nSUMMARY:취소'), src('ics', { sport: '야구', kind: '스포츠 스타' }), T).events
  assert.deepEqual(game.map(e => [e.title, e.time, e.cat, e.place, e.home]), [['[1R] 가나 vs 다라', '14:00', '경기', '시험구장', true]])
  const fan = read(ics('UID:4\r\nDTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270112\r\nSUMMARY:시험밴드\r\nDESCRIPTION:시간: 19:30\\n예매\r\nLOCATION:추후 공개', 'UID:5\r\nDTSTART:20270104T110000Z\r\nSUMMARY:예매 오픈 · 시험밴드'), src('ics', { kind: '내한 아티스트' }), T).events
  assert.deepEqual(fan.map(e => [e.who, e.cat, e.starts_on, e.ends_on, e.time, e.place, e.home]), [['시험밴드', '예매', '2027-01-04', '2027-01-04', '20:00', '', null], ['시험밴드', '공연', '2027-01-10', '2027-01-11', '19:30', '', true]])
  assert.equal(read(ics('UID:6\r\nDTSTART;VALUE=DATE:20200110\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:시험 생일카페'), src('ics'), T).events[0].starts_on, '2027-01-10')
})

const source = (id: string, owner: StarSource['owner'], more: Partial<StarSource> = {}) => ({ id, name: id, url: 'https://e.com/' + id, link: '', about: '', parser: 'ics', owner, kind: '아이돌', who: '', agency: '', sport: '', enabled: true, checked_at: null, ok_at: null, count: 0, note: '', ...more }) as StarSource
const person = (name: string, kind: StarPerson['kind'], agency = '', sport = '', more: Partial<StarPerson> = {}): StarPerson => ({ id: name, name, alt: '', kind, agency, sport, active: true, by_hand: false, ...more })
let n = 0
const row = (source_id: string, who: string, title: string, starts_on: string, more: Partial<StarRow> = {}): StarRow => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, source_id, who, kind: '아이돌', agency: '', sport: '', cat: '공연', title, starts_on, ends_on: starts_on, time: '', place: '서울 시험홀', home: true, detail: '', url: 'https://e.com', hidden: false, changed_at: null, gone_at: null, ...more })
const sources = [source('공식', '공식'), source('모음', '모음'), source('팬', '팬'), source('꺼둠', '팬', { enabled: false })]
const people = [person('시험에이', '아이돌', '가기획', '', { alt: 'TESTA' }), person('수아', '배우', '나액터스'), person('타자', '스포츠 스타', '곰', '야구'), person('안봄', '솔로 가수', '', '', { active: false })]

test('두 곳에 올라온 같은 일정은 한 줄, 공식이 먼저. 꺼 둔 곳과 보지 않는 인물은 빠짐', () => {
  const list = starsOf([row('모음', 'TESTA', '시험에이 콘서트', '2027-01-10', { ends_on: '2027-01-11' }), row('공식', '시험에이', '공식 공연', '2027-01-11', { time: '18:00' }), row('모음', '시험에이', '시험에이 발매', '2027-01-10', { cat: '발매' }), row('꺼둠', '시험에이', 'x', '2027-01-10'), row('모음', '안봄', 'y', '2027-01-10'), row('모음', 'z', '빠진 것', '2027-01-10', { gone_at: T })], sources, people, [], T)
  const show = list.filter(s => s.cat === '공연'); assert.equal(list.length, 2); assert.equal(show.length, 1)
  assert.deepEqual([show[0].owner, show[0].time, show[0].title, show[0].agency, show[0].from.length, show[0].ids.length], ['공식', '18:00', '시험에이 콘서트', '가기획', 2, 2])
})
test('배우는 작품 소개에서, 선수는 구단 경기에서, 팝업은 이름에서 잇는다', () => {
  assert.ok(mentions('수아와 도현 주연', '수아')); assert.ok(!mentions('수아트 전시', '수아')); assert.ok(!mentions('IVERY', 'IVE')); assert.ok(mentions('IVE 팝업', 'ive'))
  assert.deepEqual(teamsOf('[3R] 용 vs 곰'), ['용', '곰'])
  const list = starsOf([row('모음', '', '영화 시험', '2027-01-10', { kind: '배우', cat: '개봉·첫 방송', detail: '수아 주연', home: null }), row('팬', '', '용 vs 곰', '2027-01-12', { sport: '야구', cat: '경기', kind: '스포츠 스타' })], sources, people, [{ id: 'p', title: '시험에이 팝업', starts: '2026-12-20', ends: '2027-01-20', venue: '시험관', region: '성수' }, { id: 'q', title: '빵 팝업', starts: T, ends: T, venue: '', region: '' }], T)
  assert.deepEqual(list.map(s => s.names), [['시험에이'], ['수아'], ['타자']])
  assert.equal(pick(list, { ...START, kind: '스포츠 스타', group: '곰' }, T).length, 1); assert.equal(pick(list, { ...START, way: 'write' }, T).length, 1); assert.equal(pick(list, START, T).length, 2)
  assert.equal(weeksOf(list, T)[0].monday, '2026-12-28', '이미 시작한 팝업은 이번 주에')
})
test('날짜와 시각 제안, 취재 일정으로 바꾸기', () => {
  const one = (r: Partial<StarRow>) => starsOf([row('팬', '시험에이', '시험', '2027-01-10', r)], sources, people, [], T)[0]
  assert.deepEqual(suggest(one({ cat: '팝업·전시', ends_on: '2027-01-30' }), T), { day: '2027-01-15', time: '14:00' }, '긴 일정은 금요일')
  assert.deepEqual(suggest(one({ time: '18:30' }), T), { day: '2027-01-10', time: '15:30' }); assert.deepEqual(suggest(one({ time: '18:30', cat: '경기' }), T).time, '16:30')
  assert.deepEqual(suggest(one({ cat: '발매', home: null }), T), { day: '2027-01-10', time: '10:00' })
  assert.equal(decideBy('2027-01-15', T), '2027-01-13'); assert.equal(decideBy('2027-01-12', T), '2027-01-06'); assert.equal(decideBy('2027-01-04', T), '')
  const s = one({ time: '23:30' }), e = toEvent(s, { day: '2027-01-10', time: '23:00' }, '담당', T)
  assert.deepEqual([e.id, e.status, e.ends_at], [s.id, 'tentative', '2027-01-10T16:00:00.000Z']); assert.match(e.details, /팬이나 개인이/); assert.match(e.title, /^\[취재\]/)
  const again = toEvent(s, { day: '2027-01-10', time: '10:00' }, '', T, { ...e, status: 'cancelled', updated_at: 'U', article_id: 'A' }); assert.deepEqual([again.status, again.updated_at, again.article_id], ['tentative', 'U', 'A'])
  assert.ok(toEvent(one({ title: '가'.repeat(200), place: '나'.repeat(160) }), { day: T, time: '10:00' }, '', T).title.length <= 160)
  assert.equal(clash({ day: '2027-01-10', time: '22:00' }, 'x', [e]), e.title); assert.equal(clash({ day: '2027-01-10', time: '20:00' }, 'x', [e]), ''); assert.ok(canVisit(s))
})
test('추천은 한 인물에 하나, 이미 넣은 것은 빼고. 넣은 뒤 바뀐 것을 알린다', () => {
  const rows = [row('모음', '시험에이', '공연', '2027-01-10'), row('모음', '시험에이', '팝업', '2027-01-12', { cat: '팝업·전시' }), row('모음', '', '경기', '2027-01-12', { cat: '경기' }), row('모음', '먼가수', '먼 공연', '2027-04-12')]
  const list = starsOf(rows, sources, people, [], T), got = recommend(list, [], T); assert.deepEqual(got.map(s => s.title), ['팝업'])
  const e = { ...toEvent(got[0], suggest(got[0], T), '', T), updated_at: '2027-01-03T00:00:00Z' }; assert.deepEqual(recommend(list, [e], T).map(s => s.title), ['공연'])
  const at = Date.parse('2027-01-05'), say = (more: Partial<StarRow>) => moved([{ ...rows[1], ...more }], [e], at).map(m => m.say)
  assert.deepEqual(say({}), []); assert.deepEqual(say({ changed_at: '2027-01-01T00:00:00Z' }), []); assert.match(say({ changed_at: '2027-01-04T00:00:00Z' })[0], /바뀌었/); assert.match(say({ gone_at: '2027-01-04T00:00:00Z' })[0], /빠졌/)
})

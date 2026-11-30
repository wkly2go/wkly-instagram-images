import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseWeather, weatherLabel, todayAgenda } from '../src/lib/phoneBrief.ts'

test('weather: reads a well-formed answer and refuses anything else', () => {
  const w = parseWeather({ current: { temperature_2m: 3.6, weather_code: 3 }, daily: { temperature_2m_max: [7.2], temperature_2m_min: [-1.4], precipitation_probability_max: [70], weather_code: [61] } })
  assert.deepEqual(w, { now: 4, hi: 7, lo: -1, rain: 70, label: '비', tip: '우산을 챙기세요' })
  assert.equal(parseWeather({}), null)
  assert.equal(parseWeather(null), null)
  assert.equal(parseWeather({ current: { temperature_2m: 'x' }, daily: {} }), null)
  assert.equal(weatherLabel(0), '맑음')
  assert.equal(weatherLabel(73), '눈')
  assert.equal(parseWeather({ current: { temperature_2m: 1, weather_code: 0 }, daily: { temperature_2m_max: [2], temperature_2m_min: [-8], weather_code: [0] } })?.tip, '많이 춥습니다')
})
test('agenda: my events by time, then what is due today, late counted apart', () => {
  const tasks = [
    { id: '1', title: '견적 보내기', assignee_id: 'me', due_date: '2026-11-29', status: '할 일' },
    { id: '2', title: '남의 일', assignee_id: 'x', due_date: '2026-11-29', status: '할 일' },
    { id: '3', title: '끝낸 일', assignee_id: 'me', due_date: '2026-11-29', status: '완료' },
    { id: '4', title: '밀린 일', assignee_id: 'me', due_date: '2026-11-20', status: '진행 중' },
    { id: '5', title: '시공', assignee_id: 'me', start_date: '2026-11-28', due_date: '2026-12-02', status: '진행 중' },
  ]
  const events = [
    { id: 'a', title: '미팅', start_date: '2026-11-29', end_date: '2026-11-29', start_time: '14:00:00' },
    { id: 'b', title: '종일 행사', start_date: '2026-11-28', end_date: '2026-11-30', start_time: null },
    { id: 'c', title: '끝난 일정', start_date: '2026-11-29', end_date: '2026-11-29', start_time: '09:00:00', done: true },
    { id: 'd', title: '내일', start_date: '2026-11-30', end_date: '2026-11-30', start_time: null },
  ]
  const a = todayAgenda(tasks, events, 'me', '2026-11-29')
  assert.deepEqual(a.lines.map(l => `${l.time} ${l.title}`), ['14:00 미팅', '종일 종일 행사', '마감 견적 보내기', '진행 시공'])
  assert.equal(a.late, 1)
  assert.equal(todayAgenda(tasks, events, 'me', '2026-11-29', 2).more, 2)
})

import { fromKma } from '../src/lib/phoneBrief.ts'
test('weather: the weather-agency value from the server', () => {
  assert.deepEqual(fromKma({ source: 'kma', now: '3', hi: '8.0', lo: '-1.0', sky: '4', pty: '0', rain: 30, wet: false, snow: false }), { now: 3, hi: 8, lo: -1, rain: 30, label: '흐림', tip: '' })
  assert.equal(fromKma({ source: 'kma', now: '1', hi: '2', lo: '-3', sky: '4', pty: '3', snow: true })?.tip, '눈 소식이 있습니다')
  assert.equal(fromKma({ source: 'kma', now: '1', hi: '2', lo: '0', pty: '1', wet: true })?.label, '비')
  assert.equal(fromKma(null), null)
  assert.equal(fromKma({ source: 'kma', now: '1' }), null)
  assert.equal(fromKma({ now: 1, hi: 2, lo: 0 }), null)
})

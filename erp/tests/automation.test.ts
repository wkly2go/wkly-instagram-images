import assert from 'node:assert/strict'
import test from 'node:test'
import { AUTO_CATALOG, AUTO_GROUPS, autoSummary, cronKo, groupJobs, jobState, msLabel, stepWhen, type AutoJob } from '../src/lib/automation.ts'

const job = (name: string, schedule: string, o: Partial<AutoJob> = {}): AutoJob => ({ name, schedule, active: true, last_status: 'succeeded', last_start: '2026-12-19T00:00:00Z', last_ms: 100, last_note: null, runs_24h: 10, fails_24h: 0, ...o })

test('예약 글(UTC)을 한국 시각 사람 말로', () => {
  assert.equal(cronKo('* * * * *'), '1분마다')
  assert.equal(cronKo('*/20 * * * *'), '20분마다')
  assert.equal(cronKo('2-59/5 * * * *'), '5분마다')
  assert.equal(cronKo('3,8,13,18,23,28,33,38,43,48,53,58 * * * *'), '5분마다')
  assert.equal(cronKo('7,17,27,37,47,57 * * * *'), '10분마다')
  assert.equal(cronKo('17,47 * * * *'), '30분마다')
  assert.equal(cronKo('8,23,38,53 * * * *'), '15분마다')
  assert.equal(cronKo('41 * * * *'), '매시 41분')
  assert.equal(cronKo('37 */3 * * *'), '3시간마다 (37분)')
  assert.equal(cronKo('0 0 * * 1-5'), '평일 09:00')
  assert.equal(cronKo('12 0 * * 1-5'), '평일 09:12')
  assert.equal(cronKo('23 9 * * 1-5'), '평일 18:23')
  assert.equal(cronKo('40 23 * * 0-4'), '평일 08:40', '자정을 넘으면 요일이 하루 밀림')
  assert.equal(cronKo('7 21 * * *'), '매일 06:07')
  assert.equal(cronKo('1 15 * * *'), '매일 00:01')
  assert.equal(cronKo('10 19 * * 0'), '매주 월요일 04:10')
  assert.equal(cronKo('30 7 * * 5'), '매주 금요일 16:30')
  assert.equal(cronKo('10 0 * * 1'), '매주 월요일 09:10')
  assert.equal(cronKo('5 0 1 * *'), '매달 1일 09:05')
  assert.equal(cronKo('19 0,6,12,18 * * *'), '하루 4번 (03:19 · 09:19 · 15:19 · 21:19)')
  assert.equal(cronKo('17 2,5,8,11,14,17,20,23 * * *'), '하루 8번 (02:17 · 05:17 · 08:17 …)')
  assert.equal(cronKo('@daily'), '@daily', '못 읽는 꼴은 그대로')
  assert.equal(cronKo('0 0 1 1 *'), '0 0 1 1 *')
})

test('영업 맥박 단계의 주기', () => {
  assert.equal(stepWhen({ every_min: 5, at_hours: null, at_minutes: null, at_dow: null }), '5분마다')
  assert.equal(stepWhen({ every_min: 60, at_hours: null, at_minutes: null, at_dow: null }), '1시간마다')
  assert.equal(stepWhen({ every_min: null, at_hours: [15], at_minutes: [5], at_dow: null }), '매일 00:05')
  assert.equal(stepWhen({ every_min: null, at_hours: [0, 6], at_minutes: [30, 30], at_dow: null }), '하루 2번 (09:30 · 15:30)')
  assert.equal(stepWhen({ every_min: null, at_hours: null, at_minutes: null, at_dow: null }), '부를 때만')
})

test('상태 · 묶음 · 요약', () => {
  assert.equal(jobState(job('a', '* * * * *')), '정상')
  assert.equal(jobState(job('a', '* * * * *', { active: false, fails_24h: 3 })), '꺼짐')
  assert.equal(jobState(job('a', '* * * * *', { fails_24h: 1 })), '실패')
  assert.equal(jobState(job('a', '* * * * *', { last_status: 'failed' })), '실패')
  assert.equal(jobState(job('a', '* * * * *', { last_status: null })), '기록 없음')
  const jobs = [job('wkly_gmail_sync', '8,18,28,38,48,58 * * * *', { fails_24h: 2 }), job('wkly_gdrive_sync', '4,9,14 * * * *'), job('wkly_absent_alert', '7,17,27,37,47,57 * * * *'), job('brand_new_job', '5 5 * * *'), job('design_g2b_mall', '10 18 * * *', { active: false })]
  const g = groupJobs(jobs)
  assert.deepEqual(g.map(x => x.group), ['알림 · 근태', '메일 · 드라이브 · 메신저', '설계 · 물가', '그 밖'], '묶음은 정해진 순서')
  const mail = g.find(x => x.group === '메일 · 드라이브 · 메신저')!
  assert.equal(mail.fails, 1)
  assert.equal(mail.rows[0].label, '회사 메일 받기', '실패한 줄이 위')
  assert.equal(mail.rows[0].when, '10분마다')
  assert.equal(g.at(-1)!.rows[0].label, 'brand_new_job', '표에 없는 작업은 원래 이름으로')
  const s = autoSummary({ jobs, steps: [{ step: 'a', label: null, every_min: 5, at_hours: null, at_minutes: null, at_dow: null, enabled: true, last_ok: null, last_error_at: null, fails: 2, last_ms: null }, { step: 'b', label: null, every_min: 5, at_hours: null, at_minutes: null, at_dow: null, enabled: false, last_ok: null, last_error_at: null, fails: 9, last_ms: null }] })
  assert.deepEqual(s, { total: 5, on: 4, failing: 1, runs: 50, fails: 2, steps: 2, stepsOn: 1, stepFails: 1 })
  assert.equal(msLabel(120), '120ms')
  assert.equal(msLabel(8200), '8.2초')
  assert.equal(msLabel(61000), '1분')
  assert.equal(msLabel(null), '')
})

test('이름표: 묶음은 정해진 것만 · 이름과 설명이 비어 있지 않음', () => {
  for (const [name, [group, label, what]] of Object.entries(AUTO_CATALOG)) {
    assert.ok((AUTO_GROUPS as readonly string[]).includes(group), name)
    assert.ok(label.length >= 2 && label.length <= 20, `${name} 이름`)
    assert.ok(what.length >= 4, `${name} 설명`)
    assert.ok(/[가-힣]/.test(label), `${name} 이름은 우리말로`)
  }
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dailyLog, dayLabel, jobCounts, kstDay, laborDays, recordDays, stepDay, workDates, type DailySource } from '../src/lib/siteDaily.ts'

test('kstDay: 시각은 한국 날짜로 · 날짜 글자는 그대로', () => {
  assert.equal(kstDay('2026-12-08'), '2026-12-08')
  assert.equal(kstDay('2026-12-08T14:59:59Z'), '2026-12-08')
  assert.equal(kstDay('2026-12-08T15:00:00Z'), '2026-12-09') // 한국 자정
  assert.equal(kstDay('2026-12-31T16:00:00+00:00'), '2027-01-01')
  assert.equal(kstDay(null), '')
  assert.equal(kstDay('엉터리'), '')
})

test('stepDay: 달 · 해를 넘김', () => {
  assert.equal(stepDay('2026-12-31', 1), '2027-01-01')
  assert.equal(stepDay('2026-03-01', -1), '2026-02-28')
})

test('workDates: 사람이 적은 근무일자', () => {
  assert.deepEqual(workDates('12/7-12/9', '2026-12-20'), ['2026-12-07', '2026-12-08', '2026-12-09'])
  assert.deepEqual(workDates('12/7~9', '2026-12-20'), ['2026-12-07', '2026-12-08', '2026-12-09'])
  assert.deepEqual(workDates('12월 8일', '2026-12-20'), ['2026-12-08'])
  assert.deepEqual(workDates('12.3, 12.5', '2026-12-20'), ['2026-12-03', '2026-12-05'])
  assert.deepEqual(workDates('2026-12-08', '2026-12-20'), ['2026-12-08'])
  assert.deepEqual(workDates('2026-12-08 ~ 2026-12-09', '2026-12-20'), ['2026-12-08', '2026-12-09'])
  assert.deepEqual(workDates('11/30-12/1', '2026-12-20'), ['2026-11-30', '2026-12-01'])
})

test('workDates: 1월에 집행한 12월 근무는 앞 해 · 못 읽으면 빈 목록', () => {
  assert.deepEqual(workDates('12/28', '2027-01-05'), ['2026-12-28'])
  assert.deepEqual(workDates('', '2026-12-20'), [])
  assert.deepEqual(workDates('첫째 주', '2026-12-20'), [])
  assert.deepEqual(workDates('13/40', '2026-12-20'), [])
  assert.deepEqual(workDates('2/30', '2026-03-20'), [])
})

test('laborDays: 근무일자를 못 읽으면 집행일로', () => {
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '12/8', date: '2026-12-20' }), { days: ['2026-12-08'], byPaidDate: false })
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '', date: '2026-12-20' }), { days: ['2026-12-20'], byPaidDate: true })
  // 아직 지급 전인 예정일은 일한 날이 아님
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '', date: '2026-12-26', paid: false }), { days: [], byPaidDate: true })
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '12/8', date: '2026-12-26', paid: false }), { days: ['2026-12-08'], byPaidDate: false })
})

const src: DailySource<{ id: string }> = {
  photos: [
    { day: '2026-12-08', place: '성수', who: ['u1'], files: [{ id: 'f1' }, { id: 'f2' }] },
    { day: '2026-12-08', place: null, who: ['u2', 'u1'], files: [{ id: 'f3' }] },
    { day: '2026-12-05', files: [{ id: 'f9' }] },
  ],
  labor: [
    { key: 'p1', name: '김 목수', job: '목공', dates: '12/7-12/8', date: '2026-12-20', agency: '' },
    { key: 'p2:w1', name: '이전기', job: '전기', dates: '12/8', date: '2026-12-20', agency: '일가인력' },
    { key: 'p3', name: '김목수', job: '목공', dates: '12/8', date: '2026-12-21', agency: '' }, // 같은 사람 · 다른 결제
    { key: 'p4', name: '박철거', job: '철거', dates: '', date: '2026-12-08', agency: '' }, // 예전 줄 — 집행일
  ],
  tasks: [
    { id: 't1', title: '목공 마감', status: '완료', start_date: '2026-12-06', due_date: '2026-12-09', completed_at: '2026-12-08T03:00:00Z' },
    { id: 't2', title: '전기 배선', status: '진행 중', start_date: '2026-12-07', due_date: '2026-12-10', completed_at: null },
    { id: 't3', title: '도장', status: '할 일', start_date: '2026-12-07', due_date: '2026-12-10', completed_at: null },
    { id: 't4', title: '철거', status: '완료', start_date: '2026-12-01', due_date: '2026-12-09', completed_at: '2026-12-03T03:00:00Z' },
    { id: 't5', title: '기간 없는 일', status: '진행 중', completed_at: null },
    { id: 't6', title: '밤에 끝낸 일', status: '완료', completed_at: '2026-12-07T15:30:00Z' }, // 한국 12/8 00:30
  ],
  shots: [
    { id: 's1', created_at: '2026-12-08T01:00:00Z', memo: ' 벽 ', marks: [{ value: '2400' }, { value: '' }] },
    { id: 's2', created_at: '2026-12-08T16:00:00Z', memo: null, marks: [] }, // 한국 12/9
  ],
}

test('dailyLog: 하루치 묶기', () => {
  const d = dailyLog(src, '2026-12-08')
  assert.deepEqual(d.photo.files.map(f => f.id), ['f1', 'f2', 'f3'])
  assert.equal(d.photo.place, '성수')
  assert.deepEqual(d.photo.who, ['u1', 'u2'])
  // 같은 사람 · 같은 업무는 한 명
  assert.deepEqual(d.workers.map(w => w.name), ['김 목수', '이전기', '박철거'])
  assert.equal(d.workers.find(w => w.name === '박철거')?.byPaidDate, true)
  assert.equal(d.workers.find(w => w.name === '이전기')?.agency, '일가인력')
  assert.deepEqual(d.done.map(t => t.id), ['t1', 't6'])
  // 할 일 상태 · 먼저 끝난 일 · 기간 없는 일은 진행한 일이 아님
  assert.deepEqual(d.doing.map(t => t.id), ['t2'])
  assert.deepEqual(d.shots, [{ id: 's1', memo: '벽', values: ['2400'] }])
  assert.equal(d.empty, false)
})

test('dailyLog: 기록 없는 날', () => {
  const d = dailyLog(src, '2026-11-01')
  assert.equal(d.empty, true)
  assert.deepEqual(d.workers, [])
})

test('recordDays: 기록 있는 날만 · 최근 날 먼저 · 진행한 일은 세지 않음', () => {
  const days = recordDays(src)
  assert.deepEqual(days.map(d => d.day), ['2026-12-09', '2026-12-08', '2026-12-07', '2026-12-05', '2026-12-03'])
  const d8 = days.find(d => d.day === '2026-12-08')!
  assert.deepEqual(d8, { day: '2026-12-08', photos: 3, workers: 3, done: 2, shots: 1 })
  assert.equal(dayLabel(d8), '사진 3 · 인원 3 · 끝낸 일 2 · 실측 1')
  assert.equal(dayLabel(days.find(d => d.day === '2026-12-09')!), '실측 1')
  // 12/10 은 진행 중인 일의 기간 안이지만 기록 있는 날이 아님
  assert.equal(days.some(d => d.day === '2026-12-10'), false)
})

test('jobCounts: 업무별 인원 (금액 없음)', () => {
  const d = dailyLog(src, '2026-12-08')
  assert.equal(jobCounts(d.workers), '목공 1 · 전기 1 · 철거 1')
  assert.equal(jobCounts([{ key: 'k', name: '무', job: '', agency: '', byPaidDate: false }]), '업무 미정 1')
})

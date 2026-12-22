import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dailyLog, dayLabel, jobCounts, kstDay, laborDays, recordDays, stepDay, workDates, workerHead, type DailySource } from '../src/lib/siteDaily.ts'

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
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '12/8', date: '2026-12-20' }), { days: ['2026-12-08'], byPaidDate: false, loose: false })
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '', date: '2026-12-20' }), { days: ['2026-12-20'], byPaidDate: true, loose: false })
  // 아직 지급 전인 예정일은 일한 날이 아님
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '', date: '2026-12-26', paid: false }), { days: [], byPaidDate: true, loose: false })
  assert.deepEqual(laborDays({ key: 'a', name: '김', dates: '12/8', date: '2026-12-26', paid: false }), { days: ['2026-12-08'], byPaidDate: false, loose: false })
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
  assert.deepEqual(d8, { day: '2026-12-08', photos: 3, workers: 3, loose: 0, done: 2, shots: 1 })
  assert.equal(dayLabel(d8), '사진 3 · 인원 3 · 끝낸 일 2 · 실측 1')
  assert.equal(dayLabel(days.find(d => d.day === '2026-12-09')!), '실측 1')
  // 12/10 은 진행 중인 일의 기간 안이지만 기록 있는 날이 아님
  assert.equal(days.some(d => d.day === '2026-12-10'), false)
})

test('jobCounts: 업무별 인원 (금액 없음)', () => {
  const d = dailyLog(src, '2026-12-08')
  assert.equal(jobCounts(d.workers), '목공 1 · 전기 1 · 철거 1')
  assert.equal(jobCounts([{ key: 'k', name: '무', job: '', agency: '', byPaidDate: false, loose: false, days: 0 }]), '업무 미정 1')
})

test('workDates: 해를 넘기는 기간', () => {
  assert.deepEqual(workDates('12/30-1/2', '2027-01-05'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  assert.deepEqual(workDates('12/30~1/2', '2026-12-31'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  // 끝 날이 시작 날보다 작으면 다음 달
  assert.deepEqual(workDates('12/30~2', '2026-12-31'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  // 연도를 적은 거꾸로 기간은 시작일만
  assert.deepEqual(workDates('2026.12.30~2026.12.2', '2026-12-31'), ['2026-12-30'])
})

test('workDates: 12월 기준일의 1월은 다음 해', () => {
  assert.deepEqual(workDates('1/5', '2026-12-28'), ['2027-01-05'])
  assert.deepEqual(workDates('1/2-1/3', '2026-12-28'), ['2027-01-02', '2027-01-03'])
  // 기준일이 12월이 아니면 그대로
  assert.deepEqual(workDates('1/5', '2026-03-10'), ['2026-01-05'])
})

test('workDates: 쉼표 뒤 숫자만 있는 조각은 같은 달', () => {
  assert.deepEqual(workDates('12/7, 8, 9', '2026-12-20'), ['2026-12-07', '2026-12-08', '2026-12-09'])
  assert.deepEqual(workDates('12/7,8', '2026-12-20'), ['2026-12-07', '2026-12-08'])
  assert.deepEqual(workDates('12월 7일, 8일, 10~11일', '2026-12-20'), ['2026-12-07', '2026-12-08', '2026-12-10', '2026-12-11'])
  // 앞 날짜 없이 숫자만 있으면 읽지 않음
  assert.deepEqual(workDates('8, 9', '2026-12-20'), [])
})

test('workDates: 요일 괄호 · 일수 꼬리 · 빈칸 하나', () => {
  assert.deepEqual(workDates('12/7(월)', '2026-12-20'), ['2026-12-07'])
  assert.deepEqual(workDates('12/7(월), 12/8 (화요일)', '2026-12-20'), ['2026-12-07', '2026-12-08'])
  assert.deepEqual(workDates('12/7-12/9 (3일)', '2026-12-20'), ['2026-12-07', '2026-12-08', '2026-12-09'])
  assert.deepEqual(workDates('12/7 12/8', '2026-12-20'), ['2026-12-07', '2026-12-08'])
  assert.deepEqual(workDates('12/7 - 12/8', '2026-12-20'), ['2026-12-07', '2026-12-08'])
  // 빈칸 뒤 '6일'은 일수 — 6일 날짜로 읽지 않음
  assert.deepEqual(workDates('12/7-12/9 3일', '2026-12-20'), ['2026-12-07', '2026-12-08', '2026-12-09'])
  assert.deepEqual(workDates('2026. 12. 8.', '2026-12-20'), ['2026-12-08'])
})

test('workDates: 소수는 날짜가 아님', () => {
  assert.deepEqual(workDates('1.5', '2026-12-20'), [])
  assert.deepEqual(workDates('1.5일', '2026-12-20'), [])
  assert.deepEqual(workDates('12/7 1.5공수', '2026-12-20'), ['2026-12-07'])
  // 점으로 적은 날짜는 그대로 읽음
  assert.deepEqual(workDates('12.8', '2026-12-20'), ['2026-12-08'])
  assert.deepEqual(workDates('1.5, 1.6', '2027-01-20'), ['2027-01-05', '2027-01-06'])
})

test('laborDays · dailyLog: 기간이 일한 일수보다 길면 날짜 미확정', () => {
  const r = { key: 'a', name: '김목수', job: '목공', dates: '12/7-12/17', days: 6, date: '2026-12-20' }
  const l = laborDays(r)
  assert.equal(l.days.length, 11)
  assert.equal(l.loose, true)
  // 일수가 기간과 같거나 일수를 모르면 확정
  assert.equal(laborDays({ ...r, days: 11 }).loose, false)
  assert.equal(laborDays({ ...r, days: 0 }).loose, false)
  assert.equal(laborDays({ ...r, days: undefined }).loose, false)
  const s: DailySource<unknown> = {
    photos: [],
    labor: [r, { key: 'b', name: '이전기', job: '전기', dates: '12/8', days: 1, date: '2026-12-20' }, { key: 'c', name: '박도장', job: '도장', dates: '12/8-12/9', days: 2, date: '2026-12-20' }],
    tasks: [],
    shots: [],
  }
  const d = dailyLog(s, '2026-12-08')
  const kim = d.workers.find(w => w.name === '김목수')!
  assert.equal(kim.loose, true)
  assert.equal(kim.days, 6)
  assert.equal(d.workers.find(w => w.name === '이전기')!.loose, false)
  assert.equal(workerHead(d.workers), '2명 · 날짜 미확정 1명 · 도장 1 · 전기 1')
  assert.equal(workerHead(dailyLog(s, '2026-12-10').workers), '날짜 미확정 1명')
  const days = recordDays(s)
  const d8 = days.find(x => x.day === '2026-12-08')!
  assert.equal(d8.workers, 2)
  assert.equal(d8.loose, 1)
  assert.equal(dayLabel(d8), '인원 2 · 날짜 미확정 1')
  assert.equal(dayLabel(days.find(x => x.day === '2026-12-10')!), '날짜 미확정 1')
})

test('dailyLog: 같은 사람의 확정 줄이 미확정 줄보다 우선', () => {
  const s: DailySource<unknown> = {
    photos: [],
    labor: [
      { key: 'a', name: '김목수', job: '목공', dates: '12/7-12/17', days: 6, date: '2026-12-20' },
      { key: 'b', name: '김 목수', job: '목공', dates: '12/8', days: 1, date: '2026-12-21' },
    ],
    tasks: [],
    shots: [],
  }
  const d = dailyLog(s, '2026-12-08')
  assert.equal(d.workers.length, 1)
  assert.equal(d.workers[0].loose, false)
  const d8 = recordDays(s).find(x => x.day === '2026-12-08')!
  assert.deepEqual([d8.workers, d8.loose], [1, 0])
})

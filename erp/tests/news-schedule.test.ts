import test from 'node:test'
import assert from 'node:assert/strict'
import {
  filterNewsEvents, firstScheduleDay, mergeNewsEvents, newsSeed, parseNewsPlan, saveableSchedule, scheduleInput,
} from '../src/lib/studio/newsSchedule.ts'

const [sample] = newsSeed

test('체험 일정은 13주 69건이고 안정된 식별자를 가지며 운영에서 명시적으로 비울 수 있다', () => {
  assert.equal(new Set(newsSeed.map(e => e.id)).size, 69)
  assert.equal(newsSeed.filter(e => e.status === 'tentative' && !e.article_id).length, 69)
  assert.equal(firstScheduleDay(newsSeed, '2026-12-30'), '2027-01-04')
  assert.equal(firstScheduleDay(newsSeed, '2027-01-07'), '2027-01-07')
  assert.deepEqual(mergeNewsEvents([], []), [])
})

test('운영 PDF 한글 제안의 원문을 복원하고 중복·외부 기사 연결·잘못된 날짜·확정 상태를 거부한다', () => {
  const encode = (rows: unknown[]) => 'WKLY_SCHEDULE_V1:' + Buffer.from(JSON.stringify(rows)).toString('base64')
  assert.deepEqual(parseNewsPlan('내부 문서, ' + encode(newsSeed) + '; 참고'), newsSeed)
  for (const rows of [[sample, sample], [{ ...sample, starts_at: '2027-02-30T10:00:00Z' }],
    [{ ...sample, title: ' ' }], [{ ...sample, article_id: 'invalid' }], [{ ...sample, status: 'done' }],
    [{ ...sample, assignee: false }], []]) {
    assert.throws(() => parseNewsPlan(encode(rows)))
  }
  assert.throws(() => parseNewsPlan('no data'))
  assert.throws(() => parseNewsPlan('WKLY_SCHEDULE_V1:!@'))
})

test('수정한 날짜·취소·연결을 우선 반영하고 기존 기획은 변경하지 않는다', () => {
  const edit = { ...sample, status: 'cancelled' as const, article_id: 'article', updated_at: 'v1',
    starts_at: '2027-04-07T11:00:00Z', ends_at: '2027-04-07T12:00:00Z' }
  const merged = mergeNewsEvents([edit])
  assert.equal(merged.length, newsSeed.length)
  assert.equal(sample.status, 'tentative')
  assert.equal(filterNewsEvents(merged, '2027-01-04').length, 4)
  assert.deepEqual(filterNewsEvents(merged, '2027-04-07', 'linked'), [edit])
  assert.deepEqual(filterNewsEvents(merged, '', 'cancelled'), [edit])
  assert.equal(filterNewsEvents(merged, '', 'unlinked').length, 68)
  assert.equal(merged.at(-1), edit)
})

test('한국 시간 월요일 경계와 밤샘 취재를 처리하고 날짜·담당·장소로 찾는다', () => {
  const night = { ...sample, assignee: '취재팀', location: 'A관',
    starts_at: '2026-12-27T14:00:00Z', ends_at: '2026-12-27T15:00:00+00:00' }
  assert.equal(scheduleInput(night.ends_at), '2026-12-28T00:00')
  assert.deepEqual(filterNewsEvents([night], '2026-12-28'), [])
  assert.deepEqual(filterNewsEvents([night], '2026-12-27', '', '취재팀'), [night])
  const past = { ...night, ends_at: '2026-12-27T15:10:00Z' }
  assert.deepEqual(filterNewsEvents([past], '2027-01-01', '', ' a관 '), [past])
  assert.deepEqual(filterNewsEvents([past], '2027-01-01', 'done'), [])
})

test('입력은 한국 시각으로 변환하고 저장 시 연결과 편집 시점의 버전을 유지한다', () => {
  const event = { ...sample, title: ' 현장 기록 ', article_id: 'article', updated_at: 'v1' }
  assert.deepEqual(saveableSchedule(event, '2027-01-01T00:01', '2027-01-01T00:50'), {
    ...event, title: '현장 기록', starts_at: '2026-12-31T15:01:00.000Z', ends_at: '2026-12-31T15:50:00.000Z',
  })
  for (const start of ['', '2027-02-29T10:30', '2027-01-01T24:10', '2027-03-01T12:00', '2027-04-03T12:00']) {
    assert.throws(() => saveableSchedule(event, start, '2027-03-01T12:00'))
  }
  for (const title of [' ', '가'.repeat(161)]) {
    assert.throws(() => saveableSchedule({ ...event, title }, '2027-03-01T10:00', '2027-03-01T11:00'))
  }
})

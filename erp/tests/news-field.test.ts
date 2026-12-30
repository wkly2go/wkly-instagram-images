import assert from 'node:assert/strict'
import test from 'node:test'
import { importVisits, siteCodes, summarizeVisits, validateVisits, visitsCsv, visitsJson, type Visit } from '../src/lib/studio/newsField.ts'

const sample = (extra: Partial<Visit> = {}): Visit => ({
  site: 'S1', date: '2026-12-30', holiday: false, venue: '가상 지점', eventId: 'sample', evidence: 'A01', notes: '',
  method: 'line', estimate: 'point', low: 20, high: null, result: 'entered', start: '13:00', end: '13:23', ...extra,
})

test('평일·토요일 순서와 무관하게 같은 장소·행사만 짝을 짓고 부호를 유지한다', () => {
  const s = summarizeVisits([sample({ date: '2027-01-02', start: '12:45', end: '12:55' }), sample({ start: '13:15', end: '13:38' })])
  assert.equal(s.paired, 1)
  assert.equal(s.pairs[0].diff, -13)
  assert.equal(s.medianError, -3.5)
  assert.equal(s.areas[0].weekday.median, 23)
  assert.deepEqual(s.areas.at(-1)?.sat, { count: 1, median: 10 })
  assert.equal(s.areas[1].sat.median, null)
  assert.equal(s.rows[0].delta, -10)
  assert.equal(s.rows[1].delta, 3)
})

test('공휴일과 일요일, 원격·예약, 시작 시각 이탈, 미입장은 원자료에만 남긴다', () => {
  for (const extra of [
    { holiday: true }, { date: '2027-01-03' }, { method: 'remote' }, { method: 'booking' },
    { start: '12:44' }, { start: '13:16' }, { result: 'closed' }, { result: 'stopped' },
  ] as Partial<Visit>[]) {
    const s = summarizeVisits([sample(extra)])
    assert.equal(s.valid, 0)
    assert.equal(s.excluded, 1)
    assert.equal(s.medianError, null)
    assert.equal(s.rows[0].flags.length, 1)
    if (extra.result) {
      assert.equal(s.rows[0].wait, null)
      assert.equal(s.rows[0].end, '')
    }
  }
})

test('장소·행사 불일치와 지점 간 중복은 모두 제외하며 겹치는 사유도 남긴다', () => {
  for (const extra of [{ venue: '다른 곳' }, { eventId: 'other' }, { site: 'Y1' as const }]) {
    const s = summarizeVisits([sample(), sample({ date: '2027-01-02', holiday: true, ...extra })])
    assert.equal(s.paired, 0)
    assert.equal(s.valid, 0)
    assert.equal(s.rows[1].flags.length, 2)
  }
})

test('단일·범위·무안내·호출·기준 불명을 구분하고 범위의 양 끝과 실제 0분도 포함한다', () => {
  const s = summarizeVisits(siteCodes.map((site, i) => sample({
    site, eventId: site, estimate: (['range', 'range', 'range', 'none', 'call', 'unclear'] as const)[i],
    low: 0, high: 15, end: i === 0 ? '13:00' : i === 1 ? '13:15' : '13:16',
  })))
  assert.deepEqual([s.valid, s.rangeInside, s.rangeCount, s.noEstimate, s.otherEstimate], [6, 2, 3, 1, 2])
  assert.equal(s.medianError, null)
  assert.equal(s.rows[0].wait, 0)
  assert.equal(s.rows[3].low, null)
  assert.equal(s.rows[3].high, null)
})

test('날짜, 시각, 분, 필수 항목, 분류 키, 요일 중복, 지점당 두 건 제한을 검사한다', () => {
  for (const change of [
    { date: '2026-02-29' }, { date: '2026-13-01' }, { start: '24:01' }, { end: '12:59' }, { holiday: 'no' },
    { low: -1 }, { low: 1441 }, { low: 0.5 }, { low: '1' }, { estimate: 'range', high: 20 },
    { evidence: '' }, { notes: '가'.repeat(601) }, { venue: '\t' }, { site: 'constructor' }, { method: '__proto__' },
  ]) assert.throws(() => validateVisits([{ ...sample(), ...change }]))
  assert.throws(() => validateVisits([sample(), sample({ date: '2026-12-31' })]), /요일/)
  assert.throws(() => validateVisits([sample(), sample({ date: '2027-01-02' }), sample({ date: '2027-01-03' })]), /두 건/)
  assert.throws(() => validateVisits([null]))
  assert.throws(() => validateVisits({}))
})

test('기존 수첩의 JSON 형식을 유지하고 동일 항목을 건너뛰며 충돌 시 전체 취소한다', () => {
  const base = [sample()]
  const records = [sample({ venue: '가상 지점'.normalize('NFD') }), sample({ date: '2027-01-02' })]
  const json = JSON.stringify({ schema: 'wkly-field-notes-01-v1', records })
  const merged = importVisits(base, '\uFEFF' + json)
  assert.equal(merged.length, 2)
  assert.deepEqual(importVisits([], visitsJson(merged)), merged)
  assert.deepEqual(importVisits(merged, json), merged)
  assert.throws(() => importVisits(base, visitsJson([sample({ notes: '다른 내용' })])))
  for (const invalid of ['null', '{}', '<bad>', ' '.repeat(1024 * 1024)]) assert.throws(() => importVisits(base, invalid))
  assert.deepEqual(base, [sample()])
})

test('완성한 12건의 짝과 0분 차이를 인식하고 13번째는 받지 않는다', () => {
  const all = siteCodes.flatMap(site => [sample({ site, eventId: site }), sample({ site, eventId: site, date: '2027-01-02' })])
  assert.equal(summarizeVisits(all).paired, 6)
  assert.ok(summarizeVisits(all).pairs.every(p => p.diff === 0))
  assert.throws(() => validateVisits([...all, sample()]), /12건/)
})

test('한글 CSV는 수식과 큰따옴표·줄바꿈을 이스케이프한다. 음수 계산값은 숫자로 남긴다', () => {
  const csv = visitsCsv([sample({ venue: '=x', eventId: '－y', evidence: '+z', notes: '\u200B @a,"b"\n두 번째 줄', low: 30 })])
  assert.ok(csv.startsWith('\ufeff'))
  for (const fragment of ["'=x", "'－y", "'+z", "'\u200B @a,", '""b""\n두 번째 줄', '"-7"']) assert.ok(csv.includes(fragment))
})

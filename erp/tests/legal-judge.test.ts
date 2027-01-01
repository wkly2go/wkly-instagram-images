// Claude 가 하는 법률 검토의 판정: 본 것과 기록만으로 정하고, 모르는 것은 통과시키지 않는다
import assert from 'node:assert/strict'
import test from 'node:test'
import { answersOf, byPage, creditFrom, judge, readSeen, type Case, type Seen } from '../supabase/functions/legal-check/rules.ts'

const none: Seen = { people: 'none', who: 'drawing', child: false, art: 'none', mark: '', note: '' }
const base: Case = { kind: '피드', line: 'howto', text: '성수 팝업\n사진: 더위클리 촬영.', from: 'own', music: 'none', gift: false, seen: [none], flags: [], answers: {} }
const of = (c: Partial<Case>, key: string) => judge({ ...base, ...c }).items.find(i => i.key === key)
test('문제가 없으면 모두 통과하고 항목이 빠지지 않는다', () => {
  const r = judge(base); assert.equal(r.state, 'ok'); assert.deepEqual(Object.keys(answersOf(r)).sort(), ['ad', 'face', 'image', 'mark', 'text'])
  assert.equal(Object.keys(answersOf(judge({ ...base, kind: '릴스', music: 'house' }))).length, 6)
})
test('지나가는 사람과 아이 얼굴은 고칠 것이고, 포스터와 캐릭터는 아니다', () => {
  const clear = { ...none, people: 'clear' as const }
  assert.equal(of({ seen: [none, { ...clear, who: 'visitor' }] }, 'face')?.state, 'fix'); assert.match(of({ seen: [none, { ...clear, who: 'visitor' }] }, 'face')!.say, /2번째/)
  assert.equal(of({ from: 'later', seen: [{ ...clear, who: 'model' }] }, 'face')?.state, 'ok')
  assert.equal(of({ from: 'later', seen: [{ ...clear, who: 'visitor', child: true }] }, 'face')?.state, 'fix')
  for (const who of ['print', 'drawing'] as const) assert.equal(of({ seen: [{ ...clear, who }] }, 'face')?.state, 'ok')
  assert.equal(of({ seen: [{ ...clear, who: 'model' }] }, 'face')?.state, 'ask')
})
test('기록에 없으면 묻고, 답을 받으면 그 답대로', () => {
  assert.equal(of({ from: 'unknown' }, 'image')?.state, 'ask'); assert.equal(of({ from: 'unknown', answers: { photo: true } }, 'image')?.state, 'ok'); assert.equal(of({ from: 'unknown', answers: { photo: false } }, 'image')?.state, 'fix')
  assert.equal(of({ kind: '릴스', music: 'unknown' }, 'sound')?.state, 'ask'); assert.equal(of({ kind: '릴스', faces: 'open' }, 'face')?.state, 'ask')
  assert.equal(of({ refused: '예시 브랜드', from: 'later' }, 'image')?.state, 'fix'); assert.equal(of({ seen: [{ ...none, mark: '예시통신' }] }, 'image')?.state, 'fix')
  assert.equal(of({ music: 'film' }, 'sound')?.state, 'ask')
  // 인터뷰 답변의 말은 브랜드가 한 말
  const first = { flags: [{ kind: 'claim' as const, words: '국내에서 처음' }] }
  assert.equal(of(first, 'text')?.state, 'fix'); assert.notEqual(of({ ...first, line: 'interview' }, 'text')?.state, 'fix')
  // 누가 준 사진인지 적혀 있으면 워터마크가 아니라 기록
  const told = { from: 'unknown' as const, seen: [{ ...none, mark: '사진 제공: 예시 브랜드', art: 'subject' as const }] }
  assert.equal(of(told, 'image')?.state, 'ok'); assert.match(of(told, 'image')!.say, /사진 제공: 예시 브랜드/); assert.equal(of(told, 'mark')?.state, 'ok')
})
test('글과 협찬', () => {
  assert.equal(of({ text: '출처: 팝플리' }, 'text')?.state, 'fix'); assert.equal(of({ flags: [{ kind: 'insult', words: '형편없는 가게' }] }, 'text')?.state, 'fix')
  assert.equal(of({ gift: true }, 'ad')?.state, 'fix'); assert.equal(of({ gift: true, text: '음식을 제공받았습니다\n성수' }, 'ad')?.state, 'ok')
  assert.equal(of({}, 'ad')?.state, 'ok'); assert.match(of({}, 'ad')!.say, /기록이 없습니다/)
})
test('AI 답은 모양과 글에 실제로 있는 말만 믿는다', () => {
  assert.equal(readSeen({ images: [], flags: [] }, 1, ''), null); assert.equal(readSeen({ images: [{ ...none, people: '?' }], flags: [] }, 1, ''), null)
  assert.deepEqual(readSeen({ images: [none], flags: [{ kind: 'claim', words: '국내 최초' }, { kind: 'claim', words: '없는 말' }] }, 1, '국내  최초 팝업')?.flags, [{ kind: 'claim', words: '국내 최초' }])
})
test('원고의 사진 출처와 장 순서', () => {
  const ours = { credit: '더위클리 촬영', url: 'https://example.com' }, stock = { credit: 'Adobe Stock', url: 'https://example.com' }
  assert.equal(creditFrom([ours, ours]), 'own'); assert.equal(creditFrom([ours, stock]), 'stock'); assert.equal(creditFrom([ours, { credit: '' }]), 'unknown'); assert.equal(creditFrom([]), 'unknown')
  assert.deepEqual(byPage({ pages: [['search2', 'c2', '표지'], ['tall2', 'c1'], ['end2', '']], photos: { c1: 'b', c2: 'a', c9: 'z' } }), ['a', 'b', 'z'])
})

test('처음이라는 말은 그 대상의 근거를 적어 둔 것만 통과한다', () => {
  const proof = [{ about: '가나토이', words: '국내 첫 공식 팝업', by: '운영사 보도자료', url: 'https://example.com/1', on: '2027-01-01' }]
  const say = (text: string, p = proof) => judge({ ...base, text, flags: [{ kind: 'claim', words: '국내 첫 공식 팝업' }], proof: p }).items.find((i) => i.key === 'text')
  assert.equal(say('가나토이 국내 첫  공식 팝업 · 사진 더위클리')?.state, 'ok')
  assert.match(say('가나토이 국내 첫 공식 팝업')!.say, /운영사 보도자료/)
  assert.equal(say('다라토이 국내 첫 공식 팝업')?.state, 'fix')
  assert.equal(say('가나토이 국내 첫 공식 팝업\n다라토이 국내 첫 공식 팝업')?.state, 'fix')
  assert.equal(say('가나토이 국내 첫 공식 팝업', [{ ...proof[0], url: '' }])?.state, 'fix')
  assert.equal(say('가나토이 국내 첫 공식 팝업', [])?.state, 'fix')
})

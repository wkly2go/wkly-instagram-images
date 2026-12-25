import test from 'node:test'
import assert from 'node:assert/strict'
import { checkCreative, googleWidth, numbersIn, passed, type Creative, type Photo } from '../supabase/functions/ad-creative-week/rules.ts'

const photo: Photo = { id: 'p1', title: '성수 대관 공간 1층', source: '대관 공간', origin: 'https://www.thewklyn.com/space', width: 1600, height: 2000, has_text: false, active: true }
const insta: Creative = { channel: 'instagram', photo_id: 'p1', width: 1080, height: 1350, title: '성수 팝업 대관, 상권 데이터까지 한 번에', description: '대관 공간과 시장분석을 한 번에', body: '도면과 위치를 함께 정리합니다.', lines: ['성수에서 공간을', '찾고 계신가요?'], facts: [], landing: 'https://www.thewklyn.com/space?utm_source=instagram' }
const google: Creative = { ...insta, channel: 'google', width: 1200, height: 1200, title: '성수 팝업 대관 더위클리', description: '대관 공간마다 도면과 상권 분석, 주변 팝업 사례를 함께 비교하세요.', lines: [] }
const bad = (c: Creative, photos = [photo]) => checkCreative(c, photos).filter(x => !x.ok).map(x => x.key)

test('승인된 모양의 소재는 모두 통과한다', () => {
  assert.ok(passed(checkCreative(insta, [photo])))
  assert.ok(passed(checkCreative(google, [photo])))
  assert.ok(passed(checkCreative({ ...google, channel: 'naver', title: '성수 대관, 상권 분석까지' }, [photo])))
  assert.deepEqual(bad({ ...insta, photo_id: null }), [], '글자만 있는 인스타그램 소재')
  assert.deepEqual(bad({ ...insta, landing: 'https://www.instagram.com/theweekly_magazine/' }), [])
})
test('허용한 목록에 없는 사진 · 취재 사진 · 내린 사진은 막는다', () => {
  assert.deepEqual(bad({ ...insta, photo_id: 'x' }), ['photo'])
  assert.deepEqual(bad(insta, [{ ...photo, source: '팝업 취재' }]), ['photo'])
  assert.deepEqual(bad(insta, [{ ...photo, active: false }]), ['photo'])
  assert.deepEqual(bad(insta, [{ ...photo, origin: '' }]), ['photo'])
  assert.deepEqual(bad({ ...google, photo_id: null }), ['photo'])
})
test('쓰지 않는 브랜드는 띄어 쓰거나 사진 이름에만 있어도 막는다', () => {
  assert.deepEqual(bad({ ...insta, body: '포켓 몬 팝업처럼' }), ['brand'])
  assert.deepEqual(bad({ ...insta, lines: ['HYBE 팝업'] }), ['brand'])
  assert.deepEqual(bad({ ...insta, body: '포켓몬'.normalize('NFD') }), ['brand'])
  assert.deepEqual(bad(insta, [{ ...photo, title: '하이브 홀리데이' }]), ['brand'])
})
test('숫자는 근거 주소가 있는 것만, 콤마는 같은 숫자로 본다', () => {
  assert.deepEqual(numbersIn('팝업 1,234곳, 3.5배, 1234'), ['1234', '3.5'])
  const c = { ...insta, body: '이번 달 팝업 1,234곳을 정리했습니다.' }
  assert.deepEqual(bad(c), ['number'])
  assert.deepEqual(bad({ ...c, facts: [{ value: '1234곳', url: 'http://a.com' }] }), ['number'])
  assert.deepEqual(bad({ ...c, facts: [{ value: '1234곳', url: 'https://www.thewklyn.com/report' }] }), [])
  assert.deepEqual(bad({ ...insta, body: '업계 최고 의 공간' }), ['word'])
})
test('매체마다 글자 수와 이미지 크기를 잰다', () => {
  assert.equal(googleWidth('성수 AB'), 7)
  assert.deepEqual(bad({ ...google, title: '성수 팝업 대관은 더위클리에서 비교' }), ['length'])
  assert.deepEqual(bad({ ...google, channel: 'naver', description: '짧은 설명' }), ['length'])
  assert.deepEqual(bad({ ...insta, height: 1920 }), ['size'])
  assert.deepEqual(bad({ ...google, width: 1200, height: 628 }), [])
  assert.deepEqual(bad({ ...google, width: 200, height: 200 }), ['size'])
})
test('검색광고 사진의 글자와 바깥 주소를 막는다', () => {
  assert.deepEqual(bad({ ...google, lines: ['문의하세요'] }), ['photo_text'])
  assert.deepEqual(bad(google, [{ ...photo, has_text: true }]), ['photo_text'])
  assert.deepEqual(bad({ ...insta, landing: 'https://www.thewklyn.com.evil.kr/space' }), ['landing'])
  assert.deepEqual(bad({ ...insta, landing: 'https://www.instagram.com/other' }), ['landing'])
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterKind, hasLink, isFile, isPhoto, kindCounts, matchesText, mentionsMe, messageKinds, searchIdle, snippet, textMatches, type SearchMessage } from '../src/lib/chatSearchKind.ts'

const msg = (id: number, content: string, extra: Partial<SearchMessage> = {}): SearchMessage => ({ id, user_id: 'u2', content, created_at: `2026-12-${String(10 + id).padStart(2, '0')}T09:00:00Z`, ...extra })
const pdf = { name: '견적서_최종.pdf', type: 'application/pdf' }
const jpg = { name: 'IMG_0012.JPG', type: 'image/jpeg' }

test('사진과 파일을 나눔 — 카드 메시지는 파일이 아님', () => {
  assert.equal(isFile(msg(1, '', { attachment: pdf })), true)
  assert.equal(isPhoto(msg(1, '', { attachment: pdf })), false)
  assert.equal(isPhoto(msg(2, '', { attachment: jpg })), true)
  assert.equal(isFile(msg(2, '', { attachment: jpg })), false)
  assert.equal(isPhoto(msg(3, '', { attachment: { name: 'a.heic', type: '' } })), true)
  const card = msg(4, '할 일을 만들었어요', { attachment: { name: '', type: '', card: { kind: 'task' } } })
  assert.deepEqual(messageKinds(card), ['all'])
})

test('링크: https · www — 파일 이름 · 숫자 · 메일은 아님', () => {
  assert.equal(hasLink(msg(1, '여기 봐 주세요 https://thewklyn.com/popup')), true)
  assert.equal(hasLink(msg(1, 'www.naver.com 참고')), true)
  assert.equal(hasLink(msg(1, 'report.pdf 1.5배 info@thewklyn.com')), false)
})

test('링크: 채팅이 링크로 바꾸는 것과 같은 규칙 — 주소만 적은 것 · [이름](주소)도', () => {
  assert.equal(hasLink(msg(1, 'thewklyn.com/popup 봐 주세요')), true)
  assert.equal(hasLink(msg(1, '홈페이지는 atelier.co.kr 입니다')), true)
  assert.equal(hasLink(msg(1, '[자료](https://a.b/c)')), true)
  assert.equal(hasLink(msg(1, 'naver.com')), true)
  assert.equal(hasLink(msg(1, 'report.pdf 1.5배 info@thewklyn.com')), false)
  assert.equal(hasLink(msg(1, '견적서_최종.pdf 2.5m 3.14')), false)
  // 메일과 주소가 같이 있으면 링크 · 여러 번 불러도 같은 답(정규식 상태가 남지 않음)
  const both = msg(1, 'info@thewklyn.com 으로 주시고 thewklyn.com 참고')
  assert.equal(hasLink(both), true)
  assert.equal(hasLink(both), true)
  assert.equal(hasLink(msg(1, '')), false)
})

test('나를 부른 것: @내 이름 · 빈칸 무시 · 내가 쓴 글은 뺌', () => {
  assert.equal(mentionsMe(msg(1, '@김하늘 확인 부탁'), '김하늘', 'me'), true)
  assert.equal(mentionsMe(msg(1, '@김 하늘 님'), '김하늘', 'me'), true)
  assert.equal(mentionsMe(msg(1, '@박기호 확인'), '김하늘', 'me'), false)
  assert.equal(mentionsMe(msg(1, '@김하늘 메모', { user_id: 'me' }), '김하늘', 'me'), false)
  assert.equal(mentionsMe(msg(1, '@ 확인'), '', 'me'), false)
})

test('찾는 말: 낱말 모두 · 파일 이름 · 쓴 사람 이름 · 대소문자 무시', () => {
  assert.equal(matchesText(msg(1, '성수 팝업 견적 보냅니다'), '팝업 견적'), true)
  assert.equal(matchesText(msg(1, '성수 팝업'), '팝업 견적'), false)
  assert.equal(matchesText(msg(1, '', { attachment: jpg }), 'img_0012'), true)
  assert.equal(matchesText(msg(1, '안녕하세요'), '하늘', '김하늘'), true)
  assert.equal(matchesText(msg(1, '아무 글'), '  '), true)
})

test('결과는 최근 글이 위 · 보내는 중인 글은 뺌 · 종류로 거름 · 숫자', () => {
  const list = [
    msg(1, '견적 https://a.com'),
    msg(2, '견적서', { attachment: pdf }),
    msg(3, '견적 사진', { attachment: jpg }),
    msg(4, '@김하늘 견적 확인'),
    msg(5, '견적 보내는 중', { pending: true }),
    msg(6, '다른 이야기'),
  ]
  const o = { myName: '김하늘', myId: 'me' }
  const hit = textMatches(list, '견적', o)
  assert.deepEqual(hit.map(m => m.id), [4, 3, 2, 1])
  assert.deepEqual(filterKind(hit, 'file', o).map(m => m.id), [2])
  assert.deepEqual(filterKind(hit, 'photo', o).map(m => m.id), [3])
  assert.deepEqual(filterKind(hit, 'link', o).map(m => m.id), [1])
  assert.deepEqual(filterKind(hit, 'mention', o).map(m => m.id), [4])
  assert.deepEqual(kindCounts(hit, o), { all: 4, file: 1, photo: 1, link: 1, mention: 1 })
  // 찾는 말 없이 종류만 골라도 그 종류를 모아 봄
  assert.deepEqual(filterKind(textMatches(list, '', o), 'photo', o).map(m => m.id), [3])
})

test('찾는 말도 종류도 없으면 쉬는 상태', () => {
  assert.equal(searchIdle(' ', 'all'), true)
  assert.equal(searchIdle('', 'file'), false)
  assert.equal(searchIdle('견적', 'all'), false)
})

test('한 줄 글: 짧으면 그대로 · 길면 찾는 말 둘레 · 글이 없으면 파일 이름', () => {
  assert.equal(snippet(msg(1, '짧은\n글'), '글'), '짧은 글')
  assert.equal(snippet(msg(1, '', { attachment: pdf }), ''), '견적서_최종.pdf')
  const long = `${'가'.repeat(200)} 견적 ${'나'.repeat(200)}`
  const s = snippet(msg(1, long), '견적')
  assert.ok(s.includes('견적') && s.length <= 92 && s.startsWith('…') && s.endsWith('…'))
  assert.ok(snippet(msg(1, long), '없는말').endsWith('…'))
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { seoNoteGroups, seoNoteShort } from '../src/lib/seoNote.ts'

const url = (n: number) => `https://example.com/space/?idx=${n}&bmode=view`
const MEMO = '제작 메모 · 자리 표시가 그대로 보임 — 제목 · 요약에서 지우기'
const LIST = `개선: 가나 공간 : 대관 공간 추천ㅣ성수 |  — ${MEMO} (${url(1)})\n· 다라 공간 : 대관 | 더 — ${MEMO} (${url(2)})\n· 마바 — 쪽이 열리지 않음 (${url(3)})`

test('게시물 목록은 고칠 점이 같은 것끼리 묶고 이름 · 주소를 나눔', () => {
  assert.deepEqual(seoNoteGroups(LIST), [
    { why: MEMO, items: [{ name: '가나 공간', url: url(1) }, { name: '다라 공간', url: url(2) }] },
    { why: '쪽이 열리지 않음', items: [{ name: '마바', url: url(3) }] },
  ])
})
test('표 칸에는 주소 없는 한 줄만', () => {
  assert.deepEqual(seoNoteShort(LIST), { text: '게시물 3개 · 제작 메모 · 자리 표시가 그대로 보임 외 1가지', more: true })
})
test('문장으로 된 글은 첫 문장만 · 주소의 도메인은 뺌', () => {
  assert.deepEqual(seoNoteShort("개선: https://example.com/schedule 제목을 '이번 주'로 바꾸기. 맨 위에 기준일을 넣기."), { text: "/schedule 제목을 '이번 주'로 바꾸기", more: true })
  assert.deepEqual(seoNoteShort('어제와 같음.'), { text: '어제와 같음', more: false })
  assert.equal(seoNoteGroups('개선: example.co.kr 홈에 FAQ 추가. 답: 하나.'), null)
  assert.deepEqual(seoNoteShort(null), { text: '-', more: false })
})
test('목록이지만 주소가 없으면 첫 건과 나머지 수', () => {
  assert.deepEqual(seoNoteShort('개선: 홈에 H1 이 0개 — 하나만 지정\n· 설명이 짧음'), { text: '홈에 H1 이 0개 — 하나만 지정 외 1건', more: true })
})

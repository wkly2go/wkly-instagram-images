import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clippedText, tipText } from '../src/lib/iconTips.ts'

const el = (attrs: Record<string, string>, hasSvg = true) => ({
  getAttribute: (k: string) => attrs[k] ?? null,
  querySelector: (q: string) => (q === 'svg' && hasSvg ? {} : null),
}) as unknown as Element

test('icon controls use data-tip, then title, then aria-label', () => {
  assert.equal(tipText(el({ 'data-tip': '내 비서', title: 'x' })), '내 비서')
  assert.equal(tipText(el({ title: '채팅 접기' })), '채팅 접기')
  assert.equal(tipText(el({ 'aria-label': '알림' })), '알림')
})

test('no tip without an icon or without text', () => {
  assert.equal(tipText(el({ title: '저장' }, false)), '')
  assert.equal(tipText(el({})), '')
})

test('clipped text: full text only when the box really cuts it and it has no title', () => {
  const base = { textOverflow: 'ellipsis', lineClamp: 'none', scrollWidth: 240, clientWidth: 120, scrollHeight: 20, clientHeight: 20, text: '공통   회사운영업무', titled: false }
  assert.equal(clippedText(base), '공통 회사운영업무')
  assert.equal(clippedText({ ...base, scrollWidth: 120 }), '')
  assert.equal(clippedText({ ...base, titled: true }), '')
  assert.equal(clippedText({ ...base, textOverflow: 'clip' }), '')
  // 줄 수 제한(-webkit-line-clamp)으로 아래가 잘린 글
  assert.equal(clippedText({ ...base, textOverflow: 'clip', lineClamp: '2', scrollHeight: 60, clientHeight: 40 }), '공통 회사운영업무')
  assert.equal(clippedText({ ...base, text: 'ㄱ'.repeat(400) }).length, 301)
})

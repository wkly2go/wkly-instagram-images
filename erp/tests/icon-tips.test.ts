import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tipText } from '../src/lib/iconTips.ts'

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

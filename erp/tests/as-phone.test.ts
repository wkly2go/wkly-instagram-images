import { test } from 'node:test'
import assert from 'node:assert/strict'
import { phoneCondition } from '../src/lib/asPhone.ts'

test('touch-screen conditions lose only the pointer part', () => {
  assert.equal(phoneCondition('(pointer: coarse)'), '')
  assert.equal(phoneCondition('(pointer: coarse) and (max-width: 640px)'), '(max-width: 640px)')
  assert.equal(phoneCondition('(min-width: 641px) and (pointer:coarse)'), '(min-width: 641px)')
  assert.equal(phoneCondition('(max-width: 760px)'), null)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installDevice } from '../src/lib/installDevice.ts'

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'

test('iPad reports itself as a Mac: told apart by touch points', () => {
  assert.equal(installDevice(MAC, 5), 'ipad')
  assert.equal(installDevice(MAC, 0), 'pc')
  assert.equal(installDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1', 5), 'ipad')
})

test('phones and Android tablets', () => {
  assert.equal(installDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1', 5), 'iphone')
  assert.equal(installDevice('Mozilla/5.0 (Linux; Android 14; SM-S921N) Chrome/120.0 Mobile Safari/537.36', 5), 'android')
  assert.equal(installDevice('Mozilla/5.0 (Linux; Android 14; SM-X710) Chrome/120.0 Safari/537.36', 5), 'android-tablet')
  assert.equal(installDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36', 10), 'pc')
})

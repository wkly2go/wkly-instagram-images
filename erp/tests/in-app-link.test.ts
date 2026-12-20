import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { inAppPath } from '../src/lib/inAppLink.ts'

const ORIGIN = 'https://wkly-erp.pages.dev'

test('our own screens are moved to inside the app, with the query kept', () => {
  assert.equal(inAppPath('https://wkly-erp.pages.dev/sales?inquiry=4bfbe1e6-49cb', ORIGIN), '/sales?inquiry=4bfbe1e6-49cb')
  assert.equal(inAppPath('https://wkly-erp.pages.dev/overdue?only=auto', ORIGIN), '/overdue?only=auto')
  assert.equal(inAppPath('https://wkly-erp.pages.dev/payments?dir=수금&st=late', ORIGIN), `/payments?dir=${encodeURIComponent('수금')}&st=late`)
  assert.equal(inAppPath('https://wkly-erp.pages.dev/', ORIGIN), '/')
})

test('the deployed address also counts on the dev server and in the PC program', () => {
  assert.equal(inAppPath('https://wkly-erp.pages.dev/approvals?id=7', 'http://localhost:5179'), '/approvals?id=7')
  assert.equal(inAppPath('http://localhost:5179/my', 'http://localhost:5179'), '/my')
})

test('other sites stay as normal links', () => {
  assert.equal(inAppPath('https://drive.google.com/file/d/abc/view', ORIGIN), null)
  assert.equal(inAppPath('https://wkly-erp.pages.dev.evil.example/sales', ORIGIN), null)
  assert.equal(inAppPath('mailto:someone@example.com', ORIGIN), null)
  assert.equal(inAppPath('javascript:alert(1)', ORIGIN), null)
})

test('guest pages, public documents and files are not app screens', () => {
  for (const p of ['/c/abcdef', '/i/tok', '/privacy', '/data-deletion', '/health', '/install.html', '/wkly-erp.mobileconfig', '/manual/growth.html', '/version.json', '/install-mac.sh'])
    assert.equal(inAppPath(`https://wkly-erp.pages.dev${p}`, ORIGIN), null, p)
  // 이름이 비슷한 인트라넷 화면은 그대로 옮김
  assert.equal(inAppPath('https://wkly-erp.pages.dev/chat?room=1', ORIGIN), '/chat?room=1')
  assert.equal(inAppPath('https://wkly-erp.pages.dev/interview-questions', ORIGIN), '/interview-questions')
  assert.equal(inAppPath('https://wkly-erp.pages.dev/company', ORIGIN), '/company')
})

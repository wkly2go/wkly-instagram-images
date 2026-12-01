import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { driveIdOf, drivePlan, sheetText } from '../supabase/functions/agent-chat/drive.ts'

const chat = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')

test('drive ids come from bare ids and every common URL shape', () => {
  assert.equal(driveIdOf('https://drive.google.com/file/d/1AbcDEFghiJKLmn/view?usp=sharing'), '1AbcDEFghiJKLmn')
  assert.equal(driveIdOf('https://docs.google.com/spreadsheets/d/1Zx_9-abcdefgh/edit#gid=0'), '1Zx_9-abcdefgh')
  assert.equal(driveIdOf('https://drive.google.com/open?id=1QweRtyUiop12'), '1QweRtyUiop12')
  assert.equal(driveIdOf('https://drive.google.com/drive/folders/1FolderIdXyz9'), '1FolderIdXyz9')
  assert.equal(driveIdOf('1PlainIdOnly123'), '1PlainIdOnly123')
  assert.equal(driveIdOf('계산서'), null)
  assert.equal(driveIdOf(''), null)
})

test('each file type is read the right way, and large or unknown files are declined', () => {
  assert.deepEqual(drivePlan('application/vnd.google-apps.document', 'a', 0), { kind: 'export', mime: 'text/plain' })
  assert.equal(drivePlan('application/vnd.google-apps.spreadsheet', 'a', 0).kind, 'sheet')
  assert.equal(drivePlan('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'a.xlsx', 1000).kind, 'xlsx')
  assert.equal(drivePlan('application/pdf', '계산서.pdf', 200_000).kind, 'pdf')
  assert.equal(drivePlan('application/pdf', 'big.pdf', 9_000_000).kind, 'none')
  assert.equal(drivePlan('image/jpeg', '영수증.jpg', 500_000).kind, 'image')
  assert.equal(drivePlan('text/csv', '통장.csv', 100).kind, 'text')
  assert.equal(drivePlan('application/x-hwp', '공문.hwp', 100).kind, 'none')
  assert.equal(drivePlan('application/vnd.google-apps.folder', 'f', 0).kind, 'folder')
})

test('sheet text keeps rows tab separated and drops empty rows', () => {
  const t = sheetText('1월', [['날짜', '금액'], ['', ''], ['2026-12-01', 1000]], 1000)
  assert.match(t, /\[시트 1월\] 2줄/)
  assert.match(t, /2026-12-01\t1000/)
})

test('drive and accounting tools are only for the CEO in their own 1:1, and read only', () => {
  for (const name of ['read_drive_file', 'accounting']) {
    const body = chat.slice(chat.indexOf(`case '${name}'`), chat.indexOf(`case '${name}'`) + 400)
    assert.match(body, /moneyOk\(ctx\)/, name)
  }
  const drive = chat.slice(chat.indexOf('async function driveFetch'), chat.indexOf('const b64 ='))
  assert.doesNotMatch(drive, /method:\s*'(POST|PATCH|PUT|DELETE)'/)
  assert.match(chat, /agent_acct_tax_calendar/)
  assert.match(chat, /ACCOUNTING_SKILL/)
})

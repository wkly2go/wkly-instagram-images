import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const chat = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
const runner = readFileSync(new URL('../supabase/functions/api-agents/index.ts', import.meta.url), 'utf8')
const sql = readFileSync(new URL('../supabase/migrations/20261128231000_assistant_powers.sql', import.meta.url), 'utf8')
const ui = readFileSync(new URL('../src/components/AssistantSettings.tsx', import.meta.url), 'utf8')

test('a capability is checked on the server before an agent is instructed', () => {
  const body = chat.slice(chat.indexOf("case 'instruct_api_agent'"), chat.indexOf("case 'gov_ask_expert'"))
  assert.match(body, /govSecretary\(ctx\)/)
  assert.match(body, /hasPower\(ctx\.requester\.id, 'agents'\)/)
  assert.ok(body.indexOf('hasPower') < body.indexOf('fetch('), 'permission check comes before the call')
})

test('only the owner can allow a capability; the assistant can only ask', () => {
  assert.match(sql, /assistant_permission_request\(uuid, text, text\) from public, anon, authenticated/)
  assert.match(sql, /v_me uuid := \(select auth\.uid\(\)\)/)
  assert.match(sql, /revoke insert, update, delete on public\.assistant_permissions from authenticated/)
  assert.ok(!/case 'request_permission'[\s\S]{0,900}assistant_permission_decide/.test(chat), 'the assistant never calls decide')
})

test('the same capability keys are used by the server, the database and the screen', () => {
  for (const key of ['agents', 'pc_view', 'pc_files', 'pc_control']) {
    assert.ok(chat.includes(`${key}:`), `agent-chat ${key}`)
    assert.ok(sql.includes(`'${key}'`), `sql ${key}`)
    assert.ok(ui.includes(`key: '${key}'`), `screen ${key}`)
  }
})

test('an assistant run needs the sync key and reports back as the assistant', () => {
  const body = runner.slice(runner.indexOf("action === 'assist_run'"), runner.indexOf('// 관리자 수동 실행'))
  assert.match(body, /x-sync-key/)
  assert.match(runner, /reply_room, reply_as/)
})

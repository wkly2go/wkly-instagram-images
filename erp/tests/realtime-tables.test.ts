import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

// 실시간으로 듣는 표는 DB 의 실시간 목록에 있어야 한다 (2026-12-30)
//  목록에 없는 표를 하나라도 섞어 들으면 그 화면의 실시간이 통째로 실패하고 몇 초마다 다시 시도한다
const dir = new URL('../supabase/migrations/', import.meta.url)
const sql = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n')
/** 0001 · 0007 은 표 이름을 배열로 돌며 넣는다 */
const inLoop = [...sql.matchAll(/foreach t in array array\[([^\]]+)\] loop(?:(?!end loop)[\s\S])*?alter publication supabase_realtime add table public\.%I/g)].flatMap(m => [...m[1].matchAll(/'(\w+)'/g)].map(x => x[1]))
const live = new Set([...inLoop, ...[...sql.matchAll(/publication supabase_realtime add table public\.(\w+)/g)].map(m => m[1])])
for (const m of sql.matchAll(/publication supabase_realtime drop table public\.(\w+)/g)) live.delete(m[1])

function sources(at: URL): string[] {
  return readdirSync(at, { withFileTypes: true }).flatMap(e => e.isDirectory() ? sources(new URL(`${e.name}/`, at)) : /\.tsx?$/.test(e.name) ? [readFileSync(new URL(e.name, at), 'utf8')] : [])
}
const heard = new Set(sources(new URL('../src/', import.meta.url)).flatMap(s => [...s.matchAll(/subscribeChanges\(\[([^\]]+)\]/g)].flatMap(m => [...m[1].matchAll(/'(\w+)'/g)].map(x => x[1]))))

test('화면이 듣는 표는 모두 실시간 목록에 있다', () => {
  assert.ok(heard.size >= 9)
  assert.deepEqual([...heard].filter(t => !live.has(t)), [])
})

test('듣는 화면이 없는 표는 실시간 목록에 두지 않는다', () => {
  // chat_messages 는 subscribeMessages 로, field_survey 는 public/field 의 현장 실측 페이지가 듣는다
  assert.deepEqual([...live].filter(t => !heard.has(t)).sort(), ['chat_messages', 'field_survey'])
})

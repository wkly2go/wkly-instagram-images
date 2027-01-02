// 매출 목표 설정은 관리자만 읽는다 — 다른 설정은 팀원도 그대로 읽는다
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('business_goals 줄은 관리자만, 나머지는 팀원도', async () => {
  const db = new PGlite()
  await db.exec(`create role authenticated;
    create function is_active_member() returns boolean language sql stable as $$select coalesce(current_setting('t.role',true),'') in ('admin','member')$$;
    create function is_admin() returns boolean language sql stable as $$select coalesce(current_setting('t.role',true),'')='admin'$$;
    create table app_settings(key text primary key,value jsonb);alter table app_settings enable row level security;
    create policy app_settings_select on app_settings for select to authenticated using((select is_active_member()));
    grant select on app_settings to authenticated;
    insert into app_settings values('business_goals_2027','{"n":1}'),('work_start','"09:00"');
    create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  const sql = await readFile(new URL('../supabase/migrations/20270102160000_business_goals_admin.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql) // 다시 실행해도 같음
  const seen = async role => {
    await db.exec(`set role authenticated;select set_config('t.role','${role}',false)`)
    const r = await db.query('select key from app_settings order by key')
    await db.exec('reset role')
    return r.rows.map(x => x.key)
  }
  assert.deepEqual(await seen('admin'), ['business_goals_2027', 'work_start'])
  assert.deepEqual(await seen('member'), ['work_start'])
  assert.deepEqual(await seen('none'), [])
})

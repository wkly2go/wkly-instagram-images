// AI 협업 DB 시험의 공통 준비: 저장소의 협업 파일을 번호순으로 적용한 임시 DB (이름이 .test. 가 아니라 따로 돌지 않음)
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

export const db = new PGlite({ extensions: { pgcrypto } })
export const [BOSS, BOSS2, STAFF] = [randomUUID(), randomUUID(), randomUUID()]
export const file = n => readFile(new URL(`../supabase/migrations/${n}`, import.meta.url), 'utf8')
export async function as(role, sql, args = [], user = '') {
  await db.query("select set_config('test.user', $1, false)", [user])
  await db.exec(`set role ${role}`)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
export const svc = async (fn, ...a) => Object.values((await as('service_role', `select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(',')})`, a))[0])[0]
export const boss = async (fn, ...a) => Object.values((await as('authenticated', `select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(',')})`, a, BOSS))[0])[0]
export const KEY = 'sk-test-0123456789abcdefghij'

export async function setup() {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema private; create schema auth; create schema vault; create schema extensions; create extension pgcrypto schema extensions;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
    create table vault.secrets(id uuid primary key default gen_random_uuid(), name text unique, secret text);
    create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
    create function vault.create_secret(v text, n text, d text default '') returns uuid language sql as $$ insert into vault.secrets(name, secret) values (n, v) returning id $$;
    create function vault.update_secret(i uuid, v text) returns void language sql as $$ update vault.secrets set secret = v where id = i $$;
    create table profiles(id uuid primary key, role text not null default 'member', active boolean not null default true, is_agent boolean not null default false);
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
    create table app_settings(key text primary key, value jsonb not null, updated_at timestamptz not null default now());
    create table ai_model_rates(model text primary key, input_usd numeric, output_usd numeric, cache_read_usd numeric, cache_write_usd numeric, note text);
    create table ai_usage_log(id bigserial primary key, created_at timestamptz not null default now(), source text not null, agent_id uuid, model text not null, input_tokens int, output_tokens int, cache_read_tokens int, cache_write_tokens int, web_searches int, usd numeric not null);
    create function public.ai_month_state() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create function private.ai_budget_notice() returns void language sql as $$ select $$;
    create table api_agent_runs(id uuid primary key default gen_random_uuid(), started_at timestamptz not null, usd numeric not null);
    create table growth_ai_usage(id uuid primary key default gen_random_uuid(), created_at timestamptz not null, reserved_usd numeric not null, actual_usd numeric);
    create table usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int, status text not null default '대기');
  `)
  await db.query("insert into profiles(id, role) values($1, 'admin'), ($2, 'admin'), ($3, 'member')", [BOSS, BOSS2, STAFF])
  const pick = (sql, name) => { const i = sql.indexOf(`create or replace function ${name}`); return sql.slice(i, sql.indexOf('$$;', i) + 3) }
  await db.exec(pick(await file('20261227150000_ai_month_budget.sql'), 'private.ai_budget_group') + pick(await file('20261230200000_ai_use_switch.sql'), 'private.ai_budget_now'))
  await db.exec(await file('20261230280000_ai_spare.sql'))
  await apply(OLD); await apply(OLD) // 두 번 적용해도 같음
}
/** 유료 길이 열려 있던 첫 판. 운영에 다시 실행하면 잠금이 풀린다 */
export const OLD = '20270101060000_ai_team.sql'
/** 지금의 잠금. 번호순 */
export const LOCKS = ['20270101132538_ai_team_free_only.sql', '20270102020000_ai_collab_free_gate.sql']
export const apply = async (...names) => { for (const n of names) await db.exec(await file(n)) }

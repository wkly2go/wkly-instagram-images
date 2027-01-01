// 메일 → 프로젝트 자동 연결 DB: 붙이는 근거 · 후보 · 사람이 고친 것 · 첨부 줄 세우기 (20261230160000) — 이름은 모두 지어낸 것
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
let topic = ''
const ME = randomUUID()
const P = { gamma: randomUUID(), sol: randomUUID(), pine: randomUUID(), space: randomUUID(), done: randomUUID() }
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,name text,email text,active boolean);
  insert into profiles values('${ME}','시험 직원','me@thewklyn.com',true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create table projects(id uuid primary key,code text,name text,status text,description text,client_id uuid,drive_url text);
  create table clients(id uuid primary key,name text,email text,tax_email text);
  create table contacts(id uuid primary key default gen_random_uuid(),email text,client_id uuid);
  create table project_contacts(project_id uuid,contact_id uuid);
  create table web_inquiries(email text,project_id uuid);
  create table tax_invoices(partner_email text,project_id uuid);
  create table payments(project_id uuid,payee text);
  create table project_order_lines(project_id uuid,vendor_name text);
  create table private.personal_accounts(email text);
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table drive_index(id text primary key,project_id uuid,path text,name text);
  create table mail_index(id text primary key,thread_id text,from_name text,from_addr text,to_addr text,subject text,snippet text,sent_at timestamptz,labels text[],has_attachment boolean default false,attachments text[] not null default '{}',project_ids uuid[] not null default '{}',client_id uuid,contact_id uuid,synced_at timestamptz,files_done_at timestamptz);
  create table mail_files(id uuid primary key default gen_random_uuid(),mail_id text references mail_index(id) on delete cascade,name text,mime text,kind text default '첨부',vendor text,size bigint,project_ids uuid[] not null default '{}',drive_file_id text,source text default 'mail',sent_at timestamptz,created_at timestamptz default now());
  create table mail_project_overrides(mail_id text references mail_index(id) on delete cascade,project_id uuid references projects(id) on delete cascade,action text,created_by uuid default auth.uid(),created_at timestamptz default now(),primary key(mail_id,project_id));
  create function private.mail_apply_overrides(p_mail text,p_ids uuid[])returns uuid[] language sql stable set search_path='' as $$select coalesce(array_agg(distinct x),'{}') from (select unnest(coalesce(p_ids,'{}')) x union select o.project_id from public.mail_project_overrides o where o.mail_id=p_mail and o.action='add') s where not exists(select 1 from public.mail_project_overrides o where o.mail_id=p_mail and o.project_id=s.x and o.action='remove')$$;
  create function private.mail_link()returns trigger language plpgsql as $$begin return new;end$$;
  create trigger mail_index_link before insert or update of subject,snippet,attachments,from_addr,to_addr on mail_index for each row execute function private.mail_link();
  create function private.mail_link_threads()returns integer language sql as $$select 0$$;
  create function interview_files_drive_queue(integer)returns jsonb language sql as $$select '[]'::jsonb$$;
  create function board_images_drive_queue(integer)returns jsonb language sql as $$select '[]'::jsonb$$;
  create function company_docs_drive_queue(integer)returns jsonb language sql as $$select '[]'::jsonb$$;
  create view vault.decrypted_secrets as select 'GDRIVE_SYNC_KEY'::text name,'k'::text decrypted_secret;
  create table posted(url text);
  create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)returns bigint language sql as $$insert into public.posted values(url)returning 1::bigint$$;
  grant usage on schema public,auth to authenticated,service_role;`)
  // 상대 규칙(20261220160000)은 원문 그대로 — 운영 함수를 읽어 끼우는 부분과 목록 함수만 빼고
  const rules = await read('20261220160000_mail_sender_rules.sql')
  await db.exec(rules.slice(0, rules.indexOf('-- 메일 → 프로젝트 자동 연결(private.mail_link)')))
  await db.exec(rules.slice(rules.indexOf('create or replace function public.mail_sender_rule_set'), rules.indexOf('revoke all on function public.mail_unlinked_senders')))
  // 운영처럼: 이 함수는 postgres 만 부를 수 있고 메일은 service_role 이 넣음
  await db.exec('revoke all on function private.mail_other(text,text) from public;grant all on all tables in schema public to service_role;')
  const m = await read('20261230160000_mail_auto_project.sql')
  await db.exec(m)
  await db.exec(m) // 두 번 적용해도 같아야 함
  const box = await read('20270101020000_naver_mail_own.sql')
  await db.exec(box)
  await db.exec(box)
  topic = await read('20270101120000_mail_thread_topic.sql')
  await db.exec(topic)
  await db.exec(topic)
  await db.query(`insert into projects(id,code,name,status,description,drive_url) values
    ('${P.gamma}','AR2612-91','성수 향수 팝업 - 가온누리미디어','진행','담당 lead@gaonnuri.example','https://drive.google.com/drive/folders/gammaFolder01'),
    ('${P.sol}','AR2612-92','솔빛제과 한옥 카페 팝업','문의',null,'https://drive.google.com/drive/folders/solFolder0001'),
    ('${P.pine}','AR2612-93','솔빛제과 백화점 이동형 매대','문의',null,null),
    ('${P.space}','TW2610-91','공간대관 사업','진행',null,'https://drive.google.com/drive/folders/spaceFolder01'),
    ('${randomUUID()}','AR2612-98','[열세평 다락방]','문의',null,null),
    ('${P.done}','AR2601-94','파란나무 연말 콘서트 무대','완료',null,null)`)
})
after(() => db.close())
beforeEach(() => db.exec('delete from mail_index;delete from mail_sender_rules;delete from drive_index;delete from posted'))

let seq = 0
async function mail(subject, from = 'someone@else.example', more = {}) {
  const id = `${more.naver ? 'naver:' : ''}m${++seq}`
  await db.query('insert into mail_index(id,thread_id,from_name,from_addr,to_addr,subject,snippet,attachments,sent_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [id, more.thread ?? `t-${id}`, more.name ?? '', from, more.to ?? 'info@thewklyn.com', subject, more.snippet ?? '', more.files ?? [], more.at ?? new Date().toISOString()])
  return get(id)
}
const get = async id => (await db.query('select id,project_ids pids,link_how how,link_why why,link_maybe maybe from mail_index where id=$1', [id])).rows[0]
const refresh = () => db.query('select private.mail_link_refresh()')
/** 낱말이 드문 정도는 상대 수로 재므로 관계없는 상대를 깔아 둠 */
async function crowd() {
  await db.exec(`insert into mail_index(id,thread_id,from_addr,to_addr,subject,sent_at) select 'c'||i,'ct'||i,'p'||i||'@noise.example','info@thewklyn.com','안녕하세요 팝업 견적 '||i,now() from generate_series(1,300) i`)
  await refresh()
}
async function as(user, q, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role authenticated')
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}

test('연번 · 의뢰처 이름 · 문의 주소로 붙이고 까닭을 남긴다', async () => {
  await crowd()
  const code = await mail('[아트리어] AR2612-92 견적서')
  assert.deepEqual([code.pids, code.how, code.why], [[P.sol], 'code', 'AR2612-92'])
  assert.deepEqual((await mail('AR2612-920 다른 번호')).pids, [])
  const name = await mail('[가온누리미디어] 도면 드립니다')
  assert.deepEqual([name.pids, name.how], [[P.gamma], 'name'])
  assert.match(name.why, /가온누리미디어/)
  const who = await mail('회신드립니다', 'lead@gaonnuri.example')
  assert.deepEqual([who.pids, who.how, who.why], [[P.gamma], 'contact', '프로젝트 설명'])
  assert.deepEqual((await mail('자료입니다', 'staff@gaonnuri.example')).pids, [P.gamma], '회사 도메인')
})

test('흔한 말이나 본문 미리보기만으로는 붙이지 않고, 둘이 맞으면 후보로만 남긴다', async () => {
  await crowd()
  assert.deepEqual((await mail('성수 향수 이야기')).pids, [])
  assert.deepEqual((await mail('인사드립니다', 'a@b.example', { snippet: '성수 팝업 이동형 매대도 합니다' })).pids, [])
  const both = await mail('솔빛제과 미팅 일정')
  assert.deepEqual(both.pids, [])
  assert.deepEqual([...both.maybe].sort(), [P.sol, P.pine].sort())
  // 다른 낱말이 하나 더 있으면 갈린다
  assert.deepEqual((await mail('솔빛제과 이동형 매대 도면')).pids, [P.pine])
})

test('이름이 미리보기에만 있거나 제휴 제안이면 후보로만', async () => {
  await crowd()
  const id = randomUUID()
  await db.query("insert into projects(id,code,name,status) values($1,'AR2612-96','별빛천문대 교육관 사인물','문의')", [id])
  await refresh()
  assert.deepEqual((await mail('별빛천문대 도면')).pids, [id])
  const side = await mail('소식 드립니다', 'n@n.example', { snippet: '별빛천문대 에 다녀왔습니다' })
  assert.deepEqual([side.pids, side.maybe], [[], [id]])
  const offer = await mail("[더위클리] 별빛천문대 공간 제휴 제안의 건", 'info@thewklyn.com', { to: 'z@z.example' })
  assert.deepEqual([offer.pids, offer.maybe], [[], [id]])
  await db.query('delete from projects where id=$1', [id])
  // 광고 문의를 넣은 회사: 이름이 제목에 있을 때만, 보낸 이름에만 있으면 후보로
  const ad = randomUUID()
  await db.query("insert into projects(id,code,name,status) values($1,'TW2612-97','은하수조합 · 가나다 · 인터뷰 광고 문의','문의')", [ad])
  await refresh()
  const other = await mail('다른 공간 문의', 'e@e.example', { name: '은하수조합' })
  assert.deepEqual([other.pids, other.maybe], [[], [ad]])
  await db.query('delete from projects where id=$1', [ad])
})

test('광고 · 영수증 · 취재 요청 · 개인 메일은 붙이지 않는다', async () => {
  await crowd()
  await db.query("insert into private.personal_accounts values('boss@gmail.com')")
  for (const [s, from, why] of [['(광고) 가온누리미디어 특가', 'ad@x.example', '광고'], ['가온누리미디어 영수증', 'pay@x.example', '영수증'], ['[더위클리] 가온누리미디어 서면 인터뷰 요청', 'x@y.example', '취재 요청'], ['가온누리미디어 사진', 'boss@gmail.com', '개인'], ['가온누리미디어', 'noreply@x.example', '알림']]) {
    const m = await mail(s, from)
    assert.deepEqual([m.pids, m.how, m.why], [[], 'skip', why], s)
  }
})

test('같은 대화를 따라가고, 사람이 뗀 것은 다시 봐도 붙지 않는다', async () => {
  await crowd()
  const a = await mail('[가온누리미디어] 시안', 'k@free.example', { thread: 'T1' })
  const b = await mail('넵 확인했습니다', 'k@free.example', { thread: 'T1' })
  assert.deepEqual([b.pids, b.how], [[P.gamma], 'thread'])
  assert.equal((await as(ME, 'select mail_project_set($1,$2,false) n', [a.id, P.gamma]))[0].n, 2)
  await db.query('update mail_index set subject=subject')
  assert.deepEqual([(await get(a.id)).pids, (await get(b.id)).pids], [[], []])
  assert.deepEqual((await mail('가온누리미디어 추가', 'k@free.example', { thread: 'T1' })).pids, [], '같은 대화의 새 메일도')
  // 사람이 붙인 것은 자동 규칙이 다른 곳을 가리켜도 남는다
  await as(ME, 'select mail_project_set($1,$2,true)', [b.id, P.done])
  await db.query('update mail_index set subject=subject')
  assert.deepEqual([(await get(b.id)).pids, (await get(b.id)).how], [[P.done], 'person'])
})

test('사람이 붙인 상대: 프로젝트가 하나뿐일 때만 이어서 붙인다', async () => {
  await crowd()
  const a = await mail('첫 메일', 'v@vendor.example')
  await as(ME, 'select mail_project_set($1,$2,true)', [a.id, P.gamma])
  const next = await mail('다음 메일입니다', 'v@vendor.example')
  assert.deepEqual([next.pids, next.how], [[P.gamma], 'same'])
  await as(ME, 'select mail_project_set($1,$2,true)', [(await mail('다른 건', 'v@vendor.example')).id, P.sol])
  const third = await mail('세 번째 메일입니다', 'v@vendor.example')
  assert.deepEqual(third.pids, [])
  assert.deepEqual([...third.maybe].sort(), [P.gamma, P.sol].sort())
})

test('우리 제안 메일의 양식: 두 곳 넘게 사람이 붙였으면 같은 양식은 저절로', async () => {
  await crowd()
  const send = (n, to) => mail(`[더위클리] '${n}' 빈 공간을 함께 쓰는 협업 제안의 건`, 'info@thewklyn.com', { to })
  const one = await send('하나홀', 'a@one.example'), two = await send('두리홀', 'b@two.example')
  await as(ME, 'select mail_project_set($1,$2,true)', [one.id, P.space])
  await refresh()
  assert.deepEqual((await send('세모홀', 'c@three.example')).pids, [], '한 곳만으로는 아직')
  await as(ME, 'select mail_project_set($1,$2,true)', [two.id, P.space])
  await refresh()
  const m = await send('네모홀', 'd@four.example')
  assert.deepEqual([m.pids, m.how], [[P.space], 'form'])
})

test('새 프로젝트가 생기면 지난 메일도 저절로 붙고, 첨부의 프로젝트도 따라간다', async () => {
  await crowd()
  const m = await mail('[달무리공방] 전시 문의', 'q@dal.example')
  assert.deepEqual(m.pids, [])
  await db.query("insert into mail_files(mail_id,name,vendor,drive_file_id,sent_at,created_at) values($1,'도면.pdf','달무리공방','F1',now(),now()-interval '2 hours')", [m.id])
  const id = randomUUID()
  await db.query("insert into projects(id,code,name,status,drive_url) values($1,'AR2612-95','남산 전시 - 달무리공방','문의','https://drive.google.com/drive/folders/dalFolder0001')", [id])
  await db.query("update app_settings set value='{\"at\":\"2020-01-01T00:00:00Z\"}' where key='mail_link_words'")
  // 한 번에 200통씩 오래 안 본 것부터 — 두 번이면 모두 봄
  for (let i = 0; i < 2; i++) await db.query('select private.mail_link_threads()')
  assert.deepEqual((await get(m.id)).pids, [id])
  assert.deepEqual((await db.query('select project_ids from mail_files')).rows[0].project_ids, [id])
  await db.query('delete from projects where id=$1', [id])
})

test('첨부 줄 세우기: 한 프로젝트에 한 번 · 이미 넣은 바로가기 · 청구서 · 방금 받은 것은 빼고', async () => {
  await crowd()
  const queue = async () => (await db.query('select mail_files_drive_queue(10) q')).rows[0].q
  const m = await mail('[가온누리미디어] 계약', 'k@free.example', { at: '2026-12-20T03:00:00Z' })
  const file = (name, kind = '첨부', age = '2 hours') => db.query("insert into mail_files(mail_id,name,kind,vendor,drive_file_id,sent_at,created_at) values($1,$2,$3,'가온누리',$2,'2026-12-20T03:00:00Z',now()-$4::interval) returning id", [m.id, name, kind, age]).then(r => r.rows[0].id)
  const a = await file('도면.pdf')
  await file('세금.pdf', '세금계산서'); await file('방금.pdf', '첨부', '1 minute'); await file('있음.pdf')
  await db.query("insert into drive_index values('S1',$1,'01.협의자료/01.수신','261220_가온누리_있음.pdf')", [P.gamma])
  const q = await queue()
  assert.deepEqual(q.map(x => [x.id, x.project_id, x.name]), [[a, P.gamma, '261220_가온누리_도면.pdf']])
  await db.query('select private.drive_auto_save_tick()')
  assert.equal((await db.query('select count(*)::int n from posted')).rows[0].n, 1)
  await db.query("insert into mail_file_drive(mail_file_id,project_id,file_id) values($1,$2,'C1')", [a, P.gamma])
  assert.deepEqual(await queue(), [])
  await assert.rejects(as(ME, 'select mail_files_drive_queue(1)'), /permission denied/)
  await assert.rejects(as(ME, 'select * from mail_file_drive'), /permission denied/)
})

test('안 붙은 메일 목록: 후보를 함께 주고 광고는 뺀다 · 상대 규칙을 누르면 붙는다', async () => {
  await crowd()
  await mail('솔빛제과 미팅', 'boss@sol.example')
  await mail('(광고) 할인', 'spam@sol.example')
  const list = await as(ME, 'select * from mail_unlinked_senders(30)')
  const row = list.find(r => r.addr === 'boss@sol.example')
  assert.deepEqual([...row.maybe].sort(), [P.sol, P.pine].sort())
  assert.ok(!list.some(r => r.addr === 'spam@sol.example'))
  assert.equal((await as(ME, "select mail_sender_rule_set('boss@sol.example','project',$1) n", [P.pine]))[0].n, 1)
  const m = (await db.query("select project_ids p, link_how h from mail_index where from_addr='boss@sol.example'")).rows[0]
  assert.deepEqual([m.p, m.h], [[P.pine], 'rule'])
})

test('한 번에 다시 맞추기: 틀린 자동 연결은 걷고 사람이 붙인 것은 남긴다', async () => {
  await crowd()
  const bad = await mail('성수 향수 소식'), kept = await mail('메모')
  await as(ME, 'select mail_project_set($1,$2,true)', [kept.id, P.sol])
  await db.query('update mail_index set project_ids=$2 where id=$1', [bad.id, [P.gamma]])
  await db.exec('select private.mail_relink_start()')
  await assert.rejects(db.exec('select private.mail_relink_start()'), /이미 한 번/)
  while ((await db.query('select private.mail_relink_step(100) n')).rows[0].n) { /* 0 이 될 때까지 */ }
  assert.deepEqual([(await get(bad.id)).pids, (await get(kept.id)).pids], [[], [P.sol]])
  assert.deepEqual((await db.query('select project_ids from private.mail_link_backup_20261230 where id=$1', [bad.id])).rows[0].project_ids, [P.gamma])
})

test('서버 함수(service_role)가 메일을 넣고 고칠 수 있다 — 색인에 쓴 함수의 권한', async () => {
  await db.exec('set role service_role')
  try {
    await db.query("insert into mail_index(id,thread_id,from_addr,to_addr,subject,sent_at) values('srv1','srv1','a@b.example','info@thewklyn.com','AR2612-92 견적',now()) on conflict (id) do nothing")
    await db.query("update mail_index set files_done_at=now() where id='srv1'")
    await assert.rejects(db.query("select private.mail_decide('a','a','a','a','a','a','a','{}',now())"), /permission denied/)
  } finally { await db.exec('reset role') }
  assert.deepEqual((await get('srv1')).pids, [P.sol])
})

test('사람이 정한 상대는 취재 요청이라도 그 프로젝트로 · 프로젝트 메일 아님으로 둔 상대는 주소만 보고 붙이지 않는다', async () => {
  await crowd()
  await as(ME, "select mail_sender_rule_set('rule@r.example','project',$1)", [P.sol])
  assert.deepEqual((await mail('서면 인터뷰 요청', 'rule@r.example')).pids, [P.sol])
  await as(ME, "select mail_sender_rule_set('lead@gaonnuri.example','ignore',null)")
  const m = await mail('회신드립니다', 'lead@gaonnuri.example')
  assert.deepEqual([m.pids, m.maybe], [[], []])
})

test('같은 파일이 여러 메일에 붙어 있으면 한 프로젝트에 하나만 줄을 선다', async () => {
  await crowd()
  for (const day of ['2026-12-20', '2026-12-21']) {
    const m = await mail('[가온누리미디어] 도면', 'k@free.example', { at: `${day}T03:00:00Z` })
    await db.query("insert into mail_files(mail_id,name,size,vendor,drive_file_id,sent_at,created_at) values($1,'image0.png',50000,'가온누리',$2,$3,now()-interval '2 hours')", [m.id, `F-${day}`, `${day}T03:00:00Z`])
  }
  const q = (await db.query('select mail_files_drive_queue(10) q')).rows[0].q
  assert.deepEqual(q.map(x => x.file_id), ['F-2026-12-20'])
})

test('회사 네이버 메일함에서 보낸 메일은 받는 사람으로 거래처와 프로젝트를 찾는다', async () => {
  await crowd()
  const OUR = 'ourbox@naver.com', LEAD = 'lead@gaonnuri.example'
  const C = randomUUID()
  await db.query("insert into clients(id,name,email) values($1,'가온누리','boss@gaonnuri.example')", [C])
  await refresh()
  const own = async a => (await db.query('select private.mail_own($1) v', [a])).rows[0].v
  const client = async id => (await db.query('select client_id from mail_index where id=$1', [id])).rows[0].client_id
  // 연결 전: 그냥 네이버 주소
  assert.equal(await own(OUR), false)
  assert.deepEqual((await mail('도면 보내드립니다', OUR, { to: LEAD })).pids, [])
  for (const account of ['ourbox', 'OurBox@naver.com']) {
    await db.query("insert into app_settings(key,value) values('naver_mail_sync',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify({ account })])
    assert.equal(await own(OUR), true)
    assert.equal(await own('xourbox@naver.com'), false)
    assert.deepEqual((await mail('도면 보내드립니다', OUR, { to: LEAD })).pids, [P.gamma])
    assert.equal(await client((await mail('안녕하세요', OUR, { to: 'boss@gaonnuri.example' })).id), C)
    // 받은 메일은 그대로 · 회사 메일과 회사 네이버 사이에 오간 것도 이름이 있으면 붙음
    assert.deepEqual((await mail('회신드립니다', LEAD, { to: OUR })).pids, [P.gamma])
    assert.deepEqual((await mail('AR2612-92 견적', 'info@thewklyn.com', { to: OUR })).pids, [P.sol])
    assert.deepEqual((await mail('AR2612-92 견적', OUR, { to: 'info@thewklyn.com' })).pids, [P.sol])
  }
  // 연결을 끊거나 아직 계정이 없으면 아무 주소도 우리 것이 아님
  await db.exec("update app_settings set value='{}' where key='naver_mail_sync'")
  assert.equal(await own(OUR), false)
  assert.equal(await own('@naver.com'), false)
  await db.exec("delete from app_settings where key='naver_mail_sync'")
  await db.query('delete from clients where id=$1', [C])
})

test('네이버 메일: 답장하며 제목만 새 일로 바꾸면 앞 프로젝트에는 후보로만 · 제목이 이어지거나 그 프로젝트의 말이 있으면 붙인다', async () => {
  await crowd()
  const t = { thread: 'N1', naver: true }, v = 'v@free.example'
  await mail('[가온누리미디어] 시안 송부의 건 - 20250721', v, t)
  for (const s of ['RE: [가온누리미디어] 시안 송부의 건 - 20250722', '향수 도면', '']) assert.deepEqual([(await mail(s, v, t)).pids, s], [[P.gamma], s])
  const other = await mail('다른 행사 부스 제작 견적 요청의 건', v, t)
  assert.deepEqual([other.pids, other.how, other.maybe], [[], null, [P.gamma]])
  // 잘못 붙을 뻔한 제목의 답장도 · 다시 봐도 그대로
  const reply = await mail('RE: 다른 행사 부스 제작 견적 요청의 건', v, t)
  await db.query('update mail_index set subject=subject')
  assert.deepEqual([(await get(other.id)).pids, (await get(reply.id)).pids], [[], []])
  // 새 제목이 다른 프로젝트를 가리키면 그쪽으로
  assert.deepEqual((await mail('솔빛제과 이동형 매대 도면', v, t)).pids, [P.pine])
  // 그렇게 한 대화에 프로젝트가 둘이 되어도 앞 일의 답장은 앞 프로젝트에
  assert.deepEqual((await mail('RE: [가온누리미디어] 시안 송부의 건 - 20250723', v, t)).pids, [P.gamma])
  await db.query("insert into mail_index(id,thread_id,from_addr,to_addr,subject,attachments,sent_at) values('naver:f1','N9',$1,'info@thewklyn.com','회의 자료','{가온누리미디어_시안.pdf}',now())", [v])
  await mail('솔빛제과 이동형 매대 도면', v, { thread: 'N9', naver: true })
  assert.deepEqual((await mail('RE: 회의 자료', v, { thread: 'N9', naver: true })).pids, [P.gamma])
  // 지메일은 제목이 바뀌면 대화를 스스로 나누므로 지금처럼
  await mail('[가온누리미디어] 시안', v, { thread: 'G1' })
  assert.deepEqual((await mail('다른 행사 부스 제작 견적 요청의 건', v, { thread: 'G1' })).pids, [P.gamma])
  // 사람이 붙인 대화는 제목이 달라도 따라감
  await as(ME, 'select mail_project_set($1,$2,true,false)', [other.id, P.done])
  assert.deepEqual((await mail('또 다른 이야기', v, t)).pids, [P.done])
})

test('이미 대화만 보고 붙은 네이버 메일은 한 번 다시 보고 앞 상태를 남긴다', async () => {
  await crowd()
  const t = { thread: 'N2', naver: true }, v = 'w@free.example'
  await mail('[가온누리미디어] 시안', v, t)
  const ok = await mail('RE: [가온누리미디어] 시안', v, t), a = await mail('다른 행사 부스 견적의 건', v, t), b = await mail('RE: 다른 행사 부스 견적의 건', v, t), hand = await mail('손으로 붙인 것', 'x@free.example', { thread: 'N3', naver: true })
  await as(ME, 'select mail_project_set($1,$2,true)', [hand.id, P.sol])
  await db.query("update mail_index set project_ids=$1,link_how='thread',link_why='같은 대화',link_maybe='{}' where id=any($2)", [[P.gamma], [ok.id, a.id, b.id]])
  await db.exec(topic)
  assert.deepEqual([(await get(ok.id)).pids, (await get(a.id)).pids, (await get(b.id)).pids, (await get(hand.id)).pids], [[P.gamma], [], [], [P.sol]])
  assert.deepEqual((await get(a.id)).maybe, [P.gamma])
  assert.deepEqual((await db.query('select project_ids p from private.mail_link_backup_20270101 where id=$1', [b.id])).rows[0].p, [P.gamma])
  // 두 번째부터는 다시 비우지 않음
  await db.query("update mail_index set project_ids=$1,link_how='thread' where id=$2", [[P.gamma], a.id])
  await db.exec(topic)
  assert.deepEqual((await get(a.id)).pids, [P.gamma])
})

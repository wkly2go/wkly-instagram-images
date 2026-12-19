// 현장 사진을 프로젝트 현장사진 폴더로 옮김 (2026-12-13 대표 지시 '현장 사진은 각 프로젝트별 현장 사진 폴더에 저장하고 취재자료는 팝업 취재 자료야 구분해야해'
// · '취재자료에 저장된 현장사진은 모두 이동시켜').
// 휴대폰 '촬영'으로 올린 현장 사진 가운데 취재 자료 폴더에 들어가 있는 것(프로젝트가 정해졌는데 in_project 가 아닌 기록)을
// <프로젝트 폴더>/03.현장일보/01.현장사진/<YYMMDD>_현장사진 으로 옮기고 기록(field_uploads)도 그 폴더로 고친다.
// 파일은 옮기기만 함(내용 · 이름 그대로 · 지우지 않음). 팝업 취재 자료(프로젝트 없이 올린 것 · 취재 자료 올리기 화면에서 올린 것)는 건드리지 않음.
// 10분마다 예약(private.field_photos_move_tick — 옮길 것이 있을 때만 부름) · x-sync-key = GDRIVE_SYNC_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import { CAMERA_MEMOS, DAY_FOLDER, canonical, dayOf, plan, type Row } from './rules.ts'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const FOLDER = 'application/vnd.google-apps.folder'
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

async function secret(name: string): Promise<string | null> {
  const { data } = await sb.rpc('gdrive_secret_get', { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function setting(key: string): Promise<string | null> {
  const { data } = await sb.from('app_settings').select('value').eq('key', key).maybeSingle()
  return typeof data?.value === 'string' ? data.value : null
}
async function accessToken(): Promise<string> {
  const [id, sec, refresh] = await Promise.all([setting('google_oauth_client_id'), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (!id || !sec || !refresh) throw new Error('회사 구글 계정이 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }),
  })
  const b = await r.json()
  if (!r.ok || !b.access_token) throw new Error(`구글 연결 만료 (${b.error ?? r.status})`)
  return b.access_token as string
}
async function gd<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`드라이브 오류 ${r.status}`)
  return (await r.json()) as T
}
/** 하위 폴더 찾기 — 맥에서 만든 폴더는 한글이 풀어쓴 형태(NFD)라 이름 검색에 안 걸려서 훑어서 비교, 없으면 만듦 (drive-upload 와 같은 규칙) */
async function child(token: string, name: string, parent: string): Promise<string> {
  const q = `name = '${esc(name)}' and mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`
  const hit = await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
  if (hit.files?.[0]) return hit.files[0].id
  const all = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name)', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
  const same = all.files?.find(f => f.name.normalize('NFC') === name.normalize('NFC'))
  if (same) return same.id
  const made = (await gd<{ id: string }>(token, 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id
  return settle(token, name, parent, made)
}
const kids = (token: string, id: string) => gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q: `'${id}' in parents and trashed = false`, fields: 'files(id)', pageSize: '1', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
const trash = (token: string, id: string) => fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) })
/** 두 곳에서 같은 순간에 같은 이름 폴더를 만들었으면 먼저 생긴 것 하나만 씀 — 방금 내가 만든 빈 폴더는 휴지통으로 */
async function settle(token: string, name: string, parent: string, mine: string): Promise<string> {
  try {
    await new Promise(r => setTimeout(r, 500))
    const all = await gd<{ files?: { id: string; name: string; createdTime?: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name,createdTime)', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
    const first = canonical(all.files ?? [], name)
    if (!first || first === mine) return mine
    if (!(await kids(token, mine)).files?.length) await trash(token, mine).catch(() => undefined)
    return first
  } catch {
    return mine
  }
}
async function siteFolder(token: string, root: string, day: string): Promise<string> {
  const daily = await child(token, '03.현장일보', root)
  const pics = await child(token, '01.현장사진', daily)
  return child(token, `${day}_현장사진`, pics)
}
/** 한 파일 옮기기 — 이미 그 폴더에 있으면 그대로 · 휴지통 · 없는 파일은 건너뜀 */
async function moveOne(token: string, id: string, to: string): Promise<'moved' | 'gone' | 'fail'> {
  try {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=parents,trashed&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } })
    if (r.status === 404) return 'gone'
    if (!r.ok) return 'fail'
    const f = (await r.json()) as { parents?: string[]; trashed?: boolean }
    if (f.trashed) return 'gone'
    const from = (f.parents ?? []).filter(p => p !== to)
    if ((f.parents ?? []).includes(to) && !from.length) return 'moved'
    const qs = new URLSearchParams({ addParents: to, ...(from.length ? { removeParents: from.join(',') } : {}), fields: 'id', supportsAllDrives: 'true' })
    const m = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?${qs}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' })
    return m.ok ? 'moved' : 'fail'
  } catch {
    return 'fail'
  }
}

async function pending(): Promise<Row[]> {
  const { data, error } = await sb
    .from('field_uploads')
    .select('id,shot_on,memo,project_id,folder_id,files,in_project,projects(code,drive_url)')
    .eq('in_project', false)
    .not('project_id', 'is', null)
    .in('memo', CAMERA_MEMOS)
    .order('shot_on', { ascending: true })
    .limit(60)
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as Row[]
}

/** 한 번에 한 회차만 (예약과 손으로 부른 것이 겹치면 같은 날짜 폴더를 둘 만들 수 있음) — 2분 30초 안에 시작한 회차가 있으면 건너뜀 */
async function busy(): Promise<boolean> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'field_photos_move_running').maybeSingle()
  const at = Date.parse(String((data?.value as { at?: string } | null)?.at ?? ''))
  if (Number.isFinite(at) && Date.now() - at < 150_000) return true
  await sb.from('app_settings').upsert({ key: 'field_photos_move_running', value: { at: new Date().toISOString() }, updated_at: new Date().toISOString() })
  return false
}

async function run(maxMs: number) {
  const started = Date.now()
  const out = { at: new Date().toISOString(), bundles: 0, moved: 0, gone: 0, failed: 0, skipped: 0, left: 0, errors: [] as string[] }
  try {
    const jobs = plan(await pending())
    out.skipped = jobs.skipped
    if (!jobs.todo.length) return out
    const token = await accessToken()
    for (const job of jobs.todo) {
      if (Date.now() - started > maxMs) {
        out.left += job.files.length
        continue
      }
      try {
        const to = await siteFolder(token, job.root, dayOf(job.shot_on))
        // 5분 드라이브 동기화가 옮겨 온 우리 사진을 '수신 자료'로 올리지 않게 색인에 예전 파일로 먼저 적음
        await sb.from('drive_index').upsert(
          job.files.map(f => ({ id: f.id, project_id: job.project_id, name: f.name || '사진', mime_type: f.mime || null, parent_id: to, size: Number.isFinite(f.size) ? f.size : null, synced_at: new Date().toISOString(), first_seen_at: '2000-01-01T00:00:00Z' })),
          { onConflict: 'id', ignoreDuplicates: true },
        )
        const done: string[] = []
        for (let i = 0; i < job.files.length; i += 4) {
          if (Date.now() - started > maxMs) {
            out.left += job.files.length - i
            break
          }
          const part = job.files.slice(i, i + 4)
          const res = await Promise.all(part.map(f => moveOne(token, f.id, to)))
          res.forEach((r, k) => {
            if (r === 'moved') done.push(part[k].id)
            else if (r === 'gone') out.gone++
            else out.failed++
          })
        }
        if (done.length) {
          // 기록도 한 문장으로 옮김 (그사이 휴대폰이 덧붙인 파일은 그대로 남음)
          const { data, error } = await sb.rpc('field_upload_moved', { p_row: job.id, p_folder: to, p_ids: done })
          if (error) throw new Error(error.message)
          const r = data as { emptied?: boolean } | null
          if (r?.emptied) await sb.from('field_uploads').delete().eq('id', job.id).eq('file_count', 0)
          out.moved += done.length
          out.bundles++
        }
      } catch (e) {
        out.errors.push(`${job.code ?? job.id}: ${e instanceof Error ? e.message : '실패'}`.slice(0, 160))
      }
    }
  } catch (e) {
    out.errors.push((e instanceof Error ? e.message : '실패').slice(0, 160))
  }
  await sb.from('app_settings').upsert({ key: 'field_photos_move', value: out, updated_at: new Date().toISOString() })
  await sb.from('app_settings').upsert({ key: 'field_photos_move_running', value: { at: null }, updated_at: new Date().toISOString() })
  return out
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST' }, 405)
  const key = await secret('GDRIVE_SYNC_KEY')
  if (!key || req.headers.get('x-sync-key') !== key) return json({ error: 'forbidden' }, 403)
  const body = (await req.json().catch(() => ({}))) as { dry?: boolean; max_ms?: number; trash_empty?: string[]; tidy_inbox?: boolean }
  // 2026-12-19 대표 승인 — 취재 자료 폴더 안에서 현장 사진을 옮기고 남은 빈 날짜 폴더(<YYMMDD>_… · 안에 빈 폴더만)를 휴지통으로.
  // 파일이 하나라도 있으면 건드리지 않음 · dry 면 목록만
  if (body.tidy_inbox) {
    try {
      const token = await accessToken()
      const { data } = await sb.from('app_settings').select('value').eq('key', 'field_upload_folder').maybeSingle()
      const v = data?.value as string | { id?: string } | null
      const inbox = String(typeof v === 'string' ? v : v?.id ?? '')
      if (!/^[A-Za-z0-9_-]{10,}$/.test(inbox)) return json({ error: 'no inbox' }, 400)
      const list = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `'${inbox}' in parents and mimeType = '${FOLDER}' and trashed = false`, fields: 'files(id,name)', pageSize: '1000', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
      const emptyTree = async (id: string, depth: number): Promise<boolean> => {
        if (depth > 3) return false
        const k = await gd<{ files?: { id: string; mimeType: string }[] }>(token, `files?${new URLSearchParams({ q: `'${id}' in parents and trashed = false`, fields: 'files(id,mimeType)', pageSize: '50', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
        for (const f of k.files ?? []) if (f.mimeType !== FOLDER || !(await emptyTree(f.id, depth + 1))) return false
        return true
      }
      const out: { name: string; id: string; result: string }[] = []
      for (const f of (list.files ?? []).filter(f => /^\d{6}_/.test(f.name.normalize('NFC'))).slice(0, 40)) {
        if (!(await emptyTree(f.id, 0))) continue
        out.push({ name: f.name.normalize('NFC'), id: f.id, result: body.dry ? 'would_trash' : (await trash(token, f.id)).ok ? 'trashed' : 'fail' })
      }
      return json({ tidy_inbox: out })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '실패' }, 500)
    }
  }
  // 겹쳐 만들어진 빈 날짜 폴더 치우기: 이름이 <YYMMDD>_현장사진 이고 안이 비어 있을 때만 휴지통으로 (그 밖의 것은 건드리지 않음)
  if (Array.isArray(body.trash_empty)) {
    try {
      const token = await accessToken()
      const res: Record<string, string> = {}
      for (const id of body.trash_empty.slice(0, 10)) {
        if (!/^[A-Za-z0-9_-]{10,}$/.test(String(id))) continue
        const f = await gd<{ name: string; mimeType: string; trashed?: boolean }>(token, `files/${encodeURIComponent(id)}?fields=name,mimeType,trashed&supportsAllDrives=true`).catch(() => null)
        if (!f) res[id] = 'not_found'
        else if (f.trashed) res[id] = 'already'
        else if (f.mimeType !== FOLDER || !DAY_FOLDER.test(f.name.normalize('NFC'))) res[id] = 'not_a_day_folder'
        else if ((await kids(token, id)).files?.length) res[id] = 'not_empty'
        else res[id] = (await trash(token, id)).ok ? 'trashed' : 'fail'
      }
      return json({ trash_empty: res })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '실패' }, 500)
    }
  }
  if (body.dry) {
    try {
      const jobs = plan(await pending())
      return json({ dry: true, bundles: jobs.todo.length, files: jobs.todo.reduce((n, j) => n + j.files.length, 0), skipped: jobs.skipped })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '실패' }, 500)
    }
  }
  if (await busy()) return json({ busy: true })
  const maxMs = Math.min(Math.max(Number(body.max_ms) || 100_000, 5_000), 120_000)
  // answer at once: the caller (pg_net) does not wait for the moves
  const work = run(maxMs)
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime
  if (rt?.waitUntil) {
    rt.waitUntil(work)
    return json({ started: true }, 202)
  }
  return json(await work)
})

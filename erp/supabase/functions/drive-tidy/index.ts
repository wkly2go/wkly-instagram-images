// 내 드라이브 맨 위 정리 (2026-11-19 대표 지시 '이 폴더를 정리해서 항상 지금과 같은 상태로 유지 · 새로 생기는 파일들을 자료정리 폴더로 이동')
// 2027-01-02 부터: 회사 구글 계정 내 드라이브 맨 위에는 연도 묶음(#PROJECT · #WKLY · #RESEARCH_연도)과 '#연도_보관' 만 둠 (대표 '이 폴더만 남겨두고 나머지는 보관폴더로').
// 전부터 쓰던 폴더(app_settings drive_root_keep — 수신방 · 회사 자료실 · 검수함 · 포트폴리오 등)는 보관 폴더 바로 아래로, 새로 생긴 것은 그 안의 '자료정리'로. 규칙은 rules.ts.
// 인트라넷은 이 폴더들을 이름이 아니라 번호(app_settings)로 기억하므로 자리를 옮겨도 이어짐.
// 지우지 않고 옮기기만 함(내용 · 이름 그대로). 10분마다 예약(private.drive_tidy_tick) · x-sync-key = GDRIVE_SYNC_KEY. {dry:true} 는 미리보기.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import { archivesOf, type F, FOLDER, TIDY_NAME, whereTo } from './rules.ts'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

async function secret(name: string): Promise<string | null> {
  const { data } = await sb.rpc('gdrive_secret_get', { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function setting<T>(key: string): Promise<T | null> {
  const { data } = await sb.from('app_settings').select('value').eq('key', key).maybeSingle()
  return (data?.value as T | undefined) ?? null
}
async function save(key: string, value: unknown) {
  await sb.from('app_settings').upsert({ key, value, updated_at: new Date().toISOString() })
}
async function token(): Promise<string> {
  const [id, sec, refresh] = await Promise.all([setting<string>('google_oauth_client_id'), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (!id || !sec || !refresh) throw new Error('회사 구글 계정이 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token', scope: 'https://www.googleapis.com/auth/drive' }),
  })
  const b = await r.json()
  if (!r.ok || !b.access_token) throw new Error(`구글 연결 만료 (${b.error ?? r.status})`)
  return b.access_token as string
}
async function rootItems(t: string): Promise<F[]> {
  const out: F[] = []
  let page: string | undefined
  do {
    const qs = new URLSearchParams({ q: "'root' in parents and trashed = false", fields: 'nextPageToken,files(id,name,mimeType,createdTime,ownedByMe)', pageSize: '200', ...(page ? { pageToken: page } : {}) })
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?${qs}`, { headers: { Authorization: `Bearer ${t}` } })
    const b = await r.json()
    if (!r.ok) throw new Error(`드라이브 목록 실패 (${b.error?.message ?? r.status})`)
    out.push(...(b.files ?? []))
    page = b.nextPageToken
  } while (page)
  return out
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST' }, 405)
  const key = await secret('GDRIVE_SYNC_KEY')
  if (!key || req.headers.get('x-sync-key') !== key) return json({ error: 'forbidden' }, 403)
  const body = await req.json().catch(() => ({})) as { dry?: boolean }
  try {
    const t = await token()
    const items = await rootItems(t)
    // removeParents 에는 'root' 별칭 대신 실제 id
    const rootId = String((await (await fetch('https://www.googleapis.com/drive/v3/files/root?fields=id', { headers: { Authorization: `Bearer ${t}` } })).json()).id ?? '')
    if (!rootId) throw new Error('내 드라이브 id 를 받지 못했습니다.')
    const boxes = archivesOf(items), box = boxes[0]
    if (!box) return json({ ok: false, error: "맨 위에 '#연도_보관' 폴더가 없습니다." })
    const keep = (await setting<{ ids?: string[] }>('drive_root_keep')) ?? {}
    const { data: projects, error: bad } = await sb.from('projects').select('drive_url').not('drive_url', 'is', null)
    if (bad) throw new Error('프로젝트 목록을 읽지 못했습니다.')
    const linked = (projects ?? []).map(p => String(p.drive_url))
    const rule = { known: new Set(keep.ids ?? []), now: Date.now(), linked: (id: string) => linked.some(u => u.includes(id)) }
    const move = items.map(f => ({ f, to: whereTo(f, rule) })).filter(x => x.to !== 'stay').slice(0, 50)
    // 새로 생긴 것을 넣는 '자료정리': 맨 위에 있으면 그것(곧 함께 보관 폴더로 감), 없으면 보관 폴더 안
    let tidy: string | null = items.find(f => f.mimeType === FOLDER && f.name.normalize('NFC').trim() === TIDY_NAME)?.id ?? null
    if (!tidy && move.some(x => x.to === 'tidy')) {
      for (const b of boxes) {
        const q = `name = '${TIDY_NAME}' and mimeType = '${FOLDER}' and trashed = false and '${b.id}' in parents`
        const r = await fetch(`https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`, { headers: { Authorization: `Bearer ${t}` } })
        if (!r.ok) break
        tidy = (await r.json()).files?.[0]?.id ?? null
        if (tidy) break
      }
    }
    const moved: { name: string; at: string; to: string }[] = []
    const failed: { name: string; error: string }[] = []
    for (const { f, to } of move) {
      const dest = to === 'box' ? box.id : tidy
      if (!dest) { failed.push({ name: f.name, error: `'${TIDY_NAME}' 폴더를 찾지 못함` }); continue }
      const where = to === 'box' ? box.name : TIDY_NAME
      if (body.dry) { moved.push({ name: f.name, at: '(미리보기)', to: where }); continue }
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?addParents=${dest}&removeParents=${rootId}&fields=id`, { method: 'PATCH', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: '{}' })
      if (r.ok) moved.push({ name: f.name, at: new Date().toISOString(), to: where })
      else failed.push({ name: f.name, error: String((await r.json().catch(() => ({})))?.error?.message ?? r.status).slice(0, 120) })
    }
    if (!body.dry && (moved.length || failed.length)) {
      const prev = (await setting<{ moved?: { name: string; at: string }[] }>('drive_root_tidy')) ?? {}
      await save('drive_root_tidy', { last_at: new Date().toISOString(), moved: [...moved, ...(prev.moved ?? [])].slice(0, 50), failed })
    }
    return json({ ok: true, moved, failed })
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500)
  }
})

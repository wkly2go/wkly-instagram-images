// 아트리어 구글 광고 계정의 하루 비용 · 성과 받기 (2026-12-25 · DB 20261225181000_ad_google_report_sheet)
//  구글 애즈 스크립트(src/lib/googleAdsReport.js)가 매시간 회사 드라이브의 시트에 적고, 이 함수가 그 시트를 읽음 — 광고 계정에 인트라넷 열쇠를 넣지 않으려고
//  30분마다 예약(private.ad_google_report_tick) · x-sync-key = GDRIVE_SYNC_KEY (verify_jwt false)
//  읽어 적기만 한다 — 광고도 시트도 바꾸지 않고, 못 받은 날은 줄을 만들지 않음. 스크립트가 마지막으로 적은 때는 app_settings.ad_google_report_info
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { accountOf, rowsOf, sheetOf } from './rows.ts'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const secret = async (name: string) => { const { data } = await sb.rpc('gdrive_secret_get', { p_name: name }); return typeof data === 'string' && data ? data : null }
const setting = async (key: string) => (await sb.from('app_settings').select('value').eq('key', key).maybeSingle()).data?.value

async function readSheet(id: string): Promise<string> {
  const [client, sec, refresh] = await Promise.all([setting('google_oauth_client_id'), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (typeof client !== 'string' || !sec || !refresh) throw new Error('회사 구글 계정이 연결되지 않았습니다.')
  const t = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: client, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await t.json()
  if (!t.ok || !b.access_token) throw new Error(`구글 연결 만료 (${b.error ?? t.status})`)
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent('text/tab-separated-values')}`, { headers: { Authorization: `Bearer ${b.access_token}` } })
  if (!r.ok) throw new Error(`시트를 읽지 못했습니다 (${r.status})`)
  return await r.text()
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 만 받습니다.' }, 405)
  const want = await secret('GDRIVE_SYNC_KEY')
  if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
  const id = await setting('ad_google_report_sheet')
  if (typeof id !== 'string' || !/^[\w-]{20,}$/.test(id)) return json({ error: '시트가 정해지지 않았습니다.' }, 400)
  let tsv: string
  try { tsv = await readSheet(id) } catch (e) { console.error(e); return json({ error: e instanceof Error ? e.message : '시트를 읽지 못했습니다.' }, 502) }
  if (!tsv.trim()) return json({ ok: true, saved: 0, waiting: true })
  const sheet = sheetOf(tsv)
  if (!sheet) return json({ error: '시트의 꼴이 맞지 않습니다.' }, 400)
  if (!accountOf(sheet.account)) return json({ error: '아트리어 구글 광고 계정의 수치가 아닙니다.' }, 400)
  const { at } = sheet, today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  if ((await setting('ad_google_report_info') as { at?: string } | null)?.at === at) return json({ ok: true, saved: 0, same: true })
  const rows = rowsOf(sheet.days, today, at)
  if (!rows) return json({ error: '수치의 꼴이 맞지 않습니다.' }, 400)
  if (rows.length) {
    const { error } = await sb.from('ad_daily').upsert(rows, { onConflict: 'date,platform,campaign' })
    if (error) { console.error(error.message); return json({ error: '저장하지 못했습니다.' }, 500) }
  }
  const last = rows.reduce<string | null>((a, r) => (!a || r.date > a ? r.date : a), null)
  const { error } = await sb.from('app_settings').upsert({ key: 'ad_google_report_info', value: { at, rows: rows.length, last_day: last }, updated_at: new Date().toISOString() })
  if (error) console.error(error.message)
  return json({ ok: true, saved: rows.length })
})

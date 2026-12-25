// 구글 애즈 스크립트가 적은 시트를 회사 구글 계정으로 읽기 (ad-google-report · ad-autopilot 이 함께 씀 · 읽기만)
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3'

export async function readSheet(sb: SupabaseClient, id: string): Promise<string> {
  const secret = async (name: string) => { const { data } = await sb.rpc('gdrive_secret_get', { p_name: name }); return typeof data === 'string' && data ? data : null }
  const client = (await sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle()).data?.value
  const [sec, refresh] = await Promise.all([secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (typeof client !== 'string' || !sec || !refresh) throw new Error('회사 구글 계정이 연결되지 않았습니다.')
  const t = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: client, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await t.json()
  if (!t.ok || !b.access_token) throw new Error(`구글 연결 만료 (${b.error ?? t.status})`)
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent('text/tab-separated-values')}`, { headers: { Authorization: `Bearer ${b.access_token}` } })
  if (!r.ok) throw new Error(`시트를 읽지 못했습니다 (${r.status})`)
  return await r.text()
}

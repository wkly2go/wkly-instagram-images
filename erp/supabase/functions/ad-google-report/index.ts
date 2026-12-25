// 아트리어 구글 광고 계정의 하루 비용 · 성과 받기 (2026-12-25 · DB 20261225131600_ad_google_report)
//  구글 애즈 스크립트(src/lib/googleAdsReport.js)가 x-ad-key 열쇠로 부름 (verify_jwt false)
//  받아 적기만 한다 — 광고를 켜거나 끄는 답을 돌려주지 않고, 못 받은 날은 줄을 만들지 않음. 마지막으로 받은 때는 app_settings.ad_google_report_info
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { accountOf, rowsOf } from './rows.ts'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 만 받습니다.' }, 405)
  const { data: want } = await sb.rpc('ad_report_key_get')
  if (typeof want !== 'string' || !want || req.headers.get('x-ad-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
  const body = await req.json().catch(() => null) as { account?: unknown; days?: unknown } | null
  if (!accountOf(body?.account)) return json({ error: '아트리어 구글 광고 계정에 붙여 넣어 주세요.' }, 400)
  const at = new Date().toISOString(), today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const rows = rowsOf(body?.days, today, at)
  if (!rows) return json({ error: '수치의 꼴이 맞지 않습니다.' }, 400)
  if (rows.length) {
    const { error } = await sb.from('ad_daily').upsert(rows, { onConflict: 'date,platform,campaign' })
    if (error) { console.error(error.message); return json({ error: '저장하지 못했습니다.' }, 500) }
  }
  const last = rows.reduce<string | null>((a, r) => (!a || r.date > a ? r.date : a), null)
  const { error } = await sb.from('app_settings').upsert({ key: 'ad_google_report_info', value: { at, rows: rows.length, last_day: last }, updated_at: at })
  if (error) console.error(error.message)
  return json({ ok: true, saved: rows.length })
})

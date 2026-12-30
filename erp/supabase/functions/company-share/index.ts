// 회사 자료 공유 링크 열기 (2026-12-27 · DB 20261227010000_company_doc_shares · verify_jwt false — 받는 분은 로그인하지 않음)
//  POST {token} → 살아 있는 링크면 그 파일 하나의 이름 · 크기 · 1시간짜리 보기 주소와 내려받기 주소
//  효과 버전은 화면은 그대로, 내려받기는 짝 PDF (20261227050000_company_doc_pair)
//  없는 링크 · 만료 · 끈 링크 · 관리자 전용은 모두 같은 404. 토큰과 파일 주소를 기록에 남기지 않는다. 그 자료와 짝 PDF 말고 다른 파일을 여는 길을 더하지 말 것
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
// 효과 버전(.web.zip)은 넘길 때마다 그림을 받으니 미팅 동안 닫히지 않게 6시간
const ttl = (name: string) => (/\.web\.zip$/i.test(name) ? 21600 : 3600)

interface Opened { title: string; company: string; file_name: string; file_size: number; mime: string; file_path: string; expires_at: string; download_name?: string; download_path?: string }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const token = ((await req.json().catch(() => null)) as { token?: unknown } | null)?.token
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return json({ error: 'gone' }, 404)
  const { data, error } = await sb.rpc('company_doc_share_open', { p_token: token })
  if (error) return json({ error: 'busy' }, 500)
  const d = data as Opened | null
  if (!d || !d.file_path.startsWith('team/')) return json({ error: 'gone' }, 404)
  const [downPath, downName] = d.download_path?.startsWith('team/') && d.download_name ? [d.download_path, d.download_name] : [d.file_path, d.file_name]
  const bucket = sb.storage.from('company-files')
  const [view, down] = await Promise.all([bucket.createSignedUrl(d.file_path, ttl(d.file_name)), bucket.createSignedUrl(downPath, 3600, { download: downName })])
  if (view.error || down.error) return json({ error: 'busy' }, 500)
  return json({ title: d.title, company: d.company, file_name: d.file_name, file_size: Number(d.file_size), mime: d.mime, expires_at: d.expires_at, url: view.data.signedUrl, download_url: down.data.signedUrl, download_name: downName })
})

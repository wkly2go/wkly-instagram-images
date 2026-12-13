// 무료 입지 리포트 신청 접수 (thewklyn.com). 인트라넷 DB에만 저장. 외부 전송·메일 발송 없음.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const ORIGINS = ['https://www.thewklyn.com', 'https://thewklyn.com', 'https://wkly.imweb.me'];
function cors(o: string | null) {
  const ok = o && ORIGINS.includes(o) ? o : ORIGINS[0];
  return { 'Access-Control-Allow-Origin': ok, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Vary': 'Origin', 'content-type': 'application/json' };
}
const clip = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
Deno.serve(async (req) => {
  const h = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return new Response(JSON.stringify({ ok: false }), { status: 405, headers: h });
  const origin = req.headers.get('origin');
  if (!origin || !ORIGINS.includes(origin)) return new Response(JSON.stringify({ ok: false, error: 'origin' }), { status: 403, headers: h });
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return new Response(JSON.stringify({ ok: false, error: 'json' }), { status: 400, headers: h }); }
  if (clip(b.hp, 50)) return new Response(JSON.stringify({ ok: true }), { headers: h });
  const row = {
    company: clip(b.company, 80), name: clip(b.name, 40), phone: clip(b.phone, 30), email: clip(b.email, 120), region: clip(b.region, 80),
    address: clip(b.address, 160) || null, period: clip(b.period, 60) || null, size_py: clip(b.size_py, 20) || null, target: clip(b.target, 120) || null,
    consent: b.consent === true,
  };
  const miss: string[] = [];
  if (!row.company) miss.push('company'); if (!row.name) miss.push('name'); if (!row.region) miss.push('region');
  if (!/^[0-9+\-() ]{8,20}$/.test(row.phone)) miss.push('phone');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(row.email)) miss.push('email');
  if (!row.consent) miss.push('consent');
  if (miss.length) return new Response(JSON.stringify({ ok: false, error: 'invalid', fields: miss }), { status: 400, headers: h });
  const since = new Date(Date.now() - 3600e3).toISOString();
  const { count } = await sb.from('site_report_requests').select('id', { count: 'exact', head: true }).eq('email', row.email).gte('created_at', since);
  if ((count ?? 0) >= 3) return new Response(JSON.stringify({ ok: false, error: 'rate' }), { status: 429, headers: h });
  const { error } = await sb.from('site_report_requests').insert(row);
  if (error) return new Response(JSON.stringify({ ok: false, error: 'save' }), { status: 500, headers: h });
  return new Response(JSON.stringify({ ok: true }), { headers: h });
});

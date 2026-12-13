// Public read-only feed: congestion snapshot, weekend festivals, district visitor shares (public data only).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
Deno.serve(async (req) => {
  if (req.method !== 'GET') return new Response('method', { status: 405 });
  const { data, error } = await sb.from('congest_now').select('data, at').eq('id', 1).maybeSingle();
  const fe = await sb.rpc('festival_weekend');
  const vi = await sb.rpc('area_visitors');
  if (error || !data) return new Response(JSON.stringify({ ok: false }), { status: 503, headers: { 'content-type': 'application/json' } });
  return new Response(JSON.stringify({ ok: true, at: data.at, data: data.data, festivals: fe.error ? null : fe.data, visitors: vi.error ? null : vi.data }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
});

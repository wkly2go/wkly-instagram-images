import { createClient } from 'npm:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const token = req.headers.get('x-intake-token') ?? '';
  let body: any;
  try { body = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
  const rows = Array.isArray(body?.rows) ? body.rows : [{ table: body?.table, row: body?.row }];
  const out: any[] = [];
  for (const r of rows) {
    const { data, error } = await sb.rpc('web_intake', { p_token: token, p_table: r.table, p_row: r.row });
    if (error) {
      const status = /unauthorized/.test(error.message) ? 401 : 500;
      return new Response(JSON.stringify({ ok: false, error: error.message }), { status, headers: { 'Content-Type': 'application/json' } });
    }
    out.push(data);
  }
  return new Response(JSON.stringify({ ok: true, n: out.length }), { headers: { 'Content-Type': 'application/json' } });
});

// unused probe (2026-11-28) — kept only because functions cannot be deleted from here
Deno.serve(() => new Response('gone', { status: 410 }))

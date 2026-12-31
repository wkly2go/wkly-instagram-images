// 보정을 마친 팝업 아이템 묶음(사진과 글)을 제작소 팝업 아이템에 넣음 (2026-12-31 대표 '오늘 내일 팝업아이템 업데이트하는데 …')
//  - 넣기까지만 함. 홈페이지에 올리는 것은 검수자가 '확인하고 배포'를 누를 때만 — 여기에 검수 · 배포를 붙이지 말 것
//  - 인증: 짧게 쓰는 열쇠(app_settings 'popup_intake' = {hash, exp, popups}). 열쇠의 해시만 두고, 적어 둔 팝업에만 넣음
//  - sign {popup, photos: [번호]} → 보관함 올리기 주소 · save {popup, base, items} → 사진 줄과 글. 있는 글은 바꾸지 않음
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { isId, merge, readItems, type Doc } from './rules.ts'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const box = sb.storage.from('studio-photos')
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } })
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

async function allowed(key: string): Promise<string[] | null> {
  if (key.length < 32) return null
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map(b => b.toString(16).padStart(2, '0')).join('')
  const { data } = await sb.from('app_settings').select('value').eq('key', 'popup_intake').maybeSingle()
  const v = data?.value as { hash?: string; exp?: string; popups?: string[] } | undefined
  return v?.hash === hash && Date.parse(v.exp ?? '') > Date.now() ? v.popups ?? [] : null
}

async function sign(popup: string, photos: unknown): Promise<Response> {
  if (!Array.isArray(photos) || !photos.length || photos.length > 20 || !photos.every(isId)) return json({ error: '사진 번호를 확인해 주세요.' }, 400)
  const urls: Record<string, { work: string; orig: string }> = {}
  for (const id of photos) {
    const [work, orig] = await Promise.all([box.createSignedUploadUrl(`${popup}/${id}.jpg`), box.createSignedUploadUrl(`${popup}/${id}-orig.jpg`)])
    if (!work.data || !orig.data) return json({ error: '올리기 주소를 만들지 못했습니다.' }, 500)
    urls[id] = { work: work.data.signedUrl, orig: orig.data.signedUrl }
  }
  return json({ urls })
}

async function save(popup: string, b: Record<string, unknown>): Promise<Response> {
  const items = readItems(b.items), base = (b.base ?? {}) as Record<string, unknown>
  const { data: files, error: e0 } = await box.list(popup, { limit: 1000 })
  if (e0) throw new Error(e0.message)
  const have = new Set((files ?? []).map(f => f.name)), miss = items.filter(i => !have.has(`${i.photo}.jpg`) || !have.has(`${i.photo}-orig.jpg`))
  if (miss.length) return json({ error: `사진이 없습니다: ${miss.map(i => i.id).join(', ')}` }, 409)
  const { data: old, error: e1 } = await sb.from('popups').select('doc,revision,removed_at').eq('id', popup).maybeSingle()
  if (e1) throw new Error(e1.message)
  if (old?.removed_at) return json({ error: '지운 팝업입니다.' }, 409)
  const { doc, added } = merge(old?.doc as Doc ?? null, base, items)
  if (!doc.title) return json({ error: '팝업 이름이 없습니다.' }, 400)
  const row = { doc, starts: day(doc.start), ends: day(doc.end), updated_at: new Date().toISOString() }
  if (old && added.length) {
    const { data, error } = await sb.from('popups').update({ ...row, revision: old.revision + 1 }).eq('id', popup).eq('revision', old.revision).select('id')
    if (error) throw new Error(error.message)
    if (!data?.length) return json({ error: '그사이 다른 사람이 고쳤습니다. 다시 불러 주세요.' }, 409)
  } else if (!old) {
    const { error } = await sb.from('popups').insert({ id: popup, ...row, permit: '필요 없음', permit_note: '더위클리가 찍은 사진' })
    if (error) throw new Error(error.message)
  }
  // 글만 들어가고 멈췄던 묶음을 다시 보내도 사진 줄이 채워지게, 글에 적힌 사진은 모두 확인
  const used = new Set(doc.items!.map(i => (i as { photo?: string }).photo)), fresh = items.filter(i => used.has(i.photo))
  const { error } = await sb.from('popup_photos').upsert(fresh.map(i => ({ id: i.photo, popup_id: popup, name: `${i.id}.jpg`, path: `${popup}/${i.photo}.jpg`, mime: 'image/jpeg', orig_path: `${popup}/${i.photo}-orig.jpg` })), { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
  return json({ added, total: doc.items!.length })
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 만 됩니다.' }, 405)
  try {
    const popups = await allowed(req.headers.get('x-intake-key') ?? '')
    if (!popups) return json({ error: '열쇠를 확인해 주세요.' }, 401)
    const b = await req.json() as Record<string, unknown>
    if (!isId(b.popup) || !popups.includes(b.popup)) return json({ error: '넣을 수 없는 팝업입니다.' }, 403)
    return b.action === 'sign' ? await sign(b.popup, b.photos) : b.action === 'save' ? await save(b.popup, b) : json({ error: '할 일을 확인해 주세요.' }, 400)
  } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 400) }
})

// 네이버 검색광고의 검색어 살피기와 조정 (2026-12-28 · 대표 '이번달은 너가 직접 광고 운영해야해' · '광고 점수 모두 100을 만들어')
//  report: 묶음 · 검색어 · 소재 · 확장 소재의 지금 값, 오늘 수치, 검색량, 순위마다 예상 입찰가 (읽기만)
//  apply : 승인된 집행안이 살아 있을 때만, 그 집행안의 캠페인 안에서만 — 입찰가 · 검색어 더하기 · 검색어 끄기 · 확장 소재 더하기 · 묶음 입찰가 내리기 · 제외 검색어 더하기
//  terms : 하루치 실제 검색어(네이버 EXPKEYWORD 보고서) — 넣지 않은 비슷한 검색어에 묶음 입찰가로 얼마가 나갔는지 (읽기만)
//  하루 예산 · 총액 · 기간 · 켜기는 바꾸지 않음(그 일은 ad-autopilot 의 guard 가 맡음). 열쇠는 금고에서만 읽고 답과 기록에 넣지 않음
//  부르는 곳: private.naver_keywords_call(jsonb) · x-sync-key = GDRIVE_SYNC_KEY (verify_jwt false) · 결과는 표 private.naver_keyword_runs
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { changeProblems, volume, type Change, type Group } from './rules.ts'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
type Row = Record<string, unknown>
class Fail extends Error {}

async function client() {
  const { data } = await sb.rpc('ad_naver_keys_get'), k = data as { key?: string; secret?: string } | null
  const { data: s } = await sb.from('ad_autopilot_settings').select('naver_customer_id').eq('id', 1).single()
  if (!k?.key || !k.secret || !s?.naver_customer_id) throw new Fail('네이버 검색광고 연결이 없습니다.')
  const customer = String(s.naver_customer_id), secret = k.secret, apiKey = k.key
  const hmac = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const head = async (method: string, path: string) => {
    const ts = String(Date.now()), sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`${ts}.${method}.${path}`)))))
    return { 'X-Timestamp': ts, 'X-API-KEY': apiKey, 'X-Customer': customer, 'X-Signature': sig }
  }
  const text = async (url: string) => {
    const u = new URL(url)
    if (u.origin !== 'https://api.searchad.naver.com') throw new Fail('보고서 주소가 네이버가 아닙니다.')
    const r = await fetch(u, { headers: await head('GET', u.pathname) })
    if (!r.ok) throw new Fail(`네이버 ${r.status} ${u.pathname}`)
    return await r.text()
  }
  const call = async <T>(method: 'GET' | 'POST' | 'PUT', path: string, query: Record<string, string> = {}, body?: unknown): Promise<T> => {
    const qs = new URLSearchParams(query).toString()
    const r = await fetch(`https://api.searchad.naver.com${path}${qs ? `?${qs}` : ''}`, {
      method, headers: { ...await head(method, path), 'Content-Type': 'application/json; charset=UTF-8' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const j = await r.json().catch(() => null)
    if (!r.ok) throw new Fail(`네이버 ${r.status} ${path}: ${String((j as Row | null)?.title ?? (j as Row | null)?.message ?? '')}`.slice(0, 300))
    return j as T
  }
  return { call, text, customer: Number(customer) }
}

interface Ad { id: string; plan_id: string; status: string; spec: { groups: Group[]; daily: number }; ids: Record<string, string> }
async function planAd(): Promise<Ad> {
  const { data: plan, error } = await sb.rpc('ad_trial_plan')
  if (error || !plan) throw new Fail('살아 있는 집행안이 없습니다.')
  const { data } = await sb.from('ad_plan_ads').select('id,plan_id,status,spec,ids').eq('plan_id', (plan as Row).id).eq('platform', 'naver').eq('status', '켜짐').maybeSingle()
  if (!data) throw new Fail('집행 중인 네이버 광고가 없습니다.')
  return data as Ad
}

const pick = (r: Row, keys: string[]) => Object.fromEntries(keys.filter(k => r[k] !== undefined).map(k => [k, r[k]]))
const today = (back = 0) => new Date(Date.now() + 9 * 3600_000 - back * 86400_000).toISOString().slice(0, 10)

async function report(hints: string[], related: string | null) {
  const { call } = await client(), ad = await planAd()
  const soft = async <T>(f: () => Promise<T>) => { try { return await f() } catch (e) { return { error: e instanceof Error ? e.message : '실패' } } }
  const camp = pick(await call<Row>('GET', `/ncc/campaigns/${ad.ids.campaign}`), ['name', 'dailyBudget', 'userLock', 'status', 'statusReason'])
  const groups = []
  for (const [i, g] of ad.spec.groups.entries()) {
    const id = ad.ids[`group${i}`]
    const info = pick(await call<Row>('GET', `/ncc/adgroups/${id}`), ['bidAmt', 'userLock', 'status', 'statusReason'])
    const kw = await call<Row[]>('GET', '/ncc/keywords', { nccAdgroupId: id })
    const stats = (ids: string[], since: string, until: string) => soft(() => call<{ data?: Row[] }>('GET', '/stats', { ids: ids.join(','), fields: JSON.stringify(['impCnt', 'clkCnt', 'salesAmt', 'avgRnk']), timeRange: JSON.stringify({ since, until }) }))
    const ids = kw.map(k => String(k.nccKeywordId))
    const stat = await stats(ids, today(), today()), week = await stats(ids, today(7), today(1)), all = await stats([id], today(7), today(1))
    groups.push({
      group: i, name: g.name, ...info, week: 'data' in all ? all.data?.[0] ?? null : all,
      keywords: kw.map(k => ({ ...pick(k, ['keyword', 'bidAmt', 'useGroupBidAmt', 'userLock', 'status', 'statusReason', 'inspectStatus', 'nccQi']), today: 'data' in stat ? stat.data?.find(s => s.id === k.nccKeywordId) ?? null : stat, week: 'data' in week ? week.data?.find(s => s.id === k.nccKeywordId) ?? null : week })),
      ads: await soft(async () => (await call<Row[]>('GET', '/ncc/ads', { nccAdgroupId: id })).map(a => pick(a, ['ad', 'userLock', 'status', 'statusReason', 'inspectStatus']))),
      ext: await soft(async () => (await call<Row[]>('GET', '/ncc/ad-extensions', { ownerId: id })).map(a => pick(a, ['type', 'adExtension', 'status', 'statusReason', 'inspectStatus']))),
    })
  }
  const words = [...new Set([...ad.spec.groups.flatMap(g => g.keywords), ...hints])].slice(0, 100)
  const vol: Row = {}, near: Row = {}, re = related ? new RegExp(related) : null
  for (let i = 0; i < words.length; i += 5) {
    const part = words.slice(i, i + 5)
    const ask = () => soft(() => call<{ keywordList?: Row[] }>('GET', '/keywordstool', { hintKeywords: part.join(','), showDetail: '1' }))
    let r = await ask()
    // 검색량은 잇달아 물으면 429 — 쉬었다 다시
    for (let n = 1; 'error' in r && / 429 /.test(String(r.error)) && n < 4; n++) { await new Promise(f => setTimeout(f, 1500 * n)); r = await ask() }
    if ('error' in r) { vol[part.join(',')] = r; continue }
    for (const k of r.keywordList ?? []) {
      const w = String(k.relKeyword), v = { pc: volume(k.monthlyPcQcCnt), mo: volume(k.monthlyMobileQcCnt), comp: k.compIdx, depth: k.plAvgDepth }
      if (words.includes(w)) vol[w] = v
      else if (re?.test(w) && v.pc + v.mo >= 30) near[w] = v
    }
  }
  const bids: Row = {}
  for (const device of ['PC', 'MOBILE']) for (let i = 0; i < words.length; i += 30) {
    const part = words.slice(i, i + 30)
    const r = await soft(() => call<{ estimate?: { keyword?: string; key?: string; position?: number; bid?: number }[] }>('POST', '/estimate/average-position-bid/keyword', {}, { device, items: part.flatMap(key => [1, 3, 5].map(position => ({ key, position }))) }))
    if ('error' in r) { bids[`${device}${i}`] = r; continue }
    for (const e of r.estimate ?? []) { const w = String(e.keyword ?? e.key); bids[w] = { ...(bids[w] as Row ?? {}), [`${device}${e.position}`]: e.bid } }
  }
  return { campaign: camp, groups, volume: vol, related: near, bids }
}

async function terms(day: string) {
  if (!/^\d{8}$/.test(day)) throw new Fail('날짜는 20261229 꼴입니다.')
  const { call, text } = await client(), ad = await planAd()
  type Job = { reportJobId: number; status: string; downloadUrl?: string }
  let job = await call<Job>('POST', '/stat-reports', {}, { reportTp: 'EXPKEYWORD', statDt: day })
  for (let i = 0; i < 20 && /REGIST|RUNNING|WAITING/.test(job.status); i++) { await new Promise(f => setTimeout(f, 2000)); job = await call<Job>('GET', `/stat-reports/${job.reportJobId}`) }
  if (job.status !== 'BUILT' || !job.downloadUrl) throw new Fail(`보고서를 받지 못했습니다: ${job.status}`)
  const lines = (await text(job.downloadUrl)).split('\n').filter(Boolean).map(l => l.split('\t'))
  // 칸: 날짜 · 고객 · 캠페인 · 묶음 · 검색어 · 매체 · 기기 · (뜻 모름) · 노출 · 클릭 · 비용 (12/29 합계 1,805 · 8 이 매체 숫자와 같음)
  const names = new Map(ad.spec.groups.map((g, i) => [ad.ids[`group${i}`], g.name])), sum = new Map<string, { group: string; term: string; imp: number; clk: number; cost: number; media: string[] }>()
  for (const l of lines) {
    const group = names.get(l[3])
    if (!group) continue
    const k = `${group}|${l[4]}`, x = sum.get(k) ?? { group, term: l[4], imp: 0, clk: 0, cost: 0, media: [] }
    x.imp += Number(l[8]) || 0; x.clk += Number(l[9]) || 0; x.cost += Number(l[10]) || 0
    if (!x.media.includes(l[5])) x.media.push(l[5])
    sum.set(k, x)
  }
  const all = [...sum.values()].sort((a, b) => b.clk - a.clk || b.imp - a.imp)
  return { day, lines: lines.length, sample: lines.filter(l => Number(l[9])).slice(0, 2).map(l => l.slice(4)), total: { terms: all.length, imp: all.reduce((n, x) => n + x.imp, 0), clk: all.reduce((n, x) => n + x.clk, 0), cost: all.reduce((n, x) => n + x.cost, 0) }, terms: all.slice(0, 150) }
}

async function apply(c: Change) {
  const ad = await planAd(), bad = changeProblems(ad.spec.groups, c)
  if (bad.length) throw new Fail(bad.join(' / '))
  const { call, customer } = await client(), done: string[] = [], errors: string[] = []
  const list = new Map<number, Row[]>()
  const find = async (group: number, keyword: string) => {
    if (!list.has(group)) list.set(group, await call<Row[]>('GET', '/ncc/keywords', { nccAdgroupId: ad.ids[`group${group}`] }))
    const k = list.get(group)!.find(x => x.keyword === keyword)
    if (!k) throw new Fail(`네이버에 없는 검색어입니다: ${keyword}`)
    return k
  }
  const each = async (name: string, f: () => Promise<unknown>) => { try { await f(); done.push(name) } catch (e) { errors.push(`${name}: ${e instanceof Error ? e.message : '실패'}`) } }
  for (const x of c.add ?? []) await each(`더하기 ${x.keyword} ${x.bid}`, async () => {
    if (await find(x.group, x.keyword).then(() => true, () => false)) throw new Fail('네이버에 이미 있습니다.')
    const nccAdgroupId = ad.ids[`group${x.group}`]
    // 네이버는 검색어를 거절해도 200 을 주고 까닭을 줄마다 적음 — 번호가 없으면 들어가지 않은 것 (12/25 에 만든 네 묶음에 검색어가 없었음)
    const r = await call<Row[]>('POST', '/ncc/keywords', { nccAdgroupId }, [{ nccAdgroupId, keyword: x.keyword, bidAmt: x.bid, useGroupBidAmt: false }])
    if (!Array.isArray(r) || !r[0]?.nccKeywordId) throw new Fail(`들어가지 않았습니다 ${JSON.stringify(r).slice(0, 200)}`)
    if (!ad.spec.groups[x.group].keywords.includes(x.keyword)) ad.spec.groups[x.group].keywords.push(x.keyword)
    ad.spec.groups[x.group].bids = { ...ad.spec.groups[x.group].bids, [x.keyword]: x.bid }
  })
  for (const x of c.bids ?? []) await each(`입찰 ${x.keyword} ${x.bid}`, async () => {
    const k = await find(x.group, x.keyword)
    await call('PUT', `/ncc/keywords/${k.nccKeywordId}`, { fields: 'bidAmt' }, { nccKeywordId: k.nccKeywordId, nccAdgroupId: k.nccAdgroupId, bidAmt: x.bid, useGroupBidAmt: false })
    ad.spec.groups[x.group].bids = { ...ad.spec.groups[x.group].bids, [x.keyword]: x.bid }
  })
  for (const x of c.off ?? []) await each(`끄기 ${x.keyword}`, async () => {
    const k = await find(x.group, x.keyword)
    await call('PUT', `/ncc/keywords/${k.nccKeywordId}`, { fields: 'userLock' }, { nccKeywordId: k.nccKeywordId, nccAdgroupId: k.nccAdgroupId, userLock: true })
  })
  for (const x of c.ext ?? []) await each(`확장 ${x.group} ${x.type}`, async () => {
    const ownerId = ad.ids[`group${x.group}`], g = await call<Row>('GET', `/ncc/adgroups/${ownerId}`)
    await call('POST', '/ncc/ad-extensions', {}, { customerId: customer, type: x.type, ownerId, pcChannelId: g.pcChannelId, mobileChannelId: g.mobileChannelId, userLock: false, adExtension: x.body })
  })
  for (const x of c.groupBid ?? []) await each(`묶음 입찰 ${x.group} ${x.bid}`, async () => {
    const path = `/ncc/adgroups/${ad.ids[`group${x.group}`]}`, now = await call<Row>('GET', path)
    if (x.bid >= Number(now.bidAmt)) throw new Fail(`묶음 입찰가는 내리기만 합니다: 지금 ${now.bidAmt}`)
    await call('PUT', path, { fields: 'bidAmt' }, { nccAdgroupId: now.nccAdgroupId, bidAmt: x.bid })
    const after = await call<Row>('GET', path)
    if (after.bidAmt !== x.bid) throw new Fail(`다시 읽으니 ${after.bidAmt} 입니다.`)
  })
  for (const [g, words] of Map.groupBy(c.block ?? [], x => x.group)) await each(`제외 ${g} ${words.map(x => x.keyword).join(',')}`, async () => {
    const nccAdgroupId = ad.ids[`group${g}`], path = `/ncc/adgroups/${nccAdgroupId}/restricted-keywords`
    await call('POST', path, {}, words.map(x => ({ nccAdgroupId, keyword: x.keyword, type: 'KEYWORD_PLUS_RESTRICT' })))
    const now = (await call<Row[]>('GET', path, { type: 'KEYWORD_PLUS_RESTRICT' })).map(r => r.keyword), miss = words.filter(x => !now.includes(x.keyword))
    if (miss.length) throw new Fail(`들어가지 않았습니다: ${miss.map(x => x.keyword).join(',')}`)
  })
  if (c.add?.length || c.bids?.length) {
    const { error } = await sb.from('ad_plan_ads').update({ spec: ad.spec, updated_at: new Date().toISOString() }).eq('id', ad.id)
    if (error) errors.push(`집행안에 적지 못했습니다: ${error.message}`)
  }
  return { done, errors }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 만 받습니다.' }, 405)
  const { data: want } = await sb.rpc('gdrive_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
  if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
  const b = await req.json().catch(() => ({})) as Row
  let out: Row
  try {
    if (b.action === 'report') out = await report(Array.isArray(b.hints) ? b.hints.map(String) : [], typeof b.related === 'string' ? b.related : null)
    else if (b.action === 'terms') out = await terms(String(b.day ?? ''))
    else if (b.action === 'apply') out = await apply((b.change ?? {}) as Change)
    else throw new Fail('모르는 요청입니다.')
  } catch (e) {
    console.error(e)
    out = { error: e instanceof Fail ? e.message : '서버 오류가 났습니다.' }
  }
  const { error } = await sb.rpc('naver_keyword_run_put', { p_request: b, p_result: out })
  if (error) console.error(error)
  return json(out)
})

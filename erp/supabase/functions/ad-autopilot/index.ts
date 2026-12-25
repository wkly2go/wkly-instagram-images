// 광고 자동 운영 서버 함수 (2026-11-20 · DB 20261120210000_ad_autopilot)
//  - 예약(x-sync-key = 금고 GDRIVE_SYNC_KEY): tick — 메타 수치 받기 → 규칙 판단 → (자동 모드면) 실행 → 대표에게 정리 알림
//  - 관리자(로그인): run(지금 받기 · 판단 · 알림 없음) · decide(제안 승인 → 실행 / 거절) · check(열쇠 · 계정 확인만)
//  - 규칙은 rules.ts (AI 없음 · 시험 tests/ad-autopilot.test.ts). 메타 쓰기는 캠페인 · 소재 '멈춤'과 캠페인 '하루 예산 변경'뿐.
//  - 실행 직전에 메타의 지금 예산 · 상태를 다시 읽어 제안 때와 다르면 실행하지 않음(다른 사람이 바꾼 것을 덮지 않음).
//  - 4단계: 네이버 검색광고(naver.ts) — 같은 규칙 · 한도(두 매체 합계) · 모드 · 기록. 네이버 쓰기는 캠페인 멈춤(userLock) · 하루 예산뿐.
//  - 집행안(trial.ts · 2026-12-25): guard(한 시간마다) — 승인된 총액 · 하루 한도에 닿으면 모두 멈춤 · google — 구글 애즈 스크립트가 비용을 보내고 멈출지 물음(x-ad-key)
//  - 집행안의 광고(planAds.ts): prepare — 승인 전에 꺼 둔 채 만들기 · 승인되면 guard 가 켬
//  - 2단계: 소재(광고) 피로 멈춤(마지막 소재는 안 멈춤) · 실행 7일 뒤 효과 확인(effect) → 화면 '규칙 성적표'.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3'
import { canExecute, evaluate, fatigue, judge, KIND_LABEL, leadsOf, type AdDay, type AutopilotSettings, type InsightDay, type MetaAd, type MetaCampaign, type Proposal } from './rules.ts'
import { naverCampaign, naverClient, naverCounts, naverDaily, naverDays, NaverError } from './naver.ts'
import { buildMetaSpec, launchProblem, metaProblems, type CampaignDoc, type MetaIds } from './metaCreate.ts'
import { adCap, daysLeft, googleDays, idList, judgeTrial, mediaOf, narrowPlan, resumable, startedAt, trialLimits, type PlatformSpend, type TrialLimits, type TrialPlan, type TrialPlatform, type Verdict } from './trial.ts'
import { hourCodes, launchTime, metaPlanSpec, planAdProblems, planBudgetProblem, planLink, siteChannel, type MetaPlanSpec, type NaverChannel, type NaverPlanSpec, type PlanAdRow } from './planAds.ts'
import { adQuote, campaignDaily, contentAdProblem, contentAdSpec, fitBudget, liveDaily, monthProblem, nightProblem, shortcode, type AdMedia, type Quote, type ContentAd, type RawAdset, type RawBudget } from './contentAd.ts'

const URL_ = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const sb = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } })
const GRAPH = 'https://graph.facebook.com/v21.0'
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
class Fail extends Error { constructor(msg: string, public status = 400) { super(msg) } }

type Settings = AutopilotSettings & { meta_account_id: string | null; naver_customer_id: string | null }
type Platform = 'meta' | 'naver'
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
const addDays = (key: string, n: number) => { const d = new Date(`${key}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

async function settings(): Promise<Settings> {
  const { data, error } = await sb.from('ad_autopilot_settings').select('*').eq('id', 1).single()
  if (error || !data) throw new Fail('자동 운영 설정을 읽지 못했습니다.', 500)
  return data as Settings
}
async function token(): Promise<string> {
  const { data } = await sb.rpc('ad_meta_token_get')
  if (typeof data !== 'string' || !data) throw new Fail('메타 광고 열쇠가 아직 없습니다. 광고·콘텐츠 › 광고 운영팀 › 자동 운영에서 넣어 주세요.', 409)
  return data
}

async function naverKeys(): Promise<{ key: string; secret: string } | null> {
  const { data } = await sb.rpc('ad_naver_keys_get')
  const d = data as { key?: string | null; secret?: string | null } | null
  return d?.key && d?.secret ? { key: d.key, secret: d.secret } : null
}
async function naver(s: Settings) {
  const k = await naverKeys()
  if (!k || !s.naver_customer_id) throw new Fail('네이버 검색광고 열쇠 · 고객 번호가 아직 없습니다.', 409)
  return naverClient(k.key, k.secret, s.naver_customer_id)
}

/** 네이버 받기: 캠페인 · 지난 14일 일별 수치 · 이번 달 비용 → ad_naver_campaigns · ad_daily(Naver) */
async function syncNaver(s: Settings, today: string) {
  const nv = await naver(s)
  const raw = await nv.campaigns()
  const campaigns = (raw ?? []).map(naverCampaign)
  if (raw?.length) {
    const up = await sb.from('ad_naver_campaigns').upsert(raw.map(c => ({ id: c.nccCampaignId, name: c.name.slice(0, 300), status: c.status ?? '', user_lock: !!c.userLock, daily_budget: c.dailyBudget ? Math.round(c.dailyBudget) : null, use_daily_budget: !!c.useDailyBudget, campaign_type: c.campaignTp ?? null, synced_at: new Date().toISOString() })))
    if (up.error) throw new Fail(`네이버 캠페인 저장 실패: ${up.error.message}`, 500)
  }
  const ids = campaigns.map(c => c.id)
  const names = new Map(campaigns.map(c => [c.id, c.name]))
  const days = ids.length ? naverDays(await nv.stats(ids, addDays(today, -14), addDays(today, -1)), names) : []
  const rows = new Map<string, { date: string; platform: string; campaign: string; impressions: number; clicks: number; cost: number; conversions: number; note: string; updated_at: string }>()
  for (const d of days) {
    const k = `${d.date}|${d.campaign_name}`
    const x = rows.get(k) ?? { date: d.date, platform: 'Naver', campaign: d.campaign_name.slice(0, 300), impressions: 0, clicks: 0, cost: 0, conversions: 0, note: `naver:${d.campaign_id} · 자동 받기`, updated_at: new Date().toISOString() }
    x.impressions += d.impressions; x.clicks += d.clicks; x.cost += d.spend; x.conversions += d.leads
    rows.set(k, x)
  }
  if (rows.size) {
    const up = await sb.from('ad_daily').upsert([...rows.values()], { onConflict: 'date,platform,campaign' })
    if (up.error) throw new Fail(`네이버 수치 저장 실패: ${up.error.message}`, 500)
  }
  const mtd = ids.length ? await nv.spend(ids, `${today.slice(0, 8)}01`, today) : 0
  return { campaigns, days, mtd, saved: rows.size }
}

/** 메타 그래프 API (읽기 GET · 쓰기 POST) — 오류는 메타가 준 문장 그대로 */
async function meta<T>(tk: string, path: string, params: Record<string, string> = {}, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  const qs = new URLSearchParams(params)
  const url = path.startsWith('http') ? path : `${GRAPH}/${path}`
  const r = method === 'GET'
    ? await fetch(`${url}${url.includes('?') ? '&' : '?'}${qs}`, { headers: { Authorization: `Bearer ${tk}` } })
    : await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: qs })
  const j = await r.json().catch(() => ({})) as { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string } }
  if (!r.ok || j.error) {
    const m = j.error?.message ?? `HTTP ${r.status}`
    if (j.error?.code === 190) throw new Fail(`메타 열쇠가 만료됐거나 맞지 않습니다: ${m}`, 401)
    if (j.error?.code === 17 || j.error?.code === 4 || r.status === 429) throw new Fail(`메타 요청 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요: ${m}`, 429)
    throw new Fail(`메타 응답 오류: ${[m, j.error?.error_user_msg, [j.error?.code, j.error?.error_subcode].filter(Boolean).join('/')].filter(Boolean).join(' · ')}`, 502)
  }
  return j as T
}
/** 쪽 넘김을 따라 모두 받기 (최대 10쪽) */
async function metaAll<T>(tk: string, path: string, params: Record<string, string>): Promise<T[]> {
  const out: T[] = []
  let page = await meta<{ data?: T[]; paging?: { next?: string } }>(tk, path, params)
  for (let i = 0; i < 10; i++) {
    out.push(...(page.data ?? []))
    if (!page.paging?.next) break
    page = await meta(tk, page.paging.next)
  }
  return out
}

interface RawCampaign { id: string; name: string; status: string; effective_status?: string; objective?: string; daily_budget?: string; lifetime_budget?: string }
const BUDGET = 'id,status,daily_budget,lifetime_budget,budget_remaining'
const liveCampaigns = (tk: string, acct: string) => metaAll<RawBudget & { id: string }>(tk, `act_${acct}/campaigns`, { fields: `${BUDGET},stop_time`, effective_status: '["ACTIVE"]', limit: '200' })
const liveAdsets = (tk: string, acct: string) => metaAll<RawAdset>(tk, `act_${acct}/adsets`, { fields: `${BUDGET},campaign_id,start_time,end_time`, limit: '300' })
const monthSpend = async (tk: string, acct: string) => Math.round(Number((await meta<{ data?: { spend?: string }[] }>(tk, `act_${acct}/insights`, { fields: 'spend', date_preset: 'this_month' })).data?.[0]?.spend ?? 0))
interface RawInsight { date_start: string; campaign_id: string; campaign_name: string; impressions?: string; clicks?: string; spend?: string; actions?: { action_type?: string; value?: string }[] }
interface RawAd { id: string; name: string; campaign_id: string; status: string; effective_status?: string; creative?: { thumbnail_url?: string } }
interface RawAdInsight { date_start: string; ad_id: string; impressions?: string; clicks?: string; spend?: string; frequency?: string; actions?: { action_type?: string; value?: string }[] }
const intOrNull = (v: string | undefined) => (v == null || v === '' ? null : Math.round(Number(v)))

/** 받기: 캠페인 목록 · 지난 14일 일별 수치(어제까지) · 이번 달 광고비 → ad_meta_campaigns · ad_daily(Meta) */
async function sync(tk: string, acct: string, today: string) {
  const raw = await metaAll<RawCampaign>(tk, `act_${acct}/campaigns`, { fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget', limit: '200' })
  // 예산이 광고 세트에 있는 캠페인도 하루 합계에 넣음 (증액 한도 계산이 실제보다 작게 나오지 않게)
  const sets = raw.some(c => c.status === 'ACTIVE' && !c.daily_budget) ? await liveAdsets(tk, acct) : []
  const campaigns: MetaCampaign[] = raw.map(c => ({ id: c.id, name: c.name, status: c.status, daily_budget: intOrNull(c.daily_budget), other_daily: c.status === 'ACTIVE' && !c.daily_budget ? campaignDaily(c, sets.filter(x => x.campaign_id === c.id)) : null }))
  if (raw.length) {
    const up = await sb.from('ad_meta_campaigns').upsert(raw.map(c => ({ id: c.id, name: c.name.slice(0, 300), status: c.status, effective_status: c.effective_status ?? null, objective: c.objective ?? null, daily_budget: intOrNull(c.daily_budget), lifetime_budget: intOrNull(c.lifetime_budget), synced_at: new Date().toISOString() })))
    if (up.error) throw new Fail(`캠페인 저장 실패: ${up.error.message}`, 500)
  }
  const since = addDays(today, -14), until = addDays(today, -1)
  const ins = await metaAll<RawInsight>(tk, `act_${acct}/insights`, {
    level: 'campaign', time_increment: '1', limit: '500',
    time_range: JSON.stringify({ since, until }),
    fields: 'campaign_id,campaign_name,impressions,clicks,spend,actions',
  })
  const days: InsightDay[] = ins.map(r => ({
    date: r.date_start, campaign_id: r.campaign_id, campaign_name: r.campaign_name,
    impressions: Number(r.impressions ?? 0), clicks: Number(r.clicks ?? 0), spend: Math.round(Number(r.spend ?? 0)), leads: leadsOf(r.actions),
  }))
  // ad_daily 는 (날짜 · 매체 · 캠페인 이름) 이 열쇠 — 같은 이름 캠페인이 둘이면 합침
  const rows = new Map<string, { date: string; platform: string; campaign: string; impressions: number; clicks: number; cost: number; conversions: number; note: string; updated_at: string }>()
  for (const d of days) {
    const k = `${d.date}|${d.campaign_name}`
    const x = rows.get(k) ?? { date: d.date, platform: 'Meta', campaign: d.campaign_name.slice(0, 300), impressions: 0, clicks: 0, cost: 0, conversions: 0, note: `meta:${d.campaign_id} · 자동 받기`, updated_at: new Date().toISOString() }
    x.impressions += d.impressions; x.clicks += d.clicks; x.cost += d.spend; x.conversions += d.leads
    rows.set(k, x)
  }
  if (rows.size) {
    const up = await sb.from('ad_daily').upsert([...rows.values()], { onConflict: 'date,platform,campaign' })
    if (up.error) throw new Fail(`수치 저장 실패: ${up.error.message}`, 500)
  }
  // 이번 달 쓴 돈 (오늘 포함 · 메타 기준)
  const mtd = await monthSpend(tk, acct)
  // 소재(광고) 목록 · 일별 수치 · 지난 7일 빈도 (소재 피로 판단용 · 실패해도 캠페인 판단은 이어감)
  let ads: MetaAd[] = [], adDays: AdDay[] = [], freq: Record<string, number> = {}, adError: string | null = null
  try {
    const rawAds = await metaAll<RawAd>(tk, `act_${acct}/ads`, { fields: 'id,name,campaign_id,status,effective_status,creative{thumbnail_url}', limit: '300' })
    ads = rawAds.map(a => ({ id: a.id, name: a.name, campaign_id: a.campaign_id, status: a.status }))
    if (rawAds.length) await sb.from('ad_meta_ads').upsert(rawAds.map(a => ({ id: a.id, campaign_id: a.campaign_id, name: a.name.slice(0, 300), status: a.status, effective_status: a.effective_status ?? null, thumbnail_url: a.creative?.thumbnail_url ?? null, synced_at: new Date().toISOString() })))
    const adIns = await metaAll<RawAdInsight>(tk, `act_${acct}/insights`, { level: 'ad', time_increment: '1', limit: '500', time_range: JSON.stringify({ since, until }), fields: 'ad_id,impressions,clicks,spend,actions' })
    adDays = adIns.map(r => ({ date: r.date_start, ad_id: r.ad_id, impressions: Number(r.impressions ?? 0), clicks: Number(r.clicks ?? 0), spend: Math.round(Number(r.spend ?? 0)), leads: leadsOf(r.actions) }))
    const week = await metaAll<RawAdInsight>(tk, `act_${acct}/insights`, { level: 'ad', limit: '500', time_range: JSON.stringify({ since: addDays(today, -7), until }), fields: 'ad_id,frequency' })
    for (const r of week) if (r.frequency) freq[r.ad_id] = Number(r.frequency)
  } catch (e) { adError = e instanceof Error ? e.message.slice(0, 200) : '소재 수치 실패' }
  return { campaigns, days, mtd, saved: rows.size, ads, adDays, freq, adError }
}

/** 한 건 실행: 메타의 지금 값을 다시 읽어 제안 때와 같을 때만 */
async function execute(tk: string, a: { id: string; campaign_id: string; kind: string; from_budget: number | null; to_budget: number | null; ad_id?: string | null }): Promise<{ ok: boolean; result: string }> {
  if (a.ad_id) {
    // 소재 멈춤: 그 소재가 켜져 있고, 같은 캠페인에 켜진 소재가 하나 더 있을 때만 (마지막 소재는 멈추지 않음)
    const ad = await meta<{ status?: string }>(tk, a.ad_id, { fields: 'status' })
    if (ad.status !== 'ACTIVE') return { ok: false, result: `소재가 이미 '${ad.status}' 상태라 실행하지 않았습니다.` }
    const sib = await metaAll<{ id: string; status: string }>(tk, `${a.campaign_id}/ads`, { fields: 'id,status', limit: '200' })
    if (sib.filter(x => x.status === 'ACTIVE' && x.id !== a.ad_id).length < 1) return { ok: false, result: '캠페인에 켜진 소재가 이것 하나뿐이라 멈추지 않았습니다. 새 소재를 먼저 넣어 주세요.' }
    await meta(tk, a.ad_id, { status: 'PAUSED' }, 'POST')
    return { ok: true, result: '메타에서 이 소재를 멈췄습니다. 캠페인의 다른 소재는 그대로 돕니다.' }
  }
  const now = await meta<{ status?: string; daily_budget?: string }>(tk, a.campaign_id, { fields: 'status,daily_budget' })
  if (now.status !== 'ACTIVE') return { ok: false, result: `캠페인이 이미 '${now.status}' 상태라 실행하지 않았습니다.` }
  if (a.kind === 'pause') {
    await meta(tk, a.campaign_id, { status: 'PAUSED' }, 'POST')
    return { ok: true, result: '메타에서 캠페인을 멈췄습니다.' }
  }
  const cur = intOrNull(now.daily_budget)
  if (cur == null || cur !== a.from_budget) return { ok: false, result: `제안 뒤 하루 예산이 바뀌어(${cur ?? '없음'}) 실행하지 않았습니다. 내일 다시 판단합니다.` }
  if (!a.to_budget || a.to_budget <= 0) return { ok: false, result: '바꿀 예산이 없습니다.' }
  await meta(tk, a.campaign_id, { daily_budget: String(a.to_budget) }, 'POST')
  return { ok: true, result: `메타에서 하루 예산을 ${a.from_budget!.toLocaleString('ko-KR')}원 → ${a.to_budget.toLocaleString('ko-KR')}원으로 바꿨습니다.` }
}

/** 네이버 한 건 실행: 지금 상태 · 예산을 다시 읽어 제안 때와 같을 때만 */
async function executeNaver(s: Settings, a: { campaign_id: string; kind: string; from_budget: number | null; to_budget: number | null }): Promise<{ ok: boolean; result: string }> {
  const nv = await naver(s)
  const now = naverCampaign(await nv.campaign(a.campaign_id))
  if (now.status !== 'ACTIVE') return { ok: false, result: '네이버 캠페인이 이미 꺼져 있어 실행하지 않았습니다.' }
  if (a.kind === 'pause') { await nv.pause(a.campaign_id); return { ok: true, result: '네이버에서 캠페인을 멈췄습니다 (사용자 OFF).' } }
  if (now.daily_budget == null || now.daily_budget !== a.from_budget) return { ok: false, result: `제안 뒤 하루 예산이 바뀌어(${now.daily_budget ?? '없음'}) 실행하지 않았습니다. 내일 다시 판단합니다.` }
  if (!a.to_budget || a.to_budget <= 0) return { ok: false, result: '바꿀 예산이 없습니다.' }
  await nv.setBudget(a.campaign_id, a.to_budget)
  return { ok: true, result: `네이버에서 하루 예산을 ${a.from_budget!.toLocaleString('ko-KR')}원 → ${a.to_budget.toLocaleString('ko-KR')}원으로 바꿨습니다.` }
}
async function executeAny(s: Settings, a: { id: string; platform?: string | null; campaign_id: string; kind: string; from_budget: number | null; to_budget: number | null; ad_id?: string | null }) {
  return a.platform === 'naver' ? executeNaver(s, a) : execute(await token(), a)
}

async function record(status: string, a: { id: string }, r: { ok: boolean; result: string }, by: string | null) {
  await sb.from('ad_autopilot_actions').update({
    status: r.ok ? '실행' : status, result: r.result.slice(0, 500), executed_at: r.ok ? new Date().toISOString() : null,
    decided_by: by, decided_at: by ? new Date().toISOString() : null,
  }).eq('id', a.id)
}

// ── 승인된 집행안의 한도 지키기 (2026-12-25 · trial.ts · 표 ad_trial_state · ad_trial_paused) ──
type Seen = Partial<Record<TrialPlatform, PlatformSpend>>
interface TrialState { plan_id: string | null; running: boolean; started_at: string | null; google_done: boolean; chatgpt: number | null; seen: Seen; verdict: Verdict | null }
async function trialState(): Promise<TrialState> {
  const { data, error } = await sb.from('ad_trial_state').select('*').eq('id', 1).single()
  if (error || !data) throw new Fail('집행 상태를 읽지 못했습니다.', 500)
  return data as TrialState
}
const saveTrial = async (v: Record<string, unknown>) => {
  const { error } = await sb.from('ad_trial_state').update(v).eq('id', 1)
  if (error) throw new Fail(`집행 상태를 저장하지 못했습니다: ${error.message}`, 500)
}
/** 나중에 더 작게 승인한 범위(app_settings 'ad_trial_limits')로 좁힘 — 못 읽으면 넓은 채로 쓰지 않고 멈춤 */
async function narrowed(p: TrialPlan): Promise<TrialPlan> {
  const { data, error } = await sb.from('app_settings').select('value').eq('key', 'ad_trial_limits').maybeSingle()
  if (error) throw new Fail(`집행 범위를 읽지 못했습니다: ${error.message}`, 500)
  return narrowPlan(p, data?.value as TrialLimits | undefined)
}
/** 지금 유효한 집행안. 못 읽으면 오류 — '없음'으로 보면 광고를 모두 끝내 버림 */
async function trialPlan(): Promise<TrialPlan | null> {
  const { data, error } = await sb.rpc('ad_trial_plan')
  if (error) throw new Fail(`집행안을 읽지 못했습니다: ${error.message}`, 500)
  if (!data) return null
  const plan = await narrowed(data as TrialPlan)
  return kstToday() > plan.end_on ? null : { ...plan, chatgpt: (await trialState()).chatgpt }
}
async function trialStart(plan: TrialPlan): Promise<TrialState> {
  const st = await trialState()
  if (st.running && st.plan_id === plan.id) return st
  const fresh = st.plan_id === plan.id ? {} : { seen: {}, verdict: null, started_at: new Date().toISOString() }
  await saveTrial({ plan_id: plan.id, running: true, google_done: false, ...fresh })
  return trialState()
}
const forget = async (platform: TrialPlatform, ids: string[]) => { if (ids.length) await sb.from('ad_trial_paused').delete().eq('platform', platform).in('campaign_id', ids) }
/** 멈춘 것을 기록: 다시 켤 수 있는 이유일 때만 ad_trial_paused 에 남김 */
async function notePaused(platform: TrialPlatform, list: { id: string; name: string }[], reason: string, note: string) {
  if (!list.length) return
  const day = kstToday()
  if (reason === '하루' || reason === '누락' || reason === '휴일') await sb.from('ad_trial_paused').upsert(list.map(c => ({ platform, campaign_id: c.id, reason: reason === '휴일' ? '하루' : reason, day })))
  await sb.from('ad_autopilot_actions').upsert(list.map(c => ({ day, platform, campaign_id: c.id, campaign_name: c.name.slice(0, 300), kind: 'pause', reason: note, status: '실행', auto: true, executed_at: new Date().toISOString(), result: '집행안 한도에 따라 멈췄습니다.' })), { onConflict: 'day,campaign_id', ignoreDuplicates: true })
}
/** 메타 · 네이버의 켜진 캠페인을 모두 멈춤. 하나가 실패해도 나머지는 이어 가고 실패를 돌려줌 */
async function pauseAll(s: Settings, on: { meta: boolean; naver: boolean }, reason: string, note: string): Promise<string[]> {
  const errors: string[] = []
  const each = async (platform: 'meta' | 'naver', list: () => Promise<{ id: string; name: string }[]>, pause: (id: string) => Promise<unknown>) => {
    try {
      const done: { id: string; name: string }[] = []
      for (const c of await list()) try { await pause(c.id); done.push(c) } catch (e) { errors.push(`${c.name}: ${e instanceof Error ? e.message : '실패'}`) }
      await notePaused(platform, done, reason, note)
    } catch (e) { errors.push(`${platform === 'meta' ? '메타' : '네이버'}: ${e instanceof Error ? e.message : '실패'}`) }
  }
  if (on.meta) {
    const tk = await token()
    await each('meta', async () => (await metaAll<RawCampaign>(tk, `act_${s.meta_account_id}/campaigns`, { fields: 'id,name,status', limit: '200' })).filter(c => c.status === 'ACTIVE'), id => meta(tk, id, { status: 'PAUSED' }, 'POST'))
  }
  if (on.naver) {
    const nv = await naver(s)
    await each('naver', async () => ((await nv.campaigns()) ?? []).filter(naverCounts).map(c => ({ id: c.nccCampaignId, name: c.name })), id => nv.pause(id))
  }
  return errors
}
const inUse = (plan: TrialPlan, on: { meta: boolean; naver: boolean }, seen: Seen): TrialPlatform[] => [
  ...(on.meta || mediaOf(plan, 'meta') ? ['meta' as const] : []), ...(on.naver || mediaOf(plan, 'naver') ? ['naver' as const] : []), ...(mediaOf(plan, 'google') || seen.google ? ['google' as const] : [])]
const connected = async (s: Settings) => ({ meta: !!s.meta_account_id && !!(await sb.rpc('ad_meta_token_get')).data, naver: !!s.naver_customer_id && !!(await naverKeys()) })

/** 한 시간마다: 기간 안에서 쓴 돈을 다시 세고, 한도에 닿으면 멈추고, 하루 한도로 멈춘 것은 다음 날 아침 다시 켬 */
async function guard(): Promise<{ skipped?: string; verdict?: Verdict; seen?: Seen; errors?: string[] }> {
  const plan = await trialPlan()
  const s = await settings(), on = await connected(s)
  if (!plan) {
    const st = await trialState()
    if (!st.running) return { skipped: '승인된 집행안이 없습니다.' }
    // 기간이 끝났거나 사람이 멈춤 → 모두 끄고 끝냄. 못 끈 것이 있으면 다음 시간에 다시
    const errors = await pauseAll(s, on, '멈춤', '집행안의 기간이 끝났거나 멈춰서 껐습니다.')
    if (errors.length) { await notifyCeo('[광고 집행] 끄지 못한 광고가 있습니다', `한 시간 뒤 다시 끕니다. 바로 끄려면 광고 관리자에서 멈춰 주세요.\n\n${errors.join('\n')}`); return { errors } }
    await sb.from('ad_trial_paused').delete().in('platform', ['meta', 'naver'])
    await saveTrial({ running: false, checked_at: new Date().toISOString() })
    await notifyCeo('[광고 집행] 집행을 끝냈습니다', '메타와 네이버 광고를 모두 껐습니다. 구글 광고는 한 시간 안에 스크립트가 끕니다.')
    return { skipped: '집행안이 끝나 모두 멈췄습니다.' }
  }
  const before = await trialStart(plan), today = kstToday(), now = new Date().toISOString(), since = plan.start_on < today ? plan.start_on : today
  const mine: Seen = {}, errors: string[] = []
  if (on.meta) try {
    const rows = await metaAll<{ date_start: string; spend?: string }>(await token(), `act_${s.meta_account_id}/insights`, { fields: 'spend', time_increment: '1', limit: '200', time_range: JSON.stringify({ since, until: today }) })
    mine.meta = { spent: Math.round(rows.reduce((n, r) => n + Number(r.spend ?? 0), 0)), today: Math.round(Number(rows.find(r => r.date_start === today)?.spend ?? 0)), ok_at: now }
  } catch (e) { errors.push(`메타: ${e instanceof Error ? e.message : '실패'}`) }
  if (on.naver) try {
    const nv = await naver(s), ids = ((await nv.campaigns()) ?? []).map(c => c.nccCampaignId)
    mine.naver = { spent: ids.length ? await nv.spend(ids, since, today) : 0, today: ids.length ? await nv.spend(ids, today, today) : 0, ok_at: now }
  } catch (e) { errors.push(`네이버: ${e instanceof Error ? e.message : '실패'}`) }
  // 그사이 구글 스크립트가 적은 값을 덮지 않게 다시 읽고 내 것만 바꿈
  const seen: Seen = { ...(await trialState()).seen, ...mine }
  const verdict = judgeTrial(plan, seen, inUse(plan, on, seen), startedAt(plan, before.started_at ?? now), new Date())
  await saveTrial({ seen, verdict, checked_at: now })
  if (verdict.stop) {
    if (verdict.reason === '총액') await sb.from('ad_trial_paused').delete().in('platform', ['meta', 'naver'])
    errors.push(...await pauseAll(s, on, verdict.reason!, verdict.note))
  } else if (verdict.resume) {
    const { data } = await sb.from('ad_trial_paused').select('platform,campaign_id,reason,day').in('platform', ['meta', 'naver'])
    for (const r of (data ?? []).filter(r => resumable(r.reason, r.day, today))) try {
      if (r.platform === 'meta') await meta(await token(), r.campaign_id, { status: 'ACTIVE' }, 'POST')
      else await (await naver(s)).resume(r.campaign_id)
      await forget(r.platform as TrialPlatform, [r.campaign_id])
    } catch (e) { errors.push(`다시 켜기 ${r.campaign_id}: ${e instanceof Error ? e.message : '실패'}`) }
  }
  if (!verdict.stop && today >= plan.start_on && launchTime(new Date())) errors.push(...await launchPlanAds(plan, s, today))
  if (verdict.reason && verdict.reason !== before.verdict?.reason) await notifyCeo(verdict.reason === '총액' ? '[광고 집행] 총액에 닿아 모두 멈췄습니다' : verdict.reason === '하루' ? '[광고 집행] 오늘 한도에 닿아 멈췄습니다' : verdict.reason === '휴일' ? '[광고 집행] 오늘은 광고를 쉽니다' : '[광고 집행] 광고비 숫자가 안 들어와 멈췄습니다', [verdict.note, ...errors].join('\n'))
  return { verdict, seen, errors }
}

// ── 집행안의 광고 (2026-12-25 · planAds.ts · 표 ad_plan_ads): 승인 전에는 꺼 둔 채 만들기만, 켜기는 승인된 집행안이 살아 있을 때 guard 에서만 ──
const planRows = async (plan: string) => {
  const { data, error } = await sb.from('ad_plan_ads').select('id,plan_id,platform,spec,status,ids').eq('plan_id', plan).order('created_at')
  if (error) throw new Fail(`집행안의 광고를 읽지 못했습니다: ${error.message}`, 500)
  return (data ?? []) as PlanAdRow[]
}
const savePlanAd = async (id: string, v: Record<string, unknown>) => {
  const { error } = await sb.from('ad_plan_ads').update({ ...v, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Fail(`집행안의 광고를 저장하지 못했습니다: ${error.message}`, 500)
}
/** 꺼 둔 채 만들기. 만든 번호를 한 단계마다 적어, 중간에 실패하면 그다음부터 이어 만듦(두 번 만들지 않게) */
async function preparePlanAds(): Promise<{ made: string[]; errors: string[]; channels?: unknown; naver_hours?: unknown; meta_access?: unknown }> {
  const { data: p, error } = await sb.from('ad_plans').select('id,total,start_on,end_on,media').in('status', ['승인 대기', '승인']).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Fail(`집행안을 읽지 못했습니다: ${error.message}`, 500)
  if (!p) throw new Fail('올린 집행안이 없습니다.', 409)
  const plan = await narrowed(p as TrialPlan), all = await planRows(plan.id), s = await settings() as Settings & { meta_page_id: string | null; meta_ig_user_id: string | null }
  const made: string[] = [], errors: string[] = []
  let channels: unknown, naver_hours: unknown
  if (s.naver_customer_id && await naverKeys()) try { channels = await (await naver(s)).channels() } catch (e) { errors.push(`네이버 사이트 목록: ${e instanceof Error ? e.message : '실패'}`) }
  for (const r of all.filter(x => x.status === '대기' || x.status === '실패')) {
    const ids = { ...r.ids }, step = async (k: string, v: string) => { ids[k] = v; await savePlanAd(r.id, { ids }) }
    try {
      const bad = [...planAdProblems(r.platform, r.spec), planBudgetProblem(plan, r.platform, all, kstToday())].filter(Boolean)
      if (bad.length) throw new Fail(bad.join(' / '), 409)
      if (r.platform === 'meta') {
        if (!s.meta_account_id || !s.meta_page_id) throw new Fail('메타 광고 계정과 페이지 번호가 없습니다.', 409)
        const tk = await token(), acct = `act_${s.meta_account_id}`, m = metaPlanSpec(r.spec as MetaPlanSpec, plan, { pageId: s.meta_page_id, igUserId: s.meta_ig_user_id })
        if (!ids.campaign) await step('campaign', (await meta<{ id: string }>(tk, `${acct}/campaigns`, m.campaign, 'POST')).id)
        if (!ids.adset) await step('adset', (await meta<{ id: string }>(tk, `${acct}/adsets`, { ...m.adset, campaign_id: ids.campaign }, 'POST')).id)
        for (const [i, a] of m.ads.entries()) {
          if (ids[`ad${i}`]) continue
          if (!ids[`image${i}`]) {
            const img = await fetch(a.image)
            if (!img.ok) throw new Fail(`소재 그림을 받지 못했습니다: ${a.name}`, 502)
            await step(`image${i}`, await imageBytes(tk, acct, new Uint8Array(await img.arrayBuffer()), a.name))
          }
          if (!ids[`creative${i}`]) await step(`creative${i}`, (await meta<{ id: string }>(tk, `${acct}/adcreatives`, a.creative(ids[`image${i}`]), 'POST')).id)
          await step(`ad${i}`, (await meta<{ id: string }>(tk, `${acct}/ads`, { name: a.name, adset_id: ids.adset, creative: JSON.stringify({ creative_id: ids[`creative${i}`] }), status: 'ACTIVE' }, 'POST')).id)
        }
      } else {
        const n = r.spec as NaverPlanSpec, nv = await naver(s), ch = siteChannel((channels ?? []) as NaverChannel[], n.site)
        if (!ch) throw new Fail(`네이버 검색광고에 ${n.site} 사이트가 등록되어 있지 않습니다.`, 409)
        if (!ids.campaign) await step('campaign', (await nv.addCampaign({ name: n.name, useDailyBudget: true, dailyBudget: n.daily })).nccCampaignId)
        else if (ids.daily !== String(n.daily)) await nv.setBudget(ids.campaign, n.daily)
        await step('daily', String(n.daily))
        let codes: string[] | undefined
        for (const [i, g] of n.groups.entries()) {
          if (!ids[`group${i}`]) {
            const made = await nv.addGroup({ nccCampaignId: ids.campaign, adgroupType: 'WEB_SITE', name: g.name, pcChannelId: ch.nccBusinessChannelId, mobileChannelId: ch.nccBusinessChannelId, bidAmt: n.bid, useDailyBudget: false, dailyBudget: 0, useKeywordPlus: false, useCntsNetworkBidAmt: true, contentsNetworkBidAmt: 70 })
            await step(`group${i}`, made.nccAdgroupId)
          }
          if (!ids[`media${i}`]) { await nv.searchOnly(ids[`group${i}`]); await step(`media${i}`, 'naver') }
          if (!ids[`keywords${i}`]) { await nv.addKeywords(ids[`group${i}`], g.keywords); await step(`keywords${i}`, String(g.keywords.length)) }
          for (const [j, a] of g.ads.entries()) if (!ids[`ad${i}_${j}`]) {
            const link = planLink(g.landing ?? n.landing, 'naver', n.name, `${g.name}-${j + 1}`)
            await step(`ad${i}_${j}`, (await nv.addAd(ids[`group${i}`], { headline: a.headline, description: a.description, pc: { final: link }, mobile: { final: link } })).nccAdId)
          }
          if (n.hours && ids[`hours${i}`] !== JSON.stringify(n.hours)) { codes ??= hourCodes(await nv.hourCodes(), n.hours); await nv.setHours(ids[`group${i}`], codes); await step(`hours${i}`, JSON.stringify(n.hours)) }
        }
        // 새 소재를 다 만든 뒤에 예전 소재를 끔 — 중간에 실패해도 소재가 없는 묶음이 생기지 않게
        for (const id of n.off_ads ?? []) if (!ids[`off_${id}`]) { await nv.pauseAd(id); await step(`off_${id}`, '끔') }
        naver_hours = await nv.schedule(ids.group0).then(l => l.map(c => c.dictionaryCode)).catch(e => String(e?.message ?? e))
      }
      await savePlanAd(r.id, { status: '준비', error: null })
      made.push(r.spec.name)
    } catch (e) {
      const msg = e instanceof Error ? e.message : '만들지 못했습니다.'
      errors.push(`${r.spec.name}: ${msg}`)
      await savePlanAd(r.id, { status: '실패', error: msg.slice(0, 500) })
    }
  }
  // 메타가 거절했으면 열쇠에 어떤 권한이 있는지(이름만) 함께 적음 — 무엇을 바꿔야 하는지 바로 보이게
  let meta_access: unknown
  if (all.some(x => x.platform === 'meta') && errors.length && s.meta_account_id) try {
    const tk = await token(), [perm, acct] = await Promise.all([
      meta<{ data?: { permission: string; status: string }[] }>(tk, 'me/permissions').catch(e => ({ data: [], error: String(e?.message ?? e) })),
      meta<Record<string, unknown>>(tk, `act_${s.meta_account_id}`, { fields: 'account_status,user_tasks' }).catch(e => ({ error: String(e?.message ?? e) })),
    ])
    meta_access = { permissions: (perm.data ?? []).map(p => `${p.permission}:${p.status}`), account: acct }
  } catch (e) { meta_access = { error: e instanceof Error ? e.message : '실패' } }
  return { made, errors, channels, naver_hours, meta_access }
}
/** 승인된 집행안의 준비된 광고를 켬 — guard 에서만 부름. 한 번 켠 것은 다시 켜지 않음(사람이 끈 것을 되살리지 않게) */
async function launchPlanAds(plan: TrialPlan, s: Settings, today: string): Promise<string[]> {
  const all = await planRows(plan.id), errors: string[] = [], on: string[] = []
  for (const r of all.filter(x => x.status === '준비')) try {
    const over = planBudgetProblem(plan, r.platform, all.filter(x => x.status === '준비' || x.status === '켜짐'), today)
    if (over) throw new Fail(over, 409)
    // 켜기 직전에 한 번 더: 그사이 멈췄으면 켜지 않음
    if ((await trialPlan())?.id !== plan.id) return errors
    if (r.platform === 'meta') await meta(await token(), r.ids.campaign, { status: 'ACTIVE' }, 'POST')
    else await (await naver(s)).resume(r.ids.campaign)
    await savePlanAd(r.id, { status: '켜짐', launched_at: new Date().toISOString(), error: null })
    on.push(r.spec.name)
  } catch (e) {
    const msg = e instanceof Error ? e.message : '실패'
    errors.push(`켜기 ${r.spec.name}: ${msg}`)
    await savePlanAd(r.id, { error: msg.slice(0, 500) })
  }
  if (on.length) await notifyCeo('[광고 집행] 승인하신 광고를 켰습니다', on.map(n => `· ${n}`).join('\n'))
  return errors
}

/** 구글 애즈 스크립트(src/lib/googleAdsGuard.js): hello → report → done */
async function google(body: Record<string, unknown>) {
  const plan = await trialPlan(), today = kstToday()
  if (!plan) {
    const st = await trialState()
    if (st.google_done) return { active: false }
    // 끝난 집행안: 켜진 것을 모두 멈추게 하고, 다 멈췄다는 답을 받으면 손을 뗌
    if (body.step === 'done' && body.final === true) { await sb.from('ad_trial_paused').delete().eq('platform', 'google'); await saveTrial({ google_done: true }) }
    return { active: true, start: (st.started_at ?? new Date().toISOString()).slice(0, 10), google_cap: 0, stop: true, final: true, resume: [] }
  }
  const st = await trialStart(plan)
  if (body.step === 'hello') return { active: true, start: plan.start_on < today ? plan.start_on : today, google_cap: Math.min(mediaOf(plan, 'google'), adCap(plan)) }
  const s = await settings(), on = await connected(s)
  const verdictOf = (seen: Seen) => judgeTrial(plan, seen, inUse(plan, on, seen), startedAt(plan, st.started_at ?? new Date().toISOString()), new Date())
  if (body.step === 'done') {
    const v = verdictOf(st.seen), ids = idList(body.paused)
    await notePaused('google', ids.map(id => ({ id, name: `구글 캠페인 ${id}` })), v.reason ?? '멈춤', v.note || '집행안 한도에 따라 멈췄습니다.')
    await forget('google', idList(body.resumed))
    return { ok: true }
  }
  if (body.step !== 'report') throw new Fail('알 수 없는 요청입니다.')
  const all = googleDays(body.days)
  if (!all) throw new Fail('구글 비용의 꼴이 맞지 않습니다.')
  const days = all.filter(d => d.date >= plan.start_on && d.date <= today)
  const rows = new Map<string, { date: string; platform: string; campaign: string; impressions: number; clicks: number; cost: number; conversions: number; note: string; updated_at: string }>()
  for (const d of days) {
    const x = rows.get(`${d.date}|${d.name}`) ?? { date: d.date, platform: 'Google', campaign: d.name, impressions: 0, clicks: 0, cost: 0, conversions: 0, note: `google:${d.id} · 자동 받기`, updated_at: new Date().toISOString() }
    x.impressions += d.impressions; x.clicks += d.clicks; x.cost += d.cost; x.conversions += Math.round(d.conversions)
    rows.set(`${d.date}|${d.name}`, x)
  }
  if (rows.size) {
    const up = await sb.from('ad_daily').upsert([...rows.values()], { onConflict: 'date,platform,campaign' })
    if (up.error) throw new Fail(`구글 수치 저장 실패: ${up.error.message}`, 500)
  }
  const cost = (l: typeof days) => l.reduce((n, d) => n + d.cost, 0)
  const seen: Seen = { ...(await trialState()).seen, google: { spent: cost(days), today: cost(days.filter(d => d.date === today)), ok_at: new Date().toISOString() } }
  await saveTrial({ seen })
  const v = verdictOf(seen)
  if (v.reason === '총액') await sb.from('ad_trial_paused').delete().eq('platform', 'google')
  const { data } = v.resume ? await sb.from('ad_trial_paused').select('campaign_id,reason,day').eq('platform', 'google') : { data: [] }
  return { stop: v.stop, final: false, resume: (data ?? []).filter(r => resumable(r.reason, r.day, today)).map(r => r.campaign_id) }
}

/** 받기 → 판단 → 기록 → (자동이면) 실행 */
async function run(auto: boolean) {
  let s = await settings()
  const today = kstToday()
  // 승인된 집행안이 도는 동안은 설정의 모드 · 월 한도 대신 집행안의 기간과 한도로
  const plan = await trialPlan()
  const trial = plan ? await guard() : null
  if (plan) s = { ...s, mode: 'auto', ...trialLimits(plan, trial?.seen?.google) }
  const metaOn = !!s.meta_account_id && !!(await sb.rpc('ad_meta_token_get')).data
  const naverOn = !!s.naver_customer_id && !!(await naverKeys())
  if (!metaOn && !naverOn) throw new Fail('메타 광고 계정 번호 · 열쇠 또는 네이버 고객 번호 · 열쇠를 먼저 넣어 주세요.', 409)
  // 자동 운영이 꺼져 있으면 수치만 받는다(읽기만). 판단 · 제안 · 실행은 하지 않음 (2026-12-25 — 끈 동안 켜져 있는 캠페인의 수치까지 끊기던 것)
  const off = s.mode === 'off'
  // 지난 제안은 만료 (어제 이전 · 아직 결정 안 된 것)
  await sb.from('ad_autopilot_actions').update({ status: '만료', result: '하루가 지나 다시 판단합니다.' }).eq('status', '제안').lt('day', today)
  // 매체마다 따로 받음 — 한쪽이 실패해도 다른 쪽은 판단 (오류는 기록)
  const platformOf = new Map<string, Platform>()
  let campaigns: MetaCampaign[] = [], days: InsightDay[] = [], mtd = 0, saved = 0, ads: MetaAd[] = [], adDays: AdDay[] = [], freq: Record<string, number> = {}, adError: string | null = null
  const errors: string[] = []
  if (metaOn) {
    try {
      const m = await sync(await token(), s.meta_account_id!, today)
      campaigns.push(...m.campaigns); days.push(...m.days); mtd += m.mtd; saved += m.saved; ads = m.ads; adDays = m.adDays; freq = m.freq; adError = m.adError
      for (const c of m.campaigns) platformOf.set(c.id, 'meta')
    } catch (e) { errors.push(`메타: ${e instanceof Error ? e.message : '실패'}`) }
  }
  if (naverOn) {
    try {
      const n = await syncNaver(s, today)
      campaigns.push(...n.campaigns); days.push(...n.days); mtd += n.mtd; saved += n.saved
      for (const c of n.campaigns) platformOf.set(c.id, 'naver')
    } catch (e) { errors.push(`네이버: ${e instanceof Error ? e.message : '실패'}`) }
  }
  if (!platformOf.size && errors.length) throw new Fail(errors.join(' · '), 502)
  if (plan) mtd = (trial?.seen?.meta?.spent ?? 0) + (trial?.seen?.naver?.spent ?? 0)
  let proposals: (Proposal & { ad_id?: string; ad_name?: string })[] = off ? [] : judge(today, campaigns, days, s, mtd, plan ? { name: '집행안 기간의', daysLeft: daysLeft(plan, today) } : undefined)
  // 숫자를 하나라도 못 받은 날은 예산을 늘리지 않음 (합계가 실제보다 작게 보임)
  if (errors.length || trial?.verdict?.freeze) proposals = proposals.filter(p => p.kind !== 'scale_up')
  // 오늘 이미 판단한 캠페인은 건너뜀 (한 캠페인 하루 한 가지 · 캠페인 판단이 소재 판단보다 먼저)
  const { data: done } = await sb.from('ad_autopilot_actions').select('campaign_id').eq('day', today)
  const seen = new Set((done ?? []).map(r => r.campaign_id as string))
  const busy = new Set([...seen, ...proposals.map(p => p.campaign_id)])
  if (!off && !(s.monthly_cap > 0 && mtd >= s.monthly_cap)) proposals.push(...fatigue(today, campaigns, ads, adDays, freq, busy))
  const fresh = proposals.filter(p => !seen.has(p.campaign_id))
  // 실행 7일 뒤 효과 확인 (받은 14일 안에 뒤 7일이 다 들어오는 것만)
  let evaluated = 0
  const { data: toCheck } = await sb.from('ad_autopilot_actions').select('id,kind,day,campaign_id,ad_id,metrics').eq('status', '실행').is('effect', null).gte('day', addDays(today, -15)).lte('day', addDays(today, -8))
  const effects: string[] = []
  for (const a of toCheck ?? []) {
    const r = evaluate(today, a as Parameters<typeof evaluate>[1], days)
    if (!r) continue
    await sb.from('ad_autopilot_actions').update({ effect: r.verdict, effect_note: r.note.slice(0, 500), effect_at: new Date().toISOString() }).eq('id', a.id)
    evaluated++
    effects.push(`· [효과 ${r.verdict}] ${KIND_LABEL[a.kind as keyof typeof KIND_LABEL]}: ${r.note}`)
  }
  let executed = 0, failed = 0
  const lines: string[] = []
  for (const p of fresh) {
    const ins = await sb.from('ad_autopilot_actions').insert({
      day: today, campaign_id: p.campaign_id, campaign_name: p.campaign_name.slice(0, 300), kind: p.kind,
      from_budget: p.from_budget, to_budget: p.to_budget, reason: p.reason.slice(0, 1000), metrics: p.metrics, auto: s.mode === 'auto',
      ad_id: p.ad_id ?? null, ad_name: p.ad_name ? p.ad_name.slice(0, 300) : null, platform: platformOf.get(p.campaign_id) ?? 'meta',
    }).select('id').single()
    if (ins.error) continue
    let tag = '제안'
    if (auto && canExecute(s, !!plan, p.kind)) {
      try {
        const r = await executeAny(s, { id: ins.data.id, platform: platformOf.get(p.campaign_id) ?? 'meta', ...p })
        await record('실패', ins.data, r, null)
        if (r.ok) { executed++; tag = '실행' } else { failed++; tag = '실행 안 함' }
      } catch (e) {
        failed++; tag = '실패'
        await record('실패', ins.data, { ok: false, result: e instanceof Error ? e.message : '실행 실패' }, null)
      }
    }
    lines.push(`· [${tag}] ${platformOf.get(p.campaign_id) === 'naver' ? '네이버 ' : ''}${p.ad_id ? '소재 ' : ''}${KIND_LABEL[p.kind]} — ${p.campaign_name}${p.ad_name ? ` › ${p.ad_name}` : ''}: ${p.reason}`)
  }
  const info = { ran_at: new Date().toISOString(), ok: true, error: null, saved_rows: saved, campaigns: campaigns.length, active: campaigns.filter(c => c.status === 'ACTIVE').length, proposals: fresh.length, executed, failed, mtd_spend: mtd, ads: ads.length, evaluated, ad_error: adError, platform_errors: errors.length ? errors.join(' · ').slice(0, 400) : null, meta: metaOn, naver: naverOn }
  await sb.from('app_settings').upsert({ key: 'ad_autopilot_info', value: info, updated_at: new Date().toISOString() })
  return { ...info, lines: [...lines, ...effects], mode: s.mode, kill: s.kill_switch }
}

/** 대표에게 하루 한 번 정리 (제목에 금액 없음) */
async function notifyCeo(title: string, body: string) {
  const { data: ceo } = await sb.from('profiles').select('id').eq('active', true).eq('is_agent', false).eq('role', 'admin').eq('title', '대표')
  const since = new Date(Date.now() - 20 * 3600_000).toISOString()
  for (const p of ceo ?? []) {
    const { count } = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', p.id).eq('title', title).gt('created_at', since)
    if (count) continue
    await sb.from('notifications').insert({ user_id: p.id, kind: '시스템', title, body: body.slice(0, 3000), link: '/review?s=ads&tab=autopilot' })
  }
}

async function admin(authorization: string | null, spend = false): Promise<string> {
  if (!authorization) throw new Fail('로그인이 필요합니다.', 401)
  const c: SupabaseClient = createClient(URL_, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user } } = await c.auth.getUser()
  if (!user) throw new Fail('로그인이 필요합니다.', 401)
  const p = await sb.from('profiles').select('active,role,is_agent,title').eq('id', user.id).single()
  if (!p.data?.active || p.data.is_agent || p.data.role !== 'admin') throw new Fail('관리자만 쓸 수 있습니다.', 403)
  // 돈이 나가는 일(켜기 · 다시 켜기 · 예산 늘리기)은 대표의 최종 승인만 (2026-12-22 대표 지시)
  if (spend && p.data.title !== '대표') throw new Fail('광고비가 나가는 일은 대표만 승인할 수 있습니다.', 403)
  return user.id
}

// ── 메타 광고 만들기 (2026-11-21 · metaCreate.ts) ─────────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
async function draftRow(id: string) {
  const { data } = await sb.from('ad_meta_drafts').select('*').eq('campaign_id', id).maybeSingle()
  return data as null | { status: string; meta_campaign_id: string | null; meta_adset_id: string | null; meta_ad_id: string | null; daily_budget: number | null; updated_at: string }
}
const saveDraft = (id: string, v: Record<string, unknown>) => sb.from('ad_meta_drafts').upsert({ campaign_id: id, ...v, updated_at: new Date().toISOString() })

/** 네이버의 지금 하루 예산 합계와 이번 달 비용 — 연결 전이면 0. 연결했는데 못 읽으면 오류(한도를 모른 채 켜지 않음) */
async function naverNow(s: Settings, today: string): Promise<{ daily: number; spent: number }> {
  if (!s.naver_customer_id || !(await naverKeys())) return { daily: 0, spent: 0 }
  const nv = await naver(s)
  const all = (await nv.campaigns()) ?? []
  let daily = 0
  for (const c of all.filter(naverCounts)) {
    const d = naverDaily(c, c.useDailyBudget && c.dailyBudget ? [] : (await nv.groups(c.nccCampaignId)) ?? [])
    if (d == null) throw new Fail(`네이버 캠페인 '${c.name}'에 하루 예산이 없어 한도를 확인할 수 없습니다. 네이버 광고에서 하루 예산을 정하거나 캠페인을 꺼 주세요.`, 409)
    daily += d
  }
  return { daily, spent: all.length ? await nv.spend(all.map(c => c.nccCampaignId), `${today.slice(0, 8)}01`, today) : 0 }
}
/** 지금 켜진 광고의 하루 합계 — 받아 둔 표가 아니라 메타의 지금 값 (광고 세트 예산 · 총예산 포함) */
async function metaDailyNow(tk: string, acct: string): Promise<number> {
  const [campaigns, adsets] = await Promise.all([liveCampaigns(tk, acct), liveAdsets(tk, acct)])
  return liveDaily(campaigns, adsets)
}
async function imageHash(tk: string, acct: string, bucket: string, f: { path: string; name: string }): Promise<string> {
  const d = await sb.storage.from(bucket).download(f.path)
  if (d.error || !d.data) throw new Fail(`이미지를 읽지 못했습니다: ${f.name}`, 500)
  return imageBytes(tk, acct, new Uint8Array(await d.data.arrayBuffer()), f.name)
}
async function imageBytes(tk: string, acct: string, buf: Uint8Array, name: string): Promise<string> {
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  const up = await meta<{ images?: Record<string, { hash?: string }> }>(tk, `${acct}/adimages`, { bytes: btoa(bin) }, 'POST')
  const h = Object.values(up.images ?? {})[0]?.hash
  if (!h) throw new Fail(`메타가 이미지를 받지 못했습니다: ${name}`, 502)
  return h
}

/** 준비 완료 캠페인 → 메타에 모두 '멈춤'으로 만들기 */
async function metaCreate(id: string, me: string) {
  if (!UUID.test(id)) throw new Fail('캠페인을 찾지 못했습니다.', 404)
  const prev = await draftRow(id)
  if (prev && (prev.status === '멈춤' || prev.status === '켜짐')) throw new Fail('이미 메타에 만든 캠페인입니다. 켜기 · 끄기만 할 수 있습니다.', 409)
  if (prev?.status === '만드는 중' && Date.now() - Date.parse(prev.updated_at) < 5 * 60_000) throw new Fail('지금 만드는 중입니다. 잠시 뒤 확인해 주세요.', 409)
  const { data: c } = await sb.from('marketing_campaigns').select('document').eq('id', id).single()
  if (!c) throw new Fail('캠페인을 찾지 못했습니다.', 404)
  const doc = c.document as CampaignDoc
  const { data: assets } = await sb.from('marketing_assets').select('name,mime,path').eq('campaign_id', id).is('deleted_at', null).order('created_at')
  const imgs = (assets ?? []).filter(a => a.mime === 'image/jpeg' || a.mime === 'image/png').slice(0, 10)
  const s = await settings() as Settings & { meta_page_id: string | null; meta_ig_user_id: string | null }
  if (!s.meta_account_id) throw new Fail('메타 광고 계정 번호를 먼저 넣어 주세요.', 409)
  const problems = metaProblems(doc, { pageId: s.meta_page_id ?? undefined, igUserId: s.meta_ig_user_id }, imgs.length)
  if (problems.length) throw new Fail(problems.join(' / '), 409)
  const tk = await token()
  const acct = `act_${s.meta_account_id}`
  const spec = buildMetaSpec(doc, { pageId: s.meta_page_id!, igUserId: s.meta_ig_user_id })
  await saveDraft(id, { status: '만드는 중', error: null, created_by: me, meta_campaign_id: null, meta_adset_id: null, meta_creative_id: null, meta_ad_id: null, daily_budget: spec.dailyBudget, images: imgs.length })
  try {
    const hashes: string[] = []
    for (const a of imgs) {
      hashes.push(await imageHash(tk, acct, 'marketing-assets', a))
    }
    const camp = await meta<{ id: string }>(tk, `${acct}/campaigns`, spec.campaign, 'POST')
    await saveDraft(id, { meta_campaign_id: camp.id })
    const adset = await meta<{ id: string }>(tk, `${acct}/adsets`, { ...spec.adset, campaign_id: camp.id }, 'POST')
    await saveDraft(id, { meta_adset_id: adset.id })
    const cr = await meta<{ id: string }>(tk, `${acct}/adcreatives`, spec.creative(hashes), 'POST')
    await saveDraft(id, { meta_creative_id: cr.id })
    const ad = await meta<{ id: string }>(tk, `${acct}/ads`, spec.ad(adset.id, cr.id), 'POST')
    await saveDraft(id, { meta_ad_id: ad.id, status: '멈춤' })
    return { ok: true, status: '멈춤', campaign_id: camp.id, ad_id: ad.id, images: hashes.length }
  } catch (e) {
    const msg = e instanceof Error ? e.message : '만들지 못했습니다.'
    await saveDraft(id, { status: '실패', error: msg.slice(0, 500) })
    throw e
  }
}

/** 최종 승인: 한도를 먼저 보고, 화면에 보여 준 총액과 메타의 지금 총액이 같을 때만 null. 다르거나 아직 안 봤으면 보여 줄 금액을 돌려줌 */
async function needApproval(tk: string, s: Settings, camp: string, adset: string, approved: unknown): Promise<{ ok: false; confirm: Quote } | null> {
  const today = kstToday(), acct = s.meta_account_id
  if (!acct) throw new Fail('메타 광고 계정 번호를 먼저 넣어 주세요.', 409)
  const [md, ms, nv, c, set] = await Promise.all([
    metaDailyNow(tk, acct), monthSpend(tk, acct), naverNow(s, today),
    meta<RawBudget>(tk, camp, { fields: 'status,daily_budget,lifetime_budget,budget_remaining,stop_time' }),
    meta<RawBudget>(tk, adset, { fields: 'status,daily_budget,lifetime_budget,budget_remaining,start_time,end_time' }),
  ])
  const q = adQuote(c, set, new Date())
  if (!q) throw new Fail('끝나는 날이 없어 전체 금액을 확인할 수 없습니다. 끝나는 날을 정해 주세요.', 409)
  if (q.end < today) throw new Fail('끝나는 날이 지났습니다. 새로 준비해 주세요.', 409)
  if (!(q.total > 0)) throw new Fail('광고 예산을 확인할 수 없습니다. 메타 광고 관리자에서 예산을 확인해 주세요.', 409)
  const night = nightProblem(q.start, new Date())
  if (night) throw new Fail(night, 409)
  const active = md + nv.daily
  const p = launchProblem(s.daily_cap, active, q.daily, s.kill_switch) ?? monthProblem(s.monthly_cap, ms + nv.spent, active, q, today)
  if (p) throw new Fail(p, 409)
  return approved === q.total ? null : { ok: false, confirm: q }
}

/** 켜기(대표 최종 승인) · 끄기(바로) */
async function metaSwitch(id: string, on: boolean, me: string | null, approved?: unknown) {
  const d = await draftRow(id)
  if (!d?.meta_campaign_id || !d.meta_adset_id || !d.meta_ad_id) throw new Fail('메타에 만든 광고가 없습니다.', 404)
  const tk = await token()
  if (on) {
    if (d.status === '켜짐') throw new Fail('이미 켜져 있습니다.', 409)
    const s = await settings()
    const wait = await needApproval(tk, s, d.meta_campaign_id, d.meta_adset_id, approved)
    if (wait) return wait
    for (const obj of [d.meta_ad_id, d.meta_adset_id, d.meta_campaign_id]) await meta(tk, obj, { status: 'ACTIVE' }, 'POST')
    await saveDraft(id, { status: '켜짐', launched_by: me, launched_at: new Date().toISOString(), error: null })
    return { ok: true, status: '켜짐' }
  }
  await meta(tk, d.meta_campaign_id, { status: 'PAUSED' }, 'POST')
  await forget('meta', [d.meta_campaign_id])
  await saveDraft(id, { status: '멈춤' })
  return { ok: true, status: '멈춤' }
}

// ── 콘텐츠 제작실 광고 (2026-12-22 · contentAd.ts · 표 content_ads) ─────────────
type ReviewRow = { title: string; status: string; version: number; posted_url: string | null }
async function contentAd(id: string): Promise<ContentAd & { review: ReviewRow }> {
  if (!UUID.test(id)) throw new Fail('광고를 찾지 못했습니다.', 404)
  const { data } = await sb.from('content_ads').select('*,review:content_reviews(title,status,version,posted_url)').eq('id', id).maybeSingle()
  if (!data) throw new Fail('광고를 찾지 못했습니다.', 404)
  return data as ContentAd & { review: ReviewRow }
}
const saveAd = async (id: string, v: Record<string, unknown>) => {
  const { error } = await sb.from('content_ads').update({ ...v, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Fail(`광고 상태를 저장하지 못했습니다: ${error.message}`, 500)
}
/** 영상 올리기 — 메타가 다 바꿀 때까지 기다림. 늦으면 번호를 남겨 다시 눌렀을 때 이어서 */
async function adVideo(tk: string, acct: string, a: ContentAd, f: { path: string; name: string }): Promise<AdMedia> {
  let video = a.meta_video_id
  if (!video) {
    const link = await sb.storage.from('review-files').createSignedUrl(f.path, 3600)
    if (!link.data) throw new Fail('영상을 읽지 못했습니다.', 500)
    video = (await meta<{ id: string }>(tk, `${acct}/advideos`, { file_url: link.data.signedUrl, name: f.name.slice(0, 100) }, 'POST')).id
    await saveAd(a.id, { meta_video_id: video })
  }
  for (let i = 0; i < 18; i++) {
    const v = await meta<{ status?: { video_status?: string }; picture?: string }>(tk, video, { fields: 'status,picture' })
    if (v.status?.video_status === 'error') { await saveAd(a.id, { meta_video_id: null }); throw new Fail('메타가 영상을 처리하지 못했습니다. 영상 형식을 확인해 주세요.', 502) }
    if (v.status?.video_status === 'ready' && v.picture) return { video, thumb: v.picture }
    await new Promise(r => setTimeout(r, 5000))
  }
  throw new Fail('메타가 영상을 처리하는 중입니다. 몇 분 뒤 다시 눌러 주세요.', 409)
}
/** 올린 게시물 찾기: 최근 게시물에서 주소가 같은 것 */
async function adPost(tk: string, ig: string, url: string | null): Promise<AdMedia> {
  const code = shortcode(url)
  if (!code) throw new Fail('게시 기록에 인스타그램 게시물 주소를 먼저 적어 주세요.', 409)
  const list = await metaAll<{ id: string; permalink?: string; boost_eligibility_info?: { eligible_to_boost?: boolean } }>(tk, `${ig}/media`, { fields: 'id,permalink,boost_eligibility_info', limit: '50' })
  const hit = list.find(m => shortcode(m.permalink) === code)
  if (!hit) throw new Fail("인스타그램에서 이 게시물을 찾지 못했습니다. 주소를 확인하거나 '새 광고'로 바꿔 주세요.", 404)
  if (hit.boost_eligibility_info?.eligible_to_boost === false) throw new Fail("인스타그램이 광고로 쓸 수 없다고 한 게시물입니다(음원 등). '새 광고'로 바꿔 주세요.", 409)
  return { post: hit.id }
}
/** 승인 요청한 광고 → 메타에 '멈춤'으로. 중간에 실패하면 만들던 캠페인을 치움 */
async function contentCreate(id: string, me: string) {
  const a = await contentAd(id)
  const s = await settings() as Settings & { meta_page_id: string | null; meta_ig_user_id: string | null }
  if (!s.meta_account_id) throw new Fail('메타 광고 계정 번호를 먼저 넣어 주세요.', 409)
  const { data } = await sb.from('content_review_files').select('name,mime,path').eq('review_id', a.review_id).eq('version', a.review.version).not('path', 'is', null).order('sort')
  const files = (data ?? []) as { name: string; mime: string; path: string }[]
  const clip = files.find(f => f.mime.startsWith('video/'))
  const problem = contentAdProblem(a, files, { pageId: s.meta_page_id ?? undefined, igUserId: s.meta_ig_user_id })
  if (problem) throw new Fail(problem, 409)
  const ids: MetaIds = { pageId: s.meta_page_id!, igUserId: s.meta_ig_user_id }
  const tk = await token()
  const claim = await sb.rpc('content_ad_claim', { p_id: id, p_admin: me })
  if (claim.error) throw new Fail(claim.error.message, 409)
  const acct = `act_${s.meta_account_id}`
  let camp: string | null = null
  try {
    let media: AdMedia
    if (a.source === '게시물') media = await adPost(tk, ids.igUserId!, a.review.posted_url)
    else if (clip) media = await adVideo(tk, acct, a, clip)
    else { const hashes: string[] = []; for (const f of files) hashes.push(await imageHash(tk, acct, 'review-files', f)); media = { hashes } }
    const spec = contentAdSpec(a, a.review.title, ids, media)
    camp = (await meta<{ id: string }>(tk, `${acct}/campaigns`, spec.campaign, 'POST')).id
    const adset = (await meta<{ id: string }>(tk, `${acct}/adsets`, { ...spec.adset, campaign_id: camp }, 'POST')).id
    const creative = (await meta<{ id: string }>(tk, `${acct}/adcreatives`, spec.creative, 'POST')).id
    const ad = (await meta<{ id: string }>(tk, `${acct}/ads`, spec.ad(adset, creative), 'POST')).id
    await saveAd(id, { status: '멈춤', meta_campaign_id: camp, meta_adset_id: adset, meta_creative_id: creative, meta_ad_id: ad })
    return { ok: true, status: '멈춤' }
  } catch (e) {
    if (camp) await meta(tk, camp, { status: 'DELETED' }, 'POST').catch(() => undefined)
    await saveAd(id, { status: '실패', error: (e instanceof Error ? e.message : '만들지 못했습니다.').slice(0, 500) })
    throw e
  }
}
async function contentSwitch(id: string, on: boolean, me: string | null, approved?: unknown) {
  const a = await contentAd(id)
  if (!a.meta_campaign_id || !a.meta_adset_id || !a.meta_ad_id) throw new Fail('메타에 만든 광고가 없습니다.', 404)
  const tk = await token()
  if (!on) {
    await meta(tk, a.meta_campaign_id, { status: 'PAUSED' }, 'POST')
    await forget('meta', [a.meta_campaign_id])
    await saveAd(id, { status: '멈춤' })
    return { ok: true, status: '멈춤' }
  }
  if (a.status !== '멈춤') throw new Fail('멈춰 있는 광고만 켤 수 있습니다.', 409)
  if (!['승인', '게시함'].includes(a.review.status)) throw new Fail('콘텐츠 승인이 취소되어 켤 수 없습니다.', 409)
  const today = kstToday()
  if (a.end_date < today) throw new Fail('끝나는 날이 지났습니다. 복사해서 새로 준비해 주세요.', 409)
  const s = await settings()
  const fit = fitBudget(await meta<RawBudget>(tk, a.meta_adset_id, { fields: 'status,lifetime_budget,budget_remaining,start_time,end_time' }), a.daily_budget, new Date())
  if (fit) await meta(tk, a.meta_adset_id, { lifetime_budget: String(fit) }, 'POST')
  // 광고 관리자에서 예산 · 기간을 바꿨을 수 있어 승인 금액은 메타의 지금 값으로
  const wait = await needApproval(tk, s, a.meta_campaign_id, a.meta_adset_id, approved)
  if (wait) return wait
  // 캠페인을 맨 나중에 — 앞에서 실패하면 돈이 나가지 않음
  for (const obj of [a.meta_ad_id, a.meta_adset_id, a.meta_campaign_id]) await meta(tk, obj, { status: 'ACTIVE' }, 'POST')
  await saveAd(id, { status: '켜짐', launched_by: me, launched_at: new Date().toISOString() })
  return { ok: true, status: '켜짐' }
}
/** 성과 받기: 팀원 누구나 · 읽기만 · 10분에 한 번. 밖에서 멈춘 광고는 상태도 맞춤 */
async function contentStats() {
  const old = new Date(Date.now() - 10 * 60_000).toISOString()
  const { data } = await sb.from('content_ads').select('id,status,meta_campaign_id').in('status', ['켜짐', '멈춤']).not('meta_campaign_id', 'is', null).or(`stats_at.is.null,stats_at.lt.${old}`).order('updated_at', { ascending: false }).limit(20)
  if (!data?.length) return { ok: true, updated: 0 }
  const tk = await token()
  let updated = 0
  for (const a of data) {
    const [c, i] = await Promise.all([
      meta<{ status?: string; effective_status?: string }>(tk, a.meta_campaign_id, { fields: 'status,effective_status' }),
      meta<{ data?: { impressions?: string; reach?: string; inline_link_clicks?: string; spend?: string; actions?: { action_type?: string; value?: string }[] }[] }>(tk, `${a.meta_campaign_id}/insights`, { fields: 'impressions,reach,inline_link_clicks,spend,actions', date_preset: 'maximum' }),
    ])
    const d = i.data?.[0]
    const now = c.status === 'ACTIVE' ? '켜짐' : '멈춤'
    // updated_at 은 그대로 (사람이 고친 때) — 그사이 사람이 켜거나 끈 것은 덮지 않음
    await sb.from('content_ads').update({ stats: { impressions: Number(d?.impressions ?? 0), reach: Number(d?.reach ?? 0), clicks: Number(d?.inline_link_clicks ?? 0), spend: Math.round(Number(d?.spend ?? 0)), leads: leadsOf(d?.actions) }, stats_at: new Date().toISOString(), status: now }).eq('id', a.id).eq('status', a.status)
    updated++
  }
  return { ok: true, updated }
}
async function member(authorization: string | null) {
  if (!authorization) throw new Fail('로그인이 필요합니다.', 401)
  const c = createClient(URL_, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
  if ((await c.rpc('is_active_member')).data !== true) throw new Fail('팀원만 쓸 수 있습니다.', 403)
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>
    const action = String(body.action ?? '')
    if (action === 'tick') {
      const { data: want } = await sb.rpc('gdrive_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      try {
        const r = await run(true)
        if ('skipped' in r) return json(r)
        const modeLabel = r.kill ? '긴급 정지 중 — 실행 없음' : r.mode === 'auto' ? '자동 실행' : r.mode === 'approve' ? '승인 뒤 실행' : '제안만'
        if (r.mode !== 'off' && (r.proposals || r.failed || r.evaluated)) {
          await notifyCeo(`[광고 자동 운영] 오늘 판단 ${r.proposals}건 · 실행 ${r.executed}건`,
            `모드: ${modeLabel}\n켜진 캠페인 ${r.active}개 · 받은 수치 ${r.saved_rows}줄\n\n${r.lines.join('\n')}\n\n${r.mode === 'approve' && !r.kill ? '광고·콘텐츠 › 광고 운영팀 › 자동 운영에서 승인하면 메타에 바로 반영됩니다.' : ''}`)
        }
        return json(r)
      } catch (e) {
        const msg = e instanceof Error ? e.message : '실패'
        await sb.from('app_settings').upsert({ key: 'ad_autopilot_info', value: { ran_at: new Date().toISOString(), ok: false, error: msg.slice(0, 300) }, updated_at: new Date().toISOString() })
        await notifyCeo('[광고 자동 운영] 오늘 수치를 받지 못했습니다', `사유: ${msg}\n광고·콘텐츠 › 광고 운영팀 › 자동 운영에서 열쇠 · 계정 번호를 확인해 주세요.`)
        return json({ error: msg }, 200)
      }
    }
    if (action === 'prepare') {
      const { data: want } = await sb.rpc('gdrive_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      const r = await preparePlanAds()
      await sb.from('app_settings').upsert({ key: 'ad_plan_prepare_info', value: { at: new Date().toISOString(), ...r }, updated_at: new Date().toISOString() })
      return json(r)
    }
    if (action === 'guard') {
      const { data: want } = await sb.rpc('gdrive_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await guard())
    }
    if (action === 'google') {
      const { data: want } = await sb.rpc('ad_google_key_get')
      if (!want || req.headers.get('x-ad-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json(await google(body))
    }
    if (action === 'content_stats') { await member(req.headers.get('authorization')); return json(await contentStats()) }
    // 멈추기는 승인 없이 팀원 누구나 바로
    if (action === 'content_pause') { await member(req.headers.get('authorization')); return json(await contentSwitch(String(body.id ?? ''), false, null)) }
    const spend = ['content_launch', 'meta_launch'].includes(action)
    const me = await admin(req.headers.get('authorization'), spend)
    if (action === 'content_create') return json(await contentCreate(String(body.id ?? ''), me))
    if (action === 'content_launch') return json(await contentSwitch(String(body.id ?? ''), true, me, body.approved_total))
    if (action === 'check_naver') {
      const s = await settings()
      const list = await (await naver(s)).campaigns()
      return json({ ok: true, campaigns: list?.length ?? 0, active: (list ?? []).map(naverCampaign).filter(c => c.status === 'ACTIVE').length })
    }
    if (action === 'check') {
      const s = await settings()
      if (!s.meta_account_id) throw new Fail('메타 광고 계정 번호를 먼저 넣어 주세요.', 409)
      const a = await meta<{ name?: string; currency?: string; account_status?: number; timezone_name?: string }>(await token(), `act_${s.meta_account_id}`, { fields: 'name,currency,account_status,timezone_name' })
      return json({ ok: true, name: a.name ?? '', currency: a.currency ?? '', status: a.account_status ?? null, timezone: a.timezone_name ?? '' })
    }
    if (action === 'run') return json(await run(false))
    if (action === 'decide') {
      const id = String(body.id ?? '')
      const approve = body.approve === true
      const { data: a } = await sb.from('ad_autopilot_actions').select('id,campaign_id,ad_id,kind,from_budget,to_budget,status,day,platform').eq('id', id).single()
      if (!a) throw new Fail('제안을 찾지 못했습니다.', 404)
      if (a.status !== '제안') throw new Fail(`이미 '${a.status}' 처리된 제안입니다.`, 409)
      if (!approve) {
        await sb.from('ad_autopilot_actions').update({ status: '거절', decided_by: me, decided_at: new Date().toISOString() }).eq('id', id)
        return json({ ok: true, status: '거절' })
      }
      const s = await settings()
      if (s.kill_switch) throw new Fail('긴급 정지 중이라 실행하지 않습니다. 정지를 풀고 다시 승인해 주세요.', 409)
      if (s.mode === 'suggest' || s.mode === 'off') throw new Fail("지금 모드는 '제안만'이라 메타에 반영하지 않습니다. 모드를 '승인 뒤 실행'으로 바꿔 주세요.", 409)
      if (a.kind === 'scale_up') {
        await admin(req.headers.get('authorization'), true)
        if (!s.meta_account_id) throw new Fail('메타 광고 계정 번호를 먼저 넣어 주세요.', 409)
        const [md, nv] = await Promise.all([metaDailyNow(await token(), s.meta_account_id), naverNow(s, kstToday())])
        const more = (a.to_budget ?? 0) - (a.from_budget ?? 0), today = kstToday()
        const p = launchProblem(s.daily_cap, md + nv.daily, more, s.kill_switch)
          ?? monthProblem(s.monthly_cap, (await monthSpend(await token(), s.meta_account_id)) + nv.spent, md + nv.daily, { daily: more, start: today, end: '9999-12-31' }, today)
        if (p) throw new Fail(p, 409)
      }
      if (a.day !== kstToday()) throw new Fail('어제 이전 제안이라 실행하지 않습니다. 오늘 판단을 기다려 주세요.', 409)
      try {
        const r = await executeAny(s, a)
        await record('실패', a, r, me)
        return json({ ok: r.ok, status: r.ok ? '실행' : '실패', result: r.result })
      } catch (e) {
        const msg = e instanceof Error ? e.message : '실행 실패'
        await record('실패', a, { ok: false, result: msg }, me)
        throw e
      }
    }
    if (action === 'meta_create') return json(await metaCreate(String(body.campaign_id ?? ''), me))
    if (action === 'meta_launch') return json(await metaSwitch(String(body.campaign_id ?? ''), true, me, body.approved_total))
    if (action === 'meta_pause') return json(await metaSwitch(String(body.campaign_id ?? ''), false, me))
    throw new Fail('알 수 없는 요청입니다.')
  } catch (e) {
    if (e instanceof Fail || e instanceof NaverError) return json({ error: e.message }, e.status)
    console.error(e)
    return json({ error: '서버 오류가 났습니다.' }, 500)
  }
})

export type { Proposal }

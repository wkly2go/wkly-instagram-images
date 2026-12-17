import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// 네이버 검색어 트렌드(NAVER API HUB)를 대신 호출하고 '누적 여부' 요약 판정만 trend_checks에 남긴다.
// ratio 원자료는 저장하지 않는다(대표 결정 2026-11-08). 키 값은 환경 변수에서만 읽고 출력하지 않는다.
// 호출은 public.trend_check(topic, keywords[], weeks) SQL 함수를 통해서만 한다.
// v4: Secret은 NAVER_API_SECRET, 없으면 사용자가 등록한 'wkly-trend-report'(값 1개)를 Secret으로 쓴다. ID는 NAVER_API_ID.
// v7: ID 이름 별칭 'NAVER-API-ID'(하이픈)도 읽는다(사용자가 이 이름으로 등록).
// v8: 호출 실패 시 값이 아닌 길이만 기록해 원인 점검에 쓴다.

const NAVER_URL = "https://naverapihub.apigw.ntruss.com/search-trend/v1/search";
const DAILY_LIMIT = 300;
const ACTIVE_RATIO = 10;
const MIN_ACTIVE_SHARE = 0.5;
const MAX_PEAK_SHARE = 0.35;

const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function ymd(d: Date) {
  return d.toISOString().slice(0, 10);
}

function mean(a: number[]) {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}

async function logRow(row: Record<string, unknown>) {
  const { data } = await sb.from("trend_checks").insert(row).select("id").single();
  return data?.id ?? null;
}

// 값은 반환하지 않고 문제 설명(개수·길이)만 반환한다.
function readNaverKeys(): { id?: string; secret?: string; problem?: string } {
  const id = Deno.env.get("NAVER_API_ID") ?? Deno.env.get("NAVER-API-ID") ?? Deno.env.get("NAVER_CLIENT_ID");
  const secretStd = Deno.env.get("NAVER_API_SECRET") ?? Deno.env.get("NAVER_CLIENT_SECRET");
  if (id && secretStd) return { id: id.trim(), secret: secretStd.trim() };

  const raw = (Deno.env.get("wkly-trend-report") ?? "").trim();
  const hasRaw = raw.length > 0;
  const tokens = raw.split(/[\s,;:|]+/).map((t) => t.trim()).filter(Boolean);

  if (id && hasRaw && tokens.length === 1) return { id: id.trim(), secret: raw };
  if (!id && hasRaw && tokens.length === 2) {
    tokens.sort((a, b) => a.length - b.length);
    return { id: tokens[0], secret: tokens[1] };
  }
  const parts: string[] = [];
  if (!id) parts.push("NAVER_API_ID 없음");
  if (!secretStd && !hasRaw) parts.push("NAVER_API_SECRET·wkly-trend-report 없음");
  if (!secretStd && hasRaw) parts.push(`wkly-trend-report 값 ${tokens.length}개, 길이 ${raw.length}`);
  return { problem: parts.join("; ") };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const sent = req.headers.get("x-wkly-token") ?? "";
  const { data: auth } = await sb.from("trend_proxy_auth").select("token").limit(1).maybeSingle();
  if (!auth || !sent || sent !== auth.token) return json({ error: "unauthorized" }, 401);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const topic = String(body.topic ?? "").trim().slice(0, 100);
  const keywords: string[] = Array.isArray(body.keywords)
    ? body.keywords.map((k: unknown) => String(k).trim()).filter(Boolean).slice(0, 20)
    : [];
  const weeks = Math.min(52, Math.max(4, Number(body.weeks) || 12));
  if (!topic || keywords.length === 0) return json({ error: "topic_and_keywords_required" }, 400);

  const kstNow = new Date(Date.now() + 9 * 3600e3);
  const kstMidnightUtc = new Date(
    Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth(), kstNow.getUTCDate()) - 9 * 3600e3,
  );
  const { count } = await sb
    .from("trend_checks")
    .select("id", { count: "exact", head: true })
    .gte("created_at", kstMidnightUtc.toISOString());
  if ((count ?? 0) >= DAILY_LIMIT) {
    return json({ error: "daily_limit_reached" }, 429);
  }

  const end = new Date(kstNow.getTime() - 86400e3);
  const start = new Date(end.getTime() - weeks * 7 * 86400e3);
  const base = { topic, keywords, window_start: ymd(start), window_end: ymd(end) };

  const keys = readNaverKeys();
  if (!keys.id || !keys.secret) {
    const rid = await logRow({ ...base, verdict: "error", note: `비밀 값 문제: ${keys.problem}` });
    return json({ id: rid, verdict: "error", note: "secret_problem" }, 500);
  }

  let res: Response;
  try {
    res = await fetch(NAVER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-NCP-APIGW-API-KEY-ID": keys.id,
        "X-NCP-APIGW-API-KEY": keys.secret,
      },
      body: JSON.stringify({
        startDate: ymd(start),
        endDate: ymd(end),
        timeUnit: "week",
        keywordGroups: [{ groupName: topic, keywords }],
      }),
    });
  } catch (_e) {
    const rid = await logRow({ ...base, verdict: "error", note: "네이버 호출 실패(네트워크)" });
    return json({ id: rid, verdict: "error", note: "network_error" }, 502);
  }
  if (!res.ok) {
    const rid = await logRow({ ...base, verdict: "error", note: `네이버 응답 오류 HTTP ${res.status} (ID 길이 ${keys.id.length}, Secret 길이 ${keys.secret.length})` });
    return json({ id: rid, verdict: "error", note: `naver_http_${res.status}` }, 502);
  }

  let payload: any;
  try {
    payload = await res.json();
  } catch {
    const rid = await logRow({ ...base, verdict: "error", note: "네이버 응답 해석 실패" });
    return json({ id: rid, verdict: "error", note: "bad_naver_json" }, 502);
  }
  const series: Array<{ ratio?: number }> = payload?.results?.[0]?.data ?? [];
  if (!series.length) {
    const rid = await logRow({ ...base, verdict: "error", note: "응답에 데이터 없음" });
    return json({ id: rid, verdict: "error", note: "empty_series" }, 502);
  }

  const ratios = series.map((d) => Number(d.ratio) || 0);
  const n = ratios.length;
  const active = ratios.filter((r) => r >= ACTIVE_RATIO).length;
  const sum = ratios.reduce((a, b) => a + b, 0);
  const peak = Math.max(...ratios);
  const peakShare = sum > 0 ? peak / sum : null;
  const k = Math.max(1, Math.min(4, Math.floor(n / 2)));
  const early = mean(ratios.slice(0, k));
  const recent = mean(ratios.slice(-k));
  const rve = early > 0 ? recent / early : null;

  let verdict: string;
  if (sum === 0) verdict = "low";
  else if (peakShare !== null && peakShare > MAX_PEAK_SHARE) verdict = "spike";
  else if (active / n >= MIN_ACTIVE_SHARE) verdict = "accumulated";
  else verdict = "low";

  const summary = {
    ...base,
    weeks_total: n,
    weeks_active: active,
    peak_share: peakShare === null ? null : Math.round(peakShare * 1000) / 1000,
    recent_vs_early: rve === null ? null : Math.round(rve * 100) / 100,
    verdict,
    note: `기준: 활성 ratio>=${ACTIVE_RATIO}, 활성 주 비율>=${MIN_ACTIVE_SHARE}, 최대 주 비중<=${MAX_PEAK_SHARE}`,
  };
  const rid = await logRow(summary);
  return json({ id: rid, ...summary });
});

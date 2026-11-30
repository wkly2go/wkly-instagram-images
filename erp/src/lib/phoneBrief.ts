/** 아이폰 홈 화면 브리핑 (2026-11-29 대표 '아이폰에 오늘의 날씨와 오늘의 일정을 브리핑 자료로 노출시켜') — 날씨 + 오늘 내 일정 · AI 없음 */

/** 회사(서울 합정) 기준 — 사람 위치를 묻거나 보내지 않음 */
export const WEATHER_PLACE = '서울 합정'
export const WEATHER_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=37.55&longitude=126.91&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=Asia%2FSeoul&forecast_days=1'

export interface Weather {
  now: number
  hi: number
  lo: number
  /** 오늘 비 · 눈 올 확률 % (없으면 null) */
  rain: number | null
  label: string
  /** 우산 · 눈 같은 한 줄 귀띔 (없으면 '') */
  tip: string
}

/** WMO weather code → 한국어 */
export function weatherLabel(code: number): string {
  if (code === 0) return '맑음'
  if (code === 1) return '대체로 맑음'
  if (code === 2) return '구름 조금'
  if (code === 3) return '흐림'
  if (code === 45 || code === 48) return '안개'
  if (code >= 51 && code <= 57) return '이슬비'
  if (code >= 61 && code <= 67) return '비'
  if (code >= 71 && code <= 77) return '눈'
  if (code >= 80 && code <= 82) return '소나기'
  if (code === 85 || code === 86) return '눈 소나기'
  if (code >= 95) return '천둥 · 번개'
  return '날씨 정보 없음'
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** 받은 값이 모양에 맞을 때만 — 아니면 null (화면은 날씨 줄을 숨김) */
export function parseWeather(json: unknown): Weather | null {
  const j = json as { current?: Record<string, unknown>; daily?: Record<string, unknown[]> } | null
  const now = num(j?.current?.temperature_2m)
  const hi = num(j?.daily?.temperature_2m_max?.[0])
  const lo = num(j?.daily?.temperature_2m_min?.[0])
  const code = num(j?.daily?.weather_code?.[0]) ?? num(j?.current?.weather_code)
  if (now == null || hi == null || lo == null || code == null) return null
  const rain = num(j?.daily?.precipitation_probability_max?.[0])
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86
  const wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95
  const tip = snow ? '눈 소식이 있습니다' : wet || (rain ?? 0) >= 60 ? '우산을 챙기세요' : lo <= -5 ? '많이 춥습니다' : hi >= 33 ? '많이 덥습니다' : ''
  return { now: Math.round(now), hi: Math.round(hi), lo: Math.round(lo), rain: rain == null ? null : Math.round(rain), label: weatherLabel(code), tip }
}

/** 기상청 단기예보(서버 RPC phone_weather) 값 → 화면 값. 모양이 안 맞으면 null */
export function fromKma(json: unknown): Weather | null {
  const j = json as Record<string, unknown> | null
  if (!j || j.source !== 'kma') return null
  const n = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  const now = n(j.now), hi = n(j.hi), lo = n(j.lo)
  if (now == null || hi == null || lo == null) return null
  const pty = String(j.pty ?? '0'), sky = String(j.sky ?? '')
  const label = pty === '1' ? '비' : pty === '2' ? '비 또는 눈' : pty === '3' ? '눈' : pty === '4' ? '소나기' : sky === '1' ? '맑음' : sky === '3' ? '구름 많음' : sky === '4' ? '흐림' : '날씨 정보 없음'
  const rain = n(j.rain)
  const tip = j.snow === true ? '눈 소식이 있습니다' : j.wet === true || (rain ?? 0) >= 60 ? '우산을 챙기세요' : lo <= -5 ? '많이 춥습니다' : hi >= 33 ? '많이 덥습니다' : ''
  return { now: Math.round(now), hi: Math.round(hi), lo: Math.round(lo), rain: rain == null ? null : Math.round(rain), label, tip }
}

export interface BriefTask { id: string; title: string; assignee_id: string | null; due_date: string | null; start_date?: string | null; status: string }
export interface BriefEvent { id: string; title: string; start_date: string; end_date: string; start_time: string | null; done?: boolean }
export interface BriefLine { key: string; time: string; title: string; kind: '일정' | '마감' | '진행' }

/** 오늘 내 일정: 시각 있는 개인 일정 → 종일 일정 → 오늘 마감 할 일 → 오늘 걸친 진행 중 할 일. late = 기한 지난 내 할 일 수 */
export function todayAgenda(tasks: readonly BriefTask[], events: readonly BriefEvent[], meId: string, today: string, max = 4): { lines: BriefLine[]; more: number; late: number } {
  const mine = tasks.filter(t => t.assignee_id === meId && t.status !== '완료')
  const ev = events
    .filter(e => !e.done && e.start_date <= today && (e.end_date || e.start_date) >= today)
    .sort((a, b) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99'))
    .map<BriefLine>(e => ({ key: `e${e.id}`, time: e.start_time ? e.start_time.slice(0, 5) : '종일', title: e.title, kind: '일정' }))
  const due = mine.filter(t => t.due_date === today).map<BriefLine>(t => ({ key: `t${t.id}`, time: '마감', title: t.title, kind: '마감' }))
  const going = mine
    .filter(t => t.due_date !== today && t.start_date && t.start_date <= today && (t.due_date ?? today) > today)
    .map<BriefLine>(t => ({ key: `t${t.id}`, time: '진행', title: t.title, kind: '진행' }))
  const all = [...ev, ...due, ...going]
  return { lines: all.slice(0, max), more: Math.max(0, all.length - max), late: mine.filter(t => t.due_date && t.due_date < today).length }
}

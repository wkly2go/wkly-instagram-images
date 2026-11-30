/** 아이폰 홈 화면 브리핑: 오늘 날씨(서울 합정 · Open-Meteo) + 오늘 내 일정. 읽기만 · AI 없음. */
import { useEffect, useState } from 'react'
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun } from 'lucide-react'
import { useApp } from '../lib/app'
import { Link } from '../lib/router'
import { todayKey } from '../lib/date'
import { fromKma, parseWeather, todayAgenda, WEATHER_PLACE, WEATHER_URL, type BriefEvent, type BriefTask, type Weather } from '../lib/phoneBrief'

const CACHE = 'wkly-phone-weather'
const FRESH_MS = 30 * 60 * 1000

function cached(): { w: Weather; by: string } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(CACHE) ?? 'null') as { at: number; w: Weather; by?: string } | null
    return v && Date.now() - v.at < FRESH_MS ? { w: v.w, by: v.by ?? '' } : null
  } catch { return null }
}

export function PhoneBrief() {
  const { api, me, version } = useApp()
  const [weather, setWeather] = useState<Weather | null>(() => cached()?.w ?? null)
  const [by, setBy] = useState(() => cached()?.by ?? '')
  const [data, setData] = useState<{ tasks: BriefTask[]; events: BriefEvent[] } | null>(null)

  useEffect(() => {
    if (weather) return
    const stop = new AbortController()
    const keep = (w: Weather, by: string) => {
      setWeather(w); setBy(by)
      try { sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), w, by })) } catch { /* private mode */ }
    }
    // 기상청(서버가 받아 둔 값)이 먼저 · 아직 없으면 Open-Meteo
    api.phoneWeather().catch(() => null).then(k => {
      const w = fromKma(k)
      if (w) return keep(w, '기상청')
      if (stop.signal.aborted) return
      return fetch(WEATHER_URL, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
        .then(r => (r.ok ? r.json() : null))
        .then(j => { const o = parseWeather(j); if (o) keep(o, 'Open-Meteo') })
    }).catch(() => { /* no weather line */ })
    return () => stop.abort()
  }, [weather, api])

  useEffect(() => {
    let live = true
    Promise.all([api.listTasks(), api.listPersonalEvents().catch(() => [])])
      .then(([tasks, events]) => { if (live) setData({ tasks, events }) })
      .catch(() => { if (live) setData({ tasks: [], events: [] }) })
    return () => { live = false }
  }, [api, version])

  const agenda = data ? todayAgenda(data.tasks, data.events, me.id, todayKey()) : null
  return (
    <div className="md-brief">
      {weather && <WeatherWidget w={weather} by={by} />}
      {agenda && (
        <Link to="/my" className="md-brief-a" title="개인 업무 열기">
          <strong>오늘 일정{agenda.late > 0 && <i>지연 {agenda.late}</i>}</strong>
          {agenda.lines.map(l => (
            <span key={l.key} className="md-brief-l"><time>{l.time}</time><span>{l.title}</span></span>
          ))}
          {agenda.lines.length === 0 && <span className="md-brief-l"><span>오늘 잡힌 일정이 없습니다</span></span>}
          {agenda.more > 0 && <span className="md-brief-l"><span>외 {agenda.more}건</span></span>}
        </Link>
      )}
    </div>
  )
}

/** 아이폰 날씨 위젯 꼴: 하늘색 바탕 · 지역 · 큰 기온 · 날씨 그림 · 최고/최저 (2026-11-29 대표 '날씨는 아이폰과 같은 ui') */
function WeatherWidget({ w, by }: { w: Weather; by: string }) {
  const hour = new Date().getHours()
  const night = hour < 6 || hour >= 19
  const l = w.label
  const sky = /비|소나기|이슬비|천둥/.test(l) ? 'rain' : /눈/.test(l) ? 'snow' : /흐림|안개|구름 많음/.test(l) ? 'gray' : night ? 'night' : 'clear'
  const Icon = /천둥/.test(l) ? CloudLightning : /눈/.test(l) ? CloudSnow : /이슬비/.test(l) ? CloudDrizzle : /비|소나기/.test(l) ? CloudRain : /안개/.test(l) ? CloudFog : /흐림|구름 많음/.test(l) ? Cloud : /구름 조금|대체로/.test(l) ? CloudSun : night ? Moon : Sun
  return (
    <div className={`md-wx md-wx-${sky}`} title={`${WEATHER_PLACE} 기준${by ? ` · ${by}` : ''}`}>
      <div className="md-wx-l">
        <span className="md-wx-city">{WEATHER_PLACE}</span>
        <b className="md-wx-now">{w.now}°</b>
      </div>
      <div className="md-wx-r">
        <Icon size={26} aria-hidden="true" />
        <span>{l}</span>
        <span>최고:{w.hi}° 최저:{w.lo}°</span>
        {(w.tip || w.rain != null) && <span className="md-wx-tip">{w.tip || `강수 확률 ${w.rain}%`}</span>}
      </div>
    </div>
  )
}

/** 아이폰 홈 화면 브리핑: 오늘 날씨(서울 합정 · Open-Meteo) + 오늘 내 일정. 읽기만 · AI 없음. */
import { useEffect, useState } from 'react'
import { useApp } from '../lib/app'
import { Link } from '../lib/router'
import { todayKey } from '../lib/date'
import { parseWeather, todayAgenda, WEATHER_PLACE, WEATHER_URL, type BriefEvent, type BriefTask, type Weather } from '../lib/phoneBrief'

const CACHE = 'wkly-phone-weather'
const FRESH_MS = 30 * 60 * 1000

function cached(): Weather | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(CACHE) ?? 'null') as { at: number; w: Weather } | null
    return v && Date.now() - v.at < FRESH_MS ? v.w : null
  } catch { return null }
}

export function PhoneBrief() {
  const { api, me, version } = useApp()
  const [weather, setWeather] = useState<Weather | null>(cached)
  const [data, setData] = useState<{ tasks: BriefTask[]; events: BriefEvent[] } | null>(null)

  useEffect(() => {
    if (weather) return
    const stop = new AbortController()
    fetch(WEATHER_URL, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        const w = parseWeather(j)
        if (!w) return
        setWeather(w)
        try { sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), w })) } catch { /* private mode */ }
      })
      .catch(() => { /* no weather line */ })
    return () => stop.abort()
  }, [weather])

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
      {weather && (
        <p className="md-brief-w" title={`${WEATHER_PLACE} 기준 · Open-Meteo`}>
          <b>{weather.now}°</b>
          <span>{WEATHER_PLACE} · {weather.label} · 최고 {weather.hi}° / 최저 {weather.lo}°{weather.rain != null ? ` · 비 ${weather.rain}%` : ''}</span>
          {weather.tip && <em>{weather.tip}</em>}
        </p>
      )}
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

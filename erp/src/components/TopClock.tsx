// Top-bar weather + clock (2026-11-30 대표 '상단 네비게이션에 날씨도 연동시키고 시간도 연동시켜').
// Same source as the briefing: 기상청 (server-collected) first, Open-Meteo otherwise · fixed place 서울 합정 ·
// shares the 30-minute sessionStorage cache with PhoneBrief. Loaded after the first screen (lazy).
import { useEffect, useState } from 'react'
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun } from 'lucide-react'
import { useApp } from '../lib/app'
import { fromKma, parseWeather, WEATHER_PLACE, WEATHER_URL, type Weather } from '../lib/phoneBrief'
import './TopClock.css'

const CACHE = 'wkly-phone-weather'
const FRESH_MS = 30 * 60 * 1000
const DAY = ['일', '월', '화', '수', '목', '금', '토']

function cached(): { w: Weather; by: string } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(CACHE) ?? 'null') as { at: number; w: Weather; by?: string } | null
    return v && Date.now() - v.at < FRESH_MS ? { w: v.w, by: v.by ?? '' } : null
  } catch { return null }
}

function iconFor(label: string, night: boolean) {
  return /천둥/.test(label) ? CloudLightning : /눈/.test(label) ? CloudSnow : /이슬비/.test(label) ? CloudDrizzle : /비|소나기/.test(label) ? CloudRain : /안개/.test(label) ? CloudFog : /흐림|구름 많음/.test(label) ? Cloud : /구름 조금|대체로/.test(label) ? CloudSun : night ? Moon : Sun
}

export default function TopClock() {
  const { api } = useApp()
  const [now, setNow] = useState(() => new Date())
  const [wx, setWx] = useState<{ w: Weather; by: string } | null>(() => cached())

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    let alive = true
    const load = () => {
      const c = cached()
      if (c) { setWx(c); return }
      const keep = (w: Weather, by: string) => {
        if (!alive) return
        setWx({ w, by })
        try { sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), w, by })) } catch { /* private mode */ }
      }
      api.phoneWeather().catch(() => null).then(k => {
        const w = fromKma(k)
        if (w) return keep(w, '기상청')
        return fetch(WEATHER_URL, { credentials: 'omit', referrerPolicy: 'no-referrer' })
          .then(r => (r.ok ? r.json() : null))
          .then(j => { const o = parseWeather(j); if (o) keep(o, 'Open-Meteo') })
      }).catch(() => { /* no weather — the clock still shows */ })
    }
    load()
    const t = window.setInterval(load, FRESH_MS)
    return () => { alive = false; window.clearInterval(t) }
  }, [api])

  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const night = now.getHours() < 6 || now.getHours() >= 19
  const Icon = wx ? iconFor(wx.w.label, night) : null
  return (
    <span className="top-clock" title={wx ? `${WEATHER_PLACE} · ${wx.w.label} · 최고 ${wx.w.hi}° 최저 ${wx.w.lo}°${wx.by ? ` · ${wx.by}` : ''}` : '날씨를 받지 못했습니다'}>
      {wx && Icon && (
        <span className="top-clock-wx">
          <Icon size={16} aria-hidden="true" />
          <b>{wx.w.now}°</b>
        </span>
      )}
      <span className="top-clock-date">{now.getMonth() + 1}.{now.getDate()} ({DAY[now.getDay()]})</span>
      <time className="top-clock-time" dateTime={now.toISOString()}>{hh}:{mm}</time>
    </span>
  )
}

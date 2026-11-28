// Media deck rules (2026-11-28 대표 지시 '채팅방 자리에 유튜브 · 인스타그램 · 틱톡을 볼 수 있는 화면 · 아이폰 크기 · 아이패드 · 맥북 13인치 스위치').
// Turns a pasted link into an official embed address. Only the platforms' own embed players are used.

export type Platform = 'youtube' | 'instagram' | 'tiktok'
export type Media = { platform: Platform; id: string; url: string; embed: string; thumb: string | null; title?: string; channel?: string; views?: number | null; short?: boolean }

export const PLATFORM_LABEL: Record<Platform, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }

/** Screen sizes in CSS points (portrait iPhone / iPad, landscape MacBook 13). */
export const DEVICES = {
  iphone: { label: 'iPhone', w: 393, h: 852 },
  ipad: { label: 'iPad', w: 820, h: 1180 },
  mac: { label: 'MacBook 13', w: 1470, h: 956 },
} as const
export type Device = keyof typeof DEVICES

const YT_ID = /^[A-Za-z0-9_-]{11}$/

/** Parse a YouTube, Instagram or TikTok link. Returns null for anything else. */
export function parseMedia(raw: string): Media | null {
  const text = raw.trim()
  if (!text) return null
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^(www|m|mobile)\./, '').toLowerCase()
  const parts = u.pathname.split('/').filter(Boolean)

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    let id = ''
    if (host === 'youtu.be') id = parts[0] ?? ''
    else if (parts[0] === 'watch') id = u.searchParams.get('v') ?? ''
    else if (['shorts', 'embed', 'live', 'v'].includes(parts[0] ?? '')) id = parts[1] ?? ''
    if (!YT_ID.test(id)) return null
    return { platform: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}`, embed: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0`, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }
  }

  if (host === 'instagram.com') {
    const i = parts.findIndex(p => p === 'p' || p === 'reel' || p === 'reels' || p === 'tv')
    const id = i >= 0 ? parts[i + 1] ?? '' : ''
    if (!/^[A-Za-z0-9_-]{5,40}$/.test(id)) return null
    const kind = parts[i] === 'p' ? 'p' : 'reel'
    return { platform: 'instagram', id, url: `https://www.instagram.com/${kind}/${id}/`, embed: `https://www.instagram.com/${kind}/${id}/embed/`, thumb: null }
  }

  if (host === 'tiktok.com') {
    const i = parts.indexOf('video')
    const id = i >= 0 ? parts[i + 1] ?? '' : parts[0] === 'embed' ? parts.at(-1) ?? '' : ''
    if (!/^\d{8,25}$/.test(id)) return null
    const user = parts[0]?.startsWith('@') ? parts[0] : '@'
    return { platform: 'tiktok', id, url: `https://www.tiktok.com/${user}/video/${id}`, embed: `https://www.tiktok.com/player/v1/${id}?music_info=1&description=1`, thumb: null }
  }
  return null
}

/** Every supported link in a text (trend reports), first occurrence only, in order. */
export function mediaInText(text: string, limit = 30): Media[] {
  const out: Media[] = []
  const seen = new Set<string>()
  for (const m of text.matchAll(/https?:\/\/[^\s)\]>"'|]+/g)) {
    const media = parseMedia(m[0])
    if (!media) continue
    const key = `${media.platform}:${media.id}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(media)
    if (out.length >= limit) break
  }
  return out
}

/** Fit a device screen into the space available (scale ≤ 1). */
export function fitScale(device: Device, boxW: number, boxH: number): number {
  const d = DEVICES[device]
  if (boxW <= 0 || boxH <= 0) return 1
  return Math.min(1, boxW / d.w, boxH / d.h)
}


export type PopularRow = { platform: string; url: string; title: string; channel: string; views: number | null; is_short?: boolean }

/** Korea popular list first (shorts before long videos, order kept), then links from our research text; no duplicates. */
export function mergePopular(rows: PopularRow[], researchText: string, limit = 120): Media[] {
  const out: Media[] = []
  const seen = new Set<string>()
  const push = (m: Media | null) => {
    if (!m || out.length >= limit) return
    const key = `${m.platform}:${m.id}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(m)
  }
  const sorted = [...rows.filter(r => r.is_short !== false), ...rows.filter(r => r.is_short === false)]
  for (const r of sorted) {
    const m = parseMedia(r.url)
    if (m && m.platform === r.platform) push({ ...m, title: r.title || undefined, channel: r.channel || undefined, views: r.views, short: r.is_short !== false })
  }
  for (const m of mediaInText(researchText, limit)) push({ ...m, short: m.platform !== 'youtube' })
  return out
}

/** Phone feed for one platform: vertical short videos only when there are any (쇼츠 · 릴스 중심), otherwise whatever we have. */
export function phoneFeed(all: Media[], platform: Platform): Media[] {
  const mine = all.filter(m => m.platform === platform)
  const shorts = mine.filter(m => m.short)
  return shorts.length > 0 ? shorts : mine
}

/** 12345678 → '1,235만', 5400 → '5,400' */
export function viewsLabel(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, '')}억`
  if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString('ko-KR')}만`
  return n.toLocaleString('ko-KR')
}


/** Our own channels, shown inside the phone screen (2026-11-28 대표 '우리 계정으로 바로 연결되는 아이콘'). Official embed pages only.
 *  TikTok stays empty until the company handle is known — never guess a handle. */
export const OUR_ACCOUNTS: Record<Platform, { name: string; embed: string } | null> = {
  youtube: { name: '@WKLY-MAGAZINE', embed: 'https://www.youtube-nocookie.com/embed/videoseries?list=UUITLe5OTpW8s3Y9iAmDYqEw&playsinline=1&rel=0' },
  instagram: { name: '@theweekly_magazine', embed: 'https://www.instagram.com/theweekly_magazine/embed/' },
  tiktok: null,
}

// 아티스트 일정 통신 (DB 20270102080000_artist_schedule · 서버 함수 artist-schedule). 화면을 열 때만 불러온다
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import { addDays, todayKey, weekday } from '../date'
import type { StarPerson, StarRow, StarSource } from './stars'

export type NewSource = Pick<StarSource, 'name' | 'url' | 'owner' | 'kind' | 'who' | 'agency' | 'sport'>
export type PersonInput = Pick<StarPerson, 'name' | 'alt' | 'kind' | 'agency' | 'sport' | 'active'> & { id?: string }
export interface StarApi {
  load(): Promise<{ sources: StarSource[]; people: StarPerson[]; rows: StarRow[] }>
  /** 8분 안에 본 곳은 건너뜀 */
  gather(): Promise<{ ok: number; tried: number }>
  addSource(s: NewSource): Promise<void>
  useSource(id: string, enabled: boolean): Promise<void>
  savePerson(p: PersonInput): Promise<void>
  hide(ids: string[], hidden: boolean): Promise<void>
}
const PAGE = 1000
export function createStarApi(sb: SupabaseClient): StarApi {
  const ok = <T>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data as T }
  return {
    async load() {
      const rows: StarRow[] = [], people: StarPerson[] = [], yesterday = addDays(todayKey(), -1)
      const sources = ok<StarSource[]>(await sb.from('star_sources').select('*').order('created_at').order('id').limit(100))
      for (let at = 0; ; at += PAGE) { const got = ok<StarPerson[]>(await sb.from('star_people').select('id,name,alt,kind,agency,sport,active,by_hand').order('name').order('id').range(at, at + PAGE - 1)); people.push(...got); if (got.length < PAGE) break }
      for (let at = 0; ; at += PAGE) { const got = ok<StarRow[]>(await sb.from('star_events').select('id,source_id,who,kind,agency,sport,cat,title,starts_on,ends_on,time,place,home,detail,url,hidden,changed_at,gone_at').gte('ends_on', yesterday).order('starts_on').order('id').range(at, at + PAGE - 1)); rows.push(...got); if (got.length < PAGE) break }
      return { sources, people, rows }
    },
    async gather() {
      const { data, error } = await sb.functions.invoke('artist-schedule', { body: { action: 'now' } })
      const d = (data ?? await (error?.context as Response | undefined)?.json?.().catch(() => null)) as { ok: number; tried: number; error?: string } | null
      if (error || !d || d.error) throw new ApiError(d?.error ?? '일정을 모으지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
      return d
    },
    async addSource(s) { ok(await sb.rpc('star_source_save', { p: s })) },
    async useSource(id, enabled) { ok(await sb.rpc('star_source_save', { p: { id, enabled } })) },
    async savePerson(p) { ok(await sb.rpc('star_person_save', { p })) },
    async hide(ids, hidden) { ok(await sb.rpc('star_event_hide', { p_ids: ids, p_hidden: hidden })) },
  }
}

/** 체험 모드: 지어낸 이름과 일정. 실제 인물이나 회사가 아님 */
export function demoStars(): StarApi {
  const today = todayKey(), now = new Date().toISOString(), friday = [...Array(7).keys()].map(n => addDays(today, n + 1)).find(d => weekday(d) === '금')!
  const source = (id: string, name: string, owner: StarSource['owner'], more: Partial<StarSource> = {}): StarSource => ({ id, name, url: `https://example.com/${id}.ics`, link: 'https://example.com', about: '체험용으로 지어낸 일정', parser: 'ics', owner, kind: '아이돌', who: '', agency: '', sport: '', enabled: true, checked_at: now, ok_at: now, count: 3, note: '', ...more })
  const sources = [source('demo-official', '[예시] 소속사 공식', '공식'), source('demo-list', '[예시] 일정 모음', '모음'), source('demo-fan', '[예시] 팬 캘린더', '팬'), source('demo-base', '[예시] 야구 전 경기', '팬', { sport: '야구', kind: '스포츠 스타' }), source('demo-off', '[예시] 막힌 사이트', '팬', { ok_at: null, count: null, note: '사이트가 답하지 않았습니다.' })]
  const person = (name: string, kind: StarPerson['kind'], agency: string, sport = ''): StarPerson => ({ id: crypto.randomUUID(), name, alt: '', kind, agency, sport, active: true, by_hand: false })
  const people = [person('예시그룹', '아이돌', '[예시] 가나기획'), person('예시솔로', '솔로 가수', '[예시] 가나기획'), person('예시배우', '배우', '[예시] 다라액터스'), person('예시선수', '스포츠 스타', '예시곰', '야구')]
  const row = (source_id: string, who: string, kind: StarRow['kind'], agency: string, cat: StarRow['cat'], title: string, day: number | string, more: Partial<StarRow> = {}): StarRow => { const starts_on = typeof day === 'string' ? day : addDays(today, day); return { id: crypto.randomUUID(), source_id, who, kind, agency, sport: '', cat, title: `[예시] ${title}`, starts_on, ends_on: starts_on, time: '', place: '', home: null, detail: '', url: 'https://example.com', hidden: false, changed_at: null, gone_at: null, ...more } }
  const rows = [
    row('demo-official', '예시그룹', '아이돌', '[예시] 가나기획', '팝업·전시', '예시그룹 새 앨범 팝업', addDays(friday, -2), { ends_on: addDays(friday, 9), place: '서울 성수', home: true }),
    row('demo-official', '예시그룹', '아이돌', '[예시] 가나기획', '공연', '예시그룹 서울 공연', 12, { ends_on: addDays(today, 13), time: '18:00', place: '서울 예시홀', home: true }),
    row('demo-list', '예시그룹', '아이돌', '[예시] 가나기획', '공연', '예시그룹 콘서트', 12, { place: '서울 예시홀', home: true }),
    row('demo-list', '예시솔로', '솔로 가수', '[예시] 가나기획', '발매', '예시솔로 싱글 발매', 6),
    row('demo-list', '예시솔로', '솔로 가수', '[예시] 가나기획', '팬미팅', '예시솔로 팬미팅', 20, { time: '17:00', place: '서울 예시극장', home: true }),
    row('demo-list', '예시배우', '배우', '[예시] 다라액터스', '개봉·첫 방송', '영화 예시 개봉', 9),
    row('demo-fan', '예시밴드', '내한 아티스트', '', '공연', '예시밴드 내한 공연', 16, { time: '19:30', place: '서울 예시라이브', home: true }),
    row('demo-base', '', '스포츠 스타', '', '경기', '예시용 vs 예시곰', 15, { sport: '야구', time: '18:30', place: '예시야구장', home: true, title: '예시용 vs 예시곰' }),
  ]
  return {
    async load() { return structuredClone({ sources, people, rows }) },
    async gather() { return { ok: 0, tried: 0 } },
    async addSource(s) { if (sources.some(x => x.url === s.url)) throw new ApiError('이미 모으고 있는 주소입니다.'); sources.push(source(crypto.randomUUID(), s.name, s.owner, { ...s, checked_at: null, ok_at: null, count: null })) },
    async useSource(id, enabled) { sources.find(s => s.id === id)!.enabled = enabled },
    async savePerson(p) {
      if (people.some(x => x.id !== p.id && x.name === p.name && x.sport === p.sport)) throw new ApiError('이미 있는 이름입니다.')
      const had = people.find(x => x.id === p.id)
      if (had) Object.assign(had, p, { by_hand: true }); else people.push({ ...p, id: crypto.randomUUID(), by_hand: true })
    },
    async hide(ids, hidden) { for (const r of rows) if (ids.includes(r.id)) r.hidden = hidden },
  }
}

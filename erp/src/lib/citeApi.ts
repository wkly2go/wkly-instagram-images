// 인용 관리 (DB 20261226160000_citations · 서버 함수 cite-sync)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { CiteDay, CiteLang, CiteLook, CiteMention, CiteOutlet, CiteSetup, CiteStatus } from './cite'

export type NewMention = Pick<CiteMention, 'url' | 'media' | 'title' | 'abroad' | 'how'> & { seen_on: string }
export interface CiteApi {
  citeDay(): Promise<CiteDay | null>
  citeStatus(): Promise<CiteStatus>
  listCiteMentions(): Promise<CiteMention[]>
  listCiteOutlets(): Promise<CiteOutlet[]>
  /** 주소 하나를 열어 제목 · 매체 · 더위클리 링크가 있는지만 본다 (저장하지 않음) */
  lookCitation(url: string): Promise<CiteLook>
  addCiteMention(m: NewMention): Promise<void>
  setCiteMention(id: string, patch: Partial<Pick<CiteMention, 'media' | 'title' | 'abroad' | 'how' | 'status'>>): Promise<void>
  addCiteOutlet(o: { name: string; abroad: boolean; lang: CiteLang; contact_url: string | null }): Promise<void>
  setCiteOutlet(id: string, patch: Partial<Pick<CiteOutlet, 'status' | 'sent_on' | 'followed_on' | 'note' | 'contact_url'>>): Promise<void>
  setCiteSetup(patch: CiteSetup): Promise<void>
}

export function createSupabaseCiteApi(sb: SupabaseClient): CiteApi {
  const ok = <T>(r: { data: unknown; error: { message: string; code?: string } | null }) => { if (r.error) throw new ApiError(r.error.code === '23505' ? '이미 목록에 있습니다.' : r.error.message); return r.data as T }
  const all = async <T>(table: string, cols: string, by: string, ascending: boolean) => {
    const out: T[] = []
    for (let from = 0; ; from += 1000) {
      const part = ok<T[]>(await sb.from(table).select(cols).order(by, { ascending, nullsFirst: false }).order('id').range(from, from + 999))
      out.push(...part)
      if (part.length < 1000) return out
    }
  }
  return {
    async citeDay() { return ok<{ data: CiteDay } | null>(await sb.from('cite_days').select('data').order('day', { ascending: false }).limit(1).maybeSingle())?.data ?? null },
    async citeStatus() { return ok<CiteStatus | null>(await sb.rpc('cite_status')) ?? { setup: {}, info: null } },
    listCiteMentions: () => all<CiteMention>('cite_mentions', 'id,url,media,title,abroad,how,status,found_by,seen_on,alive', 'seen_on', false),
    listCiteOutlets: () => all<CiteOutlet>('cite_outlets', 'id,name,abroad,lang,why,proof_url,contact_url,rank,status,sent_on,followed_on,note', 'rank', true),
    async lookCitation(url) {
      const { data, error } = await sb.functions.invoke('cite-sync', { body: { action: 'look', url } })
      if (!error) return data as CiteLook
      const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
      throw new ApiError(said?.error ?? '확인하지 못했습니다. 잠시 뒤 다시 해 주세요.')
    },
    async addCiteMention(m) { ok(await sb.from('cite_mentions').insert({ ...m, status: '인용' })) },
    async setCiteMention(id, patch) { ok(await sb.from('cite_mentions').update(patch).eq('id', id)) },
    async addCiteOutlet(o) { ok(await sb.from('cite_outlets').insert(o)) },
    async setCiteOutlet(id, patch) { ok(await sb.from('cite_outlets').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)) },
    async setCiteSetup(patch) { ok(await sb.rpc('cite_setup', { p: patch })) },
  }
}

/** 체험 모드 — 아무 사이트도 열지 않는다. 숫자는 2026-12-26 홈페이지 기록과 같은 모양의 본보기 */
export function createDemoCiteApi(): CiteApi {
  const ago = (n: number) => new Date(Date.now() - n * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })
  const post = (board: string, idx: number, title: string, ai: number, num: boolean, dated: boolean, src: boolean, d = 5) => ({ board, idx, title, at: ago(d), ai, num, dated, src })
  const day: CiteDay = {
    day: ago(0),
    ai: [62, 41, 55, 48, 43, 75, 54, 43, 54, 50, 73, 100, 77, 30].flatMap((n, i) => [{ d: ago(13 - i), who: 'ChatGPT', n }, ...(i % 3 ? [] : [{ d: ago(13 - i), who: 'Gemini', n: 2 }])]),
    popups: { from: ago(89), n: 285, median: 14, short: 67, friday: 93, areas: [{ area: '성수', n: 87, median: 14 }, { area: '홍대', n: 61, median: 14 }, { area: '여의도', n: 53, median: 13 }] },
    scenes: { n: 168, photo: 142, facade: 145, desk: 75, event: 130 }, fees: { n: 44, fee: 14 },
    posts: [
      post('schedule', 1, '캐릭터 물음표 상점 팝업', 89, true, true, true, 36), post('schedule', 2, '겨울 마을 팝업 @성수', 43, true, true, false, 10), post('space', 3, '성수 1층 통유리 전시 대관', 9, true, false, false, 45),
      post('interview', 4, '용산 팝업의 필름 카메라와 블라인드 키링 인터뷰', 3, false, false, false, 4), post('trend', 5, '연말 포토부스 줄이 길어진 까닭', 2, true, false, true, 2), post('interview', 6, '손님이 직접 고르는 계산대를 만든 사람들', 0, false, false, false, 7),
      post('trend', 7, '책을 권하는 팝업: 기분, 시각, 한 문장으로 고른다', 0, true, true, false, 9), post('interview', 8, '첫 팝업을 연 향수 브랜드 대표 인터뷰', 0, true, false, false, 12)],
  }
  const m = (id: string, media: string, title: string | null, x: Partial<CiteMention>): CiteMention => ({ id, media, title, url: `https://example.com/${id}`, abroad: false, how: '링크', status: '인용', found_by: '직접', seen_on: ago(1), alive: true, ...x })
  const mentions: CiteMention[] = [
    m('m1', '팝업 안내 사이트(영어)', 'Holiday pop-up in Seongsu', { abroad: true }),
    m('m2', '지역 신문', '연말 성수 팝업, 평균 두 주 연다', { how: null, status: '확인 필요', found_by: '기사 검색', alive: null }),
    m('m3', 'travel-example.com', null, { abroad: true, status: '확인 필요', found_by: '방문 기록', alive: null, seen_on: ago(3) }),
  ]
  const o = (id: string, name: string, rank: number, lang: CiteLang, why: string, x: Partial<CiteOutlet> = {}): CiteOutlet => ({ id, name, rank, lang, why, abroad: lang !== 'ko', proof_url: 'https://example.com/', contact_url: null, status: '후보', sent_on: null, followed_on: null, note: null, ...x })
  const outlets: CiteOutlet[] = [
    o('o1', '팝업 안내 사이트(영어)', 1, 'en', '이미 더위클리 링크를 출처로 씀. 영문 이름을 바로잡을 것'), o('o2', '외국인 여행 안내', 1, 'en', '팝업 계정을 추천하는 글에 더위클리가 없음', { status: '보냄', sent_on: ago(5) }),
    o('o3', '경제 신문', 2, 'ko', '팝업 리포트 숫자를 기사로 씀'), o('o4', '경제 주간지', 2, 'ko', '성수 대관료를 출처 없이 적음. 공간 숫자가 필요한 곳'), o('o5', '일본 유통 뉴스', 2, 'ja', '국내 팝업 리포트를 일본어 기사로 옮김'), o('o6', '대만 여행 매체', 3, 'zh-tw', '서울 겨울 팝업 목록을 매주 올림'),
  ]
  const setup: CiteSetup = {}
  const one = <T extends { id: string }>(list: T[], id: string) => { const r = list.find(x => x.id === id); if (!r) throw new ApiError('목록에 없습니다.'); return r }
  return {
    async citeDay() { return structuredClone(day) },
    async citeStatus() { return { setup: { ...setup }, info: { ran_at: new Date().toISOString(), home: { ok: true, added: 1 }, news: { ok: true, added: 1 }, recheck: { ok: true } } } },
    async listCiteMentions() { return structuredClone(mentions) },
    async listCiteOutlets() { return structuredClone(outlets) },
    async lookCitation(url) { if (!/^https:\/\//.test(url)) throw new ApiError('https로 시작하는 공개 주소만 확인할 수 있습니다.'); return { url, media: new URL(url).hostname.replace(/^www\./, ''), title: '체험 모드에서는 주소를 열지 않습니다', abroad: true, how: '링크' } },
    async addCiteMention(x) { if (mentions.some(y => y.url === x.url)) throw new ApiError('이미 목록에 있습니다.'); mentions.unshift({ ...x, id: `m${Date.now()}`, status: '인용', found_by: '직접', alive: null }) },
    async setCiteMention(id, p) { Object.assign(one(mentions, id), p) },
    async addCiteOutlet(x) { if (outlets.some(y => y.name === x.name)) throw new ApiError('이미 목록에 있습니다.'); outlets.push({ ...o(`o${Date.now()}`, x.name, 3, x.lang, ''), abroad: x.abroad, contact_url: x.contact_url, proof_url: null }) },
    async setCiteOutlet(id, p) { Object.assign(one(outlets, id), p) },
    async setCiteSetup(p) { Object.assign(setup, p) },
  }
}

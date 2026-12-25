// 뉴스레터 통신 (DB 20261225210000_newsletters · 서버 함수 letter-week)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { LetterDoc, LetterWeek } from './letter'

export interface LetterRow { /** 발행일 */ id: string; doc: LetterDoc; revision: number; review_id: string | null; /** 검수에 보낸 그때의 글 */ sent_doc: LetterDoc | null; updated_at: string }
export type LetterHead = Pick<LetterRow, 'id' | 'review_id' | 'updated_at'> & { subject: string }
export interface LetterApi {
  listLetters(): Promise<LetterHead[]>
  letter(id: string): Promise<LetterRow | null>
  letterOfReview(review: string): Promise<LetterRow | null>
  /** 새 저장 번호를 돌려줌. 처음은 revision 0. 그사이 남이 고쳤으면 오류 */
  saveLetter(id: string, revision: number, doc: LetterDoc): Promise<number>
  linkLetter(id: string, review: string, doc: LetterDoc): Promise<void>
  /** 그 기간에 홈페이지에 새로 올라온 것 */
  letterWeek(from: string, to: string): Promise<LetterWeek>
}
const COLS = 'id,doc,revision,review_id,sent_doc,updated_at'

export function createSupabaseLetterApi(sb: SupabaseClient): LetterApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  return {
    async listLetters() { return (ok(await sb.from('newsletters').select('id,review_id,updated_at,subject:doc->>subject').order('id', { ascending: false }).limit(60)) ?? []) as unknown as LetterHead[] },
    async letter(id) { return ok(await sb.from('newsletters').select(COLS).eq('id', id).maybeSingle()) as unknown as LetterRow | null },
    async letterOfReview(id) { return ok(await sb.from('newsletters').select(COLS).eq('review_id', id).maybeSingle()) as unknown as LetterRow | null },
    async saveLetter(id, revision, doc) { return ok(await sb.rpc('newsletter_save', { p_id: id, p_revision: revision, p_doc: doc })) as number },
    async linkLetter(id, review, doc) { ok(await sb.rpc('newsletter_sent', { p_id: id, p_review: review, p_doc: doc })) },
    async letterWeek(from, to) {
      const { data, error } = await sb.functions.invoke('letter-week', { body: { from, to } })
      const d = data as (LetterWeek & { error?: string }) | null
      if (error || !d || d.error) throw new ApiError(d?.error ?? '홈페이지 글을 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
      return { ...d, sources: d.sources ?? [] }
    },
  }
}

/** 체험 모드 — 메모리에서만. 글과 그림은 지어낸 예시 */
export function createDemoLetterApi(): LetterApi {
  const rows: LetterRow[] = []
  const find = (id: string) => rows.find(x => x.id === id)
  const pic = (label: string, tone: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="${tone}"/><text x="400" y="510" font-size="60" text-anchor="middle" font-family="sans-serif" fill="#333">${label}</text></svg>`)}`
  return {
    async listLetters() { return rows.map(r => ({ id: r.id, review_id: r.review_id, updated_at: r.updated_at, subject: r.doc.subject })).sort((a, b) => b.id.localeCompare(a.id)) },
    async letter(id) { return structuredClone(find(id) ?? null) },
    async letterOfReview(id) { return structuredClone(rows.find(x => x.review_id === id) ?? null) },
    async saveLetter(id, revision, doc) {
      const r = find(id), updated_at = new Date().toISOString()
      if ((r?.revision ?? 0) !== revision) throw new ApiError('그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.')
      if (r) Object.assign(r, { doc: structuredClone(doc), revision: revision + 1, updated_at })
      else rows.push({ id, doc: structuredClone(doc), revision: 1, review_id: null, sent_doc: null, updated_at })
      return revision + 1
    },
    async linkLetter(id, review, doc) { Object.assign(find(id)!, { review_id: review, sent_doc: structuredClone(doc) }) },
    async letterWeek(from, to) {
      const post = (idx: number, kind: LetterWeek['posts'][number]['kind'], title: string, category: string, summary: string, tone: string) => ({ idx: `9000${idx}`, kind, title, category, url: `https://www.thewklyn.com/trend/?bmode=view&idx=9000${idx}`, photo: pic(category, tone), summary, start: from, end: to, at: to })
      return {
        readers: 0, sources: [{ source: 'report', n: 4, ok: 1, week: 1 }, { source: 'link-instagram', n: 2, ok: 2, week: 2 }, { source: 'main', n: 1, ok: 0, week: 0 }],
        posts: [
          post(1, 'item', '[예시] 오브제 위크 성수 팝업', '외부파사드', 'Objet Week흰 벽과 아치 입구건물 앞에 흰 벽을 세웠다. 입구 옆에 대기 줄 자리를 두었다. 사진: 더위클리 촬영.', '#d9d9d6'),
          post(2, 'item', '[예시] 플랜트 하우스 잠실 팝업', 'VMD', 'Plant House바퀴 달린 진열 선반선반마다 바퀴를 달았다. 진열을 바꿀 때 집기를 통째로 옮긴다. 사진: 더위클리 촬영.', '#c9ccd2'),
          post(3, 'trend', '[예시] 순서대로 여는 방: 미션으로 나눈 동선', '트랜드 리포트', 'TREND REPORT✔ What?방문객은 미션을 풀고 다음 구역으로 지나간다. 단계마다 머무는 시간이 정해져 있다.#예시', '#dfe1e5'),
          post(4, 'interview', '[예시] 종이 연구소 인터뷰', '라이프스타일', '📢 브랜드 담당자의 한 마디“철수 시간을 먼저 정하고 집기를 만들었습니다.”*서면 인터뷰입니다.', '#cfcfca'),
          post(5, 'interview', '[예시] 작은 빵집 인터뷰', 'F&B', '📢 브랜드 담당자의 한 마디“반입 시간에 맞춰 설치 순서를 나눴습니다.”*서면 인터뷰입니다.', '#d5d9de'),
          post(6, 'space', '[예시] 화이트 홀', '홍대&신촌', 'VENUE화이트 홀▪ 공간 특이 사항: 독립 건물 1층, 이동식 가벽 2 [hall]', '#e4e4e0'),
        ],
        popups: [{ idx: '90011', title: '[예시] 겨울 문구 팝업', url: 'https://www.thewklyn.com/schedule/?bmode=view&idx=90011', summary: '위치서울 성동구 연무장길 1네이버 지도 바로가기', start: to, end: null }, { idx: '90012', title: '[예시] 주말 책방 팝업', url: 'https://www.thewklyn.com/schedule/?bmode=view&idx=90012', summary: '위치서울 마포구 양화로 1네이버 지도 바로가기', start: from, end: to }],
      }
    },
  }
}

// 뉴스레터 통신 (DB 20261225210000_newsletters · 서버 함수 letter-week)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { LetterDoc, LetterWeek } from './letter'
import type { LetterReaders, LetterSend } from './letterSend'

export interface LetterRow { /** 발행일 */ id: string; doc: LetterDoc; revision: number; review_id: string | null; /** 배포로 보낸 그때의 글 */ sent_doc: LetterDoc | null; updated_at: string }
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
  letterSend(issue: string): Promise<LetterSend | null>
  letterReaders(issue: string): Promise<LetterReaders>
  /** 관리자가 본 글 그대로(hash) 월요일 오전 10시에 보내도록 예약 */
  bookLetter(issue: string, review: string, version: number, hash: string): Promise<void>
  cancelLetter(issue: string): Promise<void>
}
const COLS = 'id,doc,revision,review_id,sent_doc,updated_at'

export function createSupabaseLetterApi(sb: SupabaseClient): LetterApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  const call = async <T>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.functions.invoke('letter-send', { body })
    // 거절한 까닭은 답 안에 있음
    const d = (data ?? await (error?.context as Response | undefined)?.json?.().catch(() => null)) as (T & { error?: string }) | null
    if (error || !d || d.error) throw new ApiError(d?.error ?? '처리하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
    return d
  }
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
    async letterSend(issue) { return ok(await sb.from('letter_sends').select('issue,review_id,version,status,approved_at,sent,failed,note').eq('issue', issue).maybeSingle()) as unknown as LetterSend | null },
    async letterReaders(issue) { return call<LetterReaders>({ action: 'count', issue }) },
    async bookLetter(issue, review, version, hash) { await call({ action: 'approve', issue, review, version, hash }) },
    async cancelLetter(issue) { ok(await sb.rpc('letter_send_cancel', { p_issue: issue })) },
  }
}

/** 체험 모드 — 메모리에서만. 글과 그림은 지어낸 예시 */
export function createDemoLetterApi(approve: (review: string, version: number) => Promise<void> = async () => undefined): LetterApi {
  const rows: LetterRow[] = [], sends: LetterSend[] = []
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
    async linkLetter(id, review, doc) { Object.assign(find(id)!, { review_id: review, sent_doc: structuredClone(doc) }); const s = sends.find(x => x.issue === id && x.status === '예약'); if (s) Object.assign(s, { status: '취소', note: '확인한 뒤 내용이 바뀌어 예약을 거뒀습니다. 다시 확인해 주세요.' }) },
    async letterSend(issue) { return structuredClone(sends.find(x => x.issue === issue) ?? null) },
    async letterReaders() { return { readers: 3, notice: 1 } },
    async bookLetter(issue, review, version) { await approve(review, version); const s: LetterSend = { issue, review_id: review, version, status: '예약', approved_at: new Date().toISOString(), sent: 0, failed: 0, note: null }, i = sends.findIndex(x => x.issue === issue); if (i < 0) sends.push(s); else sends[i] = s },
    async cancelLetter(issue) { Object.assign(sends.find(x => x.issue === issue)!, { status: '취소', note: '예약을 취소했습니다.' }) },
    async letterWeek(from, to) {
      const post = (idx: number, kind: LetterWeek['posts'][number]['kind'], title: string, category: string, summary: string, tone: string, text?: string) => ({ idx: `9000${idx}`, kind, title, category, url: `https://www.thewklyn.com/trend/?bmode=view&idx=9000${idx}`, photo: pic(category, tone), summary, start: from, end: to, at: to, text })
      return {
        readers: 0, sources: [{ source: 'report', n: 4, ok: 1, week: 1 }, { source: 'link-instagram', n: 2, ok: 2, week: 2 }, { source: 'main', n: 1, ok: 0, week: 0 }],
        posts: [
          post(1, 'item', '[예시] 오브제 위크 성수 팝업', '외부파사드', 'Objet Week흰 벽과 아치 입구건물 앞에 흰 벽을 세웠다. 입구 옆에 대기 줄 자리를 두었다. 사진: 더위클리 촬영.', '#d9d9d6'),
          post(2, 'item', '[예시] 플랜트 하우스 잠실 팝업', 'VMD', 'Plant House바퀴 달린 진열 선반선반마다 바퀴를 달았다. 진열을 바꿀 때 집기를 통째로 옮긴다. 사진: 더위클리 촬영.', '#c9ccd2'),
          post(3, 'trend', '[예시] 순서대로 여는 방: 미션으로 나눈 동선', '트랜드 리포트', 'TREND REPORT✔ What?방문객은 미션을 풀고 다음 구역으로 지나간다. 단계마다 머무는 시간이 정해져 있다.#예시', '#dfe1e5', '✔ What?방문객은 미션을 풀고 다음 구역으로 지나간다. 단계마다 머무는 시간이 정해져 있다.#예시🛋️ 흐름으로 읽는 트렌드01. 세 구역을 차례로 여는 방, [예시] 연필 연구소• 사례 | 무엇을 했나방문객은 세 구역을 순서대로 지나간다. 구역마다 연필로 푸는 미션이 하나씩 있다.• 디테일 | 눈여겨볼 장치미션을 마치면 다음 구역의 문이 열린다. 구역 사이에는 여섯 명이 설 자리를 비워 두었다.• 결과 | 공개된 수치확인되지 않았다.📌 WKLY Insight기획 단계 체크리스트입구와 대기 줄이 겹치지 않는지 도면에서 먼저 본다.구역마다 머무는 시간을 정하고 한 번에 들어갈 사람 수를 적는다(사례: 여섯 명).집기를 분리해 다시 쓸 수 있는지 제작 전에 확인한다.철수 날 반출 순서를 설치 순서와 함께 정한다.실행 판단: 해 볼 것'),
          post(4, 'interview', '[예시] 종이 연구소 인터뷰', '라이프스타일', '📢 브랜드 담당자의 한 마디“철수 시간을 먼저 정하고 집기를 만들었습니다.”*서면 인터뷰입니다.', '#cfcfca', 'Q1. 종이 연구소는 어떤 곳인가요?• Answer종이를 접고 자르는 방법을 모으는 가상의 연구소입니다.Q2. 공간은 어떻게 나눴나요?• Answer입구에는 만져 볼 종이를, 안쪽에는 앉아서 접을 자리를 두었습니다. 두 구역 사이의 통로는 두 사람이 비켜 지나갈 폭으로 잡았습니다.Q3. 철수는 어떻게 준비했나요?• Answer철수 시간을 먼저 정하고 집기를 만들었습니다. 선반은 나사 없이 끼우는 방식이라 접어서 다시 쓸 수 있습니다.'),
          post(5, 'interview', '[예시] 작은 빵집 인터뷰', 'F&B', '📢 브랜드 담당자의 한 마디“반입 시간에 맞춰 설치 순서를 나눴습니다.”*서면 인터뷰입니다.', '#d5d9de', 'Q1. 매장은 어떻게 설치했나요?• Answer반입 시간에 맞춰 설치 순서를 나눴습니다. 무거운 오븐 모형을 먼저 들이고 진열대는 마지막에 조립했습니다.'),
          post(6, 'space', '[예시] 화이트 홀', '홍대&신촌', 'VENUE화이트 홀▪ 공간 특이 사항: 독립 건물 1층, 이동식 가벽 2 [hall]', '#e4e4e0'),
        ],
        popups: [{ idx: '90011', title: '[예시] 겨울 문구 팝업', url: 'https://www.thewklyn.com/schedule/?bmode=view&idx=90011', summary: '위치서울 성동구 연무장길 1네이버 지도 바로가기', start: to, end: null }, { idx: '90012', title: '[예시] 주말 책방 팝업', url: 'https://www.thewklyn.com/schedule/?bmode=view&idx=90012', summary: '위치서울 마포구 양화로 1네이버 지도 바로가기', start: from, end: to }],
      }
    },
  }
}

// 콘텐츠 검수함 통신 (DB 20261222160000_content_reviews · 서버 함수 review-sync)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { demoTrash } from './studio/trashApi'
import { LEGAL_STOP, type LegalResult } from './studio/legalRules'
import type { PostStatus, Service } from './reelPublish'
import { linksOf, mediaOf, reviewPath, type Review, type ReviewFile, type ReviewKind, type ReviewNote, type ReviewRoles, type ReviewUpload } from './contentReview'

export interface ContentReviewApi {
  listReviews(): Promise<Review[]>
  /** 홈 한 줄용: 검수 대기 · 수정 요청만, 파일 · 의견 없이 */
  openReviews(): Promise<Review[]>
  reviewRoles(): Promise<ReviewRoles>
  saveReviewRoles(roles: ReviewRoles): Promise<void>
  submitReview(input: ReviewUpload, onStep?: (done: number, total: number) => void): Promise<void>
  /** 지금 판의 법률 검토를 마침. 이 기록이 없으면 DB 가 승인을 막음 */
  legalOk(id: string, version: number, from?: string): Promise<void>
  /** Claude 의 법률 검토 결과. target 은 slot:id 나 review:id */
  legalLook(target: string): Promise<LegalResult>
  legalText(kind: '홈페이지' | '뉴스레터', text: string, later: boolean): Promise<LegalResult>
  legalAnswer(target: string, id: string, yes: boolean): Promise<LegalResult>
  decideReview(id: string, version: number, ok: boolean, body: string): Promise<void>
  noteReview(id: string, version: number, body: string, fileId: string | null, atSec: number | null): Promise<void>
  postedReview(id: string, url: string): Promise<void>
  /** 게시 직후 다는 첫 댓글 적기 · 고치기 (빈 글이면 지움) */
  saveFirstComment(id: string, body: string): Promise<void>
  /** 브랜드에 보낼 메일 고치기 (새 판 번호를 돌려줌) · 본 그대로 확인하기 */
  saveReviewMail(id: string, version: number, d: { to: string; cc: string; subject: string; body: string }): Promise<number>
  confirmReviewMail(id: string, version: number): Promise<void>
  /** 배포완료인 콘텐츠에 다른 매체 주소 더하기 · 잘못 적은 것 빼기 */
  addPost(id: string, url: string): Promise<void>
  dropPost(postId: string): Promise<void>
  removeReview(id: string): Promise<void>
  /** 미리보기 주소 (1시간) */
  reviewFileUrl(file: ReviewFile, download?: boolean): Promise<string>
  /** 드라이브와 지금 맞추기 — 새로 올라온 항목 수 */
  syncReviews(): Promise<{ added: number; folder: string | null }>
}

const COLS = 'id,title,kind,caption,status,version,created_by,drive_folder_id,posted_url,posted_at,created_at,updated_at'

export function createSupabaseContentReviewApi(sb: SupabaseClient): ContentReviewApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  const legal = async (body: Record<string, unknown>): Promise<LegalResult> => {
    const { data, error } = await sb.functions.invoke('legal-check', { body })
    if (!error) return data as LegalResult
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '법률 검토에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  const sync = async () => {
    const { data, error } = await sb.functions.invoke('review-sync', { body: {} })
    const d = data as { added?: number; folder?: string; error?: string } | null
    if (error || d?.error) throw new ApiError(d?.error ?? '드라이브와 맞추지 못했습니다. 잠시 뒤 다시 해 주세요.')
    return { added: d?.added ?? 0, folder: d?.folder ?? null }
  }
  return {
    async listReviews() {
      const r = await sb.from('content_reviews')
        .select(`${COLS},files:content_review_files(id,version,sort,name,mime,size,path,drive_file_id),notes:content_review_notes(id,version,user_id,kind,body,file_id,at_sec,created_at),posts:reel_posts(id,review_id,version,service,account,status,url,error,due_at,created_at),links:content_posts(id,media,label,url,posted_at,created_by),comment:first_comments(body,status,error),mail:review_mails(mail_to,mail_cc,subject,body,files,status,version),slots:auto_slots(id,day,hm,status,studio_id,job_id),reel_job_id,source_folder,job:video_edit_jobs(source_folder)`)
        .neq('status', '내림').order('updated_at', { ascending: false }).limit(200)
      fail(r.error)
      return ((r.data ?? []) as unknown as (Review & { job: { source_folder: string } | null })[]).map(({ job, ...x }) => ({ ...x, source_folder: x.source_folder ?? job?.source_folder ?? null, notes: [...x.notes].sort((a, b) => a.id - b.id) }))
    },
    async openReviews() {
      const r = await sb.from('content_reviews').select(COLS).in('status', ['검수 대기', '수정 요청']).order('updated_at', { ascending: false }).limit(100)
      fail(r.error)
      return ((r.data ?? []) as unknown as Review[]).map(x => ({ ...x, files: [], notes: [] }))
    },
    async reviewRoles() {
      const r = await sb.from('content_review_roles').select('makers,reviewers,quiet').maybeSingle()
      fail(r.error)
      return (r.data as ReviewRoles | null) ?? { makers: [], reviewers: [] }
    },
    async saveReviewRoles(x) { fail((await sb.rpc('content_review_roles_save', { p_makers: x.makers, p_reviewers: x.reviewers })).error) },
    async submitReview(x, onStep) {
      const files: { path: string; name: string }[] = []
      for (const f of x.files) {
        onStep?.(files.length, x.files.length)
        const path = reviewPath(x.id, x.version, crypto.randomUUID(), f.type)
        fail((await sb.storage.from('review-files').upload(path, f, { contentType: f.type })).error)
        files.push({ path, name: f.name })
      }
      fail((await sb.rpc('content_review_submit', { p_id: x.id, p_version: x.version, p_title: x.title, p_kind: x.kind, p_caption: x.caption, p_files: files })).error)
      // 원본을 드라이브로 — 기다리지 않음(못 보내면 10분마다 도는 예약이 다시 보냄)
      void sync().catch(() => undefined)
    },
    async legalOk(id, version, from) { await legal({ action: 'pass', target: `review:${id}`, version, from }) },
    legalLook: target => legal({ action: 'look', target }),
    legalText: (kind, text, later) => legal({ action: 'text', kind, text, later }),
    legalAnswer: (target, id, yes) => legal({ action: 'answer', target, id, yes }),
    async decideReview(id, version, ok, body) {
      fail((await sb.rpc('content_review_decide', { p_id: id, p_version: version, p_ok: ok, p_body: body })).error)
      if (!ok) void sync().catch(() => undefined)
    },
    async noteReview(id, version, body, fileId, atSec) { fail((await sb.rpc('content_review_note', { p_id: id, p_version: version, p_body: body, p_file: fileId, p_at: atSec })).error) },
    async saveReviewMail(id, version, d) { const r = await sb.rpc('review_mail_save', { p_review: id, p_version: version, p_to: d.to, p_cc: d.cc, p_subject: d.subject, p_body: d.body }); fail(r.error); return r.data as number },
    async confirmReviewMail(id, version) { fail((await sb.rpc('review_mail_confirm', { p_review: id, p_version: version })).error) },
    async saveFirstComment(id, body) { fail((await sb.rpc('first_comment_save', { p_review: id, p_body: body })).error) },
    async postedReview(id, url) { fail((await sb.rpc('content_review_posted', { p_id: id, p_url: url })).error) },
    async addPost(id, url) { fail((await sb.rpc('content_post_add', { p_review: id, p_url: url })).error) },
    async dropPost(id) { fail((await sb.rpc('content_post_remove', { p_id: id })).error) },
    async removeReview(id) { fail((await sb.rpc('content_review_remove', { p_id: id })).error) },
    async reviewFileUrl(f, download) {
      if (!f.path) throw new ApiError('미리보기가 없습니다. 드라이브에서 열어 주세요.')
      const r = await sb.storage.from('review-files').createSignedUrl(f.path, 3600, download ? { download: f.name } : undefined)
      if (r.error || !r.data) throw new ApiError('파일을 열지 못했습니다.')
      return r.data.signedUrl
    },
    syncReviews: sync,
  }
}

type DemoMe = () => { id: string; role: string }
/** 체험 모드 — 서버 함수와 같은 기준으로 메모리에서만. 그림은 지어낸 예시 */
export function createDemoContentReviewApi(me: DemoMe, people: () => { id: string; role: string; is_agent?: boolean; active: boolean }[]): ContentReviewApi {
  const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
  const urls = new Map<string, string>()
  let seq = 1
  const pic = (label: string, tone: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="${tone}"/><rect x="90" y="930" width="900" height="300" fill="#fff"/><text x="540" y="1105" font-size="76" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#1f2126">${label}</text></svg>`)}`
  const photos = (id: string, version: number, labels: string[]): ReviewFile[] => labels.map((l, i) => {
    const f = { id: `${id}-${version}-${i}`, version, sort: i + 1, name: `${i + 1}.jpg`, mime: 'image/jpeg', size: 820_000, path: `${id}/${version}/${i}`, drive_file_id: `demo-${id}-${i}` }
    urls.set(f.path, pic(l, ['#d9d9d6', '#c9ccd2', '#dfe1e5', '#cfcfca'][i % 4]))
    return f
  })
  const note = (version: number, kind: ReviewNote['kind'], body: string, at: string, user: string | null = null, file: string | null = null): ReviewNote => ({ id: seq++, version, user_id: user, kind, body, file_id: file, at_sec: null, created_at: at })
  const base = (id: string, title: string, kind: ReviewKind, caption: string, status: Review['status'], version: number, h: number): Review => ({ id, title, kind, caption, status, version, created_by: null, drive_folder_id: `demo-${id}`, posted_url: null, posted_at: null, created_at: ago(h + 2), updated_at: ago(h), files: [], notes: [] })
  let seeded: Review[] | null = null
  let roles: ReviewRoles = { makers: [], reviewers: [] }
  const legal = new Set<string>(), told = new Map<string, boolean>()
  // 체험 모드: 예시 인터뷰 편만 사진을 한 번 여쭙고 나머지는 통과
  const demoLegal = (target: string): LegalResult => {
    const ask = target === 'slot:demo-linked', yes = told.get(`${target}:photo`)
    const image = ask && yes === undefined ? { key: 'image' as const, state: 'ask' as const, say: '사진을 누가 찍었는지 기록이 없습니다.', q: '이 사진은 우리가 찍었거나, 주인이 써도 된다고 한 사진인가요?', id: 'photo' } : ask && !yes ? { key: 'image' as const, state: 'fix' as const, say: '쓸 수 있는 사진으로 바꿔야 합니다.' } : { key: 'image' as const, state: 'ok' as const, say: '더위클리가 찍은 자료입니다.' }
    return { state: image.state, items: [{ key: 'face', state: 'ok', say: '지나가는 사람은 얼굴이 보이지 않습니다.' }, image, { key: 'mark', state: 'ok', say: '작품과 로고는 현장을 알리는 만큼만 보입니다.' }, { key: 'text', state: 'ok', say: '다른 곳의 글을 옮기지 않았고, 필요한 출처가 있습니다.' }, { key: 'ad', state: 'ok', say: '협찬을 받은 기록이 없습니다. 받은 것이 있으면 알려 주세요.' }] }
  }
  const all = () => {
    if (seeded) return seeded
    const staff = people().filter(p => p.active && !p.is_agent && p.role !== 'admin').map(p => p.id)
    const who = staff[0] ?? null
    const a = base('demo-1', '[예시] 이번 주 성수 팝업 모음', '피드', '이번 주말 성수에서 들를 만한 팝업을 모았습니다.\n\n1. 오브제 위크\n2. 플랜트 하우스\n3. 종이 연구소\n\n운영 시간은 각 공간의 공지를 확인해 주세요.\n\n#더위클리 #성수팝업', '검수 대기', 1, 1)
    a.files = photos(a.id, 1, ['성수 팝업 모음', '오브제 위크', '플랜트 하우스', '종이 연구소'])
    a.notes = [note(1, '올림', '', ago(3)), note(1, '의견', '두 번째 장 제목을 조금 더 크게 하면 좋겠습니다.', ago(1.5), who, a.files[1].id)]
    const b = base('demo-2', '[예시] 브랜드 인터뷰 예고', '스토리', '이번 주 인터뷰가 곧 올라옵니다.', '검수 대기', 2, 5)
    b.files = [...photos(b.id, 1, ['인터뷰 예고']), ...photos(b.id, 2, ['인터뷰 예고 (고침)'])]
    b.notes = [note(1, '올림', '', ago(30)), note(1, '수정 요청', '날짜를 넣어 주세요.', ago(26), who), note(2, '올림', '', ago(5))]
    a.mail = { mail_to: 'brand@example.com', mail_cc: 'team@example.com', subject: '[더위클리] 인터뷰 피드 시안 확인 부탁드립니다', body: '안녕하세요. 더위클리입니다.\n\n보내 주신 답변으로 만든 인터뷰 피드 시안을 보내드립니다.\n업로드는 1월 8일(금) 15시로 잡아 두었고, 브랜드 일정에 맞춰 바꿀 수 있습니다.\n\n수정하실 부분이 있으면 편하게 말씀해 주세요.\n\n감사합니다.\n더위클리 드림', files: ['시안_01.jpg', '시안_02.jpg', '시안_모음_5x2.jpg'], status: '확인 대기', version: 1 }
    // 한 주 편성(체험)의 이어 둔 편 (autoWeekDemo 의 demo-linked): 이틀 뒤가 든 주의 수요일
    const mon = new Date(Date.now() + 57 * 3600_000); mon.setUTCDate(mon.getUTCDate() - (mon.getUTCDay() + 6) % 7 + 2)
    a.slots = [{ id: 'demo-linked', day: mon.toISOString().slice(0, 10), hm: '15:00', status: '확인 대기', studio_id: null, job_id: null }]
    const c = base('demo-3', '[예시] 한남 전시 소개', '피드', '한남에서 열리는 전시를 소개합니다.', '수정 요청', 1, 20)
    c.files = photos(c.id, 1, ['한남 전시', '전시 안내'])
    c.notes = [note(1, '올림', '', ago(28)), note(1, '수정 요청', '마지막 장에 관람 시간을 넣어 주세요.', ago(20), who)]
    const d = base('demo-4', '[예시] 주말 플리마켓', '피드', '주말 플리마켓 소식입니다.', '승인', 1, 26)
    d.files = photos(d.id, 1, ['주말 플리마켓'])
    d.notes = [note(1, '올림', '', ago(40)), note(1, '승인', '', ago(26), who)]
    // 한 주 편성 '결산'의 견본: 자리가 있는 것 하나, 바로 올리는 것, 홈페이지 글, 이미 올린 것
    const sums = ([['demo-sum1', '트렌드 결산 이번 달', '피드', '검수 대기'], ['demo-sum2', '상권 결산 이번 달', '피드', '검수 대기'], ['demo-sum3', '상권 결산 지난달', '피드', '게시함'],
      ['demo-sum4', '상권 결산 이번 달 홈페이지 글', '기타', '검수 대기'], ['demo-sum5', '[디자인 고치는 중] 홈페이지 글 · 기획자의 시크릿 노트', '홈페이지', '검수 대기']] as [string, string, ReviewKind, Review['status']][]).map(([id, title, kind, status], i) => {
      const r = base(id, title, kind, '한 달을 숫자로 돌아봅니다.', status, 1, 30 + i)
      r.files = photos(id, 1, [title.replace(/^\[[^\]]*\] /, ''), '숫자로 보기']); r.notes = [note(1, '올림', '', ago(40))]
      if (status === '게시함') { r.posted_at = ago(48); r.posted_url = 'https://www.instagram.com/theweekly_magazine/' }
      return r
    })
    // 화면 확인용 릴스 (VITE_VIDEO_HARNESS=1 · 배포에는 없음)
    if (import.meta.env?.DEV && import.meta.env.VITE_VIDEO_HARNESS === '1') {
      const e = base('demo-reel', '[예시] 성수 팝업 릴스', '릴스', '이게 전부 조명이라고요?\n성수동 시험 팝업\n\n기간: 12월 15일부터 12월 27일까지\n볼거리: 비디오 월, 육각 단상, 포토존\n\n여러분은 어느 쪽이 궁금하신가요?\n\n#시험팝업 #팝업스토어 #더위클리 #팝업추천 #주말나들이', '검수 대기', 1, 1)
      e.files = [{ id: 'demo-reel-f', version: 1, sort: 1, name: '예시 릴스.mp4', mime: 'video/mp4', size: 9_700_000, path: 'demo-reel', drive_file_id: 'demo-reel' }]
      urls.set('demo-reel', '/demo-reel.mp4')
      e.reel_job_id = 'demo-faces'
      e.notes = [note(1, '올림', '', ago(1))]
      const sent = (id: string, title: string, h: number, jobId: string | null, posts: [Service, PostStatus][]) => {
        const r = base(id, title, '릴스', '', '게시함', 1, h)
        r.reel_job_id = jobId
        r.posts = posts.map(([service, status]) => ({ id: `${id}-${service}`, review_id: id, version: 1, service, account: '', status, url: status === '올림' ? ({ instagram: 'https://www.instagram.com/theweekly_magazine/', youtube: 'https://www.youtube.com/', tiktok: 'https://www.tiktok.com/' } as const)[service] + `?${id}` : null, error: status === '실패' ? '채널 연결이 끊겼습니다.' : null, due_at: null, created_at: ago(h) }))
        return r
      }
      const f = sent('demo-sent', '[예시] 한남 팝업 릴스', 3, 'v1', [['instagram', '올림'], ['youtube', '올림'], ['tiktok', '올림']])
      const g = sent('demo-part', '[예시] 잠실 팝업 릴스', 6, null, [['instagram', '올림'], ['youtube', '올림'], ['tiktok', '실패']])
      f.source_folder = '#WKLY_2026/01. 매거진 촬영본/[시험] 11월/한남/3주차_시험 팝업/원본'
      const h = base('demo-posts', '[예시] 팝업 아이템 시험 브랜드 12건', '홈페이지', '', '게시함', 1, 5)
      h.posted_at = ago(5); h.drive_folder_id = null
      h.links = [...Array.from({ length: 12 }, (_, i) => ({ id: `demo-l${i}`, media: 'homepage' as const, label: `예시 아이템 ${i + 1}번 이름이 조금 긴 것`, url: `https://www.thewklyn.com/?demo=${i}`, posted_at: ago(5), created_by: null })), { id: 'demo-lx', media: 'instagram' as const, label: '', url: 'https://www.instagram.com/theweekly_magazine/?demo', posted_at: ago(5), created_by: null }]
      const day = (n: number) => new Date(Date.now() - n * 86400_000).toISOString()
      demoTrash('video', 'demo-old1', '[예시] 한남 팝업 릴스', () => undefined, day(2), null); demoTrash('studio', 'demo-old2', '[예시] 성수 팝업 모음 처음 만든 안', () => undefined, day(6.6), me().id)
      return (seeded = [a, b, c, d, ...sums, e, f, g, h])
    }
    return (seeded = [a, b, c, d, ...sums])
  }
  const get = (id: string) => { const r = all().find(x => x.id === id); if (!r) throw new ApiError('항목을 찾지 못했습니다.'); return r }
  const touch = (r: Review) => { r.updated_at = new Date().toISOString() }
  const add = (r: Review, kind: ReviewNote['kind'], body: string, file: string | null = null, at: number | null = null) => { r.notes.push({ ...note(r.version, kind, body, new Date().toISOString(), me().id, file), at_sec: at }) }
  const reviewer = () => { if (me().role !== 'admin' && !roles.reviewers.includes(me().id)) throw new ApiError('검수자만 할 수 있습니다.') }
  const copy = () => structuredClone(all().filter(r => r.status !== '내림').sort((x, y) => y.updated_at.localeCompare(x.updated_at)))
  return {
    async listReviews() { return copy() },
    async openReviews() { return copy().filter(r => r.status === '검수 대기' || r.status === '수정 요청') },
    async reviewRoles() { return structuredClone(roles) },
    async saveReviewRoles(x) { if (me().role !== 'admin') throw new ApiError('관리자만 할 수 있습니다.'); roles = structuredClone(x) },
    async submitReview(x) {
      let r = all().find(y => y.id === x.id)
      if (!r) { r = { ...base(x.id, x.title, x.kind, x.caption, '검수 대기', 1, 0), created_by: me().id, drive_folder_id: null }; all().push(r) } else Object.assign(r, { title: x.title, kind: x.kind, caption: x.caption, version: x.version, status: '검수 대기' })
      x.files.forEach((f, i) => { const path = reviewPath(x.id, x.version, String(i), f.type); urls.set(path, URL.createObjectURL(f)); r.files.push({ id: `${x.id}-${x.version}-${i}`, version: x.version, sort: i + 1, name: f.name, mime: f.type, size: f.size, path, drive_file_id: null }) })
      touch(r); add(r, '올림', '')
    },
    async legalLook(target) { return demoLegal(target) },
    async legalText() { return { state: 'ok', items: [{ key: 'text', state: 'ok', say: '다른 곳의 글을 옮기지 않았고, 필요한 출처가 있습니다.' }, { key: 'ad', state: 'ok', say: '협찬을 받은 기록이 없습니다. 받은 것이 있으면 알려 주세요.' }] } },
    async legalAnswer(target, id, yes) { told.set(`${target}:${id}`, yes); return demoLegal(target) },
    async legalOk(id, version) {
      reviewer()
      const r = get(id)
      if (r.version !== version) throw new ApiError('그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.')
      legal.add(`${id}:${version}`)
    },
    async decideReview(id, version, ok, body) {
      reviewer()
      const r = get(id)
      if (r.version !== version || !(r.status === '검수 대기' || (r.status === '승인' && !ok))) throw new ApiError('그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.')
      if (!ok && !body.trim()) throw new ApiError('고칠 점을 적어 주세요.')
      if (ok && !legal.has(`${id}:${version}`)) throw new ApiError(LEGAL_STOP)
      r.status = ok ? '승인' : '수정 요청'; touch(r); add(r, ok ? '승인' : '수정 요청', body.trim())
    },
    async noteReview(id, _v, body, file, at) { if (!body.trim()) throw new ApiError('의견을 적어 주세요.'); add(get(id), '의견', body.trim(), file, at) },
    async saveReviewMail(id, version, d) {
      const m = get(id).mail
      if (!m || m.version !== version) throw new ApiError('그사이 메일이 바뀌었습니다. 화면을 새로 고쳐 주세요.')
      Object.assign(m, { mail_to: d.to.trim(), mail_cc: d.cc.trim(), subject: d.subject.trim(), body: d.body.trim(), status: '확인 대기', version: version + 1 })
      return m.version
    },
    async confirmReviewMail(id, version) {
      reviewer()
      const m = get(id).mail
      if (!m || m.version !== version) throw new ApiError('그사이 메일이 바뀌었습니다. 화면을 새로 고쳐 주세요.')
      m.status = '확인함'
    },
    async saveFirstComment(id, body) {
      const r = get(id)
      if (r.status === '승인' || r.status === '게시함') reviewer()
      if (r.comment?.status === '달림') throw new ApiError('이미 단 댓글은 인스타그램에서 고쳐 주세요.')
      r.comment = body.trim() ? { body: body.trim(), status: '대기', error: null } : null
    },
    async postedReview(id, url) {
      const r = get(id)
      if (url.trim() && !url.trim().startsWith('https://')) throw new ApiError('게시물 주소는 https:// 로 시작해야 합니다.')
      if (r.status === '승인') add(r, '게시', url.trim())
      r.status = '게시함'; r.posted_url = url.trim() || null; r.posted_at ??= new Date().toISOString(); touch(r)
    },
    async addPost(id, url) {
      const r = get(id), u = url.trim(), media = mediaOf(u)
      if (!media) throw new ApiError('인스타그램, 유튜브, 틱톡, 더위클리 홈페이지 주소만 적을 수 있습니다.')
      if (all().some(x => linksOf(x).some(l => l.url === u))) throw new ApiError('이미 적어 둔 주소입니다.')
      ;(r.links ??= []).push({ id: `demo-post-${seq++}`, media, label: '', url: u, posted_at: new Date().toISOString(), created_by: me().id })
    },
    async dropPost(postId) { for (const r of all()) r.links = r.links?.filter(l => l.id !== postId) },
    async removeReview(id) { const r = get(id), was = r.status; if (was === '게시함') throw new ApiError('배포한 콘텐츠는 기록으로 남겨 드랍할 수 없습니다.'); r.status = '내림'; demoTrash('review', id, r.title, () => { r.status = was; touch(r) }) },
    async reviewFileUrl(f) { return urls.get(f.path ?? '') ?? '' },
    async syncReviews() { return { added: 0, folder: null } },
  }
}

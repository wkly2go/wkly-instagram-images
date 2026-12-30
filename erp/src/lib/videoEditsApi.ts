// 영상 편집 요청 (2026-11-27 대표 지시 '인트라넷에서 명령을 내려 완성 · 폰으로도 · 완전 자동' · DB 20261127160000_video_edit_jobs)
//  - 요청 · 목록 · 취소는 DB(활성 팀원 RLS · RPC), 편집은 항상 켜 둔 맥의 작업 처리기(erp/tools/video-worker)가 함
//  - 원본 영상은 올리지 않는다 — 드라이브에 동기화된 촬영 폴더를 고름. 미리보기만 보관함 video-edits
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { CreativeSource } from './creativeReport'
import { demoTrash, putTrash } from './studio/trashApi'
import type { FlowTrend, MarketingCalendar, MarketingFlow } from './marketingFlow'

import type { ReelPlan } from './studio/reelEdit'
import { facesOpen } from './reelPublish'
import { remakable, scriptProblem, type VideoEditInput, type VideoEditJob, type VideoPlan, type VideoScript, type VideoSourceFolder } from './videoEdits'
export * from './videoEdits'

export interface VideoEditsApi {
  videoJobs(): Promise<VideoEditJob[]>
  videoFolders(): Promise<VideoSourceFolder[]>
  videoWorkerSeen(): Promise<string | null>
  videoRequest(input: VideoEditInput): Promise<void>
  videoCancel(id: string): Promise<void>
  /** 멘트를 고쳐 '이대로 만들기' (DB 함수 video_script_confirm) */
  videoScriptConfirm(id: string, script: VideoScript): Promise<void>
  /** 화면에서 고친 지시서 저장. make 면 이대로 만들기. 새 저장 번호를 돌려줌 */
  videoPlanSave(id: string, rev: number, plan: ReelPlan, make: boolean): Promise<number>
  /** 완성본을 화면에서 고치기: 복사한 새 요청의 id (완성본은 그대로 · 만들기는 시작하지 않음) */
  videoEditAgain(id: string): Promise<string>
  /** 배포 전에 사람이 얼굴을 확인해야 하는지 · 완성본의 지시서 */
  videoFaces(id: string): Promise<{ open: boolean; plan: VideoPlan | null }>
  /** 검수자가 영상을 보고 얼굴을 확인함 (DB 함수 video_faces_ok) */
  videoFacesOk(id: string): Promise<void>
  /** 지우기 — 일주일 뒤 삭제, 그전에는 '드랍한 게시물'에서 되살림 */
  removeVideo(id: string): Promise<void>
  videoPreviewUrl(path: string): Promise<string>
  /** 마케팅 자동화 한 화면 흐름 숫자 (DB 함수 marketing_flow) */
  marketingFlow(): Promise<MarketingFlow | null>
  /** 마케팅 대시보드 추이 (DB 함수 marketing_flow_trend) */
  marketingTrend(): Promise<FlowTrend | null>
  /** 주간 달력 (DB 함수 marketing_calendar). weekStart 는 월요일 날짜 · 없으면 이번 주 */
  marketingCalendar(weekStart?: string): Promise<MarketingCalendar | null>
  /** 콘텐츠 게시 예정일 정하기 · 지우기 (표 growth_schedule) */
  setContentPlan(itemId: string, date: string | null): Promise<void>
  /** 소재별 성과 자료 (DB 함수 marketing_creative_report · 건수만) */
  marketingCreatives(): Promise<CreativeSource | null>
}

export function createSupabaseVideoEditsApi(sb: SupabaseClient): VideoEditsApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  return {
    async videoJobs() {
      const r = await sb.from('video_edit_jobs').select('*').order('created_at', { ascending: false }).limit(40)
      fail(r.error); return (r.data ?? []) as VideoEditJob[]
    },
    async videoFolders() {
      const r = await sb.from('video_source_folders').select('path,files,bytes,newest_at').order('newest_at', { ascending: false, nullsFirst: false }).limit(400)
      fail(r.error); return (r.data ?? []) as VideoSourceFolder[]
    },
    async videoWorkerSeen() { const r = await sb.rpc('video_worker_seen'); fail(r.error); return (r.data as string | null) ?? null },
    async videoRequest(input) {
      const r = await sb.from('video_edit_jobs').insert({ title: input.title.trim(), source_folder: input.source_folder, template: input.template, instructions: input.instructions.trim() || null, target_seconds: input.target_seconds, review_script: input.review_script || !!input.look?.manual, parent_id: input.parent_id ?? null, ...(input.look ? { look: input.look } : {}) })
      fail(r.error)
    },
    async videoCancel(id) { const r = await sb.rpc('video_edit_cancel', { p_id: id }); fail(r.error) },
    async videoScriptConfirm(id, script) {
      const p = { says: script.says, facts: script.facts.filter(f => f[1].trim()), cover: { ...(script.cover.style ? { style: script.cover.style } : {}), name: script.cover.name.trim(), tags: script.cover.tags.map(t => t.trim()).filter(Boolean), lines: script.cover.style && script.cover.style !== 'item' ? script.cover.lines.map(l => l.trim()) : script.cover.lines.map(l => l.trim()).filter(Boolean) } }
      const r = await sb.rpc('video_script_confirm', { p_id: id, p }); fail(r.error)
    },
    async videoPlanSave(id, rev, plan, make) { const r = await sb.rpc('video_plan_save', { p_id: id, p_rev: rev, p_plan: plan, p_make: make }); fail(r.error); return r.data as number },
    async videoFaces(id) { const r = await sb.from('video_edit_jobs').select('*').eq('id', id).maybeSingle(); fail(r.error); return r.data ? { open: facesOpen(r.data), plan: r.data.plan as VideoPlan | null } : { open: false, plan: null } },
    async videoFacesOk(id) { const r = await sb.rpc('video_faces_ok', { p_id: id }); fail(r.error) },
    async videoEditAgain(id) { const r = await sb.rpc('video_edit_again', { p_id: id }); fail(r.error); return r.data as string },
    async removeVideo(id) { await putTrash(sb, 'video', id) },
    async marketingFlow() { const r = await sb.rpc('marketing_flow'); fail(r.error); return (r.data as MarketingFlow | null) ?? null },
    async marketingTrend() { const r = await sb.rpc('marketing_flow_trend'); fail(r.error); return (r.data as FlowTrend | null) ?? null },
    async marketingCalendar(weekStart) { const r = await sb.rpc('marketing_calendar', { p_start: weekStart ?? null }); fail(r.error); return (r.data as MarketingCalendar | null) ?? null },
    async marketingCreatives() { const r = await sb.rpc('marketing_creative_report'); fail(r.error); return (r.data as CreativeSource | null) ?? null },
    async setContentPlan(itemId, date) {
      const r = date ? await sb.from('growth_schedule').upsert({ item_id: itemId, planned_on: date, set_at: new Date().toISOString() }) : await sb.from('growth_schedule').delete().eq('item_id', itemId)
      fail(r.error)
    },
    async videoPreviewUrl(path) {
      const r = await sb.storage.from('video-edits').createSignedUrl(path, 3600)
      if (r.error || !r.data) throw new ApiError(r.error?.message ?? '미리보기를 열지 못했습니다.')
      return r.data.signedUrl
    },
  }
}

/** 체험 모드에는 자료를 두지 않는다. 화면 확인은 VITE_VIDEO_HARNESS=1 npx vite (지어낸 [시험] 자료 · 배포에는 없음) */
export function createDemoVideoEditsApi(): VideoEditsApi {
  const harness = import.meta.env.DEV && import.meta.env.VITE_VIDEO_HARNESS === '1'
  const now = Date.now()
  let jobs: VideoEditJob[] = harness ? [
    { id: 'v3', created_at: new Date(now - 6 * 60_000).toISOString(), created_by: null, title: '[시험] 용산 팝업 소개', source_folder: '#WKLY_2026/01. 매거진 촬영본/[시험] 11월/용산/시험 팝업/원본', template: 'cuts', instructions: null, target_seconds: 45, status: '멘트 확인', parent_id: null, claimed_at: null, finished_at: null, plan: { by: 'claude', cover: { name: '[시험] 용산 팝업', tags: ['비디오 월', '육각 단상'], lines: ['[시험] 공식 굿즈 전시 팝업', '12월 15일부터 12월 27일까지 운영', '#용산팝업 #시험'] }, blocks: [
      { role: 'open', label: '', say: '[시험] 왓츠 아이템! 오늘은 이것만 모아 놓은 팝업이야.' }, { role: 'brand', label: '시험 브랜드', say: '[시험] 시험 브랜드가 연 공식 팝업이야. 굿즈를 한곳에서 볼 수 있어.' },
      { role: 'space', label: '비디오 월', say: '[시험] 들어가면 벽 한 면이 전부 화면이야.' }, { role: 'space', label: '육각 단상', say: '[시험] 가운데 육각 단상을 빙 둘러보면 돼.' },
      { role: 'close', label: '', say: '[시험] 12월 27일까지 열려. 넌 뭐가 제일 끌려?', facts: [['기간', '12.15 – 12.27']] }] }, result_path: null, preview_path: null, duration_seconds: null, error: null },
    { id: 'v2', created_at: new Date(now - 4 * 60_000).toISOString(), created_by: null, title: '[시험] 성수 팝업 둘러보기', source_folder: '#WKLY_2026/01. 매거진 촬영본/[시험] 11월/성수/4주차_시험 팝업/원본', template: 'walkthrough', instructions: '입구 간판부터 시작', target_seconds: 30, status: '편집 중', parent_id: null, claimed_at: new Date(now - 3 * 60_000).toISOString(), finished_at: null, plan: null, result_path: null, preview_path: null, duration_seconds: null, error: null },
    { id: 'v1', created_at: new Date(now - 3 * 3600_000).toISOString(), created_by: null, title: '[시험] 한남 팝업 빠른 컷', source_folder: '#WKLY_2026/01. 매거진 촬영본/[시험] 11월/한남/3주차_시험 팝업/원본', template: 'cuts', instructions: null, target_seconds: 20, status: '완료', parent_id: null, claimed_at: null, finished_at: new Date(now - 3 * 3600_000 + 7 * 60_000).toISOString(), plan: { by: 'claude', title_caption: '[시험] 한남 팝업', note: '[시험] 밝고 흔들림 적은 장면 위주', clips_used: 3, voice: true, voice_note: '', unread: ['IMG_0007.MOV'], blocks: [{ label: '', say: '[시험] 이 문, 어디로 이어질까?' }, { label: '포토존', say: '[시험] 벽 한 면이 전부 거울이야.' }, { label: '', say: '[시험] 넌 어디서 찍을래?' }], segments: [{ clip: 1, start: 2, duration: 2.5, caption: '' }, { clip: 3, start: 0.5, duration: 2, caption: '[시험] 포토존' }, { clip: 4, start: 6, duration: 3, caption: '' }] }, result_path: '#WKLY_2026/01. 매거진 촬영본/[시험] 11월/한남/3주차_시험 팝업/원본/편집본/[시험] 한남 팝업 빠른 컷_261127-1203.mp4', preview_path: null, duration_seconds: 19.5, error: null },
    { id: 'v0', created_at: new Date(now - 26 * 3600_000).toISOString(), created_by: null, title: '[시험] 빈 폴더 요청', source_folder: '#WKLY_2026/03. 영상 제작/[시험] 빈 폴더', template: 'detail', instructions: null, target_seconds: 15, status: '실패', parent_id: null, claimed_at: null, finished_at: new Date(now - 26 * 3600_000 + 60_000).toISOString(), plan: null, result_path: null, preview_path: null, duration_seconds: null, error: '폴더에 영상 파일이 없습니다.' },
  ] : []
  const folders: VideoSourceFolder[] = harness ? [
    { path: '#WKLY_2026/01. 매거진 촬영본/[시험] 11월/성수/4주차_시험 팝업/원본', files: 14, bytes: 2_100_000_000, newest_at: new Date(now - 86400_000).toISOString() },
    { path: '#WKLY_2026/01. 매거진 촬영본/[시험] 11월/한남/3주차_시험 팝업/원본', files: 9, bytes: 1_300_000_000, newest_at: new Date(now - 8 * 86400_000).toISOString() },
  ] : []
  const plans = new Map<string, string>()
  return {
    async videoJobs() { return jobs },
    async videoFolders() { return folders },
    async videoWorkerSeen() { return harness ? new Date(now - 40_000).toISOString() : null },
    async videoRequest(input) {
      jobs = [{ id: `v${jobs.length + 3}`, created_at: new Date().toISOString(), created_by: null, title: input.title.trim(), source_folder: input.source_folder, template: input.template, instructions: input.instructions.trim() || null, target_seconds: input.target_seconds, look: input.look, status: '대기', parent_id: input.parent_id ?? null, claimed_at: null, finished_at: null, plan: null, result_path: null, preview_path: null, duration_seconds: null, error: null }, ...jobs]
      if (!harness || !input.look?.manual) return
      // [시험] 맥이 돌려주는 것과 같은 모양: 직접 쓰는 요청은 바로 '멘트 확인'으로
      const { factsOf, manualPlan } = await import('../../supabase/functions/video-worker/manual.ts'), today = new Date(now + 9 * 3600_000).toISOString().slice(0, 10), ends = new Date(now + 12 * 86400_000).toISOString().slice(0, 10)
      const facts = factsOf(input.source_folder, null, today, [{ doc: { title: '시험 팝업 노란 우산 가게', region: '성수', address: '연무장길 1', hours: '11:00 – 20:00', reserve: '예약 필요', items: [{ cat: 'VMD', heading: '[시험] 계단 모양 진열대' }] }, starts: today, ends }], [])
      const got = manualPlan(jobs[0], [8, 12, 6, 9, 15, 7, 10, 11, 5], { facts, today })
      if ('reason' in got) { jobs[0] = { ...jobs[0], status: '실패', error: `${got.reason} 멘트 없는 영상을 완성본으로 남기지 않고 멈췄습니다.` }; return }
      const { cover, ...rest } = got.plan as { cover: { photos: { clip: number; start: number }[]; series: { name: string; lines: string[] } } }
      jobs[0] = { ...jobs[0], status: '멘트 확인', plan: { ...rest, by: 'claude', series: input.look.series, clips: Array.from({ length: 9 }, (_, i) => `[시험] ${i + 1}.mov`), cover: { style: input.look.series, name: cover.series.name, tags: [], lines: [...cover.series.lines, '', ''].slice(0, 3), photo: cover.photos[0] } } as unknown as VideoPlan }
    },
    async videoCancel(id) { jobs = jobs.map(j => (j.id === id && j.status === '대기' ? { ...j, status: '취소' } : j)) },
    async videoScriptConfirm(id, script) { const wrong = scriptProblem(jobs.find(j => j.id === id)?.plan ?? {}, script); if (wrong) throw new ApiError(wrong); jobs = jobs.map(j => (j.id === id && j.plan ? { ...j, status: '대기', plan: { ...j.plan, blocks: j.plan.blocks!.map((b, i) => ({ ...b, say: script.says[i] })) } } : j)) },
    async videoPlanSave(id, rev, plan, make) {
      const j = jobs.find(x => x.id === id)
      if (!j || j.status !== '멘트 확인') throw new ApiError('고칠 수 있는 요청이 아닙니다.')
      if ((j.rev ?? 0) !== rev) throw new ApiError('다른 사람이 먼저 고쳤습니다. 다시 열어 주세요.')
      const wrong = make && (await import('./studio/reelEdit')).planProblem(plan)
      if (wrong) throw new ApiError(wrong.text)
      jobs = jobs.map(x => (x.id === id ? { ...x, rev: rev + 1, plan, status: make ? '대기' : x.status } : x))
      // [시험] 직접 쓴 릴스는 바로 완성본으로: 배포 전 얼굴 확인까지 볼 수 있게
      if (make && harness && j.look?.manual) jobs = jobs.map(x => (x.id === id ? { ...x, status: '완료', finished_at: new Date().toISOString(), result_path: `${x.source_folder}/편집본/[시험].mp4`, duration_seconds: 31, plan: { ...(plan as unknown as VideoPlan), voice_note: '지나가는 방문객 얼굴이 남았는지 다시 확인하지 못했습니다. 완성본에서 한번 봐 주세요.' } } : x))
      return rev + 1
    },
    async videoFaces(id) { const j = jobs.find(x => x.id === id) ?? (id === 'demo-faces' ? { look: { manual: true }, finished_at: null, faces_ok_at: null, plan: { voice_note: '지나가는 방문객 얼굴이 남았는지 다시 확인하지 못했습니다. 완성본에서 한번 봐 주세요.' } } : null); return j ? { open: facesOpen(j), plan: j.plan } : { open: false, plan: null } },
    async videoFacesOk(id) { jobs = jobs.map(x => (x.id === id ? { ...x, faces_ok_at: new Date().toISOString() } : x)) },
    async videoEditAgain(id) {
      const j = jobs.find(x => x.id === id && remakable(x))
      if (!j) throw new ApiError('완성된 영상만 고칠 수 있습니다.')
      const next = `${id}-${jobs.length}`
      jobs = [{ ...j, id: next, parent_id: id, rev: 0, status: '멘트 확인', created_at: new Date().toISOString(), result_path: null, preview_path: null }, ...jobs]
      return next
    },
    async removeVideo(id) {
      const j = jobs.find(x => x.id === id)
      if (!j) throw new ApiError('이미 지웠거나 없는 자료입니다.')
      jobs = jobs.filter(x => x.id !== id)
      demoTrash('video', id, j.title, () => { jobs = [...jobs, j.status === '대기' || j.status === '멘트 확인' ? { ...j, status: '취소' as const } : j].sort((a, b) => b.created_at.localeCompare(a.created_at)) })
    },
    async marketingFlow() {
      if (!harness) return null
      return { at: new Date(now).toISOString(),
        analyze: { competitor_posts_7d: 2, competitors: 7, research_7d: { '트렌드·밈': 14, '팝업 정보': 13 }, latest_trend: null },
        create: { campaigns_14d: 1, campaign_status: { draft: 2 }, ai_drafts: 0, video: { 완료: 2 } },
        publish: { content_status: { '작성 중': 2 }, content_14d: 2 },
        ads: { settings: { mode: 'suggest', monthly_cap: 0, daily_cap: 0, kill_switch: false }, proposals: 0, meta_drafts: {} },
        inquiries: { total_30d: 79, new: 13, from_ads_30d: 18, tagged_30d: 30, direct_30d: 12 },
        deals: { linked_90d: 1, by_status: { 문의: 1 } },
        by_campaign: [{ campaign: '(꼬리표 없음)', source: '–', inquiries: 31, direct: 12, projects: 1, won: 0 }, { campaign: '[시험] report26h1', source: 'meta', inquiries: 18, direct: 0, projects: 0, won: 0 }] }
    },
    async marketingCalendar(weekStart) {
      if (!harness) return null
      const k = new Date(now + 9 * 3600_000); const dow = (k.getUTCDay() + 6) % 7
      const monday = new Date(k.getTime() - dow * 86_400_000).toISOString().slice(0, 10)
      const start = weekStart ?? monday
      const day = (i: number) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10)
      const all = [
        { id: 'w1', type: 'content' as const, title: '[시험] 연말 팝업 준비 체크리스트', status: '작성 중', channels: ['인스타그램', '네이버 블로그'], at: 1 },
        { id: 'w2', type: 'content' as const, title: '[시험] 성수 팝업 상권 리포트', status: '발행 기록', channels: ['네이버 블로그', '홈페이지'], at: 2 },
        { id: 'w3', type: 'video' as const, title: '[시험] 팝업 빠른 컷', status: '완료', channels: ['영상'], at: 3 },
        { id: 'w4', type: 'content' as const, title: '[시험] 브랜드 인터뷰 · 서면', status: '검수 중', channels: ['인스타그램'], at: 4 },
      ]
      const items = all.filter(x => start === monday || plans.has(x.id)).map(x => ({ ...x, day: plans.get(x.id) ?? day(x.at), planned: plans.has(x.id) })).filter(x => x.day >= start && x.day <= day(6))
      return { week_start: start, items, unplanned: all.filter(x => x.type === 'content' && x.status !== '발행 기록' && !plans.has(x.id)).map(({ id, title, status }) => ({ id, title, status })) }
    },
    async setContentPlan(itemId, date) { if (date) plans.set(itemId, date); else plans.delete(itemId) },
    async marketingCreatives() {
      if (!harness) return null
      return {
        days: 180, untagged: { inquiries: 49, direct: 12, projects: 1, won: 0, project_ids: ['hp4'] },
        projects: [
          { id: 'hp1', status: '진행', amount: 14_904_545, quoted: true },
          { id: 'hp2', status: '문의', amount: null, quoted: true },
          { id: 'hp3', status: '완료', amount: null, quoted: false },
          { id: 'hp4', status: '문의', amount: null, quoted: false },
        ],
        contents: [
          { id: 'w2', title: '[시험] 성수 팝업 상권 리포트', status: '발행 기록', updated_at: new Date(now - 2 * 86_400_000).toISOString(), channels: [{ channel: '네이버 블로그', status: '발행', url: 'https://example.com/1' }, { channel: '홈페이지', status: '발행', url: 'https://example.com/2' }] },
          { id: 'w5', title: '[시험] 팝업 철거 체크리스트', status: '발행 기록', updated_at: new Date(now - 9 * 86_400_000).toISOString(), channels: [{ channel: '네이버 블로그', status: '발행', url: 'https://example.com/3' }] },
        ],
        campaigns: [{ id: 'harness-campaign-1', title: '[시험] 팝업 대행 문의 2주', platform: 'meta', status: 'ready' }],
        tags: [
          { campaign: '성수-팝업-상권-리포트', source: 'naver_blog', inquiries: 9, direct: 3, projects: 2, won: 1, last_at: new Date(now - 86_400_000).toISOString(), project_ids: ['hp1', 'hp2'] },
          { campaign: '성수-팝업-상권-리포트', source: 'instagram', inquiries: 4, direct: 0, projects: 0, won: 0, last_at: new Date(now - 86_400_000).toISOString() },
          { campaign: 'harness-campaign-1', source: 'meta', inquiries: 7, direct: 2, projects: 1, won: 1, last_at: new Date(now - 86_400_000).toISOString(), project_ids: ['hp3'] },
          { campaign: '[시험] report26h1', source: 'website', inquiries: 12, direct: 0, projects: 0, won: 0, last_at: new Date(now - 86_400_000).toISOString() },
        ],
      }
    },
    async marketingTrend() {
      if (!harness) return null
      const shape = [2, 3, 1, 4, 2, 0, 1, 3, 5, 4, 2, 1, 0, 2, 3, 6, 9, 5, 3, 2, 1, 2, 4, 3, 2, 1, 3, 4, 2, 3]
      return {
        daily: shape.map((v, i) => ({ d: new Date(now - (29 - i) * 86_400_000).toISOString().slice(0, 10), total: v, direct: Math.round(v / 4), ads: Math.round(v / 3) })),
        prev: { total: 61, direct: 9, ads: 22, tagged: 19 },
        by_source: [{ source: '직접 · 출처 모름', inquiries: 49, projects: 1 }, { source: '[시험] meta', inquiries: 18, projects: 0 }, { source: '[시험] naver', inquiries: 8, projects: 0 }, { source: '[시험] instagram', inquiries: 4, projects: 0 }],
        by_kind: [{ kind: '리포트 신청', inquiries: 52 }, { kind: '구독', inquiries: 15 }, { kind: '문의', inquiries: 12 }],
        week_start: (() => { const k = new Date(now + 9 * 3600_000); const dow = (k.getUTCDay() + 6) % 7; return new Date(k.getTime() - dow * 86_400_000).toISOString().slice(0, 10) })(),
        week: [
          { id: 'w1', type: 'content', title: '[시험] 연말 팝업 준비 체크리스트', status: '작성 중', at: new Date(now - 3 * 86_400_000).toISOString(), channels: ['인스타그램', '블로그'] },
          { id: 'w2', type: 'content', title: '[시험] 성수 팝업 상권 리포트', status: '발행 기록', at: new Date(now - 2 * 86_400_000).toISOString(), channels: ['블로그', '뉴스레터', '홈페이지'] },
          { id: 'w3', type: 'video', title: '[시험] 팝업 빠른 컷', status: '완료', at: new Date(now - 86_400_000).toISOString(), channels: ['영상'] },
          { id: 'w4', type: 'content', title: '[시험] 브랜드 인터뷰 · 서면', status: '검수 중', at: new Date(now).toISOString(), channels: ['인스타그램'] },
        ],
      }
    },
    async videoPreviewUrl() { throw new ApiError('체험 모드에는 미리보기가 없습니다.') },
  }
}

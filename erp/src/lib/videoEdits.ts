// 영상 편집 요청의 순수 규칙 · 형식 (화면과 시험이 함께 씀 · 서버 호출 없음)
import type { CoverStyle, ReelCard, ReelLook, ReelSeries } from './studio/reelEdit'
import { isGuide, isManual, MANUAL_HINT, manualProblem, manualSeries } from '../../supabase/functions/video-worker/manual.ts'

export type VideoTemplate = 'cuts' | 'walkthrough' | 'detail'
type VideoJobStatus = '대기' | '편집 중' | '멘트 확인' | '완료' | '실패' | '취소'
interface VideoPlanSegment { clip: number; start: number; duration: number; caption: string }
type VideoRole = 'open' | 'brand' | 'space' | 'close'
interface VideoPlanBlock { label: string; say: string; role?: VideoRole; facts?: [string, string][]; source?: string; card?: ReelCard }
export interface VideoCover { /** 커버 모양 (form 'two') */ style?: CoverStyle; name: string; tags: string[]; lines: string[] }
export interface VideoPlan {
  by?: 'claude' | 'rule'; title_caption?: string; note?: string; segments?: VideoPlanSegment[]; clips?: string[]
  /** 2026-12-23 새 편집 방식부터: 대사 · 목소리 · 내려받지 못한 파일 */
  blocks?: VideoPlanBlock[]; clips_used?: number; voice?: boolean; voice_note?: string; unread?: string[]
  /** 'two': 질문으로 여는 릴스 (2026-12-24) */ form?: 'two'; /** 시리즈 릴스 (2026-12-26) */ series?: ReelSeries
  /** 첫 3초 규칙으로 쓴 릴스 (2026-12-25 · 넘긴 비율을 견주려고 남김) */ hook?: number
  /** 로고만 나오는 화면 없이 로고를 장면 위에 작게만 (2027-01-02). 없으면 예전 릴스 */ corner?: number
  /** 멘트에 쓴 기사들 */ sources?: { press: string; title: string; url: string }[]
  /** 표지 (2026-12-23) · path 는 미리보기 그림 */
  cover?: VideoCover & { path?: string | null }
}
export interface VideoEditJob {
  id: string; created_at: string; created_by: string | null; title: string; source_folder: string
  template: VideoTemplate; instructions: string | null; target_seconds: number; status: VideoJobStatus
  parent_id: string | null; claimed_at: string | null; finished_at: string | null
  script_ok_at?: string | null; /** 사람이 방문객 얼굴을 확인한 때 (reelPublish.ts facesOpen) */ faces_ok_at?: string | null; /** 화면에서 고친 횟수 (같이 고칠 때 겹침 확인) */ rev?: number; look?: ReelLook | null
  plan: VideoPlan | null; result_path: string | null; preview_path: string | null; duration_seconds: number | null; error: string | null
}
export interface VideoSourceFolder { path: string; files: number; bytes: number | null; newest_at: string | null }
export interface VideoEditInput { title: string; source_folder: string; template: VideoTemplate; instructions: string; target_seconds: number; review_script: boolean; parent_id?: string | null; /** 고른 템플릿의 글자 · 로고 자리 */ look?: ReelLook | null }
/** 팀원이 고친 멘트: says 는 지시서 블록 순서 그대로, 공간 소개를 비우면 그 장면은 빠진다 */
export interface VideoScript { says: string[]; facts: [string, string][]; cover: VideoCover }

export const VIDEO_TEMPLATES: { key: VideoTemplate; label: string; help: string }[] = [
  { key: 'cuts', label: '팝업 소개', help: '공간 소개에서 볼거리를 하나씩 보여 줍니다.' },
  { key: 'walkthrough', label: '공간 걸어 보기', help: '입구에서 안쪽으로 흐름이 이어지게 보여 줍니다.' },
  { key: 'detail', label: '디테일', help: '소품 · 마감 · 굿즈를 가까이 찍은 장면 위주입니다.' },
]
/** 시작 · 브랜드 · 공간 · 마지막 멘트가 다 들어가야 해서 30초부터 */
export const VIDEO_SECONDS = [20, 30, 45, 60]
/** 60은 '59초까지'로 만든다 (2026-12-24 대표 '59초로 만들어' · 저장값은 그대로) */
export const secondsLabel = (s: number) => `${s === 60 ? 59 : s}초`
export const FACT_NAMES = ['주소', '기간', '운영']

/** 작업 처리기가 5분 안에 다녀갔으면 켜져 있는 것으로 본다 */
export function workerState(seenAt: string | null, now = Date.now()): 'on' | 'off' | 'never' {
  if (!seenAt) return 'never'
  return now - new Date(seenAt).getTime() < 5 * 60_000 ? 'on' : 'off'
}

/** 촬영 폴더 길을 화면용으로: 맨 끝 폴더 이름 + 그 앞 길 */
export function folderLabel(path: string): { name: string; parent: string } {
  const parts = path.split('/').filter(Boolean)
  const name = parts.pop() ?? path
  // '원본' 처럼 뜻 없는 끝 폴더면 한 단계 위 이름을 함께
  const generic = /^(원본|raw|video|영상|촬영본)$/i.test(name) && parts.length > 0
  return { name: generic ? `${parts[parts.length - 1]} / ${name}` : name, parent: (generic ? parts.slice(0, -1) : parts).slice(-3).join(' › ') }
}

/** 멘트가 릴스의 어느 자리인지 */
const CARD: Record<ReelCard['kind'], string> = { number: '숫자', news: '기사', why: '왜?', turn: '바뀐 것', steps: '원리 · 순서', when: '기간' }
export function roleLabel(blocks: VideoPlanBlock[], i: number, two = false): string {
  const b = blocks[i], role = b.role ?? (i === 0 ? 'open' : i === blocks.length - 1 ? 'close' : 'space')
  if (two) return role === 'open' ? '여는 질문' : role === 'close' ? '마지막 질문' : b.card ? CARD[b.card.kind] : b.label || (role === 'brand' ? '소개' : '장면')
  if (role === 'open') return '시작 멘트'
  if (role === 'close') return '마지막 멘트'
  return `${role === 'brand' ? '브랜드 소개' : '공간 소개'}${b.label ? ` · ${b.label}` : ''}`
}
export function scriptOf(plan: VideoPlan): VideoScript {
  const blocks = plan.blocks ?? [], had = blocks.find(b => b.role === 'close')?.facts ?? []
  return { says: blocks.map(b => b.say), facts: FACT_NAMES.map(k => [k, had.find(f => f[0] === k)?.[1] ?? '']), cover: { ...(plan.cover?.style ? { style: plan.cover.style } : {}), name: plan.cover?.name ?? '', tags: plan.cover?.tags ?? [], lines: plan.cover?.lines ?? [] } }
}
export function scriptProblem(plan: VideoPlan, s: VideoScript): string | null {
  const blocks = plan.blocks ?? []
  if (s.says.some(t => t.trim().length > 90)) return '멘트는 한 칸에 90자까지입니다.'
  // 직접 쓰는 릴스: 안내 글이 남은 장면은 만들지 않는다 (DB video_script_confirm 도 거절)
  const left = blocks.findIndex((b, i) => isGuide(s.says[i]) || (!!s.says[i]?.trim() && b.card?.kind === 'steps' && b.card.steps.some(x => isGuide(x.label))))
  if (left >= 0) return `${left + 1}번 장면을 아직 적지 않았습니다. 멘트와 단계 이름을 적어 주세요.`
  if (blocks.some((b, i) => b.role !== 'space' && !s.says[i]?.trim())) return plan.form === 'two' ? '여는 질문, 소개, 마지막 질문은 비울 수 없습니다.' : '시작 멘트 · 브랜드 소개 · 마지막 멘트는 비울 수 없습니다.'
  if (!blocks.some((b, i) => b.role === 'space' && s.says[i]?.trim())) return plan.form === 'two' ? '아이템 장면이 하나는 있어야 합니다.' : '공간 소개 멘트가 하나는 있어야 합니다.'
  if (!s.cover.name.trim()) return plan.form === 'two' ? '커버의 첫 줄을 적어 주세요.' : '표지에 적을 팝업 이름을 적어 주세요.'
  return null
}
/** 말하는 길이 어림 (1초에 6자 · 멘트 사이 0.3초 · 끝 화면 3초) */
export const scriptSeconds = (says: string[], two = false) => Math.round((two ? 2.7 : 3) + says.reduce((a, t) => a + (t.trim() ? t.replace(/[^가-힣A-Za-z0-9]/g, '').length / (two ? 6.5 : 6) + 0.3 : 0), 0))

const words = (t: string) => t.normalize('NFC').toLowerCase().split(/[^0-9a-z가-힣]+/).filter(w => w.length > 1 && !/^(팝업|스토어|둘러보기|릴스|영상|원본|소개|빠른|편집본|\d+)$/.test(w))
/** 제목과 고른 폴더가 서로 다른 팝업으로 보이면 알려 준다 (막지는 않음) */
export function folderMismatch(title: string, path: string): boolean {
  const want = words(title)
  const have = path.normalize('NFC').toLowerCase()
  return !!path && want.length > 0 && !want.some(w => have.includes(w))
}

/** 완성본에 대해 한 줄로: 무엇을 얼마나 썼는지 */
export function videoMadeLine(plan: VideoPlan, manual = false): string {
  const parts = [`컷 ${plan.segments?.length ?? 0}개`]
  if (plan.clips_used) parts.push(`촬영 영상 ${plan.clips_used}개 사용`)
  if (plan.voice !== undefined) parts.push(plan.voice ? (manual ? '맥이 읽은 목소리' : 'AI 목소리') : '목소리 없음')
  parts.push(manual ? '사람이 멘트를 쓰고 장면을 골랐습니다' : plan.by === 'claude' ? 'AI 가 이야기와 장면을 정했습니다' : 'AI 를 쓰지 못해 고르게 나눠 이었습니다')
  return parts.join(' · ')
}

/** 실패한 이유를 쉬운 말로, 그리고 무엇을 하면 되는지. hand 는 '직접 쓰기'로 바꿔 요청할 수 있는 것 (ROUTE 는 안 됨) */
export function failHelp(error: string | null, hand = false): { why: string; todo: string } {
  const e = error ?? ''
  if (/내려받지 못|읽을 수 있는 영상이 없/.test(e)) return { why: /내려받지 못/.test(e) ? e : '촬영 영상을 드라이브에서 내려받지 못했습니다.', todo: '영상 만드는 맥미니가 켜져 있고 인터넷과 구글 드라이브가 연결됐는지 본 뒤 다시 요청을 눌러 주세요.' }
  if (/폴더를 찾지 못|허용된 촬영 폴더/.test(e)) return { why: '고른 촬영 폴더를 드라이브에서 찾지 못했습니다. 이름이 바뀌었거나 옮겨졌을 수 있습니다.', todo: '다시 요청을 누르고 촬영 폴더를 새로 골라 주세요.' }
  if (/영상 파일이 없/.test(e)) return { why: '고른 폴더에 영상이 없습니다.', todo: '영상을 넣은 뒤 다시 요청하거나 다른 폴더를 골라 주세요.' }
  if (/저장 공간이 모자/.test(e)) return { why: e.replace(/ 맥에서 안 쓰는.*$/, ''), todo: '맥미니에서 안 쓰는 파일을 비운 뒤 다시 요청을 눌러 주세요.' }
  if (/멘트 없는 영상을/.test(e)) return { why: e.split(' 멘트 없는')[0].replace(MANUAL_HINT, '').trim(), todo: hand && (e.includes(MANUAL_HINT) || /크레딧|한도|횟수/.test(e)) ? "다시 요청을 누르고 '멘트 쓰기'에서 '직접 쓰기'를 고르면 AI 없이 바로 만들 수 있습니다. AI 로 만들려면 사용 한도가 돌아온 뒤 다시 요청해 주세요." : /크레딧|한도|횟수/.test(e) ? 'AI 사용 한도를 확인한 뒤 다시 요청을 눌러 주세요.' : '다시 요청을 눌러 주세요.' }
  if (/맞는 발음으로 녹음하지 못/.test(e)) return { why: e.split(' 글을 조금')[0], todo: '다시 요청을 누르고 그 멘트의 글을 조금 바꿔 주세요.' }
  if (/목소리 없는 영상을/.test(e)) return { why: e.split(' 목소리 없는')[0], todo: '목소리 없는 영상은 완성본으로 남기지 않습니다. 다시 요청을 눌러 주세요.' }
  if (/영상이 바뀌었/.test(e)) return { why: '멘트를 확인하는 사이 촬영 폴더의 영상이 바뀌었습니다.', todo: '다시 요청을 눌러 주세요. 멘트는 새로 씁니다.' }
  return { why: '영상을 만드는 중에 프로그램이 멈췄습니다.', todo: `다시 요청을 눌러 주세요. 또 실패하면 이 내용을 개발 쪽에 보내 주세요: ${e || '기록 없음'}` }
}

export function videoInputProblem(input: VideoEditInput): string | null {
  if (!input.title.trim()) return '제목을 적어 주세요.'
  if (input.title.trim().length > 120) return '제목은 120자까지입니다.'
  if (!input.source_folder) return '촬영 폴더를 골라 주세요.'
  if (input.instructions.length > 2000) return '지시는 2,000자까지입니다.'
  const series = isManual(input.look) ? manualSeries(input.look?.series) : null
  if (series) return manualProblem(input.instructions, series)
  return null
}
/** 이 폴더와 시리즈로 이미 확인한 멘트가 있는 요청. 있으면 새로 쓰지 않고 그 글로 다시 만들 수 있다 (DB video_edit_again 과 같은 조건) */
export const remakable = (j: VideoEditJob) => !!j.plan?.blocks?.length && (j.status === '완료' || (j.status === '실패' && !!j.script_ok_at))
export const lastMade = (jobs: VideoEditJob[], folder: string, series: ReelSeries | undefined): VideoEditJob | null =>
  (folder && series && jobs.find(j => j.source_folder === folder && j.look?.series === series && remakable(j))) || null

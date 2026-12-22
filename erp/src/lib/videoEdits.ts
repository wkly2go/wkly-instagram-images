// 영상 편집 요청의 순수 규칙 · 형식 (화면과 시험이 함께 씀 · 서버 호출 없음)
export type VideoTemplate = 'cuts' | 'walkthrough' | 'detail'
type VideoJobStatus = '대기' | '편집 중' | '완료' | '실패' | '취소'
interface VideoPlanSegment { clip: number; start: number; duration: number; caption: string }
interface VideoPlanBlock { label: string; say: string }
interface VideoPlan {
  by?: 'claude' | 'rule'; title_caption?: string; note?: string; segments?: VideoPlanSegment[]; clips?: string[]
  /** 2026-12-23 새 편집 방식부터: 대사 · 목소리 · 내려받지 못한 파일 */
  blocks?: VideoPlanBlock[]; clips_used?: number; voice?: boolean; voice_note?: string; unread?: string[]
}
export interface VideoEditJob {
  id: string; created_at: string; created_by: string | null; title: string; source_folder: string
  template: VideoTemplate; instructions: string | null; target_seconds: number; status: VideoJobStatus
  parent_id: string | null; claimed_at: string | null; finished_at: string | null
  plan: VideoPlan | null; result_path: string | null; preview_path: string | null; duration_seconds: number | null; error: string | null
}
export interface VideoSourceFolder { path: string; files: number; bytes: number | null; newest_at: string | null }
export interface VideoEditInput { title: string; source_folder: string; template: VideoTemplate; instructions: string; target_seconds: number; parent_id?: string | null }

export const VIDEO_TEMPLATES: { key: VideoTemplate; label: string; help: string }[] = [
  { key: 'cuts', label: '팝업 소개', help: '눈에 띄는 장면으로 시작해 볼거리를 하나씩 보여 줍니다.' },
  { key: 'walkthrough', label: '공간 걸어 보기', help: '입구에서 안쪽으로 흐름이 이어지게 보여 줍니다.' },
  { key: 'detail', label: '디테일', help: '소품 · 마감 · 굿즈를 가까이 찍은 장면 위주입니다.' },
]
export const VIDEO_SECONDS = [15, 20, 30, 45, 60]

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

const words = (t: string) => t.normalize('NFC').toLowerCase().split(/[^0-9a-z가-힣]+/).filter(w => w.length > 1 && !/^(팝업|스토어|둘러보기|릴스|영상|원본|소개|빠른|편집본|\d+)$/.test(w))
/** 제목과 고른 폴더가 서로 다른 팝업으로 보이면 알려 준다 (막지는 않음) */
export function folderMismatch(title: string, path: string): boolean {
  const want = words(title)
  const have = path.normalize('NFC').toLowerCase()
  return !!path && want.length > 0 && !want.some(w => have.includes(w))
}

/** 완성본에 대해 한 줄로: 무엇을 얼마나 썼는지 */
export function videoMadeLine(plan: VideoPlan): string {
  const parts = [`컷 ${plan.segments?.length ?? 0}개`]
  if (plan.clips_used) parts.push(`촬영 영상 ${plan.clips_used}개 사용`)
  if (plan.voice !== undefined) parts.push(plan.voice ? 'AI 목소리' : '목소리 없음')
  parts.push(plan.by === 'claude' ? 'AI 가 이야기와 장면을 정했습니다' : 'AI 를 쓰지 못해 고르게 나눠 이었습니다')
  return parts.join(' · ')
}

export function videoInputProblem(input: VideoEditInput): string | null {
  if (!input.title.trim()) return '제목을 적어 주세요.'
  if (input.title.trim().length > 120) return '제목은 120자까지입니다.'
  if (!input.source_folder) return '촬영 폴더를 골라 주세요.'
  if (input.instructions.length > 2000) return '지시는 2,000자까지입니다.'
  return null
}

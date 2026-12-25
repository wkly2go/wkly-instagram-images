// 구글 로그인 창으로 유튜브 · 방문 통계를 연결 (제작실 '채널 연결' 카드와 외부 연결 화면이 같이 씀). 결과를 알리는 한 줄을 돌려준다
import type { Api } from './api'
import { analyticsCode, youtubeCode, youtubeCommentCode } from './gdrive'

// 체험 모드에는 구글 로그인 창을 띄우지 않음
const demo = !import.meta.env.VITE_SUPABASE_URL
async function login(api: Api, open: (clientId: string) => Promise<string>): Promise<string | null> {
  if (demo) return 'demo'
  const id = await api.getGoogleClientId()
  return id ? open(id) : null
}
const NEED = '회사 구글 로그인 연결이 먼저 필요합니다. (드라이브 설정)'

export async function connectYoutube(api: Api): Promise<string> {
  const code = await login(api, youtubeCode)
  if (!code) return NEED
  const c = await api.connectYoutube(code)
  return c?.problem ?? `유튜브 채널 '${c?.name ?? ''}'을 연결했습니다.`
}
export async function connectYoutubeComments(api: Api): Promise<string> {
  const code = await login(api, youtubeCommentCode)
  if (!code) return NEED
  await api.connectYoutubeComments(code)
  return '유튜브 댓글을 연결했습니다.'
}
export async function connectGoogleStats(api: Api): Promise<string> {
  const code = await login(api, analyticsCode)
  if (!code) return NEED
  const r = await api.connectAnalytics(code)
  return r.ga4?.ok && r.gsc?.ok ? '구글 방문과 검색 통계를 연결했습니다.' : '연결했습니다. 아래에 남은 일을 확인해 주세요.'
}

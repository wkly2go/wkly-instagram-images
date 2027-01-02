/** 화면 오류를 보내는 길 (채우는 곳 supabaseApi · 쓰는 곳 screenError). 첫 화면을 가볍게 두려고 나눔 */
export type SendError = (build: string, area: string, note: string) => PromiseLike<unknown>
export const errorSink: { send: SendError | null } = { send: null }

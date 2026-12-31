import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react'
import { composeNow, onCompose, openCompose } from '../lib/mailCompose'
import { useRouter, withQuery } from '../lib/router'

const MailCompose = lazy(() => import('./MailCompose'))
/** 메일 쓰기 창 자리 (2026-12-31) — 틀(Shell)에 하나. 창은 처음 열 때 불러옴 · 주소에 mail=번호 가 있으면(알림) 그 메일을 엶 */
export function MailComposeHost() {
  const c = useSyncExternalStore(onCompose, composeNow)
  const { path, query, navigate } = useRouter()
  const id = query.get('mail')
  useEffect(() => {
    if (!id) return
    navigate(withQuery(path, query, { mail: null }), { replace: true })
    openCompose({ draftId: id })
  }, [id])
  return c && <Suspense fallback={null}><MailCompose key={c.n} opts={c.opts} /></Suspense>
}

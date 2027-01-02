// 협업 화이트보드 화면 (로드맵 3단계 · 2026-11-20 · /board?id=<보드 id>) — 넓게 보기 + 공용 편집기(components/BoardEditor)
import { useEffect, useState } from 'react'
import { useRouter } from '../lib/router'
import BoardEditor from '../components/BoardEditor'
import { envReady } from '../lib/sameEnv'

export default function BoardPage() {
  const { query } = useRouter()
  // 넓게 보기: 채팅 칸 · 오른쪽 일정 칸 숨김
  useEffect(() => {
    document.documentElement.setAttribute('data-board-wide', '1')
    return () => document.documentElement.removeAttribute('data-board-wide')
  }, [])
  // 다른 PC 에서 쓰던 칸 · 도구 모양을 먼저 받고 엶
  const [ready, setReady] = useState(false)
  useEffect(() => { let on = true; void envReady().then(() => { if (on) setReady(true) }); return () => { on = false } }, [])
  if (!ready) return null
  // 보드마다 새로 띄움 — 같은 편집기가 주소만 바뀐 채 남아 앞 보드의 저장이 뒤섞이지 않게 (2026-12-19)
  return <BoardEditor key={query.get('id') ?? ''} id={query.get('id') ?? ''} />
}

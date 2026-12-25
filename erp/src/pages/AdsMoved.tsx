// 예전 /ads 주소: 콘텐츠 제작실의 새 자리로 바로 옮김 (lib/adsMoved)
import { useEffect } from 'react'
import { adsMoved } from '../lib/adsMoved'
import { useRouter } from '../lib/router'

export default function AdsMoved() {
  const { path, query, navigate } = useRouter()
  useEffect(() => { if (path === '/ads') navigate(adsMoved(query), { replace: true }) }, [path, query, navigate])
  return null
}

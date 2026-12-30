// 효과 버전 보기 — 자료실 · 공유 링크가 같이 씀. 가둔 틀(sandbox) 안에서만 돈다 (lib/webDeck.ts)
import { webDeckPath } from '../lib/webDeck'

export function WebDeck({ url, title }: { url: string; title: string }) {
  // 열리자마자 방향키 · 스크롤로 넘길 수 있게 초점을 안으로
  return <iframe className="docv-web" src={webDeckPath(url)} title={title} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" allow="fullscreen" referrerPolicy="no-referrer" onLoad={e => e.currentTarget.focus()} />
}

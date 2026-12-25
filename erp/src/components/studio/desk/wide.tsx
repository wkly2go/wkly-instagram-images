// 넓게 보기: 인트라넷 메뉴를 덮고 화면 전체에서 고친다. 캐러셀과 릴스 편집이 같은 설정을 쓰고, 고른 것은 이 기기에 남는다
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, Minimize2 } from 'lucide-react'
import '../Studio.css'
import './Desk.css'

const KEY = 'wkly-studio-wide'
export function useWide() {
  const [wide, set] = useState(() => { try { return localStorage.getItem(KEY) !== '0' && matchMedia('(min-width: 1000px)').matches } catch { return false } })
  const flip = () => { set(!wide); try { localStorage.setItem(KEY, wide ? '0' : '1') } catch { /* 저장이 막힌 브라우저 */ } }
  return {
    wide,
    button: <button type="button" className="ce-tool" aria-label={wide ? '인트라넷 메뉴 보이기' : '넓게 보기'} title={wide ? '인트라넷 메뉴 보이기' : '넓게 보기'} onClick={flip}>{wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>,
    over: (view: ReactNode) => (wide ? createPortal(<div className="rv dk-over">{view}</div>, document.body) : <>{view}</>),
  }
}

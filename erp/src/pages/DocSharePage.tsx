// 회사 자료 공유 — 받는 분 화면 /d/<토큰> (2026-12-27)
//  - 로그인 없음 · 인트라넷 메뉴 없음 · 밝은 화면. 링크를 만든 자료 하나만 보이고 내려받을 수 있다
import { Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Download } from 'lucide-react'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { DOC_SHARE_TOKEN_RE, isImage, isPdf, isWeb, openSharedDoc, type SharedDoc } from '../lib/docShare'
import { WebDeck } from '../components/WebDeck'
import '../components/DocViewer.css'
import './DocSharePage.css'

const PdfPages = lazy(() => import('../components/PdfPages'))

export function mountDocShare(el: HTMLElement) {
  const token = window.location.pathname.match(/^\/d\/([^/?#]+)\/?$/)?.[1] ?? ''
  for (const [name, content] of [['robots', 'noindex, nofollow'], ['referrer', 'no-referrer']]) {
    const tag = document.createElement('meta')
    tag.name = name
    tag.content = content
    document.head.appendChild(tag)
  }
  document.querySelector('link[rel="manifest"]')?.remove()
  delete document.documentElement.dataset.theme // 받는 분 화면은 늘 밝게
  document.title = '공유 자료'
  createRoot(el).render(<ErrorBoundary area="공유 자료" full><DocSharePage token={DOC_SHARE_TOKEN_RE.test(token) ? token : null} /></ErrorBoundary>)
}

function DocSharePage({ token }: { token: string | null }) {
  const [doc, setDoc] = useState<SharedDoc | null>(null)
  const [state, setState] = useState<'loading' | 'gone' | 'network' | 'open'>(token ? 'loading' : 'gone')
  const load = async () => {
    if (!token) return
    setState('loading')
    const r = await openSharedDoc(token)
    if (!r.ok) { setState(r.reason); return }
    setDoc(r.doc); setState('open'); document.title = r.doc.title
  }
  useEffect(() => { void load() }, [token]) // eslint-disable-line react-hooks/exhaustive-deps
  if (state === 'loading') return <div className="dsp-msg"><p role="status">자료를 불러오고 있습니다.</p></div>
  if (state !== 'open' || !doc) return (
    <div className="dsp-msg"><div>
      <h1>{state === 'network' ? '자료를 불러오지 못했습니다' : '열 수 없는 링크입니다'}</h1>
      <p>{state === 'network' ? '인터넷 연결을 확인한 뒤 다시 시도해 주세요.' : '주소가 잘렸거나 공유 기한이 지났습니다. 자료를 보내 드린 담당자에게 알려 주세요.'}</p>
      {state === 'network' && <button type="button" className="btn btn-blue" onClick={() => void load()}>다시 시도</button>}
    </div></div>
  )
  // 열어 둔 지 1시간이 지나 주소가 만료됐을 수 있어 누를 때 새 주소를 받는다
  const download = async () => { const r = token ? await openSharedDoc(token) : null; if (r?.ok) { const a = document.createElement('a'); a.href = r.doc.download_url; a.download = r.doc.download_name ?? r.doc.file_name; a.click() } else setState(r?.reason ?? 'gone') }
  return (
    <div className="docv dsp">
      <header className="docv-bar"><b>{doc.title}</b><button type="button" className="btn btn-blue btn-sm" onClick={() => void download()}><Download size={14} /> 내려받기</button></header>
      {isPdf(doc.file_name, doc.mime) ? <Suspense fallback={<div className="pdfp-msg" role="status">자료를 불러오고 있습니다.</div>}><PdfPages url={doc.url} size={doc.file_size} onDownload={() => void download()} /></Suspense>
        : isWeb(doc.file_name) ? <WebDeck url={doc.url} title={doc.title} />
        : isImage(doc.file_name, doc.mime) ? <div className="docv-img"><img src={doc.url} alt={doc.title} /></div>
        : <div className="dsp-msg"><div><h1>{doc.file_name}</h1><p>화면에서 바로 볼 수 없는 형식입니다. 위의 '내려받기'로 받아 열어 주세요.</p></div></div>}
    </div>
  )
}

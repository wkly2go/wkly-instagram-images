// 뉴스레터를 받는 사람이 보는 모양 그대로 · 승인한 메일 파일 받기 (2026-12-25)
import { useMemo } from 'react'
import { Copy, Download } from 'lucide-react'
import { useApp } from '../../lib/app'
import { copyText } from '../../lib/board'
import { letterHtml, subjectOf, UNSUB, type LetterDoc } from '../../lib/studio/letter'
import { Button } from '../ui'
import './Letter.css'

/** 메일에 든 로고 주소. 받는 사람의 메일 앱이 읽으므로 늘 운영 주소 */
const HOME = 'https://wkly-erp.pages.dev'

export function LetterFrame({ doc, issue, phone }: { doc: LetterDoc; issue: string; phone?: boolean }) {
  // 틀 안에서는 스크립트가 돌지 않고, 링크만 새 창으로 열림
  const html = useMemo(() => letterHtml(doc, issue, window.location.origin).replace('<head>', '<head><base target="_blank">'), [doc, issue])
  return <div className={`ltr-frame${phone ? ' phone' : ''}`}><iframe title="뉴스레터 미리 보기" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={html} /></div>
}

export function LetterPost({ doc, issue }: { doc: LetterDoc; issue: string }) {
  const { toast } = useApp()
  const take = () => {
    const url = URL.createObjectURL(new Blob([letterHtml(doc, issue, HOME)], { type: 'text/html;charset=utf-8' }))
    Object.assign(document.createElement('a'), { href: url, download: `더위클리레터_${issue.replaceAll('-', '')}.html` }).click()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return <div className="ltr-post">
    <p className="rv-sub">인트라넷은 메일을 보내지 않습니다. 발송 도구에 아래 파일과 제목을 넣고, 광고 메일까지 동의한 구독자에게만 보냅니다. 파일 안의 {UNSUB} 자리는 발송 도구의 수신 거부 주소로 바꿉니다.</p>
    <div className="iva-btns"><Button kind="primary" size="sm" onClick={take}><Download size={13} /> 메일 파일 받기</Button><Button kind="outline" size="sm" onClick={() => void copyText(subjectOf(doc)).then(ok => toast(ok ? '메일 제목을 복사했습니다.' : '복사하지 못했습니다.'))}><Copy size={13} /> 제목 복사</Button></div>
  </div>
}

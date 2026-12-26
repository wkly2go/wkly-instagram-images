// 승인한 홈페이지 기사를 홈페이지 글쓰기에 옮기는 단추들 (게시 탭) — 배포로 보낸 그때의 글만 씀
import { Copy } from 'lucide-react'
import { useApp } from '../../lib/app'
import { copyText } from '../../lib/board'
import { articleHtml, type ArticleDoc } from '../../lib/studio/interviewArticle'
import { Button } from '../ui'

export function InterviewPost({ doc }: { doc: ArticleDoc }) {
  const { toast } = useApp()
  const plain = (label: string, v: string) => void copyText(v.trim()).then(ok => toast(ok ? `${label} 복사했습니다.` : '복사하지 못했습니다. 글을 직접 선택해 주세요.'))
  const body = async () => {
    const html = articleHtml(doc)
    try {
      const text = new DOMParser().parseFromString(html.replace(/<\/(p|h2|h3|tr)>|<br>/g, '$&\n'), 'text/html').body.textContent ?? ''
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
      toast('본문을 복사했습니다. 글쓰기 칸에 붙여 넣어 주세요.')
    } catch { toast('이 브라우저에서는 서식을 함께 복사하지 못합니다. PC 크롬에서 다시 눌러 주세요.') }
  }
  return (
    <ol className="iva-steps">
      <li><span>홈페이지 인터뷰 게시판에서 글쓰기를 열고 분류를 &apos;{doc.category}&apos;로 고릅니다.</span></li>
      <li><span>제목과 본문을 붙여 넣습니다.</span><span className="iva-btns"><Button kind="outline" size="sm" onClick={() => plain('제목을', doc.title)}><Copy size={13} /> 제목 복사</Button><Button kind="outline" size="sm" onClick={() => void body()}><Copy size={13} /> 본문 복사</Button></span></li>
      <li><span>첫 사진은 대표 이미지로, 나머지는 요약 표 아래에 넣습니다.</span></li>
      <li><span>검색용 제목을 넣고 올린 뒤 주소를 적습니다.</span><span className="iva-btns"><Button kind="outline" size="sm" onClick={() => plain('검색용 제목을', doc.seo)}><Copy size={13} /> 검색용 제목 복사</Button></span></li>
    </ol>
  )
}

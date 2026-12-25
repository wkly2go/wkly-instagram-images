// 승인한 트렌드 나우를 홈페이지 글쓰기에 옮기는 단추들 (배포 단계) — 검수에 보낸 그때의 글만 씀
import { Copy } from 'lucide-react'
import { useApp } from '../../lib/app'
import { copyText } from '../../lib/board'
import { articleHtml, type TrendDoc } from '../../lib/studio/trendArticle'
import { Button } from '../ui'

export function TrendPost({ doc }: { doc: TrendDoc }) {
  const { toast } = useApp()
  const plain = (label: string, v: string) => void copyText(v).then(ok => toast(ok ? `${label} 복사했습니다.` : '복사하지 못했습니다. 다시 눌러 주세요.'))
  const body = async () => {
    const html = articleHtml(doc)
    try {
      const text = new DOMParser().parseFromString(html.replace(/<\/(p|h\d|li|tr)>|<br>/g, '$&\n'), 'text/html').body.textContent ?? ''
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
      toast('본문을 복사했습니다. 글쓰기 칸에 붙여 넣어 주세요.')
    } catch { toast('이 브라우저에서는 서식을 함께 복사하지 못합니다. PC 크롬에서 다시 눌러 주세요.') }
  }
  return (
    <ol className="iva-steps">
      <li><span>홈페이지 트렌드 게시판에서 글쓰기를 열고 분류를 &apos;트렌드 리포트&apos;로 고릅니다.</span></li>
      <li><span>제목과 본문을 붙여 넣습니다. 모양이 달라지면 글쓰기의 코드 보기에 코드를 넣습니다.</span><span className="iva-btns"><Button kind="outline" size="sm" onClick={() => plain('제목을', doc.title.trim())}><Copy size={13} /> 제목 복사</Button><Button kind="outline" size="sm" onClick={() => void body()}><Copy size={13} /> 본문 복사</Button><Button kind="outline" size="sm" onClick={() => plain('코드를', articleHtml(doc))}><Copy size={13} /> 코드 복사</Button></span></li>
      <li><span>사진 세 장을 &apos;[사진 넣기]&apos; 자리에 순서대로 넣고 그 글자는 지웁니다. 첫 사진이 대표 이미지입니다.</span></li>
      <li><span>올린 뒤 주소를 적습니다.</span></li>
    </ol>
  )
}

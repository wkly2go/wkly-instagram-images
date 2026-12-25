// 검수함 목록에 보일 표지 한 장 (1080x1350)
import { md, type LetterDoc } from '../../lib/studio/letter'

export async function letterCover(doc: LetterDoc, issue: string): Promise<File> {
  const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1350 }), g = c.getContext('2d')!
  const logo = new Image()
  logo.src = '/letter/logo-theweekly.png'
  await Promise.all([logo.decode(), document.fonts.load("900 60px 'Pretendard Variable'", '더위클리').catch(() => undefined)])
  const font = (w: number, s: number) => { g.font = `${w} ${s}px 'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif` }
  g.fillStyle = '#FFEE08'; g.fillRect(0, 0, 1080, 1350)
  g.drawImage(logo, 72, 90, 936, 936 * logo.naturalHeight / logo.naturalWidth)
  g.fillStyle = '#000'
  font(700, 34); g.fillText('더위클리 레터', 72, 290); g.textAlign = 'right'; g.fillText(`${md(doc.from)} ~ ${md(doc.to)}`, 1008, 290); g.textAlign = 'left'
  let y = 400
  for (const x of doc.corners) {
    g.fillStyle = '#000'; g.fillRect(82, y + 10, 140, 76)
    g.fillStyle = '#fff'; g.fillRect(72, y, 140, 76); g.lineWidth = 3; g.strokeRect(72, y, 140, 76)
    g.fillStyle = '#000'; font(900, 40); g.fillText(x.key, 100, y + 53)
    font(700, 40)
    // 낱말 단위로 두 줄까지
    let row = '', n = 0
    for (const w of x.title.split(' ')) {
      const next = row ? `${row} ${w}` : w
      if (row && g.measureText(next).width > 740) { g.fillText(n ? `${row} …` : row, 262, y + 36 + n * 54); row = w; if (++n > 1) break } else row = next
    }
    if (n < 2) g.fillText(row, 262, y + 36 + n * 54)
    y += 190
  }
  g.fillRect(72, 1200, 936, 3)
  font(500, 32); g.fillText(`인터뷰  ${doc.talk.brand}`.slice(0, 48), 72, 1262)
  const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('표지를 만들지 못했습니다. 다시 눌러 주세요.')
  return new File([blob], `더위클리레터_${issue.replaceAll('-', '')}.png`, { type: 'image/png' })
}

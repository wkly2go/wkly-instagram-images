// 시험용: hwpx 본문 XML 에서 문단 글만 꺼냄 (올바른 XML 인지도 함께 확인)
export function hwpxLines(xml: string): string[] {
  const open = (xml.match(/<hp:p[ >]/g) ?? []).length, close = (xml.match(/<\/hp:p>/g) ?? []).length
  if (open !== close) throw new Error(`문단 여닫기 불일치 ${open}/${close}`)
  const un = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  return [...xml.matchAll(/<hp:p[ >][\s\S]*?<\/hp:p>/g)].map(m => [...m[0].matchAll(/<hp:t>([\s\S]*?)<\/hp:t>/g)].map(t => un(t[1])).join(''))
}

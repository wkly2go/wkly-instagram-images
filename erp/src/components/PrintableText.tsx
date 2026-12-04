// 비서가 답에 붙인 출력 표시를 단추로 바꿈 (2026-12-04 대표 '내비서가 출력할 수 있게 만들어')
//  '[[출력:제목]]' → 이 답을 A4 문서로 출력 · '[[파일출력:드라이브 주소|이름]]' → 그 파일을 받아 인쇄 창
import { useEffect, type ReactNode } from 'react'
import { Printer } from 'lucide-react'
import { useApp } from '../lib/app'
import { cleanForPrint } from '../lib/printTokens'
import { claimAutoPrint } from '../lib/autoPrint'
import './PrintableText.css'

/** auto: 방금 온 비서 답(id · 온 시각)이면 출력 표시를 단추를 기다리지 않고 바로 출력 — 같은 답은 한 번만 */
export function PrintableText({ text, always, auto, children }: { text: string; always?: boolean; auto?: { id: string; at: string }; children: (clean: string) => ReactNode }) {
  const { api, toast } = useApp()
  const { text: clean, title, files } = cleanForPrint(text)
  const printFile = (f: { url: string; name: string }) =>
    void import('../lib/printDrive')
      .then(m => m.printDriveFile(api, f.url, f.name))
      .then(r => r === 'saved' && toast('이 형식은 바로 인쇄할 수 없어 내려받았습니다. 열어서 출력해 주세요.'))
      .catch(e => toast(e instanceof Error ? e.message : '출력하지 못했습니다.'))
  const doc = title != null || always
  const autoId = auto?.id
  const autoAt = auto?.at
  useEffect(() => {
    if (!autoId || !autoAt || (title == null && !files.length)) return
    // 휴대폰은 건너뜀 · 브라우저는 화면이 보일 때만 (PC 프로그램은 창이 숨어 있어도 프린터로 보냄)
    const pc = !!window.wklyDesktop?.printNow
    if (!pc && (document.visibilityState !== 'visible' || window.matchMedia('(pointer: coarse)').matches)) return
    if (!claimAutoPrint(autoId, Date.parse(autoAt))) return
    void (async () => {
      const said: string[] = []
      try {
        if (title != null) {
          const r = await (await import('../lib/printDoc')).printTextNow(title, clean)
          said.push(r === 'sent' ? `프린터로 보냈습니다${title ? ` — ${title}` : ''}` : '인쇄 창을 열었습니다')
        }
        for (const f of files) {
          const r = await (await import('../lib/printDrive')).printDriveFile(api, f.url, f.name, true)
          said.push(r === 'sent' ? `프린터로 보냈습니다 — ${f.name}` : r === 'printed' ? `인쇄 창을 열었습니다 — ${f.name}` : `${f.name}: 바로 인쇄할 수 없는 형식이라 내려받았습니다`)
        }
      } catch (e) {
        said.push(e instanceof Error ? e.message : '출력하지 못했습니다.')
      }
      if (said.length) toast(said.join(' · '))
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoId])
  return (
    <>
      {children(clean)}
      {(doc || files.length > 0) && (
        <span className="print-doc-row">
          {doc && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void import('../lib/printDoc').then(m => m.printText(title ?? '', clean))} title="A4 문서로 출력하거나 PDF 로 저장">
              <Printer size={12} /> 출력 · PDF{title ? ` — ${title}` : ''}
            </button>
          )}
          {files.map(f => (
            <button key={f.url} type="button" className="btn btn-outline btn-sm" onClick={() => printFile(f)} title="드라이브 파일을 받아 인쇄 창을 엽니다">
              <Printer size={12} /> 출력 — {f.name}
            </button>
          ))}
        </span>
      )}
    </>
  )
}

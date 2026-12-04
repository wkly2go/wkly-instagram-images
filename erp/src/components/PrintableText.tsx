// 비서가 답에 붙인 출력 표시를 단추로 바꿈 (2026-12-04 대표 '내비서가 출력할 수 있게 만들어')
//  '[[출력:제목]]' → 이 답을 A4 문서로 출력 · '[[파일출력:드라이브 주소|이름]]' → 그 파일을 받아 인쇄 창
import type { ReactNode } from 'react'
import { Printer } from 'lucide-react'
import { useApp } from '../lib/app'
import { cleanForPrint } from '../lib/printTokens'
import './PrintableText.css'

export function PrintableText({ text, always, children }: { text: string; always?: boolean; children: (clean: string) => ReactNode }) {
  const { api, toast } = useApp()
  const { text: clean, title, files } = cleanForPrint(text)
  const printFile = (f: { url: string; name: string }) =>
    void import('../lib/printDrive')
      .then(m => m.printDriveFile(api, f.url, f.name))
      .then(r => r === 'saved' && toast('이 형식은 바로 인쇄할 수 없어 내려받았습니다. 열어서 출력해 주세요.'))
      .catch(e => toast(e instanceof Error ? e.message : '출력하지 못했습니다.'))
  const doc = title != null || always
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

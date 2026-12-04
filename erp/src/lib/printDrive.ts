// 드라이브 파일 출력 (2026-12-04 · 비서의 '[[파일출력:주소|이름]]' 단추)
//  회사 계정 서버 토큰으로 파일을 받아 이 브라우저에서만 인쇄. 구글 문서류는 PDF 로 바꿔서. 워드(docx) · 한글(hwp · hwpx)은 본문 글을 꺼내 문서로 인쇄. 그 밖은 내려받기.
import type { Api } from './api'
import { driveIdOf, serverDriveToken } from './gdrive'
import { printBlob, printBlobNow } from './printDoc'

const GOOGLE = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation|drawing)$/

/** 인쇄 창을 열었으면 'printed', 프린터로 바로 보냈으면 'sent'(now 일 때 PC 프로그램), 인쇄할 수 없는 형식이라 내려받았으면 'saved' */
export async function printDriveFile(api: Pick<Api, 'driveAccessToken'>, url: string, name: string, now = false): Promise<'printed' | 'sent' | 'saved'> {
  const id = driveIdOf(url)
  if (!id) throw new Error('드라이브 파일 주소가 아닙니다.')
  const token = await serverDriveToken(() => api.driveAccessToken()).catch(() => null)
  if (!token) throw new Error('회사 구글 계정 연결을 확인하지 못했습니다.')
  const h = { Authorization: `Bearer ${token}` }
  const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`
  const metaRes = await fetch(`${base}?fields=mimeType,size,name&supportsAllDrives=true`, { headers: h })
  if (!metaRes.ok) throw new Error('파일 정보를 받지 못했습니다.')
  const meta = (await metaRes.json()) as { mimeType: string; size?: string; name?: string }
  if (Number(meta.size ?? 0) > 60 * 1024 * 1024) throw new Error('파일이 커서(60MB 넘음) 인트라넷에서 출력할 수 없습니다.')
  const asPdf = GOOGLE.test(meta.mimeType)
  const r = await fetch(asPdf ? `${base}/export?mimeType=application/pdf` : `${base}?alt=media&supportsAllDrives=true`, { headers: h })
  if (!r.ok) throw new Error('파일을 받지 못했습니다.')
  const raw = await r.blob()
  const type = asPdf ? 'application/pdf' : meta.mimeType
  if (type === 'application/pdf' || type.startsWith('image/')) {
    const blob = new Blob([raw], { type })
    if (now) return (await printBlobNow(blob, meta.name ?? name)) === 'sent' ? 'sent' : 'printed'
    printBlob(blob)
    return 'printed'
  }
  // 워드(docx)는 본문 글을 꺼내 문서로 인쇄 (서식 · 표 모양은 단순해짐)
  if (type.includes('wordprocessingml') || /\.docx$/i.test(meta.name ?? name)) {
    const [{ unzipSync, strFromU8 }, { printText, printTextNow }] = await Promise.all([import('fflate'), import('./printDoc')])
    const xml = unzipSync(new Uint8Array(await raw.arrayBuffer()), { filter: f => f.name === 'word/document.xml' })['word/document.xml']
    if (xml) {
      const text = strFromU8(xml).replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()
      const title = (meta.name ?? name).replace(/\.docx$/i, '')
      if (now) return (await printTextNow(title, text)) === 'sent' ? 'sent' : 'printed'
      printText(title, text)
      return 'printed'
    }
  }
  // 한글(hwp · hwpx)은 본문 글을 꺼내 문서로 인쇄 (비서가 읽는 것과 같은 규칙 · 표 모양 · 그림 · 서식은 빠짐)
  if (/hwp/i.test(type) || /\.hwpx?$/i.test(meta.name ?? name)) {
    const [X, ff, { hwpRead }, { printText, printTextNow }] = await Promise.all([import('xlsx'), import('fflate'), import('../../supabase/functions/agent-chat/hwpCore.ts'), import('./printDoc')])
    type Deps = Parameters<typeof hwpRead>[1]
    const CFB = ((X as { CFB?: unknown }).CFB ?? (X as { default?: { CFB?: unknown } }).default?.CFB) as Deps['CFB']
    let got: ReturnType<typeof hwpRead> | null = null
    try { got = hwpRead(new Uint8Array(await raw.arrayBuffer()), { CFB, inflateSync: ff.inflateSync, unzipSync: ff.unzipSync as Deps['unzipSync'] }) } catch { got = null }
    if (got && 'text' in got) {
      const title = (meta.name ?? name).replace(/\.hwpx?$/i, '')
      const text = got.note ? `${got.text}\n\n(${got.note})` : got.text
      if (now) return (await printTextNow(title, text)) === 'sent' ? 'sent' : 'printed'
      printText(title, text)
      return 'printed'
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(raw)
  a.download = meta.name ?? name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return 'saved'
}

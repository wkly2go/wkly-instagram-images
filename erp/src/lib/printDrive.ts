// 드라이브 파일 출력 (2026-12-04 · 비서의 '[[파일출력:주소|이름]]' 단추)
//  회사 계정 서버 토큰으로 파일을 받아 이 브라우저에서만 인쇄. 구글 문서류는 PDF 로 바꿔서. 워드 · 한글 등은 내려받기.
import type { Api } from './api'
import { driveIdOf, serverDriveToken } from './gdrive'
import { printBlob } from './printDoc'

const GOOGLE = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation|drawing)$/

/** 인쇄했으면 'printed', 인쇄할 수 없는 형식이라 내려받았으면 'saved' */
export async function printDriveFile(api: Pick<Api, 'driveAccessToken'>, url: string, name: string): Promise<'printed' | 'saved'> {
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
    printBlob(new Blob([raw], { type }))
    return 'printed'
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(raw)
  a.download = meta.name ?? name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return 'saved'
}

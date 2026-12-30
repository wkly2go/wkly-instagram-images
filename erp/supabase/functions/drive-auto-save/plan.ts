// 회사 자료실의 정해진 한 경로만 읽는다. 폴더 생성·비슷한 이름·바로가기·범용 파일 검색은 허용하지 않는다.
const FOLDER = 'application/vnd.google-apps.folder'
const PDF = 'application/pdf'
const LIMIT = 16 * 1024 * 1024
const idOk = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{10,200}$/.test(v)
const path = ['더위클리', '자료', '기획서', 'WKLY-90Days.pdf']

type DriveItem = {
  id: string; name: string; mimeType: string; parents: string[]; trashed: boolean
  createdTime?: string; size?: string; sha256Checksum?: string; appProperties?: { wklySource?: string }
}
type Page = { files?: DriveItem[]; incompleteSearch?: boolean; nextPageToken?: string }
type Result = 'missing' | 'present' | 'imported' | 'outgoing'
type Importer = {
  // 첫 호출은 중복·삭제 여부만 검사한다. 저장 후 재검사와 수신 증표는 DB 트랜잭션 하나로 처리한다.
  register: (id: string, hash?: string, size?: number) => Promise<'ready' | 'present' | 'imported'>
  put: (name: string, bytes: Uint8Array<ArrayBuffer>, hash: string) => Promise<void>
}

export async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

async function readPdf(response: Response, size: number) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('PDF 본문이 없습니다.')
  const bytes = new Uint8Array(size)
  let pos = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (pos + chunk.value.byteLength > size) throw new Error('PDF 용량이 다릅니다.')
      bytes.set(chunk.value, pos)
      pos += chunk.value.byteLength
    }
  } finally { await reader.cancel() }
  if (pos !== size || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new Error('PDF 형식 또는 용량이 다릅니다.')
  return bytes
}

export async function pullPlan(root: string, token: string, io: Importer, request = fetch): Promise<Result> {
  if (!idOk(root) || !token) throw new Error('회사 자료실 연결이 필요합니다.')
  const signal = AbortSignal.timeout(25000)
  const get = async (url: string) => {
    const response = await request('https://www.googleapis.com/drive/v3/files' + url, {
      headers: { Authorization: 'Bearer ' + token }, signal, redirect: 'error',
    })
    if (!response.ok) throw new Error('기획서 수신 실패 ' + response.status)
    return response
  }
  let parent = root
  for (const name of path) {
    const mime = name.endsWith('.pdf') ? PDF : FOLDER
    const query = new URLSearchParams({
      q: `'${parent}' in parents and name = '${name}' and mimeType = '${mime}' and trashed = false`,
      fields: 'incompleteSearch,nextPageToken,files(id,name,mimeType,parents,trashed,createdTime,size,sha256Checksum,appProperties)',
      pageSize: mime === FOLDER ? '2' : '100', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
    })
    const page = await (await get('?' + query)).json() as Page
    if (page.incompleteSearch || page.nextPageToken || !Array.isArray(page.files) || (mime === FOLDER && page.files.length > 1)) {
      throw new Error('동일한 경로를 하나로 확인하지 못했습니다.')
    }
    if (!page.files.length) return 'missing'
    for (const f of page.files) {
      if (!idOk(f.id) || f.name !== name || f.mimeType !== mime || f.trashed !== false
        || !Array.isArray(f.parents) || f.parents.length !== 1 || f.parents[0] !== parent) {
        throw new Error('자료실 경로 확인에 실패했습니다.')
      }
    }
    // 같은 이름으로 새로 올린 판만 추가한다. 과거 파일을 편집해도 새 판으로 보지 않는다.
    let item = page.files[0]
    if (page.files.length > 1) {
      const versions = page.files.map(f => ({ file: f, time: Date.parse(f.createdTime ?? '') }))
      versions.sort((a, b) => b.time - a.time)
      if (versions.some(v => !Number.isFinite(v.time)) || versions[0].time === versions[1].time) {
        throw new Error('기획서의 최신 판을 확인하지 못했습니다.')
      }
      item = versions[0].file
    }
    if (mime === FOLDER) { parent = item.id; continue }
    if (item.appProperties?.wklySource) return 'outgoing'
    if (await io.register(item.id) === 'present') return 'present'
    const size = Number(item.size)
    if (!Number.isSafeInteger(size) || size < 5 || size > LIMIT || !/^[0-9a-f]{64}$/.test(item.sha256Checksum ?? '')) {
      throw new Error('기획서 용량 또는 원본 식별값을 확인하지 못했습니다.')
    }
    const bytes = await readPdf(await get('/' + item.id + '?alt=media&supportsAllDrives=true'), size)
    const hash = await digest(bytes)
    if (hash !== item.sha256Checksum) throw new Error('수신 중 원본이 변경되었습니다.')
    await io.put('team/wkly-plan/' + item.id + '-' + hash + '.pdf', bytes, hash)
    const result = await io.register(item.id, hash, size)
    if (result === 'ready') throw new Error('기획서 등록을 마치지 못했습니다.')
    return result
  }
  return 'missing'
}

// 한글(hwp · hwpx) 읽기 — 순수 규칙은 hwpCore.ts (화면의 출력도 같이 씀), 여기는 서버에서 라이브러리를 불러 쓰는 길
import { hwpRead, type HwpDeps, type HwpResult } from './hwpCore.ts'
export * from './hwpCore.ts'

/** 서버에서 쓰는 길 — 라이브러리를 불러 hwpRead */
export async function readHwpBytes(bytes: Uint8Array): Promise<HwpResult> {
  const [XLSX, ff] = await Promise.all([import('npm:xlsx@0.18.5'), import('npm:fflate@0.8.2')])
  try { return hwpRead(bytes, { CFB: ((XLSX as { CFB?: unknown }).CFB ?? (XLSX as { default?: { CFB?: unknown } }).default?.CFB) as HwpDeps['CFB'], inflateSync: ff.inflateSync, unzipSync: ff.unzipSync as HwpDeps['unzipSync'] }) }
  catch (e) { console.error('hwp', e); return { why: '한글 파일을 여는 중 오류가 났습니다. PDF 로 저장해 주세요.' } }
}

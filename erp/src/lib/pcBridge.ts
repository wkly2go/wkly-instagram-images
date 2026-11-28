/**
 * 내 비서 ↔ 이 PC (2026-11-28 대표 지시 'PC 연결 기능')
 *  - 비서가 표 pc_commands 에 요청을 넣으면, PC 프로그램 안의 이 화면이 받아 PC 에서 실행하고
 *    결과를 비서 1:1 대화에 내 글로 남긴다 (그 글을 받고 비서가 이어서 일한다)
 *  - 브라우저 · 휴대폰에서는 아무것도 하지 않는다 (PC 프로그램 1.30 이상에서만)
 */
import type { Api } from './api'
import { desktop } from './desktop'

export const PC_KIND_LABEL: Record<string, string> = {
  screenshot: '화면 캡처',
  windows: '열린 창 목록',
  chrome_tabs: '크롬 탭 목록',
  list_dir: '폴더 목록',
  read_file: '파일 읽기',
  find_files: '파일 찾기',
  open: '열기',
  run: '명령 실행',
}
const TEXT_MAX = 9000

/** 결과 글: 비서가 알아보는 머리말 + 내용 (너무 길면 자름) */
export function pcResultText(kind: string, ok: boolean, text: string): string {
  const head = `[PC 결과] ${PC_KIND_LABEL[kind] ?? kind}${ok ? '' : ' — 하지 못함'}`
  const body = (text || '').trim()
  return body ? `${head}\n${body.length > TEXT_MAX ? `${body.slice(0, TEXT_MAX)}\n… (뒤는 잘림)` : body}` : head
}

export function dataUrlFile(dataUrl: string, name: string): File {
  const [meta, b64] = dataUrl.split(',')
  const type = /data:([^;]+)/.exec(meta)?.[1] ?? 'image/jpeg'
  const bin = atob(b64 ?? '')
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new File([bytes], name, { type })
}

/** PC 프로그램에서만 켜진다. 돌려주는 함수를 부르면 멈춤 */
export function startPcBridge(api: Api, myId: string): () => void {
  const run = desktop()?.pcRun
  if (!run) return () => {}
  const seen = new Set<string>()
  let busy = false
  let stopped = false
  const tick = async () => {
    if (busy || stopped) return
    busy = true
    try {
      for (const c of await api.listPcCommands()) {
        if (stopped || seen.has(c.id)) continue
        seen.add(c.id)
        const r = await run({ kind: c.kind, args: c.args ?? {} }).catch(e => ({ ok: false, text: e instanceof Error ? e.message : String(e), image: undefined, denied: false }))
        if (c.room_id) {
          if (r.image) await api.sendFile(c.room_id, dataUrlFile(r.image, `PC-${c.kind}-${Date.now()}.${r.image.includes('image/png') ? 'png' : 'jpg'}`), pcResultText(c.kind, true, r.text ?? ''))
          else await api.sendMessage(c.room_id, pcResultText(c.kind, r.ok, r.text ?? ''))
        }
        await api.finishPcCommand(c.id, r.ok ? '완료' : r.denied ? '거절' : '실패')
      }
    } catch {
      /* 다음 차례에 다시 */
    } finally {
      busy = false
    }
  }
  const off = api.subscribeChanges(['pc_commands'], () => void tick(), `owner_id=eq.${myId}`)
  const timer = window.setInterval(() => void tick(), 45_000)
  void tick()
  return () => {
    stopped = true
    off()
    window.clearInterval(timer)
  }
}

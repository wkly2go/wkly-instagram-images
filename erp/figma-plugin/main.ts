// 더위클리 보드 연결 — 피그마 플러그인 (피그마 쪽 · 만들기: node scripts/build-figma-plugin.mjs)
import { FigmaSide } from './bridge.ts'
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const figma: any
declare const __html__: string
figma.showUI(__html__, { width: 300, height: 250, title: '위클리 보드 연결' })
const side = new FigmaSide(figma, m => figma.ui.postMessage({ say: m }))
const slot = () => `pair:${figma.fileKey || figma.root.name}`
figma.ui.onmessage = async (m: any) => {
  if (m.ready) figma.ui.postMessage({ init: { pair: (await figma.clientStorage.getAsync(slot())) || '', key: figma.fileKey || null, name: figma.currentUser ? figma.currentUser.name : '피그마' } })
  else if (m.pair !== undefined) { if (!m.pair || m.pair[0] === '-') side.stop(); await figma.clientStorage.setAsync(slot(), m.pair) }
  else if (m.hear) void side.hear(m.hear)
  else if (m.size) figma.ui.resize(300, Math.max(120, Math.min(400, Math.round(m.size))))
}

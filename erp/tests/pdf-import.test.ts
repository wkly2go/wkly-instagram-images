import test from 'node:test'
import assert from 'node:assert/strict'
import { pdfToContent, renderScale } from '../src/lib/pdfImport.ts'
import { figmaToSkeleton } from '../src/lib/figmaToBoard.ts'

const pg = (w: number, h: number) => ({ w, h, mime: 'image/jpeg', data: 'AAAA' })

test('PDF 쪽마다 슬라이드 한 장 · 폭 1920 · 쪽 비율 그대로 · 한 줄 5장', () => {
  const pages = [pg(842, 595), ...Array.from({ length: 5 }, () => pg(595, 842))]
  const c = pdfToContent(pages, i => `슬라이드 ${i + 1}`)
  assert.equal(c.frames.length, 6)
  const f0 = c.frames[0].els.find(e => e.kind === 'frame')!
  assert.equal(f0.w, 1920); assert.equal(f0.h, Math.round(1920 * 595 / 842)); assert.equal(f0.name, '슬라이드 1')
  const f5 = c.frames[5].els.find(e => e.kind === 'frame')!
  assert.equal(f5.x, 0); assert.ok(f5.y > 0, '여섯째 장은 다음 줄')
  const f1 = c.frames[1].els.find(e => e.kind === 'frame')!
  assert.equal(f1.x, 1920 + 120)
  assert.equal(f5.y, Math.round(1920 * 842 / 595) + 120, '다음 줄은 가장 높은 쪽 아래')
  const img = c.frames[0].els.find(e => e.kind === 'raster')!
  assert.equal(img.locked, true); assert.equal(img.frame, f0.id)
  assert.ok(c.images[img.id])
})

test('보드 요소로: 바탕 그림은 잠금 · 프레임이 그림을 감쌈', () => {
  const c = pdfToContent([pg(1000, 500)], () => '슬라이드 1')
  const out = figmaToSkeleton(c, { x: 100, y: 200 }, 't')
  assert.equal(out.files.length, 1)
  const img = out.skeleton.find(e => e.type === 'image')!
  const fr = out.skeleton.find(e => e.type === 'frame')!
  assert.equal(img.locked, true); assert.equal(img.x, 100); assert.equal(img.y, 200)
  assert.deepEqual(fr.children, [img.id])
})

test('그리는 배율: 긴 변 2400 쯤', () => {
  assert.equal(renderScale(600, 800), 3)
  assert.equal(renderScale(4800, 2400), 0.5)
  assert.equal(renderScale(100, 100), 4)
})

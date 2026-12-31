// 그래프 글자: 이름은 자르지 않고 줄을 나누고, 금액은 숫자와 콤마만 (2026-12-31) — 이름은 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { axisWidth, labelLines, textWidth } from '../src/lib/chartText.ts'

test('긴 이름은 낱말 단위로 나누고 한 글자도 버리지 않는다', () => {
  const name = '가온상사 성수 팝업스토어 기획 설계 시공 및 운영 대행 (2차 추가 공사 포함)'
  const lines = labelLines(name, 300, 14)
  assert.ok(lines.length > 1)
  assert.equal(lines.join(' '), name)
  for (const l of lines) assert.ok(textWidth(l, 14) <= 300, l)
  assert.deepEqual(labelLines('짧은 이름', 300, 14), ['짧은 이름'])
  assert.deepEqual(labelLines(' ', 300, 14), [])
})

test('세로축 칸은 가장 긴 금액이 들어가게 넓어진다', () => {
  assert.equal(axisWidth(['0'], 14), 44)
  assert.ok(axisWidth(['0', '115,000,000', '230,000,000'], 14) >= 11 * 0.6 * 14 + 6)
})

test('대시보드 그래프에는 천만 · 만원 글자와 이름 줄임표가 없다', () => {
  const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')
  const charts = read('components/charts.tsx')
  assert.equal(charts.split('shortMan').length - 1, 1, '정의만 남고 이 파일의 그래프는 쓰지 않음')
  assert.doesNotMatch(charts, /…`/)
  assert.doesNotMatch(read('pages/ProjectDashboard.tsx'), /단위: 만원/)
})

test('마지막 달 금액은 그림 밖 글 줄에 — 앞 달 막대가 더 높아도 겹치지 않는다', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, watch: null, hmr: false }, logLevel: 'error' })
  try {
    const { FlowChart, BarChart } = await server.ssrLoadModule('/src/components/charts.tsx')
    const months = [31, 42, 28, 46, 38, 12.5].map((n, i) => ({ month: `2026-${String(i + 7).padStart(2, '0')}`, inflow: n * 1e6, outflow: 9e6 }))
    const flow = renderToStaticMarkup(createElement(FlowChart, { data: months }))
    const bars = renderToStaticMarkup(createElement(BarChart, { label: '수주액', data: months.map((m, i) => ({ key: m.month, label: String(i + 7), name: `${i + 7}월`, value: m.inflow })) }))
    for (const [html, name] of [[flow, '12월 수금'], [bars, '12월']]) {
      const [before, svg] = html.split('<svg')
      assert.ok(before.replace(/<[^>]+>/g, '').endsWith(`${name} 12,500,000`), before)
      assert.doesNotMatch(svg.replace(/aria-label="[^"]*"/, ''), /12,500,000/)
    }
  } finally {
    await server.close()
  }
})

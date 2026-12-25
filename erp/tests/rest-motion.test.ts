import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')

test('위쪽 바 장식과 알림 종은 끝없이 돌지 않는다 (화면을 초당 60번 다시 그려 PC 가 느려짐)', () => {
  const all = css('refresh.css') + css('styles.css')
  for (const name of ['tb-confetti', 'tb-snow', 'tb-twinkle', 'bell-ring', 'count-pulse']) {
    const uses = [...all.matchAll(new RegExp(`animation:\\s*${name}[^;]*;`, 'g'))].map(m => m[0])
    assert.ok(uses.length, name)
    for (const u of uses) assert.doesNotMatch(u, /infinite/, u)
  }
})

test('비서 단추 테는 쉬는 동안 멈춘다', () => {
  assert.match(css('paper.css'), /html\[data-rest\][^{]*\.ast-fab[^{]*\{ animation-play-state: paused !important; \}/)
  assert.match(css('main.tsx'), /startRestMotion\(\)/)
})

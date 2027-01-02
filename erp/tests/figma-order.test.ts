// 겹침 순서 맞추기 (figmaOrder.ts): 무작위로 많이 돌려 늘 지켜야 하는 것을 확인 (2027-01-02)
import test from 'node:test'
import assert from 'node:assert/strict'
import { allRestacks, orderLike, putBack } from '../src/lib/figmaOrder.ts'
import type { LEl } from '../src/lib/figmaLink.ts'

const P = 'fg-L1-', F = `${P}f`, NONE: ReadonlySet<string> = new Set()
const el = (n: string) => ({ id: P + n, type: 'rectangle', x: 0, y: 0, width: 1, height: 1, version: 1, frameId: F }) as unknown as LEl
const bump = (e: LEl, p: Partial<LEl>) => ({ ...e, ...p, version: e.version + 1 })
const names = (l: readonly LEl[]) => l.map(e => e.id.slice(P.length)).join('')
let seed = 7
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n) }
const moveOne = <T>(l: readonly T[]) => { const o = l.slice(), [e] = o.splice(rnd(o.length), 1); o.splice(rnd(o.length + 1), 0, e); return o }

test('피그마에서 아무렇게나 바꾸고 더해도 보드가 그 차례가 되고, 두 번째에는 바뀌는 것이 없음', () => {
  for (let t = 0; t < 400; t++) {
    let inc = 'abcdefgh'.slice(0, 2 + rnd(7)).split('').map(el), cur = orderLike(inc, inc, NONE, NONE, null, bump).elements
    for (let k = 0; k < 6; k++) {
      for (let m = 1 + rnd(3); m > 0; m--) inc = moveOne(inc)
      const added = new Set<string>()
      if (rnd(3) === 0) { const n = el('xyzwvu'[k]); inc = [...inc]; inc.splice(rnd(inc.length + 1), 0, n); added.add(n.id); cur = [...cur, n] }
      if (rnd(4) === 0 && inc.length > 2) { const [g] = inc.splice(rnd(inc.length), 1); cur = cur.filter(e => e.id !== g.id) }
      cur = orderLike(cur, inc, added, NONE, null, bump).elements
      assert.equal(names(cur), names(inc)); assert.equal(allRestacks(cur, P).size, 0)
      assert.equal(orderLike(cur, inc, NONE, NONE, null, bump).elements, cur)
    }
  }
})
test('보드에서 옮긴 것은 남고(보낼 것으로 잡힘), 확정하면 피그마의 차례가 됨 · 하나만 옮겼으면 하나만 움직임', () => {
  for (let t = 0; t < 400; t++) {
    const inc = 'abcdefg'.split('').map(el), base = orderLike(inc, inc, NONE, NONE, null, bump).elements
    const mine = moveOne(base), held = allRestacks(mine, P)
    assert.ok(held.size <= 1); assert.equal(held.size === 0, names(mine) === names(base))
    const kept = orderLike(mine, inc, NONE, NONE, null, bump); assert.equal(names(kept.elements), names(mine)); assert.equal(kept.moved, 0)
    const ids = new Set(held.keys()), back = orderLike(mine, inc, NONE, ids, null, bump)
    assert.equal(names(back.elements), names(inc)); assert.ok(back.moved <= 1); assert.equal(names(putBack(back.elements, mine.map(e => e.id), ids)), names(mine))
  }
})
test('표시가 없고 피그마와 어긋나 있던 것은 모르는 것 → 그대로 두고 표시도 안 함 · 다른 프레임의 것과 사람이 얹은 것은 그 자리', () => {
  const inc = 'abcd'.split('').map(el), cur = [inc[1], inc[2], inc[3], inc[0]], r = orderLike(cur, inc, NONE, NONE, null, bump)
  assert.equal(names(r.elements), 'bcda'); assert.equal(r.elements[3].customData?.fgz, undefined); assert.equal(allRestacks(r.elements, P).size, 0)
  const memo = { ...el('m'), id: 'memo' } as LEl, base = orderLike(inc, inc, NONE, NONE, null, bump).elements
  const mix = orderLike([base[0], memo, base[1], base[2], base[3]], [inc[0], inc[1], inc[3], inc[2]], NONE, NONE, null, bump).elements
  assert.equal(mix[1], memo); assert.equal(mix.length, 5)
})

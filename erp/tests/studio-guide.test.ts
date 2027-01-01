// 제작소 사용법: 메뉴 열한 칸의 안내가 모두 있고, 적힌 단추 이름이 화면에 실제로 있는지
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { GUIDE_DONT, GUIDE_HERE, GUIDE_ROLES, GUIDE_STATES } from '../src/lib/studio/guide.ts'
import { MAKE_NAV } from '../src/lib/studio/makeTabs.ts'

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')
test('메뉴 칸마다 지금 화면 안내가 하나씩 있다', () => {
  assert.deepEqual(Object.keys(GUIDE_HERE).sort(), MAKE_NAV.flatMap(g => g.items.map(i => i.key)).sort())
})
test('단계는 네 개까지, 한 줄은 90자까지', () => {
  for (const r of GUIDE_ROLES) { assert.ok(r.steps.length <= 4, r.name); for (const s of r.steps) assert.ok(s.length <= 90, s) }
  for (const s of [...Object.values(GUIDE_HERE), ...GUIDE_DONT]) assert.ok(s.length <= 90, s)
})
test('안내에 적은 단추 이름과 상태가 한 주 편성 화면에 있다', () => {
  const week = read('components/studio/AutoWeek.tsx'), api = read('lib/studio/autoWeekApi.ts')
  for (const t of ['채워 주시면 만들어지는 것', '사진 넣기', '답변 보기', '맛집 적기', '건 확인하고 배포', '확인하고 ']) assert.ok(week.includes(t), t)
  for (const [k] of GUIDE_STATES) assert.ok(api.includes(`'${k}'`), k)
})
test('촬영 안내가 ROUTE 를 만드는 조건과 섭외 단추 이름을 말한다', () => {
  const make = read('lib/studio/autoMake.ts'), out = read('components/studio/OutreachDesk.tsx'), said = GUIDE_ROLES.flatMap(r => r.steps).join(' ')
  assert.ok(make.includes('맛집 가게이름 / 영상') && said.includes("'맛집 가게이름' 폴더"))
  for (const t of ['확인할 것', '이대로 맞습니다']) assert.ok(out.includes(t) && said.includes(t), t)
  for (const f of ['HomeCheck', 'LetterCheck']) assert.ok(read(`components/studio/${f}.tsx`).includes('고치기') && said.includes("'고치기'"), f)
  assert.deepEqual(GUIDE_STATES.map(s => s[0]).sort(), ['자료 기다림', '만드는 중', '확인 대기', '승인', '올리는 중', '올림', '확인 필요', '실패', '쉼'].sort())
})

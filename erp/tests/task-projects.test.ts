import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')

test('할 일 · 업무 일지의 프로젝트 고르기는 모두 taskProjects 를 거침 (NIC 빼고 완료 넣기)', () => {
  assert.match(read('components/ProjectOptions.tsx'), /p\.status !== 'NIC' \|\| p\.id === keep/)
  for (const f of ['components/TaskBoard.tsx', 'components/MeetingTodos.tsx', 'components/WorkReports.tsx', 'pages/Schedule.tsx', 'components/LogForm.tsx'])
    assert.match(read(f), /taskProjects\(projects/, f)
})

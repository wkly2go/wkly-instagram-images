// 드라이브 맨 위에는 연도 묶음과 보관 폴더만 (2027-01-02)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { archivesOf, FOLDER, whereTo } from '../supabase/functions/drive-tidy/rules.ts'

const dir = (id: string, name: string, createdTime = '2026-12-01T00:00:00Z') => ({ id, name, mimeType: FOLDER, createdTime })
const o = { known: new Set(['in', 'pf']), now: Date.parse('2027-01-02T03:00:00Z'), linked: (id: string) => id === 'pj' }

test('연도 묶음과 보관 폴더만 남기고, 쓰던 폴더는 보관 폴더로, 새로 생긴 것은 자료정리로', () => {
  for (const n of ['#ARTERIOR_2027', '#WKLY_2027', '#RESEARCH_2027', '#2026_보관', '#2026_보관'.normalize('NFD')]) assert.equal(whereTo(dir('x', n), o), 'stay', n)
  assert.equal(whereTo(dir('pf', '#PORTFOLIO'), o), 'box')
  assert.equal(whereTo(dir('in', '수신방'), o), 'box')
  assert.equal(whereTo(dir('t', '자료정리'.normalize('NFD')), o), 'box')
  assert.equal(whereTo(dir('new', '새 폴더'), o), 'tidy')
  assert.equal(whereTo({ ...dir('f', '사진.jpg'), mimeType: 'image/jpeg' }, o), 'tidy')
})

test('숨김 파일 · 프로젝트 폴더 · 방금 만든 것은 그대로', () => {
  assert.equal(whereTo(dir('h', '.Trashes'), o), 'stay')
  assert.equal(whereTo(dir('pj', 'PJ2701-38 예시'), o), 'stay')
  assert.equal(whereTo(dir('n', '새 폴더', '2027-01-02T02:59:00Z'), o), 'stay')
})

test('보관 폴더가 여럿이면 가장 최근 해', () => {
  assert.deepEqual(archivesOf([dir('a', '#2026_보관'), dir('b', '#2027_보관'), dir('c', '#WKLY_2028')]).map(f => f.id), ['b', 'a'], '자료정리는 앞 해의 보관 폴더에서도 찾음')
  assert.deepEqual(archivesOf([dir('c', '#WKLY_2027')]), [])
})

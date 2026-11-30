import assert from 'node:assert/strict'
import {test} from 'node:test'
import {
  allTriangulations,
  crosses,
  diagsOf,
  EPOCH_DAY,
  emptyStats,
  finishDay,
  grade,
  isConvex,
  points,
  puzzleFor,
  shareText,
  solve,
  trianglesOf,
} from './puzzle.ts'

test('catalan counts', () => {
  assert.deepEqual(
    [4, 5, 6, 7, 8, 9].map(n => allTriangulations(n).length),
    [2, 5, 14, 42, 132, 429],
  )
})
test('crossing', () => {
  assert.equal(crosses([0, 2], [1, 3]), true)
  assert.equal(crosses([0, 2], [2, 4]), false)
  assert.equal(crosses([0, 3], [4, 6]), false)
  assert.equal(crosses([1, 5], [0, 3]), true)
})
test('daily puzzles are deterministic, convex and solvable for a year', () => {
  for (let d = EPOCH_DAY - 30; d < EPOCH_DAY + 365; d++) {
    const p = puzzleFor(d)
    assert.deepEqual(p, puzzleFor(d))
    assert.ok(isConvex(p.pts), `day ${d} convex`)
    const s = solve(p)
    assert.ok(s.best < s.worst, `day ${d} has spread`)
    const r = grade(p, diagsOf(p.pts.length, s.bestTris))
    assert.ok(r?.jewel)
    assert.equal(r?.pct, 100)
  }
})
test('rejects invalid triangulations', () => {
  assert.equal(
    trianglesOf(6, [
      [0, 2],
      [1, 3],
      [0, 4],
    ]),
    null,
  )
  assert.equal(
    trianglesOf(6, [
      [0, 1],
      [0, 2],
      [0, 3],
    ]),
    null,
  )
  assert.equal(
    trianglesOf(6, [
      [0, 2],
      [0, 3],
    ]),
    null,
  )
  assert.equal(
    trianglesOf(6, [
      [0, 2],
      [0, 3],
      [0, 4],
    ])?.length,
    4,
  )
})
test('scoring + share + streak', () => {
  const p = puzzleFor(EPOCH_DAY)
  const s = solve(p)
  const j = grade(p, diagsOf(p.pts.length, s.bestTris))!
  assert.equal(points([j]), 150)
  assert.match(shareText(p, [j]), /JewelCut #1 .*\n💎 {2}💎 in 1\/3 · 150 pts/)
  let st = finishDay(emptyStats(), EPOCH_DAY, [j])
  st = finishDay(st, EPOCH_DAY + 1, [j])
  assert.equal(st.streak, 2)
  st = finishDay(st, EPOCH_DAY + 3, [j])
  assert.equal(st.streak, 1)
  assert.equal(st.maxStreak, 2)
})

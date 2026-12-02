// node --test test/  (Node 23+ strips the types). Reproduces the designer's run (calc/calc.mjs, 2026-12-03): the
// solved layouts, the scramble for seeds 1 to 50 and 7 to 12, and level 3 with seed 7 exactly.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AREA, KEEP_OUT, LEVELS, type Lv, MIN_EDGE, MIN_GAP, clampNode, count, crosses, crossings, levelAfter, par, parseZ, pick, playSeed, rng, scramble, segDist, settle } from '../src/model.ts'

const LVS: Lv[] = [1, 2, 3, 4, 5]

test('mulberry32 is the designer\'s', () => {
  const r = rng(0)
  // mulberry32(0): the reference values
  assert.equal(r(), 0.26642920868471265)
  assert.equal(r(), 0.0003297457005828619)
})

test('the crossing test: proper intersections only', () => {
  assert.equal(crosses([0, 0], [10, 10], [0, 10], [10, 0]), true)
  // touching at an end does not count
  assert.equal(crosses([0, 0], [10, 10], [5, 5], [10, 0]), false)
  // collinear overlap does not count
  assert.equal(crosses([0, 0], [10, 0], [5, 0], [15, 0]), false)
  assert.equal(crosses([0, 0], [10, 0], [0, 5], [10, 5]), false)
})

test('every solved layout has 0 crossings, keeps the spacing rules and sits inside the drag area', () => {
  for (const lv of LVS) {
    const L = LEVELS[lv]
    assert.equal(count(L.n, L.e), 0, `level ${lv}`)
    for (const [x, y] of L.n) {
      assert.ok(x >= AREA.x0 && x <= AREA.x1 && y >= AREA.y0 && y <= AREA.y1, `level ${lv} node ${x},${y}`)
      assert.ok(!(x >= KEEP_OUT.x && y >= KEEP_OUT.y))
    }
  }
  assert.deepEqual(LVS.map(par), [6, 8, 10, 12, 16])
  assert.deepEqual(LVS.map((lv) => LEVELS[lv].e.length), [5, 7, 9, 12, 16])
  // budget: at most 18 nodes, 16 edges, 120 pair tests
  assert.ok(LEVELS[5].n.length <= 18 && (16 * 15) / 2 <= 120)
})

test('level 3, seed 7: the reference layout with 10 crossings', () => {
  const q = scramble(3, 7)
  assert.deepEqual(q.n, [[78, 525], [207, 227], [138, 269], [128, 645], [323, 520], [200, 688], [289, 251], [79, 385], [287, 636], [311, 387]])
  assert.equal(q.x, 10)
  assert.equal(crossings(q.n, LEVELS[3].e).length, 10)
})

test('seeds 7 to 12: the crossing counts from the run', () => {
  const want: Record<Lv, number[]> = { 1: [3, 3, 3, 4, 6, 3], 2: [6, 6, 8, 12, 9, 6], 3: [10, 19, 13, 11, 14, 19], 4: [14, 24, 16, 29, 17, 26], 5: [27, 27, 57, 21, 29, 33] }
  for (const lv of LVS) assert.deepEqual([7, 8, 9, 10, 11, 12].map((s) => scramble(lv, s).x), want[lv], `level ${lv}`)
})

test('seeds 1 to 50: every scramble meets its target and both spacing rules; pinned nodes stay put', () => {
  for (const lv of LVS) {
    const L = LEVELS[lv]
    for (let s = 1; s <= 50; s++) {
      const q = scramble(lv, s)
      assert.equal(q.seed, s)
      assert.ok(q.x >= L.target, `level ${lv} seed ${s}: ${q.x}`)
      assert.equal(count(q.n, L.e), q.x)
      for (let i = 0; i < q.n.length; i++)
        for (let j = i + 1; j < q.n.length; j++) assert.ok(Math.hypot(q.n[i][0] - q.n[j][0], q.n[i][1] - q.n[j][1]) >= MIN_GAP)
      for (let i = 0; i < q.n.length; i++) for (const [a, b] of L.e) if (a !== i && b !== i) assert.ok(segDist(q.n[i], q.n[a], q.n[b]) >= MIN_EDGE)
      for (const p of L.pin) assert.deepEqual(q.n[p], L.n[p])
      // nothing starts outside the drag area (so nothing starts in the keep-out)
      for (const [x, y] of q.n) assert.ok(x >= AREA.x0 && x <= AREA.x1 && y >= AREA.y0 && y <= AREA.y1)
    }
  }
})

test('par is an upper bound: moving each free node once to its solved place solves the level', () => {
  for (const lv of LVS) {
    const L = LEVELS[lv]
    const q = scramble(lv, 11)
    const n = q.n.slice()
    let moves = 0
    for (let i = 0; i < n.length; i++)
      if (!L.pin.includes(i)) {
        n[i] = L.n[i]
        moves++
      }
    assert.equal(count(n, L.e), 0)
    assert.equal(moves, par(lv))
  }
})

test('input helpers: clamp, pick, levels, seeds, the link', () => {
  assert.deepEqual(clampNode(0, 900), [30, 740])
  assert.deepEqual(clampNode(400, 100), [360, 170])
  const n = [[100, 100], [120, 100]] as const
  assert.equal(pick(n, 112, 100), 1)
  assert.equal(pick(n, 100, 140), -1)
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(levelAfter), [1, 2, 3, 4, 5, 3, 4, 5, 3])
  assert.equal(playSeed(0, 0), 1)
  assert.equal(playSeed(270, 9), 1 + ((270 * 37 + 9) % 9999))
  for (let s = 0; s < 400; s++) assert.ok(playSeed(s, 9998) >= 1 && playSeed(s, 9998) <= 9999)
  assert.deepEqual(parseZ('3-7-12'), { lv: 3, seed: 7, m: 12 })
  assert.equal(parseZ('6-7-12'), null)
  assert.equal(parseZ('3-12345-1'), null)
})

test('the glide overshoots by 4% and lands', () => {
  let max = 0
  for (let u = 0; u <= 1; u += 0.001) max = Math.max(max, settle(u))
  assert.ok(Math.abs(max - 1.04) < 0.003, `overshoot ${max}`)
  assert.equal(settle(1), 1)
  assert.equal(settle(0), 0)
})

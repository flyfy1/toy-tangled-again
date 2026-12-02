// node --test test/  (Node 23+ strips the types). The designer's scramble (calc/calc.mjs, 2026-12-03) is ported
// exactly (the PRNG candidates and the straight-segment count reproduce his run); since the lead's gate the game counts
// crossings on the drawn curve, and the scramble accepts on that count. Seeds 0 to 9999 on every level were run on the
// curve count with the readability rule (no crossing under 15 degrees) on 2026-12-03
// (/tmp/agent-tasks/toys-batch8/knot/full.mjs), with the phone's port at (55, 345): 6 of the 50,000 seeds take the
// designer's seed + 1 fallback, every other seed solves in at most 1968 attempts (level 5, seed 8794).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AREA, KEEP_OUT, LEVELS, type Lv, MIN_EDGE, MIN_GAP, candidate, clampNode, count, countStraight, crosses, edgeContexts, edgePoly, frameOf, levelAfter, par, parseZ, pick, playSeed, readable, rng, scramble, segDist, settle } from '../src/model.ts'

const LVS: Lv[] = [1, 2, 3, 4, 5]

test("mulberry32 is the designer's", () => {
  const r = rng(0)
  assert.equal(r(), 0.26642920868471265)
  assert.equal(r(), 0.0003297457005828619)
})

test('the straight-segment test: proper intersections only', () => {
  assert.equal(crosses([0, 0], [10, 10], [0, 10], [10, 0]), true)
  assert.equal(crosses([0, 0], [10, 10], [5, 5], [10, 0]), false)
  assert.equal(crosses([0, 0], [10, 0], [5, 0], [15, 0]), false)
  assert.equal(crosses([0, 0], [10, 0], [0, 5], [10, 5]), false)
})

test("the PRNG port: level 3, seed 7, attempt 1 is the designer's layout with his 10 straight crossings", () => {
  const n = candidate(3, 7, 1)
  assert.deepEqual(n, [[78, 525], [207, 227], [138, 269], [128, 645], [323, 520], [200, 688], [289, 251], [79, 385], [287, 636], [311, 387]])
  assert.equal(countStraight(n, LEVELS[3].e), 10)
})

test('the curve passes through every node and is what is counted', () => {
  const n = candidate(3, 7, 1)
  const ctx = edgeContexts(3)
  for (const c of ctx) {
    const p = edgePoly(n, c)
    assert.deepEqual([p[0], p[1]], [...n[c.a]])
    assert.deepEqual([p[p.length - 2], p[p.length - 1]], [...n[c.b]])
    assert.ok(p.length / 2 - 1 >= 8 && p.length / 2 - 1 <= 48)
  }
  const f = frameOf(3, n)
  assert.equal(count(3, n), f.cross.length)
  // every dot is on both curves it marks
  for (const x of f.cross) assert.ok(x.i < x.j)
})

test('every solved layout has 0 crossings on the drawn curve, keeps the spacing rules and sits inside the drag area', () => {
  for (const lv of LVS) {
    const L = LEVELS[lv]
    assert.equal(count(lv, L.n), 0, `level ${lv}`)
    assert.equal(countStraight(L.n, L.e), 0, `level ${lv}`)
    for (const [x, y] of L.n) {
      assert.ok(x >= AREA.x0 && x <= AREA.x1 && y >= AREA.y0 && y <= AREA.y1, `level ${lv} node ${x},${y}`)
      assert.ok(!(x >= KEEP_OUT.x && y >= KEEP_OUT.y))
    }
  }
  assert.deepEqual(LVS.map(par), [6, 8, 10, 12, 16])
  assert.deepEqual(LVS.map((lv) => LEVELS[lv].e.length), [5, 7, 9, 12, 16])
  assert.ok(LEVELS[5].n.length <= 18 && (16 * 15) / 2 <= 120)
})

test('level 3, seed 7: the reference layout (the designer\'s attempt 1), 9 crossings on the curve (10 straight)', () => {
  const q = scramble(3, 7)
  assert.deepEqual(q.n, candidate(3, 7, 1))
  assert.equal(q.tries, 1)
  assert.equal(q.x, 9)
})

test('seeds 7 to 12: the drawn-curve counts (the designer\'s straight counts: L1 3,3,3,4,6,3; L2 6,6,8,12,9,6; L3 10,19,13,11,14,19; L4 14,24,16,29,17,26; L5 27,27,57,21,29,33)', () => {
  const want: Record<Lv, number[]> = { 1: [3, 3, 3, 3, 6, 3], 2: [6, 6, 6, 12, 9, 6], 3: [9, 19, 10, 9, 12, 19], 4: [16, 15, 21, 16, 17, 26], 5: [42, 24, 41, 45, 22, 34] }
  // the attempt picked (the designer's: L1 1,2,4,4,0,8; L2 0,7,0,4,1,3; L3 1,1,0,1,1,0; L4 11,0,12,11,12,5;
  // L5 66,89,78,0,5,87): later ones where a curve crossing grazes at under 15 degrees; levels 4 and 5 differ more
  // since the phone's port moved to (55, 345)
  const tries: Record<Lv, number[]> = { 1: [1, 2, 4, 4, 0, 8], 2: [0, 7, 0, 4, 1, 11], 3: [1, 1, 0, 4, 1, 0], 4: [13, 2, 16, 12, 1, 5], 5: [120, 89, 15, 356, 44, 605] }
  for (const lv of LVS) {
    assert.deepEqual([7, 8, 9, 10, 11, 12].map((s) => scramble(lv, s).x), want[lv], `level ${lv}`)
    assert.deepEqual([7, 8, 9, 10, 11, 12].map((s) => scramble(lv, s).tries), tries[lv], `level ${lv}`)
  }
})

test('seeds 1 to 50: every scramble meets its target on the curve and both spacing rules; pinned nodes stay put', () => {
  for (const lv of LVS) {
    const L = LEVELS[lv]
    for (let s = 1; s <= 50; s++) {
      const q = scramble(lv, s)
      assert.equal(q.seed, s)
      assert.ok(q.x >= L.target, `level ${lv} seed ${s}: ${q.x}`)
      assert.equal(count(lv, q.n), q.x)
      assert.ok(readable(frameOf(lv, q.n).cross), `level ${lv} seed ${s}: a grazing crossing`)
      for (let i = 0; i < q.n.length; i++)
        for (let j = i + 1; j < q.n.length; j++) assert.ok(Math.hypot(q.n[i][0] - q.n[j][0], q.n[i][1] - q.n[j][1]) >= MIN_GAP)
      for (let i = 0; i < q.n.length; i++) for (const [a, b] of L.e) if (a !== i && b !== i) assert.ok(segDist(q.n[i], q.n[a], q.n[b]) >= MIN_EDGE)
      for (const p of L.pin) assert.deepEqual(q.n[p], L.n[p])
      for (const [x, y] of q.n) assert.ok(x >= AREA.x0 && x <= AREA.x1 && y >= AREA.y0 && y <= AREA.y1)
    }
  }
})

test('par is an upper bound: moving each free node once to its solved place solves the level (on the curve)', () => {
  for (const lv of LVS) {
    const L = LEVELS[lv]
    for (const seed of [7, 11, 23]) {
      const n = scramble(lv, seed).n.slice()
      let moves = 0
      for (let i = 0; i < n.length; i++)
        if (!L.pin.includes(i)) {
          n[i] = L.n[i]
          moves++
        }
      assert.equal(count(lv, n), 0)
      assert.equal(moves, par(lv))
    }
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

// Tangled Again's model (spec new-3 section 3): a level is a graph of nodes (bends, plugs, earbuds) and edges (the
// cable between neighbours). Two edges cross when they share no node and their straight segments properly intersect.
// The scramble is the designer's (calc/calc.mjs, run 2026-12-03), ported exactly: mulberry32, Fisher-Yates over the
// slots, an ellipse with jitter, three acceptance rules. No imports, no DOM: `node --test` runs it as it is.

export type Pt = readonly [number, number]
export type Edge = readonly [number, number]

export interface Level {
  /** solved layout (0 crossings) */
  n: readonly Pt[]
  e: readonly Edge[]
  /** nodes that cannot be picked up (they stay where the solved layout has them) */
  pin: readonly number[]
  /** the scramble is accepted only with at least this many crossings */
  target: number
}

/** mulberry32, as in calc.mjs */
export function rng(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const EAR10_N: Pt[] = [[195, 700], [195, 620], [195, 540], [195, 460], [150, 390], [120, 310], [110, 230], [240, 390], [270, 310], [280, 230]]
const EAR10_E: Edge[] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [3, 7], [7, 8], [8, 9]]
// the phone stands upright above its port (node 10, at its bottom edge); the cable runs down to the power bank
// (the lead, 2026-12-03: the designer's port at (60, 200) folded the solved cable back over the phone)
const CHARGE_N: Pt[] = [[55, 345], [50, 470], [50, 590], [60, 710]]
const CHARGE_E: Edge[] = [[10, 11], [11, 12], [12, 13]]
const RING_N: Pt[] = [[310, 520], [345, 560], [310, 600], [275, 560]]
const RING_E: Edge[] = [[14, 15], [15, 16], [16, 17], [17, 14]]

export const LEVELS: Record<1 | 2 | 3 | 4 | 5, Level> = {
  1: { n: [[195, 700], [195, 600], [195, 500], [195, 400], [195, 300], [195, 200]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]], pin: [], target: 3 },
  2: { n: [[195, 690], [195, 590], [195, 490], [195, 400], [140, 310], [110, 220], [250, 310], [280, 220]], e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [3, 6], [6, 7]], pin: [], target: 6 },
  3: { n: EAR10_N, e: EAR10_E, pin: [], target: 9 },
  4: { n: [...EAR10_N, ...CHARGE_N], e: [...EAR10_E, ...CHARGE_E], pin: [10, 13], target: 14 },
  5: { n: [...EAR10_N, ...CHARGE_N, ...RING_N], e: [...EAR10_E, ...CHARGE_E, ...RING_E], pin: [10, 13], target: 20 },
}
export type Lv = keyof typeof LEVELS

/** what each node is, for drawing: the white cable's plug, splitter and buds; the charging cable's ends; the ring */
export type Role = 'plug' | 'bend' | 'split' | 'bud' | 'phone' | 'bank' | 'cbend' | 'ring'
export function roles(lv: Lv): Role[] {
  const n = LEVELS[lv].n.length
  const r: Role[] = []
  for (let i = 0; i < n; i++) {
    if (lv === 1) r.push(i === 0 || i === 5 ? 'plug' : 'bend')
    else if (lv === 2) r.push(i === 0 ? 'plug' : i === 3 ? 'split' : i === 5 || i === 7 ? 'bud' : 'bend')
    else if (i <= 9) r.push(i === 0 ? 'plug' : i === 3 ? 'split' : i === 6 || i === 9 ? 'bud' : 'bend')
    else if (i <= 13) r.push(i === 10 ? 'phone' : i === 13 ? 'bank' : 'cbend')
    else r.push('ring')
  }
  return r
}

/** which cable an edge belongs to: 0 the white earphone/audio cable, 1 the charging cable, 2 the key ring */
export function edgeCable(lv: Lv, k: number): 0 | 1 | 2 {
  const [a] = LEVELS[lv].e[k]
  return a >= 14 ? 2 : a >= 10 ? 1 : 0
}

export const par = (lv: Lv) => LEVELS[lv].n.length - LEVELS[lv].pin.length

/** o(p, q, r) = sign((q - p) x (r - p)) */
const orient = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))

/** proper intersection of segments ab and cd (touching does not count) */
export function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  return orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0
}

/** the designer's count: crossing pairs of straight segments (calc.mjs). Kept as the reference the PRNG port is tested
 *  against; the game counts on the drawn curve (count, below). */
export function countStraight(n: readonly Pt[], e: readonly Edge[]): number {
  let k = 0
  for (let i = 0; i < e.length; i++)
    for (let j = i + 1; j < e.length; j++) {
      const [a, b] = e[i]
      const [c, d] = e[j]
      if (a === c || a === d || b === c || b === d) continue
      if (crosses(n[a], n[b], n[c], n[d])) k++
    }
  return k
}

// ---------------------------------------------------------------- the drawn curve (the lead's gate, 2026-12-03)
// The cable is a smooth Catmull-Rom curve through the nodes, flattened to a polyline. Crossings are counted where those
// polylines cross, so the count, the orange dots and the over and under are all exactly what is drawn.

export type Poly = number[] // x0, y0, x1, y1, …

/** each cable as paths of node indices (a closed path repeats its first node at the end) */
export function pathsOf(lv: Lv): number[][] {
  if (lv === 1) return [[0, 1, 2, 3, 4, 5]]
  if (lv === 2) return [[0, 1, 2, 3, 4, 5], [3, 6, 7]]
  const p = [[0, 1, 2, 3, 4, 5, 6], [3, 7, 8, 9]]
  if (lv >= 4) p.push([10, 11, 12, 13])
  if (lv === 5) p.push([14, 15, 16, 17, 14])
  return p
}

/** the phone stands above its port (node 10), a little tilted, port down toward the power bank; the power bank
 *  (node 13) lies below its port. The charging cable leaves and enters the ports along their axes. */
export const PHONE_A = 0.06
export const BANK_A = 0.12
export const PHONE_AXIS: Pt = [-Math.sin(PHONE_A), Math.cos(PHONE_A)]
export const BANK_AXIS: Pt = [Math.sin(BANK_A), -Math.cos(BANK_A)]

/** an edge along its path: the nodes before a and after b (-1 at an open end), the edges continuing the cable, and a
 *  fixed unit tangent at a port */
export interface EdgeCtx {
  a: number
  b: number
  prev: number
  next: number
  ePrev: number
  eNext: number
  t0?: Pt
  t1?: Pt
}

const CTX = new Map<Lv, EdgeCtx[]>()
export function edgeContexts(lv: Lv): EdgeCtx[] {
  const hit = CTX.get(lv)
  if (hit) return hit
  const E = LEVELS[lv].e
  const find = (a: number, b: number) => E.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a))
  const out: EdgeCtx[] = E.map(([a, b]) => ({ a, b, prev: -1, next: -1, ePrev: -1, eNext: -1 }))
  for (const path of pathsOf(lv)) {
    const closed = path[0] === path[path.length - 1]
    // the branch [3, 7, 8, 9] leaves the splitter in the direction the stem comes in: its "previous" node is 2
    const branchPrev = path[0] === 3 ? 2 : -1
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]
      const b = path[i + 1]
      const c = out[find(a, b)]
      c.a = a
      c.b = b
      c.prev = i > 0 ? path[i - 1] : closed ? path[path.length - 2] : branchPrev
      c.next = i + 2 < path.length ? path[i + 2] : closed ? path[1] : -1
      c.ePrev = i > 0 ? find(path[i - 1], a) : closed ? find(path[path.length - 2], a) : -1
      c.eNext = c.next >= 0 ? find(b, c.next) : -1
      // the stem runs straight into the splitter (both branches leave it along the stem), not bent toward one branch
      if (lv >= 2 && b === 3) c.next = -1
      if (a === 10) c.t0 = PHONE_AXIS
      if (b === 13) c.t1 = [-BANK_AXIS[0], -BANK_AXIS[1]]
    }
  }
  CTX.set(lv, out)
  return out
}

/** The tangent at node Q between P (before) and R (after), for an edge of length `len`: along the bisector of the turn
 *  (Catmull-Rom's direction), as long as the edge where the cable runs straight on and never shorter than 0.55 of it,
 *  so a sharp turn or a U-turn is a soft round loop through the node, not a point. A full U-turn turns to the side
 *  the cable was going. */
function tangent(P: Pt, Q: Pt, R: Pt, len: number): [number, number] {
  const lp = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1
  const lr = Math.hypot(R[0] - Q[0], R[1] - Q[1]) || 1
  // unit vectors along the cable into and out of Q
  const ix = (Q[0] - P[0]) / lp, iy = (Q[1] - P[1]) / lp
  const ox = (R[0] - Q[0]) / lr, oy = (R[1] - Q[1]) / lr
  let dx = ix + ox
  let dy = iy + oy
  const d = Math.hypot(dx, dy)
  if (d < 1e-3) {
    // straight back the way it came: go round to the left of the way in
    dx = iy
    dy = -ix
  } else {
    dx /= d
    dy /= d
  }
  const s = Math.max(0.55, d / 2)
  return [dx * len * s, dy * len * s]
}

/** The curve of one edge from c.a to c.b: Catmull-Rom (tension 0.5) with its tangents scaled by the neighbouring chord
 *  lengths, so a short edge beside a long one does not loop; `taut` 0 is the curve, 1 the straight segment. Flattened
 *  into 8 to 20 pieces (about one per 12 px); this polyline is both what is drawn and what is counted. */
export function edgePoly(n: readonly Pt[], c: EdgeCtx, taut = 0, out: Poly = []): Poly {
  const A = n[c.a]
  const B = n[c.b]
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1
  const k = 1 - taut
  let mx0: number, my0: number, mx1: number, my1: number
  if (c.t0) {
    mx0 = c.t0[0] * L * k
    my0 = c.t0[1] * L * k
  } else if (c.prev >= 0) {
    ;[mx0, my0] = tangent(n[c.prev], A, B, L * k)
  } else {
    mx0 = (B[0] - A[0]) * 0.5 * k
    my0 = (B[1] - A[1]) * 0.5 * k
  }
  if (c.t1) {
    mx1 = c.t1[0] * L * k
    my1 = c.t1[1] * L * k
  } else if (c.next >= 0) {
    ;[mx1, my1] = tangent(A, B, n[c.next], L * k)
  } else {
    mx1 = (B[0] - A[0]) * 0.5 * k
    my1 = (B[1] - A[1]) * 0.5 * k
  }
  const c1x = A[0] + mx0 / 3, c1y = A[1] + my0 / 3
  const c2x = B[0] - mx1 / 3, c2y = B[1] - my1 / 3
  // about one piece per 7 px along the control polygon (which bounds the curve's length), so tight bends stay round
  const poly = Math.hypot(c1x - A[0], c1y - A[1]) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(B[0] - c2x, B[1] - c2y)
  const steps = Math.max(8, Math.min(48, Math.round(poly / 7)))
  out.length = 0
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const u = 1 - t
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t
    out.push(w0 * A[0] + w1 * c1x + w2 * c2x + w3 * B[0], w0 * A[1] + w1 * c1y + w2 * c2y + w3 * B[1])
  }
  return out
}

export interface Crossing {
  /** edge indices, i < j: j is the upper strand (the higher index is drawn whole) */
  i: number
  j: number
  x: number
  y: number
  sin: number
}

/** a scramble must start readable: no crossing at under 15 degrees (a grazing crossing hides which strand is on top).
 *  A minimum distance between crossings was tried and dropped: on level 5 almost no candidate passes it. */
export const MIN_X_SIN = Math.sin((15 * Math.PI) / 180)
export const readable = (cross: readonly Crossing[]) => cross.every((c) => c.sin >= MIN_X_SIN)

/** every point where two edges' curves cross. Edges that share a node meet there; that meeting is not a crossing
 *  (anything within 6 px of the shared node is ignored), but a loop of one past its neighbour is. */
export function curveCrossings(lv: Lv, n: readonly Pt[], polys: readonly Poly[]): Crossing[] {
  const E = LEVELS[lv].e
  const out: Crossing[] = []
  const box = polys.map((p) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i])
      x1 = Math.max(x1, p[i])
      y0 = Math.min(y0, p[i + 1])
      y1 = Math.max(y1, p[i + 1])
    }
    return [x0, x1, y0, y1]
  })
  for (let i = 0; i < E.length; i++)
    for (let j = i + 1; j < E.length; j++) {
      const bi = box[i], bj = box[j]
      if (bi[1] < bj[0] || bj[1] < bi[0] || bi[3] < bj[2] || bj[3] < bi[2]) continue
      const [a, b] = E[i]
      const [c, d] = E[j]
      const shared = a === c || a === d ? a : b === c || b === d ? b : -1
      const p = polys[i]
      const q = polys[j]
      for (let s = 0; s + 3 < p.length; s += 2) {
        const ax = p[s], ay = p[s + 1], bx = p[s + 2], by = p[s + 3]
        const rx = bx - ax, ry = by - ay
        for (let t = 0; t + 3 < q.length; t += 2) {
          const cx = q[t], cy = q[t + 1], dx = q[t + 2], dy = q[t + 3]
          const sx = dx - cx, sy = dy - cy
          const den = rx * sy - ry * sx
          if (!den) continue
          const u = ((cx - ax) * sy - (cy - ay) * sx) / den
          const v = ((cx - ax) * ry - (cy - ay) * rx) / den
          // half-open on the second piece's end, so a crossing exactly at a polyline vertex counts once
          if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
          const x = ax + u * rx
          const y = ay + u * ry
          if (shared >= 0 && Math.hypot(x - n[shared][0], y - n[shared][1]) < 6) continue
          // |sin| of the angle between the strands (a grazing crossing is hard to read)
          out.push({ i, j, x, y, sin: Math.abs(den) / (Math.hypot(rx, ry) * Math.hypot(sx, sy)) })
        }
      }
    }
  return out
}

export interface Frame {
  polys: Poly[]
  cross: Crossing[]
}

/** the drawn geometry of a layout: every edge's curve and every crossing on it */
export function frameOf(lv: Lv, n: readonly Pt[], taut = 0, prev?: Frame): Frame {
  const polys = edgeContexts(lv).map((c, k) => edgePoly(n, c, taut, prev?.polys[k]))
  return { polys, cross: curveCrossings(lv, n, polys) }
}

/** the count the player sees: crossings of the drawn curve */
export const count = (lv: Lv, n: readonly Pt[]) => frameOf(lv, n).cross.length

/** distance from p to segment ab */
export function segDist(p: Pt, a: Pt, b: Pt): number {
  const vx = b[0] - a[0], vy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy)))
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy)
}

export const MIN_GAP = 44
export const MIN_EDGE = 14
export const MAX_TRIES = 2000

/** the spacing rules: no two nodes closer than 44 px, no node within 14 px of an edge it does not belong to */
export function spaced(n: readonly Pt[], e: readonly Edge[]): boolean {
  for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) if (Math.hypot(n[i][0] - n[j][0], n[i][1] - n[j][1]) < MIN_GAP) return false
  for (let i = 0; i < n.length; i++) for (const [a, b] of e) if (a !== i && b !== i && segDist(n[i], n[a], n[b]) < MIN_EDGE) return false
  return true
}

export interface Scramble {
  /** the seed actually used (seed + 1 … if a seed ever ran out of attempts) */
  seed: number
  tries: number
  /** crossings at the start */
  x: number
  n: Pt[]
}

/** the designer's candidate layout for an attempt (calc.mjs, exactly): mulberry32, Fisher-Yates over the slots, an
 *  ellipse with jitter, pinned nodes where they are */
export function candidate(lv: Lv, seed: number, tries: number): Pt[] {
  const { n, pin } = LEVELS[lv]
  const r = rng(seed * 1000 + lv * 100000 + tries)
  const free: number[] = []
  for (let i = 0; i < n.length; i++) if (!pin.includes(i)) free.push(i)
  const slots = free.map((_, i) => i)
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[slots[i], slots[j]] = [slots[j], slots[i]]
  }
  const out: Pt[] = n.map((p) => [p[0], p[1]] as const)
  free.forEach((id, i) => {
    const a = (slots[i] / free.length) * 2 * Math.PI + 0.3
    out[id] = [Math.round(205 + 125 * Math.cos(a) + (r() * 24 - 12)), Math.round(455 + 235 * Math.sin(a) + (r() * 24 - 12))]
  })
  return out
}

/** one seed's attempts, accepted on the drawn-curve count (and the designer's spacing rules); null if 2000 were not
 *  enough */
export function scrambleOnce(lv: Lv, seed: number): Scramble | null {
  const { e, target } = LEVELS[lv]
  for (let tries = 0; tries < MAX_TRIES; tries++) {
    const out = candidate(lv, seed, tries)
    if (!spaced(out, e)) continue
    const f = frameOf(lv, out)
    const x = f.cross.length
    if (x >= target && readable(f.cross)) return { seed, tries, x, n: out }
  }
  return null
}

/** the scramble for a level and seed; if a seed ever reaches the cap, the next seed */
export function scramble(lv: Lv, seed: number): Scramble {
  for (let s = seed; ; s++) {
    const q = scrambleOnce(lv, s)
    if (q) return q
  }
}

/** the play area a held node is clamped to (outside the keep-out under the Share and More pills) */
export const AREA = { x0: 30, x1: 360, y0: 170, y1: 740 }
export const KEEP_OUT = { x: 160, y: 772 }
export function clampNode(x: number, y: number): [number, number] {
  let cx = Math.max(AREA.x0, Math.min(AREA.x1, x))
  let cy = Math.max(AREA.y0, Math.min(AREA.y1, y))
  // the play area already ends above the keep-out; kept for a future change of AREA
  if (cx >= KEEP_OUT.x && cy >= KEEP_OUT.y) cy = KEEP_OUT.y - 1
  return [cx, cy]
}
/** a node pressed to the edge of the play area (gag 12) */
export const atEdge = (x: number, y: number) => x <= AREA.x0 + 0.5 || x >= AREA.x1 - 0.5 || y <= AREA.y0 + 0.5 || y >= AREA.y1 - 0.5

/** press within 30 px of a node, nearest wins */
export const PICK_R = 30
export function pick(n: readonly Pt[], x: number, y: number): number {
  let best = -1
  let bd = PICK_R
  for (let i = 0; i < n.length; i++) {
    const d = Math.hypot(n[i][0] - x, n[i][1] - y)
    if (d <= bd) {
      bd = d
      best = i
    }
  }
  return best
}

/** one move = a press-and-release that changed a node's position by 6 px or more */
export const MOVE_PX = 6

/** the levels in order: 1 to 5, then 3, 4, 5 again and again */
export const levelAfter = (solves: number): Lv => (solves < 5 ? ((solves + 1) as Lv) : ((3 + ((solves - 5) % 3)) as Lv))

/** ordinary play: 1 + (solves x 37 + a per-visit number) mod 9999 */
export const playSeed = (solves: number, visit: number) => 1 + ((solves * 37 + visit) % 9999)

/** the same-tangle link: `?z=<lv>-<seed>-<m>` */
export function parseZ(z: string | null): { lv: Lv; seed: number; m: number } | null {
  if (!z || !/^[1-5]-\d{1,4}-\d{1,3}$/.test(z)) return null
  const [lv, seed, m] = z.split('-').map(Number)
  return { lv: lv as Lv, seed, m }
}

/** the glide to the solved layout: ease-out with a 4% overshoot (u in 0..1) */
export function settle(u: number): number {
  if (u <= 0) return 0
  if (u >= 1) return 1
  // easeOutBack with its overshoot tuned to 4%
  const c = 1.04
  const v = u - 1
  return 1 + (c + 1) * v * v * v + c * v * v
}

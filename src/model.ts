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
const CHARGE_N: Pt[] = [[60, 200], [50, 370], [50, 540], [60, 710]]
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

/** the number of crossing edge pairs */
export function count(n: readonly Pt[], e: readonly Edge[]): number {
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

export interface Crossing {
  /** edge indices, i < j: j is the upper strand (the higher index is drawn whole) */
  i: number
  j: number
  x: number
  y: number
}

/** every crossing with the segments' intersection point (the orange dots) */
export function crossings(n: readonly Pt[], e: readonly Edge[]): Crossing[] {
  const out: Crossing[] = []
  for (let i = 0; i < e.length; i++)
    for (let j = i + 1; j < e.length; j++) {
      const [a, b] = e[i]
      const [c, d] = e[j]
      if (a === c || a === d || b === c || b === d) continue
      const A = n[a], B = n[b], C = n[c], D = n[d]
      if (!crosses(A, B, C, D)) continue
      const rx = B[0] - A[0], ry = B[1] - A[1], sx = D[0] - C[0], sy = D[1] - C[1]
      const t = ((C[0] - A[0]) * sy - (C[1] - A[1]) * sx) / (rx * sy - ry * sx)
      out.push({ i, j, x: A[0] + t * rx, y: A[1] + t * ry })
    }
  return out
}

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

/** one seed's attempts; null if 2000 were not enough */
export function scrambleOnce(lv: Lv, seed: number): Scramble | null {
  const { n, e, pin, target } = LEVELS[lv]
  for (let tries = 0; tries < MAX_TRIES; tries++) {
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
    const x = count(out, e)
    if (x >= target && spaced(out, e)) return { seed, tries, x, n: out }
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

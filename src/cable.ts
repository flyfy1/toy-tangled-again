// The cables: a smooth curve through the nodes (Catmull-Rom, tension 0.5, its tangents scaled by the chord lengths so
// a short edge next to a long one does not loop), sampled to polylines; and their strokes. Crossings are counted on the
// straight segments (model.ts); the over/under is drawn where the curves actually cross, nearest the counted point.
import { type Crossing, type Edge, LEVELS, type Lv, type Pt, crossings, edgeCable } from './model'
import type { G } from './art'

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

/** for each edge: the node before its first end and after its second along its path (-1 at an open end) */
export interface EdgeCtx {
  a: number
  b: number
  prev: number
  next: number
  /** the edges continuing the cable before a and after b (-1 at an end) */
  ePrev: number
  eNext: number
  /** a fixed unit tangent at a (leaving a port) or at b (entering one), for the pinned ends */
  t0?: Pt
  t1?: Pt
}

export function edgeContexts(lv: Lv): EdgeCtx[] {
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
      const k = find(a, b)
      const ctx = out[k]
      // orient the context along the path
      ctx.a = a
      ctx.b = b
      ctx.prev = i > 0 ? path[i - 1] : closed ? path[path.length - 2] : branchPrev
      ctx.next = i + 2 < path.length ? path[i + 2] : closed ? path[1] : -1
      ctx.ePrev = ctx.prev >= 0 && i > 0 ? find(ctx.prev, a) : closed ? find(path[path.length - 2], a) : -1
      ctx.eNext = ctx.next >= 0 ? find(b, ctx.next) : -1
    }
  }
  return out
}

/** how much of the Catmull-Rom tangent is used (1 = the spec's tension 0.5), and the longest control arm in px. With
 *  no cap, long edges next to sharp turns bulge far from the straight segments the crossings are counted on, and a
 *  quarter of the dots landed beside the drawn crossings (README 8: flatten the curve before changing the model).
 *  Capping the arm at 24 px keeps the bends round and the long runs on their segments: over seeds 1 to 300 on levels
 *  3 to 5, 0.1 to 0.3% of the dots fall back to the counted point (audit in /tmp/agent-tasks/toys-batch8/knot). */
export let CURVE = 1
export let ARM = 24
/** for the audit script (drawn against counted crossings over many seeds) */
export const setCurve = (c: number, arm = 24) => {
  CURVE = c
  ARM = arm
}

/** the curve of one edge, from ctx.a to ctx.b; `taut` 0 is the full curve, 1 a straight segment */
export function edgePoly(n: readonly Pt[], c: EdgeCtx, taut: number, out: Poly = []): Poly {
  const A = n[c.a]
  const B = n[c.b]
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1
  const k = CURVE * (1 - taut)
  let mx0 = 0, my0 = 0, mx1 = 0, my1 = 0
  if (c.t0) {
    mx0 = c.t0[0] * L * 0.9 * k
    my0 = c.t0[1] * L * 0.9 * k
  } else if (c.prev >= 0) {
    const P = n[c.prev]
    const lp = Math.hypot(A[0] - P[0], A[1] - P[1]) || 1
    const f = (k * L) / (lp + L)
    mx0 = (B[0] - P[0]) * f
    my0 = (B[1] - P[1]) * f
  } else {
    mx0 = (B[0] - A[0]) * 0.5 * k
    my0 = (B[1] - A[1]) * 0.5 * k
  }
  if (c.t1) {
    mx1 = c.t1[0] * L * 0.9 * k
    my1 = c.t1[1] * L * 0.9 * k
  } else if (c.next >= 0) {
    const N = n[c.next]
    const ln = Math.hypot(N[0] - B[0], N[1] - B[1]) || 1
    const f = (k * L) / (ln + L)
    mx1 = (N[0] - A[0]) * f
    my1 = (N[1] - A[1]) * f
  } else {
    mx1 = (B[0] - A[0]) * 0.5 * k
    my1 = (B[1] - A[1]) * 0.5 * k
  }
  // the bend stays near the node: a control arm (a third of the tangent) is at most ARM px, so a long edge runs
  // nearly straight between round bends instead of bulging away from its segment
  const m0 = Math.hypot(mx0, my0) / 3
  if (m0 > ARM) {
    mx0 *= ARM / m0
    my0 *= ARM / m0
  }
  const m1 = Math.hypot(mx1, my1) / 3
  if (m1 > ARM) {
    mx1 *= ARM / m1
    my1 *= ARM / m1
  }
  // Hermite to Bezier: control points a third of the tangent along
  const c1x = A[0] + mx0 / 3, c1y = A[1] + my0 / 3
  const c2x = B[0] - mx1 / 3, c2y = B[1] - my1 / 3
  const steps = Math.max(6, Math.min(28, Math.round(L / 6)))
  out.length = 0
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const u = 1 - t
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t
    out.push(w0 * A[0] + w1 * c1x + w2 * c2x + w3 * B[0], w0 * A[1] + w1 * c1y + w2 * c2y + w3 * B[1])
  }
  return out
}

/** where two polylines cross, nearest (px, py); null if they do not */
export function polyCross(p: Poly, q: Poly, px: number, py: number): [number, number] | null {
  let best: [number, number] | null = null
  let bd = Infinity
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3]
    const minx = Math.min(ax, bx), maxx = Math.max(ax, bx), miny = Math.min(ay, by), maxy = Math.max(ay, by)
    for (let j = 0; j + 3 < q.length; j += 2) {
      const cx = q[j], cy = q[j + 1], dx = q[j + 2], dy = q[j + 3]
      if (Math.max(cx, dx) < minx || Math.min(cx, dx) > maxx || Math.max(cy, dy) < miny || Math.min(cy, dy) > maxy) continue
      const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy
      const den = rx * sy - ry * sx
      if (!den) continue
      const t = ((cx - ax) * sy - (cy - ay) * sx) / den
      const u = ((cx - ax) * ry - (cy - ay) * rx) / den
      if (t < 0 || t > 1 || u < 0 || u > 1) continue
      const x = ax + t * rx, y = ay + t * ry
      const d = (x - px) ** 2 + (y - py) ** 2
      if (d < bd) {
        bd = d
        best = [x, y]
      }
    }
  }
  return best
}

export interface Drawn extends Crossing {
  /** where the curves cross (the over/under and the dot), else the counted point */
  dx: number
  dy: number
}

export interface Frame {
  polys: Poly[]
  cross: Drawn[]
}

/** the geometry of a frame: every edge's curve, the counted crossings, where each is drawn */
export function frameOf(lv: Lv, n: readonly Pt[], ctx: EdgeCtx[], taut: number, prev?: Frame): Frame {
  const E: readonly Edge[] = LEVELS[lv].e
  const polys = ctx.map((c, k) => edgePoly(n, c, taut, prev?.polys[k]))
  const cross = crossings(n, E).map((c) => {
    const at = polyCross(polys[c.i], polys[c.j], c.x, c.y)
    // the curve crossing is used only if it is plainly the same one
    const near = at && Math.hypot(at[0] - c.x, at[1] - c.y) < 60
    return { ...c, dx: near ? at[0] : c.x, dy: near ? at[1] : c.y }
  })
  return { polys, cross }
}

/** for the stills: counted crossings drawn at the straight-segment point because the curves do not cross near it, and
 *  pairs of edges whose curves cross although nothing is counted (a visible crossing with no dot) */
export function audit(lv: Lv, f: Frame): { counted: number; fallback: number; extra: number[][] } {
  const E = LEVELS[lv].e
  const fallback = f.cross.filter((c) => c.dx === c.x && c.dy === c.y).length
  const counted = new Set(f.cross.map((c) => `${c.i}-${c.j}`))
  const extra: number[][] = []
  for (let i = 0; i < E.length; i++)
    for (let j = i + 1; j < E.length; j++) {
      const [a, b] = E[i]
      const [c, d] = E[j]
      if (a === c || a === d || b === c || b === d || counted.has(`${i}-${j}`)) continue
      const at = polyCross(f.polys[i], f.polys[j], 0, 0)
      if (at) extra.push([i, j, Math.round(at[0]), Math.round(at[1])])
    }
  return { counted: f.cross.length, fallback, extra }
}

// ---------------------------------------------------------------- strokes

export interface CableLook {
  w: number
  /** shadow, edge band, body, highlight */
  edge: string
  body: string
  hi: string
  hiW: number
  /** the highlight sits this far up and left of the centre line */
  hiOff: number
  braid?: boolean
}
export const WHITE: CableLook = { w: 5, edge: '#C2BFB5', body: '#F2F0EA', hi: 'rgba(255,255,255,0.9)', hiW: 1.5, hiOff: 0.85 }
export const CHARGE: CableLook = { w: 6, edge: '#25272B', body: '#3C3F45', hi: 'rgba(160,166,176,0.38)', hiW: 1.6, hiOff: 1.0, braid: true }
export const RING: CableLook = { w: 4, edge: '#4D5259', body: '#A9AEB5', hi: 'rgba(255,255,255,0.95)', hiW: 0.8, hiOff: 0.7 }
export const lookOf = (cable: 0 | 1 | 2) => (cable === 0 ? WHITE : cable === 1 ? CHARGE : RING)

const trace = (g: G, p: Poly, dx = 0, dy = 0) => {
  g.moveTo(p[0] + dx, p[1] + dy)
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] + dx, p[i + 1] + dy)
}

/** a polyline of edge k extended into the neighbouring edges by `ext` px at both ends, so a local redraw joins */
function extended(f: Frame, ctx: EdgeCtx[], k: number, ext: number): Poly {
  const c = ctx[k]
  const out: number[] = []
  const take = (p: Poly, fromEnd: boolean) => {
    // the part of p within ext px (along the curve) of its end that touches edge k
    const pts: number[] = []
    let acc = 0
    if (fromEnd) {
      for (let i = p.length - 2; i >= 0 && acc < ext; i -= 2) {
        if (i < p.length - 2) acc += Math.hypot(p[i] - p[i + 2], p[i + 1] - p[i + 3])
        pts.unshift(p[i], p[i + 1])
      }
    } else {
      for (let i = 0; i < p.length && acc < ext; i += 2) {
        if (i > 0) acc += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
        pts.push(p[i], p[i + 1])
      }
    }
    return pts
  }
  // the previous edge, oriented so its end is at c.a
  if (c.ePrev >= 0) {
    const pc = ctx[c.ePrev]
    const pp = f.polys[c.ePrev]
    if (pc.b === c.a) out.push(...take(pp, true).slice(0, -2))
    else if (pc.a === c.a) {
      const s = take(pp, false)
      const rev: number[] = []
      for (let i = s.length - 2; i >= 2; i -= 2) rev.push(s[i], s[i + 1])
      out.push(...rev)
    }
  }
  out.push(...f.polys[k])
  if (c.eNext >= 0) {
    const nc = ctx[c.eNext]
    const np = f.polys[c.eNext]
    if (nc.a === c.b) out.push(...take(np, false).slice(2))
    else if (nc.b === c.b) {
      const s = take(np, true)
      for (let i = s.length - 4; i >= 0; i -= 2) out.push(s[i], s[i + 1])
    }
  }
  return out
}

function strokeBody(g: G, p: Poly[], L: CableLook, thick: number) {
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.beginPath()
  for (const q of p) trace(g, q)
  g.strokeStyle = L.edge
  g.lineWidth = L.w + thick
  g.stroke()
  g.strokeStyle = L.body
  g.lineWidth = L.w + thick - (L === RING ? 1.8 : 1.7)
  g.stroke()
  if (L.braid) {
    // a fine diagonal cross-hatch: two dashed threads either side of the centre, half a dash out of step
    for (const [o, d] of [[-1.3, 0], [1.3, 1.7]] as const) {
      g.beginPath()
      for (const q of p) traceOffset(g, q, o)
      g.setLineDash([1.7, 1.7])
      g.lineDashOffset = d
      g.strokeStyle = 'rgba(120,126,136,0.55)'
      g.lineWidth = 1.5
      g.stroke()
    }
    g.setLineDash([])
  }
  g.beginPath()
  for (const q of p) trace(g, q, -L.hiOff * 0.6, -L.hiOff)
  g.strokeStyle = L.hi
  g.lineWidth = L.hiW + thick * 0.4
  g.stroke()
}

/** a polyline offset sideways by o px (for the braid threads) */
function traceOffset(g: G, p: Poly, o: number) {
  const n = p.length / 2
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(n - 1, i + 1)
    let tx = p[b * 2] - p[a * 2]
    let ty = p[b * 2 + 1] - p[a * 2 + 1]
    const l = Math.hypot(tx, ty) || 1
    tx /= l
    ty /= l
    const x = p[i * 2] - ty * o
    const y = p[i * 2 + 1] + tx * o
    if (i) g.lineTo(x, y)
    else g.moveTo(x, y)
  }
}

/** the yellowed 30 px next to the plug (node 0): the part of edge 0's curve within 30 px of it */
function nearPlug(p: Poly): Poly {
  const out: number[] = [p[0], p[1]]
  let acc = 0
  for (let i = 2; i < p.length && acc < 30; i += 2) {
    acc += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
    out.push(p[i], p[i + 1])
  }
  return out
}

/** the part of a polyline within r px of (x, y), as runs */
function within(p: Poly, x: number, y: number, r: number): Poly[] {
  const runs: Poly[] = []
  let cur: number[] | null = null
  for (let i = 0; i < p.length; i += 2) {
    const inside = Math.hypot(p[i] - x, p[i + 1] - y) <= r
    if (inside) {
      if (!cur) runs.push((cur = []))
      cur.push(p[i], p[i + 1])
    } else cur = null
  }
  return runs.filter((q) => q.length >= 4)
}

export interface DrawOpts {
  /** the held node (-1 none): its cable is 1 px thicker within 30 px */
  held: number
  /** the plug's yellowed end (only on the earphones and the audio cable) */
  plug: boolean
}

/**
 * All the cables of a frame, with over and under. Per cable, in order (white, charging, ring):
 *  1. the gaps that this cable's strands cut into earlier cables at their crossings (a shadow band, source-atop);
 *  2. the cable's strokes, whole;
 *  3. its own crossings: the shadow band on the lower strand, then the upper strand redrawn inside a small circle.
 * The drop shadows are on the layer below (drawShadows), so the shadow bands here darken only cable and props.
 */
function groupsOf(lv: Lv): number[][] {
  const groups: number[][] = [[], [], []]
  for (let k = 0; k < LEVELS[lv].e.length; k++) groups[edgeCable(lv, k)].push(k)
  return groups
}

/** the drop shadows, on their own layer under the cables: a soft contact shadow close in, and the 3 px drop at 30%
 *  black (one stroke per cable and pass, so overlapping parts do not darken twice) */
export function drawShadows(g: G, lv: Lv, f: Frame, lift = 0) {
  const groups = groupsOf(lv)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  for (const [dx, dy, extra, a] of [
    [1.2 + lift, 1.6 + lift, 2.6, 0.14],
    [3 + lift, 3 + lift, 0, 0.3],
  ] as const) {
    for (let c = 0; c < 3; c++) {
      if (!groups[c].length) continue
      g.beginPath()
      for (const k of groups[c]) trace(g, f.polys[k], dx, dy)
      g.strokeStyle = `rgba(0,0,0,${a})`
      g.lineWidth = lookOf(c as 0 | 1 | 2).w + extra
      g.stroke()
    }
  }
}

export function drawCables(g: G, lv: Lv, n: readonly Pt[], ctx: EdgeCtx[], f: Frame, o: DrawOpts) {
  const E = LEVELS[lv].e
  const groups = groupsOf(lv)
  const byJ = f.cross.slice().sort((a, b) => a.j - b.j)
  for (let c = 0 as 0 | 1 | 2; c < 3; c = (c + 1) as 0 | 1 | 2) {
    const ks = groups[c]
    if (!ks.length) continue
    const L = lookOf(c)
    // 1. gaps cut into earlier cables
    for (const x of byJ) if (edgeCable(lv, x.j) === c && edgeCable(lv, x.i) !== c) gap(g, f, ctx, x, L)
    // 2. the cable, whole
    strokeBody(g, ks.map((k) => f.polys[k]), L, 0)
    if (c === 0 && o.plug) {
      g.beginPath()
      const p = nearPlug(f.polys[0])
      trace(g, p)
      g.strokeStyle = 'rgba(214,200,150,0.55)'
      g.lineWidth = L.w - 1.7
      g.lineCap = 'butt'
      g.stroke()
      g.lineCap = 'round'
    }
    if (o.held >= 0) {
      const [hx, hy] = n[o.held]
      const near: Poly[] = []
      for (const k of ks) if (E[k][0] === o.held || E[k][1] === o.held) near.push(...within(f.polys[k], hx, hy, 30))
      if (near.length) strokeBody(g, near, L, 1)
    }
    // 3. its own crossings, lower index first under higher
    for (const x of byJ) {
      if (edgeCable(lv, x.j) !== c || edgeCable(lv, x.i) !== c) continue
      gap(g, f, ctx, x, L)
      // a little wider than the gap's circle, so its soft edge is covered on the upper strand
      g.save()
      g.beginPath()
      g.arc(x.dx, x.dy, 15, 0, Math.PI * 2)
      g.clip()
      if (L.braid) {
        // a shadow on a dark cable does not show: cut a real 1.5 px gap either side, the steel shows through
        g.globalCompositeOperation = 'destination-out'
        g.lineCap = 'butt'
        g.beginPath()
        trace(g, extended(f, ctx, x.j, 18))
        g.lineWidth = L.w + 3
        g.stroke()
        g.globalCompositeOperation = 'source-over'
      }
      strokeBody(g, [extended(f, ctx, x.j, 18)], L, 0)
      g.restore()
    }
  }
}

/** above the orange dots: the upper strand again through each dot, so the dot glows under it and the over and under
 *  stays readable with the dot on */
export function drawOvers(g: G, lv: Lv, ctx: EdgeCtx[], f: Frame) {
  for (const x of f.cross.slice().sort((a, b) => a.j - b.j)) {
    g.save()
    g.beginPath()
    g.arc(x.dx, x.dy, 9, 0, Math.PI * 2)
    g.clip()
    strokeBody(g, [extended(f, ctx, x.j, 12)], lookOf(edgeCable(lv, x.j)), 0)
    g.restore()
  }
}

/** the shadow the upper strand casts on the lower one: a band 2 px wider than the cable either side, darkening only
 *  what is already drawn (source-atop), offset a little down and right */
function gap(g: G, f: Frame, ctx: EdgeCtx[], x: Drawn, L: CableLook) {
  g.save()
  g.beginPath()
  g.arc(x.dx, x.dy, 13, 0, Math.PI * 2)
  g.clip()
  g.globalCompositeOperation = 'source-atop'
  const p = extended(f, ctx, x.j, 16)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  // a soft outer shadow that reaches past the orange dot, then the dark 2 px gap either side of the upper strand
  g.beginPath()
  trace(g, p, 1.2, 1.6)
  g.strokeStyle = 'rgba(38,40,46,0.30)'
  g.lineWidth = L.w + 11
  g.stroke()
  g.beginPath()
  trace(g, p, 0.8, 1)
  g.strokeStyle = 'rgba(38,40,46,0.40)'
  g.lineWidth = L.w + 6
  g.stroke()
  g.beginPath()
  trace(g, p, 0.4, 0.5)
  g.strokeStyle = 'rgba(30,32,38,0.6)'
  g.lineWidth = L.w + 4
  g.stroke()
  g.restore()
}

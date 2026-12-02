// The cables' strokes. The geometry (the smooth curve through the nodes, flattened, and every crossing on it) is the
// model's (model.ts frameOf), so the count, the dots and the over and under are exactly what is drawn.
import { type Crossing, type EdgeCtx, type Frame, LEVELS, type Lv, type Poly, type Pt, edgeCable } from './model'
import type { G } from './art'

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

/** edge k's curve extended into its neighbours by `ext` px at both ends, so a local redraw joins the cable smoothly;
 *  never into edge `skip` (the lower strand of a loop past a neighbour must stay under) */
function extended(f: Frame, ctx: EdgeCtx[], k: number, ext: number, skip = -1): Poly {
  const c = ctx[k]
  const out: number[] = []
  const take = (p: Poly, fromEnd: boolean) => {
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
  if (c.ePrev >= 0 && c.ePrev !== skip) {
    const pc = ctx[c.ePrev]
    const pp = f.polys[c.ePrev]
    if (pc.b === c.a) out.push(...take(pp, true).slice(0, -2))
    else if (pc.a === c.a) {
      const s = take(pp, false)
      for (let i = s.length - 2; i >= 2; i -= 2) out.push(s[i], s[i + 1])
    }
  }
  out.push(...f.polys[k])
  if (c.eNext >= 0 && c.eNext !== skip) {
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

/** which edges to draw */
export type Sel = (k: number) => boolean
const ALL: Sel = () => true

function groupsOf(lv: Lv): number[][] {
  const groups: number[][] = [[], [], []]
  for (let k = 0; k < LEVELS[lv].e.length; k++) groups[edgeCable(lv, k)].push(k)
  return groups
}

/** the drop shadows, on their own layer under the cables: a soft contact shadow close in, and the 3 px drop at 30%
 *  black (one stroke per cable and pass, so overlapping parts do not darken twice) */
export function drawShadows(g: G, lv: Lv, f: Frame, sel: Sel = ALL) {
  const groups = groupsOf(lv).map((ks) => ks.filter(sel))
  g.lineCap = 'round'
  g.lineJoin = 'round'
  for (const [dx, dy, extra, a] of [
    [1.2, 1.6, 2.6, 0.14],
    [3, 3, 0, 0.3],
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

/**
 * All the cables of a frame, with over and under. Per cable, in order (white, charging, ring):
 *  1. the gaps that this cable's strands cut into earlier cables at their crossings (a shadow band, source-atop);
 *  2. the cable's strokes, whole;
 *  3. its own crossings: the shadow band on the lower strand, then the upper strand redrawn inside a small circle.
 * The drop shadows are on the layer below (drawShadows), so the shadow bands here darken only cable and props.
 */
export function drawCables(g: G, lv: Lv, n: readonly Pt[], ctx: EdgeCtx[], f: Frame, o: DrawOpts, sel: Sel = ALL) {
  const groups = groupsOf(lv).map((ks) => ks.filter(sel))
  const byJ = f.cross.filter((x) => sel(x.i) && sel(x.j)).sort((a, b) => a.j - b.j)
  for (let c = 0 as 0 | 1 | 2; c < 3; c = (c + 1) as 0 | 1 | 2) {
    const ks = groups[c]
    if (!ks.length) continue
    const L = lookOf(c)
    // 1. gaps cut into earlier cables
    for (const x of byJ) if (edgeCable(lv, x.j) === c && edgeCable(lv, x.i) !== c) gap(g, f, ctx, x, L)
    // 2. the cable, whole
    bodies(g, lv, n, f, ks, c, o)
    // 3. its own crossings, lower index first under higher
    for (const x of byJ) if (edgeCable(lv, x.j) === c && edgeCable(lv, x.i) === c) lift(g, lv, f, ctx, x)
  }
}

/** edges ks of cable c, whole: with the plug's yellowed end and the held node's thicker 30 px */
function bodies(g: G, lv: Lv, n: readonly Pt[], f: Frame, ks: number[], c: 0 | 1 | 2, o: DrawOpts) {
  const E = LEVELS[lv].e
  const L = lookOf(c)
  strokeBody(g, ks.map((k) => f.polys[k]), L, 0)
  if (c === 0 && o.plug && ks.includes(0)) {
    g.beginPath()
    trace(g, nearPlug(f.polys[0]))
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
}

/** a crossing's over and under, on top of both strands: the shadow band on the lower strand, then the upper strand
 *  redrawn inside a circle a little wider than the band's (so its soft edge is covered on the upper strand) */
function lift(g: G, lv: Lv, f: Frame, ctx: EdgeCtx[], x: Crossing) {
  const L = lookOf(edgeCable(lv, x.j))
  gap(g, f, ctx, x, L)
  g.save()
  g.beginPath()
  g.arc(x.x, x.y, 15, 0, Math.PI * 2)
  g.clip()
  const up = extended(f, ctx, x.j, 18, x.i)
  if (L.braid && edgeCable(lv, x.i) === edgeCable(lv, x.j)) {
    // a shadow on a dark cable does not show: cut a real 1.5 px gap either side, the steel shows through
    g.globalCompositeOperation = 'destination-out'
    g.lineCap = 'butt'
    g.beginPath()
    trace(g, up)
    g.lineWidth = L.w + 3
    g.stroke()
    g.globalCompositeOperation = 'source-over'
  }
  strokeBody(g, [up], L, 0)
  g.restore()
}

/**
 * While a node is dragged: only the edges that move (`moving`), on top of a picture of all the others (drawn with
 * drawShadows / drawCables / drawOvers for !moving). The over and under at every crossing with a moving edge is cut
 * again: where a moving strand is on top, its band darkens the still strand before it is drawn; everywhere else the
 * upper strand is lifted over the moving one.
 */
export function drawMoving(g: G, lv: Lv, n: readonly Pt[], ctx: EdgeCtx[], f: Frame, o: DrawOpts, moving: Sel) {
  const X = f.cross.filter((x) => moving(x.i) || moving(x.j)).sort((a, b) => a.j - b.j)
  for (const x of X) if (moving(x.j) && !moving(x.i)) gap(g, f, ctx, x, lookOf(edgeCable(lv, x.j)))
  const groups = groupsOf(lv).map((ks) => ks.filter(moving))
  for (let c = 0 as 0 | 1 | 2; c < 3; c = (c + 1) as 0 | 1 | 2) if (groups[c].length) bodies(g, lv, n, f, groups[c], c, o)
  // a moving upper strand over a still one is already on top, its band cut before it was drawn
  for (const x of X) if (moving(x.i)) lift(g, lv, f, ctx, x)
}

/** above the crossing glows: the upper strand again through each one, so the glow sits under it */
export function drawOvers(g: G, lv: Lv, ctx: EdgeCtx[], f: Frame, cross: readonly Crossing[] = f.cross) {
  for (const x of cross.slice().sort((a, b) => a.j - b.j)) {
    g.save()
    g.beginPath()
    g.arc(x.x, x.y, 10, 0, Math.PI * 2)
    g.clip()
    strokeBody(g, [extended(f, ctx, x.j, 12, x.i)], lookOf(edgeCable(lv, x.j)), 0)
    g.restore()
  }
}

/** the shadow the upper strand casts on the lower one, darkening only what is already drawn (source-atop): a soft
 *  outer shadow, then a dark 2 px gap either side of the upper strand */
function gap(g: G, f: Frame, ctx: EdgeCtx[], x: Crossing, L: CableLook) {  g.save()
  g.beginPath()
  g.arc(x.x, x.y, 13, 0, Math.PI * 2)
  g.clip()
  g.globalCompositeOperation = 'source-atop'
  const p = extended(f, ctx, x.j, 16, x.i)
  g.lineCap = 'round'
  g.lineJoin = 'round'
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

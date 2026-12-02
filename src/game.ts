// Tangled Again / 又缠上了 (knot.integ.life): wired earphones in a tangle on a metro bench. Drag the bends until no part
// of the cable lies across another; at zero it snaps straight, goes into a pocket, and three seconds later it is
// tangled again. The model (levels, scramble, crossings) is model.ts; the curves and their strokes cable.ts; the
// bench and the props art.ts.
//
// Four canvases: the bench (baked once per resize), the drop shadows, the cables and props, and the orange crossing
// dots (pulsed by a CSS animation, so nothing is redrawn while the tangle sits still). The two live layers are redrawn
// only while a node is held or something animates. A `?shot=` still is the real game at a scripted moment.
import { BANK_A, BANK_AXIS, type Crossing, type EdgeCtx, type Frame, LEVELS, type Lv, MOVE_PX, PHONE_A, PHONE_AXIS, type Pt, atEdge, clampNode, count, edgeContexts, frameOf, levelAfter, par, pathsOf, pick, roles, scramble, settle, type Role } from './model'
import { type Sel, drawCables, drawMoving, drawOvers, drawShadows } from './cable'
import { sound } from './sound'
import { BEAD_X, BUD_R, BUD_STEM, LINT, PHONE, BANK, type Spr, bakeBank, bakeBud, bakeKeys, bakeLint, bakePhone, bakeTag, drawBead, drawBench, drawBoot, drawHousing, drawPlug, drawSplitter, drawStem, put } from './art'

const Q = new URLSearchParams(location.search)
const SHOT = Q.get('shot')
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** timings (ms) from the moment the count reaches 0 with no pointer down (spec section 3). The pocket starts 1.2 s
 *  after the glide ends, so the straight cable stays in view (the lead, 2026-12-03: a 3.5 s cycle is fine). */
export const T = { wait: 400, glide: 500, rest: 1200, out: 400, beat: 600, in: 400, twang: 320 }
/** the bench slides off toward the bottom left, and the next tangle comes back from there */
const SLIDE: Pt = [-330, 470]
/** the glint that runs from the plug to the buds as the cable goes taut */
const GLINT_MS = 300

export interface Level {
  lv: Lv
  seed: number
  /** crossings at the start */
  x0: number
  par: number
  /** the n-th tangle this visit (0 first) */
  index: number
}

export interface GameHooks {
  onReady(): void
  onFirst?(): void
  /** a new tangle is on the bench */
  onLevel?(l: Level): void
  /** the count or the moves changed */
  onCount?(x: number, moves: number): void
  /** a press-and-release that moved a node 6 px or more: the count before and after */
  onMove?(before: number, after: number): void
  /** the count reached 0 with no pointer down */
  onSolved?(l: Level, moves: number, ms: number): void
  /** the glide to straight has ended (the bud bubble may show now) */
  onStraight?(): void
  /** the bench has gone into the pocket (the beat with line 3) */
  onPocket?(): void
  onPinned?(): void
  onBud?(): void
  onLint?(): void
  onEdge?(): void
}

export interface GameApi {
  snapshot(): HTMLCanvasElement | null
  level(): Level
  moves(): number
  /** screen px of the left earbud in the solved layout (the bud bubble) and of the lint */
  budAt(): readonly [number, number] | null
  lintAt(): readonly [number, number]
  /** while true, the pocket waits (a portal bubble is showing) */
  holdPocket(on: boolean): void
  /** the layout, for the DOM overlays */
  layout(): Layout
  dispose(): void
}

export interface Layout {
  W: number
  H: number
  k: number
  dpr: number
  /** scene px from the screen's left / top to the scene's x = 0 / y = 0 */
  ox: number
  oy: number
  RW: number
  RH: number
}

export function layoutFor(W: number, H: number): Layout {
  const dpr = Math.min(window.devicePixelRatio || 1, SHOT ? 8 : 2)
  if (SHOT === 'og') {
    // the og card (1200 x 630): the tangle's height fills the picture, right of the title card
    const k = H / 560
    return { W, H, k, dpr, ox: (W / k) * 0.7 - 205, oy: -180, RW: W / k, RH: H / k }
  }
  const k = Math.min(W / 390, H / 844, 1.6)
  const RW = W / k
  const RH = H / k
  return { W, H, k, dpr, ox: (RW - 390) / 2, oy: Math.max(0, (RH - 844) / 2), RW, RH }
}

type Phase = 'in' | 'play' | 'wait' | 'glide' | 'done' | 'out' | 'beat'

const easeIn = (u: number) => u * u
const easeOut = (u: number) => 1 - (1 - u) * (1 - u)
const clamp01 = (u: number) => Math.max(0, Math.min(1, u))

export interface StartOpts {
  lv: Lv
  seed: number
  /** the seed for the n-th tangle after the first */
  nextSeed: (index: number) => number
  layout?: (L: Layout) => void
}

export function startGame(host: HTMLElement, hooks: GameHooks, opts: StartOpts): GameApi {
  const mk = (alpha = true, cls = '') => {
    const c = document.createElement('canvas')
    c.style.position = 'fixed'
    c.style.left = '0'
    c.style.top = '0'
    if (cls) c.className = cls
    host.appendChild(c)
    return { c, g: c.getContext('2d', { alpha })! }
  }
  // Two layers (the lead's perf gate): the bench, baked once per resize, and everything that moves. While a node is
  // dragged only the area its curves cover is redrawn; at rest the picture is cached (pic) and the crossing glows'
  // pulse repaints only small squares round each crossing.
  const bench = mk(false)
  const live = mk()
  live.c.style.touchAction = 'none'
  const pic = (() => {
    const c = document.createElement('canvas')
    return { c, g: c.getContext('2d')! }
  })()
  /** pic holds the picture now on screen without the glows */
  let picOk = false
  let lastPulse = 0
  /** while dragging, pic holds everything this held node does not move (-1: pic is not that picture) */
  let dragFor = -1

  let L = layoutFor(innerWidth, innerHeight)
  let spr: { buds: Spr[]; phone: Spr; bank: Spr; keys: Spr; tag: Spr; lint: Spr }

  // ---------------------------------------------------------------- state
  let lv: Lv = opts.lv
  let ctx: EdgeCtx[] = []
  let role: Role[] = []
  /** the nodes as they are now (model px) */
  let n: [number, number][] = []
  let level: Level = { lv, seed: opts.seed, x0: 0, par: 0, index: 0 }
  let x = 0
  let moves = 0
  let phase: Phase = 'in'
  let phaseAt = performance.now()
  let held = -1
  let heldFrom: Pt = [0, 0]
  let grab: Pt = [0, 0]
  let countBefore = 0
  let pressAt = 0
  let pressX = 0
  let pressY = 0
  let moved = 0
  let pocketHeld = false
  let pocketFree = 0
  let edgeSent = false
  let wiggle: { i: number; at: number } | null = null
  let lint = { x: LINT.x, y: LINT.y, from: LINT.x, at: -1e9 }
  let first = true
  let now = performance.now()
  /** for stills: a fixed time into the glide (ms), else null */
  let shotGlide: number | null = null
  let frame: Frame | null = null
  let dirty = true
  let snap: HTMLCanvasElement | null = null
  let snapNext = false
  let raf = 0
  const frameMs: number[] = []

  function setLevel(l: Lv, seed: number, index: number) {
    lv = l
    const q = scramble(l, seed)
    ctx = edgeContexts(l)
    role = roles(l)
    n = q.n.map((p) => [p[0], p[1]])
    x = q.x
    moves = 0
    level = { lv: l, seed: q.seed, x0: q.x, par: par(l), index }
    frame = null
    dirty = true
    edgeSent = false
  }

  // ---------------------------------------------------------------- layout and baking
  function bake() {
    const S = L.dpr * L.k
    spr = {
      buds: [bakeBud(S, false, 3), bakeBud(S, true, 8)],
      phone: bakePhone(S),
      bank: bakeBank(S),
      keys: bakeKeys(S),
      tag: bakeTag(S),
      lint: bakeLint(S),
    }
  }
  const setT = (g: CanvasRenderingContext2D) => {
    const s = L.dpr * L.k
    g.setTransform(s, 0, 0, s, L.ox * s, L.oy * s)
  }
  function drawBenchLayer() {
    const g = bench.g
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#6F767D'
    g.fillRect(0, 0, bench.c.width, bench.c.height)
    setT(g)
    drawBench(g, -L.ox, L.RW - L.ox, L.RH - L.oy)
  }
  function resize() {
    L = layoutFor(innerWidth, innerHeight)
    for (const c of [bench.c, live.c, pic.c]) {
      c.width = Math.round(L.W * L.dpr)
      c.height = Math.round(L.H * L.dpr)
      c.style.width = `${L.W}px`
      c.style.height = `${L.H}px`
    }
    picOk = false
    bake()
    drawBenchLayer()
    dirty = true
    opts.layout?.(L)
    draw(true)
    wake()
  }

  // ---------------------------------------------------------------- the picture at a moment
  /** where every node is drawn now, how taut the cable is and how much it rings */
  /** Where every node is drawn now, how much the cable rings after the snap, and (reduced motion) how visible the
   *  bench's contents are: the solved cable fades in where the tangle fades out, and the pocket is a cross-fade. The
   *  cable is never pulled to straight segments: the solved layout's own smooth curve is the straight earphones. */
  function pose(): { p: readonly Pt[]; taut: number; ring: number; off: Pt; alpha: number } {
    const t = now
    let p: readonly Pt[] = n
    let ring = 0
    let alpha = 1
    let off: Pt = [0, 0]
    const solved = LEVELS[lv].n
    if (phase === 'glide' || shotGlide !== null) {
      const ms = shotGlide ?? t - phaseAt
      const u = clamp01(ms / T.glide)
      if (REDUCED) {
        p = u < 0.5 ? n : solved
        alpha = Math.abs(1 - 2 * u)
      } else {
        const e = settle(u)
        p = n.map((q, i) => [q[0] + (solved[i][0] - q[0]) * e, q[1] + (solved[i][1] - q[1]) * e] as const)
      }
      if (shotGlide !== null && shotGlide > T.glide) ring = Math.max(0, shotGlide - T.glide)
    } else if (phase === 'done') {
      p = solved
      ring = t - phaseAt
    } else if (phase === 'out') {
      p = solved
      const u = clamp01((t - phaseAt) / T.out)
      if (REDUCED) alpha = 1 - u
      else off = [SLIDE[0] * easeIn(u), SLIDE[1] * easeIn(u)]
    } else if (phase === 'beat') {
      if (REDUCED) alpha = 0
      else off = [SLIDE[0] * 2, SLIDE[1] * 2]
    } else if (phase === 'in') {
      const u = clamp01((t - phaseAt) / T.in)
      if (REDUCED) alpha = u
      else off = [SLIDE[0] * (1 - easeOut(u)), SLIDE[1] * (1 - easeOut(u))]
    }
    if (wiggle) {
      const w = t - wiggle.at
      if (w < 220) {
        const i = wiggle.i
        const dx = Math.sin(w / 18) * 2 * (1 - w / 220)
        p = p.map((q, j) => (j === i ? ([q[0] + dx, q[1]] as const) : q))
      }
    }
    if (off[0] || off[1]) p = p.map((q) => [q[0] + off[0], q[1] + off[1]] as const)
    return { p, taut: 0, ring: REDUCED ? 0 : ring, off, alpha }
  }

  type Pose = ReturnType<typeof pose>
  /** the frame for the pose: recomputed only when the geometry can have changed */
  function frameFor(P: Pose): Frame {
    const geomChanged = dirty || phase !== 'play' || held >= 0 || !!wiggle
    if (geomChanged || !frame) {
      frame = frameOf(lv, P.p, P.taut, frame ?? undefined)
      if (P.ring > 0 && P.ring < T.twang) twang(frame, P.ring)
    }
    dirty = false
    return frame
  }
  const glowsOn = () => phase === 'play' || phase === 'in' || phase === 'wait'
  /** the glows' pulse: 30% to 40% once a second (still at 35% for stills and reduced motion) */
  const pulseA = () => (REDUCED || SHOT ? 0.35 : 0.35 - 0.05 * Math.cos((now / 1000) * 2 * Math.PI))
  const clearAll = (g: CanvasRenderingContext2D) => {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, g.canvas.width, g.canvas.height)
  }
  const lintNow = (g: CanvasRenderingContext2D) => {
    // the lint stays on the bench
    const lu = clamp01((now - lint.at) / 380)
    const lx = lint.from + (lint.x - lint.from) * easeOut(lu)
    put(g, spr.lint, lx, lint.y, ((lx - LINT.x) / LINT.r) * 0.9)
  }
  /** the glows and, above them, the upper strand through each crossing */
  function glows(g: CanvasRenderingContext2D, f: Frame, a: number, cross: readonly Crossing[] = f.cross) {
    g.globalAlpha = a
    paintDots(g, cross)
    g.globalAlpha = 1
    drawOvers(g, lv, ctx, f, cross)
  }

  /** the scene's box (model px) that changes when node `h` moves: every edge whose curve depends on it, with room
   *  for shadows, gaps, the held halo and the ends drawn at its nodes */
  function moveBox(f: Frame, h: number): number[] | null {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    const add = (x: number, y: number, r: number) => {
      x0 = Math.min(x0, x - r)
      y0 = Math.min(y0, y - r)
      x1 = Math.max(x1, x + r)
      y1 = Math.max(y1, y + r)
    }
    let ring = false
    ctx.forEach((c, k) => {
      if (c.a !== h && c.b !== h && c.prev !== h && c.next !== h) return
      const p = f.polys[k]
      for (let i = 0; i < p.length; i += 2) add(p[i], p[i + 1], 26)
      for (const i of [c.a, c.b]) if (role[i] === 'plug' || role[i] === 'bud' || role[i] === 'split') add(p[i === c.a ? 0 : p.length - 2], p[i === c.a ? 1 : p.length - 1], 46)
      if (c.a >= 14) ring = true
    })
    // the tag and the keys turn with the ring
    if (ring) for (const i of [15, 16]) add(n[i][0], n[i][1], 75)
    return x0 < x1 ? [x0, y0, x1, y1] : null
  }

  /** everything on the live layer, in order (scene transform set) */
  function paint(g: CanvasRenderingContext2D, P: Pose, f: Frame, withLint: boolean, glowA: number) {
    if (phase !== 'beat') {
      drawShadows(g, lv, f)
      drawProps(g, P.p)
    }
    if (withLint) lintNow(g)
    if (phase !== 'beat') {
      drawCables(g, lv, P.p, ctx, f, { held, plug: true })
      if (P.ring > 0 && P.ring < GLINT_MS) glint(g, f, P.ring / GLINT_MS)
      drawEnds(g, P.p, f)
      if (held >= 0) heldHalo(g, P.p)
    }
    if (glowA > 0 && glowsOn()) glows(g, f, glowA)
  }

  /** a frame while something moves. Dragging: only the area the move touches, old and new; otherwise all of it. */
  function draw(full = false) {
    const g = live.g
    const before = !full && held >= 0 && frame && phase === 'play' && !wiggle ? moveBox(frame, held) : null
    const P = pose()
    const f = frameFor(P)
    picOk = false
    if (before) {
      const after = moveBox(f, held)
      const b = after ? [Math.min(before[0], after[0]), Math.min(before[1], after[1]), Math.max(before[2], after[2]), Math.max(before[3], after[3])] : before
      const s = L.dpr * L.k
      const dx0 = Math.max(0, Math.floor((b[0] + L.ox) * s))
      const dy0 = Math.max(0, Math.floor((b[1] + L.oy) * s))
      const dx1 = Math.min(g.canvas.width, Math.ceil((b[2] + L.ox) * s))
      const dy1 = Math.min(g.canvas.height, Math.ceil((b[3] + L.oy) * s))
      g.save()
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.beginPath()
      g.rect(dx0, dy0, dx1 - dx0, dy1 - dy0)
      g.clip()
      g.clearRect(dx0, dy0, dx1 - dx0, dy1 - dy0)
      // everything the held node does not move, drawn once when the drag starts
      const moving: Sel = (k) => {
        const c = ctx[k]
        return c.a === held || c.b === held || c.prev === held || c.next === held
      }
      const movingNodes = new Set<number>()
      let ringMoving = false
      ctx.forEach((c, k) => {
        if (!moving(k)) return
        movingNodes.add(c.a)
        movingNodes.add(c.b)
        if (c.a >= 14) ringMoving = true
      })
      if (dragFor !== held) {
        dragFor = held
        const still: Sel = (k) => !moving(k)
        clearAll(pic.g)
        setT(pic.g)
        drawShadows(pic.g, lv, f, still)
        drawProps(pic.g, P.p)
        lintNow(pic.g)
        drawCables(pic.g, lv, P.p, ctx, f, { held: -1, plug: true }, still)
        drawEnds(pic.g, P.p, f, (i) => !movingNodes.has(i), !ringMoving)
        glows(pic.g, f, 0.35, f.cross.filter((x) => still(x.i) && still(x.j)))
      }
      g.drawImage(pic.c, 0, 0)
      setT(g)
      drawShadows(g, lv, f, moving)
      drawMoving(g, lv, P.p, ctx, f, { held, plug: true }, moving)
      drawEnds(g, P.p, f, (i) => movingNodes.has(i), ringMoving)
      heldHalo(g, P.p)
      glows(g, f, 0.35, f.cross.filter((x) => moving(x.i) || moving(x.j)))
      g.restore()
      return
    }
    dragFor = -1
    clearAll(g)
    if (P.alpha < 1) {
      // reduced motion: the bench's contents fade (the lint stays)
      clearAll(pic.g)
      setT(pic.g)
      paint(pic.g, P, f, false, 0.35)
      setT(g)
      lintNow(g)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalAlpha = P.alpha
      g.drawImage(pic.c, 0, 0)
      g.globalAlpha = 1
      return
    }
    setT(g)
    paint(g, P, f, true, pulseA())
  }

  /** at rest: cache the picture without the glows, then the glows on top */
  function rest() {
    dragFor = -1
    const P = pose()
    const f = frameFor(P)
    clearAll(pic.g)
    setT(pic.g)
    paint(pic.g, P, f, true, 0)
    const g = live.g
    clearAll(g)
    g.drawImage(pic.c, 0, 0)
    setT(g)
    if (glowsOn()) glows(g, f, pulseA())
    picOk = true
    lastPulse = now
  }
  /** the pulse: only the squares round the crossings, from the cache */
  function pulse() {
    if (!frame || !frame.cross.length) return
    const g = live.g
    const s = L.dpr * L.k
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.beginPath()
    for (const c of frame.cross) {
      const x = Math.floor((c.x - 12 + L.ox) * s)
      const y = Math.floor((c.y - 12 + L.oy) * s)
      const w = Math.ceil(24 * s) + 1
      g.rect(x, y, w, w)
    }
    g.clip()
    g.clearRect(0, 0, g.canvas.width, g.canvas.height)
    g.drawImage(pic.c, 0, 0)
    setT(g)
    glows(g, frame, pulseA())
    g.restore()
    lastPulse = now
  }

  /** the ring round the held node */
  function heldHalo(cg: CanvasRenderingContext2D, p: readonly Pt[]) {
    const [hx, hy] = p[held]
    const gr = cg.createRadialGradient(hx, hy, 12, hx, hy, 22)
    gr.addColorStop(0, 'rgba(255,255,255,0)')
    gr.addColorStop(0.45, 'rgba(255,255,255,0.25)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    cg.fillStyle = gr
    cg.beginPath()
    cg.arc(hx, hy, 22, 0, Math.PI * 2)
    cg.fill()
    cg.strokeStyle = 'rgba(255,255,255,0.25)'
    cg.lineWidth = 1.5
    cg.beginPath()
    cg.arc(hx, hy, 18, 0, Math.PI * 2)
    cg.stroke()
  }

  /** the snap pulls the cable taut: a glint runs from the plug out along every path (to the buds), in 0.28 s */
  function glint(g: CanvasRenderingContext2D, f: Frame, u: number) {
    // each white path as one polyline; the branch [3, 7, 8, 9] starts where the stem ends
    const runs = pathsOf(lv)
      .filter((path) => path[0] < 10)
      .map((path) => {
        const pts: number[] = []
        for (let i = 0; i + 1 < path.length; i++) {
          const k = ctx.findIndex((c) => c.a === path[i] && c.b === path[i + 1])
          if (k >= 0) pts.push(...(pts.length ? f.polys[k].slice(2) : f.polys[k]))
        }
        let len = 0
        for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1])
        return { pts, len, lead: path[0] === 3 ? stemLen(f) : 0 }
      })
    const total = Math.max(...runs.map((r) => r.lead + r.len))
    g.save()
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (const { pts, len, lead } of runs) {
      const head = easeOut(u) * (total + 70) - lead
      const tail = head - 70
      if (head <= 0 || tail >= len) continue
      g.beginPath()
      g.moveTo(pts[0], pts[1])
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
      g.setLineDash([0, Math.max(0, tail), Math.min(head, len) - Math.max(0, tail), len + 100])
      // the cable is white already: the glint is a bright halo on the steel either side of it
      const a = 1 - u * 0.6
      g.strokeStyle = `rgba(255,252,240,${0.16 * a})`
      g.lineWidth = 18
      g.stroke()
      g.strokeStyle = `rgba(255,252,240,${0.32 * a})`
      g.lineWidth = 10
      g.stroke()
    }
    g.restore()
  }
  /** the length of the white cable from the plug to the splitter (0 on the audio cable) */
  function stemLen(f: Frame): number {
    if (lv === 1) return 0
    let s = 0
    for (let k = 0; k < ctx.length; k++) {
      const c = ctx[k]
      if (c.a < 3 && c.b <= 3) {
        const p = f.polys[k]
        for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
      }
    }
    return s
  }

  /** the twang after the snap: each edge rings sideways a little, dying away in 0.3 s */
  function twang(f: Frame, ms: number) {
    const amp = 2.6 * Math.exp(-ms / 95) * Math.sin((ms / 1000) * 2 * Math.PI * 21)
    f.polys.forEach((p, k) => {
      const m = p.length / 2
      if (m < 3) return
      const tx = p[p.length - 2] - p[0]
      const ty = p[p.length - 1] - p[1]
      const l = Math.hypot(tx, ty) || 1
      const s = amp * (k % 2 ? 1 : -0.8)
      for (let i = 1; i < m - 1; i++) {
        const w = Math.sin((Math.PI * i) / (m - 1)) * s
        p[i * 2] += (-ty / l) * w
        p[i * 2 + 1] += (tx / l) * w
      }
    })
  }

  function paintDots(g: CanvasRenderingContext2D, cross: readonly Crossing[]) {
    // a soft warm glow ring round each crossing (the lead's gate: not a game-UI dot), drawn at 30% to 40% (pulseA);
    // the upper strand is redrawn across it (drawOvers), so it glows under the crossing
    for (const c of cross) {
      const gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, 10)
      gr.addColorStop(0, 'rgba(240,138,36,0.35)')
      gr.addColorStop(0.45, 'rgba(240,138,36,1)')
      gr.addColorStop(0.65, 'rgba(240,138,36,0.85)')
      gr.addColorStop(1, 'rgba(240,138,36,0)')
      g.fillStyle = gr
      g.beginPath()
      g.arc(c.x, c.y, 10, 0, Math.PI * 2)
      g.fill()
    }
  }

  /** the phone and the power bank (under the cables) */
  function drawProps(g: CanvasRenderingContext2D, p: readonly Pt[]) {
    if (lv < 4) return
    const [px, py] = p[10]
    const c = [px - PHONE_AXIS[0] * (PHONE.h / 2), py - PHONE_AXIS[1] * (PHONE.h / 2)]
    put(g, spr.phone, c[0], c[1], PHONE_A)
    const [bx, by] = p[13]
    const d = [bx - BANK_AXIS[0] * (BANK.h / 2), by - BANK_AXIS[1] * (BANK.h / 2)]
    put(g, spr.bank, d[0], d[1], BANK_A)
  }

  /** the direction a cable leaves node i at its end (outward), from the curve */
  function endDir(f: Frame, i: number): Pt {
    for (let k = 0; k < ctx.length; k++) {
      const c = ctx[k]
      const p = f.polys[k]
      if (c.a === i) {
        const dx = p[0] - p[2], dy = p[1] - p[3]
        const l = Math.hypot(dx, dy) || 1
        return [dx / l, dy / l]
      }
      if (c.b === i) {
        const m = p.length
        const dx = p[m - 2] - p[m - 4], dy = p[m - 1] - p[m - 3]
        const l = Math.hypot(dx, dy) || 1
        return [dx / l, dy / l]
      }
    }
    return [0, 1]
  }

  /** the point s px along a polyline from its start */
  function at(p: number[], s: number): Pt {
    let acc = 0
    for (let i = 2; i < p.length; i += 2) {
      const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
      if (acc + l >= s) {
        const u = (s - acc) / (l || 1)
        return [p[i - 2] + (p[i] - p[i - 2]) * u, p[i - 1] + (p[i + 1] - p[i - 1]) * u]
      }
      acc += l
    }
    return [p[p.length - 2], p[p.length - 1]]
  }

  function along(g: CanvasRenderingContext2D, x0: number, y0: number, d: Pt, fn: (g: CanvasRenderingContext2D) => void) {
    g.save()
    g.translate(x0, y0)
    g.rotate(Math.atan2(d[1], d[0]))
    fn(g)
    g.restore()
  }

  /** plugs, splitter and bead, stems and buds, the charging cable's boots, the keys and the tag */
  function drawEnds(g: CanvasRenderingContext2D, p: readonly Pt[], f: Frame, want: (i: number) => boolean = () => true, ringOn = true) {
    let bud = 0
    for (let i = 0; i < p.length; i++) {
      const r = role[i]
      const [x0, y0] = p[i]
      if (!want(i)) {
        if (r === 'bud') bud++
        continue
      }
      if (r === 'plug') along(g, x0, y0, endDir(f, i), drawPlug)
      else if (r === 'split') {
        // along the stem coming in from node 2 (both branches leave in that direction)
        const k = ctx.findIndex((c) => c.b === 3 && c.a === 2)
        const q = f.polys[k]
        const m = q.length
        const dx = q[m - 2] - q[m - 4], dy = q[m - 1] - q[m - 3]
        const l = Math.hypot(dx, dy) || 1
        const d: Pt = [dx / l, dy / l]
        along(g, x0, y0, d, drawSplitter)
        // the bead is threaded on both branches, a little above the splitter
        const pts = ctx.flatMap((c, k) => (c.a === 3 ? [at(f.polys[k], BEAD_X)] : []))
        if (pts.length === 2) {
          const bx = (pts[0][0] + pts[1][0]) / 2
          const by = (pts[0][1] + pts[1][1]) / 2
          along(g, bx, by, [bx - x0, by - y0], drawBead)
        }
      } else if (r === 'bud') {
        const d = endDir(f, i)
        along(g, x0, y0, d, drawStem)
        along(g, x0, y0, d, (h) => drawHousing(h, BUD_STEM + BUD_R - 3.2))
        const cx = x0 + d[0] * (BUD_STEM + BUD_R - 1.5)
        const cy = y0 + d[1] * (BUD_STEM + BUD_R - 1.5)
        put(g, spr.buds[bud++ % 2], cx, cy, Math.atan2(d[1], d[0]))
      } else if (r === 'phone') along(g, x0, y0, PHONE_AXIS, drawBoot)
      else if (r === 'bank') along(g, x0, y0, BANK_AXIS, drawBoot)
    }
    if (lv === 5 && ringOn) {
      let cx = 0, cy = 0
      for (let i = 14; i < 18; i++) {
        cx += p[i][0] / 4
        cy += p[i][1] / 4
      }
      const out = (i: number): number => Math.atan2(p[i][1] - cy, p[i][0] - cx)
      // the tag hangs from node 15, the keys from node 16 (sprites start at the wire)
      along(g, p[15][0], p[15][1], [Math.cos(out(15)), Math.sin(out(15))], (h) => h.drawImage(spr.tag.c, -4, -spr.tag.h / 2, spr.tag.w, spr.tag.h))
      along(g, p[16][0], p[16][1], [Math.cos(out(16)), Math.sin(out(16))], (h) => h.drawImage(spr.keys.c, -6, -spr.keys.h / 2, spr.keys.w, spr.keys.h))
    }
  }

  // ---------------------------------------------------------------- the loop
  const busy = () => held >= 0 || phase !== 'play' || !!wiggle || now - lint.at < 400
  /** the glows pulse at rest (20 times a second is plenty for a 1 s pulse) */
  const pulsing = () => !REDUCED && phase === 'play' && !!frame && frame.cross.length > 0
  const tick = (t: number) => {
    raf = 0
    now = t
    const t0 = performance.now()
    step()
    if (busy()) draw()
    else if (!picOk || dirty) rest()
    else if (pulsing() && now - lastPulse >= 50) pulse()
    if (snapNext) {
      snapNext = false
      snap = crop()
    }
    frameMs.push(performance.now() - t0)
    if (frameMs.length > 600) frameMs.shift()
    if ((busy() || !picOk || pulsing()) && !SHOT) raf = requestAnimationFrame(tick)
  }
  const wake = () => {
    if (!raf && !SHOT) raf = requestAnimationFrame(tick)
  }

  function go(p: Phase) {
    if (p === 'out') sound.pocket()
    phase = p
    phaseAt = now
  }

  function step() {
    if (wiggle && now - wiggle.at > 220) wiggle = null
    const since = now - phaseAt
    switch (phase) {
      case 'in':
        if (since >= T.in) {
          go('play')
          dirty = true
          snapNext = true
        }
        break
      case 'wait':
        if (since >= T.wait) go('glide')
        break
      case 'glide':
        if (since >= T.glide) {
          // the nodes are where the solved layout has them
          n = LEVELS[lv].n.map((q) => [q[0], q[1]])
          go('done')
          sound.snap()
          hooks.onStraight?.()
        }
        break
      case 'done':
        if (pocketHeld) pocketFree = Math.max(pocketFree, now + 300)
        else if (now - phaseAt >= T.rest && now >= pocketFree) go('out')
        break
      case 'out':
        if (since >= T.out) {
          go('beat')
          hooks.onPocket?.()
        }
        break
      case 'beat':
        if (since >= T.beat) {
          const index = level.index + 1
          setLevel(levelAfter(lvIndex0 + index), opts.nextSeed(index), index)
          go('in')
          hooks.onLevel?.(level)
          hooks.onCount?.(x, moves)
        }
        break
    }
  }
  /** the level order: level `opts.lv` first, then on as from there */
  const lvIndex0 = opts.lv - 1

  // ---------------------------------------------------------------- input
  const toScene = (e: PointerEvent): Pt => [e.clientX / L.k - L.ox, e.clientY / L.k - L.oy]
  let pointer = -1
  const onDown = (e: PointerEvent) => {
    if (pointer !== -1) return
    now = performance.now()
    sound.unlock()
    const [px, py] = toScene(e)
    if (first) {
      first = false
      hooks.onFirst?.()
    }
    if (phase === 'done') {
      // a tap after the snap: the pocket now (unless a bubble is up: then the tap only dismisses it)
      if (!pocketHeld && now >= pocketFree) go('out')
      wake()
      return
    }
    if (phase !== 'play') return
    pointer = e.pointerId
    live.c.setPointerCapture?.(e.pointerId)
    pressAt = now
    pressX = px
    pressY = py
    moved = 0
    const i = pick(n, px, py)
    if (i < 0) {
      if (Math.hypot(px - lint.x, py - lint.y) < LINT.r + 10) {
        lint = { x: lint.x - 20 > 300 ? lint.x - 20 : lint.x + 20, y: lint.y, from: lint.x, at: now }
        hooks.onLint?.()
        wake()
      }
      return
    }
    if (LEVELS[lv].pin.includes(i)) {
      wiggle = { i, at: now }
      hooks.onPinned?.()
      wake()
      return
    }
    held = i
    heldFrom = [n[i][0], n[i][1]]
    grab = [n[i][0] - px, n[i][1] - py]
    countBefore = x
    cleared = 0
    appeared = 0
    sound.pick()
    wake()
  }
  /** plucks in this drag (each further clear a semitone higher) */
  let cleared = 0
  let appeared = 0
  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointer || held < 0) return
    now = performance.now()
    const [px, py] = toScene(e)
    moved = Math.max(moved, Math.hypot(px - pressX, py - pressY))
    const [cx, cy] = clampNode(px + grab[0], py + grab[1])
    n[held] = [cx, cy]
    if (!edgeSent && atEdge(cx, cy)) {
      edgeSent = true
      hooks.onEdge?.()
    }
    const nx = count(lv, n)
    if (nx !== x) {
      if (nx < x) sound.clear(cleared++)
      else sound.appear(appeared++)
      x = nx
      hooks.onCount?.(x, moves)
    }
    wake()
  }
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return
    pointer = -1
    now = performance.now()
    const i = held
    held = -1
    if (i < 0) return
    const d = Math.hypot(n[i][0] - heldFrom[0], n[i][1] - heldFrom[1])
    if (d >= MOVE_PX) {
      moves++
      hooks.onMove?.(countBefore, x)
      hooks.onCount?.(x, moves)
    } else {
      // not a move: put it back exactly, and the count with it (a crossing may have flipped inside those 6 px)
      n[i] = [heldFrom[0], heldFrom[1]]
      x = count(lv, n)
      hooks.onCount?.(x, moves)
      if (role[i] === 'bud' && now - pressAt < 350) {
        sound.leak()
        hooks.onBud?.()
      }
    }
    if (x === 0) solve()
    dirty = true
    wake()
  }
  function solve() {
    pocketFree = 0
    go('wait')
    hooks.onSolved?.(level, moves, Math.round(now - levelShownAt))
  }
  let levelShownAt = performance.now()

  live.c.addEventListener('pointerdown', onDown)
  live.c.addEventListener('pointermove', onMove)
  live.c.addEventListener('pointerup', onUp)
  live.c.addEventListener('pointercancel', onUp)
  const onResize = () => resize()
  addEventListener('resize', onResize)

  // ---------------------------------------------------------------- the card's picture
  /** the tangle as it appeared: the play area from both live layers and the bench */
  /** The card's picture: the tangle as it is now, drawn again on a landscape stretch of bench (the card's window is
   *  landscape and cover-fits, so a crop of the portrait screen would cut the tangle off). Its own layers, so the
   *  shadow bands at the crossings darken only cable, as on screen. */
  function crop(): HTMLCanvasElement {
    const p = n
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const [px, py] of p) {
      x0 = Math.min(x0, px)
      x1 = Math.max(x1, px)
      y0 = Math.min(y0, py)
      y1 = Math.max(y1, py)
    }
    if (lv >= 4) {
      y1 = Math.max(y1, p[13][1] + BANK.h)
      x0 = Math.min(x0, 20)
    }
    const pad = 34
    const h = y1 - y0 + pad * 2
    // the slip's picture window is about 2.2 : 1: at 1.9 the cover fit trims a few px of the tangle top and bottom,
    // and the tangle fills the window's height
    const w = Math.max(x1 - x0 + pad * 2, h * 1.9)
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    const s = 2
    const mk2 = () => {
      const c = document.createElement('canvas')
      c.width = Math.round(w * s)
      c.height = Math.round(h * s)
      const g = c.getContext('2d')!
      g.setTransform(s, 0, 0, s, (w / 2 - cx) * s, (h / 2 - cy) * s)
      return { c, g }
    }
    const out = mk2()
    const cab = mk2()
    const f = frameOf(lv, p)
    drawBench(out.g, cx - w / 2, cx + w / 2, Math.max(844, cy + h / 2))
    drawShadows(out.g, lv, f)
    drawProps(cab.g, p)
    drawCables(cab.g, lv, p, ctx, f, { held: -1, plug: true })
    drawEnds(cab.g, p, f)
    out.g.setTransform(1, 0, 0, 1, 0, 0)
    out.g.drawImage(cab.c, 0, 0)
    out.g.setTransform(s, 0, 0, s, (w / 2 - cx) * s, (h / 2 - cy) * s)
    out.g.globalAlpha = 0.75
    paintDots(out.g, f.cross)
    out.g.globalAlpha = 1
    drawOvers(out.g, lv, ctx, f)
    return out.c
  }

  // ---------------------------------------------------------------- stills
  function runShot() {
    now = performance.now()
    phase = 'play'
    const tq = Q.get('t')
    switch (SHOT) {
      case 'held': {
        // a node lifted mid-drag: node 4 of level 3's seed 7 (the right ear branch), on its way left
        const i = Number(Q.get('node') ?? 4)
        held = i
        n[i] = clampNode(n[i][0] - 25, n[i][1] - 95)
        x = count(lv, n)
        moves = 3
        break
      }
      case 'solved':
        // mid-snap: ?t= ms into the glide (past 500, the twang); default just past the overshoot
        phase = 'glide'
        shotGlide = tq !== null ? Number(tq) : 330
        x = 0
        moves = 7
        break
      case 'straight':
        phase = 'done'
        n = LEVELS[lv].n.map((q) => [q[0], q[1]])
        phaseAt = now - T.twang
        x = 0
        moves = 7
        break
      case 'pocket':
        phase = 'beat'
        x = 0
        moves = 7
        break
      case 'slide':
        phase = 'out'
        phaseAt = now - Number(tq ?? 200)
        n = LEVELS[lv].n.map((q) => [q[0], q[1]])
        break
    }
    dirty = true
    draw(true)
    if (phase === 'beat') hooks.onPocket?.()
  }

  setLevel(opts.lv, opts.seed, 0)
  resize()
  if (SHOT) runShot()
  else {
    phaseAt = performance.now()
    wake()
  }
  levelShownAt = performance.now()
  hooks.onLevel?.(level)
  hooks.onCount?.(x, moves)

  // hooks for the perf script and the stills (no user data)
  ;(window as unknown as { __knot: unknown }).__knot = {
    frameMs,
    down: (px: number, py: number) => onDown({ pointerId: 1, clientX: (px + L.ox) * L.k, clientY: (py + L.oy) * L.k } as PointerEvent),
    move: (px: number, py: number) => onMove({ pointerId: 1, clientX: (px + L.ox) * L.k, clientY: (py + L.oy) * L.k } as PointerEvent),
    up: () => onUp({ pointerId: 1 } as PointerEvent),
    nodes: () => n.map((q) => [q[0], q[1]]),
    solved: () => LEVELS[lv].n,
    count: () => x,
    phase: () => phase,
    /** the crossings as drawn (and counted) */
    dots: () => frame?.cross.map((c) => [Math.round(c.x), Math.round(c.y)]) ?? [],
  }
  hooks.onReady()

  return {
    snapshot: () => snap ?? crop(),
    level: () => level,
    moves: () => moves,
    /** the left earbud of the solved cable while it lies there (null once it goes for the pocket) */
    budAt: () => {
      if (phase !== 'done' && phase !== 'glide') return null
      const b = LEVELS[lv].n[6] ?? LEVELS[lv].n[5]
      return [(b[0] + L.ox) * L.k, (b[1] - 20 + L.oy) * L.k] as const
    },
    lintAt: () => [(lint.x + L.ox) * L.k, (lint.y + L.oy) * L.k] as const,
    holdPocket(on: boolean) {
      pocketHeld = on
      if (!on) pocketFree = Math.max(pocketFree, performance.now() + 300)
      wake()
    },
    layout: () => L,
    dispose() {
      cancelAnimationFrame(raf)
      removeEventListener('resize', onResize)
      live.c.removeEventListener('pointerdown', onDown)
      live.c.removeEventListener('pointermove', onMove)
      live.c.removeEventListener('pointerup', onUp)
      live.c.removeEventListener('pointercancel', onUp)
      host.replaceChildren()
    },
  }
}

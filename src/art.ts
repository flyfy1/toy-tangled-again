// Tangled Again's drawings (spec new-3 section 4), all Canvas 2D in scene px (390 x 844), no ctx.filter.
// The bench is baked once per resize; the earbuds, the phone, the power bank and the keys are baked sprites; the
// cable itself is stroked live in game.ts (cable.ts holds its geometry and its strokes).
import { rng } from './model'

export type G = CanvasRenderingContext2D
export interface Spr {
  c: HTMLCanvasElement
  /** size in scene px */
  w: number
  h: number
}

/** a sprite canvas of w x h scene px at S device px per scene px, origin at its centre */
export function sprite(w: number, h: number, S: number, draw: (g: G) => void): Spr {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w * S))
  c.height = Math.max(1, Math.ceil(h * S))
  const g = c.getContext('2d')!
  g.setTransform(S, 0, 0, S, (w * S) / 2, (h * S) / 2)
  draw(g)
  return { c, w, h }
}
export const put = (g: G, s: Spr, x: number, y: number, a = 0) => {
  if (!a) return g.drawImage(s.c, x - s.w / 2, y - s.h / 2, s.w, s.h)
  g.save()
  g.translate(x, y)
  g.rotate(a)
  g.drawImage(s.c, -s.w / 2, -s.h / 2, s.w, s.h)
  g.restore()
}

export function rrect(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}

// ---------------------------------------------------------------- the bench

export const STEEL = '#8C939A'
/** where the seat meets the backrest, and the drain holes just in front of it */
export const BACK_Y = 132
export const HOLES_Y = 150
/** the seat's front lip */
export const LIP_Y = 808

/** brushed stainless steel from x0 to x1 (scene px; wider than 390 on a desktop), 0 to H */
export function drawBench(g: G, x0: number, x1: number, H: number) {
  const r = rng(424242)
  const w = x1 - x0
  g.fillStyle = STEEL
  g.fillRect(x0, 0, w, H)
  // the backrest's front face, seen from above: a darker band, then the crease
  const back = g.createLinearGradient(0, 0, 0, BACK_Y)
  back.addColorStop(0, '#6F767D')
  back.addColorStop(0.75, '#7C838A')
  back.addColorStop(1, '#868D94')
  g.fillStyle = back
  g.fillRect(x0, 0, w, BACK_Y)
  // a broad soft band of the carriage light across the upper third of the seat
  const band = g.createLinearGradient(0, BACK_Y, 0, 560)
  band.addColorStop(0, 'rgba(255,255,255,0)')
  band.addColorStop(0.22, 'rgba(255,255,255,0.10)')
  band.addColorStop(0.42, 'rgba(255,255,255,0.17)')
  band.addColorStop(0.62, 'rgba(255,255,255,0.08)')
  band.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = band
  g.fillRect(x0, BACK_Y, w, 560 - BACK_Y)
  // the lower seat falls off a little toward the lip
  const low = g.createLinearGradient(0, 560, 0, LIP_Y)
  low.addColorStop(0, 'rgba(30,34,40,0)')
  low.addColorStop(1, 'rgba(30,34,40,0.10)')
  g.fillStyle = low
  g.fillRect(x0, 560, w, LIP_Y - 560)
  // fine horizontal brush lines, low contrast: long light and dark hairlines, a few longer streaks
  g.lineCap = 'butt'
  const lines = Math.round(((H * w) / 390) * 1.5)
  for (let i = 0; i < lines; i++) {
    const y = r() * H
    const len = 40 + r() * 260
    const x = x0 - 40 + r() * (w + 80)
    const light = r() < 0.5
    g.strokeStyle = light ? `rgba(255,255,255,${0.025 + r() * 0.05})` : `rgba(20,24,30,${0.03 + r() * 0.05})`
    g.lineWidth = 0.35 + r() * 0.5
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + len, y + (r() - 0.5) * 0.6)
    g.stroke()
  }
  // the crease where the seat meets the backrest: a dark line with a light lip below it
  g.fillStyle = 'rgba(25,28,33,0.45)'
  g.fillRect(x0, BACK_Y - 2, w, 2.5)
  const cr = g.createLinearGradient(0, BACK_Y, 0, BACK_Y + 8)
  cr.addColorStop(0, 'rgba(255,255,255,0.22)')
  cr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = cr
  g.fillRect(x0, BACK_Y + 0.5, w, 8)
  // a row of small drain holes along the back edge
  const step = 17
  for (let x = Math.floor(x0 / step) * step + 9; x < x1; x += step) {
    const y = HOLES_Y
    // the light catches the far (lower) rim; the near (upper) rim is in shadow
    g.fillStyle = 'rgba(255,255,255,0.35)'
    g.beginPath()
    g.ellipse(x, y + 0.9, 3.4, 3.1, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#2A2E33'
    g.beginPath()
    g.ellipse(x, y, 3.1, 2.8, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(0,0,0,0.55)'
    g.beginPath()
    g.ellipse(x, y - 0.8, 2.6, 1.6, 0, 0, Math.PI * 2)
    g.fill()
  }
  // two scratches: a hairline cut, light on its lower side, dark on its upper
  for (const s of [
    [52, 452, 148, 436, 0.05],
    [236, 664, 304, 704, -0.04],
  ]) {
    const [ax, ay, bx, by, bend] = s
    const mx = (ax + bx) / 2 - (by - ay) * bend
    const my = (ay + by) / 2 + (bx - ax) * bend
    g.lineCap = 'round'
    g.strokeStyle = 'rgba(30,34,40,0.32)'
    g.lineWidth = 0.7
    g.beginPath()
    g.moveTo(ax, ay - 0.5)
    g.quadraticCurveTo(mx, my - 0.5, bx, by - 0.5)
    g.stroke()
    g.strokeStyle = 'rgba(255,255,255,0.55)'
    g.lineWidth = 0.6
    g.beginPath()
    g.moveTo(ax + 3, ay + 0.3)
    g.quadraticCurveTo(mx, my + 0.3, bx - 2, by + 0.3)
    g.stroke()
  }
  // the seat's front lip: the flat ends in a bright rolled edge, then turns down into shadow
  const lip = g.createLinearGradient(0, LIP_Y - 10, 0, H)
  lip.addColorStop(0, 'rgba(255,255,255,0)')
  lip.addColorStop(0.18, 'rgba(255,255,255,0.32)')
  lip.addColorStop(0.27, 'rgba(255,255,255,0.55)')
  lip.addColorStop(0.36, 'rgba(255,255,255,0.08)')
  lip.addColorStop(0.62, 'rgba(20,24,30,0.32)')
  lip.addColorStop(1, 'rgba(12,14,18,0.78)')
  g.fillStyle = lip
  g.fillRect(x0, LIP_Y - 10, w, H - LIP_Y + 10)
}

// ---------------------------------------------------------------- earbuds

export const BUD_R = 11
export const BUD_STEM = 12

/** an old round earbud in a grey foam cover, seen from above: stippled, matt, a ragged edge; `torn` shows a little
 *  of the black grille through a tear */
export function bakeBud(S: number, torn: boolean, seed: number): Spr {
  const R = BUD_R
  return sprite(R * 2 + 12, R * 2 + 12, S, (g) => {
    const r = rng(seed)
    // the outline: a circle with a ragged, fibrous edge
    const N = 64
    const rad: number[] = []
    for (let i = 0; i < N; i++) rad.push(R - 0.2 + (r() - 0.5) * 1.1 + (r() < 0.12 ? -0.7 : 0))
    const outline = (dx: number, dy: number, grow: number) => {
      g.beginPath()
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2
        const q = rad[i % N] + grow
        const x = dx + Math.cos(a) * q
        const y = dy + Math.sin(a) * q
        if (i) g.lineTo(x, y)
        else g.moveTo(x, y)
      }
      g.closePath()
    }
    // contact shadow, down and right
    outline(2.2, 2.6, 0.6)
    g.fillStyle = 'rgba(0,0,0,0.20)'
    g.fill()
    outline(1.2, 1.4, 0.2)
    g.fillStyle = 'rgba(0,0,0,0.28)'
    g.fill()
    // the foam body: a soft dome, lit from above
    outline(0, 0, 0)
    const body = g.createRadialGradient(-3.5, -4, 1, 0, 0, R + 1)
    body.addColorStop(0, '#787B81')
    body.addColorStop(0.55, '#5E6167')
    body.addColorStop(1, '#45484D')
    g.fillStyle = body
    g.fill()
    g.save()
    outline(0, 0, 0)
    g.clip()
    // stipple: the open cells of the foam, darker pits and lighter tips
    for (let i = 0; i < 520; i++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * R
      const x = Math.cos(a) * d
      const y = Math.sin(a) * d
      const dark = r() < 0.55
      const lit = 0.5 - (x + y) / (4 * R)
      g.fillStyle = dark ? `rgba(28,30,34,${0.25 + r() * 0.35})` : `rgba(185,188,194,${(0.12 + r() * 0.3) * (0.5 + lit)})`
      const s = 0.35 + r() * 0.55
      g.fillRect(x - s / 2, y - s / 2, s, s)
    }
    // the cover is pulled over the housing: a faint seam ring where the foam folds round the edge
    g.strokeStyle = 'rgba(30,32,36,0.28)'
    g.lineWidth = 1.1
    g.beginPath()
    g.arc(0, 0, R - 2.3, 0, Math.PI * 2)
    g.stroke()
    if (torn) {
      // a small tear, up and left of centre: ragged lips, the black grille with its mesh under it
      g.save()
      g.translate(-3.2, -2.4)
      g.rotate(-0.5)
      g.beginPath()
      const T = 16
      for (let i = 0; i <= T; i++) {
        const a = (i / T) * Math.PI * 2
        const q = 1 + (r() - 0.5) * 0.5
        const x = Math.cos(a) * 3.4 * q
        const y = Math.sin(a) * 1.9 * q
        if (i) g.lineTo(x, y)
        else g.moveTo(x, y)
      }
      g.closePath()
      g.fillStyle = '#121315'
      g.fill()
      g.save()
      g.clip()
      g.strokeStyle = 'rgba(120,124,130,0.55)'
      g.lineWidth = 0.28
      for (let k = -5; k <= 5; k += 0.9) {
        g.beginPath()
        g.moveTo(k, -3)
        g.lineTo(k + 0.4, 3)
        g.stroke()
        g.beginPath()
        g.moveTo(-4, k * 0.6)
        g.lineTo(4, k * 0.6 + 0.3)
        g.stroke()
      }
      g.restore()
      // the torn foam lips: a lighter rim on the lower side
      g.strokeStyle = 'rgba(150,153,158,0.7)'
      g.lineWidth = 0.6
      g.beginPath()
      g.ellipse(0, 0.4, 3.5, 2.0, 0, 0.1, Math.PI - 0.1)
      g.stroke()
      g.restore()
    }
    g.restore()
    // stray fibres standing off the ragged edge
    g.strokeStyle = 'rgba(95,98,104,0.7)'
    g.lineWidth = 0.35
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2
      const q = R - 0.6
      g.beginPath()
      g.moveTo(Math.cos(a) * q, Math.sin(a) * q)
      g.lineTo(Math.cos(a + (r() - 0.5) * 0.3) * (q + 0.8 + r() * 1.2), Math.sin(a + (r() - 0.5) * 0.3) * (q + 0.8 + r() * 1.2))
      g.stroke()
    }
  })
}

/** the short straight plastic stem from the cable end to the bud: drawn along +x from 0 to BUD_STEM + 2 */
export function drawStem(g: G) {
  const L = BUD_STEM + 3
  g.fillStyle = 'rgba(0,0,0,0.25)'
  rrect(g, 1.5, -3 + 2, L, 6, 2)
  g.fill()
  const gr = g.createLinearGradient(0, -3, 0, 3)
  gr.addColorStop(0, '#FBFAF6')
  gr.addColorStop(0.35, '#F0EEE7')
  gr.addColorStop(1, '#BDB9AF')
  g.fillStyle = gr
  rrect(g, -1, -3, L + 1, 6, 2)
  g.fill()
  // a moulding line where the stem meets the housing
  g.fillStyle = 'rgba(120,116,108,0.5)'
  g.fillRect(L - 3.2, -3, 0.6, 6)
}

/** the earbud's white plastic housing, a little wider than the foam on the stem side (along +x, centred at cx) */
export function drawHousing(g: G, cx: number) {
  g.fillStyle = 'rgba(0,0,0,0.22)'
  g.beginPath()
  g.ellipse(cx + 1.2, 1.8, BUD_R + 0.6, BUD_R + 1.4, 0, 0, Math.PI * 2)
  g.fill()
  const gr = g.createLinearGradient(0, -BUD_R, 0, BUD_R)
  gr.addColorStop(0, '#FBFAF6')
  gr.addColorStop(0.45, '#E9E6DE')
  gr.addColorStop(1, '#AFAA9F')
  g.fillStyle = gr
  g.beginPath()
  g.ellipse(cx, 0, BUD_R + 0.4, BUD_R + 1.2, 0, 0, Math.PI * 2)
  g.fill()
}

// ---------------------------------------------------------------- the plug

/** a 3.5 mm jack along +x from 0: a ribbed white strain relief 14 px, a moulded body, a gold tip in three bands */
export function drawPlug(g: G) {
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.26)'
  g.beginPath()
  g.moveTo(2, -2.5 + 3)
  g.lineTo(16, -3.6 + 3)
  g.lineTo(30, -4.6 + 3)
  g.lineTo(46, -2.2 + 3)
  g.lineTo(46, 2.2 + 3)
  g.lineTo(30, 4.6 + 3)
  g.lineTo(16, 3.6 + 3)
  g.lineTo(2, 2.5 + 3)
  g.closePath()
  g.fill()
  const white = (h: number) => {
    const gr = g.createLinearGradient(0, -h, 0, h)
    gr.addColorStop(0, '#FDFCF8')
    gr.addColorStop(0.3, '#F2F0E9')
    gr.addColorStop(0.75, '#D6D2C8')
    gr.addColorStop(1, '#B4B0A6')
    return gr
  }
  // strain relief: tapers from the cable (2.5) to the body (3.6), with ribs
  g.fillStyle = white(3.6)
  g.beginPath()
  g.moveTo(0, -2.5)
  g.lineTo(14, -3.6)
  g.lineTo(14, 3.6)
  g.lineTo(0, 2.5)
  g.closePath()
  g.fill()
  for (let x = 1.6; x < 14; x += 1.9) {
    const h = 2.5 + (x / 14) * 1.1
    g.fillStyle = 'rgba(110,106,98,0.42)'
    g.fillRect(x, -h, 0.7, h * 2)
    g.fillStyle = 'rgba(255,255,255,0.55)'
    g.fillRect(x + 0.7, -h, 0.4, h * 2)
  }
  // the moulded body
  g.fillStyle = white(4.6)
  rrect(g, 13.5, -4.6, 15, 9.2, 2.2)
  g.fill()
  g.fillStyle = 'rgba(255,255,255,0.6)'
  g.fillRect(15, -3.4, 12, 0.9)
  // the metal: sleeve, ring, tip (gold), with two black insulator bands
  const gold = (h: number) => {
    const gr = g.createLinearGradient(0, -h, 0, h)
    gr.addColorStop(0, '#8A6A2A')
    gr.addColorStop(0.25, '#F3D98C')
    gr.addColorStop(0.45, '#D9B45A')
    gr.addColorStop(1, '#7A5A20')
    return gr
  }
  g.fillStyle = '#2A2A2A'
  g.fillRect(28.5, -2.4, 1.2, 4.8)
  g.fillStyle = gold(2.0)
  g.fillRect(29.5, -2.0, 6.5, 4.0)
  g.fillStyle = '#1E1E1E'
  g.fillRect(36, -1.9, 1.1, 3.8)
  g.fillStyle = gold(1.9)
  g.fillRect(37.1, -1.9, 3.6, 3.8)
  g.fillStyle = '#1E1E1E'
  g.fillRect(40.7, -1.8, 1.1, 3.6)
  g.fillStyle = gold(1.8)
  g.beginPath()
  g.moveTo(41.8, -1.8)
  g.lineTo(43.6, -1.8)
  g.quadraticCurveTo(45.8, -1.2, 45.9, 0)
  g.quadraticCurveTo(45.8, 1.2, 43.6, 1.8)
  g.lineTo(41.8, 1.8)
  g.closePath()
  g.fill()
}

// ---------------------------------------------------------------- the splitter

/** a small white lozenge along +x (toward the buds) centred at 0, with the sliding bead above it at x = BEAD_X */
export const BEAD_X = 15
export function drawSplitter(g: G) {
  g.fillStyle = 'rgba(0,0,0,0.26)'
  g.beginPath()
  g.ellipse(2, 2.6, 9.5, 4.8, 0, 0, Math.PI * 2)
  g.fill()
  const gr = g.createLinearGradient(0, -4.6, 0, 4.6)
  gr.addColorStop(0, '#FEFDF9')
  gr.addColorStop(0.35, '#F1EFE8')
  gr.addColorStop(1, '#BCB8AE')
  g.fillStyle = gr
  g.beginPath()
  g.moveTo(-9, 0)
  g.quadraticCurveTo(-4, -4.6, 0, -4.6)
  g.quadraticCurveTo(5, -4.6, 9, 0)
  g.quadraticCurveTo(5, 4.6, 0, 4.6)
  g.quadraticCurveTo(-4, 4.6, -9, 0)
  g.closePath()
  g.fill()
  g.strokeStyle = 'rgba(255,255,255,0.75)'
  g.lineWidth = 0.8
  g.beginPath()
  g.moveTo(-5, -2.6)
  g.quadraticCurveTo(0, -3.9, 5, -2.6)
  g.stroke()
}
export function drawBead(g: G) {
  g.fillStyle = 'rgba(0,0,0,0.25)'
  g.beginPath()
  g.arc(1.4, 1.8, 3.6, 0, Math.PI * 2)
  g.fill()
  const gr = g.createRadialGradient(-1.2, -1.3, 0.3, 0, 0, 3.6)
  gr.addColorStop(0, '#FFFFFF')
  gr.addColorStop(0.5, '#EDEBE4')
  gr.addColorStop(1, '#ADA99F')
  g.fillStyle = gr
  g.beginPath()
  g.arc(0, 0, 3.4, 0, Math.PI * 2)
  g.fill()
}

// ---------------------------------------------------------------- the phone and the power bank (level 4)

/** a phone face down? No: face up, screen off, seen from above. Its charging port is at (0, 0) and the phone lies
 *  along -y (the port at the bottom end). No logo, no maker's shape: a plain dark slab. */
export const PHONE = { w: 66, h: 134 }
export function bakePhone(S: number): Spr {
  const { w, h } = PHONE
  // sprite centred on the phone's centre; the port is at (0, h/2)
  return sprite(w + 14, h + 14, S, (g) => {
    g.fillStyle = 'rgba(0,0,0,0.22)'
    rrect(g, -w / 2 + 3, -h / 2 + 4, w, h, 11)
    g.fill()
    g.fillStyle = 'rgba(0,0,0,0.18)'
    rrect(g, -w / 2 + 1.5, -h / 2 + 2, w, h, 11)
    g.fill()
    // the frame
    const fr = g.createLinearGradient(-w / 2, 0, w / 2, 0)
    fr.addColorStop(0, '#5B5F66')
    fr.addColorStop(0.5, '#3A3D42')
    fr.addColorStop(1, '#2A2C30')
    g.fillStyle = fr
    rrect(g, -w / 2, -h / 2, w, h, 11)
    g.fill()
    // the glass, screen off: near black, a soft diagonal sheen of the carriage light
    g.fillStyle = '#121418'
    rrect(g, -w / 2 + 2.2, -h / 2 + 2.2, w - 4.4, h - 4.4, 9)
    g.fill()
    g.save()
    rrect(g, -w / 2 + 2.2, -h / 2 + 2.2, w - 4.4, h - 4.4, 9)
    g.clip()
    const sh = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2)
    sh.addColorStop(0, 'rgba(255,255,255,0.0)')
    sh.addColorStop(0.32, 'rgba(255,255,255,0.0)')
    sh.addColorStop(0.42, 'rgba(255,255,255,0.10)')
    sh.addColorStop(0.55, 'rgba(255,255,255,0.03)')
    sh.addColorStop(1, 'rgba(255,255,255,0.0)')
    g.fillStyle = sh
    g.fillRect(-w, -h, w * 2, h * 2)
    // a smear on the glass
    g.strokeStyle = 'rgba(255,255,255,0.035)'
    g.lineWidth = 7
    g.lineCap = 'round'
    g.beginPath()
    g.arc(-6, 18, 22, -2.2, -0.6)
    g.stroke()
    g.restore()
    // the front camera: a small dot near the top end
    g.fillStyle = '#05060a'
    g.beginPath()
    g.arc(0, -h / 2 + 8, 2.2, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(90,110,140,0.5)'
    g.beginPath()
    g.arc(-0.6, -h / 2 + 7.4, 0.7, 0, Math.PI * 2)
    g.fill()
    // side buttons
    g.fillStyle = '#4A4D53'
    g.fillRect(w / 2 - 0.5, -h / 2 + 30, 1.6, 16)
    g.fillRect(-w / 2 - 1.1, -h / 2 + 26, 1.6, 10)
    g.fillRect(-w / 2 - 1.1, -h / 2 + 40, 1.6, 10)
    // the port in the bottom edge
    g.fillStyle = '#0A0B0D'
    rrect(g, -4.5, h / 2 - 1.6, 9, 1.8, 0.9)
    g.fill()
  })
}

/** a plain white power bank, its port at (0, 0) and the bank along +y; four small indicator dots, one lit */
export const BANK = { w: 64, h: 104 }
export function bakeBank(S: number): Spr {
  const { w, h } = BANK
  return sprite(w + 14, h + 14, S, (g) => {
    g.fillStyle = 'rgba(0,0,0,0.20)'
    rrect(g, -w / 2 + 3, -h / 2 + 4, w, h, 9)
    g.fill()
    g.fillStyle = 'rgba(0,0,0,0.16)'
    rrect(g, -w / 2 + 1.2, -h / 2 + 1.8, w, h, 9)
    g.fill()
    const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0)
    gr.addColorStop(0, '#FFFFFF')
    gr.addColorStop(0.55, '#F1F0EC')
    gr.addColorStop(1, '#CFCDC6')
    g.fillStyle = gr
    rrect(g, -w / 2, -h / 2, w, h, 9)
    g.fill()
    // a soft top-face gradient and a rim light
    const top = g.createLinearGradient(0, -h / 2, 0, h / 2)
    top.addColorStop(0, 'rgba(255,255,255,0.4)')
    top.addColorStop(1, 'rgba(160,156,148,0.18)')
    g.fillStyle = top
    rrect(g, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 7)
    g.fill()
    // the four indicator dots near the port end, the first one lit
    for (let i = 0; i < 4; i++) {
      const x = -9 + i * 6
      const y = -h / 2 + 13
      g.fillStyle = i === 0 ? '#7FE0B8' : '#C9C7C0'
      g.beginPath()
      g.arc(x, y, 1.5, 0, Math.PI * 2)
      g.fill()
      if (i === 0) {
        const gl = g.createRadialGradient(x, y, 0, x, y, 5)
        gl.addColorStop(0, 'rgba(127,224,184,0.45)')
        gl.addColorStop(1, 'rgba(127,224,184,0)')
        g.fillStyle = gl
        g.beginPath()
        g.arc(x, y, 5, 0, Math.PI * 2)
        g.fill()
      } else {
        g.fillStyle = 'rgba(255,255,255,0.7)'
        g.beginPath()
        g.arc(x - 0.4, y - 0.5, 0.5, 0, Math.PI * 2)
        g.fill()
      }
    }
    // the port in the top end
    g.fillStyle = '#3A3B3E'
    rrect(g, -6, -h / 2 - 0.2, 12, 2, 0.6)
    g.fill()
  })
}

/** the charging cable's boot where it goes into a port: along +x from 0 (the port) to 13 (the cable) */
export function drawBoot(g: G) {
  g.fillStyle = 'rgba(0,0,0,0.28)'
  rrect(g, 1, -4.2 + 2.6, 13, 8.4, 2)
  g.fill()
  const gr = g.createLinearGradient(0, -4.2, 0, 4.2)
  gr.addColorStop(0, '#5A5E66')
  gr.addColorStop(0.35, '#3C3F45')
  gr.addColorStop(1, '#1E2024')
  g.fillStyle = gr
  rrect(g, 0, -4.2, 13, 8.4, 2)
  g.fill()
  g.fillStyle = 'rgba(255,255,255,0.18)'
  g.fillRect(1.5, -3.2, 10, 0.8)
  g.fillStyle = 'rgba(0,0,0,0.35)'
  g.fillRect(9.5, -4.2, 0.7, 8.4)
}

// ---------------------------------------------------------------- the key ring (level 5)

/** two plain keys hanging from the ring, along +x from the ring wire (no maker, no lettering) */
export function bakeKeys(S: number): Spr {
  return sprite(92, 60, S, (g) => {
    g.translate(-44, 0)
    const key = (a: number, len: number, metal: [string, string, string], seed: number) => {
      const r = rng(seed)
      g.save()
      g.rotate(a)
      const outline = () => {
        g.beginPath()
        // the bow: a rounded square with a hole
        g.roundRect(2, -8, 15, 16, 5)
        // the blade with its cuts on the lower edge
        g.moveTo(17, -2.6)
        g.lineTo(17 + len, -2.6)
        g.lineTo(19 + len, -0.6)
        g.lineTo(17 + len, 2.6)
        let x = 17 + len
        while (x > 22) {
          const d = 1.2 + r() * 1.6
          g.lineTo(x - 2, 2.6 + d)
          x -= 3.4
          g.lineTo(x, 2.6)
        }
        g.lineTo(17, 2.6)
        g.closePath()
      }
      g.save()
      g.translate(1.8, 2.4)
      outline()
      g.fillStyle = 'rgba(0,0,0,0.26)'
      g.fill('evenodd')
      g.restore()
      outline()
      const gr = g.createLinearGradient(0, -8, 0, 8)
      gr.addColorStop(0, metal[0])
      gr.addColorStop(0.4, metal[1])
      gr.addColorStop(1, metal[2])
      g.fillStyle = gr
      g.fill()
      // the hole in the bow (the ring passes through it)
      g.fillStyle = '#8C939A'
      g.beginPath()
      g.arc(7, 0, 2.6, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(0,0,0,0.35)'
      g.lineWidth = 0.6
      g.stroke()
      // a groove along the blade and a hard highlight on the bow
      g.strokeStyle = 'rgba(0,0,0,0.22)'
      g.lineWidth = 0.7
      g.beginPath()
      g.moveTo(19, -0.4)
      g.lineTo(14 + len, -0.4)
      g.stroke()
      g.strokeStyle = 'rgba(255,255,255,0.7)'
      g.lineWidth = 0.8
      g.beginPath()
      g.moveTo(5, -6.6)
      g.lineTo(14, -6.6)
      g.stroke()
      g.restore()
    }
    key(0.32, 26, ['#E9EBEE', '#B7BCC2', '#70767D'], 7)
    key(-0.22, 22, ['#F1DDA0', '#C9A75A', '#7E6328'], 11)
  })
}

/** a faded cloth tag hanging from the ring, along +x */
export function bakeTag(S: number): Spr {
  return sprite(48, 30, S, (g) => {
    g.translate(-20, 0)
    g.rotate(0.12)
    g.fillStyle = 'rgba(0,0,0,0.22)'
    rrect(g, 7, -7 + 2.4, 30, 15, 2.5)
    g.fill()
    // a loop of tape round the wire
    g.fillStyle = '#8D7F6B'
    rrect(g, 0, -2.5, 9, 5, 2)
    g.fill()
    // the tag: woven cloth, faded red with a pale band, stitched edge
    g.fillStyle = '#B8857C'
    rrect(g, 6, -7.5, 30, 15, 2.5)
    g.fill()
    g.fillStyle = 'rgba(244,234,220,0.55)'
    g.fillRect(6, -2.2, 30, 4.4)
    g.strokeStyle = 'rgba(255,255,255,0.12)'
    g.lineWidth = 0.4
    for (let x = 7; x < 36; x += 1.2) {
      g.beginPath()
      g.moveTo(x, -7.5)
      g.lineTo(x, 7.5)
      g.stroke()
    }
    g.setLineDash([1.4, 1.2])
    g.strokeStyle = 'rgba(80,50,44,0.5)'
    g.lineWidth = 0.6
    rrect(g, 8, -5.5, 26, 11, 1.5)
    g.stroke()
    g.setLineDash([])
  })
}

// ---------------------------------------------------------------- the lint

export const LINT = { x: 328, y: 196, r: 7 }
export function bakeLint(S: number): Spr {
  return sprite(26, 26, S, (g) => {
    const r = rng(99)
    // a soft contact shadow: the ball sits on the steel
    const sh = g.createRadialGradient(1.4, 2.0, 1, 1.4, 2.0, 9)
    sh.addColorStop(0, 'rgba(0,0,0,0.32)')
    sh.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = sh
    g.beginPath()
    g.arc(1.4, 2, 9, 0, Math.PI * 2)
    g.fill()
    // a matted body of grey and faded-denim fibre, lit from above
    const gr = g.createRadialGradient(-2.2, -2.6, 0.5, 0, 0, 7.4)
    gr.addColorStop(0, '#B4B3B2')
    gr.addColorStop(0.55, '#7F8187')
    gr.addColorStop(1, '#55575E')
    g.fillStyle = gr
    g.beginPath()
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2
      const q = 6.4 + (r() - 0.5) * 1.3
      if (i) g.lineTo(Math.cos(a) * q, Math.sin(a) * q)
      else g.moveTo(Math.cos(a) * q, Math.sin(a) * q)
    }
    g.closePath()
    g.fill()
    // fibres wound round the ball (curling across it, not standing out of it); a few stray ends past the edge
    g.lineCap = 'round'
    for (let i = 0; i < 150; i++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * 6.6
      const x = Math.cos(a) * d
      const y = Math.sin(a) * d
      const l = 1.6 + r() * 2.6
      const b = a + Math.PI / 2 + (r() - 0.5) * 1.4
      const lit = 0.5 - (x + y) / 14
      const c = r()
      g.strokeStyle = c < 0.18 ? `rgba(92,108,140,${0.5 + lit * 0.3})` : c < 0.6 ? `rgba(215,214,210,${0.25 + lit * 0.45})` : `rgba(60,62,66,${0.35 + (1 - lit) * 0.25})`
      g.lineWidth = 0.3 + r() * 0.35
      g.beginPath()
      g.moveTo(x, y)
      g.quadraticCurveTo(x + Math.cos(b) * l * 0.6 + (r() - 0.5) * 1.2, y + Math.sin(b) * l * 0.6 + (r() - 0.5) * 1.2, x + Math.cos(b) * l, y + Math.sin(b) * l)
      g.stroke()
    }
    for (let i = 0; i < 9; i++) {
      const a = r() * Math.PI * 2
      g.strokeStyle = 'rgba(120,122,128,0.55)'
      g.lineWidth = 0.3
      g.beginPath()
      g.moveTo(Math.cos(a) * 6, Math.sin(a) * 6)
      g.quadraticCurveTo(Math.cos(a + 0.3) * 8, Math.sin(a + 0.3) * 8, Math.cos(a + 0.1) * (8.5 + r() * 1.5), Math.sin(a + 0.1) * (8.5 + r() * 1.5))
      g.stroke()
    }
  })
}

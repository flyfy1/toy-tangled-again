// Tangled Again / 又缠上了 (knot.integ.life): wired earphones tangled on a metro bench. Drag the bends until nothing
// crosses; at zero the cable snaps straight and your stop is next. Three seconds in a pocket: tangled again.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { MoreMenu } from './components/MoreMenu'
import { Hint } from './components/Hint'
import { Tag } from './components/Tag'
import { applyMeta, list, locale, t, type Key } from './i18n'
import { type GameApi, type Layout, layoutFor, startGame } from './game'
import { type Lv, parseZ, playSeed } from './model'
import { landing } from './share'

const Q = new URLSearchParams(location.search)
const SHOT = Q.get('shot')
const OG = SHOT === 'og'
/** shots without the interface */
const UI = SHOT !== 'card' && !OG
/** ?date= overrides the device's date */
const today = () => {
  const q = Q.get('date')
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** Spring Festival travel: 5 to 12 February 2027 */
const HOME = today() >= '2027-02-05' && today() <= '2027-02-12'
/** a same-tangle link (?z=<lv>-<seed>-<m>, a recipient's visit): that level with that seed first. A copy of cards.ts's
 *  knotRival (cards.ts loads with the share sheet, not with the page), clamped as knotQuery clamps. */
function knotRival(): { lv: Lv; seed: number; m: number } | null {
  if (!landing.recipient) return null
  const z = parseZ(Q.get('z'))
  return z ? { lv: Math.max(1, Math.min(5, z.lv)) as Lv, seed: Math.max(0, Math.min(9999, z.seed)), m: Math.max(0, Math.min(999, z.m)) } : null
}
const RIVAL = knotRival()
/** a number per visit, for the seeds of ordinary play */
const VISIT = Math.floor(Math.random() * 9999)

function cell<T>(v: T) {
  let val = v
  const subs = new Set<() => void>()
  const sub = (f: () => void) => {
    subs.add(f)
    return () => {
      subs.delete(f)
    }
  }
  return {
    get: () => val,
    set(n: T) {
      val = n
      subs.forEach((f) => f())
    },
    use: (): T => useSyncExternalStore(sub, () => val),
  }
}
type Line = { text: string; id: number; ms: number }
const lineCell = cell<Line | null>(null)
const countCell = cell({ x: 0, m: 0, p: 0, flash: 0 })
const stopCell = cell({ text: '', id: 0 })
const layoutCell = cell<Layout>(layoutFor(innerWidth, innerHeight))

/** the 390 x 844 scene box, scaled and centred like the canvas: the overlays are placed in scene px inside it */
function Scene({ children }: { children: React.ReactNode }) {
  const L = layoutCell.use()
  return (
    <div className="pointer-events-none fixed left-0 top-0 z-10 select-none" style={{ width: 390, height: 844, transformOrigin: '0 0', transform: `translate(${L.ox * L.k}px, ${L.oy * L.k}px) scale(${L.k})` }}>
      {children}
    </div>
  )
}

/** the stop strip, like a carriage's line display: text only, light on dark */
function Strip() {
  const L = layoutCell.use()
  const s = stopCell.use()
  const latin = locale !== 'zh-CN' && locale !== 'ja'
  return (
    <div className="absolute flex items-center justify-center overflow-hidden border-y border-black/60 bg-[#101215] shadow-[0_2px_10px_rgba(0,0,0,.35)]" style={{ left: -L.ox, width: L.RW, top: 52, height: 40 }}>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.05),rgba(255,255,255,0)_45%)]" />
      <span key={s.id} className={`knot-stop whitespace-nowrap px-3 font-medium tracking-wide text-[#F1ECDF] ${latin && s.text.length > 40 ? 'text-[14px]' : 'text-[16px]'}`} style={SHOT ? { animation: 'none' } : undefined}>
        {s.text}
      </span>
    </div>
  )
}

function Counter() {
  const c = countCell.use()
  const left = c.x === 0 ? t('knot_left0') : c.x === 1 ? t('knot_left1') : t('knot_left', { n: c.x })
  const pill = 'rounded-full bg-[#15181C]/80 px-3 py-[6px] text-[13px] font-medium tabular-nums leading-none tracking-wide text-[#F1ECDF] shadow-[0_2px_8px_rgba(0,0,0,.25)]'
  return (
    <div className="absolute inset-x-3 flex items-center justify-between" style={{ top: 100 }}>
      <span key={c.flash} className={`${pill} ${c.flash ? 'knot-flash' : ''} ${c.x === 0 ? 'text-[#FFD9A8]' : ''}`}>{left}</span>
      <span className={pill}>{t('knot_moves', { m: c.m, p: c.p })}</span>
    </div>
  )
}

function LineView() {
  const line = lineCell.use()
  if (!line) return null
  return (
    <div key={line.id} style={SHOT ? { animation: 'none', top: 134 } : { animationDuration: `${line.ms}ms`, top: 134 }} className="knot-line absolute inset-x-0 flex justify-center px-6">
      <span className="max-w-[330px] text-balance rounded-2xl bg-[#15181C]/88 px-3.5 py-1.5 text-center text-[15px] font-medium leading-snug tracking-wide text-[#F3EEE2] shadow-[0_4px_14px_rgba(0,0,0,.3)]">{line.text}</span>
    </div>
  )
}

export default function App() {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<GameApi | null>(null)
  const [touched, setTouched] = useState(false)
  const [card, setCard] = useState('')

  useEffect(() => {
    applyMeta('knot')
    const queue: Line[] = []
    let busyUntil = 0
    let timer = 0
    const show = (text: string, ms = 3000) => {
      if (SHOT) return lineCell.set({ text, id: performance.now() + Math.random(), ms: 60000 })
      queue.push({ text, id: performance.now() + Math.random(), ms })
      pump()
    }
    const pump = () => {
      const now = performance.now()
      if (now < busyUntil || !queue.length) return
      const l = queue.shift()!
      busyUntil = now + l.ms
      lineCell.set(l)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        lineCell.set(null)
        busyUntil = 0
        pump()
      }, l.ms)
    }
    /** a line that must show now (the pocket's beat): it replaces whatever is up */
    const now = (text: string, ms: number) => {
      queue.length = 0
      busyUntil = performance.now() + ms
      lineCell.set({ text, id: performance.now() + Math.random(), ms })
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        lineCell.set(null)
        busyUntil = 0
        pump()
      }, ms)
    }
    const once = new Set<string>()
    const oneLine = (key: Key, vars: Record<string, string | number> = {}) => {
      if (once.has(key)) return
      once.add(key)
      show(t(key, vars))
    }
    // the stops: one per solve; in the Spring Festival window the first is Home
    const stops = list('knot_stops')
    const stopAt = (i: number) => (HOME ? (i === 0 ? t('knot_home') : stops[(i - 1) % stops.length]) : stops[i % stops.length])
    const longest = () => stops.reduce((a, b) => (b.length > a.length ? b : a), '')
    stopCell.set({ text: SHOT === 'strip' ? longest() : stopAt(0), id: 0 })

    let solves = 0
    let pinned = 0
    let lastChange = performance.now()
    let stuckTimer = 0
    const armStuck = () => {
      window.clearTimeout(stuckTimer)
      if (SHOT || once.has('knot_l7')) return
      stuckTimer = window.setTimeout(() => {
        const g = api.current
        if (g && performance.now() - lastChange >= 29000 && countCell.get().x > 0) oneLine('knot_l7')
      }, 30000)
    }

    const qlv = Number(Q.get('lv'))
    const startLv = (RIVAL?.lv ?? (qlv >= 1 && qlv <= 5 ? qlv : SHOT ? 3 : 1)) as Lv
    const qseed = Q.get('seed')
    const startSeed = RIVAL?.seed ?? (qseed !== null && /^\d{1,4}$/.test(qseed) ? Number(qseed) : playSeed(0, VISIT))
    const g = startGame(
      host.current!,
      {
        onReady() {
          if (SHOT === 'card') {
            // the card for a third solve, 9 moves against par 10, on level 3's seed 7 as it appeared
            void import('./card').then(async (m) => {
              const cd = await m.makeCard('knot', { snap: g.snapshot(), data: { n: 3, m: 9, p: 10, x: 10, lv: 3, seed: 7 } })
              setCard(cd.url)
              document.body.dataset.ready = '1'
            })
            return
          }
          document.body.dataset.ready = '1'
        },
        onFirst() {
          setTouched(true)
        },
        onLevel(l) {
          countCell.set({ x: l.x0, m: 0, p: l.par, flash: 0 })
          if (l.index > 0) {
            oneLine('knot_l4')
            if (l.lv === 4) oneLine('knot_l8')
            if (l.lv === 5) oneLine('knot_l9')
          } else if (SHOT && (l.lv === 4 || l.lv === 5) && Q.has('lines')) oneLine(l.lv === 4 ? 'knot_l8' : 'knot_l9')
          lastChange = performance.now()
          armStuck()
        },
        onCount(x, m) {
          const c = countCell.get()
          if (c.x !== x) {
            lastChange = performance.now()
            armStuck()
          }
          countCell.set({ ...c, x, m })
        },
        onMove(before, after) {
          if (after > before) {
            const c = countCell.get()
            countCell.set({ ...c, flash: c.flash + 1 })
            oneLine('knot_l5')
          }
        },
        onSolved(l, moves) {
          solves++
          window.clearTimeout(stuckTimer)
          if (solves === 1) oneLine('knot_l2')
          if (moves < l.par) show(t('knot_l6'))
          if (solves === 5) oneLine('knot_l13')
          stopCell.set({ text: stopAt(solves), id: solves })
        },
        onPocket() {
          now(t('knot_l3'), SHOT ? 60000 : 900)
        },
        onPinned() {
          pinned++
          if (pinned === 3) oneLine('knot_l11')
        },
        onBud() {
          oneLine('knot_l10')
        },
        onEdge() {
          oneLine('knot_l12')
        },
      },
      {
        lv: startLv,
        seed: startSeed,
        nextSeed: (i) => playSeed(i, VISIT),
        layout: (L) => layoutCell.set(L),
      },
    )
    api.current = g
    if (!HOME && (!SHOT || SHOT === 'tangle')) window.setTimeout(() => oneLine('knot_l1'), SHOT ? 0 : 700)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(stuckTimer)
      g.dispose()
    }
  }, [])

  return (
    <>
      <div ref={host} />
      {UI && (
        <Scene>
          <Strip />
          <Counter />
          <LineView />
        </Scene>
      )}
      {UI && HOME && <Tag text={t('knot_mum')} className="top-[150px]" paper="bg-[#F1EEE4] text-[#2E2E2C]" ms={SHOT ? 600000 : 9000} />}
      {UI && RIVAL && !HOME && <Tag text={t('knot_rival', { m: RIVAL.m })} className="top-[150px]" paper="bg-[#F1EEE4] text-[#2E2E2C]" />}
      {(!SHOT || Q.has('hint')) && <Hint text={t('hint_knot')} hidden={touched} toy="knot" />}
      {card && <img src={card} alt="" className="fixed inset-0 z-30 m-auto max-h-full max-w-full bg-[#5E656C] object-contain" />}
      {UI && <MoreMenu current="knot" />}
    </>
  )
}

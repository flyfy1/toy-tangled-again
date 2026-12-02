// Tangled Again / 又缠上了 (knot.integ.life): wired earphones tangled on a metro bench. Drag the bends until nothing
// crosses; at zero the cable snaps straight and your stop is next. Three seconds in a pocket: tangled again.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { MoreMenu } from './components/MoreMenu'
import { Hint } from './components/Hint'
import { Tag } from './components/Tag'
import { applyMeta, list, locale, t, type Key } from './i18n'
import { type GameApi, type Layout, layoutFor, startGame } from './game'
import { type Lv, parseZ, playSeed } from './model'
import { landing, live, offer, peakEvery, sharePeak, trackLanding } from './share'
import { act, startAnalytics, track } from './analytics'
import { sound } from './sound'

/** analytics once per page (StrictMode runs the effect twice in development) */
let booted = false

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
      <span key={s.id} className={`knot-stop whitespace-nowrap px-3 font-medium tracking-wide text-[#F1ECDF] ${latin ? 'text-[15px]' : 'text-[16px]'}`} style={SHOT ? { animation: 'none' } : undefined}>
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
    let movesAll = 0
    /** the largest par − moves of the visit */
    let best = -Infinity
    /** `worse` events sent on this level */
    let worseSent = 0
    /** the level now on the bench */
    let cur = { lv: 1, seed: 0, x0: 0, par: 0 }
    /** the card's picture and numbers for the last solve (the tangle as it appeared) */
    let lastSnap: HTMLCanvasElement | null = null
    let lastData: Record<string, number> = {}
    if (!SHOT && !booted) {
      booted = true
      startAnalytics('knot')
      trackLanding({ rival: RIVAL ? 1 : 0 })
    }
    let lastChange = performance.now()
    let stuckTimer = 0
    const armStuck = () => {
      window.clearTimeout(stuckTimer)
      if (SHOT || once.has('knot_l7')) return
      stuckTimer = window.setTimeout(() => {
        const g = api.current
        if (g && performance.now() - lastChange >= 29000 && countCell.get().x > 0) {
          oneLine('knot_l7')
          track('stuck', { lv: cur.lv, x: countCell.get().x })
        }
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
          cur = { lv: l.lv, seed: l.seed, x0: l.x0, par: l.par }
          worseSent = 0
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
          movesAll++
          if (!SHOT) act('nudge')
          if (after > before) {
            const c = countCell.get()
            countCell.set({ ...c, flash: c.flash + 1 })
            oneLine('knot_l5')
            if (!SHOT && worseSent < 3) {
              worseSent++
              track('worse', { lv: cur.lv, up: after - before })
            }
          }
        },
        onSolved(l, moves, ms) {
          solves++
          window.clearTimeout(stuckTimer)
          if (solves === 1) oneLine('knot_l2')
          if (moves < l.par) show(t('knot_l6'))
          if (solves === 5) oneLine('knot_l13')
          stopCell.set({ text: stopAt(solves), id: solves })
          best = Math.max(best, l.par - moves)
          if (SHOT) return
          sound.chime()
          act('untangle')
          track('knot_solved', { lv: l.lv, n: solves, moves, par: l.par, ms, x0: l.x0 })
          // the card: the tangle as it appeared, and the numbers of this solve
          lastSnap = g.snapshot()
          lastData = { n: solves, m: moves, p: l.par, x: l.x0, lv: l.lv, seed: l.seed }
          const peak = { snap: lastSnap, data: lastData }
          // after the third solve, the way to purr: above the left earbud while the solved cable lies there; the
          // pocket waits while the bubble is up. A share slip blocks it: then the next solves try again, up to the
          // eighth. A quiet peak (no slip) is recorded after the try, since any peak holds bubbles back 2.5 s.
          const bud = solves >= 3 && solves <= 8 && !budShown
          if (moves < l.par || solves === 1 || solves % 5 === 0) sharePeak('knot', peak)
          else if (bud && ![1, 5, 20, 50].includes(solves)) budAfter = () => peakEvery('knot', solves, peak)
          else peakEvery('knot', solves, peak)
          if (bud) window.setTimeout(budOffer, 1000)
        },
        onPocket() {
          now(t('knot_l3'), SHOT ? 60000 : 900)
          if (!SHOT) act('pocket')
        },
        onPinned() {
          pinned++
          if (pinned === 3) {
            oneLine('knot_l11')
            if (!SHOT) track('pinned', { lv: cur.lv })
          }
        },
        onBud() {
          oneLine('knot_l10')
          if (!SHOT) track('leak')
        },
        onLint() {
          // the second tap shows the way to void (the shared code counts the taps)
          if (!SHOT) offer('knot', 'lint', () => api.current?.lintAt() ?? null, 400)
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
    /** the bud offer: hold the pocket while the bubble may come or is up, let it go 0.3 s after the bubble went (or
     *  at once if it did not come within 1.2 s) */
    let budPoll = 0
    let budShown = false
    /** the quiet peak held back for the bud's try */
    let budAfter: (() => void) | null = null
    const budDone = () => {
      api.current?.holdPocket(false)
      budAfter?.()
      budAfter = null
    }
    function budOffer() {
      if (!api.current?.budAt()) return budDone()
      api.current.holdPocket(true)
      offer('knot', 'bud', () => api.current?.budAt() ?? null, 0)
      const t0 = performance.now()
      let seen = false
      const poll = () => {
        const up = !!document.querySelector('[data-portal]')
        seen ||= up
        if (up) budShown = true
        if (up || (!seen && performance.now() - t0 < 1200)) budPoll = window.setTimeout(poll, 100)
        else budDone()
      }
      budPoll = window.setTimeout(poll, 100)
    }
    if (!HOME && (!SHOT || SHOT === 'tangle')) window.setTimeout(() => oneLine('knot_l1'), SHOT ? 0 : 700)
    if (!SHOT) {
      live.data = () => lastData
      live.snap = () => lastSnap ?? api.current?.snapshot() ?? null
      const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: object) => number }).requestIdleCallback
      if (ric) ric(() => sound.prewarm(), { timeout: 1500 })
      else window.setTimeout(() => sound.prewarm(), 600)
    }
    // the session, on leaving: once per new count
    let sent = ''
    const onVis = () => {
      if (SHOT || document.visibilityState !== 'hidden') return
      const key = `${solves}|${movesAll}`
      if (key === sent || !(solves || movesAll)) return
      sent = key
      track('session_knot', { solves, moves: movesAll, best: Number.isFinite(best) ? best : 0 })
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(stuckTimer)
      window.clearTimeout(budPoll)
      document.removeEventListener('visibilitychange', onVis)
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
      {OG && (
        <div className="pointer-events-none fixed left-[7%] top-1/2 flex w-[38%] -translate-y-1/2 flex-col justify-center gap-3 rounded-3xl bg-[#F7F7F4]/95 px-[3%] py-9 text-[#22262B] shadow-[0_10px_30px_rgba(0,0,0,.35)]">
          <div className="text-[66px] font-extrabold leading-none tracking-tight">{t('name_knot')}</div>
          <div className="max-w-[18ch] text-[26px] leading-snug text-[#22262B]/85">
            {t('knot_l3')}
            <span className="block font-semibold text-[#C76A12]">{t('knot_l4')}</span>
          </div>
          <div className="mt-2 font-mono text-[18px] text-[#C76A12]">knot.integ.life</div>
        </div>
      )}
      {card && <img src={card} alt="" className="fixed inset-0 z-30 m-auto max-h-full max-w-full bg-[#5E656C] object-contain" />}
      {UI && <MoreMenu current="knot" />}
    </>
  )
}

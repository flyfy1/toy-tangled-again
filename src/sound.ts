// Tangled Again's sound (spec section 6), synthesised with the shared AudioEngine. Starting recipes: nobody has
// listened to them on a phone yet. Rubber and a little tinny music; the drag itself is silent.
import { audio } from './engine/AudioEngine'
import { haptic } from './engine/juice'

/** silent while hidden, and in the scripted stills */
const STILL = new URLSearchParams(location.search).has('shot')
const quiet = () => STILL || document.hidden

export const sound = {
  unlock() {
    if (!STILL) audio.unlock()
  },
  prewarm() {
    if (!STILL) audio.prewarm()
  },
  /** a node picked up: a 10 ms rubber tick */
  pick() {
    if (quiet()) return
    audio.noise({ dur: 0.01, gain: 0.03, filter: 'lowpass', freq: 900 })
  },
  /** a crossing cleared during a drag: a soft pluck at 520 Hz, a semitone higher for each further one (`k` from 0) */
  clear(k: number) {
    if (quiet()) return
    audio.tone({ freq: 520 * Math.pow(2, Math.min(k, 12) / 12), type: 'sine', dur: 0.06, gain: 0.12, attack: 0.003 })
    haptic(4)
  },
  /** a crossing appeared: the same pluck a fourth lower, at half the gain */
  appear(k: number) {
    if (quiet()) return
    audio.tone({ freq: 520 * Math.pow(2, (Math.min(k, 12) - 5) / 12), type: 'sine', dur: 0.06, gain: 0.06, attack: 0.003 })
  },
  /** the snap: a 4 ms click, then a taut twang falling from 240 to 180 Hz; then the earbuds' two tinny notes */
  snap() {
    if (quiet()) return
    audio.noise({ dur: 0.004, gain: 0.08, filter: 'highpass', freq: 2500 })
    audio.tone({ freq: 240, freqEnd: 180, type: 'triangle', dur: 0.15, gain: 0.22, attack: 0.002, delay: 0.004 })
    // E6 then A6, thin and quiet, like music from a bud lying on the bench
    audio.tone({ freq: 1318.5, type: 'square', dur: 0.08, gain: 0.012, delay: 0.18 })
    audio.tone({ freq: 1760, type: 'square', dur: 0.08, gain: 0.012, delay: 0.27 })
    haptic(14)
  },
  /** a tap on an earbud: 300 ms of tinny hiss pulsing at 4 Hz */
  leak() {
    if (quiet()) return
    for (let i = 0; i < 2; i++) audio.noise({ dur: 0.12, gain: 0.02, filter: 'bandpass', freq: 3000, q: 2, attack: 0.03, delay: i * 0.25 })
  },
  /** into the pocket: 250 ms of cloth */
  pocket() {
    if (quiet()) return
    audio.noise({ dur: 0.25, gain: 0.1, filter: 'lowpass', freq: 600, attack: 0.04 })
  },
  /** the stop strip changes: two sines, 880 then 660 Hz (no real operator's jingle) */
  chime() {
    if (quiet()) return
    audio.tone({ freq: 880, type: 'sine', dur: 0.12, gain: 0.03 })
    audio.tone({ freq: 660, type: 'sine', dur: 0.12, gain: 0.03, delay: 0.14 })
  },
}

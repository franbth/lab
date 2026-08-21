/**
 * Presence / upper-mid focus for Milkdrop analysis.
 * Matches the Pro-Q bell (~C6, Q 1) and adds a bit more lift so the viz
 * locks onto that band without killing the rest of the spectrum.
 */
export const VIZ_FOCUS = {
  hz: 1069.6,
  q: 1,
  /** Reference boost from the EQ curve. */
  gainDb: 5.56,
  /** Extra analyzer lift — “más bola” without changing the center/Q. */
  vizBoostDb: 4,
} as const

export function vizFocusGainDb() {
  return VIZ_FOCUS.gainDb + VIZ_FOCUS.vizBoostDb
}

/** Peaking EQ on the Milkdrop feed. Sources stay untouched for other taps. */
export function createVizFocusEq(ctx: AudioContext): BiquadFilterNode {
  const eq = ctx.createBiquadFilter()
  eq.type = "peaking"
  eq.frequency.value = VIZ_FOCUS.hz
  eq.Q.value = VIZ_FOCUS.q
  eq.gain.value = vizFocusGainDb()
  return eq
}

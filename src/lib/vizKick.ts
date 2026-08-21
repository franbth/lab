/**
 * Kick / sub focus for Milkdrop — real PCM and synth thumps land harder
 * in the analyser without wiping the rest of the mix.
 */
export const VIZ_KICK = {
  hz: 58,
  q: 0.85,
  gainDb: 10,
  /** Peak accent level into the analyser (per source). */
  accent: {
    synth: 0.55,
    mic: 0.32,
    tab: 0.22,
  },
} as const

export function createVizKickEq(ctx: AudioContext): BiquadFilterNode {
  const eq = ctx.createBiquadFilter()
  eq.type = "peaking"
  eq.frequency.value = VIZ_KICK.hz
  eq.Q.value = VIZ_KICK.q
  eq.gain.value = VIZ_KICK.gainDb
  return eq
}

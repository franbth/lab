import type { TrackFrame } from "./trackWave"
import { rhythmEnvelope } from "./trackAnalysis"
import type { VizSource } from "./audioSource"
import { VIZ_KICK } from "./vizKick"

export type KickAccent = {
  audioNode: AudioNode
  sync: (frame: TrackFrame, live: boolean, source: VizSource) => void
  dispose: () => void
}

const TAU = 0.018
const IDLE: TrackFrame = {
  voice: null,
  progressMs: 0,
  durationMs: 1,
  playing: false,
  analysis: null,
}

/**
 * Short sub + click locked to Spotify/estimate beats.
 * Runs even when the tonal carrier is muted (tab audio), so Milkdrop
 * still punches on kicks.
 */
export function createKickAccent(ctx: AudioContext): KickAccent {
  const sub = ctx.createOscillator()
  const click = ctx.createOscillator()
  const subGain = ctx.createGain()
  const clickGain = ctx.createGain()
  const out = ctx.createGain()

  sub.type = "sine"
  sub.frequency.value = VIZ_KICK.hz
  click.type = "triangle"
  click.frequency.value = 180

  subGain.gain.value = 0
  clickGain.gain.value = 0
  out.gain.value = 1

  sub.connect(subGain)
  click.connect(clickGain)
  subGain.connect(out)
  clickGain.connect(out)

  sub.start()
  click.start()

  let smooth = 0

  const silence = () => {
    const t = ctx.currentTime
    smooth = 0
    subGain.gain.setTargetAtTime(0, t, TAU)
    clickGain.gain.setTargetAtTime(0, t, TAU)
  }

  silence()

  return {
    audioNode: out,
    sync(frame = IDLE, live, source) {
      const voice = frame.voice
      if (!live || !voice || !frame.playing) {
        silence()
        return
      }

      const env = rhythmEnvelope(frame.progressMs, voice.bpm, frame.analysis)
      // Fast follow — kicks should spike, not smear.
      smooth += (env.kick - smooth) * 0.55
      const peak = Math.min(1, smooth * 1.35)
      const accent = VIZ_KICK.accent[source]
      const t = ctx.currentTime

      sub.frequency.setTargetAtTime(
        VIZ_KICK.hz + peak * 18,
        t,
        0.04,
      )
      subGain.gain.setTargetAtTime(peak * accent, t, TAU)
      clickGain.gain.setTargetAtTime(peak * accent * 0.22, t, TAU * 0.7)
    },
    dispose() {
      sub.stop()
      click.stop()
      out.disconnect()
    },
  }
}

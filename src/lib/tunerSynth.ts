import type { TrackFrame } from "./trackWave"
import { rhythmEnvelope } from "./trackAnalysis"
import { VIZ_FOCUS } from "./vizFocusEq"

export type SynthProfile = {
  kickHz: number
  kickFilter: number
  kickLevel: number
  noise: number
  smooth: number
  idleLfo: number
}

export type TunerSynth = {
  audioNode: AudioNode
  sync: (frame: TrackFrame, live: boolean) => void
  setCarrierMix: (mix: number) => void
  dispose: () => void
}

const IDLE: TrackFrame = {
  voice: null,
  progressMs: 0,
  durationMs: 1,
  playing: false,
  analysis: null,
}

const TAU_FREQ = 0.1
const TAU_FILTER = 0.12
const TAU_GAIN = 0.08
const TAU_MIX = 0.12
const SMOOTH = 0.1

/** Fundamental under the ~1070 Hz focus so saw harmonics hit the peaking EQ. */
const CARRIER_HZ = VIZ_FOCUS.hz / 4

const DEFAULT_PROFILE: SynthProfile = {
  kickHz: 1,
  kickFilter: 1,
  kickLevel: 1,
  noise: 1,
  smooth: 1,
  idleLfo: 1,
}

function lerp(current: number, target: number, factor: number) {
  return current + (target - current) * factor
}

/** Synthetic carrier for Milkdrop-style viz — Spotify Web API has no PCM stream. */
export function createTunerSynth(ctx: AudioContext): TunerSynth {
  const osc = ctx.createOscillator()
  const noise = ctx.createBufferSource()
  const noiseGain = ctx.createGain()
  const mix = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  let carrierMix = 1
  let baseLevel = 0.06
  let smoothKick = 0
  let smoothBar = 0
  let smoothSection = 0.65
  const profile: SynthProfile = { ...DEFAULT_PROFILE }

  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.random() * 2 - 1
  }
  noise.buffer = buffer
  noise.loop = true

  // Bandpass sits on the focus band so Milkdrop reads energy around ~1.07 kHz.
  filter.type = "bandpass"
  filter.frequency.value = VIZ_FOCUS.hz
  filter.Q.value = VIZ_FOCUS.q

  osc.type = "sawtooth"
  osc.frequency.value = CARRIER_HZ
  mix.gain.value = 0.05
  noiseGain.gain.value = 0.02

  osc.connect(filter)
  filter.connect(mix)
  noise.connect(noiseGain)
  noiseGain.connect(mix)

  osc.start()
  noise.start()

  const applyGain = (level: number) => {
    baseLevel = level
    const t = ctx.currentTime
    mix.gain.setTargetAtTime(level * carrierMix, t, TAU_GAIN)
  }

  const applyMix = () => {
    mix.gain.setTargetAtTime(baseLevel * carrierMix, ctx.currentTime, TAU_MIX)
  }

  const idle = () => {
    const smooth = SMOOTH * profile.smooth
    const lfo = profile.idleLfo

    smoothKick = lerp(smoothKick, 0, smooth)
    smoothBar = lerp(smoothBar, 0, smooth)
    smoothSection = lerp(smoothSection, 0.65, smooth)

    const t = ctx.currentTime
    osc.frequency.setTargetAtTime(
      CARRIER_HZ + Math.sin(t * 0.35 * lfo) * 8,
      t,
      TAU_FREQ,
    )
    filter.frequency.setTargetAtTime(
      VIZ_FOCUS.hz + Math.sin(t * 0.5 * lfo) * 48,
      t,
      TAU_FILTER,
    )
    applyGain(0.06)
    noiseGain.gain.setTargetAtTime(0.018 * profile.noise, t, TAU_GAIN)
  }

  idle()

  return {
    audioNode: mix,
    setCarrierMix(mixLevel) {
      carrierMix = Math.max(0, Math.min(1, mixLevel))
      applyMix()
    },
    sync(frame, live) {
      if (carrierMix <= 0) return
      const voice = frame.voice
      if (!live || !voice || !frame.playing) {
        idle()
        return
      }

      const env = rhythmEnvelope(frame.progressMs, voice.bpm, frame.analysis)
      const smooth = SMOOTH * profile.smooth
      smoothKick = lerp(smoothKick, env.kick, smooth)
      smoothBar = lerp(smoothBar, env.bar, smooth)
      smoothSection = lerp(smoothSection, env.section, smooth)

      const t = ctx.currentTime
      const hz =
        CARRIER_HZ + env.bpm * 0.15 + smoothKick * 14 * profile.kickHz
      const level =
        (0.08 + smoothKick * 0.12 * profile.kickLevel + smoothBar * 0.06) *
        (0.7 + smoothSection * 0.45)

      osc.frequency.setTargetAtTime(hz, t, TAU_FREQ)
      filter.frequency.setTargetAtTime(
        VIZ_FOCUS.hz + smoothKick * 90 * profile.kickFilter + (env.bpm - 120) * 0.8,
        t,
        TAU_FILTER,
      )
      noiseGain.gain.setTargetAtTime(
        voice.noise * 0.4 * (0.4 + smoothKick * 0.6) * profile.noise,
        t,
        TAU_GAIN,
      )
      applyGain(level)
    },
    dispose() {
      osc.stop()
      noise.stop()
      mix.disconnect()
    },
  }
}

export { IDLE }

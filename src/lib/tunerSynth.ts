import type { TrackFrame } from "./trackWave"
import { rhythmEnvelope } from "./trackAnalysis"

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

/** Synthetic carrier for Milkdrop-style viz — Spotify Web API has no PCM stream. */
export function createTunerSynth(ctx: AudioContext): TunerSynth {
  const osc = ctx.createOscillator()
  const noise = ctx.createBufferSource()
  const noiseGain = ctx.createGain()
  const mix = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  let carrierMix = 1
  let baseLevel = 0.06

  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.random() * 2 - 1
  }
  noise.buffer = buffer
  noise.loop = true

  filter.type = "bandpass"
  filter.frequency.value = 420
  filter.Q.value = 0.8

  osc.type = "sawtooth"
  osc.frequency.value = 110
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
    mix.gain.setTargetAtTime(level * carrierMix, t, 0.04)
  }

  const applyMix = () => {
    mix.gain.setTargetAtTime(baseLevel * carrierMix, ctx.currentTime, 0.04)
  }

  const idle = () => {
    const t = ctx.currentTime
    osc.frequency.setTargetAtTime(92 + Math.sin(t * 0.7) * 8, t, 0.08)
    filter.frequency.setTargetAtTime(240 + Math.sin(t * 1.1) * 60, t, 0.08)
    applyGain(0.06)
    noiseGain.gain.setTargetAtTime(0.018, t, 0.06)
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

      const { kick, bar, section, bpm } = rhythmEnvelope(
        frame.progressMs,
        voice.bpm,
        frame.analysis,
      )
      const t = ctx.currentTime
      const hz = 55 + bpm * 0.9 + kick * 40
      const level = (0.08 + kick * 0.24 + bar * 0.08) * (0.7 + section * 0.45)

      osc.frequency.setTargetAtTime(hz, t, 0.02)
      filter.frequency.setTargetAtTime(180 + bpm * 4 + kick * 320, t, 0.03)
      noiseGain.gain.setTargetAtTime(voice.noise * 0.4 * (0.4 + kick), t, 0.04)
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

import { createTunerSynth } from "./tunerSynth"
import type { SynthProfile } from "./vizModes"

export type MicResult = { ok: true } | { ok: false; error: string }

/** Synth level when mic is live — mic stays primary, synth adds rhythm. */
const MIC_SYNTH_MIX = 0.38

export type VizAudioBus = {
  out: GainNode
  synth: ReturnType<typeof createTunerSynth>
  micActive: () => boolean
  setMic: (on: boolean) => Promise<MicResult>
  setVizProfile: (profile: SynthProfile) => void
  dispose: () => void
}

export function createVizAudioBus(ctx: AudioContext): VizAudioBus {
  const out = ctx.createGain()
  out.gain.value = 1
  const synth = createTunerSynth(ctx)
  synth.audioNode.connect(out)

  let micStream: MediaStream | null = null
  let micNode: MediaStreamAudioSourceNode | null = null
  let micGain: GainNode | null = null
  let micOn = false

  const teardownMic = () => {
    micNode?.disconnect()
    micGain?.disconnect()
    micStream?.getTracks().forEach((track) => track.stop())
    micNode = null
    micGain = null
    micStream = null
    micOn = false
  }

  return {
    out,
    synth,
    micActive: () => micOn,
    setVizProfile(profile) {
      synth.setProfile(profile)
    },
    async setMic(on) {
      if (!on) {
        teardownMic()
        synth.setCarrierMix(1)
        return { ok: true }
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        return { ok: false, error: "mic unsupported" }
      }

      try {
        teardownMic()
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        })
        micNode = ctx.createMediaStreamSource(micStream)
        micGain = ctx.createGain()
        micGain.gain.value = 1.15
        micNode.connect(micGain)
        micGain.connect(out)
        micOn = true
        synth.setCarrierMix(MIC_SYNTH_MIX)
        if (ctx.state === "suspended") await ctx.resume()
        return { ok: true }
      } catch (err: unknown) {
        teardownMic()
        synth.setCarrierMix(1)
        const name = err instanceof Error ? err.name : ""
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          return { ok: false, error: "mic denied" }
        }
        return { ok: false, error: err instanceof Error ? err.message : "mic" }
      }
    },
    dispose() {
      teardownMic()
      synth.dispose()
      out.disconnect()
    },
  }
}

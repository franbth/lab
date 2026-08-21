import { createTunerSynth } from "./tunerSynth"
import type { VizSource } from "./audioSource"

export type SourceResult = { ok: true } | { ok: false; error: string }

/** Synth carrier level per source — real PCM needs little or no synthetic help. */
const CARRIER_MIX: Record<VizSource, number> = {
  synth: 1,
  mic: 0.38,
  tab: 0,
}

const CAPTURE_GAIN: Record<"mic" | "tab", number> = {
  mic: 1.15,
  tab: 1,
}

type DisplayMediaOptions = {
  audio?: boolean | (MediaTrackConstraints & { systemAudio?: "include" | "exclude" })
  video?: boolean | (MediaTrackConstraints & { displaySurface?: string })
  selfBrowserSurface?: "include" | "exclude"
  preferCurrentTab?: boolean
}

export type VizAudioBusOptions = {
  /** Fired when the browser ends the capture (user hit "stop sharing"). */
  onCaptureEnded?: () => void
}

export type VizAudioBus = {
  out: GainNode
  synth: ReturnType<typeof createTunerSynth>
  source: () => VizSource
  setSource: (source: VizSource) => Promise<SourceResult>
  dispose: () => void
}

function captureError(err: unknown, source: VizSource) {
  const name = err instanceof Error ? err.name : ""
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return source === "tab" ? "capture denied" : "mic denied"
  }
  return err instanceof Error ? err.message : source
}

export function createVizAudioBus(
  ctx: AudioContext,
  options: VizAudioBusOptions = {},
): VizAudioBus {
  const out = ctx.createGain()
  out.gain.value = 1
  const synth = createTunerSynth(ctx)
  synth.audioNode.connect(out)

  let stream: MediaStream | null = null
  let node: MediaStreamAudioSourceNode | null = null
  let gain: GainNode | null = null
  let current: VizSource = "synth"

  const teardown = () => {
    node?.disconnect()
    gain?.disconnect()
    stream?.getTracks().forEach((track) => {
      track.onended = null
      track.stop()
    })
    node = null
    gain = null
    stream = null
  }

  const attach = (next: MediaStream, level: number) => {
    stream = next
    node = ctx.createMediaStreamSource(next)
    gain = ctx.createGain()
    gain.gain.value = level
    node.connect(gain)
    gain.connect(out)
  }

  const captureMic = async () => {
    if (typeof navigator.mediaDevices?.getUserMedia !== "function") {
      throw new Error("mic unsupported")
    }
    const next = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    })
    attach(next, CAPTURE_GAIN.mic)
  }

  const captureTab = async () => {
    if (typeof navigator.mediaDevices?.getDisplayMedia !== "function") {
      throw new Error("capture unsupported")
    }

    const opts: DisplayMediaOptions = {
      audio: {
        systemAudio: "include",
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      // Chromium only offers the "share audio" checkbox when video is requested.
      video: { displaySurface: "browser" },
      selfBrowserSurface: "exclude",
    }
    const next = await navigator.mediaDevices.getDisplayMedia(
      opts as DisplayMediaStreamOptions,
    )

    const audioTrack = next.getAudioTracks()[0]
    if (!audioTrack) {
      next.getTracks().forEach((track) => track.stop())
      throw new Error("share audio")
    }

    // Frames are never drawn, but the track has to stay alive to keep audio flowing.
    next.getVideoTracks().forEach((track) => {
      track.enabled = false
    })

    audioTrack.onended = () => {
      if (current !== "tab") return
      teardown()
      current = "synth"
      synth.setCarrierMix(CARRIER_MIX.synth)
      options.onCaptureEnded?.()
    }

    attach(next, CAPTURE_GAIN.tab)
  }

  return {
    out,
    synth,
    source: () => current,
    async setSource(next) {
      if (next === current && (next === "synth" || stream)) return { ok: true }

      teardown()

      if (next === "synth") {
        current = "synth"
        synth.setCarrierMix(CARRIER_MIX.synth)
        return { ok: true }
      }

      try {
        if (next === "mic") await captureMic()
        else await captureTab()
      } catch (err: unknown) {
        teardown()
        current = "synth"
        synth.setCarrierMix(CARRIER_MIX.synth)
        return { ok: false, error: captureError(err, next) }
      }

      current = next
      synth.setCarrierMix(CARRIER_MIX[next])
      if (ctx.state === "suspended") await ctx.resume()
      return { ok: true }
    },
    dispose() {
      teardown()
      synth.dispose()
      out.disconnect()
    },
  }
}

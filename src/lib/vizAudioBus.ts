import { createTunerSynth } from "./tunerSynth"
import type { VizSource } from "./audioSource"
import { createVizFocusEq } from "./vizFocusEq"
import { createVizKickEq } from "./vizKick"
import { createKickAccent } from "./kickAccent"
import type { TrackFrame } from "./trackWave"

export type SourceResult = { ok: true } | { ok: false; error: string }

/** Synth carrier level per source — real PCM needs little or no synthetic help. */
const CARRIER_MIX: Record<VizSource, number> = {
  synth: 1,
  mic: 0.38,
  tab: 0,
}

const LOW_LATENCY_AUDIO = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  // Chromium may honor this on some paths; ignored elsewhere.
  latency: 0,
} as const

const CAPTURE_GAIN: Record<"mic" | "tab", number> = {
  mic: 1.15,
  tab: 1,
}

async function hardenCaptureTrack(track: MediaStreamTrack) {
  try {
    await track.applyConstraints({
      ...LOW_LATENCY_AUDIO,
    } as MediaTrackConstraints)
  } catch {
    /* browser ignored — keep going */
  }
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
  /** Drive carrier + kick accent from the current track frame. */
  sync: (frame: TrackFrame, live: boolean) => void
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
  // Sources sum → kick EQ → presence EQ → out (Milkdrop analyser only).
  const sum = ctx.createGain()
  sum.gain.value = 1
  const kickEq = createVizKickEq(ctx)
  const focusEq = createVizFocusEq(ctx)
  const out = ctx.createGain()
  out.gain.value = 1
  sum.connect(kickEq)
  kickEq.connect(focusEq)
  focusEq.connect(out)

  const synth = createTunerSynth(ctx)
  synth.audioNode.connect(sum)

  const kick = createKickAccent(ctx)
  kick.audioNode.connect(sum)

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
    gain.connect(sum)
  }

  const captureMic = async () => {
    if (typeof navigator.mediaDevices?.getUserMedia !== "function") {
      throw new Error("mic unsupported")
    }
    const next = await navigator.mediaDevices.getUserMedia({
      audio: { ...LOW_LATENCY_AUDIO },
      video: false,
    })
    const track = next.getAudioTracks()[0]
    if (track) await hardenCaptureTrack(track)
    attach(next, CAPTURE_GAIN.mic)
  }

  const captureTab = async () => {
    if (typeof navigator.mediaDevices?.getDisplayMedia !== "function") {
      throw new Error("capture unsupported")
    }

    const opts: DisplayMediaOptions = {
      audio: {
        systemAudio: "include",
        ...LOW_LATENCY_AUDIO,
      },
      // Video is required for Chromium's "share audio" checkbox; keep the
      // stream as light as possible — we never draw frames.
      video: {
        displaySurface: "browser",
        frameRate: { max: 1 },
        width: { max: 16 },
        height: { max: 16 },
      },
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

    await hardenCaptureTrack(audioTrack)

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
    sync(frame, live) {
      synth.sync(frame, live)
      kick.sync(frame, live, current)
    },
    dispose() {
      teardown()
      synth.dispose()
      kick.dispose()
      sum.disconnect()
      kickEq.disconnect()
      focusEq.disconnect()
      out.disconnect()
    },
  }
}

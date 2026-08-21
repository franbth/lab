import { useEffect, useRef, useState } from "react"
import type { TrackFrame } from "../lib/trackWave"
import { createVizAudioBus, type VizAudioBus } from "../lib/vizAudioBus"
import {
  listPatternPresetKeys,
  pickRandomPresetKey,
  softenPreset,
  speedFromBpm,
  type MilkdropPreset,
} from "../lib/milkdropPreset"
import type { VizSource } from "../lib/audioSource"
import { ScrambleText } from "./ScrambleText"

type Props = {
  getFrame: () => TrackFrame
  live: boolean
  source: VizSource
  presetSeed: string
  /** Track tempo for motion scale; defaults to ~120 when idle. */
  bpm?: number
  onSourceState?: (source: VizSource, error?: string) => void
  tintRgb: string
  accentRgb: string
  scrambleKey?: string
}

type Visualizer = {
  connectAudio: (node: AudioNode) => void
  loadPreset: (preset: object, blendTime: number) => void
  setRendererSize: (
    width: number,
    height: number,
    opts?: { pixelRatio?: number; textureRatio?: number },
  ) => void
  render: () => void
}

type ButterchurnModule = {
  createVisualizer: (
    audioContext: AudioContext,
    canvas: HTMLCanvasElement,
    opts: {
      width: number
      height: number
      pixelRatio?: number
      textureRatio?: number
    },
  ) => Visualizer
}

type PresetsModule = {
  getPresets: () => Record<string, object>
}

/** CSS size × pixelRatio × textureRatio = internal Milkdrop framebuffer. */
function vizResolution() {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  // Cap overall scale ~3× on retina (2×1.5); 2× on 1× displays.
  const textureRatio = pixelRatio >= 2 ? 1.5 : 2
  return { pixelRatio, textureRatio }
}

function unwrapExport(mod: unknown, key: string) {
  let cur: unknown = mod
  for (let depth = 0; depth < 6; depth += 1) {
    if (cur != null && (typeof cur === "object" || typeof cur === "function")) {
      const hit = (cur as Record<string, unknown>)[key]
      if (typeof hit === "function") return cur
    }
    const next = (cur as { default?: unknown } | null)?.default
    if (next === undefined || next === cur) break
    cur = next
  }
  throw new Error(`${key} is not a function`)
}

const OVERLAY = {
  colorOpacity: 0.42,
  accentOpacity: 0.32,
  multiplyOpacity: 0.14,
} as const

export function MilkdropViz({
  getFrame,
  live,
  source,
  presetSeed,
  bpm = 120,
  onSourceState,
  tintRgb,
  accentRgb,
  scrambleKey,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef(live)
  const sourceRef = useRef(source)
  const frameRef = useRef(getFrame)
  const busRef = useRef<VizAudioBus | null>(null)
  const visualizerRef = useRef<Visualizer | null>(null)
  const presetsRef = useRef<Record<string, object> | null>(null)
  const presetKeysRef = useRef<string[]>([])
  const currentKeyRef = useRef<string | null>(null)
  const appliedSpeedRef = useRef<number | null>(null)
  const onSourceStateRef = useRef(onSourceState)
  const [status, setStatus] = useState<"boot" | "ready" | "error">("boot")
  const [error, setError] = useState("")
  const [presetLabel, setPresetLabel] = useState("")

  liveRef.current = live
  sourceRef.current = source
  frameRef.current = getFrame
  onSourceStateRef.current = onSourceState

  const loadKey = (key: string, blend: number, speed: number) => {
    const visualizer = visualizerRef.current
    const presets = presetsRef.current
    if (!visualizer || !presets) return false
    const raw = presets[key]
    if (!raw) {
      console.warn(`[milkdrop] missing preset: ${key}`)
      return false
    }
    currentKeyRef.current = key
    appliedSpeedRef.current = speed
    visualizer.loadPreset(softenPreset(raw as MilkdropPreset, speed), blend)
    setPresetLabel(key)
    return true
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let disposed = false
    let bus: VizAudioBus | null = null
    let ctx: AudioContext | null = null
    let visualizer: Visualizer | null = null
    let raf = 0
    let resizeObserver: ResizeObserver | undefined
    let onFullscreen: (() => void) | undefined

    const wake = () => {
      if (ctx?.state === "suspended") void ctx.resume()
    }
    window.addEventListener("pointerdown", wake, { once: true })

    const boot = async () => {
      try {
        const [butterchurnMod, presetsMod] = await Promise.all([
          import("butterchurn"),
          import("butterchurn-presets"),
        ])
        if (disposed) return

        const butterchurn = unwrapExport(butterchurnMod, "createVisualizer") as ButterchurnModule
        const presetPack = unwrapExport(presetsMod, "getPresets") as PresetsModule
        const presets = presetPack.getPresets()
        const keys = listPatternPresetKeys(presets)
        if (keys.length === 0) throw new Error("no pattern presets")

        presetsRef.current = presets
        presetKeysRef.current = keys

        await new Promise<void>((resolve) => {
          const tick = () => {
            if (disposed) return
            if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
              resolve()
              return
            }
            requestAnimationFrame(tick)
          }
          tick()
        })
        if (disposed) return

        ctx = new AudioContext({ latencyHint: "interactive" })
        bus = createVizAudioBus(ctx, {
          onCaptureEnded: () => onSourceStateRef.current?.("synth", "share ended"),
        })
        busRef.current = bus
        const { pixelRatio, textureRatio } = vizResolution()
        visualizer = butterchurn.createVisualizer(ctx, canvas, {
          width: canvas.clientWidth,
          height: canvas.clientHeight,
          pixelRatio,
          textureRatio,
        }) as Visualizer
        visualizerRef.current = visualizer

        visualizer.connectAudio(bus.out)

        if (sourceRef.current !== "synth") {
          const result = await bus.setSource(sourceRef.current)
          if (result.ok) onSourceStateRef.current?.(sourceRef.current)
          else onSourceStateRef.current?.("synth", result.error)
        }

        const resize = () => {
          const width = canvas.clientWidth
          const height = canvas.clientHeight
          if (width > 0 && height > 0) {
            const res = vizResolution()
            visualizer?.setRendererSize(width, height, res)
          }
        }
        resize()
        resizeObserver = new ResizeObserver(resize)
        resizeObserver.observe(canvas)

        onFullscreen = () => {
          requestAnimationFrame(resize)
        }
        document.addEventListener("fullscreenchange", onFullscreen)

        const loop = () => {
          if (disposed || !visualizer || !bus) return
          const frame = frameRef.current()
          bus.synth.sync(frame, liveRef.current)
          visualizer.render()
          raf = requestAnimationFrame(loop)
        }
        raf = requestAnimationFrame(loop)
        setStatus("ready")
      } catch (err: unknown) {
        if (disposed) return
        setStatus("error")
        setError(err instanceof Error ? err.message : "viz boot")
      }
    }

    void boot()

    return () => {
      disposed = true
      busRef.current = null
      visualizerRef.current = null
      presetsRef.current = null
      presetKeysRef.current = []
      currentKeyRef.current = null
      appliedSpeedRef.current = null
      window.removeEventListener("pointerdown", wake)
      cancelAnimationFrame(raf)
      resizeObserver?.disconnect()
      if (onFullscreen) document.removeEventListener("fullscreenchange", onFullscreen)
      bus?.dispose()
      void ctx?.close()
    }
  }, [])

  useEffect(() => {
    const visualizer = visualizerRef.current
    const presets = presetsRef.current
    const keys = presetKeysRef.current
    if (!visualizer || !presets || keys.length === 0 || status !== "ready") return

    const key = pickRandomPresetKey(keys, currentKeyRef.current)
    if (!key) return

    const speed = speedFromBpm(bpm)
    const blend = currentKeyRef.current ? 1.5 : 0
    loadKey(key, blend, speed)
    // bpm intentionally omitted: tempo changes re-soften the same preset below
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reshuffle / track only
  }, [presetSeed, status])

  useEffect(() => {
    if (status !== "ready") return
    const key = currentKeyRef.current
    if (!key) return

    const speed = speedFromBpm(bpm)
    const prev = appliedSpeedRef.current
    if (prev != null && Math.abs(prev - speed) < 0.04) return

    loadKey(key, 0.9, speed)
    // loadKey closes over refs; only react to bpm/status
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bpm, status])

  useEffect(() => {
    const bus = busRef.current
    if (!bus || status !== "ready") return
    if (bus.source() === source) return

    void bus.setSource(source).then((result) => {
      if (result.ok) {
        onSourceStateRef.current?.(source)
        return
      }
      onSourceStateRef.current?.("synth", result.error)
    })
  }, [source, status])

  const carrierHint =
    source === "tab"
      ? "tab audio · pcm real de spotify"
      : source === "mic"
        ? live
          ? "mic + synth · room audio + track sync"
          : "mic + synth · room audio + idle carrier"
        : live
          ? "synth carrier · track sync"
          : "synth idle · armá audio real o dale play en spotify"

  const shortPreset =
    presetLabel.length > 42 ? `${presetLabel.slice(0, 40)}…` : presetLabel

  return (
    <div className="relative h-full w-full">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" aria-label="Milkdrop visualizer" />
      <div
        className="pointer-events-none absolute inset-0 mix-blend-color transition-[background-color,opacity] duration-[800ms] ease-in-out"
        style={{
          backgroundColor: `rgb(${tintRgb})`,
          opacity: OVERLAY.colorOpacity,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 mix-blend-soft-light transition-[background-color,opacity] duration-[800ms] ease-in-out"
        style={{
          backgroundColor: `rgb(${accentRgb})`,
          opacity: OVERLAY.accentOpacity,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 mix-blend-multiply transition-[background,opacity] duration-[800ms] ease-in-out"
        style={{
          opacity: OVERLAY.multiplyOpacity,
          background: `radial-gradient(ellipse at 30% 20%, rgb(${tintRgb} / 0.5), transparent 62%), radial-gradient(ellipse at 75% 85%, rgb(${accentRgb} / 0.45), transparent 58%)`,
        }}
      />
      {status === "boot" ? (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] tracking-[0.16em] text-viz-muted uppercase">
          boot RX://MILKDROP…
        </p>
      ) : null}
      {status === "error" ? (
        <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] tracking-[0.12em] text-viz-hot uppercase">
          viz fault · {error || "webgl2?"}
        </p>
      ) : null}
      {status === "ready" ? (
        <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[min(100%,28rem)] flex-col gap-1">
          <ScrambleText
            text={carrierHint}
            scrambleKey={`${scrambleKey ?? "idle"}-${carrierHint}`}
            delay={320}
            className="text-[10px] tracking-[0.14em] text-viz-lime/90 uppercase"
          />
          {shortPreset ? (
            <ScrambleText
              text={shortPreset}
              scrambleKey={`${scrambleKey ?? "idle"}-preset-${shortPreset}`}
              delay={420}
              className="truncate text-[9px] tracking-[0.1em] text-viz-muted/80 uppercase"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

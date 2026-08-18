import { useEffect, useRef, useState } from "react"
import type { TrackFrame } from "../lib/trackWave"
import { createVizAudioBus, type VizAudioBus } from "../lib/vizAudioBus"
import { ScrambleText } from "./ScrambleText"

type Props = {
  getFrame: () => TrackFrame
  live: boolean
  mic: boolean
  onMicState?: (state: "off" | "live" | "denied") => void
  tintRgb?: string
  accentRgb?: string
  scrambleKey?: string
}

type Visualizer = {
  connectAudio: (node: AudioNode) => void
  loadPreset: (preset: object, blendTime: number) => void
  setRendererSize: (width: number, height: number) => void
  render: () => void
}

const PRESET_KEY =
  "Flexi, martin + geiss - dedicated to the sherwin maxawow"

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

export function MilkdropViz({ getFrame, live, mic, onMicState, tintRgb, accentRgb, scrambleKey }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef(live)
  const micRef = useRef(mic)
  const frameRef = useRef(getFrame)
  const busRef = useRef<VizAudioBus | null>(null)
  const onMicStateRef = useRef(onMicState)
  const [status, setStatus] = useState<"boot" | "ready" | "error">("boot")
  const [error, setError] = useState("")

  liveRef.current = live
  micRef.current = mic
  frameRef.current = getFrame
  onMicStateRef.current = onMicState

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
        const preset = presets[PRESET_KEY] ?? Object.values(presets)[0]
        if (!preset) throw new Error("no presets")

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

        ctx = new AudioContext()
        bus = createVizAudioBus(ctx)
        busRef.current = bus
        visualizer = butterchurn.createVisualizer(ctx, canvas, {
          width: canvas.clientWidth,
          height: canvas.clientHeight,
          pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          textureRatio: 1,
        }) as Visualizer

        visualizer.connectAudio(bus.out)
        visualizer.loadPreset(preset, 0)

        if (micRef.current) {
          const micResult = await bus.setMic(true)
          if (micResult.ok) onMicStateRef.current?.("live")
          else onMicStateRef.current?.("denied")
        }

        const resize = () => {
          const width = canvas.clientWidth
          const height = canvas.clientHeight
          if (width > 0 && height > 0) {
            visualizer?.setRendererSize(width, height)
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
      window.removeEventListener("pointerdown", wake)
      cancelAnimationFrame(raf)
      resizeObserver?.disconnect()
      if (onFullscreen) document.removeEventListener("fullscreenchange", onFullscreen)
      bus?.dispose()
      void ctx?.close()
    }
  }, [])

  useEffect(() => {
    const bus = busRef.current
    if (!bus || status !== "ready") return

    void bus.setMic(mic).then((result) => {
      if (result.ok) {
        onMicStateRef.current?.(mic ? "live" : "off")
        return
      }
      onMicStateRef.current?.("denied")
    })
  }, [mic, status])

  const carrierHint = mic
    ? live
      ? "mic + synth · room audio + track sync"
      : "mic + synth · room audio + idle carrier"
    : live
      ? "synth carrier · track sync"
      : "synth idle · arm mic or play on spotify"

  return (
    <div className="relative h-full w-full">
      <canvas ref={canvasRef} className="block h-full w-full" aria-label="Milkdrop visualizer" />
      {tintRgb ? (
        <>
          <div
            className="pointer-events-none absolute inset-0 mix-blend-color opacity-[0.52] transition-[background-color] duration-700"
            style={{ backgroundColor: `rgb(${tintRgb})` }}
          />
          {accentRgb ? (
            <div
              className="pointer-events-none absolute inset-0 mix-blend-soft-light opacity-[0.38] transition-[background-color] duration-700"
              style={{ backgroundColor: `rgb(${accentRgb})` }}
            />
          ) : null}
          <div
            className="pointer-events-none absolute inset-0 mix-blend-multiply opacity-[0.18] transition-[background-color] duration-700"
            style={{
              background: `radial-gradient(ellipse at 30% 20%, rgb(${tintRgb} / 0.5), transparent 62%), radial-gradient(ellipse at 75% 85%, rgb(${accentRgb ?? tintRgb} / 0.45), transparent 58%)`,
            }}
          />
        </>
      ) : null}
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
        <ScrambleText
          text={carrierHint}
          scrambleKey={`${scrambleKey ?? "idle"}-${carrierHint}`}
          delay={320}
          className="pointer-events-none absolute bottom-3 left-3 text-[10px] tracking-[0.14em] text-viz-lime/90 uppercase"
        />
      ) : null}
    </div>
  )
}

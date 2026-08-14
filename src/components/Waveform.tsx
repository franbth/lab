import { useEffect, useRef } from "react"
import { animate, createTimer, createScope } from "animejs"
import { emitWave, onWave, sampleWave, signal } from "../lib/waveBus"
import { ensureTone, syncTone } from "../lib/toneEngine"
import { WAVE_PRESETS } from "../lib/presets"

export function Waveform() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const scope = createScope({ root: canvas.parentElement ?? document.documentElement }).add(() => {
      const apply = (kind: keyof typeof WAVE_PRESETS, duration: number, ease: string) => {
        if (signal.manual) return
        const preset = WAVE_PRESETS[kind]
        animate(signal, {
          amp: preset.amp,
          freq: preset.freq,
          noise: preset.noise,
          duration,
          ease,
          composition: "blend",
        })
      }

      const offWave = onWave((event) => {
        if (signal.manual) return
        if (event.kind === "commit") {
          apply("commit", 160, "out(3)")
          animate(signal, {
            amp: WAVE_PRESETS.idle.amp,
            freq: WAVE_PRESETS.idle.freq,
            noise: WAVE_PRESETS.idle.noise,
            duration: 700,
            delay: 160,
            ease: "inOut(2)",
            composition: "blend",
          })
          return
        }
        if (event.kind === "boot") {
          apply("boot", 280, "out(3)")
          animate(signal, {
            amp: WAVE_PRESETS.idle.amp,
            freq: WAVE_PRESETS.idle.freq,
            noise: WAVE_PRESETS.idle.noise,
            duration: 1100,
            delay: 400,
            ease: "inOut(2)",
            composition: "blend",
          })
          return
        }
        apply(event.kind, 220, "out(2)")
      })

      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const width = canvas.clientWidth
        const height = canvas.clientHeight
        canvas.width = Math.floor(width * dpr)
        canvas.height = Math.floor(height * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      resize()
      window.addEventListener("resize", resize)

      createTimer({
        frameRate: 60,
        onUpdate: () => {
          signal.phase += 0.045
          syncTone()
          const width = canvas.clientWidth
          const height = canvas.clientHeight
          ctx.clearRect(0, 0, width, height)
          ctx.strokeStyle = "#ff6a00"
          ctx.lineWidth = 1.5
          ctx.globalAlpha = 0.35 + signal.intensity * 0.65
          ctx.shadowColor = "#ff6a00"
          ctx.shadowBlur = 8
          ctx.beginPath()
          const mid = height / 2
          for (let x = 0; x <= width; x += 2) {
            const y = mid + sampleWave(x, width)
            if (x === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()
          ctx.globalAlpha = 1
        },
      })

      return () => {
        offWave()
        window.removeEventListener("resize", resize)
      }
    })

    emitWave("idle")
    window.addEventListener("pointerdown", () => { void ensureTone() }, { once: true })

    return () => {
      scope.revert()
    }
  }, [])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-16 border-t border-phos/25 bg-void/80">
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  )
}

import { useEffect, useRef } from "react"
import { createScope, createTimer } from "animejs"
import {
  injectTrackToBus,
  sampleTrackWave,
  type TrackFrame,
} from "../lib/trackWave"

type Props = {
  getFrame: () => TrackFrame
}

export function TrackWave({ getFrame }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const scope = createScope({ root: canvas.parentElement ?? document.documentElement }).add(() => {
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
          const frame = getFrame()
          injectTrackToBus(frame)
          const width = canvas.clientWidth
          const height = canvas.clientHeight
          ctx.fillStyle = "#0a0a0a"
          ctx.fillRect(0, 0, width, height)

          ctx.strokeStyle = "rgba(255,106,0,0.16)"
          ctx.lineWidth = 1
          ctx.shadowBlur = 0
          for (let i = 1; i < 8; i += 1) {
            const gx = (width / 8) * i
            const gy = (height / 8) * i
            ctx.beginPath()
            ctx.moveTo(gx, 0)
            ctx.lineTo(gx, height)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(0, gy)
            ctx.lineTo(width, gy)
            ctx.stroke()
          }

          const mid = height / 2
          const ampMul = (height * 0.42) / 48
          ctx.strokeStyle = "#ff6a00"
          ctx.lineWidth = frame.playing ? 1.6 : 1.1
          ctx.globalAlpha = frame.playing ? 0.95 : 0.4
          ctx.shadowColor = "#ff6a00"
          ctx.shadowBlur = frame.playing ? 10 : 4
          ctx.beginPath()
          for (let x = 0; x <= width; x += 2) {
            const y = mid + sampleTrackWave(x, width, frame) * ampMul
            if (x === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()

          if (frame.voice && frame.durationMs > 0) {
            const t = Math.min(1, frame.progressMs / frame.durationMs)
            const px = t * width
            ctx.globalAlpha = 0.55
            ctx.shadowBlur = 0
            ctx.strokeStyle = "rgba(255,138,26,0.7)"
            ctx.beginPath()
            ctx.moveTo(px, 8)
            ctx.lineTo(px, height - 8)
            ctx.stroke()
          }

          ctx.globalAlpha = 1
          ctx.shadowBlur = 0
        },
      })

      return () => {
        window.removeEventListener("resize", resize)
      }
    })

    return () => scope.revert()
  }, [getFrame])

  return <canvas ref={canvasRef} className="h-full w-full" />
}

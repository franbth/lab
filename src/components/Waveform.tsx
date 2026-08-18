import { useEffect } from "react"
import { animate, createScope, createTimer } from "animejs"
import { emitWave, onWave, signal } from "../lib/waveBus"
import { ensureTone, syncTone } from "../lib/toneEngine"
import { WAVE_PRESETS } from "../lib/presets"

/** Drives the shared wave signal (CRT + tone). No footer canvas. */
export function Waveform() {
  useEffect(() => {
    const scope = createScope({ root: document.documentElement }).add(() => {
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

      createTimer({
        frameRate: 60,
        onUpdate: () => {
          signal.phase += 0.045
          syncTone()
        },
      })

      return offWave
    })

    emitWave("idle")
    window.addEventListener(
      "pointerdown",
      () => {
        void ensureTone()
      },
      { once: true },
    )

    return () => {
      scope.revert()
    }
  }, [])

  return null
}

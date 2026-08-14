import { useEffect, useRef } from "react"
import { animate, createScope, scrambleText, stagger } from "animejs"
import { emitWave } from "../lib/waveBus"

const LINES = [
  { id: "l0", text: "SYS.OK" },
  { id: "l1", text: "CH.SIGNAL locked" },
  { id: "l2", text: "FRANCISCO — software / lab / analog" },
  { id: "l3", text: "awaiting uplink_" },
]

export function BootSequence() {
  const rootRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    emitWave("boot")

    const scope = createScope({ root }).add(() => {
      const nodes = root.querySelectorAll<HTMLElement>("[data-boot]")
      animate(nodes, {
        textContent: scrambleText({
          text: (el) => (el instanceof HTMLElement ? (el.dataset.boot ?? "") : ""),
          chars: "uppercase",
          cursor: "_",
        }),
        delay: stagger(160),
        duration: 900,
        ease: "linear",
      })
    })

    return () => scope.revert()
  }, [])

  return (
    <section ref={rootRef} className="px-4 py-16 md:px-8 md:py-24">
      <p className="mb-6 text-[11px] tracking-[0.22em] text-phos uppercase">BOOT</p>
      <ul className="space-y-2 text-sm text-ink md:text-base">
        {LINES.map((line) => (
          <li key={line.id} data-boot={line.text} className="min-h-[1.4em]" />
        ))}
      </ul>
      <p className="mt-8 max-w-xl text-sm leading-relaxed text-muted">
        Lab personal. Experimentos de software ahora; fotografía analógica cuando el cuarto
        oscuro tenga luz. Nada de portfolio corporativo — una señal, un instrumento, un índice.
      </p>
    </section>
  )
}

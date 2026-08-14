import { useEffect, useRef } from "react"
import { animate, createScope, stagger } from "animejs"
import { emitWave } from "../lib/waveBus"

const EXPERIMENTS = [
  {
    ch: "01",
    title: "mindreader",
    blurb: "clasificador de intenciones en español",
    href: "https://github.com/franbth/mindreader",
  },
  {
    ch: "02",
    title: "clasificador-marcas-autos",
    blurb: "CNN → ResNet → fine-tune, API + Docker",
    href: "https://github.com/franbth/clasificador-marcas-autos",
  },
  {
    ch: "03",
    title: "machineLearning",
    blurb: "algoritmos sklearn en consola",
    href: "https://github.com/franbth/machineLearning",
  },
  {
    ch: "04",
    title: "api-users-jwt",
    blurb: "API de usuarios con JWT",
    href: "https://github.com/franbth/api-users-jwt",
  },
]

export function LabIndex() {
  const rootRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const scope = createScope({ root }).add(() => {
      animate(".lab-row", {
        opacity: [0, 1],
        y: [16, 0],
        delay: stagger(90),
        duration: 520,
        ease: "out(3)",
      })
    })

    return () => scope.revert()
  }, [])

  return (
    <section ref={rootRef} className="px-4 py-12 md:px-8 md:py-16">
      <p className="mb-6 text-[11px] tracking-[0.22em] text-phos uppercase">LAB</p>
      <ul className="divide-y divide-line border-y border-line">
        {EXPERIMENTS.map((item) => (
          <li key={item.ch} className="lab-row opacity-0">
            <a
              href={item.href}
              target="_blank"
              rel="noreferrer"
              className="grid grid-cols-[3rem_1fr] items-baseline gap-3 py-4 text-sm transition-colors hover:text-phos-hot md:grid-cols-[3rem_minmax(0,18rem)_1fr]"
              onMouseEnter={() => emitWave("hover")}
              onMouseLeave={() => emitWave("idle")}
              onClick={() => emitWave("commit")}
            >
              <span className="text-phos">{item.ch}</span>
              <span className="text-ink">{item.title}</span>
              <span className="col-span-2 text-muted md:col-span-1">{item.blurb}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

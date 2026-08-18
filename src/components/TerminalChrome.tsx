import { useEffect, useRef, useState } from "react"
import { routeHref, type AppRoute } from "../lib/route"

const CLOCK = { hour: "00", min: "00", sec: "00" }

function pad(n: number) {
  return n.toString().padStart(2, "0")
}

type Props = {
  route: AppRoute
}

export function TerminalChrome({ route }: Props) {
  const [clock, setClock] = useState(CLOCK)
  const [hot, setHot] = useState(false)
  const idleRef = useRef(0)
  const isTuner = route === "tuner"

  useEffect(() => {
    const tick = () => {
      const now = new Date()
      setClock({
        hour: pad(now.getHours()),
        min: pad(now.getMinutes()),
        sec: pad(now.getSeconds()),
      })
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    const bump = () => {
      setHot(true)
      window.clearTimeout(idleRef.current)
      idleRef.current = window.setTimeout(() => setHot(false), 900)
    }
    window.addEventListener("scroll", bump, { passive: true })
    window.addEventListener("pointerdown", bump)
    return () => {
      window.removeEventListener("scroll", bump)
      window.removeEventListener("pointerdown", bump)
      window.clearTimeout(idleRef.current)
    }
  }, [])

  const navLink = (target: AppRoute, label: string) => {
    const active = route === target
    if (isTuner) {
      return (
        <a
          href={routeHref(target)}
          className={
            active
              ? "text-viz-lime"
              : "text-viz-muted transition-colors hover:text-viz-ink"
          }
        >
          {label}
        </a>
      )
    }
    return (
      <a
        href={routeHref(target)}
        className={
          active
            ? "text-phos-hot"
            : "text-muted transition-colors hover:text-phos"
        }
      >
        {label}
      </a>
    )
  }

  return (
    <header
      className={
        isTuner
          ? "viz-chrome sticky top-0 z-40 flex items-center justify-between gap-4 border-b border-viz-glass/40 bg-viz-void/75 px-4 py-2 text-[11px] tracking-[0.18em] uppercase backdrop-blur-md"
          : "crt-glow sticky top-0 z-40 flex items-center justify-between gap-4 border-b border-phos/30 bg-void/90 px-4 py-2 text-[11px] tracking-[0.18em] text-phos uppercase"
      }
    >
      <div className="flex items-center gap-4">
        <span className={isTuner ? "text-viz-hot" : undefined}>
          {isTuner ? "RX://TUNER" : "TERM://SIGNAL"}
        </span>
        <nav className="flex items-center gap-3">
          {navLink("signal", "SIGNAL")}
          <span className={isTuner ? "text-viz-glass" : "text-line"}>/</span>
          {navLink("tuner", "TUNER")}
        </nav>
      </div>
      <span
        className={
          isTuner
            ? hot
              ? "hidden text-viz-lime sm:inline"
              : "hidden text-viz-muted sm:inline"
            : "hidden text-muted sm:inline"
        }
      >
        {isTuner ? "CH.05 MILKDROP" : "CH.00 LAB"}
      </span>
      <span
        className={
          isTuner
            ? hot
              ? "text-viz-lime"
              : "text-viz-hot"
            : hot
              ? "text-phos-hot"
              : "text-phos"
        }
      >
        {hot ? "CARRIER HOT" : "CARRIER IDLE"} · {clock.hour}:{clock.min}:
        {clock.sec}
      </span>
    </header>
  )
}

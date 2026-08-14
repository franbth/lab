import { useEffect, useRef, useState } from "react"

const CLOCK = { hour: "00", min: "00", sec: "00" }

function pad(n: number) {
  return n.toString().padStart(2, "0")
}

export function TerminalChrome() {
  const [clock, setClock] = useState(CLOCK)
  const [hot, setHot] = useState(false)
  const idleRef = useRef(0)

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

  return (
    <header className="crt-glow sticky top-0 z-40 flex items-center justify-between gap-4 border-b border-phos/30 bg-void/90 px-4 py-2 text-[11px] tracking-[0.18em] text-phos uppercase">
      <span>TERM://SIGNAL</span>
      <span className="hidden text-muted sm:inline">CH.00 LAB</span>
      <span className={hot ? "text-phos-hot" : "text-phos"}>
        {hot ? "SIGNAL HOT" : "SIGNAL IDLE"} · {clock.hour}:{clock.min}:{clock.sec}
      </span>
    </header>
  )
}

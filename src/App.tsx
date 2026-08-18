import { useEffect, useState } from "react"
import { TerminalChrome } from "./components/TerminalChrome"
import { Waveform } from "./components/Waveform"
import {
  ensureTunerForOAuthCallback,
  parseRoute,
  type AppRoute,
} from "./lib/route"
import { SignalPage } from "./pages/SignalPage"
import { TunerPage } from "./pages/TunerPage"

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute())
  const isTuner = route === "tuner"

  useEffect(() => {
    ensureTunerForOAuthCallback()
    setRoute(parseRoute())

    const onHash = () => setRoute(parseRoute())
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])

  return (
    <div
      className={
        isTuner
          ? "relative min-h-svh bg-viz-void text-viz-ink"
          : "relative min-h-svh bg-void text-ink"
      }
    >
      <div
        className={
          isTuner
            ? "scanlines-viz pointer-events-none fixed inset-0 z-50"
            : "scanlines pointer-events-none fixed inset-0 z-50"
        }
      />
      <TerminalChrome route={route} />
      <main>{isTuner ? <TunerPage /> : <SignalPage />}</main>
      {!isTuner ? <Waveform /> : null}
    </div>
  )
}

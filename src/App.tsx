import { BootSequence } from "./components/BootSequence"
import { DarkroomStub } from "./components/DarkroomStub"
import { LabIndex } from "./components/LabIndex"
import { Oscilloscope } from "./components/Oscilloscope"
import { TerminalChrome } from "./components/TerminalChrome"
import { Tuner } from "./components/Tuner"
import { Uplink } from "./components/Uplink"
import { Waveform } from "./components/Waveform"

export default function App() {
  return (
    <div className="relative min-h-svh bg-void text-ink">
      <div className="scanlines pointer-events-none fixed inset-0 z-50" />
      <TerminalChrome />
      <main>
        <Oscilloscope />
        <BootSequence />
        <LabIndex />
        <Tuner />
        <DarkroomStub />
        <Uplink />
      </main>
      <Waveform />
    </div>
  )
}

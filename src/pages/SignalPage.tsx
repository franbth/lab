import { BootSequence } from "../components/BootSequence"
import { DarkroomStub } from "../components/DarkroomStub"
import { LabIndex } from "../components/LabIndex"
import { Oscilloscope } from "../components/Oscilloscope"
import { Uplink } from "../components/Uplink"

export function SignalPage() {
  return (
    <>
      <Oscilloscope />
      <BootSequence />
      <LabIndex />
      <DarkroomStub />
      <Uplink />
    </>
  )
}

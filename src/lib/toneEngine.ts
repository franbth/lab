import * as Tone from "tone"
import { signal, type WaveShape } from "./waveBus"

const TONE_TYPE: Record<WaveShape, "sine" | "square" | "triangle" | "sawtooth"> = {
  sine: "sine",
  square: "square",
  triangle: "triangle",
  saw: "sawtooth",
}

type Omni = InstanceType<typeof Tone.OmniOscillator>
type OscType = Omni["type"]

let osc: Omni | null = null
let noise: Tone.Noise | null = null
let output: Tone.Gain | null = null
let started = false
let starting: Promise<void> | null = null
let audible = false

const audListeners = new Set<() => void>()

export function isToneLive() {
  return started
}

export function isToneAudible() {
  return audible
}

export function onToneAudible(listener: () => void) {
  audListeners.add(listener)
  return () => {
    audListeners.delete(listener)
  }
}

function notifyAud() {
  for (const listener of audListeners) listener()
}

export function ensureTone() {
  if (started) return Promise.resolve()
  if (starting) return starting
  starting = boot()
  return starting
}

export async function setToneAudible(on: boolean) {
  if (on) await ensureTone()
  audible = on
  syncTone()
  notifyAud()
}

export async function toggleToneAudible() {
  await setToneAudible(!audible)
  return audible
}

async function boot() {
  await Tone.start()
  const gain = new Tone.Gain(0)
  gain.toDestination()

  const oscillator = new Tone.OmniOscillator({
    type: "sine",
    frequency: 220,
  })
  const hiss = new Tone.Noise("white")
  hiss.volume.value = -Infinity

  oscillator.connect(gain)
  hiss.connect(gain)
  oscillator.start()
  hiss.start()

  output = gain
  osc = oscillator
  noise = hiss
  started = true
  syncTone()
}

function resolveType(): OscType {
  const fat = signal.harmonics >= 1.2
  if (signal.shape === "square") return fat ? "fatsquare" : "pulse"
  const base = TONE_TYPE[signal.shape]
  return (fat ? `fat${base}` : base) as OscType
}

export function syncTone() {
  if (!osc || !noise) return

  const live = Boolean(audible && signal.connected && signal.coupling !== 0)
  const nextType = resolveType()
  if (osc.type !== nextType) osc.type = nextType

  const hz = 110 + ((signal.freq - 0.005) / 0.05) * 330
  osc.frequency.value = Math.min(880, Math.max(55, hz))

  const width = osc.width
  if (width) width.value = 0.5

  if (output) output.gain.value = audible ? 0.16 : 0

  noise.volume.value = live
    ? -42 + signal.noise * 20 + (signal.extTrig ? 10 : 0) + (signal.compensate > 0 ? 6 : 0)
    : -Infinity

  osc.volume.value = live ? -8 + (signal.amp / 48) * 4 : -Infinity
}

export function getOutput() {
  return output
}

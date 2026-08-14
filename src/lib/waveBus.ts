export type WaveKind = "idle" | "boot" | "hover" | "type" | "commit"
export type WaveShape = "sine" | "square" | "triangle" | "saw"
export type Coupling = 0 | 1 | 2

export type WaveEvent = { kind: WaveKind }

type Listener = (event: WaveEvent) => void

const listeners = new Set<Listener>()

export const signal = {
  amp: 12,
  freq: 0.018,
  noise: 0.12,
  phase: 0,
  harmonics: 0,
  vPos: 0,
  hPos: 0,
  intensity: 0.85,
  focus: 1,
  trigger: 0,
  triggerHold: false,
  shape: "sine" as WaveShape,
  coupling: 2 as Coupling,
  power: 1,
  beam: 1,
  connected: true,
  probe: 1,
  compensate: 0,
  extTrig: false,
  manual: false,
}

function fadeHarmonic(harmonics: number, index: number) {
  return Math.min(Math.max(harmonics - index, 0), 1)
}

function wrap01(value: number) {
  return ((value % 1) + 1) % 1
}

function oscillator(w: number) {
  if (signal.shape === "square") {
    return wrap01(w / (Math.PI * 2)) < 0.5 ? 1 : -1
  }
  if (signal.shape === "saw") {
    return 2 * wrap01(w / (Math.PI * 2)) - 1
  }
  if (signal.shape === "triangle") {
    const t = wrap01(w / (Math.PI * 2))
    return 4 * Math.abs(t - 0.5) - 1
  }
  const h = signal.harmonics
  let y = Math.sin(w)
  y += fadeHarmonic(h, 0) * 0.85 * Math.sin(2 * w)
  y += fadeHarmonic(h, 1) * 0.55 * Math.sin(3 * w)
  y += fadeHarmonic(h, 2) * 0.4 * Math.sin(4 * w)
  y += fadeHarmonic(h, 3) * 0.28 * Math.sin(5 * w)
  return y
}

export function waveCycles() {
  return 2.4 + ((signal.freq - 0.005) / 0.05) * 7.2
}

function rawWaveCore(t: number, cycles: number) {
  const w = t * Math.PI * 2 * cycles + signal.phase
  let y = oscillator(w)
  if (signal.compensate > 0) {
    const ring = Math.exp(-2.6 * Math.abs(Math.cos(w)))
    y += signal.compensate * 0.42 * Math.sin(w * 9) * ring
  }
  return y
}

let triggerLock = 0
let triggerCacheKey = ""

function triggerKey(cycles: number) {
  return [
    cycles.toFixed(6),
    signal.phase.toFixed(4),
    signal.trigger.toFixed(4),
    signal.shape,
    signal.compensate,
    signal.harmonics,
    signal.coupling,
  ].join("|")
}

function computeTriggerLock(cycles: number) {
  if (signal.coupling === 0) return 0

  const level = signal.trigger
  const steps = 640
  let prevT = 0
  let prevY = rawWaveCore(0, cycles)

  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const y = rawWaveCore(t, cycles)
    if (prevY < level && y >= level) {
      const dy = y - prevY
      const frac = dy === 0 ? 0 : (level - prevY) / dy
      let lock = prevT + (t - prevT) * frac
      if (signal.extTrig) lock += (Math.random() - 0.5) * 0.006
      return lock
    }
    prevY = y
    prevT = t
  }

  return 0
}

function ensureTriggerLock(cycles: number) {
  const key = triggerKey(cycles)
  if (key === triggerCacheKey) return triggerLock
  triggerCacheKey = key
  triggerLock = computeTriggerLock(cycles)
  return triggerLock
}

export function engageTriggerHold() {
  signal.triggerHold = true
  triggerCacheKey = ""
}

/** Shared sample for the footer wave and the CRT. `x` is pixels, `width` is the full trace width. */
export function sampleWave(x: number, width: number, ampMul = 1) {
  if (signal.coupling === 0) return 0
  if (width <= 0) return 0

  const live = signal.connected ? 1 : 0.07
  const cycles = waveCycles()
  const lock = signal.triggerHold ? ensureTriggerLock(cycles) : 0
  const t = wrap01(lock + x / width + signal.hPos * 0.25)
  const w = t * Math.PI * 2 * cycles + signal.phase
  let y = oscillator(w)
  if (signal.compensate > 0) {
    const ring = Math.exp(-2.6 * Math.abs(Math.cos(w)))
    y += signal.compensate * 0.42 * Math.sin(w * 9) * ring
  }
  const jitter = signal.extTrig ? 2.3 : 1
  const n = (Math.sin(t * 48 + signal.phase * 2.2) * 0.5 + 0.5) * signal.noise * jitter
  y += (n - signal.noise / 2) * 0.35
  return y * signal.amp * ampMul * signal.probe * live
}

export type CrtWarp = {
  h: number
  v: number
  alpha: number
  blur: number
  hot: number
}

/** Trace-only CRT collapse: picture → line → center dot. Graticule stays full size. */
export function crtWarp(beam = signal.beam): CrtWarp {
  const b = Math.min(1, Math.max(0, beam))
  if (b <= 0.002) return { h: 0, v: 0, alpha: 0, blur: 0, hot: 0 }
  if (b < 0.16) {
    const t = b / 0.16
    return { h: 0.016 + t * 0.028, v: 0.028, alpha: t, blur: 22 + t * 8, hot: 1 }
  }
  if (b < 0.42) {
    const t = (b - 0.16) / 0.26
    return { h: 0.044 + t * 0.956, v: 0.032, alpha: 1, blur: 16, hot: 1 }
  }
  const t = (b - 0.42) / 0.58
  const s = t * t * (3 - 2 * t)
  return {
    h: 1,
    v: Math.max(0.032, s),
    alpha: 1,
    blur: (1 - signal.focus) * 16,
    hot: Math.max(0, 1 - s * 1.15),
  }
}

/** Graticule is etched on the glass — always on screen, never tied to power or beam. */
export function crtGridAlpha() {
  return 0.1 + signal.intensity * 0.16
}

export function emitWave(kind: WaveKind) {
  const event: WaveEvent = { kind }
  for (const listener of listeners) listener(event)
}

export function onWave(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

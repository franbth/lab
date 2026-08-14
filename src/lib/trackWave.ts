import { signal, type WaveShape } from "./waveBus"

const SHAPES: WaveShape[] = ["sine", "triangle", "saw", "square"]
const TEMPOS = [76, 84, 92, 100, 108, 116, 124, 128, 136, 148, 160]

export type TrackVoice = {
  seed: string
  bpm: number
  shape: WaveShape
  harmonics: number
  amp: number
  noise: number
  freq: number
  bars: number
  compensate: number
}

export type TrackFrame = {
  voice: TrackVoice | null
  progressMs: number
  durationMs: number
  playing: boolean
}

export const tunerBus = {
  couple: true,
}

let busHeld = false

function hash32(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function wrap01(value: number) {
  return ((value % 1) + 1) % 1
}

export function voiceFromTrack(id: string, durationMs: number, popularity: number): TrackVoice {
  const rand = mulberry(hash32(id))
  const energy = Math.min(1, Math.max(0.15, popularity / 100))
  const minutes = Math.max(0.5, durationMs / 60000)

  return {
    seed: id,
    bpm: TEMPOS[Math.floor(rand() * TEMPOS.length)]!,
    shape: SHAPES[Math.floor(rand() * SHAPES.length)]!,
    harmonics: 0.4 + rand() * 2.4 * energy,
    amp: 14 + energy * 28,
    noise: 0.08 + rand() * 0.22,
    freq: 0.012 + (1 / minutes) * 0.01 + rand() * 0.018,
    bars: 3.2 + rand() * 4.4,
    compensate: rand() * 0.55 * energy,
  }
}

function oscillator(w: number, voice: TrackVoice) {
  const t = wrap01(w / (Math.PI * 2))
  if (voice.shape === "square") return t < 0.5 ? 1 : -1
  if (voice.shape === "saw") return 2 * t - 1
  if (voice.shape === "triangle") return 4 * Math.abs(t - 0.5) - 1
  const h = voice.harmonics
  let y = Math.sin(w)
  y += Math.min(h, 1) * 0.8 * Math.sin(2 * w)
  y += Math.min(Math.max(h - 1, 0), 1) * 0.5 * Math.sin(3 * w)
  y += Math.min(Math.max(h - 2, 0), 1) * 0.32 * Math.sin(5 * w)
  return y
}

function sectionGain(t: number, seed: string) {
  const rand = mulberry(hash32(`${seed}:form`))
  const n = 6
  const pts = Array.from({ length: n }, () => 0.35 + rand() * 0.65)
  pts[0] = 0.28 + rand() * 0.2
  pts[n - 1] = 0.22 + rand() * 0.18
  const x = t * (n - 1)
  const i = Math.min(n - 2, Math.floor(x))
  const f = x - i
  const s = f * f * (3 - 2 * f)
  return pts[i]! + (pts[i + 1]! - pts[i]!) * s
}

export function sampleTrackWave(x: number, width: number, frame: TrackFrame) {
  if (width <= 0) return 0
  const nx = x / width
  const voice = frame.voice
  if (!voice) {
    return Math.sin(nx * Math.PI * 8 + frame.progressMs * 0.002) * 3.2
  }

  const t = frame.durationMs > 0 ? Math.min(1, frame.progressMs / frame.durationMs) : 0
  const beats = (frame.progressMs / 60000) * voice.bpm
  const beatFrac = beats - Math.floor(beats)
  const kick = Math.exp(-beatFrac * 7.2)
  const bar = Math.exp(-((beats * 0.25) % 1) * 3.4)

  const w = (t * voice.bars * 18 + nx * voice.bars) * Math.PI * 2
  let y = oscillator(w, voice)
  if (voice.compensate > 0) {
    const ring = Math.exp(-2.2 * Math.abs(Math.cos(w)))
    y += voice.compensate * 0.4 * Math.sin(w * 9) * ring
  }
  const hiss = Math.sin(nx * 56 + t * 40) * voice.noise * 0.28
  y += hiss
  y *= 0.38 + 0.62 * sectionGain(t, voice.seed)
  y *= 0.52 + 0.48 * kick
  y += bar * 0.18 * Math.sin(nx * Math.PI)
  if (!frame.playing) y *= 0.22
  return y * voice.amp
}

export function injectTrackToBus(frame: TrackFrame) {
  const voice = frame.voice
  if (!tunerBus.couple || !voice || !frame.playing) {
    if (busHeld) releaseBus()
    return
  }

  const t = frame.durationMs > 0 ? frame.progressMs / frame.durationMs : 0
  const beats = (frame.progressMs / 60000) * voice.bpm
  const kick = Math.exp(-(beats % 1) * 7.2)

  busHeld = true
  signal.manual = true
  signal.shape = voice.shape
  signal.harmonics = voice.harmonics
  signal.freq = voice.freq
  signal.noise = voice.noise * (0.7 + kick * 0.6)
  signal.amp = voice.amp * (0.55 + 0.45 * sectionGain(t, voice.seed)) * (0.7 + kick * 0.55)
  signal.compensate = voice.compensate
}

export function releaseBus() {
  if (!busHeld) return
  busHeld = false
  signal.manual = false
  signal.amp = 12
  signal.freq = 0.018
  signal.noise = 0.12
  signal.harmonics = 0
  signal.compensate = 0
  signal.shape = "sine"
}

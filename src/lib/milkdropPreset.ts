type PresetBaseVals = Record<string, number>

export type MilkdropPreset = {
  baseVals?: PresetBaseVals
  shapes?: Array<{ baseVals?: PresetBaseVals }>
  waves?: Array<{ baseVals?: PresetBaseVals }>
  frame_eqs_str?: string
  pixel_eqs_str?: string
  init_eqs_str?: string
  warp?: unknown
  comp?: unknown
  [key: string]: unknown
}

function num(base: PresetBaseVals, key: string, fallback: number) {
  const value = base[key]
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function enabledCount(items: Array<{ baseVals?: PresetBaseVals }> | undefined) {
  if (!items?.length) return 0
  let n = 0
  for (const item of items) {
    if (item.baseVals?.enabled === 1) n += 1
  }
  return n
}

function shaderLen(preset: MilkdropPreset) {
  const warp = typeof preset.warp === "string" ? preset.warp : ""
  const comp = typeof preset.comp === "string" ? preset.comp : ""
  return warp.length + comp.length
}

/**
 * Drop wash / gradient-only presets that lack real spatial or custom geometry.
 * Tuned to keep ~80 of the default 100-pack.
 */
export function isPatternPreset(preset: MilkdropPreset): boolean {
  const frame = preset.frame_eqs_str ?? ""
  const pixel = preset.pixel_eqs_str ?? ""
  const shapesOn = enabledCount(preset.shapes)
  const wavesOn = enabledCount(preset.waves)
  const shader = shaderLen(preset)
  const waveA = num(preset.baseVals ?? {}, "wave_a", 0)
  const frameKillWave = /a\.wave_a\s*=\s*0/.test(frame)
  const frameSpatial = /a\.(zoom|rot|dx|dy|sx|sy|cx|cy)\s*[+-]?=/.test(frame)
  const pixelSpatial = /\b(rad|ang)\b/.test(pixel)

  if (shapesOn >= 1 && (pixel.length > 0 || shader > 200 || frame.length > 80)) return true
  if (wavesOn >= 1 && shader + pixel.length > 100) return true
  if (pixelSpatial && pixel.length >= 200) return true
  if (shader >= 1200) return true
  if (frameSpatial && (pixel.length >= 80 || shader >= 600 || shapesOn + wavesOn >= 1)) return true
  if (waveA > 0.2 && !frameKillWave && pixelSpatial) return true
  return false
}

export function listPatternPresetKeys(presets: Record<string, MilkdropPreset | object>): string[] {
  return Object.keys(presets).filter((key) => isPatternPreset(presets[key] as MilkdropPreset))
}

/** Map track tempo to Milkdrop motion scale (1 ≈ 140 BPM — typical tracks sit below). */
export function speedFromBpm(bpm: number): number {
  const safe = Number.isFinite(bpm) && bpm > 0 ? bpm : 120
  return clamp(safe / 140, 0.28, 0.95)
}

/**
 * Tame aggressive Milkdrop presets. `speed` < 1 slows geometric motion
 * (slow tracks); values are clamped for safety.
 */
export function softenPreset(preset: MilkdropPreset, speed = 1): MilkdropPreset {
  const s = clamp(speed, 0.2, 1)
  const base = { ...(preset.baseVals ?? {}) }

  const decay = num(base, "decay", 0.96)
  const decayFloor = 0.988 + (1 - s) * 0.007
  base.decay = Math.min(0.996, Math.max(decay, decay * 0.25 + 0.75 * decayFloor))

  base.warp = num(base, "warp", 0.01) * 0.18 * s

  const waveSmooth = num(base, "wave_smoothing", 0.5)
  base.wave_smoothing = Math.min(0.94, Math.max(waveSmooth, 0.82 + (1 - s) * 0.1))

  const mvL = num(base, "mv_l", 1)
  if (mvL > 0.5) base.mv_l = mvL * (0.3 + 0.2 * s)

  const warpAnim = num(base, "warpanimspeed", 0.01)
  if (warpAnim > 0.005) base.warpanimspeed = warpAnim * 0.12 * s

  const zoom = num(base, "zoom", 1)
  base.zoom = 1 + (zoom - 1) * (0.18 * s)

  base.rot = num(base, "rot", 0) * 0.12 * s
  base.dx = num(base, "dx", 0) * 0.15 * s
  base.dy = num(base, "dy", 0) * 0.15 * s

  return { ...preset, baseVals: base }
}

/** Pick a random preset key, avoiding the previous one when possible. */
export function pickRandomPresetKey(keys: string[], previous?: string | null): string | undefined {
  if (keys.length === 0) return undefined
  if (keys.length === 1) return keys[0]

  let next = keys[Math.floor(Math.random() * keys.length)]!
  if (previous && keys.length > 1) {
    let guard = 0
    while (next === previous && guard < 8) {
      next = keys[Math.floor(Math.random() * keys.length)]!
      guard += 1
    }
  }
  return next
}

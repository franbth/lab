type PresetBaseVals = Record<string, number>

export type MilkdropPreset = {
  baseVals?: PresetBaseVals
  [key: string]: unknown
}

export type PresetTweak = {
  warpMul?: number
  decayTarget?: number
  waveSmoothMin?: number
  mvLMul?: number
  warpanimMul?: number
}

function num(base: PresetBaseVals, key: string, fallback: number) {
  const value = base[key]
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

/** Tame aggressive Milkdrop presets for smoother motion. */
export function softenPreset(preset: MilkdropPreset): MilkdropPreset {
  const base = { ...(preset.baseVals ?? {}) }

  const decay = num(base, "decay", 0.96)
  base.decay = Math.min(0.995, Math.max(decay, decay * 0.5 + 0.5 * 0.99))

  const warp = num(base, "warp", 0.01)
  base.warp = warp * 0.62

  const waveSmooth = num(base, "wave_smoothing", 0.5)
  base.wave_smoothing = Math.min(0.88, Math.max(waveSmooth, 0.78))

  const mvL = num(base, "mv_l", 1)
  if (mvL > 0.5) base.mv_l = mvL * 0.65

  const warpAnim = num(base, "warpanimspeed", 0.01)
  if (warpAnim > 0.005) base.warpanimspeed = warpAnim * 0.55

  return { ...preset, baseVals: base }
}

/** Apply visual-mode motion tweaks on top of softened preset. */
export function applyModePreset(preset: MilkdropPreset, tweak: PresetTweak = {}): MilkdropPreset {
  const softened = softenPreset(preset)
  const base = { ...(softened.baseVals ?? {}) }

  if (tweak.warpMul != null) {
    base.warp = num(base, "warp", 0.01) * tweak.warpMul
  }

  if (tweak.decayTarget != null) {
    const decay = num(base, "decay", 0.96)
    base.decay = Math.min(0.995, Math.max(decay, tweak.decayTarget))
  }

  if (tweak.waveSmoothMin != null) {
    const waveSmooth = num(base, "wave_smoothing", 0.5)
    base.wave_smoothing = Math.min(0.92, Math.max(waveSmooth, tweak.waveSmoothMin))
  }

  if (tweak.mvLMul != null) {
    base.mv_l = num(base, "mv_l", 1) * tweak.mvLMul
  }

  if (tweak.warpanimMul != null) {
    base.warpanimspeed = num(base, "warpanimspeed", 0.01) * tweak.warpanimMul
  }

  return { ...softened, baseVals: base }
}

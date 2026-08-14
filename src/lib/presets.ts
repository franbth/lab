import type { WaveKind } from "./waveBus"

export const WAVE_PRESETS: Record<WaveKind, { amp: number; freq: number; noise: number }> = {
  idle: { amp: 12, freq: 0.018, noise: 0.12 },
  boot: { amp: 34, freq: 0.032, noise: 0.28 },
  hover: { amp: 20, freq: 0.028, noise: 0.18 },
  type: { amp: 22, freq: 0.03, noise: 0.22 },
  commit: { amp: 42, freq: 0.045, noise: 0.4 },
}

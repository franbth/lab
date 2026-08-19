import type { PresetTweak } from "./milkdropPreset"

export type VizModeId = "original" | "xray" | "sepia" | "bw" | "thermal" | "neon" | "crt"

export type SynthProfile = {
  kickHz: number
  kickFilter: number
  kickLevel: number
  noise: number
  smooth: number
  idleLfo: number
}

export type VizModeOverlay = {
  tintRgb: string
  accentRgb: string
  colorOpacity?: number
  accentOpacity?: number
  multiplyOpacity?: number
}

export type VizMode = {
  id: VizModeId
  label: string
  description: string
  cssFilter: string
  useAlbumPalette: boolean
  crtScanlines?: boolean
  overlay?: VizModeOverlay
  presetKey?: string
  presetTweak: PresetTweak
  synth: SynthProfile
}

const DEFAULT_SYNTH: SynthProfile = {
  kickHz: 1,
  kickFilter: 1,
  kickLevel: 1,
  noise: 1,
  smooth: 1,
  idleLfo: 1,
}

export const VIZ_MODES: VizMode[] = [
  {
    id: "original",
    label: "ORIG",
    description: "Paleta del álbum · motion suave",
    cssFilter: "none",
    useAlbumPalette: true,
    presetTweak: {},
    synth: { ...DEFAULT_SYNTH },
  },
  {
    id: "xray",
    label: "XRAY",
    description: "Rayos X · pulso sharp",
    cssFilter: "invert(1) hue-rotate(165deg) contrast(1.35) saturate(0.4)",
    useAlbumPalette: false,
    overlay: {
      tintRgb: "72 210 255",
      accentRgb: "120 255 220",
      colorOpacity: 0.28,
      accentOpacity: 0.22,
      multiplyOpacity: 0.1,
    },
    presetTweak: { warpMul: 1.25, decayTarget: 0.988, waveSmoothMin: 0.72 },
    synth: { kickHz: 1.1, kickFilter: 1.4, kickLevel: 1.2, noise: 1.05, smooth: 0.85, idleLfo: 1.1 },
  },
  {
    id: "sepia",
    label: "SEPIA",
    description: "Sepia · trails largos",
    cssFilter: "sepia(0.82) contrast(1.08) brightness(0.95)",
    useAlbumPalette: false,
    overlay: {
      tintRgb: "210 165 95",
      accentRgb: "255 210 140",
      colorOpacity: 0.38,
      accentOpacity: 0.26,
      multiplyOpacity: 0.12,
    },
    presetTweak: { warpMul: 0.45, decayTarget: 0.993, waveSmoothMin: 0.85 },
    synth: { kickHz: 0.85, kickFilter: 0.7, kickLevel: 0.88, noise: 0.75, smooth: 1.15, idleLfo: 0.6 },
  },
  {
    id: "bw",
    label: "B&W",
    description: "Blanco y negro · pulso mínimo",
    cssFilter: "grayscale(1) contrast(1.2) brightness(1.05)",
    useAlbumPalette: false,
    overlay: {
      tintRgb: "180 180 190",
      accentRgb: "240 240 245",
      colorOpacity: 0.22,
      accentOpacity: 0.16,
      multiplyOpacity: 0.08,
    },
    presetTweak: { warpMul: 0.35, decayTarget: 0.991, mvLMul: 0.5, waveSmoothMin: 0.8 },
    synth: { kickHz: 0.75, kickFilter: 0.65, kickLevel: 0.8, noise: 0.5, smooth: 1.2, idleLfo: 0.5 },
  },
  {
    id: "thermal",
    label: "THERM",
    description: "Térmico · filtro agresivo",
    cssFilter: "hue-rotate(-35deg) saturate(1.8) contrast(1.15)",
    useAlbumPalette: false,
    overlay: {
      tintRgb: "255 80 20",
      accentRgb: "255 200 40",
      colorOpacity: 0.4,
      accentOpacity: 0.3,
      multiplyOpacity: 0.14,
    },
    presetKey: "Geiss - Reaction Diffusion 2",
    presetTweak: { warpMul: 0.9, warpanimMul: 1.2, decayTarget: 0.99 },
    synth: { kickHz: 1.05, kickFilter: 1.35, kickLevel: 1.15, noise: 1.35, smooth: 0.9, idleLfo: 1.05 },
  },
  {
    id: "neon",
    label: "NEON",
    description: "Neon celeste y rosa · glow synthwave",
    cssFilter: "saturate(1.75) contrast(1.2) brightness(1.05) hue-rotate(-8deg)",
    useAlbumPalette: false,
    overlay: {
      tintRgb: "94 231 255",
      accentRgb: "255 45 154",
      colorOpacity: 0.44,
      accentOpacity: 0.36,
      multiplyOpacity: 0.16,
    },
    presetTweak: { warpMul: 1.05, decayTarget: 0.99, waveSmoothMin: 0.74, warpanimMul: 1.15 },
    synth: { kickHz: 1.08, kickFilter: 1.25, kickLevel: 1.18, noise: 1.2, smooth: 0.88, idleLfo: 1.15 },
  },
  {
    id: "crt",
    label: "CRT",
    description: "Terminal fosforescente · verde sobre negro",
    cssFilter:
      "grayscale(1) contrast(1.55) brightness(0.68) sepia(1) hue-rotate(96deg) saturate(7) brightness(1.18)",
    useAlbumPalette: false,
    crtScanlines: true,
    overlay: {
      tintRgb: "0 0 0",
      accentRgb: "57 255 32",
      colorOpacity: 0.48,
      accentOpacity: 0.42,
      multiplyOpacity: 0.28,
    },
    presetTweak: { warpMul: 0.75, decayTarget: 0.992, waveSmoothMin: 0.76, warpanimMul: 1.05 },
    synth: { kickHz: 1, kickFilter: 1.1, kickLevel: 1.05, noise: 1.4, smooth: 0.95, idleLfo: 0.85 },
  },
]

const MODE_MAP = new Map<VizModeId, VizMode>(VIZ_MODES.map((m) => [m.id, m]))

const STORAGE_KEY = "viz-mode"

export function getVizMode(id: VizModeId): VizMode {
  return MODE_MAP.get(id) ?? VIZ_MODES[0]!
}

export function nextVizMode(current: VizModeId): VizModeId {
  const ids = VIZ_MODES.map((m) => m.id)
  const idx = ids.indexOf(current)
  return ids[(idx + 1) % ids.length]!
}

export function readStoredVizMode(): VizModeId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw && MODE_MAP.has(raw as VizModeId)) return raw as VizModeId
  } catch {
    /* ignore */
  }
  return "original"
}

export function storeVizMode(id: VizModeId) {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* ignore */
  }
}

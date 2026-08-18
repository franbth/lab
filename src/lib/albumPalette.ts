export type VizPalette = {
  void: string
  voidTop: string
  hot: string
  accent: string
  ink: string
  muted: string
  magenta: string
  hotRgb: string
  accentRgb: string
}

export const DEFAULT_VIZ_PALETTE: VizPalette = {
  void: "#120018",
  voidTop: "#1a0030",
  hot: "#ff2d9a",
  accent: "#b8ff4a",
  ink: "#f5e8ff",
  muted: "#c9a0d8",
  magenta: "#c4007a",
  hotRgb: "255 45 154",
  accentRgb: "184 255 74",
}

type RGB = { r: number; g: number; b: number }

const cache = new Map<string, VizPalette>()

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function rgbToHsl(r: number, g: number, b: number) {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))

  if (d !== 0) {
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60
        break
      case gn:
        h = ((bn - rn) / d + 2) * 60
        break
      default:
        h = ((rn - gn) / d + 4) * 60
    }
  }

  return { h, s, l }
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let rp = 0
  let gp = 0
  let bp = 0

  if (h < 60) [rp, gp, bp] = [c, x, 0]
  else if (h < 120) [rp, gp, bp] = [x, c, 0]
  else if (h < 180) [rp, gp, bp] = [0, c, x]
  else if (h < 240) [rp, gp, bp] = [0, x, c]
  else if (h < 300) [rp, gp, bp] = [x, 0, c]
  else [rp, gp, bp] = [c, 0, x]

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  }
}

function rgbToHex({ r, g, b }: RGB) {
  return `#${[r, g, b]
    .map((v) => clamp(v, 0, 255).toString(16).padStart(2, "0"))
    .join("")}`
}

function rgbChannels({ r, g, b }: RGB) {
  return `${clamp(r, 0, 255)} ${clamp(g, 0, 255)} ${clamp(b, 0, 255)}`
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.decoding = "async"
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("art load"))
    img.src = url
  })
}

function samplePrimary(img: HTMLImageElement): RGB {
  const size = 56
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return { r: 196, g: 0, b: 122 }

  ctx.drawImage(img, 0, 0, size, size)
  const { data } = ctx.getImageData(0, 0, size, size)
  const buckets = new Map<number, { w: number; r: number; g: number; b: number }>()

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!
    const g = data[i + 1]!
    const b = data[i + 2]!
    const a = data[i + 3]!
    if (a < 120) continue

    const { h, s, l } = rgbToHsl(r, g, b)
    if (s < 0.14 || l < 0.07 || l > 0.93) continue

    const bucket = Math.floor(h / 12)
    const weight = s * (1 - Math.abs(l - 0.48) * 1.4)
    const hit = buckets.get(bucket) ?? { w: 0, r: 0, g: 0, b: 0 }
    hit.w += weight
    hit.r += r * weight
    hit.g += g * weight
    hit.b += b * weight
    buckets.set(bucket, hit)
  }

  let best = { w: 0, r: 196, g: 0, b: 122 }
  for (const hit of buckets.values()) {
    if (hit.w > best.w) {
      best = { w: hit.w, r: hit.r / hit.w, g: hit.g / hit.w, b: hit.b / hit.w }
    }
  }

  return {
    r: Math.round(best.r),
    g: Math.round(best.g),
    b: Math.round(best.b),
  }
}

export function paletteFromPrimary(primary: RGB): VizPalette {
  const base = rgbToHsl(primary.r, primary.g, primary.b)
  const h = base.h
  const s = clamp(base.s, 0.35, 1)
  const l = clamp(base.l, 0.28, 0.72)

  const hot = hslToRgb(h, clamp(s * 1.05, 0.5, 0.98), clamp(l + 0.06, 0.4, 0.62))
  const accentH = (h + 148) % 360
  const accent = hslToRgb(
    accentH,
    clamp(Math.max(0.55, s * 0.75), 0.45, 0.95),
    clamp(l + 0.18, 0.52, 0.78),
  )
  const voidCol = hslToRgb(h, clamp(s * 0.55, 0.25, 0.75), 0.07)
  const voidTop = hslToRgb(h, clamp(s * 0.45, 0.2, 0.65), 0.11)
  const ink = hslToRgb(h, 0.22, 0.93)
  const muted = hslToRgb(h, 0.32, 0.68)
  const magenta = hslToRgb((h + 18) % 360, clamp(s * 0.85, 0.4, 0.9), clamp(l - 0.04, 0.32, 0.58))

  return {
    void: rgbToHex(voidCol),
    voidTop: rgbToHex(voidTop),
    hot: rgbToHex(hot),
    accent: rgbToHex(accent),
    ink: rgbToHex(ink),
    muted: rgbToHex(muted),
    magenta: rgbToHex(magenta),
    hotRgb: rgbChannels(hot),
    accentRgb: rgbChannels(accent),
  }
}

export async function extractAlbumPalette(url: string): Promise<VizPalette> {
  const hit = cache.get(url)
  if (hit) return hit

  const img = await loadImage(url)
  const palette = paletteFromPrimary(samplePrimary(img))
  cache.set(url, palette)
  return palette
}

const VIZ_CSS_KEYS = [
  "--color-viz-void",
  "--color-viz-hot",
  "--color-viz-lime",
  "--color-viz-ink",
  "--color-viz-muted",
  "--color-viz-magenta",
  "--viz-hot-rgb",
  "--viz-accent-rgb",
  "--viz-void-top",
] as const

export function applyVizPalette(palette: VizPalette, root: HTMLElement = document.documentElement) {
  root.style.setProperty("--color-viz-void", palette.void)
  root.style.setProperty("--color-viz-hot", palette.hot)
  root.style.setProperty("--color-viz-lime", palette.accent)
  root.style.setProperty("--color-viz-ink", palette.ink)
  root.style.setProperty("--color-viz-muted", palette.muted)
  root.style.setProperty("--color-viz-magenta", palette.magenta)
  root.style.setProperty("--viz-hot-rgb", palette.hotRgb)
  root.style.setProperty("--viz-accent-rgb", palette.accentRgb)
  root.style.setProperty("--viz-void-top", palette.voidTop)
  root.classList.add("viz-palette-active")
}

export function resetVizPalette(root: HTMLElement = document.documentElement) {
  for (const key of VIZ_CSS_KEYS) root.style.removeProperty(key)
  root.classList.remove("viz-palette-active")
}

type CSSProperties = Record<string, string | number | undefined>

export function vizOverlayStyle(palette: VizPalette): CSSProperties {
  return {
    background: `linear-gradient(to bottom, color-mix(in srgb, ${palette.voidTop} 88%, transparent), transparent 38%, color-mix(in srgb, ${palette.void} 96%, transparent))`,
  }
}

export function vizGlowStyle(palette: VizPalette): CSSProperties {
  return {
    background: `radial-gradient(ellipse at 20% 80%, rgb(${palette.hotRgb} / 0.38), transparent 52%)`,
  }
}

export type VizSource = "synth" | "mic" | "tab"

export type BrowserId = "chrome" | "edge" | "opera" | "firefox" | "safari" | "other"

type UaBrand = { brand: string; version: string }
type NavigatorUaData = { brands?: UaBrand[] }

export function detectBrowser(): BrowserId {
  if (typeof navigator === "undefined") return "other"

  const brands = (navigator as Navigator & { userAgentData?: NavigatorUaData }).userAgentData?.brands
  if (brands?.length) {
    const names = brands.map((b) => b.brand.toLowerCase()).join(" ")
    if (names.includes("opera") || names.includes("opr")) return "opera"
    if (names.includes("microsoft edge")) return "edge"
    if (names.includes("google chrome") || names.includes("chromium")) return "chrome"
  }

  const ua = navigator.userAgent
  if (/OPR\/|OPiOS|Opera/.test(ua)) return "opera"
  if (/Edg\/|EdgiOS/.test(ua)) return "edge"
  if (/Firefox\/|FxiOS/.test(ua)) return "firefox"
  if (/Chrome\/|CriOS/.test(ua)) return "chrome"
  if (/Safari\//.test(ua)) return "safari"
  return "other"
}

/** Tab/system audio over getDisplayMedia only lands on Chromium desktop. */
export function supportsTabAudio(browser: BrowserId = detectBrowser()): boolean {
  if (typeof navigator === "undefined") return false
  if (typeof navigator.mediaDevices?.getDisplayMedia !== "function") return false
  return browser === "chrome" || browser === "edge" || browser === "opera"
}

export const BROWSER_LABEL: Record<BrowserId, string> = {
  chrome: "Chrome",
  edge: "Edge",
  opera: "Opera",
  firefox: "Firefox",
  safari: "Safari",
  other: "este navegador",
}

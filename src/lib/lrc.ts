export type LyricLine = {
  timeMs: number
  text: string
}

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = []

  for (const raw of lrc.split("\n")) {
    const match = raw.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/)
    if (!match) continue

    const min = Number.parseInt(match[1]!, 10)
    const sec = Number.parseFloat(match[2]!)
    const text = match[3]!.trim()
    if (!text) continue

    lines.push({ timeMs: (min * 60 + sec) * 1000, text })
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs)
}

export function lyricAtProgress(
  lines: LyricLine[],
  progressMs: number,
): { index: number; frac: number } {
  if (!lines.length) return { index: 0, frac: 0 }

  let index = 0
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.timeMs <= progressMs) index = i
    else break
  }

  const current = lines[index]!
  const next = lines[index + 1]
  if (!next) return { index, frac: 0 }

  const span = next.timeMs - current.timeMs
  const frac = span > 0 ? Math.min(1, Math.max(0, (progressMs - current.timeMs) / span)) : 0
  return { index, frac }
}

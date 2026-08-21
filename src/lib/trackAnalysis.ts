import { clearTokens, ensureAccessToken } from "./spotifyAuth"

export type TrackAnalysisMap = {
  tempo: number
  beatsSec: number[]
  barsSec: number[]
  sections: { start: number; loudness: number }[]
}

export type AnalysisSync = "loading" | "spotify" | "estimate" | "denied"

type SpotifyAnalysisResponse = {
  track?: { tempo?: number }
  beats?: { start: number; confidence?: number }[]
  bars?: { start: number }[]
  sections?: { start: number; loudness?: number }[]
}

const cache = new Map<string, TrackAnalysisMap>()
let globallyDenied = false
const inflight = new Map<string, Promise<TrackAnalysisMap | null>>()

function parseAnalysis(data: SpotifyAnalysisResponse): TrackAnalysisMap | null {
  const beats = (data.beats ?? [])
    .filter((b) => (b.confidence ?? 1) > 0.3)
    .map((b) => b.start)
    .sort((a, b) => a - b)
  if (!beats.length) return null

  const tempo = data.track?.tempo ?? inferTempo(beats)
  const barsSec = (data.bars ?? []).map((b) => b.start).sort((a, b) => a - b)
  const sections = (data.sections ?? [])
    .map((s) => ({ start: s.start, loudness: s.loudness ?? -14 }))
    .sort((a, b) => a.start - b.start)

  return { tempo, beatsSec: beats, barsSec, sections }
}

function inferTempo(beatsSec: number[]) {
  if (beatsSec.length < 2) return 120
  const gaps = beatsSec.slice(1, 9).map((t, i) => t - beatsSec[i]!)
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length
  return Math.round(60 / Math.max(0.2, avg))
}

function lastIndexAt(times: number[], sec: number) {
  let lo = 0
  let hi = times.length - 1
  let out = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (times[mid]! <= sec) {
      out = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return out
}

export function rhythmEnvelope(
  progressMs: number,
  bpmFallback: number,
  analysis: TrackAnalysisMap | null,
) {
  const sec = progressMs / 1000

  if (analysis?.beatsSec.length) {
    const idx = lastIndexAt(analysis.beatsSec, sec)
    const beatStart = idx >= 0 ? analysis.beatsSec[idx]! : 0
    const nextBeat =
      idx >= 0 && idx + 1 < analysis.beatsSec.length
        ? analysis.beatsSec[idx + 1]!
        : beatStart + 60 / analysis.tempo
    const beatDur = Math.max(0.08, nextBeat - beatStart)
    const beatFrac = Math.min(1, Math.max(0, (sec - beatStart) / beatDur))
    // Sharp transient: peak at the beat, fall off fast so Milkdrop reads kicks.
    const kick = Math.min(1, Math.exp(-beatFrac * 8.5) * 1.25)

    let bar = kick * 0.45
    if (analysis.barsSec.length) {
      const bi = lastIndexAt(analysis.barsSec, sec)
      const barStart = bi >= 0 ? analysis.barsSec[bi]! : 0
      const nextBar =
        bi >= 0 && bi + 1 < analysis.barsSec.length
          ? analysis.barsSec[bi + 1]!
          : barStart + (60 / analysis.tempo) * 4
      const barDur = Math.max(0.2, nextBar - barStart)
      const barFrac = Math.min(1, Math.max(0, (sec - barStart) / barDur))
      bar = Math.min(1, Math.exp(-barFrac * 2.6) * 1.1)
    }

    let section = 0.65
    if (analysis.sections.length) {
      const si = lastIndexAt(
        analysis.sections.map((s) => s.start),
        sec,
      )
      if (si >= 0) {
        const loud = analysis.sections[si]!.loudness
        section = Math.min(1, Math.max(0.25, (loud + 24) / 18))
      }
    }

    return { kick, bar, section, bpm: analysis.tempo, synced: true as const }
  }

  const beats = (progressMs / 60000) * bpmFallback
  return {
    kick: Math.min(1, Math.exp(-(beats % 1) * 8.0) * 1.25),
    bar: Math.min(1, Math.exp(-((beats * 0.25) % 1) * 2.4) * 1.1),
    section: 0.65,
    bpm: bpmFallback,
    synced: false as const,
  }
}

export async function loadTrackAnalysis(trackId: string): Promise<{
  analysis: TrackAnalysisMap | null
  sync: AnalysisSync
}> {
  if (globallyDenied) {
    return { analysis: null, sync: "denied" }
  }
  const hit = cache.get(trackId)
  if (hit) return { analysis: hit, sync: "spotify" }

  let pending = inflight.get(trackId)
  if (!pending) {
    pending = fetchAnalysis(trackId)
    inflight.set(trackId, pending)
  }

  const analysis = await pending
  inflight.delete(trackId)

  if (analysis) {
    cache.set(trackId, analysis)
    return { analysis, sync: "spotify" }
  }
  if (globallyDenied) return { analysis: null, sync: "denied" }
  return { analysis: null, sync: "estimate" }
}

async function fetchAnalysis(trackId: string): Promise<TrackAnalysisMap | null> {
  const token = await ensureAccessToken()
  if (!token) return null

  const res = await fetch(`https://api.spotify.com/v1/audio-analysis/${trackId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (res.status === 403) {
    globallyDenied = true
    return null
  }
  if (res.status === 401) {
    clearTokens()
    return null
  }
  if (res.status === 429 || !res.ok) {
    return null
  }

  const data = (await res.json()) as SpotifyAnalysisResponse
  return parseAnalysis(data)
}

export function clearAnalysisCache() {
  cache.clear()
  globallyDenied = false
  inflight.clear()
}

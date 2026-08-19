import { parseLrc, type LyricLine } from "./lrc"

const API = "https://lrclib.net/api/get"
const CLIENT = "TERM-SIGNAL/1.0 (https://franbth.github.io/lab/)"
const CACHE_KEY = "term.signal.lrclib.v1"

export type TrackLyrics = {
  synced: LyricLine[]
  plain: string | null
  instrumental: boolean
  source: "synced" | "plain" | "instrumental"
}

type CacheEntry = TrackLyrics & { cachedAt: number }

const memory = new Map<string, CacheEntry>()

function cacheKey(artist: string, title: string, durationSec: number) {
  return `${artist.toLowerCase()}|${title.toLowerCase()}|${durationSec}`
}

function readDisk(): Record<string, CacheEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, CacheEntry>
  } catch {
    return {}
  }
}

function writeDisk(key: string, entry: CacheEntry) {
  try {
    const disk = readDisk()
    disk[key] = entry
    const keys = Object.keys(disk)
    if (keys.length > 80) {
      keys
        .sort((a, b) => disk[a]!.cachedAt - disk[b]!.cachedAt)
        .slice(0, keys.length - 80)
        .forEach((k) => delete disk[k])
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(disk))
  } catch {
    /* private mode */
  }
}

function fromResponse(json: {
  instrumental?: boolean
  plainLyrics?: string | null
  syncedLyrics?: string | null
}): TrackLyrics {
  const instrumental = Boolean(json.instrumental)
  const plain = json.plainLyrics?.trim() || null
  const synced = json.syncedLyrics ? parseLrc(json.syncedLyrics) : []

  if (instrumental) {
    return { synced: [], plain: null, instrumental: true, source: "instrumental" }
  }
  if (synced.length) {
    return { synced, plain, instrumental: false, source: "synced" }
  }
  if (plain) {
    return { synced: [], plain, instrumental: false, source: "plain" }
  }
  return { synced: [], plain: null, instrumental: false, source: "plain" }
}

export async function fetchTrackLyrics(input: {
  artist: string
  title: string
  album?: string
  durationMs: number
}): Promise<TrackLyrics | null> {
  const durationSec = Math.max(1, Math.round(input.durationMs / 1000))
  const key = cacheKey(input.artist, input.title, durationSec)

  const hit = memory.get(key)
  if (hit) return hit

  const disk = readDisk()
  if (disk[key]) {
    memory.set(key, disk[key]!)
    return disk[key]!
  }

  const params = new URLSearchParams({
    artist_name: input.artist,
    track_name: input.title,
    duration: String(durationSec),
  })
  if (input.album?.trim()) params.set("album_name", input.album.trim())

  const res = await fetch(`${API}?${params}`, {
    headers: { "Lrclib-Client": CLIENT },
  })

  if (res.status === 404) return null
  if (res.status === 429) throw new Error("lyrics rate")
  if (!res.ok) throw new Error(`lyrics ${res.status}`)

  const entry: CacheEntry = {
    ...fromResponse(await res.json()),
    cachedAt: Date.now(),
  }
  memory.set(key, entry)
  writeDisk(key, entry)
  return entry
}

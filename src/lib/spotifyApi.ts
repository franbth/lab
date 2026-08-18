import { clearTokens, ensureAccessToken, forceRefreshAccessToken } from "./spotifyAuth"

export type NowPlaying = {
  type: "track" | "episode" | "unknown"
  id: string
  title: string
  artists: string
  album: string
  artUrl: string
  durationMs: number
  progressMs: number
  isPlaying: boolean
  popularity: number
}

type SpotifyImage = { url: string; width?: number; height?: number }

type CurrentlyPlayingResponse = {
  currently_playing_type?: string
  is_playing?: boolean
  progress_ms?: number | null
  item?: {
    id?: string
    name?: string
    duration_ms?: number
    popularity?: number
    album?: { name?: string; images?: SpotifyImage[] }
    show?: { name?: string; images?: SpotifyImage[] }
    artists?: { name: string }[]
    images?: SpotifyImage[]
  } | null
}

type PlayerDevice = {
  id: string
  is_active: boolean
  name: string
}

let cachedDeviceId: string | null = null
let deviceCacheAt = 0

function invalidateDeviceCache() {
  cachedDeviceId = null
  deviceCacheAt = 0
}

async function spotifyFetch(url: string, init: RequestInit = {}, retried = false) {
  const token = await ensureAccessToken()
  if (!token) throw new Error("auth")

  const res = await fetch(url, {
    ...init,
    headers: {
      ...init.headers,
      Authorization: `Bearer ${token}`,
    },
  })

  if (res.status === 401 && !retried) {
    const refreshed = await forceRefreshAccessToken()
    if (!refreshed) throw new Error("auth")
    return spotifyFetch(url, init, true)
  }

  if (res.status === 401) {
    clearTokens()
    throw new Error("auth")
  }

  return res
}

function pickArt(images: SpotifyImage[] | undefined) {
  if (!images?.length) return ""
  const ranked = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))
  return (ranked.find((img) => (img.width ?? 0) >= 160) ?? ranked[ranked.length - 1])?.url ?? ""
}

function parseNowPlaying(data: CurrentlyPlayingResponse): NowPlaying | null {
  const item = data.item
  if (!item?.id || !item.name) return null

  const type = data.currently_playing_type === "episode" ? "episode" : "track"
  const artists =
    type === "episode"
      ? (item.show?.name ?? "")
      : (item.artists ?? []).map((a) => a.name).join(" · ")

  return {
    type,
    id: item.id,
    title: item.name,
    artists,
    album: type === "episode" ? (item.show?.name ?? "") : (item.album?.name ?? ""),
    artUrl: pickArt(item.album?.images ?? item.images ?? item.show?.images),
    durationMs: item.duration_ms ?? 0,
    progressMs: data.progress_ms ?? 0,
    isPlaying: Boolean(data.is_playing),
    popularity: item.popularity ?? 40,
  }
}

async function resolveDeviceId(): Promise<string> {
  if (cachedDeviceId && Date.now() - deviceCacheAt < 45_000) {
    return cachedDeviceId
  }

  const res = await spotifyFetch("https://api.spotify.com/v1/me/player/devices")
  if (res.status === 429) throw new Error("rate")
  if (!res.ok) throw new Error(`devices ${res.status}`)

  const data = (await res.json()) as { devices?: PlayerDevice[] }
  const devices = data.devices ?? []
  if (!devices.length) throw new Error("no device")

  const active = devices.find((d) => d.is_active)
  const pick = active ?? devices[0]!

  if (!active) {
    const transfer = await spotifyFetch("https://api.spotify.com/v1/me/player", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_ids: [pick.id], play: false }),
    })
    if (transfer.status === 429) throw new Error("rate")
    if (transfer.status === 404) throw new Error("no device")
    if (transfer.status === 403) throw new Error("control denied")
    if (!transfer.ok && transfer.status !== 204) {
      throw new Error(`transfer ${transfer.status}`)
    }
  }

  cachedDeviceId = pick.id
  deviceCacheAt = Date.now()
  return pick.id
}

async function playerRequest(method: string, path: string, body?: Record<string, unknown>) {
  const deviceId = await resolveDeviceId()
  const url = new URL(`https://api.spotify.com/v1/me/player/${path}`)
  url.searchParams.set("device_id", deviceId)

  const res = await spotifyFetch(url.toString(), {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  })

  if (res.status === 204 || res.status === 202) return
  if (res.status === 429) throw new Error("rate")
  if (res.status === 404) {
    invalidateDeviceCache()
    throw new Error("no device")
  }
  if (res.status === 403) throw new Error("control denied")
  if (!res.ok) throw new Error(`player ${res.status}`)
}

export async function fetchNowPlaying(): Promise<NowPlaying | null> {
  const res = await spotifyFetch("https://api.spotify.com/v1/me/player/currently-playing")

  if (res.status === 204) return null
  if (res.status === 429) throw new Error("rate")
  if (!res.ok) throw new Error(`player ${res.status}`)

  const data = (await res.json()) as CurrentlyPlayingResponse
  return parseNowPlaying(data)
}

export async function pausePlayback() {
  await playerRequest("PUT", "pause")
}

export async function resumePlayback() {
  await playerRequest("PUT", "play")
}

export async function skipToNext() {
  await playerRequest("POST", "next")
}

export async function skipToPrevious() {
  await playerRequest("POST", "previous")
}

export function clearPlayerDeviceCache() {
  invalidateDeviceCache()
}

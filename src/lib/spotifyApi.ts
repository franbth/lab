import { clearTokens, ensureAccessToken } from "./spotifyAuth"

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

export async function fetchNowPlaying(): Promise<NowPlaying | null> {
  const token = await ensureAccessToken()
  if (!token) throw new Error("auth")

  const res = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (res.status === 204) return null
  if (res.status === 401) {
    clearTokens()
    throw new Error("auth")
  }
  if (res.status === 429) {
    throw new Error("rate")
  }
  if (!res.ok) {
    throw new Error(`player ${res.status}`)
  }

  const data = (await res.json()) as CurrentlyPlayingResponse
  return parseNowPlaying(data)
}

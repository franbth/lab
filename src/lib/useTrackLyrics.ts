import { useEffect, useState } from "react"
import { fetchTrackLyrics, type TrackLyrics } from "./lrclib"
import type { NowPlaying } from "./spotifyApi"

export type LyricsSync = "idle" | "loading" | "synced" | "plain" | "instrumental" | "missing" | "error"

export function useTrackLyrics(track: NowPlaying | null, enabled: boolean) {
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null)
  const [sync, setSync] = useState<LyricsSync>("idle")

  useEffect(() => {
    if (!enabled || !track || track.type !== "track") {
      setLyrics(null)
      setSync("idle")
      return
    }

    let cancelled = false
    setSync("loading")
    setLyrics(null)

    void fetchTrackLyrics({
      artist: track.artists,
      title: track.title,
      album: track.album,
      durationMs: track.durationMs,
    })
      .then((result) => {
        if (cancelled) return
        if (!result) {
          setLyrics(null)
          setSync("missing")
          return
        }
        setLyrics(result)
        setSync(result.source === "instrumental" ? "instrumental" : result.source)
      })
      .catch(() => {
        if (cancelled) return
        setLyrics(null)
        setSync("error")
      })

    return () => {
      cancelled = true
    }
  }, [enabled, track?.id, track?.artists, track?.title, track?.album, track?.durationMs, track?.type])

  return { lyrics, sync }
}

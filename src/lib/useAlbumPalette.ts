import { useEffect, useState } from "react"
import {
  applyVizPalette,
  DEFAULT_VIZ_PALETTE,
  extractAlbumPalette,
  resetVizPalette,
  type VizPalette,
} from "./albumPalette"

export function useAlbumPalette(artUrl: string | undefined, active: boolean) {
  const [palette, setPalette] = useState<VizPalette>(DEFAULT_VIZ_PALETTE)

  useEffect(() => {
    if (!active) {
      resetVizPalette()
      setPalette(DEFAULT_VIZ_PALETTE)
      return
    }

    if (!artUrl) {
      setPalette(DEFAULT_VIZ_PALETTE)
      applyVizPalette(DEFAULT_VIZ_PALETTE)
      return
    }

    let cancelled = false
    void extractAlbumPalette(artUrl)
      .then((next) => {
        if (cancelled) return
        setPalette(next)
        applyVizPalette(next)
      })
      .catch(() => {
        if (cancelled) return
        setPalette(DEFAULT_VIZ_PALETTE)
        applyVizPalette(DEFAULT_VIZ_PALETTE)
      })

    return () => {
      cancelled = true
    }
  }, [artUrl, active])

  useEffect(() => resetVizPalette, [])

  return palette
}

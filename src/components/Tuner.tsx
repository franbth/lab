import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { animate, createScope, scrambleText } from "animejs"
import { MilkdropViz } from "./MilkdropViz"
import { LyricsPlain, LyricsWheel } from "./LyricsWheel"
import { ScrambleText } from "./ScrambleText"
import {
  clearAnalysisCache,
  loadTrackAnalysis,
  type AnalysisSync,
  type TrackAnalysisMap,
} from "../lib/trackAnalysis"
import {
  fetchNowPlaying,
  pausePlayback,
  resumePlayback,
  skipToNext,
  skipToPrevious,
  type NowPlaying,
} from "../lib/spotifyApi"
import {
  beginLogin,
  consumeCallback,
  clearTokens,
  isLinked,
} from "../lib/spotifyAuth"
import {
  voiceFromTrack,
  type TrackFrame,
  type TrackVoice,
} from "../lib/trackWave"
import { vizGlowStyle, vizOverlayStyle } from "../lib/albumPalette"
import { useAlbumPalette } from "../lib/useAlbumPalette"
import { routeHref } from "../lib/route"
import { useTrackLyrics, type LyricsSync } from "../lib/useTrackLyrics"
import { emitWave } from "../lib/waveBus"
import {
  BROWSER_LABEL,
  detectBrowser,
  supportsTabAudio,
  type VizSource,
} from "../lib/audioSource"

type Status = "standby" | "handshake" | "lock" | "lost" | "nak"

const STATUS_COPY: Record<Status, string> = {
  standby: "STANDBY",
  handshake: "HANDSHAKE",
  lock: "LOCK",
  lost: "CARRIER LOST",
  nak: "NAK",
}

function fmtMs(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, "0")}`
}

function meter(progress: number, duration: number) {
  const t = duration > 0 ? Math.min(1, Math.max(0, progress / duration)) : 0
  const cells = 24
  const filled = Math.round(t * cells)
  return `${"█".repeat(filled)}${"░".repeat(cells - filled)}`
}

export function Tuner() {
  const shellRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLElement>(null)
  const playbackRef = useRef<{
    now: NowPlaying | null
    fetchedAt: number
    voice: TrackVoice | null
    analysis: TrackAnalysisMap | null
  }>({ now: null, fetchedAt: 0, voice: null, analysis: null })

  const [linked, setLinked] = useState(() => isLinked())
  const [status, setStatus] = useState<Status>(() => (isLinked() ? "lost" : "standby"))
  const [now, setNow] = useState<NowPlaying | null>(null)
  const [error, setError] = useState("")
  const [analysisSync, setAnalysisSync] = useState<AnalysisSync>("estimate")
  const [source, setSource] = useState<VizSource>("synth")
  const [sourceError, setSourceError] = useState("")
  const [browser] = useState(detectBrowser)
  const [tabAudioReady] = useState(() => supportsTabAudio())
  const [transportBusy, setTransportBusy] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [lyrics, setLyrics] = useState(false)
  const [presetShuffle, setPresetShuffle] = useState(0)
  const meterRef = useRef<HTMLParagraphElement>(null)
  const meterPauseUntil = useRef(0)

  const handleSourceState = useCallback((next: VizSource, err?: string) => {
    setSource(next)
    setSourceError(err ?? "")
  }, [])

  const bindTrack = useCallback((track: NowPlaying) => {
    const voice = voiceFromTrack(track.id, track.durationMs, track.popularity)
    playbackRef.current = {
      now: track,
      fetchedAt: performance.now(),
      voice,
      analysis: null,
    }
    setAnalysisSync("loading")
    void loadTrackAnalysis(track.id).then(({ analysis, sync }) => {
      if (playbackRef.current.now?.id !== track.id) return
      setAnalysisSync(sync)
      if (!analysis) return
      playbackRef.current = {
        ...playbackRef.current,
        voice: voiceFromTrack(track.id, track.durationMs, track.popularity, analysis.tempo),
        analysis,
      }
    })
  }, [])

  const getFrame = useCallback((): TrackFrame => {
    const snap = playbackRef.current
    const item = snap.now
    if (!item) {
      return {
        voice: null,
        progressMs: performance.now(),
        durationMs: 1,
        playing: false,
        analysis: null,
      }
    }
    let progress = item.progressMs
    if (item.isPlaying) {
      progress = Math.min(item.durationMs, item.progressMs + (performance.now() - snap.fetchedAt))
    }
    return {
      voice: snap.voice,
      progressMs: progress,
      durationMs: item.durationMs,
      playing: item.isPlaying,
      analysis: snap.analysis,
    }
  }, [])

  const getProgressMs = useCallback(() => getFrame().progressMs, [getFrame])

  const syncNowPlaying = useCallback(
    (next: NowPlaying | null) => {
      if (next) {
        const prevId = playbackRef.current.now?.id
        if (next.id !== prevId) {
          bindTrack(next)
          emitWave("commit")
        } else {
          playbackRef.current = {
            ...playbackRef.current,
            now: next,
            fetchedAt: performance.now(),
          }
        }
      } else {
        playbackRef.current = { now: null, fetchedAt: 0, voice: null, analysis: null }
        setAnalysisSync("estimate")
      }
      setNow(next)
      setStatus(next ? "lock" : "lost")
    },
    [bindTrack],
  )

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams(window.location.search)
    if (params.get("code") || params.get("error")) setStatus("handshake")
    void consumeCallback()
      .then((ok) => {
        if (cancelled) return
        const next = isLinked()
        setLinked(next)
        if (!ok) return
        emitWave("commit")
        setStatus(next ? "lost" : "standby")
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : "handshake")
        setStatus("nak")
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!linked) {
      playbackRef.current = { now: null, fetchedAt: 0, voice: null, analysis: null }
      setNow(null)
      setAnalysisSync("estimate")
      return
    }

    let timer = 0
    let stopped = false

    const poll = async () => {
      if (stopped || document.hidden) return
      try {
        const next = await fetchNowPlaying()
        if (stopped) return
        syncNowPlaying(next)
        setError("")
      } catch (err: unknown) {
        if (stopped) return
        if (!isLinked()) {
          setLinked(false)
          setNow(null)
          setStatus("standby")
          return
        }
        const message = err instanceof Error ? err.message : "rx"
        setError(message)
        if (message !== "rate") setStatus("nak")
      }
    }

    void poll()
    timer = window.setInterval(() => { void poll() }, 2500)
    const onVis = () => {
      if (!document.hidden) void poll()
    }
    document.addEventListener("visibilitychange", onVis)

    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [linked, syncNowPlaying])

  useEffect(() => {
    const id = window.setInterval(() => {
      if (performance.now() < meterPauseUntil.current) return
      const frame = getFrame()
      const el = meterRef.current
      if (!el) return
      if (!playbackRef.current.now) {
        el.textContent = ""
        return
      }
      el.textContent = `${meter(frame.progressMs, frame.durationMs)} ${fmtMs(frame.progressMs)} / ${fmtMs(frame.durationMs)}`
    }, 250)
    return () => window.clearInterval(id)
  }, [getFrame])

  useEffect(() => {
    const onChange = () => {
      setFullscreen(Boolean(document.fullscreenElement))
      window.dispatchEvent(new Event("resize"))
    }
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await (shellRef.current ?? document.documentElement).requestFullscreen()
      }
    } catch {
      /* user gesture denied or unsupported */
    }
  }

  const arm = async () => {
    setError("")
    emitWave("commit")
    try {
      await beginLogin()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "arm")
      setStatus("nak")
    }
  }

  const cut = () => {
    clearTokens()
    clearAnalysisCache()
    playbackRef.current = { now: null, fetchedAt: 0, voice: null, analysis: null }
    setLinked(false)
    setNow(null)
    setAnalysisSync("estimate")
    setStatus("standby")
    emitWave("idle")
  }

  const pickSource = (next: VizSource) => {
    emitWave("commit")
    setSourceError("")
    setSource((prev) => (prev === next ? "synth" : next))
  }

  const toggleLyrics = () => {
    emitWave("commit")
    setLyrics((prev) => !prev)
  }

  const reshufflePreset = () => {
    emitWave("commit")
    setPresetShuffle((n) => n + 1)
  }

  const runTransport = async (action: () => Promise<void>, optimistic?: () => void) => {
    if (transportBusy || !linked) return
    setTransportBusy(true)
    setError("")
    try {
      optimistic?.()
      await action()
      syncNowPlaying(await fetchNowPlaying())
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "tx"
      setError(message)
      if (message === "auth") {
        playbackRef.current = { now: null, fetchedAt: 0, voice: null, analysis: null }
        setLinked(false)
        setNow(null)
        setStatus("standby")
      } else if (message !== "rate") {
        setStatus("nak")
      }
      try {
        syncNowPlaying(await fetchNowPlaying())
      } catch {
        /* poll will reconcile */
      }
    } finally {
      setTransportBusy(false)
    }
  }

  const togglePlayback = () => {
    const isPlaying = Boolean(now?.isPlaying)
    void runTransport(
      () => (isPlaying ? pausePlayback() : resumePlayback()),
      () => {
        if (!now) return
        const next = { ...now, isPlaying: !isPlaying }
        playbackRef.current = {
          ...playbackRef.current,
          now: next,
          fetchedAt: performance.now(),
        }
        setNow(next)
      },
    )
  }

  const playing = Boolean(now?.isPlaying)

  const transportBtn =
    "viz-btn flex h-8 w-8 shrink-0 items-center justify-center text-sm leading-none disabled:opacity-40"

  const transportControls = (
    <div className="flex w-full justify-center gap-0.5">
      <button
        type="button"
        disabled={transportBusy}
        className={transportBtn}
        aria-label="Previous track"
        title="Previous track"
        onClick={() => void runTransport(skipToPrevious)}
      >
        ⏮
      </button>
      <button
        type="button"
        disabled={transportBusy}
        className={transportBtn}
        aria-label={playing ? "Pause" : "Play"}
        title={playing ? "Pause" : "Play"}
        onClick={togglePlayback}
      >
        {playing ? "⏸" : "▶"}
      </button>
      <button
        type="button"
        disabled={transportBusy}
        className={transportBtn}
        aria-label="Next track"
        title="Next track"
        onClick={() => void runTransport(skipToNext)}
      >
        ⏭
      </button>
    </div>
  )

  const palette = useAlbumPalette(now?.artUrl, true)
  const voice = playbackRef.current.voice
  const { lyrics: trackLyrics, sync: lyricsSync } = useTrackLyrics(now, lyrics && linked)

  const SYNC_COPY: Record<AnalysisSync, string> = {
    loading: "SYNC · FETCH ANALYSIS…",
    spotify: `SYNC · SPOTIFY BEATS · ${voice ? Math.round(voice.bpm) : "—"} BPM`,
    estimate: `SYNC · ESTIMATE · ${voice ? Math.round(voice.bpm) : "—"} BPM`,
    denied: "SYNC · ANALYSIS 403 · ESTIMATE",
  }

  const LYRICS_COPY: Record<LyricsSync, string> = {
    idle: "",
    loading: "SYNC · LYRICS…",
    synced: "SYNC · LRC · LRCLIB",
    plain: "SYNC · PLAIN · LRCLIB",
    instrumental: "SYNC · INSTRUMENTAL",
    missing: "SYNC · NO LYRICS",
    error: "SYNC · LYRICS ERR",
  }

  const scrambleSignal = useMemo(
    () => `${now?.id ?? "idle"}-${palette.hot}-${palette.accent}`,
    [now?.id, palette.hot, palette.accent],
  )

  const lyricsPanel =
    lyrics && linked ? (
      <aside className="w-full shrink-0 lg:flex lg:w-[min(100%,24rem)] lg:max-w-[34rem] xl:w-[min(100%,28rem)] lg:items-center lg:justify-center lg:self-stretch lg:py-2">
        {lyricsSync === "loading" ? (
          <p className="w-full text-center text-[11px] tracking-[0.16em] text-viz-muted/80 uppercase">
            {LYRICS_COPY.loading}
          </p>
        ) : lyricsSync === "synced" && trackLyrics?.synced.length ? (
          <LyricsWheel
            lines={trackLyrics.synced}
            getProgressMs={getProgressMs}
            playing={playing}
            scrambleKey={scrambleSignal}
            large
          />
        ) : lyricsSync === "plain" && trackLyrics?.plain ? (
          <LyricsPlain text={trackLyrics.plain} large />
        ) : lyricsSync === "instrumental" ? (
          <p className="w-full text-center text-[11px] tracking-[0.16em] text-viz-muted/80 uppercase">
            {LYRICS_COPY.instrumental}
          </p>
        ) : now ? (
          <p className="w-full text-center text-[11px] tracking-[0.16em] text-viz-muted/80 uppercase">
            {LYRICS_COPY[lyricsSync === "error" ? "error" : "missing"]}
          </p>
        ) : (
          <p className="w-full text-center text-[11px] tracking-[0.16em] text-viz-muted/80 uppercase">
            SYNC · NO CARRIER
          </p>
        )}
      </aside>
    ) : null

  const statusText = `${STATUS_COPY[status]}${now && playing ? " · PLAYING" : now ? " · HOLD" : ""}`

  const bpmText = voice
    ? `${Math.round(voice.bpm)} BPM${
        analysisSync === "spotify"
          ? " · SPOTIFY BEATS"
          : analysisSync === "denied"
            ? " · ESTIMATE"
            : analysisSync === "loading"
              ? " · SYNC…"
              : " · ESTIMATE"
      }`
    : ""

  const SOURCE_ERROR_COPY: Record<string, string> = {
    "capture denied": "AUDIO REAL DENEGADO",
    "capture unsupported": `AUDIO REAL NO SOPORTADO EN ${BROWSER_LABEL[browser].toUpperCase()}`,
    "share audio": "FALTA TILDAR COMPARTIR AUDIO",
    "share ended": "CAPTURA CERRADA",
    "mic denied": "MIC DENEGADO",
    "mic unsupported": "MIC NO SOPORTADO",
  }

  const milkdropText = sourceError
    ? (SOURCE_ERROR_COPY[sourceError] ?? `SRC ${sourceError.toUpperCase()}`)
    : source === "tab"
      ? "TAB AUDIO · PCM REAL"
      : source === "mic"
        ? "MIC + SYNTH"
        : SYNC_COPY[analysisSync]

  const presetSeed = `${now?.id ?? "idle"}-${presetShuffle}`

  useEffect(() => {
    const el = meterRef.current
    const track = playbackRef.current.now
    if (!el || !track) return

    meterPauseUntil.current = performance.now() + 760
    const line = `${meter(track.progressMs, track.durationMs)} ${fmtMs(track.progressMs)} / ${fmtMs(track.durationMs)}`

    const scope = createScope({ root: el }).add(() => {
      animate(el, {
        textContent: scrambleText({ text: line, chars: "uppercase", cursor: "_" }),
        duration: 560,
        delay: 220,
        ease: "linear",
      })
    })
    return () => scope.revert()
  }, [scrambleSignal, now?.id, analysisSync])

  return (
    <div
      ref={shellRef}
      className="viz-theme fixed inset-0 overflow-hidden bg-viz-void"
    >
      <div className="absolute inset-0 z-0">
        <MilkdropViz
          getFrame={getFrame}
          live={linked && playing}
          source={source}
          presetSeed={presetSeed}
          bpm={voice?.bpm}
          onSourceState={handleSourceState}
          tintRgb={palette.hotRgb}
          accentRgb={palette.accentRgb}
          scrambleKey={scrambleSignal}
        />
      </div>

      <div
        className={`pointer-events-none absolute inset-0 z-[1] transition-[background,opacity] duration-700${fullscreen ? " opacity-45" : ""}`}
        style={vizOverlayStyle(palette)}
      />
      <div
        className={`pointer-events-none absolute inset-0 z-[1] transition-[background,opacity] duration-700${fullscreen ? " opacity-70" : ""}`}
        style={vizGlowStyle(palette)}
      />

      <section
        ref={rootRef}
        className="relative z-10 flex h-full flex-col gap-8 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] lg:flex-row lg:items-stretch lg:gap-6 md:p-8 md:pb-8"
      >
        <div className="pointer-events-auto flex min-w-0 flex-1 flex-col justify-between gap-8">
          <div className="max-w-xl">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <ScrambleText
              text="RX://SPOTIFY"
              scrambleKey={scrambleSignal}
              className="text-[11px] tracking-[0.22em] text-viz-hot uppercase"
            />
            <a
              href={routeHref("signal")}
              className="text-[10px] tracking-[0.16em] text-viz-muted uppercase transition-colors hover:text-viz-ink"
            >
              signal
            </a>
          </div>

          <div className="mt-5 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[11px] tracking-[0.16em] uppercase">
            <ScrambleText
              text={statusText}
              scrambleKey={`${scrambleSignal}-${statusText}`}
              delay={40}
              className={status === "lock" ? "text-viz-lime" : "text-viz-muted"}
            />
            {error ? (
              <ScrambleText
                text={
                  error === "control denied"
                    ? "SYS.CONTROL DENIED · CUT LINK + ARM (PREMIUM)"
                    : error === "no device"
                      ? "SYS.NO DEVICE · OPEN SPOTIFY APP"
                      : error === "auth"
                        ? "SYS.SESSION EXPIRED · CONECTAR SPOTIFY"
                        : `SYS.${error}`
                }
                scrambleKey={`${scrambleSignal}-err-${error}`}
                delay={80}
                className="text-viz-hot/80"
              />
            ) : null}
          </div>
          </div>

          <div className="viz-controls mt-5 flex w-full max-w-4xl flex-nowrap items-center gap-2 overflow-x-auto pb-0.5">
            {linked ? (
              <button
                type="button"
                className="viz-btn shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
                onClick={cut}
                title="Cierra sesión OAuth y borra tokens guardados"
              >
                cut link
              </button>
            ) : (
              <button
                type="button"
                className="viz-btn viz-btn-spotify px-4 py-2.5 text-[11px] tracking-[0.14em] uppercase"
                onClick={() => {
                  void arm()
                }}
                title="Abre Spotify para iniciar sesión con tu cuenta"
              >
                conectar con spotify
              </button>
            )}
            <button
              type="button"
              disabled={!tabAudioReady}
              className={
                source === "tab"
                  ? "viz-btn viz-btn-active shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
                  : "viz-btn shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase disabled:opacity-40"
              }
              onClick={() => pickSource("tab")}
              title={
                tabAudioReady
                  ? "Captura el audio real de la pestaña de Spotify · elegí la pestaña y tildá compartir audio"
                  : `${BROWSER_LABEL[browser]} no captura audio de pestaña · usá mic o la simulación`
              }
            >
              audio real {source === "tab" ? "armed" : "cut"}
            </button>
            <button
              type="button"
              className={
                source === "mic"
                  ? "viz-btn viz-btn-active shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
                  : "viz-btn shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
              }
              onClick={() => pickSource("mic")}
              title="Captura audio del micrófono para el visualizador (opcional)"
            >
              mic {source === "mic" ? "armed" : "cut"}
            </button>
            <button
              type="button"
              disabled={!linked}
              className={
                lyrics
                  ? "viz-btn viz-btn-active shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
                  : "viz-btn shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase disabled:opacity-40"
              }
              onClick={toggleLyrics}
              title="Letras sincronizadas vía LRCLIB (flotantes a la derecha)"
            >
              lyrics {lyrics ? "armed" : "cut"}
            </button>
            <button
              type="button"
              className="viz-btn shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
              onClick={reshufflePreset}
              title="Cargar otro preset Milkdrop al azar"
            >
              reshuffle
            </button>
            <button
              type="button"
              className={
                fullscreen
                  ? "viz-btn viz-btn-active shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
                  : "viz-btn shrink-0 px-2.5 py-2 text-[10px] tracking-[0.14em] uppercase"
              }
              onClick={() => {
                void toggleFullscreen()
              }}
              title={fullscreen ? "Salir de pantalla completa" : "Pantalla completa del navegador"}
            >
              {fullscreen ? "exit fs" : "fullscreen"}
            </button>
          </div>

          <div className="max-w-xl">
          {!linked ? (
            <p className="mt-3 max-w-md text-[10px] leading-relaxed tracking-[0.06em] text-viz-muted">
              Te lleva a Spotify para entrar con tu mail y contraseña. No tenés que pegar
              Client ID ni configurar nada.
            </p>
          ) : null}

          {linked ? (
            <p className="mt-4 text-[10px] tracking-[0.14em] text-viz-muted uppercase">
              Enlace guardado · remoto a app Spotify (Premium) · cut link + conectar si control denied
            </p>
          ) : null}
        </div>

        <div className="pointer-events-auto flex min-w-0 flex-1 flex-col gap-4 md:flex-row md:items-end md:justify-between">
          {now ? (
            <div className="viz-glass grid max-w-2xl grid-cols-[8rem_1fr] gap-x-5 rounded-sm p-5 md:grid-cols-[10rem_1fr] md:gap-x-6 md:p-6">
              <div className="viz-art row-start-1 w-full overflow-hidden rounded-sm">
                {now.artUrl ? (
                  <img
                    src={now.artUrl}
                    alt=""
                    className="block aspect-square w-full bg-black/25 object-contain saturate-125"
                  />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center bg-black/25 text-[10px] tracking-[0.16em] text-viz-muted uppercase">
                    NO ART
                  </div>
                )}
              </div>
              <div className="row-start-1 flex min-w-0 flex-col">
                <div className="flex flex-col gap-0.5 md:gap-1">
                  <ScrambleText
                    as="p"
                    text={now.title}
                    scrambleKey={scrambleSignal}
                    className="text-lg leading-snug text-viz-ink md:text-xl"
                  />
                  <ScrambleText
                    as="p"
                    text={now.artists}
                    scrambleKey={scrambleSignal}
                    delay={80}
                    className="text-sm leading-snug text-viz-muted md:text-base"
                  />
                  {now.album && now.album !== now.artists ? (
                    <ScrambleText
                      as="p"
                      text={now.album}
                      scrambleKey={scrambleSignal}
                      delay={140}
                      className="text-sm leading-snug break-words text-viz-muted/90 md:text-base"
                    />
                  ) : null}
                </div>
                <div className="mt-auto space-y-1 pt-2">
                  <p
                    ref={meterRef}
                    className="font-mono text-xs leading-none tracking-[0.06em] text-viz-lime md:text-sm"
                  >
                    {meter(now.progressMs, now.durationMs)} {fmtMs(now.progressMs)} /{" "}
                    {fmtMs(now.durationMs)}
                  </p>
                  {bpmText ? (
                    <ScrambleText
                      as="p"
                      text={bpmText}
                      scrambleKey={`${scrambleSignal}-${bpmText}`}
                      delay={280}
                      className="text-[10px] leading-none tracking-[0.1em] text-viz-muted uppercase"
                    />
                  ) : null}
                </div>
              </div>
              <div className="col-start-1 row-start-2 mt-2">{transportControls}</div>
            </div>
          ) : (
            <div className="viz-glass max-w-md rounded-sm p-4">
              <p className="text-sm text-viz-muted">
                {linked
                  ? "Nada en el aire. Abrí Spotify en desktop o teléfono y dale play."
                  : "Sin enlace. Tocá conectar con Spotify e iniciá sesión en la página de Spotify."}
              </p>
              {linked ? (
                <div className="mt-4 flex w-32 flex-col items-center md:w-40">
                  <div className="viz-art w-full overflow-hidden rounded-sm">
                    <div className="flex aspect-square w-full items-center justify-center bg-black/25 text-[10px] tracking-[0.16em] text-viz-muted uppercase">
                      NO ART
                    </div>
                  </div>
                  <div className="mt-2">{transportControls}</div>
                </div>
              ) : null}
            </div>
          )}

          <p className="text-[10px] tracking-[0.14em] text-viz-lime uppercase md:text-right">
            <ScrambleText
              text={`RX://MILKDROP · ${milkdropText}${lyrics && lyricsSync !== "idle" ? ` · ${LYRICS_COPY[lyricsSync]}` : ""}`}
              scrambleKey={`${scrambleSignal}-${milkdropText}-${lyricsSync}`}
              delay={120}
            />
          </p>
        </div>
        </div>

        {lyricsPanel}
      </section>
    </div>
  )
}

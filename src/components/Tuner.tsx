import { useCallback, useEffect, useRef, useState } from "react"
import { animate, createScope, scrambleText } from "animejs"
import { TrackWave } from "./TrackWave"
import { fetchNowPlaying, type NowPlaying } from "../lib/spotifyApi"
import {
  beginLogin,
  consumeCallback,
  clearTokens,
  envClientIdLocked,
  getClientId,
  isLinked,
  redirectUri,
  setClientId,
} from "../lib/spotifyAuth"
import {
  releaseBus,
  tunerBus,
  voiceFromTrack,
  type TrackFrame,
  type TrackVoice,
} from "../lib/trackWave"
import { emitWave } from "../lib/waveBus"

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
  const rootRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLParagraphElement>(null)
  const playbackRef = useRef<{
    now: NowPlaying | null
    fetchedAt: number
    voice: TrackVoice | null
  }>({ now: null, fetchedAt: 0, voice: null })

  const [linked, setLinked] = useState(() => isLinked())
  const [status, setStatus] = useState<Status>(() => (isLinked() ? "lost" : "standby"))
  const [clientDraft, setClientDraft] = useState(() => getClientId())
  const [now, setNow] = useState<NowPlaying | null>(null)
  const [couple, setCouple] = useState(true)
  const [error, setError] = useState("")
  const [redirect, setRedirect] = useState("")
  const meterRef = useRef<HTMLParagraphElement>(null)

  const getFrame = useCallback((): TrackFrame => {
    const snap = playbackRef.current
    const item = snap.now
    if (!item) {
      return {
        voice: null,
        progressMs: performance.now(),
        durationMs: 1,
        playing: false,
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
    }
  }, [])

  useEffect(() => {
    setRedirect(redirectUri())
    tunerBus.couple = true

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
      releaseBus()
    }
  }, [])

  useEffect(() => {
    if (!linked) {
      playbackRef.current = { now: null, fetchedAt: 0, voice: null }
      setNow(null)
      releaseBus()
      return
    }

    let timer = 0
    let stopped = false

    const poll = async () => {
      if (stopped || document.hidden) return
      try {
        const next = await fetchNowPlaying()
        if (stopped) return
        const prevId = playbackRef.current.now?.id
        const voice = next ? voiceFromTrack(next.id, next.durationMs, next.popularity) : null
        playbackRef.current = {
          now: next,
          fetchedAt: performance.now(),
          voice,
        }
        setNow(next)
        setError("")
        setStatus(next ? "lock" : "lost")
        if (next && next.id !== prevId) emitWave("commit")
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
  }, [linked])

  useEffect(() => {
    const id = window.setInterval(() => {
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
    const root = titleRef.current
    if (!root || !now?.title) return
    const scope = createScope({ root }).add(() => {
      animate(root, {
        textContent: scrambleText({
          text: now.title,
          chars: "uppercase",
          cursor: "_",
        }),
        duration: 640,
        ease: "linear",
      })
    })
    return () => scope.revert()
  }, [now?.id, now?.title])

  const arm = async () => {
    setError("")
    if (!envClientIdLocked()) setClientId(clientDraft)
    if (!getClientId()) {
      setError("client id")
      setStatus("nak")
      return
    }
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
    playbackRef.current = { now: null, fetchedAt: 0, voice: null }
    setLinked(false)
    setNow(null)
    setStatus("standby")
    releaseBus()
    emitWave("idle")
  }

  const toggleCouple = () => {
    const next = !couple
    setCouple(next)
    tunerBus.couple = next
    if (!next) {
      releaseBus()
      emitWave("idle")
    }
    emitWave("commit")
  }

  const lockedId = envClientIdLocked()
  const playing = Boolean(now?.isPlaying)
  const voice = now ? voiceFromTrack(now.id, now.durationMs, now.popularity) : null

  return (
    <section ref={rootRef} className="px-4 py-16 md:px-8 md:py-24">
      <p className="mb-6 text-[11px] tracking-[0.22em] text-phos uppercase">TUNER</p>
      <p className="max-w-xl text-sm leading-relaxed text-muted">
        Receptor Spotify. La onda se traba al progreso de la pista — un instrumento, no un
        visualizer de festival. PKCE en el cliente; el secret no vive acá.
      </p>

      <div className="mt-8 flex flex-wrap items-baseline gap-x-6 gap-y-2 text-[11px] tracking-[0.18em] text-phos uppercase">
        <span>RX://SPOTIFY</span>
        <span className={status === "lock" ? "text-phos-hot" : "text-muted"}>
          {STATUS_COPY[status]}
          {now && playing ? " · PLAYING" : now ? " · HOLD" : ""}
        </span>
        {error ? <span className="text-muted">SYS.{error}</span> : null}
      </div>

      {!linked && !lockedId ? (
        <label className="mt-8 block max-w-xl">
          <span className="text-[11px] tracking-[0.18em] text-muted uppercase">Client ID</span>
          <input
            value={clientDraft}
            onChange={(e) => setClientDraft(e.target.value)}
            onFocus={() => emitWave("hover")}
            onBlur={() => emitWave("idle")}
            spellCheck={false}
            autoComplete="off"
            placeholder="spotify developer dashboard"
            className="mt-2 w-full border border-phos/40 bg-void px-3 py-2 text-sm text-ink outline-none placeholder:text-muted/50 focus:border-phos"
          />
        </label>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-3">
        {linked ? (
          <button
            type="button"
            className="border border-phos/40 px-3 py-2 text-[11px] tracking-[0.18em] text-phos uppercase hover:border-phos hover:bg-phos hover:text-void"
            onMouseEnter={() => emitWave("hover")}
            onMouseLeave={() => emitWave("idle")}
            onClick={cut}
          >
            cut link
          </button>
        ) : (
          <button
            type="button"
            className="border border-phos/40 px-3 py-2 text-[11px] tracking-[0.18em] text-phos uppercase hover:border-phos hover:bg-phos hover:text-void"
            onMouseEnter={() => emitWave("hover")}
            onMouseLeave={() => emitWave("idle")}
            onClick={() => { void arm() }}
          >
            arm receiver
          </button>
        )}
        <button
          type="button"
          className="border border-phos/40 px-3 py-2 text-[11px] tracking-[0.18em] text-phos uppercase hover:border-phos hover:bg-phos hover:text-void"
          onMouseEnter={() => emitWave("hover")}
          onMouseLeave={() => emitWave("idle")}
          onClick={toggleCouple}
        >
          bus {couple ? "armed" : "cut"}
        </button>
      </div>

      {now ? (
        <div className="mt-10 grid gap-6 md:grid-cols-[10rem_1fr] md:items-start">
          <div className="tuner-art relative aspect-square w-40 overflow-hidden bg-panel md:w-full">
            {now.artUrl ? (
              <img
                src={now.artUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-[11px] tracking-[0.18em] text-muted uppercase">
                NO ART
              </div>
            )}
          </div>
          <div>
            <p ref={titleRef} className="min-h-[1.4em] text-base text-ink md:text-lg">
              {now.title}
            </p>
            <p className="mt-2 text-sm text-muted">
              {now.artists}
              {now.album && now.album !== now.artists ? ` — ${now.album}` : ""}
            </p>
            <p ref={meterRef} className="mt-4 font-mono text-[11px] tracking-[0.12em] text-phos">
              {meter(now.progressMs, now.durationMs)} {fmtMs(now.progressMs)} / {fmtMs(now.durationMs)}
            </p>
            <p className="mt-3 text-[11px] tracking-[0.18em] text-muted uppercase">
              {voice ? `BPM ${voice.bpm} · ${voice.shape} · CH.05` : "CH.05"}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-10 max-w-xl text-sm text-muted">
          {linked
            ? "Nada en el aire. Abrí Spotify y dale play — el receptor espera portadora."
            : "Sin enlace. Armá el receptor, autorizá en Spotify y la pista viva aparece acá."}
        </p>
      )}

      <div className="crt-glow mt-10 h-40 overflow-hidden border border-phos/30 bg-void md:h-52">
        <TrackWave getFrame={getFrame} />
      </div>

      {!lockedId ? (
        <p className="mt-6 max-w-xl text-[11px] leading-relaxed tracking-[0.04em] text-muted">
          Redirect URI en el dashboard: {redirect || "…"} · scopes{" "}
          <span className="uppercase">user-read-currently-playing</span>,{" "}
          <span className="uppercase">user-read-playback-state</span>.
        </p>
      ) : null}
    </section>
  )
}

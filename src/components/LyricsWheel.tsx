import { useEffect, useRef } from "react"
import { createScope, createTimer } from "animejs"
import { lyricAtProgress, type LyricLine } from "../lib/lrc"

const TILT_DEG = 28
const SLOT_PITCH = 120
const SLOT_PITCH_LG = 148
const LERP_PLAYING = 0.08
const LERP_IDLE = 0.14
const OPACITY_SMOOTH = 0.1
const DEPTH = 48

type Props = {
  lines: LyricLine[]
  getProgressMs: () => number
  playing: boolean
  scrambleKey?: string
  large?: boolean
}

const SLOT_ROLE = ["prev", "active", "next"] as const

function displayLyric(text: string, role: (typeof SLOT_ROLE)[number]) {
  const max = role === "active" ? 64 : 40
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const lastSpace = cut.lastIndexOf(" ")
  const trimmed = (lastSpace > max * 0.55 ? cut.slice(0, lastSpace) : cut).trimEnd()
  return `${trimmed}…`
}

export function LyricsWheel({ lines, getProgressMs, playing, scrambleKey, large = false }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const slotRefs = useRef<(HTMLDivElement | null)[]>([null, null, null])
  const focusRef = useRef(0)
  const opacityRef = useRef([0, 1, 0])
  const playingRef = useRef(playing)
  const slotPitch = large ? SLOT_PITCH_LG : SLOT_PITCH

  playingRef.current = playing

  useEffect(() => {
    const { index, frac } = lyricAtProgress(lines, getProgressMs())
    focusRef.current = index + frac
  }, [lines, scrambleKey, getProgressMs])

  useEffect(() => {
    const root = rootRef.current
    if (!root || !lines.length) return

    const scope = createScope({ root }).add(() => {
      createTimer({
        frameRate: 60,
        onUpdate: () => {
          const { index, frac } = lyricAtProgress(lines, getProgressMs())
          const target = index + frac
          const lerp = playingRef.current ? LERP_PLAYING : LERP_IDLE
          focusRef.current += (target - focusRef.current) * lerp

          const focus = focusRef.current
          const indices = [index - 1, index, index + 1]

          for (let slot = 0; slot < 3; slot += 1) {
            const el = slotRefs.current[slot]
            if (!el) continue

            const lineIndex = indices[slot]!
            const role = SLOT_ROLE[slot]!

            if (lineIndex < 0 || lineIndex >= lines.length) {
              opacityRef.current[slot]! += (0 - opacityRef.current[slot]!) * OPACITY_SMOOTH
              el.style.opacity = String(opacityRef.current[slot])
              if (opacityRef.current[slot]! < 0.04) {
                el.style.visibility = "hidden"
                el.setAttribute("aria-hidden", "true")
              }
              continue
            }

            el.style.visibility = "visible"
            el.setAttribute("aria-hidden", role === "active" ? "false" : "true")

            const textEl = el.querySelector<HTMLElement>(".lyrics-carousel-text")
            const display = displayLyric(lines[lineIndex]!.text, role)
            if (textEl && textEl.textContent !== display) {
              textEl.textContent = display
            }

            const offset = lineIndex - focus
            const angleRad = offset * ((TILT_DEG * Math.PI) / 180)
            const y = offset * slotPitch
            const z = (Math.cos(angleRad) - 1) * DEPTH
            const tilt = -offset * TILT_DEG
            const scale = Math.max(0.82, 1 - Math.abs(offset) * 0.08)

            const targetOpacity =
              role === "active" ? 1 : Math.max(0.42, 0.68 - Math.abs(offset) * 0.12)
            opacityRef.current[slot]! +=
              (targetOpacity - opacityRef.current[slot]!) * OPACITY_SMOOTH
            el.style.opacity = String(opacityRef.current[slot])
            el.style.transform = `translateY(calc(-50% + ${y}px)) translateZ(${z}px) rotateX(${tilt}deg) scale(${scale})`
            el.style.zIndex = role === "active" ? "3" : role === "prev" ? "2" : "1"

            el.classList.toggle("lyrics-carousel-line-active", role === "active")
            el.classList.toggle("lyrics-carousel-line-near", role !== "active")
          }
        },
      })
    })

    return () => scope.revert()
  }, [lines, getProgressMs, scrambleKey, large, slotPitch])

  if (!lines.length) return null

  return (
    <div
      ref={rootRef}
      className={
        large
          ? "lyrics-carousel lyrics-carousel-lg pointer-events-none w-full"
          : "lyrics-carousel pointer-events-none w-full"
      }
    >
      <div className={large ? "lyrics-carousel-scene lyrics-carousel-scene-lg" : "lyrics-carousel-scene"}>
        <div className="lyrics-carousel-stage">
          {SLOT_ROLE.map((role, slot) => (
            <div
              key={role}
              ref={(el) => {
                slotRefs.current[slot] = el
              }}
              className="lyrics-carousel-line"
              data-role={role}
            >
              <span className="lyrics-carousel-pixel">
                <span className="lyrics-carousel-text" />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function LyricsPlain({ text, large = false }: { text: string; large?: boolean }) {
  const rows = text
    .split("\n")
    .map((row) => row.trim())
    .filter(Boolean)

  return (
    <div
      className={
        large
          ? "lyrics-carousel lyrics-carousel-lg pointer-events-none w-full text-center"
          : "lyrics-carousel pointer-events-none w-full text-center"
      }
    >
      <div
        className={
          large
            ? "max-h-[min(52vh,28rem)] overflow-hidden text-base leading-relaxed text-viz-muted md:text-lg"
            : "max-h-48 overflow-hidden text-sm leading-relaxed text-viz-muted"
        }
      >
        {rows.slice(0, large ? 16 : 8).map((row) => (
          <p key={row} className="mb-3 px-2">
            {row}
          </p>
        ))}
      </div>
    </div>
  )
}

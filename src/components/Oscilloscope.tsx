import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { animate, createScope, createTimeline, onScroll } from "animejs"
import "animejs/adapters/three"
import {
  createOscilloscope,
  KNOB_TRAVEL,
  type ScopeControlId,
} from "../lib/createOscilloscope"
import { crtGridAlpha, crtWarp, emitWave, engageTriggerHold, sampleWave, signal, type WaveShape } from "../lib/waveBus"
import { ensureTone, isToneAudible, onToneAudible, syncTone, toggleToneAudible } from "../lib/toneEngine"

const SHAPES: WaveShape[] = ["sine", "square", "triangle", "saw"]
const MODE_NUB_X = [-0.255, -0.085, 0.085, 0.255]
const COUPLING_NUB_X = [-0.14, 0, 0.14]
const SLIDER_IDS = new Set<ScopeControlId>(["mode", "coupling"])
const DRAG_KNOBS = new Set<ScopeControlId>([
  "volts",
  "time",
  "vPos",
  "hPos",
  "level",
  "intensity",
  "focus",
])

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function nearestStop(x: number, stops: number[]) {
  let best = 0
  let dist = Infinity
  for (let i = 0; i < stops.length; i += 1) {
    const d = Math.abs(stops[i] - x)
    if (d < dist) {
      dist = d
      best = i
    }
  }
  return best
}

function tFromRot(rot: number) {
  return Math.min(1, Math.max(0, (rot + KNOB_TRAVEL / 2) / KNOB_TRAVEL))
}

function sliderStops(id: ScopeControlId) {
  if (id === "mode") return MODE_NUB_X
  if (id === "coupling") return COUPLING_NUB_X
  return null
}

function applyKnob(id: ScopeControlId, t: number) {
  signal.manual = true
  if (id === "volts") signal.amp = lerp(4, 48, t)
  else if (id === "time") signal.freq = lerp(0.005, 0.055, t)
  else if (id === "vPos") signal.vPos = lerp(-1, 1, t)
  else if (id === "hPos") signal.hPos = lerp(-1, 1, t)
  else if (id === "level") {
    signal.trigger = lerp(-1, 1, t)
    engageTriggerHold()
  }
  else if (id === "intensity") signal.intensity = lerp(0.12, 1, t)
  else if (id === "focus") signal.focus = t
}

function paintCrt(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = "#0a0a0a"
  ctx.fillRect(0, 0, width, height)
  const warp = crtWarp()
  const gridAlpha = crtGridAlpha()

  if (gridAlpha > 0.02) {
    ctx.strokeStyle = `rgba(255,106,0,${gridAlpha})`
    ctx.lineWidth = 1
    ctx.shadowBlur = 0
    for (let i = 1; i < 8; i += 1) {
      const x = (width / 8) * i
      const y = (height / 8) * i
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }
  }

  if (warp.alpha <= 0.002) return

  const cx = width / 2
  const cy = height / 2
  const alpha = (0.28 + signal.intensity * 0.72) * warp.alpha
  ctx.strokeStyle = `rgba(255,106,0,${alpha})`
  ctx.lineWidth = 0.7 + signal.intensity * 1.5 + warp.hot * 2.4
  ctx.shadowColor = "#ff6a00"
  ctx.shadowBlur = warp.blur
  ctx.beginPath()
  const yOff = signal.coupling === 2 ? signal.vPos * height * 0.28 : 0
  const ampMul = (height * 0.42) / 48
  for (let x = 0; x <= width; x += 1) {
    const y = cy + yOff + sampleWave(x, width, ampMul)
    const px = cx + (x - cx) * warp.h
    const py = cy + (y - cy) * warp.v
    if (x === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.stroke()

  if (warp.hot > 0.04) {
    const r = 1.2 + warp.hot * 5.5 * Math.max(warp.h, 0.02) * width * 0.012
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 3)
    g.addColorStop(0, `rgba(255,200,120,${0.55 * warp.hot * warp.alpha})`)
    g.addColorStop(0.35, `rgba(255,106,0,${0.35 * warp.hot * warp.alpha})`)
    g.addColorStop(1, "rgba(255,106,0,0)")
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, r * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.shadowBlur = 0
}

export function Oscilloscope() {
  const trackRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [audible, setAudible] = useState(() => isToneAudible())

  useEffect(() => onToneAudible(() => setAudible(isToneAudible())), [])

  useEffect(() => {
    const track = trackRef.current
    const canvas = canvasRef.current
    if (!track || !canvas) return

    const crtCanvas = document.createElement("canvas")
    crtCanvas.width = 512
    crtCanvas.height = 256
    const crtCtx = crtCanvas.getContext("2d")
    if (!crtCtx) return
    const crtMap = new THREE.CanvasTexture(crtCanvas)
    crtMap.colorSpace = THREE.SRGBColorSpace

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: window.innerWidth > 720,
        alpha: true,
        powerPreference: "default",
        failIfMajorPerformanceCaveat: false,
      })
    } catch {
      crtMap.dispose()
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60)
    const frameW = 5.55
    const frameH = 3.45
    let camDist = 8
    let scrollFocus = 0

    const applyScrollCamera = (focus: number) => {
      const t = Math.min(1, Math.max(0, focus))
      camera.position.set(
        THREE.MathUtils.lerp(0, 0.52, t),
        THREE.MathUtils.lerp(0.04, 0.09, t),
        camDist - t * 0.78,
      )
      camera.lookAt(
        THREE.MathUtils.lerp(0, -0.16, t),
        THREE.MathUtils.lerp(0.04, 0.11, t),
        THREE.MathUtils.lerp(0, -0.17, t),
      )
      camera.updateProjectionMatrix()
    }

    const model = createOscilloscope(crtMap)
    scene.add(model.root)

    const resize = () => {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (width < 2 || height < 2) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      const pad = 1.12
      const vFov = THREE.MathUtils.degToRad(camera.fov)
      const distY = (frameH * pad) / (2 * Math.tan(vFov / 2))
      const distX = (frameW * pad) / (2 * Math.tan(vFov / 2) * camera.aspect)
      const dist = Math.max(distX, distY)
      camDist = dist
      applyScrollCamera(scrollFocus)
      camera.near = Math.max(0.1, dist / 20)
      camera.far = dist * 8
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const scope = createScope({ root: track }).add(() => {
      const tl = createTimeline({
        defaults: { ease: "inOut(3)", duration: 1300 },
        autoplay: onScroll({
          target: track,
          sync: "linear",
          enter: "top top",
          leave: "bottom bottom",
          onUpdate: (observer) => {
            const p = observer.progress
            scrollFocus = p
            model.setInternalsReveal(Math.min(1, Math.max(0, (p - 0.1) / 0.9)))
            applyScrollCamera(p)
          },
        }),
      })

      tl.add(
        model.root,
        {
          rotateY: 72,
          rotateX: 15,
          rotateZ: -7,
        },
        0,
      )

      model.parts.forEach((part) => {
        const explode = part.userData.explode as { x: number; y: number; z: number }
        const delay = (part.userData.explodeDelay as number | undefined) ?? 0
        tl.add(
          part,
          {
            x: explode.x,
            y: explode.y,
            z: explode.z,
          },
          delay,
        )
      })

      const pointer = new THREE.Vector2()
      const raycaster = new THREE.Raycaster()
      raycaster.params.Line.threshold = 0.01
      type Drag = {
        id: ScopeControlId
        startX: number
        startY: number
        startRot: number
        moved: boolean
      }
      let drag: Drag | null = null

      const pickControl = (event: PointerEvent): ScopeControlId | null => {
        const rect = canvas.getBoundingClientRect()
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)
        const hits = raycaster.intersectObjects(model.hitTargets, false)
        const id = hits[0]?.object.userData.control as ScopeControlId | undefined
        return id ?? null
      }

      const plane = new THREE.Plane()
      const planeHit = new THREE.Vector3()
      const planeNormal = new THREE.Vector3()
      const planeOrigin = new THREE.Vector3()
      const planeQuat = new THREE.Quaternion()

      const setPointerNdc = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect()
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)
      }

      const sliderLocalX = (event: PointerEvent, obj: THREE.Object3D) => {
        setPointerNdc(event)
        obj.getWorldPosition(planeOrigin)
        obj.getWorldQuaternion(planeQuat)
        planeNormal.set(0, 0, 1).applyQuaternion(planeQuat)
        plane.setFromNormalAndCoplanarPoint(planeNormal, planeOrigin)
        if (!raycaster.ray.intersectPlane(plane, planeHit)) return null
        return obj.worldToLocal(planeHit).x
      }

      const applySliderIndex = (id: ScopeControlId, index: number) => {
        signal.manual = true
        if (id === "mode") signal.shape = SHAPES[index]
        if (id === "coupling") signal.coupling = index as 0 | 1 | 2
      }

      const punch = (obj: THREE.Object3D) => {
        const sx = obj.scale.x
        const sy = obj.scale.y
        animate(obj.scale, {
          x: [sx, sx * 1.12, sx],
          y: [sy, sy * 1.12, sy],
          duration: 180,
          ease: "out(2)",
        })
      }

      const handleClick = (id: ScopeControlId) => {
        signal.manual = true
        if (id === "power") {
          const on = !signal.power
          signal.power = on ? 1 : 0
          model.setPowerVisual(on)
          punch(model.controls.power)
          animate(signal, {
            beam: on ? 1 : 0,
            duration: on ? 540 : 720,
            ease: on ? "out(3)" : "in(2.4)",
            composition: "replace",
          })
          return
        }
        if (id === "coupling") {
          signal.coupling = ((signal.coupling + 1) % 3) as 0 | 1 | 2
          const nub = model.controls.coupling.userData.nub as THREE.Object3D
          animate(nub.position, {
            x: COUPLING_NUB_X[signal.coupling],
            duration: 160,
            ease: "out(3)",
          })
          return
        }
        if (id === "mode") {
          const index = (SHAPES.indexOf(signal.shape) + 1) % SHAPES.length
          signal.shape = SHAPES[index]
          const nub = model.controls.mode.userData.nub as THREE.Object3D
          animate(nub.position, {
            x: MODE_NUB_X[index],
            duration: 160,
            ease: "out(3)",
          })
          return
        }
        if (id === "vIn") {
          signal.connected = !signal.connected
          punch(model.controls.vIn)
          return
        }
        if (id === "probe") {
          signal.probe = signal.probe === 1 ? 0.1 : 1
          punch(model.controls.probe)
          return
        }
        if (id === "comp") {
          signal.compensate = signal.compensate > 0 ? 0 : 1
          punch(model.controls.comp)
          return
        }
        if (id === "extTrig") {
          signal.extTrig = !signal.extTrig
          punch(model.controls.extTrig)
        }
      }

      const onPointerDown = (event: PointerEvent) => {
        void ensureTone()
        const id = pickControl(event)
        if (!id) return
        event.preventDefault()
        canvas.style.touchAction = "none"
        canvas.setPointerCapture(event.pointerId)
        drag = {
          id,
          startX: event.clientX,
          startY: event.clientY,
          startRot: model.controls[id].rotation.z,
          moved: false,
        }
        if (DRAG_KNOBS.has(id) || SLIDER_IDS.has(id)) canvas.style.cursor = "grabbing"
      }

      const onPointerMove = (event: PointerEvent) => {
        if (!drag) {
          canvas.style.cursor = pickControl(event) ? "pointer" : "default"
          return
        }
        const dist = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
        if (dist > 5) drag.moved = true
        const stops = sliderStops(drag.id)
        if (stops) {
          const nub = model.controls[drag.id].userData.nub as THREE.Object3D
          const x = sliderLocalX(event, model.controls[drag.id])
          if (x == null) return
          const min = stops[0]
          const max = stops[stops.length - 1]
          const clamped = Math.min(max, Math.max(min, x))
          nub.position.x = clamped
          applySliderIndex(drag.id, nearestStop(clamped, stops))
          return
        }
        if (!DRAG_KNOBS.has(drag.id)) return
        const delta = (event.clientX - drag.startX) * 0.012 + (drag.startY - event.clientY) * 0.012
        const limit = KNOB_TRAVEL / 2
        const rot = Math.min(limit, Math.max(-limit, drag.startRot + delta))
        model.controls[drag.id].rotation.z = rot
        applyKnob(drag.id, tFromRot(rot))
      }

      const onPointerUp = (event: PointerEvent) => {
        if (!drag) return
        const { id, moved } = drag
        drag = null
        if (canvas.hasPointerCapture(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId)
        }
        canvas.style.touchAction = "pan-y"
        canvas.style.cursor = pickControl(event) ? "pointer" : "default"

        const stops = sliderStops(id)
        if (stops) {
          if (!moved) {
            handleClick(id)
            return
          }
          const nub = model.controls[id].userData.nub as THREE.Object3D
          const index = nearestStop(nub.position.x, stops)
          applySliderIndex(id, index)
          animate(nub.position, {
            x: stops[index],
            duration: 120,
            ease: "out(3)",
          })
          return
        }

        if (!moved) handleClick(id)
      }

      canvas.style.touchAction = "pan-y"
      canvas.addEventListener("pointerdown", onPointerDown)
      canvas.addEventListener("pointermove", onPointerMove)
      canvas.addEventListener("pointerup", onPointerUp)
      canvas.addEventListener("pointercancel", onPointerUp)

      renderer.setAnimationLoop(() => {
        syncTone()
        paintCrt(crtCtx, crtCanvas.width, crtCanvas.height)
        crtMap.needsUpdate = true
        renderer.render(scene, camera)
      })

      window.addEventListener("resize", resize)

      return () => {
        window.removeEventListener("resize", resize)
        ro.disconnect()
        canvas.removeEventListener("pointerdown", onPointerDown)
        canvas.removeEventListener("pointermove", onPointerMove)
        canvas.removeEventListener("pointerup", onPointerUp)
        canvas.removeEventListener("pointercancel", onPointerUp)
        renderer.setAnimationLoop(null)
      }
    })

    return () => {
      ro.disconnect()
      scope.revert()
      model.dispose()
      crtMap.dispose()
      renderer.dispose()
    }
  }, [])

  return (
    <section ref={trackRef} className="scope-track relative">
      {/* Pin ~60% scroll progress; then scope scrolls up naturally while animation runs 60→100% */}
      <div className="scope-pin">
        <div className="scope-stage sticky top-10 z-10 flex flex-col">
          <div className="flex items-center justify-between gap-3 px-4 pt-4 md:px-8">
            <p className="text-[11px] tracking-[0.22em] text-phos uppercase">SCOPE</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                className={
                  audible
                    ? "border border-phos bg-phos px-3 py-1 text-[11px] tracking-[0.18em] text-void uppercase"
                    : "border border-phos/40 px-3 py-1 text-[11px] tracking-[0.18em] text-phos uppercase hover:border-phos hover:bg-phos hover:text-void"
                }
                onMouseEnter={() => emitWave("hover")}
                onMouseLeave={() => emitWave("idle")}
                onClick={() => {
                  emitWave("commit")
                  void toggleToneAudible()
                }}
              >
                {audible ? "AUD ON" : "AUD OFF"}
              </button>
              <p className="hidden text-[11px] tracking-[0.16em] text-muted uppercase sm:inline">
                live · drag knobs / sliders
              </p>
            </div>
          </div>
          <canvas ref={canvasRef} className="block min-h-0 w-full flex-1" />
        </div>
      </div>
      <div className="scope-runway h-[79vh]" aria-hidden="true" />
    </section>
  )
}

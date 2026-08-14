import * as THREE from "three"
import type { WaveShape } from "./waveBus"

export type ScopePart = THREE.Object3D

type Vec = { x: number; y: number; z: number }

const PHOS = 0xff6a00
const EXPLODE = 1.7
const INTERNAL_EXPLODE = 2.2
const PANEL_EXPLODE = 1.55
export const KNOB_TRAVEL = Math.PI * 1.5

export type ScopeControlId =
  | "volts"
  | "time"
  | "vPos"
  | "hPos"
  | "level"
  | "mode"
  | "intensity"
  | "focus"
  | "coupling"
  | "power"
  | "vIn"
  | "probe"
  | "comp"
  | "extTrig"

function setKnobT(obj: THREE.Object3D, t: number) {
  obj.rotation.z = (t - 0.5) * KNOB_TRAVEL
}

function tagHit(
  obj: THREE.Object3D,
  id: ScopeControlId,
  geo: THREE.BufferGeometry,
  hitMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
  hitTargets: THREE.Object3D[],
  z = 0.08,
) {
  geometries.push(geo)
  const mesh = new THREE.Mesh(geo, hitMat)
  mesh.position.z = z
  mesh.userData.control = id
  obj.add(mesh)
  hitTargets.push(mesh)
}

function markPart(obj: THREE.Object3D, explode: Vec, scale = EXPLODE) {
  obj.userData.rest = { x: obj.position.x, y: obj.position.y, z: obj.position.z }
  obj.userData.explode = {
    x: obj.position.x + explode.x * scale,
    y: obj.position.y + explode.y * scale,
    z: obj.position.z + explode.z * scale,
  }
}

function roundedRectShape(width: number, height: number, radius: number) {
  const w = width / 2
  const h = height / 2
  const r = Math.min(radius, w, h)
  const shape = new THREE.Shape()
  shape.moveTo(-w + r, -h)
  shape.lineTo(w - r, -h)
  shape.quadraticCurveTo(w, -h, w, -h + r)
  shape.lineTo(w, h - r)
  shape.quadraticCurveTo(w, h, w - r, h)
  shape.lineTo(-w + r, h)
  shape.quadraticCurveTo(-w, h, -w, h - r)
  shape.lineTo(-w, -h + r)
  shape.quadraticCurveTo(-w, -h, -w + r, -h)
  return shape
}

function circleLoop(radius: number, segments = 32) {
  const pts: THREE.Vector3[] = []
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2
    pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0))
  }
  return new THREE.BufferGeometry().setFromPoints(pts)
}

export function createOscilloscope(crtMap: THREE.CanvasTexture) {
  const root = new THREE.Group()
  const parts: ScopePart[] = []
  const materials: THREE.Material[] = []
  const geometries: THREE.BufferGeometry[] = []
  const textures: THREE.Texture[] = []
  const hitTargets: THREE.Object3D[] = []

  const line = new THREE.LineBasicMaterial({
    color: PHOS,
    transparent: true,
    opacity: 0.92,
  })
  const lineDim = new THREE.LineBasicMaterial({
    color: PHOS,
    transparent: true,
    opacity: 0.45,
  })
  const ghost = new THREE.MeshBasicMaterial({
    color: 0x0a0a0a,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  })
  const bodyGhost = new THREE.MeshBasicMaterial({
    color: 0x1a120c,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
  })
  const tubeGhost = new THREE.MeshBasicMaterial({
    color: 0x2a1810,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
  })
  const crtMat = new THREE.MeshBasicMaterial({ map: crtMap })
  const powerFill = new THREE.MeshBasicMaterial({
    color: PHOS,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  })
  const ledFill = new THREE.MeshBasicMaterial({
    color: PHOS,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  })
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const hideLine = line.clone()
  const hideDim = lineDim.clone()
  const hideFill = tubeGhost.clone()
  const hideBoard = ghost.clone()
  for (const mat of [hideLine, hideDim, hideFill, hideBoard]) {
    mat.transparent = true
    mat.opacity = 0
  }
  materials.push(
    line,
    lineDim,
    ghost,
    bodyGhost,
    tubeGhost,
    crtMat,
    powerFill,
    ledFill,
    hitMat,
    hideLine,
    hideDim,
    hideFill,
    hideBoard,
  )

  const track = (obj: THREE.Object3D, explode: Vec, delay = 0, scale = EXPLODE) => {
    markPart(obj, explode, scale)
    obj.userData.explodeDelay = delay
    root.add(obj)
    parts.push(obj)
  }

  const label = (
    parent: THREE.Object3D,
    text: string,
    x: number,
    y: number,
    size = 0.1,
    opacity = 1,
  ) => {
    const mesh = makeLabel(text, size, textures, materials, geometries, opacity)
    mesh.position.set(x, y, 0.09)
    parent.add(mesh)
  }

  const bodyW = 4.95
  const bodyH = 2.92
  const bodyD = 2.2
  const bodyRadius = 0.16
  const bodyShape = roundedRectShape(bodyW, bodyH, bodyRadius)
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyD,
    bevelEnabled: false,
    curveSegments: 12,
    steps: 1,
  })
  bodyGeo.translate(0, 0, -bodyD / 2)
  geometries.push(bodyGeo)
  const body = new THREE.Group()
  body.add(new THREE.Mesh(bodyGeo, bodyGhost))
  const zFront = bodyD / 2
  const zBack = -bodyD / 2
  const frontLoop = shapeOutline(bodyShape, zFront)
  const backLoop = shapeOutline(bodyShape, zBack)
  geometries.push(frontLoop, backLoop)
  body.add(new THREE.LineLoop(frontLoop, line))
  body.add(new THREE.LineLoop(backLoop, line))
  const depthEdges = makeDepthEdges(bodyW, bodyH, zFront, zBack)
  geometries.push(depthEdges)
  body.add(new THREE.LineSegments(depthEdges, line))
  body.position.set(0, 0, -bodyD / 2 - 0.06)
  track(body, { x: 0, y: 0, z: -1.12 }, 50)

  const faceW = 5.1
  const faceH = 3.05
  const faceGeo = new THREE.ExtrudeGeometry(roundedRectShape(faceW, faceH, 0.16), {
    depth: 0.1,
    bevelEnabled: false,
    curveSegments: 10,
  })
  faceGeo.translate(0, 0, -0.05)
  geometries.push(faceGeo)
  const faceEdges = new THREE.EdgesGeometry(faceGeo, 18)
  geometries.push(faceEdges)
  const face = new THREE.Group()
  face.add(new THREE.Mesh(faceGeo, ghost))
  face.add(new THREE.LineSegments(faceEdges, line))
  track(face, { x: 0.06, y: 0.52, z: 0.46 }, 0, PANEL_EXPLODE)

  const crtX = -1.2
  const crtY = 0.38
  const crtW = 2.18
  const crtH = 1.62

  const crtShape = roundedRectShape(crtW, crtH, 0.08)
  const crtGeo = new THREE.ShapeGeometry(crtShape, 12)
  applyBoxUVs(crtGeo)
  geometries.push(crtGeo)
  const crt = new THREE.Mesh(crtGeo, crtMat)
  crt.position.set(crtX, crtY, 0.062)
  track(crt, { x: -0.18, y: 0.14, z: 1.05 }, 90, PANEL_EXPLODE)

  const crtBezel = makeModule(2.32, 1.76, 0.1, line, ghost, geometries)
  crtBezel.position.set(crtX, crtY, 0.04)
  track(crtBezel, { x: -0.22, y: 0.16, z: 1.18 }, 120, PANEL_EXPLODE)

  const tube = makeCrtTube(hideLine, hideFill, geometries)
  tube.position.set(crtX, crtY, 0.02)
  tube.visible = false
  track(tube, { x: -0.42, y: 0.16, z: -0.44 }, 420, INTERNAL_EXPLODE)

  const pcb = makePcb(hideLine, hideDim, hideBoard, geometries)
  pcb.position.set(0, 0.14, 0)
  pcb.rotation.x = -0.12

  const pcbPsu = makePcbPsu(hideLine, hideDim, hideBoard, geometries)
  pcbPsu.position.set(0.06, -0.54, 0.05)
  pcbPsu.rotation.x = -0.24

  const psu = makeAnalogPsu(hideLine, hideDim, hideBoard, hideFill, geometries)
  psu.position.set(0.82, -0.06, -0.05)
  psu.rotation.set(-0.06, -0.42, 0.04)

  const ribbon = makeRibbonCable(hideLine, hideDim, hideBoard, geometries, 12, 0.52)
  ribbon.position.set(0.02, -0.18, 0.04)
  ribbon.rotation.x = -0.18

  const hvHarness = makeWireHarness(hideLine, hideDim, geometries, 4)
  hvHarness.position.set(0.46, -0.02, 0.02)
  hvHarness.rotation.set(-0.05, -0.25, 0.08)

  const internals = new THREE.Group()
  internals.position.set(-0.02, 0.16, -0.22)
  internals.rotation.y = Math.PI / 2
  internals.add(pcb, pcbPsu, psu, ribbon, hvHarness)
  root.add(internals)

  pcb.visible = false
  pcbPsu.visible = false
  psu.visible = false
  ribbon.visible = false
  hvHarness.visible = false

  track(internals, { x: 0.06, y: 0.05, z: -0.24 }, 440, INTERNAL_EXPLODE * 0.9)

  track(pcb, { x: 0.24, y: 0.12, z: -0.34 }, 460, INTERNAL_EXPLODE)
  track(pcbPsu, { x: 0.2, y: -0.22, z: -0.3 }, 480, INTERNAL_EXPLODE)
  track(psu, { x: 0.52, y: 0.08, z: -0.36 }, 520, INTERNAL_EXPLODE)
  track(ribbon, { x: 0.14, y: -0.12, z: -0.24 }, 500, INTERNAL_EXPLODE)
  track(hvHarness, { x: 0.34, y: 0.05, z: -0.2 }, 540, INTERNAL_EXPLODE)

  label(pcb, "MAIN", 0, 0.66, 0.085, 0.62)
  label(pcbPsu, "AUX", 0, 0.44, 0.075, 0.62)
  label(pcbPsu, "+/-15V", 0, -0.38, 0.07, 0.55)
  label(psu, "LINE", -0.08, 0.56, 0.08, 0.62)

  const probes = makeModule(2.32, 0.44, 0.06, line, ghost, geometries)
  probes.position.set(crtX, -1.08, 0.04)
  const probeBnc = makeBnc(line, ghost, geometries)
  probeBnc.position.set(-0.55, 0.02, 0.05)
  probes.add(probeBnc)
  tagHit(probeBnc, "probe", new THREE.CircleGeometry(0.11, 16), hitMat, geometries, hitTargets, 0.06)
  label(probes, "PROBE", -0.55, -0.12, 0.09)
  const probeComp = makeBnc(line, ghost, geometries)
  probeComp.scale.setScalar(0.72)
  probeComp.position.set(0.12, 0.02, 0.05)
  probes.add(probeComp)
  tagHit(probeComp, "comp", new THREE.CircleGeometry(0.12, 16), hitMat, geometries, hitTargets, 0.06)
  label(probes, "COMP", 0.12, -0.12, 0.09)
  label(probes, "PROBES", 0.7, 0.02, 0.095, 0.95)
  track(probes, { x: -0.35, y: -0.88, z: 0.82 }, 160)

  const vertical = makeModule(1.02, 1.12, 0.05, line, ghost, geometries)
  vertical.position.set(0.62, 0.58, 0.04)
  label(vertical, "VERTICAL", 0, 0.48, 0.105, 0.95)
  const vIn = makeBnc(line, ghost, geometries)
  vIn.position.set(-0.32, 0.28, 0.05)
  vertical.add(vIn)
  tagHit(vIn, "vIn", new THREE.CircleGeometry(0.11, 16), hitMat, geometries, hitTargets, 0.06)
  label(vertical, "CH1", -0.08, 0.28, 0.095)
  const volts = makeKnob(0.18, line, ghost, geometries)
  volts.position.set(-0.22, -0.18, 0.05)
  vertical.add(volts)
  tagHit(volts, "volts", new THREE.CircleGeometry(0.19, 20), hitMat, geometries, hitTargets)
  setKnobT(volts, (12 - 4) / 44)
  label(vertical, "VOLTS/DIV", -0.22, -0.44, 0.092)
  const vPos = makeKnob(0.1, line, ghost, geometries)
  vPos.position.set(0.28, -0.16, 0.05)
  vertical.add(vPos)
  tagHit(vPos, "vPos", new THREE.CircleGeometry(0.11, 20), hitMat, geometries, hitTargets)
  setKnobT(vPos, 0.5)
  label(vertical, "V POS", 0.28, -0.44, 0.092)
  track(vertical, { x: 0.58, y: 0.48, z: 0.88 }, 200)

  const trigger = makeModule(1.02, 1.12, 0.05, line, ghost, geometries)
  trigger.position.set(1.72, 0.58, 0.04)
  label(trigger, "TRIGGER", 0, 0.48, 0.105, 0.95)
  const level = makeKnob(0.13, line, ghost, geometries)
  level.position.set(0, 0.22, 0.05)
  trigger.add(level)
  tagHit(level, "level", new THREE.CircleGeometry(0.14, 20), hitMat, geometries, hitTargets)
  setKnobT(level, 0.5)
  label(trigger, "LEVEL", 0, 0.38, 0.092)
  const mode = makeToggle(line, ghost, geometries, 0.72)
  mode.position.set(0, -0.26, 0.05)
  trigger.add(mode)
  tagHit(mode, "mode", new THREE.PlaneGeometry(0.78, 0.2), hitMat, geometries, hitTargets, 0.05)
  const modeNub = mode.userData.nub as THREE.Object3D
  const modeNubX = [-0.255, -0.085, 0.085, 0.255]
  modeNub.position.x = modeNubX[0]
  label(trigger, "MODE", 0, -0.08, 0.095, 0.95)
  label(trigger, "SIN", -0.255, -0.42, 0.082)
  label(trigger, "SQ", -0.085, -0.42, 0.082)
  label(trigger, "TRI", 0.085, -0.42, 0.082)
  label(trigger, "SAW", 0.255, -0.42, 0.082)
  track(trigger, { x: 1.18, y: 0.44, z: 0.92 }, 240)

  const horizontal = makeModule(1.02, 1.16, 0.05, line, ghost, geometries)
  horizontal.position.set(0.62, -0.62, 0.04)
  const time = makeKnob(0.22, line, ghost, geometries)
  time.position.set(0.02, 0.12, 0.05)
  horizontal.add(time)
  tagHit(time, "time", new THREE.CircleGeometry(0.23, 20), hitMat, geometries, hitTargets)
  setKnobT(time, (0.018 - 0.005) / 0.05)
  label(horizontal, "TIME/DIV", 0.02, 0.42, 0.098)
  const coupling = makeToggle(line, ghost, geometries)
  coupling.position.set(-0.18, -0.28, 0.05)
  horizontal.add(coupling)
  tagHit(coupling, "coupling", new THREE.PlaneGeometry(0.46, 0.14), hitMat, geometries, hitTargets, 0.05)
  const couplingNub = coupling.userData.nub as THREE.Object3D
  couplingNub.position.x = 0.14
  label(horizontal, "GND", -0.32, -0.42, 0.082)
  label(horizontal, "AC", -0.18, -0.42, 0.082)
  label(horizontal, "DC", -0.04, -0.42, 0.082)
  const intensity = makeKnob(0.075, line, ghost, geometries)
  intensity.position.set(0.34, -0.12, 0.05)
  horizontal.add(intensity)
  tagHit(intensity, "intensity", new THREE.CircleGeometry(0.085, 16), hitMat, geometries, hitTargets)
  setKnobT(intensity, 0.85)
  label(horizontal, "INT", 0.34, 0.02, 0.088)
  const extTrig = makeBnc(line, ghost, geometries)
  extTrig.position.set(0.34, -0.38, 0.05)
  horizontal.add(extTrig)
  tagHit(extTrig, "extTrig", new THREE.CircleGeometry(0.11, 16), hitMat, geometries, hitTargets, 0.06)
  label(horizontal, "EXT", 0.34, -0.52, 0.088)
  track(horizontal, { x: 0.52, y: -0.78, z: 0.88 }, 280)

  const power = makeModule(1.02, 1.16, 0.05, line, ghost, geometries)
  power.position.set(1.72, -0.62, 0.04)
  label(power, "POWER", 0, 0.5, 0.105, 0.95)
  const hPos = makeKnob(0.11, line, ghost, geometries)
  hPos.position.set(-0.24, 0.22, 0.05)
  power.add(hPos)
  tagHit(hPos, "hPos", new THREE.CircleGeometry(0.12, 20), hitMat, geometries, hitTargets)
  setKnobT(hPos, 0.5)
  label(power, "H POS", -0.24, 0.38, 0.092)
  const focus = makeKnob(0.11, line, ghost, geometries)
  focus.position.set(0.24, 0.22, 0.05)
  power.add(focus)
  tagHit(focus, "focus", new THREE.CircleGeometry(0.12, 20), hitMat, geometries, hitTargets)
  setKnobT(focus, 1)
  label(power, "FOCUS", 0.24, 0.38, 0.092)
  const led = makeLed(line, ledFill, geometries)
  led.position.set(-0.28, -0.12, 0.05)
  power.add(led)
  label(power, "ON", -0.28, 0.02, 0.088)
  const pwrSwitch = makeButton(0.4, 0.26, 0.06, line, powerFill, geometries)
  pwrSwitch.position.set(0.14, -0.32, 0.05)
  power.add(pwrSwitch)
  tagHit(pwrSwitch, "power", new THREE.PlaneGeometry(0.42, 0.28), hitMat, geometries, hitTargets, 0.05)
  label(power, "POWER", 0.14, -0.52, 0.092)
  track(power, { x: 1.12, y: -0.74, z: 0.86 }, 320)

  const controls: Record<ScopeControlId, THREE.Object3D> = {
    volts,
    time,
    vPos,
    hPos,
    level,
    mode,
    intensity,
    focus,
    coupling,
    power: pwrSwitch,
    vIn,
    probe: probeBnc,
    comp: probeComp,
    extTrig,
  }

  return {
    root,
    parts,
    face,
    controls,
    hitTargets,
    setInternalsReveal(amount: number) {
      const t = Math.min(1, Math.max(0, amount))
      const ease = t * t * (3 - 2 * t)
      hideLine.opacity = 0.96 * ease
      hideDim.opacity = 0.58 * ease
      hideFill.opacity = 0.42 * ease
      hideBoard.opacity = 0.38 * ease
      const vis = t > 0.02
      tube.visible = vis
      pcb.visible = vis
      pcbPsu.visible = vis
      psu.visible = vis
      ribbon.visible = vis
      hvHarness.visible = vis
    },
    setPowerVisual(on: boolean) {
      ledFill.opacity = on ? 0.55 : 0.08
      powerFill.opacity = on ? 0.28 : 0.1
    },
    setCouplingVisual(index: 0 | 1 | 2) {
      couplingNub.position.x = [-0.14, 0, 0.14][index]
    },
    setModeVisual(shape: WaveShape) {
      const index = ["sine", "square", "triangle", "saw"].indexOf(shape)
      modeNub.position.x = modeNubX[Math.max(0, index)]
    },
    dispose() {
      for (const geo of geometries) geo.dispose()
      for (const mat of materials) mat.dispose()
      for (const tex of textures) tex.dispose()
    },
  }
}

function makeLabel(
  text: string,
  size: number,
  textures: THREE.Texture[],
  materials: THREE.Material[],
  geometries: THREE.BufferGeometry[],
  opacity: number,
) {
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) {
    return new THREE.Mesh()
  }
  const fontSize = 92
  const font = `700 ${fontSize}px "IBM Plex Mono", ui-monospace, monospace`
  ctx.font = font
  const padX = 36
  const width = Math.max(160, Math.ceil(ctx.measureText(text).width) + padX * 2)
  const height = 128
  canvas.width = width
  canvas.height = height
  ctx.font = font
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.lineJoin = "round"
  ctx.miterLimit = 2
  ctx.lineWidth = 12
  ctx.strokeStyle = "#0a0a0a"
  ctx.fillStyle = "#ff8a1a"
  const cx = width / 2
  const cy = height / 2 + 4
  ctx.strokeText(text, cx, cy)
  ctx.fillText(text, cx, cy)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  textures.push(tex)
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  materials.push(mat)
  const geo = new THREE.PlaneGeometry(size * (width / height), size)
  geometries.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.raycast = () => {}
  return mesh
}

function applyBoxUVs(geo: THREE.BufferGeometry) {
  geo.computeBoundingBox()
  const box = geo.boundingBox
  if (!box) return
  const pos = geo.attributes.position
  const uvs = new Float32Array(pos.count * 2)
  const dx = box.max.x - box.min.x || 1
  const dy = box.max.y - box.min.y || 1
  for (let i = 0; i < pos.count; i += 1) {
    uvs[i * 2] = (pos.getX(i) - box.min.x) / dx
    uvs[i * 2 + 1] = (pos.getY(i) - box.min.y) / dy
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2))
}

function makeKnob(
  radius: number,
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const cyl = new THREE.CylinderGeometry(radius, radius * 1.04, 0.09, 28)
  cyl.rotateX(Math.PI / 2)
  geometries.push(cyl)
  group.add(new THREE.Mesh(cyl, ghost))
  const edges = new THREE.EdgesGeometry(cyl, 20)
  geometries.push(edges)
  group.add(new THREE.LineSegments(edges, line))

  const inner = circleLoop(radius * 0.55)
  geometries.push(inner)
  const innerLine = new THREE.LineLoop(inner, line)
  innerLine.position.z = 0.055
  group.add(innerLine)

  const tick = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, radius * 0.18, 0.06),
    new THREE.Vector3(0, radius * 0.92, 0.06),
  ])
  geometries.push(tick)
  group.add(new THREE.Line(tick, line))
  return group
}

function makeBnc(
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const cyl = new THREE.CylinderGeometry(0.09, 0.1, 0.08, 16)
  cyl.rotateX(Math.PI / 2)
  geometries.push(cyl)
  group.add(new THREE.Mesh(cyl, ghost))
  const edges = new THREE.EdgesGeometry(cyl, 20)
  geometries.push(edges)
  group.add(new THREE.LineSegments(edges, line))
  const hole = circleLoop(0.035, 16)
  geometries.push(hole)
  const holeLine = new THREE.LineLoop(hole, line)
  holeLine.position.z = 0.045
  group.add(holeLine)
  return group
}

function makeButton(
  width: number,
  height: number,
  depth: number,
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const shape = roundedRectShape(width, height, Math.min(width, height) * 0.22)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 6,
  })
  geo.translate(0, 0, -depth / 2)
  geometries.push(geo)
  group.add(new THREE.Mesh(geo, ghost))
  const front = shapeOutline(shape, depth / 2)
  geometries.push(front)
  group.add(new THREE.LineLoop(front, line))
  return group
}

function makeModule(
  width: number,
  height: number,
  radius: number,
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const shape = roundedRectShape(width, height, radius)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.03,
    bevelEnabled: false,
    curveSegments: 8,
  })
  geo.translate(0, 0, -0.015)
  geometries.push(geo)
  group.add(new THREE.Mesh(geo, ghost))
  const outline = shapeOutline(shape, 0.016)
  geometries.push(outline)
  group.add(new THREE.LineLoop(outline, line))
  return group
}

function makeToggle(
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
  slotWidth = 0.44,
) {
  const group = new THREE.Group()
  const slot = roundedRectShape(slotWidth, 0.11, 0.05)
  const slotGeo = new THREE.ExtrudeGeometry(slot, {
    depth: 0.03,
    bevelEnabled: false,
    curveSegments: 6,
  })
  slotGeo.translate(0, 0, -0.015)
  geometries.push(slotGeo)
  group.add(new THREE.Mesh(slotGeo, ghost))
  const slotOutline = shapeOutline(slot, 0.016)
  geometries.push(slotOutline)
  group.add(new THREE.LineLoop(slotOutline, line))

  const nub = roundedRectShape(0.12, 0.08, 0.02)
  const nubGeo = new THREE.ExtrudeGeometry(nub, {
    depth: 0.04,
    bevelEnabled: false,
    curveSegments: 4,
  })
  nubGeo.translate(0, 0, -0.01)
  geometries.push(nubGeo)
  const nubGroup = new THREE.Group()
  nubGroup.add(new THREE.Mesh(nubGeo, ghost))
  const nubOutline = shapeOutline(nub, 0.03)
  geometries.push(nubOutline)
  nubGroup.add(new THREE.LineLoop(nubOutline, line))
  group.add(nubGroup)
  group.userData.nub = nubGroup
  return group
}

function makeLed(
  line: THREE.LineBasicMaterial,
  fill: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const disc = new THREE.CircleGeometry(0.045, 16)
  geometries.push(disc)
  group.add(new THREE.Mesh(disc, fill))
  const ring = circleLoop(0.052, 16)
  geometries.push(ring)
  group.add(new THREE.LineLoop(ring, line))
  return group
}

function addPcbSubstrate(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  w: number,
  h: number,
  t: number,
) {
  const top = t / 2
  const bot = -t / 2
  const boardShape = roundedRectShape(w, h, Math.min(0.055, w * 0.03))
  const boardGeo = new THREE.ExtrudeGeometry(boardShape, {
    depth: t,
    bevelEnabled: false,
    curveSegments: 12,
  })
  boardGeo.translate(0, 0, bot)
  geometries.push(boardGeo)
  group.add(new THREE.Mesh(boardGeo, ghost))

  const topOutline = shapeOutline(boardShape, top)
  const botOutline = shapeOutline(boardShape, bot)
  geometries.push(topOutline, botOutline)
  group.add(new THREE.LineLoop(topOutline, line))
  group.add(new THREE.LineLoop(botOutline, lineDim))

  const sideEdges = makeDepthEdges(w * 0.92, h * 0.92, top, bot)
  geometries.push(sideEdges)
  group.add(new THREE.LineSegments(sideEdges, lineDim))

  for (const [mx, my] of [
    [-w / 2 + 0.12, h / 2 - 0.12],
    [w / 2 - 0.12, h / 2 - 0.12],
    [-w / 2 + 0.12, -h / 2 + 0.12],
    [w / 2 - 0.12, -h / 2 + 0.12],
  ]) {
    addMountHole(group, geometries, line, lineDim, mx, my, top, bot)
  }

  addGroundPour(group, geometries, lineDim, w, h, top)
  return { top, bot, traceZ: top + 0.004 }
}

function makePcb(
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const w = 1.82
  const h = 1.46
  const t = 0.072
  const { top, bot, traceZ } = addPcbSubstrate(group, geometries, line, lineDim, ghost, w, h, t)

  addDip3D(group, geometries, line, lineDim, ghost, -0.02, 0.34, 0.62, 0.3, 14, top, bot, 0.1)
  addDip3D(group, geometries, line, lineDim, ghost, -0.48, 0.08, 0.36, 0.2, 8, top, bot, 0.085)
  addDip3D(group, geometries, line, lineDim, ghost, 0.42, 0.28, 0.44, 0.24, 8, top, bot, 0.088)
  addDip3D(group, geometries, line, lineDim, ghost, 0.46, -0.08, 0.38, 0.2, 8, top, bot, 0.085)
  addDip3D(group, geometries, line, lineDim, ghost, -0.38, -0.34, 0.52, 0.22, 7, top, bot, 0.082)
  addDip3D(group, geometries, line, lineDim, ghost, 0.08, -0.38, 0.34, 0.18, 4, top, bot, 0.07)

  addCrystal(group, geometries, line, lineDim, ghost, -0.68, 0.42, top, 0.11, 0.055)
  addCrystal(group, geometries, line, lineDim, ghost, -0.68, 0.18, top, 0.09, 0.048)

  addElectroCap(group, geometries, line, lineDim, ghost, 0.72, 0.46, top, 0.075, 0.11)
  addElectroCap(group, geometries, line, lineDim, ghost, 0.72, 0.24, top, 0.07, 0.095)
  addElectroCap(group, geometries, line, lineDim, ghost, 0.72, 0.02, top, 0.065, 0.085)
  addElectroCap(group, geometries, line, lineDim, ghost, 0.72, -0.2, top, 0.06, 0.078)

  addInductor(group, geometries, line, lineDim, ghost, -0.62, -0.18, top, 0.12, 0.055)
  addInductor(group, geometries, line, lineDim, ghost, -0.62, -0.38, top, 0.1, 0.048)

  addRegulator(group, geometries, line, ghost, 0.18, -0.52, top, bot, 0.16, 0.12)

  for (const [tx, ty] of [
    [-0.22, 0.14],
    [-0.12, 0.02],
    [0.12, 0.16],
    [0.24, 0.04],
    [0.02, -0.12],
    [-0.28, -0.14],
    [0.34, -0.28],
  ]) {
    addTo92(group, geometries, line, ghost, tx, ty, top, 0.038)
  }

  const smdR: [number, number, number][] = [
    [-0.58, 0.32, 0.11],
    [-0.58, 0.24, 0.1],
    [-0.5, 0.16, 0.12],
    [-0.14, 0.12, 0.09],
    [-0.14, 0.04, 0.1],
    [0.18, 0.36, 0.11],
    [0.28, 0.12, 0.095],
    [0.38, 0.42, 0.1],
    [0.52, -0.32, 0.12],
    [0.28, -0.22, 0.09],
    [-0.08, -0.22, 0.11],
    [-0.42, -0.08, 0.1],
    [-0.22, -0.48, 0.095],
    [0.02, -0.48, 0.1],
  ]
  for (let i = 0; i < smdR.length; i += 1) {
    const [rx, ry, rl] = smdR[i]
    addSmdResistor(group, geometries, line, lineDim, ghost, rx, ry, rl, top, i % 2 === 1)
  }

  const smdC: [number, number, number][] = [
    [-0.46, 0.32, 0.045],
    [-0.34, 0.22, 0.04],
    [-0.06, 0.22, 0.042],
    [0.22, 0.22, 0.038],
    [0.52, 0.12, 0.044],
    [0.42, -0.18, 0.04],
    [-0.18, -0.28, 0.046],
    [-0.48, -0.48, 0.042],
    [0.52, -0.42, 0.04],
  ]
  for (const [cx, cy, cr] of smdC) {
    addSmdCap(group, geometries, line, ghost, cx, cy, cr, top)
  }

  addPinHeader(group, geometries, line, lineDim, ghost, -0.74, -0.52, 10, top, bot, 0.06)
  addPinHeader(group, geometries, line, lineDim, ghost, 0.62, -0.54, 8, top, bot, 0.055)
  addPinHeader(group, geometries, line, lineDim, ghost, 0.74, 0.52, 6, top, bot, 0.05, Math.PI / 2)

  addPot(group, geometries, line, ghost, -0.74, 0.02, top, 0.07)

  for (const [vx, vy] of [
    [-0.28, 0.22],
    [-0.28, -0.02],
    [0.02, 0.08],
    [0.32, 0.18],
    [0.42, -0.02],
    [-0.12, -0.32],
    [0.18, -0.32],
    [-0.52, 0.02],
    [0.58, 0.32],
    [-0.02, -0.52],
    [0.38, 0.52],
    [-0.62, -0.52],
  ]) {
    addVia(group, geometries, line, lineDim, vx, vy, top, bot)
  }

  const routes: [number, number][][] = [
    [[-0.48, 0.2], [-0.48, 0.08], [-0.38, 0.08], [-0.38, -0.34]],
    [[-0.02, 0.2], [-0.02, 0.08], [0.08, 0.08], [0.08, -0.38]],
    [[0.42, 0.16], [0.42, 0.04], [0.52, 0.04], [0.52, -0.32]],
    [[0.46, -0.08], [0.58, -0.08], [0.58, -0.42]],
    [[-0.38, -0.34], [-0.38, -0.48], [0.18, -0.48], [0.18, -0.52]],
    [[-0.68, 0.3], [-0.58, 0.3], [-0.58, 0.24]],
    [[0.72, 0.46], [0.72, -0.2], [0.58, -0.2], [0.58, -0.32]],
    [[-0.62, -0.18], [-0.52, -0.18], [-0.52, -0.08]],
  ]
  for (const route of routes) {
    addTraceRoute(group, geometries, lineDim, route, traceZ)
  }

  for (let i = 0; i < 7; i += 1) {
    const y = -0.46 + i * 0.08
    addTraceRoute(
      group,
      geometries,
      lineDim,
      [
        [-0.68, y],
        [0.58, y],
      ],
      traceZ - 0.001,
    )
  }

  return group
}

function addMountHole(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  x: number,
  y: number,
  top: number,
  bot: number,
) {
  const ring = circleLoop(0.055, 14)
  geometries.push(ring)
  const topRing = new THREE.LineLoop(ring, line)
  topRing.position.set(x, y, top + 0.002)
  group.add(topRing)
  const botRing = new THREE.LineLoop(ring.clone(), lineDim)
  botRing.position.set(x, y, bot - 0.002)
  group.add(botRing)
  const bore = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(x, y, top + 0.002),
    new THREE.Vector3(x, y, bot - 0.002),
  ])
  geometries.push(bore)
  group.add(new THREE.Line(bore, lineDim))
}

function addGroundPour(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  lineDim: THREE.LineBasicMaterial,
  w: number,
  h: number,
  top: number,
) {
  const inset = 0.18
  const shape = roundedRectShape(w - inset * 2, h - inset * 2, 0.04)
  const outline = shapeOutline(shape, top + 0.003)
  geometries.push(outline)
  group.add(new THREE.LineLoop(outline, lineDim))
}

function addTraceRoute(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  mat: THREE.LineBasicMaterial,
  points: [number, number][],
  z: number,
) {
  if (points.length < 2) return
  const pts = points.map(([x, y]) => new THREE.Vector3(x, y, z))
  const geo = new THREE.BufferGeometry().setFromPoints(pts)
  geometries.push(geo)
  group.add(new THREE.Line(geo, mat))
}

function addDip3D(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  width: number,
  height: number,
  pinsPerSide: number,
  top: number,
  bot: number,
  bodyH: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const shape = roundedRectShape(width, height, 0.014)
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: bodyH,
    bevelEnabled: false,
    curveSegments: 6,
  })
  bodyGeo.translate(0, 0, top)
  geometries.push(bodyGeo)
  part.add(new THREE.Mesh(bodyGeo, ghost))

  const topEdge = shapeOutline(shape, top + bodyH)
  const midEdge = shapeOutline(shape, top + bodyH * 0.5)
  geometries.push(topEdge, midEdge)
  part.add(new THREE.LineLoop(topEdge, line))
  part.add(new THREE.LineLoop(midEdge, lineDim))

  const notch = circleLoop(height * 0.11, 10)
  geometries.push(notch)
  const notchLoop = new THREE.LineLoop(notch, line)
  notchLoop.position.set(-width / 2 + 0.035, 0, top + bodyH - 0.004)
  part.add(notchLoop)

  for (let i = 0; i < pinsPerSide; i += 1) {
    const t = pinsPerSide === 1 ? 0.5 : i / (pinsPerSide - 1)
    const py = -height / 2 + 0.035 + t * (height - 0.07)
    for (const side of [-1, 1]) {
      const px = side * (width / 2 + 0.018)
      const leg = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(px, py, top + 0.004),
        new THREE.Vector3(px + side * 0.04, py, top + 0.004),
        new THREE.Vector3(px + side * 0.04, py, bot - 0.004),
        new THREE.Vector3(px + side * 0.06, py, bot - 0.004),
      ])
      geometries.push(leg)
      part.add(new THREE.Line(leg, line))
    }
  }
}

function addSmdResistor(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  length: number,
  top: number,
  vertical: boolean,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  if (vertical) part.rotation.z = Math.PI / 2
  group.add(part)

  const bodyW = length * 0.55
  const bodyH = 0.038
  const shape = roundedRectShape(bodyW, bodyH, 0.006)
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: false,
    curveSegments: 4,
  })
  bodyGeo.translate(0, 0, top + 0.002)
  geometries.push(bodyGeo)
  part.add(new THREE.Mesh(bodyGeo, ghost))
  const outline = shapeOutline(shape, top + 0.022)
  geometries.push(outline)
  part.add(new THREE.LineLoop(outline, line))

  const padL = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-length / 2, 0, top + 0.003),
    new THREE.Vector3(-bodyW / 2 - 0.01, 0, top + 0.003),
  ])
  const padR = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(bodyW / 2 + 0.01, 0, top + 0.003),
    new THREE.Vector3(length / 2, 0, top + 0.003),
  ])
  geometries.push(padL, padR)
  part.add(new THREE.Line(padL, lineDim))
  part.add(new THREE.Line(padR, lineDim))
}

function addSmdCap(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  size: number,
  top: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const shape = roundedRectShape(size * 1.6, size, 0.008)
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: false,
    curveSegments: 4,
  })
  bodyGeo.translate(0, 0, top + 0.002)
  geometries.push(bodyGeo)
  part.add(new THREE.Mesh(bodyGeo, ghost))
  const outline = shapeOutline(shape, top + 0.02)
  geometries.push(outline)
  part.add(new THREE.LineLoop(outline, line))
}

function addElectroCap(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  top: number,
  radius: number,
  height: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const cyl = new THREE.CylinderGeometry(radius, radius * 1.06, height, 18)
  cyl.rotateX(Math.PI / 2)
  geometries.push(cyl)
  const mesh = new THREE.Mesh(cyl, ghost)
  mesh.position.z = top + height / 2
  part.add(mesh)

  const edges = new THREE.EdgesGeometry(cyl, 18)
  geometries.push(edges)
  const edgeLines = new THREE.LineSegments(edges, line)
  edgeLines.position.copy(mesh.position)
  part.add(edgeLines)

  const stripe = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-radius * 0.35, 0, top + height * 0.72),
    new THREE.Vector3(-radius * 0.35, 0, top + height * 0.92),
  ])
  geometries.push(stripe)
  part.add(new THREE.Line(stripe, lineDim))

  for (const side of [-1, 1]) {
    const leg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(side * radius * 0.35, 0, top),
      new THREE.Vector3(side * radius * 0.35, 0, top - 0.05),
    ])
    geometries.push(leg)
    part.add(new THREE.Line(leg, line))
  }
}

function addCrystal(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  top: number,
  width: number,
  height: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const shape = roundedRectShape(width, height, 0.012)
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.042,
    bevelEnabled: false,
    curveSegments: 6,
  })
  bodyGeo.translate(0, 0, top + 0.002)
  geometries.push(bodyGeo)
  part.add(new THREE.Mesh(bodyGeo, ghost))
  const outline = shapeOutline(shape, top + 0.046)
  geometries.push(outline)
  part.add(new THREE.LineLoop(outline, line))

  for (const side of [-1, 1]) {
    const pad = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(side * width * 0.38, 0, top + 0.002),
      new THREE.Vector3(side * (width / 2 + 0.04), 0, top + 0.002),
    ])
    geometries.push(pad)
    part.add(new THREE.Line(pad, lineDim))
  }
}

function addTo92(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  top: number,
  size: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const body = new THREE.CylinderGeometry(size * 0.72, size, size * 1.35, 3)
  body.rotateX(Math.PI / 2)
  geometries.push(body)
  const mesh = new THREE.Mesh(body, ghost)
  mesh.position.z = top + size * 0.55
  part.add(mesh)
  const edges = new THREE.EdgesGeometry(body, 12)
  geometries.push(edges)
  const edgeLines = new THREE.LineSegments(edges, line)
  edgeLines.position.copy(mesh.position)
  part.add(edgeLines)

  const legSpread = size * 0.55
  for (const lx of [-legSpread, 0, legSpread]) {
    const leg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(lx, 0, top),
      new THREE.Vector3(lx, 0, top - 0.048),
    ])
    geometries.push(leg)
    part.add(new THREE.Line(leg, line))
  }
}

function addInductor(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  top: number,
  length: number,
  radius: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const core = roundedRectShape(length, radius * 2.2, 0.01)
  const coreGeo = new THREE.ExtrudeGeometry(core, {
    depth: 0.05,
    bevelEnabled: false,
    curveSegments: 4,
  })
  coreGeo.translate(0, 0, top + 0.004)
  geometries.push(coreGeo)
  part.add(new THREE.Mesh(coreGeo, ghost))
  const coreOutline = shapeOutline(core, top + 0.056)
  geometries.push(coreOutline)
  part.add(new THREE.LineLoop(coreOutline, line))

  for (let i = 0; i < 5; i += 1) {
    const loop = circleLoop(radius * (0.92 - i * 0.06), 14)
    geometries.push(loop)
    const ring = new THREE.LineLoop(loop, i % 2 === 0 ? line : lineDim)
    ring.position.set(-length / 2 + 0.03 + i * (length - 0.06) / 4, 0, top + 0.028 + i * 0.006)
    part.add(ring)
  }
}

function addRegulator(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  top: number,
  bot: number,
  width: number,
  height: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const pkg = roundedRectShape(width, height, 0.012)
  const pkgGeo = new THREE.ExtrudeGeometry(pkg, {
    depth: 0.055,
    bevelEnabled: false,
    curveSegments: 4,
  })
  pkgGeo.translate(0, 0, top)
  geometries.push(pkgGeo)
  part.add(new THREE.Mesh(pkgGeo, ghost))
  const pkgOutline = shapeOutline(pkg, top + 0.058)
  geometries.push(pkgOutline)
  part.add(new THREE.LineLoop(pkgOutline, line))

  const tab = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-width / 2 - 0.04, 0, top + 0.02),
    new THREE.Vector3(-width / 2 - 0.04, 0, bot - 0.01),
  ])
  geometries.push(tab)
  part.add(new THREE.Line(tab, line))

  for (let i = 0; i < 3; i += 1) {
    const px = -width / 2 + 0.04 + i * (width - 0.08) / 2
    const pin = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(px, height / 2 + 0.02, top),
      new THREE.Vector3(px, height / 2 + 0.06, top - 0.04),
    ])
    geometries.push(pin)
    part.add(new THREE.Line(pin, line))
  }
}

function addPinHeader(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  count: number,
  top: number,
  bot: number,
  pitch: number,
  rotation = 0,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  part.rotation.z = rotation
  group.add(part)

  const blockW = count * pitch + 0.06
  const block = roundedRectShape(blockW, 0.14, 0.02)
  const blockGeo = new THREE.ExtrudeGeometry(block, {
    depth: 0.045,
    bevelEnabled: false,
    curveSegments: 4,
  })
  blockGeo.translate(0, 0, top + 0.002)
  geometries.push(blockGeo)
  part.add(new THREE.Mesh(blockGeo, ghost))
  const blockOutline = shapeOutline(block, top + 0.05)
  geometries.push(blockOutline)
  part.add(new THREE.LineLoop(blockOutline, line))

  for (let i = 0; i < count; i += 1) {
    const px = -blockW / 2 + 0.05 + i * pitch
    const pin = circleLoop(0.016, 8)
    geometries.push(pin)
    const topPin = new THREE.LineLoop(pin, line)
    topPin.position.set(px, 0, top + 0.052)
    part.add(topPin)
    const leg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(px, 0, top + 0.004),
      new THREE.Vector3(px, 0, bot - 0.004),
    ])
    geometries.push(leg)
    part.add(new THREE.Line(leg, lineDim))
  }
}

function addPot(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  top: number,
  radius: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const base = new THREE.CylinderGeometry(radius * 1.15, radius * 1.2, 0.04, 16)
  base.rotateX(Math.PI / 2)
  geometries.push(base)
  const baseMesh = new THREE.Mesh(base, ghost)
  baseMesh.position.z = top + 0.018
  part.add(baseMesh)
  const baseEdges = new THREE.EdgesGeometry(base, 16)
  geometries.push(baseEdges)
  const baseLines = new THREE.LineSegments(baseEdges, line)
  baseLines.position.copy(baseMesh.position)
  part.add(baseLines)

  const shaft = new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, 0.07, 10)
  shaft.rotateX(Math.PI / 2)
  geometries.push(shaft)
  const shaftMesh = new THREE.Mesh(shaft, ghost)
  shaftMesh.position.z = top + 0.065
  part.add(shaftMesh)
  const shaftEdges = new THREE.EdgesGeometry(shaft, 12)
  geometries.push(shaftEdges)
  const shaftLines = new THREE.LineSegments(shaftEdges, line)
  shaftLines.position.copy(shaftMesh.position)
  part.add(shaftLines)

  const tick = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, radius * 0.18, top + 0.095),
    new THREE.Vector3(0, radius * 0.55, top + 0.095),
  ])
  geometries.push(tick)
  part.add(new THREE.Line(tick, line))
}

function addVia(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  x: number,
  y: number,
  top: number,
  bot: number,
) {
  const ring = circleLoop(0.014, 8)
  geometries.push(ring)
  const topPad = new THREE.LineLoop(ring, line)
  topPad.position.set(x, y, top + 0.005)
  group.add(topPad)
  const bore = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(x, y, top + 0.004),
    new THREE.Vector3(x, y, bot - 0.004),
  ])
  geometries.push(bore)
  group.add(new THREE.Line(bore, lineDim))
}

function makePcbPsu(
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const w = 1.08
  const h = 0.84
  const t = 0.058
  const { top, bot, traceZ } = addPcbSubstrate(group, geometries, line, lineDim, ghost, w, h, t)

  addBridgeRectifier(group, geometries, line, lineDim, ghost, -0.22, 0.18, top, 0.11)
  addDip3D(group, geometries, line, lineDim, ghost, 0.18, 0.2, 0.28, 0.17, 4, top, bot, 0.065)

  addRegulator(group, geometries, line, ghost, -0.18, -0.08, top, bot, 0.14, 0.11)
  addRegulator(group, geometries, line, ghost, 0.18, -0.08, top, bot, 0.14, 0.11)
  addHeatsink(group, geometries, line, ghost, -0.18, -0.08, top, 0.16, 0.13)
  addHeatsink(group, geometries, line, ghost, 0.18, -0.08, top, 0.16, 0.13)

  addElectroCap(group, geometries, line, lineDim, ghost, -0.34, -0.28, top, 0.055, 0.08)
  addElectroCap(group, geometries, line, lineDim, ghost, 0, -0.3, top, 0.06, 0.085)
  addElectroCap(group, geometries, line, lineDim, ghost, 0.34, -0.28, top, 0.055, 0.08)

  addInductor(group, geometries, line, lineDim, ghost, 0.34, 0.2, top, 0.09, 0.042)

  for (let i = 0; i < 6; i += 1) {
    const rx = -0.34 + i * 0.12
    addSmdResistor(group, geometries, line, lineDim, ghost, rx, 0.06, 0.08, top, i % 2 === 0)
    addSmdCap(group, geometries, line, ghost, rx + 0.04, -0.02, 0.032, top)
  }

  addPinHeader(group, geometries, line, lineDim, ghost, 0, 0.36, 8, top, bot, 0.05)
  addPinHeader(group, geometries, line, lineDim, ghost, -0.38, -0.36, 4, top, bot, 0.048, Math.PI / 2)

  for (const [vx, vy] of [
    [-0.22, 0.18],
    [0.18, 0.2],
    [-0.18, -0.08],
    [0.18, -0.08],
    [0, -0.3],
    [0.34, 0.2],
  ]) {
    addVia(group, geometries, line, lineDim, vx, vy, top, bot)
  }

  addTraceRoute(group, geometries, lineDim, [[-0.38, 0.36], [-0.22, 0.36], [-0.22, 0.18]], traceZ)
  addTraceRoute(group, geometries, lineDim, [[0, 0.36], [0.18, 0.36], [0.18, 0.2]], traceZ)
  addTraceRoute(
    group,
    geometries,
    lineDim,
    [[-0.18, -0.2], [-0.18, -0.08], [0.18, -0.08], [0.18, -0.2]],
    traceZ,
  )
  addTraceRoute(group, geometries, lineDim, [[-0.34, -0.28], [0.34, -0.28]], traceZ - 0.001)

  return group
}

function makeAnalogPsu(
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  fill: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const group = new THREE.Group()
  const plateW = 1.28
  const plateH = 1.02
  const plateT = 0.038

  const plateShape = roundedRectShape(plateW, plateH, 0.04)
  const plateGeo = new THREE.ExtrudeGeometry(plateShape, {
    depth: plateT,
    bevelEnabled: false,
    curveSegments: 10,
  })
  plateGeo.translate(0, 0, -plateT / 2)
  geometries.push(plateGeo)
  group.add(new THREE.Mesh(plateGeo, ghost))
  const plateTop = plateT / 2
  const plateOutline = shapeOutline(plateShape, plateTop)
  geometries.push(plateOutline)
  group.add(new THREE.LineLoop(plateOutline, line))

  addAcTerminal(group, geometries, line, lineDim, ghost, -0.42, 0.38, plateTop, 0.14)
  addFuseHolder(group, geometries, line, ghost, -0.18, 0.42, plateTop, 0.09)
  addEiTransformer(group, geometries, line, lineDim, fill, 0.02, 0.02, plateTop)
  addBridgeRectifier(group, geometries, line, lineDim, ghost, 0.38, 0.22, plateTop, 0.09)
  addChoke(group, geometries, line, lineDim, ghost, 0.38, -0.12, plateTop, 0.08, 0.12)

  addElectroCap(group, geometries, line, lineDim, ghost, -0.34, -0.28, plateTop, 0.07, 0.1)
  addElectroCap(group, geometries, line, lineDim, ghost, 0.08, -0.32, plateTop, 0.075, 0.11)

  const wirePts = [
    new THREE.Vector3(-0.18, 0.42, plateTop + 0.02),
    new THREE.Vector3(-0.02, 0.18, plateTop + 0.04),
    new THREE.Vector3(0.38, 0.22, plateTop + 0.02),
    new THREE.Vector3(0.38, -0.12, plateTop + 0.02),
    new THREE.Vector3(0.08, -0.32, plateTop + 0.02),
  ]
  const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts)
  geometries.push(wireGeo)
  group.add(new THREE.Line(wireGeo, lineDim))

  for (let i = 0; i < 3; i += 1) {
    const stand = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.35 + i * 0.35, -0.42, plateTop),
      new THREE.Vector3(-0.35 + i * 0.35, -0.42, -plateT / 2 - 0.04),
    ])
    geometries.push(stand)
    group.add(new THREE.Line(stand, line))
  }

  return group
}

function addEiTransformer(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  fill: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  baseZ: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const coreW = 0.52
  const coreH = 0.62
  const legW = 0.11
  const gap = 0.14

  const drawE = (z: number, mat: THREE.LineBasicMaterial, scale = 1) => {
    const w = coreW * scale
    const h = coreH * scale
    const lw = legW * scale
    const g = gap * scale
    const pts = [
      new THREE.Vector3(-w / 2, h / 2, z),
      new THREE.Vector3(-w / 2, -h / 2, z),
      new THREE.Vector3(-w / 2, h / 2, z),
      new THREE.Vector3(w / 2, h / 2, z),
      new THREE.Vector3(w / 2, g / 2, z),
      new THREE.Vector3(-w / 2 + lw, g / 2, z),
      new THREE.Vector3(-w / 2 + lw, -g / 2, z),
      new THREE.Vector3(w / 2, -g / 2, z),
      new THREE.Vector3(w / 2, -h / 2, z),
      new THREE.Vector3(-w / 2, -h / 2, z),
    ]
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    geometries.push(geo)
    part.add(new THREE.Line(geo, mat))
  }

  const bobbin = roundedRectShape(coreW * 0.88, coreH * 0.78, 0.02)
  const bobbinGeo = new THREE.ExtrudeGeometry(bobbin, {
    depth: 0.048,
    bevelEnabled: false,
    curveSegments: 4,
  })
  bobbinGeo.translate(0, 0, baseZ + 0.004)
  geometries.push(bobbinGeo)
  part.add(new THREE.Mesh(bobbinGeo, fill))

  drawE(baseZ + 0.056, line)
  drawE(baseZ + 0.034, lineDim, 0.96)
  drawE(baseZ + 0.012, lineDim, 0.92)

  for (let layer = 0; layer < 6; layer += 1) {
    const z = baseZ + 0.018 + layer * 0.006
    const spread = coreW * 0.34
    for (const side of [-1, 1]) {
      const loop = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(side * spread, -coreH * 0.28, z),
        new THREE.Vector3(side * (spread + 0.06), 0, z),
        new THREE.Vector3(side * spread, coreH * 0.28, z),
      )
      const seg = new THREE.BufferGeometry().setFromPoints(loop.getPoints(10))
      geometries.push(seg)
      part.add(new THREE.Line(seg, layer % 2 === 0 ? line : lineDim))
    }
  }

  for (let layer = 0; layer < 9; layer += 1) {
    const z = baseZ + 0.02 + layer * 0.004
    const spread = coreW * 0.18
    const loop = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-spread, -coreH * 0.22, z),
      new THREE.Vector3(-spread - 0.04, 0, z),
      new THREE.Vector3(-spread, coreH * 0.22, z),
    )
    const seg = new THREE.BufferGeometry().setFromPoints(loop.getPoints(8))
    geometries.push(seg)
    part.add(new THREE.Line(seg, lineDim))
  }

  for (let layer = 0; layer < 5; layer += 1) {
    const z = baseZ + 0.022 + layer * 0.005
    const cx = coreW * 0.08
    const loop = circleLoop(coreW * 0.14, 12)
    geometries.push(loop)
    const ring = new THREE.LineLoop(loop, line)
    ring.position.set(cx, 0, z)
    part.add(ring)
  }
}

function addAcTerminal(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  baseZ: number,
  width: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const block = roundedRectShape(width, 0.16, 0.02)
  const blockGeo = new THREE.ExtrudeGeometry(block, {
    depth: 0.04,
    bevelEnabled: false,
    curveSegments: 4,
  })
  blockGeo.translate(0, 0, baseZ)
  geometries.push(blockGeo)
  part.add(new THREE.Mesh(blockGeo, ghost))
  const outline = shapeOutline(block, baseZ + 0.042)
  geometries.push(outline)
  part.add(new THREE.LineLoop(outline, line))

  for (let i = 0; i < 3; i += 1) {
    const px = -width / 2 + 0.04 + i * (width - 0.08) / 2
    const screw = circleLoop(0.022, 10)
    geometries.push(screw)
    const ring = new THREE.LineLoop(screw, line)
    ring.position.set(px, 0, baseZ + 0.044)
    part.add(ring)
    const slot = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(px - 0.014, 0, baseZ + 0.045),
      new THREE.Vector3(px + 0.014, 0, baseZ + 0.045),
    ])
    geometries.push(slot)
    part.add(new THREE.Line(slot, lineDim))
  }
}

function addFuseHolder(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  baseZ: number,
  length: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const clip = roundedRectShape(length, 0.07, 0.02)
  const clipGeo = new THREE.ExtrudeGeometry(clip, {
    depth: 0.035,
    bevelEnabled: false,
    curveSegments: 4,
  })
  clipGeo.translate(0, 0, baseZ)
  geometries.push(clipGeo)
  part.add(new THREE.Mesh(clipGeo, ghost))
  const outline = shapeOutline(clip, baseZ + 0.038)
  geometries.push(outline)
  part.add(new THREE.LineLoop(outline, line))

  const fuse = new THREE.CylinderGeometry(0.018, 0.018, length * 0.72, 10)
  fuse.rotateY(Math.PI / 2)
  geometries.push(fuse)
  const fuseMesh = new THREE.Mesh(fuse, ghost)
  fuseMesh.position.set(0, 0, baseZ + 0.022)
  part.add(fuseMesh)
  const fuseEdges = new THREE.EdgesGeometry(fuse, 10)
  geometries.push(fuseEdges)
  const fuseLines = new THREE.LineSegments(fuseEdges, line)
  fuseLines.position.copy(fuseMesh.position)
  part.add(fuseLines)
}

function addBridgeRectifier(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  baseZ: number,
  size: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const body = roundedRectShape(size, size, 0.012)
  const bodyGeo = new THREE.ExtrudeGeometry(body, {
    depth: 0.032,
    bevelEnabled: false,
    curveSegments: 4,
  })
  bodyGeo.translate(0, 0, baseZ + 0.002)
  geometries.push(bodyGeo)
  part.add(new THREE.Mesh(bodyGeo, ghost))
  const outline = shapeOutline(body, baseZ + 0.036)
  geometries.push(outline)
  part.add(new THREE.LineLoop(outline, line))

  const half = size * 0.34
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const tri = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(sx * half * 0.35, sy * half * 0.35, baseZ + 0.034),
      new THREE.Vector3(sx * half, sy * half * 0.35, baseZ + 0.034),
      new THREE.Vector3(sx * half * 0.35, sy * half, baseZ + 0.034),
      new THREE.Vector3(sx * half * 0.35, sy * half * 0.35, baseZ + 0.034),
    ])
    geometries.push(tri)
    part.add(new THREE.Line(tri, lineDim))
  }

  for (const [px, py, dx, dy] of [
    [0, half, 0, 0.05],
    [0, -half, 0, -0.05],
    [-half, 0, -0.05, 0],
    [half, 0, 0.05, 0],
  ] as const) {
    const leg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(px, py, baseZ + 0.004),
      new THREE.Vector3(px + dx, py + dy, baseZ),
    ])
    geometries.push(leg)
    part.add(new THREE.Line(leg, line))
  }
}

function addChoke(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  baseZ: number,
  radius: number,
  height: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const core = new THREE.CylinderGeometry(radius * 0.35, radius * 0.35, height, 10)
  core.rotateX(Math.PI / 2)
  geometries.push(core)
  const coreMesh = new THREE.Mesh(core, ghost)
  coreMesh.position.z = baseZ + height / 2
  part.add(coreMesh)
  const coreEdges = new THREE.EdgesGeometry(core, 10)
  geometries.push(coreEdges)
  const coreLines = new THREE.LineSegments(coreEdges, line)
  coreLines.position.copy(coreMesh.position)
  part.add(coreLines)

  for (let i = 0; i < 7; i += 1) {
    const loop = circleLoop(radius, 14)
    geometries.push(loop)
    const ring = new THREE.LineLoop(loop, i % 2 === 0 ? line : lineDim)
    ring.position.z = baseZ + 0.012 + i * (height / 7)
    part.add(ring)
  }
}

function addHeatsink(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  line: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  baseZ: number,
  width: number,
  depth: number,
) {
  const part = new THREE.Group()
  part.position.set(x, y, 0)
  group.add(part)

  const base = roundedRectShape(width, depth, 0.01)
  const baseGeo = new THREE.ExtrudeGeometry(base, {
    depth: 0.028,
    bevelEnabled: false,
    curveSegments: 4,
  })
  baseGeo.translate(0, 0, baseZ + 0.058)
  geometries.push(baseGeo)
  part.add(new THREE.Mesh(baseGeo, ghost))
  const baseOutline = shapeOutline(base, baseZ + 0.088)
  geometries.push(baseOutline)
  part.add(new THREE.LineLoop(baseOutline, line))

  for (let i = 0; i < 5; i += 1) {
    const finX = -width / 2 + 0.025 + i * ((width - 0.05) / 4)
    const fin = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(finX, -depth / 2 + 0.01, baseZ + 0.088),
      new THREE.Vector3(finX, depth / 2 - 0.01, baseZ + 0.088),
      new THREE.Vector3(finX, depth / 2 - 0.01, baseZ + 0.13),
      new THREE.Vector3(finX, -depth / 2 + 0.01, baseZ + 0.13),
      new THREE.Vector3(finX, -depth / 2 + 0.01, baseZ + 0.088),
    ])
    geometries.push(fin)
    part.add(new THREE.Line(fin, line))
  }
}

function makeRibbonCable(
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  ghost: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
  conductors: number,
  length: number,
) {
  const group = new THREE.Group()
  const pitch = 0.022
  const width = conductors * pitch
  const y0 = -length / 2
  const y1 = length / 2

  const sheath = roundedRectShape(width + 0.04, length + 0.06, 0.02)
  const sheathGeo = new THREE.ExtrudeGeometry(sheath, {
    depth: 0.012,
    bevelEnabled: false,
    curveSegments: 4,
  })
  sheathGeo.translate(0, 0, -0.008)
  geometries.push(sheathGeo)
  group.add(new THREE.Mesh(sheathGeo, ghost))
  const sheathOutline = shapeOutline(sheath, 0.006)
  geometries.push(sheathOutline)
  group.add(new THREE.LineLoop(sheathOutline, lineDim))

  for (let i = 0; i < conductors; i += 1) {
    const x = -width / 2 + pitch / 2 + i * pitch
    const sag = Math.sin((i / (conductors - 1 || 1)) * Math.PI) * 0.012
    const wire = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x, y0, 0.002 + sag),
      new THREE.Vector3(x + (i % 2 === 0 ? 0.008 : -0.008), 0, 0.004),
      new THREE.Vector3(x, y1, 0.002 + sag),
    )
    const seg = new THREE.BufferGeometry().setFromPoints(wire.getPoints(12))
    geometries.push(seg)
    group.add(new THREE.Line(seg, i % 3 === 0 ? line : lineDim))
  }

  for (const side of [-1, 1]) {
    const conn = roundedRectShape(width + 0.02, 0.08, 0.012)
    const connGeo = new THREE.ExtrudeGeometry(conn, {
      depth: 0.02,
      bevelEnabled: false,
      curveSegments: 4,
    })
    connGeo.translate(0, side * (length / 2 + 0.04), -0.004)
    geometries.push(connGeo)
    group.add(new THREE.Mesh(connGeo, ghost))
    const connOutline = shapeOutline(conn, side * (length / 2 + 0.04) + 0.018)
    geometries.push(connOutline)
    group.add(new THREE.LineLoop(connOutline, line))
  }

  return group
}

function makeWireHarness(
  line: THREE.LineBasicMaterial,
  lineDim: THREE.LineBasicMaterial,
  geometries: THREE.BufferGeometry[],
  count: number,
) {
  const group = new THREE.Group()
  const anchors = [
    new THREE.Vector3(-0.28, 0.08, 0.02),
    new THREE.Vector3(-0.08, 0.02, 0.04),
    new THREE.Vector3(0.12, -0.04, 0.03),
    new THREE.Vector3(0.32, -0.12, 0.02),
  ]

  for (let i = 0; i < count; i += 1) {
    const off = (i - (count - 1) / 2) * 0.018
    const curve = new THREE.CubicBezierCurve3(
      anchors[0].clone().add(new THREE.Vector3(off, 0, 0)),
      anchors[1].clone().add(new THREE.Vector3(off * 1.2, 0.06, 0.02)),
      anchors[2].clone().add(new THREE.Vector3(off * 0.8, -0.05, 0.01)),
      anchors[3].clone().add(new THREE.Vector3(off, -0.02, 0)),
    )
    const seg = new THREE.BufferGeometry().setFromPoints(curve.getPoints(14))
    geometries.push(seg)
    group.add(new THREE.Line(seg, i === 0 ? line : lineDim))
  }

  return group
}

function makeCrtTube(
  line: THREE.LineBasicMaterial,
  fill: THREE.MeshBasicMaterial,
  geometries: THREE.BufferGeometry[],
) {
  const profile = [
    new THREE.Vector2(0.86, 0),
    new THREE.Vector2(0.78, 0.14),
    new THREE.Vector2(0.46, 0.58),
    new THREE.Vector2(0.18, 0.98),
    new THREE.Vector2(0.13, 1.18),
    new THREE.Vector2(0.13, 1.52),
    new THREE.Vector2(0.2, 1.64),
    new THREE.Vector2(0.14, 1.84),
  ]
  const group = new THREE.Group()
  const lathe = new THREE.LatheGeometry(profile, 28)
  lathe.rotateX(-Math.PI / 2)
  geometries.push(lathe)
  group.add(new THREE.Mesh(lathe, fill))

  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2
    const pts = profile.map(
      (p) => new THREE.Vector3(Math.cos(a) * p.x, Math.sin(a) * p.x, -p.y),
    )
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    geometries.push(geo)
    group.add(new THREE.Line(geo, line))
  }

  for (const p of [profile[0], profile[4], profile[6]]) {
    const ring = circleLoop(p.x, 28)
    geometries.push(ring)
    const loop = new THREE.LineLoop(ring, line)
    loop.position.z = -p.y
    group.add(loop)
  }

  return group
}

function shapeOutline(shape: THREE.Shape, z: number) {
  const pts = shape.getPoints(16).map((p) => new THREE.Vector3(p.x, p.y, z))
  return new THREE.BufferGeometry().setFromPoints(pts)
}

function makeDepthEdges(width: number, height: number, zFront: number, zBack: number) {
  const w = width / 2
  const h = height / 2
  const positions: number[] = []
  const push = (x: number, y: number) => {
    positions.push(x, y, zFront, x, y, zBack)
  }
  push(0, h)
  push(0, -h)
  push(w, 0)
  push(-w, 0)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  return geo
}

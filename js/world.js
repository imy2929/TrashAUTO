// three.js scene for Auto Scavenger: models, junk piles, machines, effects. Reads the simulation, never changes its rules.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import { TREASURE, DEALERS, MYSTIC_POS, AI_STALL_POS, FLOOR, WORKBENCH, BUTTON_POS, BOUNDS, MAT_COLORS, SPEC, AUTO, NM, JUNK_TYPES, PSI, RESEARCH, devColor, profile, wobble, isCrane, isCannon, isHopper, isBelt, isBeltId } from './data.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2)
const clamp01 = (t) => Math.min(1, Math.max(0, t))

// yaw = turn so the model's front faces +Z; size = target metres on the given axis
const MODELS = {
  player: { url: 'assets/player.glb', h: 1.65 },
  dealer0: { url: 'assets/dealer-silver.glb', h: 1.65 },
  dealer1: { url: 'assets/dealer-copper.glb', h: 1.55 },
  dealer2: { url: 'assets/dealer-plastic.glb', h: 1.8 },
  carrier: { url: 'assets/carrier.glb', longest: 2.0, yaw: Math.PI / 2 },
  robovac: { url: 'assets/robovac.glb', longest: 1.25, yaw: -Math.PI / 2 },
  decomposer: { url: 'assets/decomposer.glb', h: 2.4, yaw: -Math.PI / 2 },
  furnace: { url: 'assets/furnace.glb', h: 4.2, yaw: -Math.PI / 2 },
  stall: { url: 'assets/stall.glb', h: 3.3, yaw: -Math.PI / 2 },
  workbench: { url: 'assets/workbench.glb', h: 2.2, yaw: -Math.PI / 2 },
  wreck: { url: 'assets/wreck.glb', longest: 4.0, yaw: 0 },
  button: { url: 'assets/button.glb', h: 0.62, yaw: -Math.PI / 2 },
  vacpack: { url: 'assets/vacpack.glb', h: 0.62, yaw: -Math.PI / 2 },
  crane: { url: 'assets/crane.glb', h: 4.2, yaw: 0 },
  cannon: { url: 'assets/cannon.glb', h: 2.7, yaw: Math.PI },
  hopper: { url: 'assets/hopper.glb', h: 2.5, yaw: -Math.PI / 2 },
  drone: { url: 'assets/drone.glb', longest: 1.7, yaw: -Math.PI / 2 },
  charge: { url: 'assets/charge.glb', h: 1.1, yaw: -Math.PI / 2 },
  press: { url: 'assets/press.glb', h: 2.4, yaw: -Math.PI / 2 },
  assembler: { url: 'assets/assembler.glb', h: 2.6, yaw: -Math.PI / 2 },
  refinery: { url: 'assets/refinery.glb', h: 3.0, yaw: -Math.PI / 2 },
  depot: { url: 'assets/depot.glb', h: 2.4, yaw: -Math.PI / 2 },
}
// Upgraded devices reuse a base model, tinted and scaled.
const VARIANT = {
  bigCrane: { tint: '#ffd98a', em: '#5a3a00', scale: 1.45 },
  hyperCrane: { tint: '#ff90d8', em: '#5a0c48', scale: 1.75 },
  longCannon: { tint: '#b8c4ce', em: '#1c2a36', scale: 1.35 },
  hyperCannon: { tint: '#ff9c6e', em: '#661a00', scale: 1.65 },
  hopper2: { tint: '#c8f4ec', em: '#0a4a44', scale: 1.15 },
  extractor: { tint: '#e3b544', em: '#2a1c00', scale: 0.82 },
  disposer: { tint: '#c9b8a6', em: '#5a2000', scale: 0.72 },
}
const MODEL_OF = { disposer: 'furnace', bigCrane: 'crane', hyperCrane: 'crane', longCannon: 'cannon', hyperCannon: 'cannon', hopper2: 'hopper', extractor: 'press', carrier: 'carrier', autoCarrier: 'carrier', drone: 'drone', hopper: 'hopper', cannon: 'cannon', crane: 'crane', decS: 'decomposer', decC: 'decomposer', decP: 'decomposer', decL: 'refinery', press: 'press', assembler: 'assembler', depot: 'depot', furnace: 'furnace', blast: 'charge', robovac: 'robovac', omniVac: 'robovac' }

// ------------------------------------------------------------------ junk item geometry (deliberate low poly)

function tint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo
  g.deleteAttribute('uv')
  const c = new THREE.Color(hex)
  const n = g.attributes.position.count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}
function join(parts) {
  const g = mergeGeometries(parts)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}
function itemGeometries() {
  const can = join([
    tint(new THREE.CylinderGeometry(0.18, 0.18, 0.44, 8), '#cfd7e0'),
    tint(new THREE.CylinderGeometry(0.185, 0.185, 0.2, 8, 1, true), '#e9eef3'),
    tint(new THREE.CylinderGeometry(0.13, 0.13, 0.46, 6, 1, true), '#8d98a5'),
  ])
  const shape = new THREE.Shape()
  const teeth = 6
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2
    const r = i % 4 < 2 ? 0.33 : 0.25
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.09, 0, Math.PI * 2, true); shape.holes.push(hole)
  const gearBody = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false, curveSegments: 3 })
  gearBody.translate(0, 0, -0.06)
  const gear = join([
    tint(gearBody, '#aeb8c4'),
    tint(new THREE.CylinderGeometry(0.16, 0.16, 0.17, 6, 1, true).rotateX(Math.PI / 2), '#7c8794'),
  ])
  const wire = join([
    tint(new THREE.TorusGeometry(0.23, 0.075, 5, 9).rotateX(Math.PI / 2).translate(0, -0.07, 0), '#c8703a'),
    tint(new THREE.TorusGeometry(0.22, 0.075, 5, 9).rotateX(Math.PI / 2).translate(0.02, 0.07, 0.01), '#dc8a4c'),
  ])
  const pipe = join([
    tint(new THREE.CylinderGeometry(0.095, 0.095, 0.5, 6, 1, true).translate(0, 0.25, 0), '#c8703a'),
    tint(new THREE.CylinderGeometry(0.095, 0.095, 0.42, 6, 1, true).rotateZ(Math.PI / 2).translate(0.21, 0, 0), '#c8703a'),
    tint(new THREE.SphereGeometry(0.12, 6, 4), '#b05f2c'),
    tint(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 6).translate(0, 0.5, 0), '#9c5226'),
    tint(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 6).rotateZ(Math.PI / 2).translate(0.42, 0, 0), '#9c5226'),
  ])
  const prof = [[0.0, 0], [0.15, 0], [0.16, 0.05], [0.16, 0.3], [0.13, 0.36], [0.06, 0.46], [0.055, 0.52]].map(([x, y]) => new THREE.Vector2(x, y))
  const bottle = join([
    tint(new THREE.LatheGeometry(prof, 7).translate(0, -0.27, 0), '#35b8ac'),
    tint(new THREE.CylinderGeometry(0.165, 0.165, 0.1, 7, 1, true).translate(0, -0.1, 0), '#8fe0d6'),
    tint(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 6).translate(0, 0.28, 0), '#f4ead2'),
  ])
  const bucket = join([
    tint(new THREE.CylinderGeometry(0.26, 0.18, 0.36, 8, 1, true), '#2aa79b'),
    tint(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 8).translate(0, -0.17, 0), '#1f8a80'),
    tint(new THREE.TorusGeometry(0.262, 0.03, 4, 8).rotateX(Math.PI / 2).translate(0, 0.18, 0), '#59d6ca'),
    tint(new THREE.TorusGeometry(0.25, 0.02, 3, 6, Math.PI).translate(0, 0.19, 0), '#c8703a'),
  ])
  // oil junk: a black oil drum with amber bands, and an amber jerrycan
  const drum = join([
    tint(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8), '#2b2f36'),
    tint(new THREE.CylinderGeometry(0.235, 0.235, 0.06, 8).translate(0, 0.13, 0), '#c9a227'),
    tint(new THREE.CylinderGeometry(0.235, 0.235, 0.06, 8).translate(0, -0.13, 0), '#c9a227'),
    tint(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 8).translate(0, 0.26, 0), '#5a6068'),
    tint(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 6).translate(0.09, 0.29, 0), '#d8dde2'),
    tint(new THREE.SphereGeometry(0.1, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.6, 0.25, 1).translate(-0.04, 0.27, 0.05), '#14161a'),
  ])
  const tank = join([
    tint(new THREE.BoxGeometry(0.42, 0.46, 0.18), '#c9a227'),
    tint(new THREE.BoxGeometry(0.3, 0.05, 0.2).translate(0, 0.0, 0), '#a5841b'),
    tint(new THREE.BoxGeometry(0.22, 0.08, 0.06).translate(-0.05, 0.27, 0), '#2b2f36'),
    tint(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 6).rotateZ(-0.6).translate(0.16, 0.27, 0), '#2b2f36'),
  ])
  // blocks made by presses
  const block = (c1, c2) => join([
    tint(new THREE.BoxGeometry(0.52, 0.2, 0.3), c1),
    tint(new THREE.BoxGeometry(0.4, 0.05, 0.2).translate(0, 0.12, 0), c2),
    tint(new THREE.BoxGeometry(0.12, 0.22, 0.32).translate(0.16, 0, 0), c2),
  ])
  const sBlock = block('#b9c3ce', '#e4eaf0'); const cBlock = block('#c06a34', '#e69a62'); const pBlock = block('#2fa99d', '#7fe0d4')
  const lCell = join([
    tint(new THREE.CylinderGeometry(0.17, 0.17, 0.34, 8), '#c9a227'),
    tint(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 8).translate(0, 0.1, 0), '#2b2f36'),
    tint(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 8).translate(0, -0.1, 0), '#2b2f36'),
    tint(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 6).translate(0, 0.2, 0), '#ffd166'),
  ])
  // goods made by assemblers
  const gshape = new THREE.Shape()
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; const r = i % 4 < 2 ? 0.34 : 0.26; if (i === 0) gshape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else gshape.lineTo(Math.cos(a) * r, Math.sin(a) * r) }
  const ghole = new THREE.Path(); ghole.absarc(0, 0, 0.1, 0, Math.PI * 2, true); gshape.holes.push(ghole)
  const gearPart = join([
    tint(new THREE.ExtrudeGeometry(gshape, { depth: 0.14, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -0.07), '#ffd166'),
    tint(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 8).rotateX(Math.PI / 2), '#f2a541'),
  ])
  const circuit = join([
    tint(new THREE.BoxGeometry(0.5, 0.05, 0.4), '#2f9d5f'),
    tint(new THREE.BoxGeometry(0.2, 0.07, 0.2).translate(0.03, 0.06, 0), '#232b33'),
    tint(new THREE.BoxGeometry(0.08, 0.04, 0.3).translate(-0.18, 0.045, 0), '#ffd166'),
    tint(new THREE.BoxGeometry(0.1, 0.05, 0.05).translate(0.17, 0.05, 0.12), '#e5484d'),
  ])
  // molotov: an amber bottle with a rag in its neck
  const molotov = join([
    tint(new THREE.LatheGeometry([[0, 0], [0.14, 0], [0.15, 0.04], [0.15, 0.26], [0.1, 0.34], [0.05, 0.4], [0.05, 0.46]].map(([x, y]) => new THREE.Vector2(x, y)), 8).translate(0, -0.24, 0), '#c98a2a'),
    tint(new THREE.CylinderGeometry(0.155, 0.155, 0.1, 8).translate(0, -0.08, 0), '#f4ead2'),
    tint(new THREE.ConeGeometry(0.07, 0.2, 5).translate(0.02, 0.3, 0), '#e5484d'),
  ])
  const core = join([
    tint(new THREE.IcosahedronGeometry(0.22, 0), '#f4a6ff'),
    tint(new THREE.TorusGeometry(0.3, 0.04, 5, 12), '#ffd166'),
    tint(new THREE.TorusGeometry(0.3, 0.04, 5, 12).rotateX(Math.PI / 2), '#ffd166'),
  ])
  return [can, gear, wire, pipe, bottle, bucket, drum, tank, sBlock, cBlock, pBlock, lCell, gearPart, circuit, molotov, core]
}

// ------------------------------------------------------------------ particles

function makeParticles(max, additive) {
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(max * 3); const col = new Float32Array(max * 4); const size = new Float32Array(max)
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
  geo.setAttribute('col', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage))
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage))
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    vertexShader: 'attribute vec4 col; attribute float size; varying vec4 vCol; uniform float uScale; void main(){ vCol = col; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(size * uScale / -mv.z, 420.0); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec4 vCol; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.35, d) * vCol.a; if (a < 0.01) discard; gl_FragColor = vec4(vCol.rgb, a); }',
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = additive ? 11 : 10
  const P = []
  for (let i = 0; i < max; i++) P.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, c0: new THREE.Color(), c1: new THREE.Color(), a: 1, g: 0, drag: 0 })
  let cursor = 0
  function spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a = 1, g = 0, drag = 0) {
    const p = P[cursor]; cursor = (cursor + 1) % max
    p.life = p.max = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz
    p.s0 = s0; p.s1 = s1; p.c0.set(c0); p.c1.set(c1); p.a = a; p.g = g; p.drag = drag
  }
  function update(dt) {
    let n = 0
    for (let i = 0; i < max; i++) {
      const p = P[i]
      if (p.life <= 0) continue
      p.life -= dt
      const k = Math.exp(-p.drag * dt)
      p.vx *= k; p.vy = p.vy * k - p.g * dt; p.vz *= k
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      const t = 1 - Math.max(0, p.life) / p.max
      pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z
      col[n * 4] = p.c0.r + (p.c1.r - p.c0.r) * t; col[n * 4 + 1] = p.c0.g + (p.c1.g - p.c0.g) * t; col[n * 4 + 2] = p.c0.b + (p.c1.b - p.c0.b) * t
      col[n * 4 + 3] = p.a * (t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9)
      size[n] = p.s0 + (p.s1 - p.s0) * t
      n++
    }
    geo.setDrawRange(0, n)
    geo.attributes.position.needsUpdate = true; geo.attributes.col.needsUpdate = true; geo.attributes.size.needsUpdate = true
  }
  return { points, spawn, update, mat }
}

// ------------------------------------------------------------------ canvas textures

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
function padTexture() {
  return canvasTex(256, 192, (g, w, h) => {
    g.fillStyle = '#2b3a45'; g.fillRect(0, 0, w, h)
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip()
    g.fillStyle = '#f2a541'
    for (let x = -h; x < w + h; x += 44) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 22, 0); g.lineTo(x + 22 - h, h); g.lineTo(x - h, h); g.fill() }
    g.restore()
    g.fillStyle = '#2b3a45'; g.fillRect(18, 18, w - 36, h - 36)
    g.strokeStyle = '#f4ead2'; g.lineWidth = 5; g.setLineDash([16, 12]); g.strokeRect(30, 30, w - 60, h - 60)
  })
}
function ringTexture() {
  return canvasTex(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w)
    const grd = g.createRadialGradient(w / 2, w / 2, w * 0.2, w / 2, w / 2, w * 0.5)
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.8, 'rgba(255,255,255,0.22)'); grd.addColorStop(0.93, 'rgba(255,255,255,0.3)'); grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd; g.fillRect(0, 0, w, w)
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 7; g.setLineDash([22, 14])
    g.beginPath(); g.arc(w / 2, w / 2, w * 0.455, 0, Math.PI * 2); g.stroke()
  })
}
function shockTexture() {
  return canvasTex(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w)
    const grd = g.createRadialGradient(w / 2, w / 2, w * 0.25, w / 2, w / 2, w * 0.5)
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.72, 'rgba(255,255,255,0.12)'); grd.addColorStop(0.9, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd; g.fillRect(0, 0, w, w)
  })
}
function fenceTexture() {
  const t = canvasTex(128, 128, (g, w) => {
    g.clearRect(0, 0, w, w)
    g.strokeStyle = '#9aa7b0'; g.lineWidth = 3
    for (let i = -w; i < w * 2; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + w, w); g.stroke(); g.beginPath(); g.moveTo(i + w, 0); g.lineTo(i, w); g.stroke() }
    g.fillStyle = '#6f7c86'; g.fillRect(0, 0, w, 7); g.fillRect(0, w - 7, w, 7)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}
function glowTexture() {
  return canvasTex(128, 128, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, 'rgba(255,240,200,0.55)'); grd.addColorStop(1, 'rgba(255,220,150,0)')
    g.fillStyle = grd; g.fillRect(0, 0, w, w)
  })
}

function beltTexture() {
  const t = canvasTex(128, 128, (g, w) => {
    g.fillStyle = '#2a333b'; g.fillRect(0, 0, w, w)
    g.strokeStyle = '#d9cfb6'; g.lineWidth = 12; g.lineJoin = 'miter'
    for (const x of [8, 72]) { g.beginPath(); g.moveTo(x, 24); g.lineTo(x + 30, 64); g.lineTo(x, 104); g.stroke() }
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, w, 8); g.fillRect(0, w - 8, w, 8)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}
function belt2Texture() {
  const t = canvasTex(128, 128, (g, w) => {
    g.fillStyle = '#182b36'; g.fillRect(0, 0, w, w)
    g.strokeStyle = '#ffd166'; g.lineWidth = 10; g.lineJoin = 'miter'
    for (const x of [4, 46, 88]) { g.beginPath(); g.moveTo(x, 22); g.lineTo(x + 26, 64); g.lineTo(x, 106); g.stroke() }
    g.fillStyle = '#35b8ac'; g.fillRect(0, 0, w, 10); g.fillRect(0, w - 10, w, 10)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}
function arrowTexture() {
  const t = canvasTex(64, 32, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    g.fillStyle = '#ffffff'
    g.beginPath(); g.moveTo(6, 4); g.lineTo(34, 4); g.lineTo(50, 16); g.lineTo(34, 28); g.lineTo(6, 28); g.lineTo(22, 16); g.closePath(); g.fill()
  })
  t.wrapS = THREE.RepeatWrapping
  return t
}
function floorTexture(widthM = 60) {
  // about 17 px per metre, so the 7.5 m tiles and the hazard border keep their size when the floor grows
  return canvasTex(Math.min(4096, Math.round(1024 * widthM / 60 / 128) * 128), 384, (g, w, h) => {
    g.fillStyle = '#8f9a9c'; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 2600; i++) { const v = 120 + Math.random() * 60; g.fillStyle = `rgba(${v},${v + 6},${v + 8},0.16)`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 2 + Math.random() * 5) }
    g.strokeStyle = 'rgba(40,52,60,.35)'; g.lineWidth = 3
    for (let x = 0; x <= w; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() }
    for (let y = 0; y <= h; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.rect(18, 18, w - 36, h - 36); g.clip('evenodd')
    g.fillStyle = '#22303a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2a541'
    for (let x = -h; x < w + h; x += 44) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 22, 0); g.lineTo(x + 22 - h, h); g.lineTo(x - h, h); g.fill() }
    g.restore()
  })
}
function beamTexture() {
  return canvasTex(64, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, h, 0, 0)
    grd.addColorStop(0, 'rgba(255,220,130,0.95)'); grd.addColorStop(0.35, 'rgba(255,210,110,0.45)'); grd.addColorStop(1, 'rgba(255,200,90,0)')
    g.fillStyle = grd; g.fillRect(0, 0, w, h)
  })
}
function dronePadTexture() {
  return canvasTex(192, 192, (g, w) => {
    g.clearRect(0, 0, w, w)
    g.fillStyle = '#2b3a45'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.48, 0, 6.3); g.fill()
    g.strokeStyle = '#f2a541'; g.lineWidth = 12; g.beginPath(); g.arc(w / 2, w / 2, w * 0.4, 0, 6.3); g.stroke()
    g.strokeStyle = '#f4ead2'; g.lineWidth = 14; g.lineCap = 'round'
    g.beginPath(); g.moveTo(70, 62); g.lineTo(70, 130); g.moveTo(122, 62); g.lineTo(122, 130); g.moveTo(70, 96); g.lineTo(122, 96); g.stroke()
  })
}

// Time of day: [progress, sun colour, sun intensity, sun elevation, hemi sky, hemi ground, fog, sky tint]
const TOD = [
  [0.0, '#fff3dc', 2.5, 0.95, '#cfe2ff', '#8d8f82', '#c9d9e6', '#ffffff'],
  [0.6, '#ffe6b8', 2.7, 0.8, '#d9e0f0', '#928a78', '#e3d6c2', '#ffeeda'],
  [1.0, '#ffb469', 2.9, 0.5, '#ffd2a8', '#8a6f5c', '#eeb98c', '#ffc59c'],
  [2.0, '#ff7446', 2.2, 0.26, '#a56a86', '#4a3a48', '#8a4d57', '#c2607a'],
]

export async function createWorld(canvas, onProgress) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.55
  scene.fog = new THREE.Fog('#c9d9e6', 70, 250)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 700)

  const sun = new THREE.DirectionalLight('#fff3dc', 2.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06
  const sc = sun.shadow.camera; sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 200
  scene.add(sun, sun.target)
  const hemi = new THREE.HemisphereLight('#cfe2ff', '#8d8f82', 0.9)
  scene.add(hemi)

  // ---- loading
  const manager = new THREE.LoadingManager()
  manager.onProgress = (_, loaded, total) => onProgress(loaded / total)
  const gltfLoader = new GLTFLoader(manager)
  const texLoader = new THREE.TextureLoader(manager)
  const loadTex = (url) => texLoader.loadAsync(url).then((t) => { t.colorSpace = THREE.SRGBColorSpace; return t })
  const models = {}
  async function loadModel(key) {
    const def = MODELS[key]
    const gltf = await gltfLoader.loadAsync(def.url)
    const model = gltf.scene
    model.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(model).getSize(V())
    const k = def.h ? def.h / size.y : def.longest / Math.max(size.x, size.y, size.z)
    model.scale.multiplyScalar(k)
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model)
    const c = box.getCenter(V())
    model.position.x -= c.x; model.position.y -= box.min.y; model.position.z -= c.z
    model.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; n.frustumCulled = !n.isSkinnedMesh } })
    const inner = new THREE.Group(); inner.add(model); inner.rotation.y = def.yaw || 0
    const pivot = new THREE.Group(); pivot.add(inner)
    models[key] = { pivot, model, animations: gltf.animations }
  }
  const [groundTex, skyTex, treasureTex, moundTex] = await Promise.all([
    loadTex('assets/ground.jpg?v=2'), loadTex('assets/sky.jpg'), loadTex('assets/treasure.png'), loadTex('assets/mound.jpg'),
    ...Object.keys(MODELS).map(loadModel),
  ])

  // ---- sky, ground, factory floor, fence
  skyTex.wrapS = THREE.RepeatWrapping
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(420, 420, 330, 40, 1, true), skyMat)
  sky.position.y = 165 - 330 * 0.3
  sky.renderOrder = -1
  scene.add(sky)
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping; groundTex.repeat.set(77, 77); groundTex.anisotropy = 8
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0, color: '#c9d2d6' }))
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true
  scene.add(ground)
  // factory floor: grows east and west with research (RESEARCH.floorStep, same rule as floorRect in sim.js)
  let floorMesh = null; let floorGrow = -1
  let floorGuideGroup = null; let floorGuideGlow = null; let floorGuideBars = []
  const floorGuideFillMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.16, depthWrite: false })
  const floorGuideBarMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.92, depthWrite: false })
  function setFloor(grow) {
    if (grow === floorGrow) return
    floorGrow = grow
    if (floorMesh) { scene.remove(floorMesh); floorMesh.geometry.dispose(); floorMesh.material.map.dispose(); floorMesh.material.dispose() }
    if (floorGuideGroup) {
      floorGuideGroup.traverse((n) => { if (n.isMesh) n.geometry.dispose() })
      scene.remove(floorGuideGroup)
      floorGuideBars = []
    }
    const x0 = FLOOR.x0 - grow; const x1 = FLOOR.x1 + grow
    const fw = x1 - x0; const fd = FLOOR.z1 - FLOOR.z0
    const cx = (x0 + x1) / 2; const cz = (FLOOR.z0 + FLOOR.z1) / 2
    floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), new THREE.MeshStandardMaterial({ map: floorTexture(fw), roughness: 0.9, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    floorMesh.rotation.x = -Math.PI / 2; floorMesh.position.set(cx, 0.012, cz); floorMesh.receiveShadow = true
    scene.add(floorMesh)
    // Bright pulsing frame shown when guiding the player to place a factory-floor machine
    floorGuideGroup = new THREE.Group()
    floorGuideGroup.visible = false
    floorGuideGlow = new THREE.Mesh(new THREE.PlaneGeometry(fw - 0.6, fd - 0.6), floorGuideFillMat)
    floorGuideGlow.rotation.x = -Math.PI / 2; floorGuideGlow.position.set(cx, 0.045, cz); floorGuideGlow.renderOrder = 5
    floorGuideGroup.add(floorGuideGlow)
    const bw = 0.7
    const edges = [
      [fw, bw, cx, FLOOR.z0 + bw / 2],
      [fw, bw, cx, FLOOR.z1 - bw / 2],
      [bw, fd, x0 + bw / 2, cz],
      [bw, fd, x1 - bw / 2, cz],
    ]
    for (const [w, d, ex, ez] of edges) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorGuideBarMat)
      m.rotation.x = -Math.PI / 2; m.position.set(ex, 0.06, ez); m.renderOrder = 6
      floorGuideGroup.add(m); floorGuideBars.push(m)
    }
    scene.add(floorGuideGroup)
  }
  setFloor(0)
  {
    const tex = fenceTexture()
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.5 })
    const postGeo = new THREE.CylinderGeometry(0.09, 0.09, 2.6, 6)
    const postMat = new THREE.MeshStandardMaterial({ color: '#77848e', roughness: 0.5, metalness: 0.6 })
    const B = { x0: BOUNDS.x0 - 1.5, x1: BOUNDS.x1 + 1.5, z0: BOUNDS.z0 - 1.5, z1: BOUNDS.z1 + 1.5 }
    const sides = [[B.x0, B.z0, B.x1, B.z0], [B.x1, B.z0, B.x1, B.z1], [B.x1, B.z1, B.x0, B.z1], [B.x0, B.z1, B.x0, B.z0]]
    const posts = []
    for (const [ax, az, bx, bz] of sides) {
      const len = Math.hypot(bx - ax, bz - az)
      const g = new THREE.PlaneGeometry(len, 2.4)
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 2.4))
      const m = new THREE.Mesh(g, mat)
      m.position.set((ax + bx) / 2, 1.2, (az + bz) / 2); m.rotation.y = -Math.atan2(bz - az, bx - ax)
      scene.add(m)
      for (let d = 0; d < len; d += 4.8) posts.push([ax + ((bx - ax) * d) / len, az + ((bz - az) * d) / len])
    }
    const inst = new THREE.InstancedMesh(postGeo, postMat, posts.length)
    const mtx = new THREE.Matrix4()
    posts.forEach(([x, z], i) => { mtx.makeTranslation(x, 1.3, z); inst.setMatrixAt(i, mtx) })
    inst.castShadow = true
    scene.add(inst)
  }

  // ---- junk item meshes
  const geos = itemGeometries()
  const itemMats = [
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.36, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.36, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.42 }),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.42, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.0, roughness: 0.42, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.0, roughness: 0.42, side: THREE.DoubleSide }),
  ]
  while (itemMats.length < geos.length) itemMats.push(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide }))
  const pileMesh = []   // [mountain][type]: InstancedMesh (culled per mountain)
  const pileIndex = []  // [mountain][item] -> instance index inside its mesh
  const pileCore = []   // [mountain]: the mound under the junk
  const pileLaid = []   // [mountain]: the scale the instances were laid out with
  const DYN_CAP = 1000
  const dyn = geos.map((g, t) => {
    const m = new THREE.InstancedMesh(g, itemMats[t], DYN_CAP)
    for (let i = 0; i < DYN_CAP; i++) m.setColorAt(i, new THREE.Color(0.86, 0.85, 0.82))
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.castShadow = true; m.frustumCulled = false
    scene.add(m)
    return m
  })
  const tmpM = new THREE.Matrix4(); const tmpQ = new THREE.Quaternion(); const tmpE = new THREE.Euler(); const tmpS = V(); const tmpP = V()
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
  function dynPush(type, x, y, z, rx, ry, rz, s) {
    if (type === TREASURE) return
    const m = dyn[type]
    if (m.count >= DYN_CAP) return
    tmpE.set(rx, ry, rz); tmpQ.setFromEuler(tmpE); tmpS.set(s, s, s); tmpP.set(x, y, z)
    tmpM.compose(tmpP, tmpQ, tmpS)
    m.setMatrixAt(m.count++, tmpM)
  }
  moundTex.wrapS = moundTex.wrapT = THREE.RepeatWrapping
  function moundGeometry(M) {
    const SEG = 34; const RINGS = 10
    const pos = []; const uv = []; const idx = []
    for (let i = 0; i <= RINGS; i++) {
      const u = i / RINGS
      for (let s = 0; s <= SEG; s++) {
        const a = (s / SEG) * Math.PI * 2 - Math.PI
        const w = wobble(a, M.p1, M.p2)
        const x = Math.cos(a) * u * w; const z = Math.sin(a) * u * w
        pos.push(x, profile(u) * (1 + 0.05 * Math.sin(7 * a + i * 1.3) * u), z)
        uv.push(x * 0.5 + 0.5, z * 0.5 + 0.5)
      }
    }
    for (let i = 0; i < RINGS; i++) for (let s = 0; s < SEG; s++) { const a = i * (SEG + 1) + s; const b = a + SEG + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }

  // treasure sprite (in the mega mountain, and while it travels) and the beam that marks where it is buried
  const treasure = new THREE.Sprite(new THREE.SpriteMaterial({ map: treasureTex, transparent: true, depthWrite: false }))
  treasure.scale.set(1.9, 1.9, 1); treasure.visible = false; treasure.renderOrder = 12
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffd166' }))
  glow.scale.set(5, 5, 1); glow.visible = false; glow.renderOrder = 11
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.4, 70, 20, 1, true), new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, opacity: 0.5 }))
  beam.renderOrder = 8; beam.visible = false
  scene.add(treasure, glow, beam)

  // ---- particles
  const smoke = makeParticles(1400, false); const sparks = makeParticles(1600, true)
  scene.add(smoke.points, sparks.points)
  const rings = []
  {
    const tex = shockTexture()
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffd9a0' }))
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 9
      scene.add(m); rings.push({ m, t: 0, dur: 1, r: 1 })
    }
  }
  const flashes = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ffb060', 0, 80, 1.6); scene.add(l); return { l, t: 0 } })
  const promoBeams = []
  {
    const bTex = beamTexture()
    const bGeo = new THREE.CylinderGeometry(1.4, 0.7, 52, 16, 1, true)
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(bGeo, new THREE.MeshBasicMaterial({ map: bTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, color: '#ffd166', opacity: 0 }))
      m.visible = false; m.renderOrder = 10
      scene.add(m); promoBeams.push({ m, t: 0, dur: 1, r: 1 })
    }
  }
  const fireworks = []
  function pillar(x, z, r = 1.6, dur = 1.6, color = '#ffd166') {
    const o = promoBeams.find((q) => !q.m.visible) || promoBeams[0]
    o.m.visible = true; o.m.position.set(x, 26, z); o.t = 0; o.dur = dur; o.r = r; o.m.material.color.set(color); o.m.material.opacity = 0.85
  }
  function launchFireworks(x, z, count, spread, audio) {
    const cols = ['#ffd166', '#ff6eb4', '#66e3ff', '#6dffb0', '#d68cff', '#ffffff']
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5
      const d = (0.35 + Math.random() * 0.65) * spread
      fireworks.push({ t: 0.22 + i * 0.34, x: x + Math.cos(a) * d, y: 4.5 + Math.random() * 4.5, z: z + Math.sin(a) * d, color: cols[i % cols.length], audio })
    }
  }

  // ---- shared pieces for devices
  const zoneTex = ringTexture(); const padTex = padTexture(); const dronePadTex = dronePadTexture(); const beltTex = beltTexture(); const belt2Tex = belt2Texture(); const arrowTex = arrowTexture()
  const flat = (w, d, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; return m }
  const zoneRing = (r, color) => flat(r * 2, r * 2, new THREE.MeshBasicMaterial({ map: zoneTex, transparent: true, depthWrite: false, color, opacity: 0.8 }))
  const auraRing = (r) => flat(r * 2, r * 2, new THREE.MeshBasicMaterial({ map: zoneTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#c77dff', opacity: 0.9 }))
  const steel = new THREE.MeshStandardMaterial({ color: '#3a4650', roughness: 0.55, metalness: 0.6 })
  const cream = new THREE.MeshStandardMaterial({ color: '#f1e6cb', roughness: 0.6, metalness: 0.1 })
  const amber = new THREE.MeshStandardMaterial({ color: '#f2a541', roughness: 0.55, metalness: 0.15 })
  const goldTrim = new THREE.MeshStandardMaterial({ color: '#ffd166', roughness: 0.35, metalness: 0.65, emissive: '#5a3a00', emissiveIntensity: 0.25 })
  const tealTrim = new THREE.MeshStandardMaterial({ color: '#35b8ac', roughness: 0.4, metalness: 0.45, emissive: '#0c403c', emissiveIntensity: 0.25 })
  const unitBox = new THREE.BoxGeometry(1, 1, 1); const roller = new THREE.CylinderGeometry(0.2, 0.2, 0.96, 10).rotateX(Math.PI / 2)
  const funnelGeo = new THREE.CylinderGeometry(0.85, 0.5, 0.55, 4, 1, true).rotateY(Math.PI / 4)
  const funnelMat = new THREE.MeshStandardMaterial({ color: '#f2a541', roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide })
  function recolorStall(root, hex) {
    const col = new THREE.Color(hex)
    root.traverse((n) => {
      if (!n.isMesh || !n.material.map) return
      const img = n.material.map.image
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d'); g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height); const a = d.data
      for (let i = 0; i < a.length; i += 4) {
        const r = a[i]; const gg = a[i + 1]; const b = a[i + 2]
        const mx = Math.max(r, gg, b); const mn = Math.min(r, gg, b)
        const sat = mx === 0 ? 0 : (mx - mn) / mx
        if (sat < 0.3 && mx > 60) {   // grey awning, cans and gears take the material colour
          const k = Math.min(1, (0.3 - sat) / 0.12); const l = Math.pow(mx / 255, 1.6)
          a[i] = r + (Math.min(255, col.r * 255 * (0.45 + l * 0.9)) - r) * k
          a[i + 1] = gg + (Math.min(255, col.g * 255 * (0.45 + l * 0.9)) - gg) * k
          a[i + 2] = b + (Math.min(255, col.b * 255 * (0.45 + l * 0.9)) - b) * k
        }
      }
      g.putImageData(d, 0, 0)
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = n.material.map.flipY
      t.wrapS = n.material.map.wrapS; t.wrapT = n.material.map.wrapT
      n.material = n.material.clone(); n.material.map = t
    })
  }
  const stalls = [0, 1, 2].map((m) => { const b = models.stall.pivot.clone(true); if (m > 0) recolorStall(b, MAT_COLORS[m]); return b })
  function tintClone(key, color, emissive) {
    const g = models[key].pivot.clone(true)
    g.traverse((n) => { if (n.isMesh) { n.material = n.material.clone(); n.material.color.set(color); if (emissive) { n.material.emissive = new THREE.Color(emissive); n.material.emissiveIntensity = 0.25 } } })
    return g
  }
  const workbench = models.workbench.pivot; workbench.position.set(WORKBENCH.x, 0, WORKBENCH.z); workbench.rotation.y = -0.5; scene.add(workbench)
  for (const [x, z, r] of [[-52, -8, 0.7], [54, 6, -1.9], [-55, -112, 2.4], [55, -128, -0.6], [-50, 14, 1.2], [36, -18, 0.4]]) { const w = models.wreck.pivot.clone(true); w.position.set(x, 0, z); w.rotation.y = r; scene.add(w) }
  const button = models.button.pivot; button.position.set(BUTTON_POS.x, 0, BUTTON_POS.z); button.visible = false; scene.add(button)
  const buttonRing = zoneRing(2.4, '#e5484d')
  buttonRing.position.set(BUTTON_POS.x, 0.03, BUTTON_POS.z); buttonRing.visible = false; scene.add(buttonRing)

  // mysterious old man & his shop (Loop 2+ only)
  const mysticGroup = new THREE.Group()
  const mysticStall = models.stall.pivot.clone(true)
  recolorStall(mysticStall, '#8a3dff')
  mysticStall.position.set(MYSTIC_POS.x, 0, MYSTIC_POS.z)
  mysticGroup.add(mysticStall)
  const mysticRing = auraRing(2.8)
  mysticRing.position.set(MYSTIC_POS.hx, 0.04, MYSTIC_POS.hz)
  mysticGroup.add(mysticRing)
  const mysticNpc = SkeletonUtils.clone(models.dealer0.pivot)
  mysticNpc.traverse((n) => {
    if (n.isMesh) {
      n.material = n.material.clone()
      n.material.color.lerp(new THREE.Color('#8e54e9'), 0.55)
      n.material.emissive = new THREE.Color('#3b0a75')
      n.material.emissiveIntensity = 0.45
    }
  })
  const mysticOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: '#e0aaff' }))
  mysticOrb.position.set(0, 2.35, 0)
  mysticNpc.add(mysticOrb)
  mysticNpc.position.set(MYSTIC_POS.hx, 0, MYSTIC_POS.hz)
  mysticGroup.add(mysticNpc)
  mysticGroup.visible = false
  scene.add(mysticGroup)
  const mysticMixer = new THREE.AnimationMixer(mysticNpc)
  const mysticActions = {}
  {
    const find = (...words) => models.dealer0.animations.find((c) => words.some((w) => c.name.toLowerCase().includes(w)))
    for (const [k, clip] of Object.entries({ idle: find('idle'), run: find('run') || find('walk') })) {
      if (clip) mysticActions[k] = mysticMixer.clipAction(clip)
    }
    if (mysticActions.idle) mysticActions.idle.play()
  }
  let mysticCurAct = mysticActions.idle
  function playMystic(name, ts = 1) {
    const next = mysticActions[name] || mysticActions.idle
    if (!next) return
    next.timeScale = ts
    if (next === mysticCurAct) return
    next.reset().play()
    if (mysticCurAct) mysticCurAct.crossFadeTo(next, 0.16, false)
    mysticCurAct = next
  }
  // AI Stall (Loop 3+ only: produces Robo-Medals & raises Education Power)
  const aiStallGroup = new THREE.Group()
  const aiStall = models.stall.pivot.clone(true)
  recolorStall(aiStall, '#21b8d8')
  aiStall.position.set(AI_STALL_POS.x, 0, AI_STALL_POS.z)
  aiStallGroup.add(aiStall)
  const aiStallRing = zoneRing(2.8, '#42d4f4'); aiStallRing.material.blending = THREE.AdditiveBlending
  aiStallRing.position.set(AI_STALL_POS.hx, 0.04, AI_STALL_POS.hz)
  aiStallGroup.add(aiStallRing)
  const aiStallOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), new THREE.MeshBasicMaterial({ color: '#7ceeff' }))
  aiStallOrb.position.set(AI_STALL_POS.x, 3.4, AI_STALL_POS.z)
  aiStallGroup.add(aiStallOrb)
  aiStallGroup.visible = false
  scene.add(aiStallGroup)

  // Merchant level-up aura rings (for dealers 0..2 + mystic 3 + AI stall 4 in Loop 3+)
  const merchantAuras = ['#c3ccd6', '#c8703a', '#35b8ac', '#c77dff', '#42d4f4'].map((col) => {
    const r = zoneRing(1.6, col); r.material.blending = THREE.AdditiveBlending; r.visible = false; scene.add(r); return r
  })
  // AI Robot companion (Loop 3+ only)
  const aiNpc = SkeletonUtils.clone(models.player.pivot)
  aiNpc.traverse((n) => {
    if (n.isMesh) {
      n.material = n.material.clone()
      n.material.color.lerp(new THREE.Color('#7ceeff'), 0.6)
      n.material.emissive = new THREE.Color('#0c4f6b')
      n.material.emissiveIntensity = 0.45
    }
  })
  const aiOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: '#7ceeff' }))
  aiOrb.position.set(0, 2.2, 0)
  aiNpc.add(aiOrb)
  aiNpc.visible = false
  scene.add(aiNpc)
  const aiRing = zoneRing(1.5, '#66e3ff'); aiRing.material.blending = THREE.AdditiveBlending; aiRing.visible = false; scene.add(aiRing)
  const aiMixer = new THREE.AnimationMixer(aiNpc)
  const aiActions = {}
  {
    const find = (...words) => models.player.animations.find((c) => words.some((w) => c.name.toLowerCase().includes(w)))
    for (const [k, clip] of Object.entries({ idle: find('idle'), run: find('run') || find('walk') })) {
      if (clip) aiActions[k] = aiMixer.clipAction(clip)
    }
    if (aiActions.idle) aiActions.idle.play()
  }
  let aiCurAct = aiActions.idle
  let aiYaw = Math.PI
  function playAi(name, ts = 1) {
    const next = aiActions[name] || aiActions.idle
    if (!next) return
    next.timeScale = ts
    if (next === aiCurAct) return
    next.reset().play()
    if (aiCurAct) aiCurAct.crossFadeTo(next, 0.16, false)
    aiCurAct = next
  }
  const psiPlayerRing = auraRing(1.9)
  psiPlayerRing.visible = false
  scene.add(psiPlayerRing)

  // Part-time workers (Loop 3+): 3D character views per active sim.workers entry
  const workerViews = new Map()
  const workerOrbGeo = new THREE.OctahedronGeometry(0.18, 0)
  const workerOrbMat = new THREE.MeshBasicMaterial({ color: '#7ceeff' })
  const workerOrbGoldMat = new THREE.MeshBasicMaterial({ color: '#ffd166' })
  // shift-time gauge above each worker: white rim + dark track + vivid fill, never tone-mapped or fogged so it stays readable
  const wbarRimGeo = new THREE.PlaneGeometry(1.34, 0.3)
  const wbarBgGeo = new THREE.PlaneGeometry(1.24, 0.2)
  const wbarFillGeo = new THREE.PlaneGeometry(1.16, 0.13)
  const wbarRimMat = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, toneMapped: false, fog: false })
  const wbarBgMat = new THREE.MeshBasicMaterial({ color: '#10181e', depthTest: false, toneMapped: false, fog: false })
  const WBAR_COL = { ok: '#2ee66b', mid: '#ffb300', low: '#ff2d3d' }
  function makeWorkerBar(targetScene = scene) {
    const g = new THREE.Group()
    const rim = new THREE.Mesh(wbarRimGeo, wbarRimMat); rim.renderOrder = 20
    const bg = new THREE.Mesh(wbarBgGeo, wbarBgMat); bg.renderOrder = 21; bg.position.z = 0.001
    const fill = new THREE.Mesh(wbarFillGeo, new THREE.MeshBasicMaterial({ color: WBAR_COL.ok, depthTest: false, toneMapped: false, fog: false }))
    fill.renderOrder = 22; fill.position.z = 0.002
    g.add(rim, bg, fill); targetScene.add(g)
    return { g, fill }
  }
  function makeWorkerView(w, targetScene = scene) {
    const srcKey = w.shop < 3 ? 'dealer' + w.shop : w.shop === 4 ? 'player' : 'dealer2'
    const pivot = SkeletonUtils.clone(models[srcKey].pivot)
    const tint = w.shop === 3 ? new THREE.Color('#7f5af0') : w.shop === 4 ? new THREE.Color('#42d4f4') : null
    if (tint) {
      pivot.traverse((n) => {
        if (n.isMesh) {
          n.material = n.material.clone()
          n.material.color.lerp(tint, 0.55)
          n.material.emissive = new THREE.Color(w.shop === 4 ? '#0a3a52' : '#201040')
          n.material.emissiveIntensity = 0.4
        }
      })
    }
    const baseCol = w.shop < 3 ? MAT_COLORS[w.shop] : w.shop === 4 ? '#42d4f4' : '#c77dff'
    const ringM = zoneRing(0.95, baseCol)
    ringM.material.blending = THREE.AdditiveBlending
    ringM.position.y = 0.05
    pivot.add(ringM)
    const orb = new THREE.Mesh(workerOrbGeo, w.robo ? workerOrbGoldMat : workerOrbMat)
    orb.position.set(0, 2.05, 0)
    orb.visible = w.shop >= 3 || !!w.robo
    pivot.add(orb)
    const mixer = new THREE.AnimationMixer(pivot)
    const find = (...words) => models[srcKey].animations.find((c) => words.some((word) => c.name.toLowerCase().includes(word)))
    const actions = {}
    for (const [k, clip] of Object.entries({ idle: find('idle'), run: find('run') || find('walk') })) {
      if (clip) actions[k] = mixer.clipAction(clip)
    }
    let cur = actions.idle
    if (cur) cur.play()
    function play(name, ts = 1) {
      const next = actions[name] || actions.idle
      if (!next) return
      next.timeScale = ts
      if (next === cur) return
      next.reset().play()
      if (cur) cur.crossFadeTo(next, 0.14, false)
      cur = next
    }
    pivot.position.set(w.x, 0, w.z)
    targetScene.add(pivot)
    return { pivot, ringM, orb, mixer, play, yaw: w.dir || 0, lv: w.lv, robo: !!w.robo, promoT: 0, bar: makeWorkerBar(targetScene) }
  }
  function dropWorkerView(id) {
    const v = workerViews.get(id)
    if (!v) return
    scene.remove(v.pivot)
    if (v.bar) { scene.remove(v.bar.g); v.bar.fill.material.dispose() }
    workerViews.delete(id)
  }

  // Autonomous Heavy Tanks (Loop 3 blueprint + 愛)
  const tankViews = new Map()
  const tankHullMat = new THREE.MeshStandardMaterial({ color: '#4c5e42', roughness: 0.5, metalness: 0.35 })
  const tankGoldMat = new THREE.MeshStandardMaterial({ color: '#ffd166', roughness: 0.35, metalness: 0.6, emissive: '#5a3a00', emissiveIntensity: 0.3 })
  const tankTreadMat = new THREE.MeshStandardMaterial({ color: '#262c32', roughness: 0.8, metalness: 0.2 })
  const tankCoreMat = new THREE.MeshBasicMaterial({ color: '#ff85d0' })
  function makeTankView(tk, targetScene = scene) {
    const g = new THREE.Group()
    const hull = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 3.2), tankHullMat)
    body.position.y = 0.85; body.castShadow = true; body.receiveShadow = true
    const front = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 0.7), tankGoldMat)
    front.position.set(0, 0.88, 1.55); front.rotation.x = 0.35
    const tL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.75, 3.6), tankTreadMat); tL.position.set(-1.3, 0.42, 0); tL.castShadow = true
    const tR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.75, 3.6), tankTreadMat); tR.position.set(1.3, 0.42, 0); tR.castShadow = true
    hull.add(body, front, tL, tR)
    const turret = new THREE.Group(); turret.position.set(0, 1.45, -0.1)
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.8, 1.9), tankHullMat); cap.castShadow = true
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.16, 2.02), tankGoldMat); trim.position.y = 0.32
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), tankCoreMat); core.position.set(0, 0.72, -0.1)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.6, 10).rotateX(Math.PI / 2), tankTreadMat)
    barrel.position.set(0, 0.08, 1.9); barrel.castShadow = true
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.36, 10).rotateX(Math.PI / 2), tankGoldMat)
    muzzle.position.set(0, 0.08, 3.2)
    turret.add(cap, trim, core, barrel, muzzle)
    const ringM = zoneRing(2.4, '#ff85d0'); ringM.material.blending = THREE.AdditiveBlending; ringM.position.y = 0.06
    g.add(hull, turret, ringM)
    g.position.set(tk.x, 0, tk.z)
    targetScene.add(g)
    return { g, hull, turret, barrel, muzzle, core, ringM, yaw: tk.dir || 0, tyaw: tk.turret || 0 }
  }
  function dropTankView(id) {
    const v = tankViews.get(id)
    if (!v) return
    scene.remove(v.g)
    tankViews.delete(id)
  }

  // ---- characters
  function setupCharacter(key) {
    const { pivot, model, animations } = models[key]
    const mixer = new THREE.AnimationMixer(model)
    const find = (...words) => animations.find((c) => words.some((w) => c.name.toLowerCase().includes(w)))
    const clips = { idle: find('idle'), walk: find('casual', 'walk'), run: find('run'), strut: find('strut') }
    const actions = {}
    for (const [name, clip] of Object.entries(clips)) {
      if (!clip) continue
      for (const track of clip.tracks) {
        if (!/hips.*\.position$/i.test(track.name)) continue
        for (let i = 0; i < track.values.length; i += 3) { track.values[i] = track.values[0]; track.values[i + 2] = track.values[2] }
      }
      actions[name] = mixer.clipAction(clip)
    }
    let current = actions.idle
    if (current) current.play()
    function play(name, timeScale = 1) {
      const next = actions[name] || actions.run || actions.idle
      if (!next) return
      next.timeScale = timeScale
      if (next === current) return
      next.reset().play()
      if (current) current.crossFadeTo(next, 0.18, false)
      current = next
    }
    scene.add(pivot)
    return { pivot, model, mixer, play, yaw: 0 }
  }
  const player = setupCharacter('player')
  const dealers = [0, 1, 2].map((m) => { const d = setupCharacter('dealer' + m); d.pivot.position.set(DEALERS[m].hx, 0, DEALERS[m].hz); return d })
  // backpack vacuum, attached to the spine so it follows the animation
  const vacpack = models.vacpack.pivot
  {
    let spine = null
    player.model.traverse((n) => { if (n.isBone && /spine/i.test(n.name)) spine = spine && /spine0?2|chest/i.test(spine.name) ? spine : n })
    player.pivot.updateMatrixWorld(true)
    vacpack.position.set(0, 0.92, -0.3); vacpack.rotation.y = Math.PI
    scene.add(vacpack); vacpack.updateMatrixWorld(true)
    if (spine) spine.attach(vacpack); else player.pivot.add(vacpack)
    vacpack.visible = false
  }

  // ---- device views
  const views = new Map()   // device id -> view
  const matColor = devColor
  function makeBelt(d) {
    const fast = d.kind === 'belt2'
    const g = new THREE.Group()
    const L = d.len
    g.position.set(d.x, 0, d.z); g.rotation.y = Math.atan2(-(d.z2 - d.z), d.x2 - d.x)   // local +X runs along the belt
    const box = (w, h, dp, x, y, z, mat) => { const m = new THREE.Mesh(unitBox, mat); m.scale.set(w, h, dp); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m }
    box(L, 0.24, 0.92, L / 2, 0.42, 0, steel)
    box(L, 0.16, 0.09, L / 2, 0.6, 0.47, fast ? tealTrim : cream); box(L, 0.16, 0.09, L / 2, 0.6, -0.47, fast ? tealTrim : cream)
    box(L, 0.06, 0.11, L / 2, 0.55, 0.475, fast ? goldTrim : amber); box(L, 0.06, 0.11, L / 2, 0.55, -0.475, fast ? goldTrim : amber)
    const legs = Math.max(2, Math.round(L / 3.2) + 1)
    for (let i = 0; i < legs; i++) { const x = 0.3 + ((L - 0.6) * i) / (legs - 1); box(0.16, 0.34, 0.16, x, 0.17, 0.36, steel); box(0.16, 0.34, 0.16, x, 0.17, -0.36, steel) }
    for (const x of [0, L]) { const r = new THREE.Mesh(roller, fast ? goldTrim : amber); r.position.set(x, 0.42, 0); r.castShadow = true; g.add(r) }
    const tex = (fast ? belt2Tex : beltTex).clone(); tex.needsUpdate = true; tex.repeat.set(L / 1.1, 1)
    const top = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.84), new THREE.MeshStandardMaterial({ map: tex, roughness: fast ? 0.45 : 0.85, emissive: fast ? '#1e3a38' : '#000000', emissiveIntensity: fast ? 0.35 : 0 }))
    top.rotation.x = -Math.PI / 2; top.position.set(L / 2, 0.545, 0); top.receiveShadow = true; g.add(top)
    const funnel = new THREE.Mesh(funnelGeo, fast ? goldTrim : funnelMat); funnel.position.set(0.2, 0.95, 0); funnel.castShadow = true; g.add(funnel)
    return { g, tex, funnel }
  }
  function makeView(d, targetScene = scene, cloneStall = false) {
    const v = { kind: d.kind, pop: 0, g: new THREE.Group(), parts: {}, dir: d.dir || 0, x: d.x, z: d.z, y: 0, kick: 0, spin: 0 }
    const S = SPEC[d.kind]
    if (d.kind === 'dealer') {
      v.body = cloneStall ? stalls[d.mat].clone(true) : stalls[d.mat]; v.body.position.set(d.x, 0, d.z); v.g.add(v.body)
    } else if (d.proc) {
      const V = VARIANT[d.kind]
      v.body = V ? tintClone(MODEL_OF[d.kind], V.tint, V.em) : d.kind === 'furnace' || d.kind === 'decL' || d.kind === 'depot' ? models[MODEL_OF[d.kind]].pivot.clone(true) : tintClone('decomposer', new THREE.Color(MAT_COLORS[d.mat]).lerp(new THREE.Color('#ffffff'), 0.6))
      v.base = V ? V.scale : 1
      v.body.position.set(d.x, 0, d.z); v.g.add(v.body)
    } else if (S.mover) {
      const round = d.kind === 'drone'
      v.pad = flat(round ? 2.6 : 3.2, round ? 2.6 : 2.4, new THREE.MeshStandardMaterial({ map: round ? dronePadTex : padTex, roughness: 0.9, transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))
      v.pad.position.set(d.x, 0.02, d.z); v.pad.receiveShadow = true; v.g.add(v.pad)
      if (!round) { v.stripe = flat(3.5, 0.28, new THREE.MeshBasicMaterial({ color: '#ffffff' })); v.stripe.position.set(d.x, 0.03, d.z + 1.36); v.g.add(v.stripe) }
      v.body = d.kind === 'autoCarrier' ? tintClone('carrier', '#ffd98a', '#5a3a00') : models[MODEL_OF[d.kind]].pivot.clone(true)
      v.base = d.kind === 'autoCarrier' ? 1.22 : 1
      v.dir = d.v.dir; v.g.add(v.body)
    } else if (isBelt(d)) {
      const b = makeBelt(d); v.body = b.g; v.tex = b.tex; v.funnel = b.funnel; v.g.add(b.g)
    } else if (S.mobile) {
      v.body = d.kind === 'omniVac' ? tintClone('robovac', '#ffd98a', '#5a3a00') : models.robovac.pivot.clone(true)
      v.base = d.kind === 'omniVac' ? 1.45 : 1
      v.g.add(v.body)
    } else {
      const V = VARIANT[d.kind]
      v.body = V ? tintClone(MODEL_OF[d.kind], V.tint, V.em) : models[MODEL_OF[d.kind]].pivot.clone(true); v.body.position.set(d.x, 0, d.z); v.g.add(v.body)
      v.base = V ? V.scale : 1
    }
    if (d.zone && !S.mover && !isBelt(d)) {
      v.zone = zoneRing(d.zone, matColor(d)); v.zone.position.set(d.ix, 0.035, d.iz); v.g.add(v.zone)
    }
    targetScene.add(v.g)
    return v
  }
  function dropView(id) {
    const v = views.get(id)
    if (!v) return
    scene.remove(v.g)
    if (v.tex) v.tex.dispose()
    views.delete(id)
  }
  /** Where junk handed to this device lands (for flying items and stacks). */
  function dropPoint(d, out, i = 0) {
    const S = SPEC[d.kind]
    if (d.proc || d.mach) { const t = Math.min(0.85, 0.2 + 0.11 * i); return out.set(d.ix + (d.x - d.ix) * t, 0.25, d.iz + (d.z - d.iz) * t) }
    if (S.mover) return out.set(d.x + 0.75 + (i % 3) * 0.42, 0.24 + Math.floor(i / 6) * 0.36, d.z + 0.1 + (Math.floor(i / 3) % 2) * 0.46)
    if (isHopper(d)) return out.set(d.x + ((i % 3) - 1) * 0.42, (d.kind === 'hopper2' ? 2.6 : 2.25) + Math.floor(i / 6) * 0.3, d.z + ((Math.floor(i / 3) % 2) - 0.5) * 0.5)
    if (isCannon(d)) return out.set(d.x - Math.sin(d.dir) * 1.0, d.kind === 'longCannon' ? 2.5 : 1.9, d.z - Math.cos(d.dir) * 1.0)
    if (d.kind === 'extractor') return out.set(d.x, 1.9, d.z)
    return out.set(d.x + 0.2, 0.95, d.z)
  }
  const claw = V()
  function clawPoint(d, v, out) { return out.set(d.x + Math.sin(v.dir) * 2.0, 2.3 - v.dip * 1.2, d.z + Math.cos(v.dir) * 2.0) }

  // blasting charges, ghost, selection and links
  const charges = [0, 1, 2, 3].map(() => { const g = models.charge.pivot.clone(true); g.visible = false; scene.add(g); return g })
  const ghostMat = new THREE.MeshBasicMaterial({ color: '#6dffb0', transparent: true, opacity: 0.5, depthWrite: false })
  const ghosts = {}
  let ghostNow = null
  const ghostRing = zoneRing(1, '#ffffff'); ghostRing.visible = false; scene.add(ghostRing)
  const ghostRingCurse = zoneRing(1, '#c77dff'); ghostRingCurse.material.opacity = 0.72; ghostRingCurse.visible = false; scene.add(ghostRingCurse)
  const ghostLine = flat(1, 0.9, new THREE.MeshBasicMaterial({ color: '#6dffb0', transparent: true, opacity: 0.55, depthWrite: false })); ghostLine.visible = false; scene.add(ghostLine)
  const ghostDots = [0, 1].map(() => { const m = flat(1.5, 1.5, new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, color: '#6dffb0' })); m.visible = false; scene.add(m); return m })
  function ghostFor(id) {
    if (ghosts[id]) return ghosts[id]
    let g
    const S = SPEC[id] || {}
    if (S.mover && id !== 'drone') { g = new THREE.Group(); const p = flat(3.2, 2.4, ghostMat); p.position.y = 0.05; const b = models.carrier.pivot.clone(true); b.position.set(-0.55, 0, -0.3); b.rotation.y = Math.PI; g.add(p, b) } else g = models[MODEL_OF[id]].pivot.clone(true)
    g.traverse((n) => { if (n.isMesh) { n.material = ghostMat; n.castShadow = false; n.receiveShadow = false } })
    if (id === 'autoCarrier') g.scale.setScalar(1.15)
    if (VARIANT[id]) g.scale.setScalar(VARIANT[id].scale)
    g.visible = false; scene.add(g); ghosts[id] = g
    return g
  }
  /** g = null or { id, x, z, x2, z2, ok, reach, curseReach } */
  function setGhost(g) {
    if (ghostNow) ghostNow.visible = false
    ghostNow = null; ghostRing.visible = false; ghostRingCurse.visible = false; ghostLine.visible = false; ghostDots[0].visible = ghostDots[1].visible = false
    if (!g) return
    const col = g.ok ? '#6dffb0' : '#ff6b6b'
    ghostMat.color.set(col); ghostLine.material.color.set(col)
    if (isBeltId(g.id)) {
      ghostDots[0].visible = true; ghostDots[0].position.set(g.x, 0.07, g.z); ghostDots[0].material.color.set(col)
      if (g.x2 != null) {
        const L = Math.hypot(g.x2 - g.x, g.z2 - g.z)
        ghostLine.visible = true; ghostLine.scale.set(Math.max(0.1, L), 1, 1)
        ghostLine.position.set((g.x + g.x2) / 2, 0.06, (g.z + g.z2) / 2); ghostLine.rotation.z = Math.atan2(-(g.z2 - g.z), g.x2 - g.x)
        ghostDots[1].visible = true; ghostDots[1].position.set(g.x2, 0.07, g.z2); ghostDots[1].material.color.set(col)
      }
      return
    }
    ghostNow = ghostFor(g.id)
    ghostNow.visible = true; ghostNow.position.set(g.x, 0, g.z)
    if (g.reach) { ghostRing.visible = true; ghostRing.position.set(g.x, 0.05, g.z); ghostRing.scale.setScalar(g.reach); ghostRing.material.color.set(col) }
    if (g.curseReach) { ghostRingCurse.visible = true; ghostRingCurse.position.set(g.x, 0.045, g.z); ghostRingCurse.scale.setScalar(g.curseReach) }
  }
  const linkPool = []
  function linkMesh(i) {
    while (linkPool.length <= i) {
      const tex = arrowTex.clone(); tex.needsUpdate = true
      const m = flat(1, 0.5, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9 }))
      m.renderOrder = 7; m.visible = false; scene.add(m); linkPool.push({ m, tex })
    }
    return linkPool[i]
  }
  let linkN = 0
  function link(ax, az, bx, bz, color, w = 0.5) {
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 0.5) return
    const o = linkMesh(linkN++)
    o.m.visible = true; o.m.scale.set(L, w / 0.5, 1); o.m.position.set((ax + bx) / 2, 0.09, (az + bz) / 2); o.m.rotation.z = Math.atan2(-(bz - az), bx - ax)
    o.m.material.color.set(color); o.tex.repeat.set(L / 1.6, 1); o.tex.offset.x = -time * 1.4
  }
  const selRing = zoneRing(1, '#ffffff'); selRing.visible = false; selRing.renderOrder = 6; scene.add(selRing)
  const markPool = []
  function mark(i) { while (markPool.length <= i) { const m = flat(3.4, 3.4, new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#6dffb0' })); m.renderOrder = 7; m.visible = false; scene.add(m); markPool.push(m) } return markPool[i] }
  const reachRing = zoneRing(1, '#ffd166'); reachRing.visible = false; scene.add(reachRing)
  const reachRingCurse = zoneRing(1, '#c77dff'); reachRingCurse.material.opacity = 0.65; reachRingCurse.visible = false; scene.add(reachRingCurse)

  // ---- state
  const flyers = []   // { type, fx,fy,fz, target(fn), t, dur, h, rot }
  const debris = []   // { type, x,y,z, vx,vy,vz, rx,ry,rz, wx,wy,wz, life, s }
  const fires = []    // { x, z, r, t }
  const cam = { zoom: 1.1, shake: 0, free: false, focus: null, focusZoom: 0, pos: V(0, 20, 20), look: V(), cur: V(0, 20, 20), curLook: V(), first: true }
  let tod = 0; let todTarget = 0
  let time = 0
  const tA = new THREE.Color(); const tB = new THREE.Color()

  const shadeOf = (j) => 0.66 + ((j * 7919) % 97) / 97 * 0.3
  function layout(M) {
    const s = M.curR / M.r
    pileLaid[M.i] = s
    const row = pileMesh[M.i]; const map = pileIndex[M.i]
    const R = M.r * s; const H = M.h * s
    for (let j = 0; j < M.vn; j++) {
      if (!M.alive[j]) continue
      tmpE.set(M.rot[j * 3], M.rot[j * 3 + 1], M.rot[j * 3 + 2]); tmpQ.setFromEuler(tmpE)
      tmpS.setScalar(M.scale[j]); tmpP.set(M.x + M.upos[j * 3] * R, M.upos[j * 3 + 1] * H + M.lift[j], M.z + M.upos[j * 3 + 2] * R)
      tmpM.compose(tmpP, tmpQ, tmpS)
      row[M.types[j]].setMatrixAt(map[j], tmpM)
    }
    for (const m of row) m.instanceMatrix.needsUpdate = true
    const core = pileCore[M.i]
    core.scale.set(R * 0.97, Math.max(0.2, H * 0.93), R * 0.97)
    core.visible = M.remaining > 0 && M.unlocked
  }
  function attach(sim) {
    for (const row of pileMesh) for (const m of row) { if (m) { scene.remove(m); m.dispose() } }
    for (const c of pileCore) { scene.remove(c); c.geometry.dispose(); c.material.map.dispose(); c.material.dispose() }
    pileMesh.length = 0; pileIndex.length = 0; pileCore.length = 0; pileLaid.length = 0
    for (const M of sim.mountains) {
      const counts = new Array(JUNK_TYPES).fill(0)
      for (let j = 0; j < M.vn; j++) counts[M.types[j]]++
      const row = counts.map((n, t) => {
        const m = new THREE.InstancedMesh(geos[t], itemMats[t], n)
        m.castShadow = true; m.receiveShadow = true
        m.boundingSphere = new THREE.Sphere(V(M.x, M.h * 0.5, M.z), M.r * 1.2 + 2)
        m.userData.n = n
        scene.add(m)
        return m
      })
      const cur = new Array(JUNK_TYPES).fill(0)
      const map = new Int32Array(M.vn)
      for (let j = 0; j < M.vn; j++) {
        const t = M.types[j]; const idx = cur[t]++
        map[j] = idx
        row[t].setMatrixAt(idx, ZERO)
        const shade = shadeOf(j)
        row[t].setColorAt(idx, tA.setRGB(shade, shade * 0.985, shade * 0.95))
      }
      for (const m of row) { if (m.instanceColor) m.instanceColor.needsUpdate = true; m.visible = M.remaining > 0 && M.unlocked }
      const tex = moundTex.clone(); tex.needsUpdate = true; tex.repeat.set(M.r / 3.4, M.r / 3.4)
      const core = new THREE.Mesh(moundGeometry(M), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.15, color: '#6a655e' }))
      core.position.set(M.x, 0, M.z); core.castShadow = true; core.receiveShadow = true
      scene.add(core)
      pileMesh.push(row); pileIndex.push(map); pileCore.push(core)
      layout(M)
    }
    for (const id of [...views.keys()]) dropView(id)
    for (const id of [...workerViews.keys()]) dropWorkerView(id)
    for (const id of [...tankViews.keys()]) dropTankView(id)
    for (const b of promoBeams) b.m.visible = false
    fireworks.length = 0
    flyers.length = 0; debris.length = 0; fires.length = 0
    cam.first = true; cam.free = false; cam.shake = 0; cam.focus = null; cam.focusZoom = 0
    button.visible = buttonRing.visible = sim.phase === 'found'
    mysticGroup.visible = sim.loop >= 2
    aiStallGroup.visible = aiNpc.visible = aiRing.visible = sim.loop >= 3
    for (const r of merchantAuras) r.visible = false
    psiPlayerRing.visible = false
    player.pivot.visible = true
    todTarget = tod = progressOf(sim)
    for (const d of sim.devs) { const v = makeView(d); v.pop = 1; views.set(d.id, v) }
  }
  function progressOf(sim) {
    let n = 0; let left = 0
    for (const M of sim.mountains) { n += M.n; left += M.remaining }
    return 1 - left / n
  }
  function itemWorld(M, idx, out) {
    const s = pileLaid[M.i] ?? 1
    if (idx < 0) return out.set(M.x, M.h * s + 0.6, M.z)
    return out.set(M.x + M.upos[idx * 3] * M.r * s, M.upos[idx * 3 + 1] * M.h * s + M.lift[idx], M.z + M.upos[idx * 3 + 2] * M.r * s)
  }
  function removeInstance(M, idx) {
    if (idx < 0) return
    const m = pileMesh[M.i][M.types[idx]]
    m.setMatrixAt(pileIndex[M.i][idx], ZERO); m.instanceMatrix.needsUpdate = true
  }
  const entityPos = (e, y) => () => tmpP.set(e.x, y, e.z)
  function fly(type, from, target, dur = 0.38, h = 1.6) {
    if (flyers.length > 260 || type === TREASURE) return
    flyers.push({ type, fx: from.x, fy: from.y, fz: from.z, target, t: 0, dur, h, rot: Math.random() * 6 })
  }

  // ---- effects
  function puff(x, y, z, color = '#d8cdb8', n = 6, spread = 1) {
    for (let i = 0; i < n; i++) smoke.spawn(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 2 * spread, Math.random() * 1.5 + 0.4, (Math.random() - 0.5) * 2 * spread, 0.5 + Math.random() * 0.4, 0.25, 0.7, color, color, 0.5, 0, 2.5)
  }
  function sparkle(x, y, z, color = '#ffd166', n = 10, speed = 3) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28; const u = Math.random()
      sparks.spawn(x, y, z, Math.cos(a) * speed * u, 1.5 + Math.random() * speed, Math.sin(a) * speed * u, 0.45 + Math.random() * 0.35, 0.22, 0.02, color, color, 0.9, 7, 1)
    }
  }
  function ring(x, z, r, dur = 0.8, color = '#ffd9a0') {
    const o = rings.find((q) => !q.m.visible) || rings[0]
    o.m.visible = true; o.m.position.set(x, 0.08, z); o.t = 0; o.dur = dur; o.r = r; o.m.material.color.set(color)
  }
  function dust(M, n = 26) {
    const s = pileLaid[M.i] ?? 1
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28; const r = M.r * s * (0.8 + Math.random() * 0.3)
      smoke.spawn(M.x + Math.cos(a) * r, 0.3 + Math.random() * 0.8, M.z + Math.sin(a) * r, Math.cos(a) * 2.2, 0.8 + Math.random(), Math.sin(a) * 2.2, 1.2 + Math.random() * 0.8, 0.8, 2.6, '#cfc4ae', '#b9ae98', 0.4, 0, 1.4)
    }
  }
  function explosion(x, z, r) {
    const n = Math.min(90, 30 + r * 8)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28; const u = Math.random(); const sp = (4 + Math.random() * 10) * (0.6 + r * 0.12)
      sparks.spawn(x + Math.cos(a) * u * r * 0.5, 0.6 + Math.random() * r * 0.5, z + Math.sin(a) * u * r * 0.5, Math.cos(a) * sp * u, 4 + Math.random() * sp * 1.3, Math.sin(a) * sp * u, 0.7 + Math.random() * 0.9, 2.0 + r * 0.6, 0.4, '#fff2b0', '#ff5a1e', 0.95, 3, 1.6)
    }
    for (let i = 0; i < n * 0.7; i++) {
      const a = Math.random() * 6.28; const u = Math.random(); const sp = 2 + Math.random() * 5
      smoke.spawn(x + Math.cos(a) * u * r * 0.7, 0.5 + Math.random() * r * 0.6, z + Math.sin(a) * u * r * 0.7, Math.cos(a) * sp * u, 3 + Math.random() * 8, Math.sin(a) * sp * u, 2.0 + Math.random() * 2.2, 1.6 + r * 0.4, 4 + r * 0.8, '#5a4038', '#2a2428', 0.7, -0.8, 1.0)
    }
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * 6.28; const sp = 8 + Math.random() * 14
      sparks.spawn(x, 1, z, Math.cos(a) * sp, 4 + Math.random() * 12, Math.sin(a) * sp, 0.8 + Math.random() * 0.8, 0.3, 0.05, '#ffe9a0', '#ff8a30', 1, 12, 0.6)
    }
    ring(x, z, r * 3.2 + 4, 0.9)
    const f = flashes.reduce((a, b) => (a.t < b.t ? a : b)); f.t = 0.5; f.l.position.set(x, 4 + r, z); f.l.intensity = 900 + r * 300
    cam.shake = Math.min(1.6, cam.shake + 0.35 + r * 0.06)
    fires.push({ x, z, r: Math.min(r, 9), t: 0 })
  }
  function throwDebris(M, j, from, power = 1) {
    if (debris.length >= 420) return
    itemWorld(M, j, from)
    const px = from.x - M.x; const pz = from.z - M.z
    const d = Math.hypot(px, pz) || 0.1; const sp = (5 + Math.random() * 11) * power
    debris.push({ type: M.types[j], x: from.x, y: from.y, z: from.z, vx: (px / d) * sp + (Math.random() - 0.5) * 4, vy: 8 + Math.random() * 14, vz: (pz / d) * sp + (Math.random() - 0.5) * 4, rx: Math.random() * 6, ry: Math.random() * 6, rz: 0, wx: (Math.random() - 0.5) * 12, wy: (Math.random() - 0.5) * 12, life: 5 + Math.random() * 2, s: M.scale[j] * 0.8 })
  }
  /** Blows up what is left of a mountain: its items fly off as debris. */
  function explodeMountain(M) {
    const budget = Math.max(20, Math.min(110, 400 - debris.length))
    let aliveN = 0
    for (let j = 0; j < M.vn; j++) if (M.alive[j]) aliveN++
    const step = Math.max(1, Math.ceil(aliveN / budget))
    let k = 0
    for (let j = 0; j < M.vn; j++) { if (M.alive[j] && k++ % step === 0) throwDebris(M, j, from) }
    for (const m of pileMesh[M.i]) m.visible = false
    pileCore[M.i].visible = false
    explosion(M.x, M.z, Math.min(12, M.curR || M.r * 0.5))
  }

  // ---- events from the simulation
  const from = V()
  const near = (sim, x, z, r) => Math.hypot(sim.player.x - x, sim.player.z - z) < r
  function handleEvent(e, sim, audio, ui) {
    switch (e.type) {
      case 'pick': {
        const M = sim.mountains[e.m]
        itemWorld(M, e.idx, from)
        if (e.gone !== false) removeInstance(M, e.idx)
        if (e.item === TREASURE) { sparkle(from.x, from.y + 0.5, from.z, '#ffd166', 30, 5); break }
        if (e.crane) { const v = views.get(e.by.id); if (v) fly(e.item, from, () => clawPoint(e.by, v, tmpP), 0.4, 1.2); if (Math.random() < 0.4) puff(from.x, from.y, from.z, '#cfc4ae', 2); break }
        fly(e.item, from, entityPos(e.by, e.player ? 1.2 : 0.4), e.player ? (sim.vacuum ? 0.22 : 0.36) : 0.3, e.player && !sim.vacuum ? 1.6 : 0.6)
        if (e.player) { puff(from.x, from.y, from.z, '#cfc4ae', sim.vacuum ? 2 : 5); audio.sfx(sim.vacuum ? 'suck' : 'pick', sim.vacuum ? 0.55 : 0.9, 0.05) } else if (Math.random() < 0.3) puff(from.x, from.y, from.z, '#cfc4ae', 2)
        break
      }
      case 'psiPick': {
        const M = sim.mountains[e.m]
        itemWorld(M, e.idx, from)
        if (e.gone !== false) removeInstance(M, e.idx)
        if (flyers.length < 300) {
          const T = e.node
          const dist = Math.hypot(T.ix - from.x, T.iz - from.z)
          flyers.push({ type: e.item, fx: from.x, fy: from.y + 0.4, fz: from.z, target: () => dropPoint(T, tmpP, 0), t: 0, dur: Math.min(0.85, 0.35 + dist / 65), h: 3.2 + Math.min(8, dist * 0.14), rot: Math.random() * 6, psi: true })
        }
        if (Math.random() < 0.45) sparkle(from.x, from.y + 0.3, from.z, '#c77dff', 3, 2.6)
        audio.sfx('psi', 0.55, 0.09)
        break
      }
      case 'psiAwake': {
        const P = sim.player
        ring(P.x, P.z, 9, 1.0, '#c77dff')
        sparkle(P.x, 1.4, P.z, '#d68cff', 40, 6)
        audio.sfx('curse', 0.9, 0)
        break
      }
      case 'psiDrop': {
        if (e.kind === 'ai') {
          ring(e.x, e.z, 8, 1.0, '#ff85d0')
          sparkle(e.x, 2.0, e.z, '#ff85d0', 45, 7)
          sparkle(e.x, 2.0, e.z, '#ffd166', 25, 5)
          audio.sfx('psiAi', 1, 0)
        } else {
          sparkle(e.x, 2.0, e.z, '#c77dff', 8, 2.8)
          audio.sfx('psiOmoi', 0.4, 0.45)
        }
        break
      }
      case 'infuse': {
        const d = e.node
        const mx = isBelt(d) ? (d.x + d.x2) / 2 : d.x
        const mz = isBelt(d) ? (d.z + d.z2) / 2 : d.z
        ring(mx, mz, 7, 0.9, '#c77dff')
        sparkle(mx, 1.4, mz, '#d68cff', 45, 6)
        audio.sfx('curse', 0.9, 0.05)
        break
      }
      case 'aiWake': {
        const A = sim.aiBot
        ring(A.x, A.z, 9, 1.0, '#66e3ff')
        sparkle(A.x, 1.4, A.z, '#66e3ff', 50, 7)
        audio.sfx('aiBoot', 1, 0)
        break
      }
      case 'merchantUp': {
        const col = e.idx === 4 ? '#42d4f4' : e.idx === 3 ? '#d68cff' : MAT_COLORS[e.idx]
        const big = e.first || e.lv === 4 || e.lv === 6 || e.lv === 10
        ring(e.x, e.z, 8 + e.lv * 0.8, 1.0, col)
        ring(e.x, e.z, 13 + e.lv * 0.8, 1.25, '#ffd166')
        pillar(e.x, e.z, big ? 2.4 : 1.4, big ? 2.6 : 1.3, col)
        sparkle(e.x, 1.8, e.z, col, big ? 55 : 35, big ? 7.5 : 6)
        sparkle(e.x, 1.8, e.z, '#ffd166', big ? 45 : 25, big ? 6.5 : 5)
        if (big && !e.first) {
          launchFireworks(e.x, e.z, 3, 5.5, audio)
          cam.shake = Math.min(1, cam.shake + 0.32)
          audio.sfx('promoteFanfare', 0.95, 0.2)
        } else if (!e.first) audio.sfx('levelUp', 0.9, 0.05)
        break
      }
      case 'merchantPick': {
        const M = sim.mountains[e.m]
        itemWorld(M, e.itemIdx, from)
        if (e.gone !== false) removeInstance(M, e.itemIdx)
        if (flyers.length < 280) {
          const dst = e.node
          const target = dst ? () => dropPoint(dst, tmpP, 0) : () => tmpP.set(e.x, 1.4, e.z)
          flyers.push({ type: e.item, fx: from.x, fy: from.y + 0.3, fz: from.z, target, t: 0, dur: 0.42, h: 2.6, rot: Math.random() * 6, psi: e.idx === 3 })
        }
        if (Math.random() < 0.35) sparkle(e.x, 1.4, e.z, e.idx < 3 ? MAT_COLORS[e.idx] : '#d68cff', 3, 2.4)
        break
      }
      case 'merchantSkill': {
        const col = e.idx < 3 ? MAT_COLORS[e.idx] : '#d68cff'
        sparkle(e.x, 1.8, e.z, col, 16, 4)
        if (e.idx === 1 || e.idx === 0) ring(e.x, e.z, 5, 0.7, col)
        break
      }
      case 'workerHire': {
        const col = e.shop < 3 ? MAT_COLORS[e.shop] : '#7ceeff'
        ring(e.x, e.z, 3.6, 0.65, col)
        sparkle(e.x, 1.2, e.z, col, 14, 3.5)
        audio.sfx(e.shop === 3 ? 'aiBoot' : 'build', 0.65, 0.08)
        break
      }
      case 'workerPromote': {
        const col = e.shop === 4 ? '#42d4f4' : e.shop === 3 ? '#d68cff' : MAT_COLORS[e.shop]
        const wv = e.w && workerViews.get(e.w.id)
        if (wv) wv.promoT = e.first ? 2.6 : 1.35
        if (e.first) {
          // ULTRA-FLASHY FIRST PROMOTION SPECTACLE!!
          pillar(e.x, e.z, 3.2, 3.4, '#ffd166')
          pillar(e.x, e.z, 1.8, 2.8, '#ff85d0')
          ring(e.x, e.z, 12, 0.95, '#ffffff')
          ring(e.x, e.z, 20, 1.25, '#ffd166')
          ring(e.x, e.z, 28, 1.55, col)
          sparkle(e.x, 1.6, e.z, '#ffd166', 70, 9.5)
          sparkle(e.x, 1.8, e.z, '#ff6eb4', 45, 8.5)
          sparkle(e.x, 1.8, e.z, '#66e3ff', 45, 8.5)
          sparkle(e.x, 2.0, e.z, '#ffffff', 35, 7.5)
          const fl = flashes.find((q) => q.t <= 0) || flashes[0]
          fl.l.position.set(e.x, 5, e.z); fl.l.color.set('#ffe066'); fl.l.intensity = 120; fl.t = 1.6
          launchFireworks(e.x, e.z, 5, 8.0, audio)
          cam.shake = Math.min(1, cam.shake + 0.55)
          audio.sfx('promoteFanfare', 1, 0)
        } else {
          pillar(e.x, e.z, 1.25, 1.15, '#ffd166')
          ring(e.x, e.z, 6.5, 0.8, '#ffd166')
          ring(e.x, e.z, 9.5, 1.05, col)
          sparkle(e.x, 1.6, e.z, '#ffd166', 32, 6)
          sparkle(e.x, 1.6, e.z, col, 20, 5)
          sparkle(e.x, 1.8, e.z, '#ffffff', 12, 4.5)
          audio.sfx('levelUp', 0.8, 0.1)
        }
        break
      }
      case 'workerLeave': {
        puff(e.x, 0.9, e.z, '#d8cdb8', 6, 1.2)
        break
      }
      case 'workerDrop': {
        const T = e.node
        from.set(e.fx, 1.1, e.fz)
        fly(e.item, from, () => dropPoint(T, tmpP, 0), 0.28, 1.1)
        break
      }
      case 'workerRobo': {
        ring(e.x, e.z, 7.5, 0.95, '#42d4f4')
        sparkle(e.x, 1.5, e.z, '#42d4f4', 36, 6)
        sparkle(e.x, 1.5, e.z, '#ffd166', 24, 5)
        audio.sfx('aiBoot', 1, 0)
        break
      }
      case 'workerLove': {
        ring(e.x, e.z, 5.5, 0.75, '#ff85d0')
        sparkle(e.x, 1.6, e.z, '#ff85d0', 26, 4.5)
        sparkle(e.x, 1.6, e.z, '#ffd166', 14, 3.5)
        audio.sfx('psiAi', 0.75, 0.06)
        break
      }
      case 'tankSpawn': {
        pillar(e.x, e.z, 2.6, 2.4, '#ff85d0')
        ring(e.x, e.z, 12, 1.1, '#ffd166')
        sparkle(e.x, 1.6, e.z, '#ff85d0', 45, 7)
        sparkle(e.x, 1.6, e.z, '#ffd166', 45, 7)
        audio.sfx('promoteFanfare', 0.95, 0)
        break
      }
      case 'tankBlast': {
        const M = sim.mountains[e.m]
        if (M) {
          const step = Math.max(1, Math.ceil(e.idxs.length / 40))
          e.idxs.forEach((j, k) => { if (k % step === 0) throwDebris(M, j, from, 0.7); removeInstance(M, j) })
          if (M.remaining === 0) { for (const m of pileMesh[M.i]) m.visible = false }
        }
        puff(e.fx, 1.8, e.fz, '#ffe0a0', 6, 1.4)
        explosion(e.x, e.z, 5.5)
        ring(e.x, e.z, 12, 0.85, '#ff6a1e')
        if (near(sim, e.x, e.z, 70)) audio.sfx('explosion', 0.55, 0.12)
        break
      }
      case 'blueprint': {
        ring(e.x, e.z, 11, 1.2, '#ffd166')
        sparkle(e.x, 2.2, e.z, '#ffd166', 50, 7)
        sparkle(e.x, 2.2, e.z, '#ff85d0', 35, 6)
        audio.sfx('levelUp', 1, 0)
        break
      }
      case 'aiGen': {
        const col = e.rare === 'bp' ? '#ff85d0' : e.rare === 'core' ? '#ffd166' : e.rare === 'ai' ? '#ff85d0' : e.rare === 'medal' ? '#42d4f4' : e.rare === 'good' ? '#6dffb0' : '#7ceeff'
        sparkle(e.x, 2.0, e.z, col, e.rare ? 12 : 3, e.rare ? 3.5 : 1.6)
        if (e.rare) ring(e.x, e.z, 3.2, 0.55, col)
        if (e.made && ui.popMade) ui.popMade(e.made, V(e.x, 3.3, e.z))
        break
      }
      case 'researchUp': {
        ring(e.x, e.z, 10, 1.1, '#7ceeff')
        sparkle(e.x, 2.2, e.z, '#7ceeff', 45, 7)
        sparkle(e.x, 2.2, e.z, '#ffd166', 30, 6)
        audio.sfx('levelUp', 1, 0)
        break
      }
      case 'give': {
        const T = e.node
        from.set(e.fx, e.fy, e.fz)
        const k = Math.min(7, T.buf.length - 1)
        fly(e.item, from, () => dropPoint(T, tmpP, Math.max(0, k)), 0.3, 1.2)
        if (e.player) audio.sfx('give', 0.8, 0.07)
        break
      }
      case 'shot': {
        const d = e.from; const T = e.node; const v = views.get(d.id)
        if (v) v.kick = 1
        const mx = d.x + Math.sin(d.dir) * 1.3; const mz = d.z + Math.cos(d.dir) * 1.3
        from.set(mx, 2.5, mz)
        const dist = Math.hypot(T.ix - d.x, T.iz - d.z)
        // the pieces of one volley fan out a little in height so they read as a spray
        if (flyers.length < 300) flyers.push({ type: e.item, fx: mx, fy: 2.5, fz: mz, target: () => dropPoint(T, tmpP, 0), t: 0, dur: e.dur, h: 5 + dist * 0.22 + (e.n || 0) * 0.7, rot: Math.random() * 6, trail: !e.n })
        if (!e.n) {
          puff(mx, 2.6, mz, '#efe6d2', 7, 1.8); sparkle(mx, 2.6, mz, '#ffd166', 6, 2.4)
          if (near(sim, d.x, d.z, 45) || d.kind === 'longCannon') audio.sfx('cannon', near(sim, d.x, d.z, 16) ? 0.75 : 0.3, 0.14)
          if (near(sim, d.x, d.z, 10)) cam.shake = Math.min(1, cam.shake + 0.12)
        }
        break
      }
      case 'land': { const T = e.node; dropPoint(T, from, 0); puff(from.x, from.y, from.z, '#d8cdb8', 3, 1); break }
      case 'processed': {
        const p = e.node; const pv = views.get(p.id)
        if (pv) pv.kick = 0.25
        const close = near(sim, p.x, p.z, 18)
        if (p.kind !== 'dealer') {
          puff(p.x, 2.2, p.z, '#b9b2a6', 2)
          if (close) audio.sfx('crunch', p.kind === 'furnace' ? 0.3 : 0.4, 0.22)
          for (let m = 0; m < NM; m++) if (e.y[m]) { sparkle(p.x, 1.6, p.z + 0.8, MAT_COLORS[m], 2, 2); ui.gain(m, e.y[m], null) }
          if (e.good >= 4) { sparkle(p.x, 2, p.z + 0.8, '#ffd166', 6, 2.5); ui.gain(e.good, 1, close ? V(p.ix - 0.6, 2.2, p.iz) : null) }
        } else {
          for (let m = 0; m < NM; m++) if (e.y[m]) ui.gain(m, e.y[m], close ? V(p.ix - 0.6, 1.7, p.iz) : null)
          if (close) { sparkle(p.ix - 1, 1.2, p.iz - 0.4, MAT_COLORS[p.mat], 4, 1.8); audio.sfx('gain', 0.6, 0.2) }
        }
        break
      }
      case 'spill': {
        puff(e.x, 0.6, e.z, '#cfc4ae', 4, 1.4)
        for (let m = 0; m < NM; m++) if (e.y[m]) ui.gain(m, e.y[m], near(sim, e.x, e.z, 18) ? V(e.x, 1.2, e.z) : null)
        break
      }
      case 'build': {
        audio.sfx(e.ref && e.ref !== true && e.ref.kind ? 'place' : 'build', 0.9)
        const x = e.x; const z = e.z
        puff(x, 0.5, z, '#f4ead2', 18, 2.2); sparkle(x, 1, z, '#ffd166', 24, 5); ring(x, z, 5, 0.7)
        if (e.id === 'vacuum') { vacpack.visible = true }
        break
      }
      case 'move': dropView(e.ref.id); puff(e.ref.x, 0.5, e.ref.z, '#f4ead2', 12, 2); audio.sfx('place', 0.8); break
      case 'remove': dropView(e.ref.id); puff(e.ref.x, 0.6, e.ref.z, '#cfc4ae', 16, 2.2); audio.sfx('crunch', 0.7); break
      case 'unlock': {
        const M = sim.mountains[e.m]
        ring(M.x, M.z, M.r * 2.4, 1.2, '#ffffff'); sparkle(M.x, M.h, M.z, '#ffffff', 40, 7); dust(M, 40)
        audio.sfx('unlock', 0.9)
        if (near(sim, M.x, M.z, 90)) { audio.sfx('rumble', 0.7, 0.4); cam.shake = Math.min(1, cam.shake + 0.4) }
        break
      }
      case 'cleared': {
        const M = sim.mountains[e.m]
        for (const m of pileMesh[M.i]) m.visible = false
        pileCore[M.i].visible = false
        ring(M.x, M.z, M.r * 2, 1.1, e.aiBonus ? '#ff6eb4' : '#ffd166'); sparkle(M.x, 1.5, M.z, '#ffd166', 60, 9); sparkle(M.x, 1.5, M.z, e.aiBonus ? '#ff6eb4' : '#35b8ac', 40, 7); puff(M.x, 0.5, M.z, '#f4ead2', 20, 3)
        audio.sfx('cleared', 0.9)
        if (e.aiBonus) audio.sfx('psiAi', 0.9, 0)
        for (let m = 0; m < 3; m++) ui.gain(m, e.bonus, V(M.x, 2 + m * 0.6, M.z))
        break
      }
      case 'blastTick': sparks.spawn(e.b.x, 1.5, e.b.z, 0, 0.6, 0, 0.3, 0.7, 0.1, '#ff5a3c', '#ff5a3c', 1, 0, 0); if (near(sim, e.b.x, e.b.z, 40)) audio.sfx('beep', 0.7, 0.05, 1.4); break
      case 'blast': {
        const M = sim.mountains[e.m]
        if (M) {
          const step = Math.max(1, Math.ceil(e.idxs.length / 70))
          e.idxs.forEach((j, k) => { if (k % step === 0) throwDebris(M, j, from, 0.8); removeInstance(M, j) })
          if (M.remaining === 0) { for (const m of pileMesh[M.i]) m.visible = false }
        }
        if (e.explosion) {
          // Grand Magic "Explosion": colossal crimson-gold magical shockwave!
          explosion(e.x, e.z, 11)
          ring(e.x, e.z, 26, 1.4, '#ff4d2e')
          ring(e.x, e.z, 18, 1.1, '#ffd166')
          sparkle(e.x, 3.5, e.z, '#ff6a1e', 80, 12)
          sparkle(e.x, 3.5, e.z, '#ffd166', 60, 10)
          cam.shake = Math.min(1, cam.shake + 0.85)
          audio.sfx('explosion', 1, 0)
        } else if (e.molotov) {
          // a smaller, fierier burst that keeps burning for a moment
          explosion(e.x, e.z, 2.5)
          for (let i = 0; i < 50; i++) { const a = Math.random() * 6.28; const u = Math.random() * 2.5; sparks.spawn(e.x + Math.cos(a) * u, 0.4, e.z + Math.sin(a) * u, Math.cos(a) * 2, 3 + Math.random() * 4, Math.sin(a) * 2, 0.8 + Math.random() * 0.6, 1.4, 0.3, '#ffd27a', '#ff4a14', 0.9, -1, 0.5) }
          audio.sfx('explosion', near(sim, e.x, e.z, 40) ? 0.6 : 0.25, 0)
        } else {
          explosion(e.x, e.z, 5)
          audio.sfx('explosion', near(sim, e.x, e.z, 40) ? 0.8 : 0.35, 0)
        }
        break
      }
      case 'droneLoad': { const p = e.node; if (Math.random() < 0.5) sparkle(p.x, 2.2, p.z, '#7ddc8a', 3, 1.5); break }
      case 'extract': { const H = e.from; fly(e.item, from.set(H.x, 2.4, H.z), () => tmpP.set(e.node.x, 1.4, e.node.z), 0.35, 1.2); break }
      case 'molotovThrow': {
        flyers.push({ type: 14, fx: e.fx, fy: 1.6, fz: e.fz, target: () => tmpP.set(e.x, 0.6, e.z), t: 0, dur: e.dur, h: 4.5, rot: 0, trail: true })
        audio.sfx('give', 1, 0.05)
        break
      }
      case 'disposed': { const p = e.node; puff(p.x, 2.6, p.z, '#4a3c34', 4, 0.8); break }
      case 'crafted': { const p = e.node; sparkle(p.x, 2.4, p.z, devColor(p), 8, 2.5); puff(p.x, 2.2, p.z, '#efe6d2', 3, 1); if (near(sim, p.x, p.z, 14)) audio.sfx('place', 0.35, 0.2); break }
      case 'jam': { const p = e.node; sparkle(p.x, 2, p.z, '#ffd166', 40, 6); audio.sfx('notice', 1); break }
      case 'courier': audio.sfx('notice', 1); break
      case 'vacTreasure': sparkle(e.vac.x, 0.8, e.vac.z, '#ffd166', 30, 5); audio.sfx('notice', 0.9); break
      case 'vacIdle': if (near(sim, e.vac.x, e.vac.z, 20)) audio.sfx('beep', 0.6, 1); break
      case 'bagFull': case 'mismatch': case 'queueFull': case 'noRoute': audio.sfx('error', 0.7, 0.6); break
      case 'depart': if (near(sim, e.carrier.x, e.carrier.z, 10)) audio.sfx('beep', 0.45, 0.4); break
    }
  }

  // ---- per-frame sync
  function lerpAngle(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t }
  function applyTod(p) {
    let i = 0
    while (i < TOD.length - 2 && p > TOD[i + 1][0]) i++
    const A = TOD[i]; const B = TOD[i + 1]
    const t = clamp01((p - A[0]) / (B[0] - A[0]))
    sun.color.copy(tA.set(A[1])).lerp(tB.set(B[1]), t)
    sun.intensity = A[2] + (B[2] - A[2]) * t
    const el = A[3] + (B[3] - A[3]) * t
    sun.userData.dir = sun.userData.dir || V()
    sun.userData.dir.set(-0.55 * Math.cos(el), Math.sin(el), 0.5 * Math.cos(el)).normalize()
    hemi.color.copy(tA.set(A[4])).lerp(tB.set(B[4]), t)
    hemi.groundColor.copy(tA.set(A[5])).lerp(tB.set(B[5]), t)
    scene.fog.color.copy(tA.set(A[6])).lerp(tB.set(B[6]), t)
    skyMat.color.copy(tA.set(A[7])).lerp(tB.set(B[7]), t)
    renderer.setClearColor(scene.fog.color)
  }

  /** opts: { cinematic, links: 'all' | 'none', selected: device | null, preview: { ax, az, bx, bz, ok } | null } */
  function update(sim, dt, opts = {}) {
    setFloor(sim.research ? Math.min(RESEARCH.maxLv, sim.research.lv) * RESEARCH.floorStep : 0)
    time += dt
    const P = sim.player
    // characters
    if (!opts.cinematic) {
      player.pivot.position.set(P.x, 0, P.z)
      player.yaw = lerpAngle(player.yaw, P.dir, Math.min(1, dt * 14))
      player.pivot.rotation.y = player.yaw
      player.play(P.moving ? 'run' : 'idle', P.moving ? (sim.boots ? 1.5 : 1.15) : 1)
      if (sim.boots && P.moving && Math.random() < dt * 30) sparks.spawn(P.x - Math.sin(P.dir) * 0.4, 0.15, P.z - Math.cos(P.dir) * 0.4, 0, 0.6, 0, 0.3, 0.35, 0.05, '#ffd27a', '#ff6a1e', 0.8, 0, 0)
    }
    player.mixer.update(dt)
    dealers.forEach((d, m) => {
      const c = sim.courier
      const mr = sim.loop >= 3 && sim.merchants ? sim.merchants[m] : null
      if (c.active && c.dealer === m) {
        d.pivot.position.set(c.x, 0, c.z)
        d.yaw = lerpAngle(d.yaw, c.dir || 0, Math.min(1, dt * 10)); d.pivot.rotation.y = d.yaw
        d.play(c.moving ? 'run' : 'idle', 1)
      } else {
        const h = DEALERS[m]
        d.pivot.position.set(h.hx, 0, h.hz)
        const want = Math.hypot(P.x - h.hx, P.z - h.hz) < 8 ? Math.atan2(P.x - h.hx, P.z - h.hz) : 0.5
        d.yaw = lerpAngle(d.yaw, want, Math.min(1, dt * 5)); d.pivot.rotation.y = d.yaw
        d.play('idle', 1)
      }
      if (mr && mr.lv >= 2) {
        const a = merchantAuras[m]
        a.visible = true
        a.position.set(d.pivot.position.x, 0.06, d.pivot.position.z)
        a.rotation.z += dt * (mr.lv >= 10 ? 2.4 : mr.lv >= 6 ? 1.5 : 0.8)
        a.scale.setScalar((mr.lv >= 10 ? 1.45 : mr.lv >= 6 ? 1.15 : mr.lv >= 4 ? 0.95 : 0.75) * (1 + 0.06 * Math.sin(time * 5 + m)))
        if (mr.lv >= 4 && Math.random() < dt * (mr.lv >= 10 ? 10 : 4)) sparks.spawn(d.pivot.position.x + (Math.random() - 0.5), 0.5 + Math.random(), d.pivot.position.z + (Math.random() - 0.5), 0, 1.6, 0, 0.55, 0.24, 0.03, mr.lv >= 10 ? '#ffd166' : MAT_COLORS[m], MAT_COLORS[m], 0.9, 0, 0)
      } else merchantAuras[m].visible = false
      d.mixer.update(dt)
    })
    if (mysticGroup.visible) {
      const mr = sim.loop >= 3 && sim.merchants ? sim.merchants[3] : null
      mysticNpc.position.set(MYSTIC_POS.hx, 0, MYSTIC_POS.hz)
      const want = Math.hypot(P.x - MYSTIC_POS.hx, P.z - MYSTIC_POS.hz) < 12 ? Math.atan2(P.x - MYSTIC_POS.hx, P.z - MYSTIC_POS.hz) : 0.4
      mysticNpc.rotation.y = lerpAngle(mysticNpc.rotation.y, want, Math.min(1, dt * 5))
      playMystic('idle', 1)
      if (mr && mr.lv >= 2) {
        const a = merchantAuras[3]
        a.visible = true; a.position.set(MYSTIC_POS.hx, 0.06, MYSTIC_POS.hz); a.rotation.z -= dt * (mr.lv >= 10 ? 2.6 : 1.2)
        a.scale.setScalar((mr.lv >= 10 ? 1.5 : mr.lv >= 6 ? 1.2 : 0.85) * (1 + 0.07 * Math.sin(time * 6)))
      } else merchantAuras[3].visible = false
      mysticOrb.position.y = 2.35 + Math.sin(time * 3.5) * 0.16
      mysticOrb.rotation.y += dt * 2.2
      mysticRing.rotation.z += dt * 0.6
      mysticRing.material.opacity = sim.psi && !sim.psi.unlocked ? 0.65 + 0.3 * Math.sin(time * 4) : 0.35
      mysticMixer.update(dt)
      if (Math.random() < dt * (sim.psi && !sim.psi.unlocked ? 8 : 3)) {
        const a = Math.random() * 6.28; const rr = 0.6 + Math.random() * 1.8
        sparks.spawn(MYSTIC_POS.hx + Math.cos(a) * rr, 0.3, MYSTIC_POS.hz + Math.sin(a) * rr, 0, 1.4 + Math.random(), 0, 0.8 + Math.random() * 0.5, 0.25, 0.03, '#e0aaff', '#7b2cbf', 0.9, 0, 0)
      }
    }
    if (aiStallGroup.visible) {
      aiStallOrb.position.y = 3.4 + Math.sin(time * 3.5) * 0.18
      aiStallOrb.rotation.y += dt * 2.4
      aiStallRing.rotation.z -= dt * 0.8
      const mr4 = sim.merchants && sim.merchants[4]
      if (mr4 && mr4.lv >= 2) {
        const a = merchantAuras[4]
        a.visible = true; a.position.set(AI_STALL_POS.hx, 0.06, AI_STALL_POS.hz); a.rotation.z += dt * 1.4
        a.scale.setScalar((mr4.lv >= 10 ? 1.5 : mr4.lv >= 6 ? 1.2 : 0.9) * (1 + 0.06 * Math.sin(time * 5)))
      } else merchantAuras[4].visible = false
    }
    if (aiNpc.visible && sim.aiBot) {
      const A = sim.aiBot
      aiNpc.position.set(A.x, 0, A.z)
      aiYaw = lerpAngle(aiYaw, A.dir || 0, Math.min(1, dt * 12))
      aiNpc.rotation.y = aiYaw
      playAi(A.moving ? 'run' : 'idle', A.moving ? (sim.boots ? 1.5 : 1.15) : 1)
      aiOrb.position.y = 2.2 + Math.sin(time * 4) * 0.12
      aiOrb.rotation.y += dt * 3
      aiRing.position.set(A.x, 0.05, A.z)
      aiRing.rotation.z += dt * (A.active ? 1.4 : 0.5)
      aiRing.material.opacity = A.active ? 0.45 : 0.7 + 0.25 * Math.sin(time * 4)
      aiMixer.update(dt)
      if (A.active && Math.random() < dt * 8) sparks.spawn(A.x + (Math.random() - 0.5) * 0.6, 0.4 + Math.random(), A.z + (Math.random() - 0.5) * 0.6, 0, 1.2, 0, 0.45, 0.2, 0.03, '#a0f4ff', '#35b8ac', 0.85, 0, 0)
    }
    const psiOn = !opts.cinematic && sim.psi && sim.psi.active
    psiPlayerRing.visible = !!psiOn
    if (psiOn) {
      psiPlayerRing.position.set(P.x, 0.06, P.z)
      psiPlayerRing.rotation.z -= dt * 2.4
      psiPlayerRing.scale.setScalar(1 + 0.1 * Math.sin(time * 10))
      if (Math.random() < dt * 24) {
        const a = Math.random() * 6.28
        sparks.spawn(P.x + Math.cos(a) * 0.9, 0.4 + Math.random() * 1.1, P.z + Math.sin(a) * 0.9, Math.cos(a) * 0.6, 1.6, Math.sin(a) * 0.6, 0.45, 0.24, 0.03, '#e0aaff', '#9d4edd', 0.95, 0, 0)
      }
    }

    // piles settle as they shrink; piles far from the view are drawn with fewer items (they sit in the haze)
    for (const M of sim.mountains) {
      const s = M.curR / M.r
      const vis = M.unlocked && M.remaining > 0
      for (const m of pileMesh[M.i]) m.visible = vis
      pileCore[M.i].visible = vis
      const far = cam.free ? 0 : Math.hypot(cam.look.x - M.x, cam.look.z - M.z) - M.r
      const frac = far > 95 ? 0.4 : far > 60 ? 0.65 : 1
      for (const m of pileMesh[M.i]) m.count = Math.ceil(m.userData.n * frac)
      if (M.remaining > 0 && Math.abs(s - pileLaid[M.i]) > 0.014) {
        const big = Math.floor(pileLaid[M.i] * 9) !== Math.floor(s * 9)
        layout(M)
        if (big && !opts.cinematic) { dust(M, 20 + M.r * 2); if (opts.audio && Math.hypot(P.x - M.x, P.z - M.z) < M.r + 30) { opts.audio.sfx('rumble', 0.5, 1.5); cam.shake = Math.min(1, cam.shake + 0.22) } }
      }
    }

    // devices
    for (const m of dyn) m.count = 0
    // part-time workers (Loop 3+)
    if (sim.workers) {
      const aliveW = new Set(sim.workers.map((w) => w.id))
      for (const id of [...workerViews.keys()]) if (!aliveW.has(id)) dropWorkerView(id)
      for (const w of sim.workers) {
        let wv = workerViews.get(w.id)
        if (!wv) { wv = makeWorkerView(w); workerViews.set(w.id, wv) }
        let hopY = 0; let promoSc = 1
        if (wv.promoT > 0) {
          wv.promoT = Math.max(0, wv.promoT - dt)
          hopY = Math.abs(Math.sin(wv.promoT * 9)) * Math.min(1.4, wv.promoT * 0.9)
          promoSc = 1 + Math.min(0.4, wv.promoT * 0.25)
          if (Math.random() < dt * 22) sparks.spawn(w.x + (Math.random() - 0.5) * 0.9, 0.6 + hopY + Math.random(), w.z + (Math.random() - 0.5) * 0.9, 0, 2.2, 0, 0.6, 0.26, 0.03, '#ffd166', '#ff85d0', 0.95, 0, 0)
        }
        wv.pivot.position.set(w.x, hopY, w.z)
        // shift time left: a gauge above the head, green -> amber -> red (robo-ized workers never expire: no gauge)
        const timed = !w.robo && Number.isFinite(w.life)
        wv.bar.g.visible = timed && !opts.cinematic
        if (timed) {
          const fr = Math.max(0, Math.min(1, w.life / (w.maxLife || 45)))
          wv.bar.g.position.set(w.x, hopY + 2.55, w.z); wv.bar.g.quaternion.copy(camera.quaternion)
          wv.bar.fill.scale.x = Math.max(0.001, fr); wv.bar.fill.position.x = -(1 - fr) * 0.58
          wv.bar.fill.material.color.set(fr > 0.5 ? WBAR_COL.ok : fr > 0.25 ? WBAR_COL.mid : WBAR_COL.low)
        }
        wv.yaw = lerpAngle(wv.yaw, w.dir || 0, Math.min(1, dt * 12))
        wv.pivot.rotation.y = wv.yaw
        const sc = (0.84 + Math.min(9, w.lv - 1) * 0.025) * promoSc
        wv.pivot.scale.setScalar(sc)
        wv.play(w.moving ? 'run' : 'idle', w.moving ? Math.min(2.4, 1.3 + (w.lv - 1) * 0.12) : 1)
        wv.ringM.rotation.z += dt * (w.robo ? 3.2 : w.lv >= 6 ? 2.2 : 1.0)
        if (wv.lv !== w.lv || wv.robo !== !!w.robo) {
          wv.lv = w.lv
          wv.robo = !!w.robo
          wv.ringM.material.color.set(w.robo ? '#42d4f4' : w.lv >= 10 ? '#ffd166' : w.lv >= 6 ? '#d68cff' : w.lv >= 2 ? '#ffe082' : w.shop < 3 ? MAT_COLORS[w.shop] : w.shop === 4 ? '#42d4f4' : '#7ceeff')
          wv.orb.visible = w.shop >= 3 || w.robo
          wv.orb.material = w.robo || w.lv >= 6 ? workerOrbGoldMat : workerOrbMat
        }
        if (wv.orb.visible) {
          wv.orb.position.y = 2.05 + Math.sin(time * 4.5 + w.id) * 0.14
          wv.orb.rotation.y += dt * (w.robo || w.lv >= 6 ? 4 : 2.2)
        }
        if (w.cargo && w.cargo.length) {
          const cs = Math.cos(w.dir); const sn = Math.sin(w.dir)
          const showN = Math.min(5, w.cargo.length)
          for (let i = 0; i < showN; i++) dynPush(w.cargo[i], w.x + sn * 0.45, 0.95 + i * 0.24, w.z + cs * 0.45, 0, i * 1.4 + w.dir, 0, 0.56)
        }
        wv.mixer.update(dt)
      }
    }
    // autonomous heavy tanks (Loop 3+)
    if (sim.tanks) {
      const aliveT = new Set(sim.tanks.map((t) => t.id))
      for (const id of [...tankViews.keys()]) if (!aliveT.has(id)) dropTankView(id)
      for (const tk of sim.tanks) {
        let tv = tankViews.get(tk.id)
        if (!tv) { tv = makeTankView(tk); tankViews.set(tk.id, tv) }
        tv.g.position.set(tk.x, 0, tk.z)
        tv.yaw = lerpAngle(tv.yaw, tk.dir || 0, Math.min(1, dt * 6))
        tv.hull.rotation.y = tv.yaw
        tv.tyaw = lerpAngle(tv.tyaw, tk.turret || 0, Math.min(1, dt * 8))
        tv.turret.rotation.y = tv.tyaw
        const rec = (tk.kick || 0) * 0.45
        tv.barrel.position.z = 1.9 - rec
        tv.muzzle.position.z = 3.2 - rec
        tv.core.rotation.y += dt * 3.5
        tv.ringM.rotation.z -= dt * 1.4
        if (tk.moving && Math.random() < dt * 12) puff(tk.x - Math.sin(tv.yaw) * 1.4, 0.25, tk.z - Math.cos(tv.yaw) * 1.4, '#b8ae9c', 1, 0.8)
      }
    }
    linkN = 0
    for (const [id] of views) if (!sim.byId.has(id)) dropView(id)
    for (const d of sim.devs) {
      let v = views.get(d.id)
      if (!v) { v = makeView(d); views.set(d.id, v) }
      v.pop = Math.min(1, v.pop + dt * 2.4)
      v.kick = Math.max(0, v.kick - dt * 3)
      const pop = easeOutBack(v.pop)
      const S = SPEC[d.kind]
      const showLink = opts.links === 'all' || opts.selected === d
      if (d.proc) {
        const j = d.kind === 'dealer' ? 0 : v.kick * 0.1
        const b0 = (v.base || 1) * pop
        v.body.scale.set(b0 * (1 + j * Math.sin(time * 60)), b0 * (1 - j * Math.sin(time * 60)), b0 * (1 + j * Math.sin(time * 60)))
        if (d.dispose && d.buf.length && Math.random() < dt * 8) smoke.spawn(d.x + 0.3, 2.8, d.z - 0.2, (Math.random() - 0.5) * 0.4, 1.4, (Math.random() - 0.5) * 0.4, 2, 0.5, 1.6, '#3a2c2c', '#6a5a52', 0.5, -0.2, 0.4)
        const n = Math.min(8, d.buf.length)
        for (let i = 0; i < n; i++) { dropPoint(d, tmpP, i); dynPush(d.buf[i], tmpP.x, tmpP.y + (i === 0 ? Math.abs(Math.sin(time * 10)) * 0.12 : 0), tmpP.z, 0, i * 1.9, 0, 0.7) }
        if (d.kind === 'furnace' && d.buf.length && Math.random() < dt * 14) smoke.spawn(d.x + 0.9, 4.4, d.z - 0.3, (Math.random() - 0.5) * 0.4, 1.6, (Math.random() - 0.5) * 0.4, 2.2, 0.5, 1.6, '#6a625c', '#9a928a', 0.45, -0.2, 0.4)
      } else if (d.mach) {
        const T = sim.byId.get(d.to)
        const sh = d.crafting ? 0.03 * Math.sin(time * 26) : 0
        v.body.scale.set(pop * (1 + sh), pop * (1 - sh), pop * (1 + sh))
        const n = Math.min(8, d.buf.length)
        for (let i = 0; i < n; i++) { dropPoint(d, tmpP, i); dynPush(d.buf[i], tmpP.x, tmpP.y, tmpP.z, 0, i * 1.9, 0, 0.7) }
        for (let i = 0; i < Math.min(4, d.obuf.length); i++) dynPush(d.obuf[i], d.x + (i - 1.5) * 0.55, 2.7, d.z - 0.9, 0, time * 1.5 + i, 0, 0.8)
        if (d.crafting && Math.random() < dt * 10) sparks.spawn(d.x + (Math.random() - 0.5) * 1.2, 1.6, d.z - 0.2, (Math.random() - 0.5), 1.5, (Math.random() - 0.5), 0.5, 0.18, 0.02, '#ffe9a0', devColor(d), 0.9, 4, 0.5)
        if (showLink && T) link(d.x, d.z, T.ix, T.iz, matColor(d), 0.6)
      } else if (S.mover) {
        const c = d.v
        v.dir = lerpAngle(v.dir, c.dir, Math.min(1, dt * 8))
        const flying = S.fly && c.state !== 'idle'
        const wantY = S.fly ? (c.state === 'idle' ? 0.05 : c.state === 'unload' || c.state === 'load' ? 2.4 : 5.2) : 0
        v.y += (wantY - v.y) * Math.min(1, dt * 3)
        const bob = S.fly ? (flying ? Math.sin(time * 5 + d.id) * 0.12 : 0) : c.state === 'idle' ? 0 : Math.abs(Math.sin(time * 14 + d.id)) * 0.04
        v.body.position.set(c.x, v.y + bob, c.z); v.body.rotation.y = v.dir
        if (S.fly) v.body.rotation.x = c.state === 'go' || c.state === 'back' || c.state === 'toSrc' || c.state === 'toDst' ? 0.18 : 0
        v.body.scale.setScalar((v.base || 1) * pop)
        if (v.stripe) v.stripe.material.color.set(d.to === AUTO ? '#ffd166' : matColor(d))
        const n = Math.min(12, d.buf.length)
        for (let i = 0; i < n; i++) { dropPoint(d, tmpP, i); dynPush(d.buf[i], tmpP.x, tmpP.y, tmpP.z, 0, i * 1.7, 0, 0.72) }
        const cs = Math.cos(c.dir); const sn = Math.sin(c.dir); const k = v.base || 1
        const cn = Math.min(S.fly ? 4 : d.kind === 'autoCarrier' ? 10 : 6, c.cargo.length)
        for (let i = 0; i < cn; i++) {
          const lx = ((i % 2) - 0.5) * 0.45 * k; const lz = S.fly ? 0 : ((Math.floor(i / 2) % 3) - 1) * 0.45 * k - 0.1
          dynPush(c.cargo[i], c.x + lx * cs + lz * sn, (S.fly ? v.y + 0.25 + Math.floor(i / 2) * 0.2 : 0.95 * k + Math.floor(i / 6) * 0.3) + bob, c.z - lx * sn + lz * cs, 0, i * 2.1 + c.dir, 0, S.fly ? 0.5 : 0.66)
        }
        if (showLink && d.to > 0) { const T = sim.byId.get(d.to); if (T) link(d.x, d.z, T.ix, T.iz, matColor(d)) }
        if (S.fly && c.job && (showLink || opts.links === 'all')) { const A = sim.byId.get(c.job.src); const T = sim.byId.get(c.job.dst); if (c.state === 'toSrc' && A) link(c.x, c.z, A.x, A.z, '#7ddc8a', 0.4); if (T && c.state !== 'idle') link(c.state === 'toSrc' && A ? A.x : c.x, c.state === 'toSrc' && A ? A.z : c.z, T.ix, T.iz, '#7ddc8a', 0.4) }
      } else if (isBelt(d)) {
        v.body.scale.set(1, pop, 1)
        if (d.moving) v.tex.offset.x -= dt * SPEC[d.kind].speed * sim.boost * (d.cursed ? 4 : 1) / 1.1
        v.funnel.visible = !d.from
        const ux = (d.x2 - d.x) / d.len; const uz = (d.z2 - d.z) / d.len
        for (let i = 0; i < d.items.length; i++) { const it = d.items[i]; dynPush(it.t, d.x + ux * it.d, 0.78, d.z + uz * it.d, 0.3, i * 1.3 + it.d, 0, 0.62) }
        for (let i = 0; i < d.buf.length; i++) dynPush(d.buf[i], d.x + 0.2, 0.95 + i * 0.2, d.z, 0, i * 1.7, 0, 0.6)
      } else if (S.mobile) {
        v.dir = lerpAngle(v.dir, d.dir, Math.min(1, dt * 8))
        if (d.st === 'suck') v.spin += dt * 5
        v.body.position.set(d.x, 0, d.z); v.body.rotation.y = v.dir + Math.sin(v.spin) * 0.5
        v.body.scale.setScalar((v.base || 1) * pop)
        if ((d.reason === 'noItems' || d.reason === 'noTarget' || d.reason === 'noAccept') && Math.random() < dt * 2) sparks.spawn(d.x, 0.9, d.z, 0, 1.2, 0, 0.6, 0.3, 0.05, '#e5484d', '#e5484d', 0.9, 0, 0)
        if (showLink) {
          const T = sim.byId.get(d.to === AUTO ? d.autoDst : d.to); const M = sim.mountains[d.m]
          if (T) link(d.x, d.z, T.ix, T.iz, matColor(d), 0.4)
          if (M && M.curR > 0) { const a = Math.atan2(d.z - M.z, d.x - M.x); link(M.x + Math.cos(a) * M.curR, M.z + Math.sin(a) * M.curR, d.x, d.z, matColor(d), 0.4) }
        }
      } else if (isCrane(d)) {
        const T = sim.byId.get(d.to)
        const yawM = d.dir
        const yawT = T ? Math.atan2(T.ix - d.x, T.iz - d.z) : yawM
        const a = d.aim * d.aim * (3 - 2 * d.aim)
        v.dir = lerpAngle(yawM, yawT, a)
        v.dip = d.st === 'grab' ? Math.sin(clamp01(1 - d.t / 0.45) * Math.PI) : 0
        v.body.rotation.y = v.dir; v.body.rotation.x = 0
        v.body.children[0].rotation.x = v.dip * 0.2
        v.body.scale.setScalar(pop * v.base)
        clawPoint(d, v, claw)
        for (let i = 0; i < d.hold.length; i++) dynPush(d.hold[i], claw.x + ((i % 3) - 1) * 0.3, claw.y - Math.floor(i / 3) * 0.28, claw.z + ((i % 2) - 0.5) * 0.3, i, i * 1.7, 0, 0.7)
        if (showLink) {
          if (T) link(d.x, d.z, T.ix, T.iz, matColor(d))
          const M = sim.mountains[d.m]
          if (M && M.curR > 0) { const b = Math.atan2(d.z - M.z, d.x - M.x); link(M.x + Math.cos(b) * M.curR, M.z + Math.sin(b) * M.curR, d.x, d.z, matColor(d)) }
        }
      } else if (isCannon(d)) {
        const T = sim.byId.get(d.to)
        if (T) d.dir = Math.atan2(T.ix - d.x, T.iz - d.z)
        v.dir = lerpAngle(v.dir, d.dir, Math.min(1, dt * 6))
        v.body.rotation.y = v.dir
        v.body.scale.set(v.base * pop * (1 + v.kick * 0.08), v.base * pop * (1 - v.kick * 0.1), v.base * pop * (1 - v.kick * 0.12))
        if (showLink && T) link(d.x, d.z, T.ix, T.iz, matColor(d), 0.7)
      } else if (isHopper(d)) {
        v.body.scale.setScalar(pop * v.base)
        const n = Math.min(12, d.buf.length)
        for (let i = 0; i < n; i++) { dropPoint(d, tmpP, i); dynPush(d.buf[i], tmpP.x, tmpP.y, tmpP.z, i, i * 1.7, 0, 0.66) }
        if (d.reason === 'clogged' && Math.random() < dt * 6) smoke.spawn(d.x + (Math.random() - 0.5), 2.6, d.z + (Math.random() - 0.5), 0, 1.2, 0, 1.4, 0.4, 1.2, '#2b2620', '#4a4036', 0.55, -0.2, 0.5)
      } else if (d.kind === 'extractor') {
        const H = sim.byId.get(d.src)
        const pump = d.reason === 'working' ? Math.sin(time * 9) * 0.05 : 0
        v.body.scale.set(pop * v.base, pop * v.base * (1 + pump), pop * v.base)
        for (let i = 0; i < Math.min(6, d.buf.length); i++) dynPush(d.buf[i], d.x + ((i % 3) - 1) * 0.4, 0.3 + Math.floor(i / 3) * 0.4, d.z + 1.2, 0, i * 1.3, 0, 0.62)
        if (H) link(H.x, H.z, d.x, d.z, MAT_COLORS[3], 0.32)   // the suction hose
      }
      if (v.zone) {
        const inside = P.nearNode === d.id
        v.zone.material.opacity = inside ? 0.95 : 0.45 + 0.12 * Math.sin(time * 2 + d.id)
        v.zone.rotation.z += dt * (inside ? 0.6 : 0.12)
        if (!d.proc) v.zone.material.color.set(matColor(d))
      }
      if (d.cursed) {
        if (!v.aura) {
          const ar = isBelt(d) ? 1.4 : Math.max(1.8, (SPEC[d.kind].r || 1.4) * 1.35)
          v.aura = auraRing(ar)
          v.aura.renderOrder = 6
          v.g.add(v.aura)
        }
        const ax = isBelt(d) ? (d.x + d.x2) / 2 : d.v ? d.v.x : d.x
        const az = isBelt(d) ? (d.z + d.z2) / 2 : d.v ? d.v.z : d.z
        v.aura.visible = true
        v.aura.position.set(ax, 0.065, az)
        v.aura.rotation.z += dt * 1.4
        v.aura.scale.setScalar(1 + 0.08 * Math.sin(time * 5 + d.id))
        if (Math.random() < dt * 7) {
          let sx = ax; let sz = az
          if (isBelt(d)) { const u = Math.random(); sx = d.x + (d.x2 - d.x) * u; sz = d.z + (d.z2 - d.z) * u }
          else { const a = Math.random() * 6.28; const rr = Math.random() * Math.max(0.9, (SPEC[d.kind].r || 1) * 0.9); sx += Math.cos(a) * rr; sz += Math.sin(a) * rr }
          sparks.spawn(sx, 0.4 + Math.random() * 0.8, sz, (Math.random() - 0.5) * 0.5, 1.8 + Math.random() * 1.2, (Math.random() - 0.5) * 0.5, 0.75 + Math.random() * 0.35, 0.28, 0.04, '#e0aaff', '#7b2cbf', 0.9, 0, 0)
        }
      } else if (v.aura) v.aura.visible = false
    }
    for (let i = linkN; i < linkPool.length; i++) linkPool[i].m.visible = false
    if (opts.preview) { const p = opts.preview; link(p.ax, p.az, p.bx, p.bz, p.ok ? '#6dffb0' : '#ff6b6b', 0.7) }
    const marks = opts.marks || []
    for (let i = 0; i < Math.max(marks.length, markPool.length); i++) { const m = mark(i); const k = marks[i]; m.visible = !!k; if (k) { m.position.set(k.x, 0.1, k.z); m.scale.setScalar(1 + 0.18 * Math.sin(time * 5 + i)) } }
    // selection ring and reach
    const sel = opts.selected
    if (sel && sim.byId.has(sel.id)) {
      const r = (SPEC[sel.kind].r || 1.2) + 0.6
      selRing.visible = !isBelt(sel)
      selRing.position.set(sel.x, 0.06, sel.z); selRing.scale.setScalar(r * (1 + 0.05 * Math.sin(time * 6))); selRing.rotation.z -= dt * 1.2
      reachRing.visible = isCrane(sel) || !!sel.mach || sel.kind === 'cannon'
      reachRingCurse.visible = false
      if (reachRing.visible) {
        const baseR = (SPEC[sel.kind].reach || SPEC[sel.kind].max) * (isCrane(sel) || sel.kind === 'cannon' ? (1 + (sim.research ? sim.research.lv * RESEARCH.rangeStep : 0)) : 1)
        const rangeUp = isCrane(sel) || sel.kind === 'cannon'
        const effR = rangeUp && sel.cursed ? baseR * PSI.infuseRangeMult : baseR
        reachRing.position.set(sel.x, 0.05, sel.z); reachRing.scale.setScalar(effR)
        reachRing.material.color.set(rangeUp && sel.cursed ? '#c77dff' : '#ffd166')
        if (rangeUp && !sel.cursed && sim.psi && sim.psi.infuse) {
          reachRingCurse.visible = true
          reachRingCurse.position.set(sel.x, 0.045, sel.z)
          reachRingCurse.scale.setScalar(baseR * PSI.infuseRangeMult)
        }
      }
    } else { selRing.visible = false; reachRing.visible = false; reachRingCurse.visible = false }
    // blasting charges
    charges.forEach((g, i) => {
      const b = sim.blasts[i]
      g.visible = !!b
      if (b) { g.position.set(b.x, 0, b.z); g.scale.setScalar(1 + 0.12 * Math.sin(time * (b.t > 1 ? 12 : 30))) }
    })

    // vacuum stream
    if (P.sucking && P.near >= 0) {
      const M = sim.mountains[P.near]
      if (Math.random() < dt * 40) {
        const a = Math.atan2(M.x - P.x, M.z - P.z) + (Math.random() - 0.5) * 0.9; const d = 1.2 + Math.random() * 1.6
        const sx = P.x + Math.sin(a) * d; const sz = P.z + Math.cos(a) * d
        smoke.spawn(sx, 0.3 + Math.random() * 0.8, sz, (P.x - sx) * 3, 0.6, (P.z - sz) * 3, 0.3, 0.22, 0.08, '#e8e0cf', '#e8e0cf', 0.55, 0, 0)
      }
    }

    // dynamic items: flyers, the hand-carried stack, debris
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i]
      f.t += dt / f.dur
      if (f.t >= 1) { flyers.splice(i, 1); continue }
      const to = f.target()
      const t = f.trail ? f.t : f.t * f.t * (3 - 2 * f.t)
      const x = f.fx + (to.x - f.fx) * t; const y = f.fy + (to.y - f.fy) * t + Math.sin(f.t * Math.PI) * f.h; const z = f.fz + (to.z - f.fz) * t
      dynPush(f.type, x, y, z, f.rot + f.t * 6, f.rot * 2 + f.t * 4, 0, f.trail || f.psi ? 0.9 : 1 - f.t * 0.35)
      if (f.trail && Math.random() < dt * 22) smoke.spawn(x, y, z, 0, 0.2, 0, 0.5, 0.3, 0.6, '#efe6d2', '#d8cdb8', 0.4, 0, 1)
      if (f.psi && Math.random() < dt * 32) sparks.spawn(x, y, z, 0, 0.3, 0, 0.35, 0.26, 0.04, '#e0aaff', '#7b2cbf', 0.9, 0, 0.5)
    }
    if (!sim.vacuum && !opts.cinematic) {
      const bx = P.x - Math.sin(player.yaw) * 0.32; const bz = P.z - Math.cos(player.yaw) * 0.32
      for (let i = 0; i < Math.min(8, sim.bag.length); i++) dynPush(sim.bag[i], bx, 1.0 + i * 0.24, bz, 0, i * 1.3 + player.yaw, 0.2 * Math.sin(i * 2.1), 0.62)
    }
    if (sim.loop >= 3 && sim.aiBot && sim.aiBot.active && !opts.cinematic) {
      const A = sim.aiBot
      const bx = A.x - Math.sin(aiYaw) * 0.32; const bz = A.z - Math.cos(aiYaw) * 0.32
      for (let i = 0; i < Math.min(8, A.cargo.length); i++) dynPush(A.cargo[i], bx, 1.0 + i * 0.24, bz, 0, i * 1.3 + aiYaw, 0.2 * Math.sin(i * 2.1), 0.62)
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i]
      d.life -= dt
      if (d.life <= 0) { debris.splice(i, 1); continue }
      d.vy -= 22 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt
      if (d.y < 0.15) { d.y = 0.15; d.vy = -d.vy * 0.35; d.vx *= 0.6; d.vz *= 0.6; d.wx *= 0.5; d.wy *= 0.5 }
      d.rx += d.wx * dt; d.ry += d.wy * dt
      dynPush(d.type, d.x, d.y, d.z, d.rx, d.ry, 0, d.s * Math.min(1, d.life))
    }
    for (const m of dyn) m.instanceMatrix.needsUpdate = true

    // treasure
    const mega = sim.mountains[sim.mountains.length - 1]
    const megaS = pileLaid[mega.i] ?? 1
    if (sim.treasure === 'courier' && sim.courier.active) {
      treasure.visible = glow.visible = true
      treasure.position.set(sim.courier.x, 2.5 + Math.sin(time * 4) * 0.12, sim.courier.z)
    } else if (sim.treasure === 'buried' && mega.unlocked && mega.treasureAlive && mega.removed >= mega.treasureRank) {
      treasure.visible = glow.visible = true
      treasure.position.set(mega.x, mega.h * megaS + 1.2 + Math.sin(time * 3) * 0.15, mega.z)
    } else treasure.visible = glow.visible = false
    glow.position.copy(treasure.position); glow.material.opacity = 0.55 + 0.25 * Math.sin(time * 5)
    beam.visible = sim.treasure === 'buried' && sim.phase === 'play' && mega.unlocked
    if (beam.visible) {
      beam.position.set(mega.x, mega.h * megaS * 0.6 + 35, mega.z); beam.material.opacity = 0.34 + 0.1 * Math.sin(time * 1.7); beam.rotation.y += dt * 0.2
      if (Math.random() < dt * 5) sparks.spawn(mega.x + (Math.random() - 0.5) * 3, mega.h * megaS + Math.random() * 6, mega.z + (Math.random() - 0.5) * 3, 0, 1.4, 0, 1.4, 0.6, 0.05, '#ffe9a0', '#ffd166', 0.9, 0, 0)
    }

    // button
    if (sim.phase !== 'play' && !button.visible) { button.visible = buttonRing.visible = true; button.userData.pop = 0; puff(BUTTON_POS.x, 0.5, BUTTON_POS.z, '#f4ead2', 16, 2) }
    if (button.visible) {
      button.userData.pop = Math.min(1, (button.userData.pop ?? 1) + dt * 2)
      button.scale.setScalar(easeOutBack(button.userData.pop) * (1 + 0.03 * Math.sin(time * 5)))
      buttonRing.rotation.z += dt * 0.5; buttonRing.material.opacity = 0.6 + 0.3 * Math.sin(time * 4)
    }

    // fires after the explosions
    for (let i = fires.length - 1; i >= 0; i--) {
      const f = fires[i]
      f.t += dt
      if (!opts.cinematic && f.t > 2.5) { fires.splice(i, 1); continue }
      if (Math.random() < dt * 26) {
        const a = Math.random() * 6.28; const u = Math.sqrt(Math.random()) * f.r * 0.8
        sparks.spawn(f.x + Math.cos(a) * u, 0.3, f.z + Math.sin(a) * u, 0, 2.5 + Math.random() * 3, 0, 0.7 + Math.random() * 0.6, 1.6 + f.r * 0.2, 0.3, '#ffd27a', '#ff4a14', 0.8, -1, 0.5)
      }
      if (Math.random() < dt * 9) {
        const a = Math.random() * 6.28; const u = Math.sqrt(Math.random()) * f.r * 0.6
        smoke.spawn(f.x + Math.cos(a) * u, 1.5, f.z + Math.sin(a) * u, 0.8, 3 + Math.random() * 2, -0.3, 4 + Math.random() * 2, 2 + f.r * 0.3, 6 + f.r * 0.6, '#3a2c2c', '#1e1a20', 0.6, -0.3, 0.25)
      }
    }
    for (const r of rings) {
      if (!r.m.visible) continue
      r.t += dt / r.dur
      if (r.t >= 1) { r.m.visible = false; continue }
      const e = 1 - Math.pow(1 - r.t, 3)
      r.m.scale.setScalar(0.3 + e * r.r); r.m.material.opacity = 1 - r.t
    }
    for (const b of promoBeams) {
      if (!b.m.visible) continue
      b.t += dt / b.dur
      if (b.t >= 1) { b.m.visible = false; continue }
      const pulse = 1 + 0.22 * Math.sin(b.t * 28)
      const fade = b.t < 0.15 ? b.t / 0.15 : 1 - (b.t - 0.15) / 0.85
      b.m.scale.set(b.r * pulse * (0.65 + 0.55 * fade), 1, b.r * pulse * (0.65 + 0.55 * fade))
      b.m.rotation.y += dt * 2.6
      b.m.material.opacity = fade * 0.82
    }
    for (let i = fireworks.length - 1; i >= 0; i--) {
      const fw = fireworks[i]
      fw.t -= dt
      if (fw.t > 0) continue
      fireworks.splice(i, 1)
      sparkle(fw.x, fw.y, fw.z, fw.color, 44, 8.5)
      sparkle(fw.x, fw.y, fw.z, '#ffffff', 18, 6.5)
      ring(fw.x, fw.z, 9.5, 0.85, fw.color)
      if (fw.audio) fw.audio.sfx('psiAi', 0.45, 0.08)
    }
    for (const f of flashes) { if (f.t > 0) { f.t -= dt; f.l.intensity *= Math.exp(-dt * 7); if (f.t <= 0) f.l.intensity = 0 } }
    smoke.update(dt); sparks.update(dt)

    // factory floor guide highlight (shown while explaining or placing floor-only machines)
    if (floorGuideGroup) {
      floorGuideGroup.visible = !!opts.floorGuide && !opts.cinematic
      if (floorGuideGroup.visible) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 5.2)
        floorGuideFillMat.opacity = 0.1 + pulse * 0.14
        floorGuideBarMat.opacity = 0.65 + pulse * 0.35
      }
    }

    // light and camera
    if (!opts.cinematic) todTarget = progressOf(sim)
    tod += (todTarget - tod) * Math.min(1, dt * 0.6)
    applyTod(tod)
    if (!cam.free) {
      const fx = cam.focus ? cam.focus.x : P.x; const fz = cam.focus ? cam.focus.z : P.z
      const z = cam.focus && cam.focusZoom ? cam.focusZoom : cam.zoom
      cam.look.set(fx, 1.0, fz)
      cam.pos.set(fx, 1 + 11.5 * z, fz + 14 * z)
    }
    const k = cam.first || cam.cut ? 1 : Math.min(1, dt * (cam.free ? (cam.rate || 2.2) : 5))
    cam.first = false; cam.cut = false
    cam.cur.lerp(cam.pos, k); cam.curLook.lerp(cam.look, k)
    cam.shake = Math.max(0, cam.shake - dt * 1.4)
    const sh = cam.shake * cam.shake * 0.5
    camera.position.set(cam.cur.x + (Math.random() - 0.5) * sh, cam.cur.y + (Math.random() - 0.5) * sh, cam.cur.z + (Math.random() - 0.5) * sh)
    camera.lookAt(cam.curLook)
    sun.target.position.copy(cam.curLook)
    sun.position.copy(cam.curLook).addScaledVector(sun.userData.dir, 90)
    sky.position.x = camera.position.x; sky.position.z = camera.position.z
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth; const h = canvas.clientHeight || window.innerHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.fov = w / h < 1 ? 52 : 38
    camera.updateProjectionMatrix()
    const s = (h * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360))
    smoke.mat.uniforms.uScale.value = s; sparks.mat.uniforms.uScale.value = s
  }
  const proj = V()
  /** World position -> CSS pixels. Returns null when behind the camera. */
  function toScreen(x, y, z) {
    proj.set(x, y, z).project(camera)
    if (proj.z > 1 || proj.z < -1) return null
    const w = canvas.clientWidth; const h = canvas.clientHeight
    return { x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h }
  }
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2()
  /** Screen position -> the point on the plane y = height under it (null when the ray misses the ground). */
  function groundAt(clientX, clientY, height = 0) {
    const r = canvas.getBoundingClientRect()
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const o = ray.ray.origin; const d = ray.ray.direction
    if (d.y > -0.02) return null
    const t = (height - o.y) / d.y
    return { x: o.x + d.x * t, z: o.z + d.z * t }
  }

  let quality = 0
  /** Called when frames are slow: 1 = lower resolution and smaller shadow map, 2 = no shadows. */
  function lowerQuality() {
    if (quality >= 2) return false
    quality++
    if (quality === 1) { renderer.setPixelRatio(1); sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null } } else { renderer.shadowMap.enabled = false; sun.castShadow = false; scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true }) }) }
    resize()
    return true
  }

  // ---- live 3D miniature demo stage (real game view inside guide popups)
  const dScene = new THREE.Scene()
  dScene.environment = scene.environment
  dScene.environmentIntensity = 0.58
  dScene.background = new THREE.Color('#bdd6e6')
  dScene.fog = new THREE.Fog('#c9d9e6', 52, 160)
  const dCam = new THREE.PerspectiveCamera(36, 1.8, 0.5, 300)
  const dSun = new THREE.DirectionalLight('#fff3dc', 2.55)
  dSun.position.set(-28, 46, 26)
  dScene.add(dSun, new THREE.HemisphereLight('#cfe2ff', '#8d8f82', 0.95))
  const dGround = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), ground.material)
  dGround.rotation.x = -Math.PI / 2
  dScene.add(dGround)
  const dFloor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR.x1 - FLOOR.x0, FLOOR.z1 - FLOOR.z0), new THREE.MeshStandardMaterial({ map: floorTexture(FLOOR.x1 - FLOOR.x0), roughness: 0.9, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  dFloor.rotation.x = -Math.PI / 2
  dFloor.position.set((FLOOR.x0 + FLOOR.x1) / 2, 0.012, (FLOOR.z0 + FLOOR.z1) / 2)
  dScene.add(dFloor)
  const dSmoke = makeParticles(360, false)
  const dSparks = makeParticles(420, true)
  dScene.add(dSmoke.points, dSparks.points)
  const D_CAP = 320
  const dDyn = geos.map((g, t) => {
    const m = new THREE.InstancedMesh(g, itemMats[t], D_CAP)
    for (let i = 0; i < D_CAP; i++) m.setColorAt(i, new THREE.Color(0.86, 0.85, 0.82))
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false
    dScene.add(m)
    return m
  })
  function dDynPush(type, x, y, z, rx, ry, rz, s) {
    if (type === TREASURE || type < 0 || type >= dDyn.length) return
    const m = dDyn[type]
    if (m.count >= D_CAP) return
    tmpE.set(rx, ry, rz); tmpQ.setFromEuler(tmpE); tmpS.set(s, s, s); tmpP.set(x, y, z)
    tmpM.compose(tmpP, tmpQ, tmpS)
    m.setMatrixAt(m.count++, tmpM)
  }
  const dCharge = models.charge.pivot.clone(true); dCharge.visible = false; dScene.add(dCharge)
  const dDealerNpcs = [0, 1, 2].map((m) => {
    const npc = SkeletonUtils.clone(models['dealer' + m].pivot)
    npc.position.set(DEALERS[m].hx, 0, DEALERS[m].hz); npc.visible = false; dScene.add(npc)
    const mx = new THREE.AnimationMixer(npc)
    const cl = models['dealer' + m].animations.find((c) => c.name.toLowerCase().includes('idle'))
    if (cl) mx.clipAction(cl).play()
    return { npc, mx }
  })
  const dMysticGroup = new THREE.Group()
  const dMysticStall = mysticStall.clone(true); dMysticGroup.add(dMysticStall)
  const dMysticRing = auraRing(2.8); dMysticRing.position.set(MYSTIC_POS.hx, 0.04, MYSTIC_POS.hz); dMysticGroup.add(dMysticRing)
  const dMysticNpc = SkeletonUtils.clone(mysticNpc); dMysticGroup.add(dMysticNpc)
  dMysticGroup.visible = false; dScene.add(dMysticGroup)
  const dMysticMixer = new THREE.AnimationMixer(dMysticNpc)
  { const cl = models.dealer0.animations.find((c) => c.name.toLowerCase().includes('idle')); if (cl) dMysticMixer.clipAction(cl).play() }
  const dAiStallGroup = aiStallGroup.clone(true); dAiStallGroup.visible = false; dScene.add(dAiStallGroup)
  const dAiNpc = SkeletonUtils.clone(aiNpc); dAiNpc.visible = false; dScene.add(dAiNpc)
  const dAiMixer = new THREE.AnimationMixer(dAiNpc)
  const dAiActs = {}
  {
    const find = (...words) => models.player.animations.find((c) => words.some((w) => c.name.toLowerCase().includes(w)))
    for (const [k, cl] of Object.entries({ idle: find('idle'), run: find('run') || find('walk') })) if (cl) dAiActs[k] = dAiMixer.clipAction(cl)
    if (dAiActs.idle) dAiActs.idle.play()
  }
  let dAiCur = dAiActs.idle

  const dViews = new Map()
  const dWorkers = new Map()
  const dTanks = new Map()
  const dPiles = []   // { i, M, row, map, core, laid }
  const dFlyers = []
  const dDebris = []
  const dMadePops = []   // { x, y, z, text, col, t }
  let dTime = 0
  const dSize = new THREE.Vector2()
  const dProj = V()

  function clearDemo() {
    for (const [, v] of dViews) { dScene.remove(v.g); if (v.tex) v.tex.dispose() }
    dViews.clear()
    for (const [, wv] of dWorkers) { dScene.remove(wv.pivot); if (wv.bar) { dScene.remove(wv.bar.g); wv.bar.fill.material.dispose() } }
    dWorkers.clear()
    for (const [, tv] of dTanks) dScene.remove(tv.g)
    dTanks.clear()
    for (const p of dPiles) {
      for (const m of p.row) { dScene.remove(m); m.dispose() }
      dScene.remove(p.core); p.core.geometry.dispose(); p.core.material.map.dispose(); p.core.material.dispose()
    }
    dPiles.length = 0
    dFlyers.length = 0
    dDebris.length = 0
    dMadePops.length = 0
    dCharge.visible = false
    for (const o of dDealerNpcs) o.npc.visible = false
    dMysticGroup.visible = false
    dAiStallGroup.visible = false
    dAiNpc.visible = false
  }

  function layoutDemoPile(p) {
    const M = p.M
    const s = M.remaining > 0 ? M.curR / M.r : 0
    p.laid = s
    const R = M.r * s; const H = M.h * s
    for (let j = 0; j < M.vn; j++) {
      if (!M.alive[j]) { p.row[M.types[j]].setMatrixAt(p.map[j], ZERO); continue }
      tmpE.set(M.rot[j * 3], M.rot[j * 3 + 1], M.rot[j * 3 + 2]); tmpQ.setFromEuler(tmpE)
      tmpS.setScalar(M.scale[j]); tmpP.set(M.x + M.upos[j * 3] * R, M.upos[j * 3 + 1] * H + M.lift[j], M.z + M.upos[j * 3 + 2] * R)
      tmpM.compose(tmpP, tmpQ, tmpS)
      p.row[M.types[j]].setMatrixAt(p.map[j], tmpM)
    }
    for (const m of p.row) { m.instanceMatrix.needsUpdate = true; m.visible = M.remaining > 0 }
    p.core.scale.set(Math.max(0.01, R * 0.97), Math.max(0.1, H * 0.93), Math.max(0.01, R * 0.97))
    p.core.visible = M.remaining > 0
  }

  function attachDemo(demo) {
    clearDemo()
    const dsim = demo.sim
    if (demo.showMountains) {
      for (const M of dsim.mountains) {
        if (!M.unlocked) continue
        const counts = new Array(JUNK_TYPES).fill(0)
        for (let j = 0; j < M.vn; j++) counts[M.types[j]]++
        const row = counts.map((n, t) => {
          const m = new THREE.InstancedMesh(geos[t], itemMats[t], Math.max(1, n))
          m.frustumCulled = false
          dScene.add(m)
          return m
        })
        const cur = new Array(JUNK_TYPES).fill(0)
        const map = new Int32Array(M.vn)
        for (let j = 0; j < M.vn; j++) {
          const t = M.types[j]; const idx = cur[t]++
          map[j] = idx
          row[t].setMatrixAt(idx, ZERO)
          const sh = shadeOf(j)
          row[t].setColorAt(idx, tA.setRGB(sh, sh * 0.985, sh * 0.95))
        }
        for (const m of row) if (m.instanceColor) m.instanceColor.needsUpdate = true
        const tex = moundTex.clone(); tex.needsUpdate = true; tex.repeat.set(M.r / 3.4, M.r / 3.4)
        const core = new THREE.Mesh(moundGeometry(M), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.15, color: '#6a655e' }))
        core.position.set(M.x, 0, M.z)
        dScene.add(core)
        const p = { i: M.i, M, row, map, core, laid: -1 }
        layoutDemoPile(p)
        dPiles.push(p)
      }
    }
    dDealerNpcs.forEach((o, m) => { o.npc.visible = !!(demo.showAllDealers || (demo.showDealers && m === 1)) })
    dMysticGroup.visible = !!demo.showMystic
    dAiStallGroup.visible = !!demo.showAiStall
    dAiNpc.visible = !!demo.showAiBot
    for (const d of dsim.devs) {
      if (d.kind === 'dealer' && !(demo.showAllDealers || (demo.showDealers && d.mat === 1))) continue
      const v = makeView(d, dScene, true)
      v.pop = 1
      dViews.set(d.id, v)
    }
    demo.dirtyAttach = false
  }

  function dPuff(x, y, z, color = '#d8cdb8', n = 5, spread = 1) {
    for (let i = 0; i < n; i++) dSmoke.spawn(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 2 * spread, Math.random() * 1.5 + 0.4, (Math.random() - 0.5) * 2 * spread, 0.5 + Math.random() * 0.4, 0.25, 0.7, color, color, 0.5, 0, 2.5)
  }
  function dSparkle(x, y, z, color = '#ffd166', n = 8, speed = 3) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28; const u = Math.random()
      dSparks.spawn(x, y, z, Math.cos(a) * speed * u, 1.5 + Math.random() * speed, Math.sin(a) * speed * u, 0.45 + Math.random() * 0.3, 0.22, 0.02, color, color, 0.9, 7, 1)
    }
  }

  function renderDemo(targetCanvas, demo, labelFn, dt) {
    if (!targetCanvas || !demo) return
    const cw = targetCanvas.clientWidth; const ch = targetCanvas.clientHeight
    if (cw < 10 || ch < 10) return
    if (demo.dirtyAttach) attachDemo(demo)
    const dsim = demo.sim
    dTime += dt
    for (const m of dDyn) m.count = 0

    // Handle demo sim events for flyers & particles
    for (const e of dsim.events) {
      if (e.type === 'pick') {
        const p = dPiles.find((q) => q.i === e.m)
        if (p) {
          const s = p.laid > 0 ? p.laid : 1
          const M = p.M
          if (e.idx >= 0) {
            from.set(M.x + M.upos[e.idx * 3] * M.r * s, M.upos[e.idx * 3 + 1] * M.h * s + M.lift[e.idx], M.z + M.upos[e.idx * 3 + 2] * M.r * s)
            if (e.gone !== false) { p.row[M.types[e.idx]].setMatrixAt(p.map[e.idx], ZERO); p.row[M.types[e.idx]].instanceMatrix.needsUpdate = true }
          } else from.set(M.x, M.h * s + 0.5, M.z)
          if (e.crane) {
            const v = dViews.get(e.by.id)
            if (v && dFlyers.length < 120) dFlyers.push({ type: e.item, fx: from.x, fy: from.y, fz: from.z, target: () => clawPoint(e.by, v, tmpP), t: 0, dur: 0.4, h: 1.2, rot: Math.random() * 6 })
          } else if (dFlyers.length < 120) {
            dFlyers.push({ type: e.item, fx: from.x, fy: from.y, fz: from.z, target: () => tmpP.set(e.by.x, 0.5, e.by.z), t: 0, dur: 0.3, h: 0.7, rot: Math.random() * 6 })
          }
        }
      } else if (e.type === 'give') {
        const T = e.node
        if (dFlyers.length < 120) dFlyers.push({ type: e.item, fx: e.fx, fy: e.fy, fz: e.fz, target: () => dropPoint(T, tmpP, 0), t: 0, dur: 0.3, h: 1.2, rot: Math.random() * 6 })
      } else if (e.type === 'shot') {
        const d = e.from; const T = e.node; const v = dViews.get(d.id)
        if (v) v.kick = 1
        const mx = d.x + Math.sin(d.dir) * 1.3; const mz = d.z + Math.cos(d.dir) * 1.3
        const dist = Math.hypot(T.ix - d.x, T.iz - d.z)
        if (dFlyers.length < 140) dFlyers.push({ type: e.item, fx: mx, fy: 2.5, fz: mz, target: () => dropPoint(T, tmpP, 0), t: 0, dur: e.dur, h: 5 + dist * 0.22 + (e.n || 0) * 0.7, rot: Math.random() * 6, trail: !e.n })
        if (!e.n) { dPuff(mx, 2.6, mz, '#efe6d2', 6, 1.6); dSparkle(mx, 2.6, mz, '#ffd166', 5, 2.2) }
      } else if (e.type === 'extract') {
        const H = e.from
        if (dFlyers.length < 120) dFlyers.push({ type: e.item, fx: H.x, fy: 2.4, fz: H.z, target: () => tmpP.set(e.node.x, 1.4, e.node.z), t: 0, dur: 0.35, h: 1.2, rot: Math.random() * 6 })
      } else if (e.type === 'processed') {
        const pv = dViews.get(e.node.id)
        if (pv) pv.kick = 0.3
        if (e.node.kind !== 'dealer') {
          dPuff(e.node.x, 2.2, e.node.z, '#b9b2a6', 2)
          for (let m = 0; m < NM; m++) if (e.y[m]) dSparkle(e.node.x, 1.7, e.node.z + 0.7, MAT_COLORS[m], 3, 2.2)
          if (e.good >= 4) dSparkle(e.node.x, 2.0, e.node.z + 0.7, '#ffd166', 7, 2.8)
        }
      } else if (e.type === 'crafted') {
        dSparkle(e.node.x, 2.4, e.node.z, devColor(e.node), 8, 2.5)
        dPuff(e.node.x, 2.2, e.node.z, '#efe6d2', 3, 1)
      } else if (e.type === 'disposed') {
        dPuff(e.node.x, 2.6, e.node.z, '#4a3c34', 4, 0.8)
      } else if (e.type === 'blast') {
        const p = dPiles.find((q) => q.i === e.m)
        if (p) {
          const M = p.M; const s = p.laid > 0 ? p.laid : 1
          e.idxs.forEach((j, k) => {
            if (k % 3 === 0 && dDebris.length < 120) {
              const fx = M.x + M.upos[j * 3] * M.r * s; const fy = M.upos[j * 3 + 1] * M.h * s + M.lift[j]; const fz = M.z + M.upos[j * 3 + 2] * M.r * s
              const px = fx - M.x; const pz = fz - M.z; const dl = Math.hypot(px, pz) || 0.1; const sp = 6 + Math.random() * 9
              dDebris.push({ type: M.types[j], x: fx, y: fy, z: fz, vx: (px / dl) * sp, vy: 8 + Math.random() * 11, vz: (pz / dl) * sp, rx: Math.random() * 6, ry: Math.random() * 6, life: 3, s: M.scale[j] * 0.8 })
            }
            p.row[M.types[j]].setMatrixAt(p.map[j], ZERO)
          })
          for (const m of p.row) m.instanceMatrix.needsUpdate = true
        }
        dSparkle(e.x, 2.2, e.z, '#ff8a30', 36, 9)
        dPuff(e.x, 1.5, e.z, '#5a4038', 22, 3.5)
      } else if (e.type === 'workerDrop') {
        if (dFlyers.length < 120) dFlyers.push({ type: e.item, fx: e.fx, fy: 1.1, fz: e.fz, target: () => dropPoint(e.node, tmpP, 0), t: 0, dur: 0.28, h: 1.1, rot: Math.random() * 6 })
      } else if (e.type === 'workerPromote') {
        const wv = e.w && dWorkers.get(e.w.id)
        if (wv) wv.promoT = 2.0
        dSparkle(e.x, 1.7, e.z, '#ffd166', 36, 6.5)
        dSparkle(e.x, 1.7, e.z, '#ff85d0', 22, 5.5)
        dMadePops.push({ x: e.x, y: 2.9, z: e.z, text: `✨ Lv${e.lv} UP!`, col: '#ffd166', t: 0 })
      } else if (e.type === 'workerRobo') {
        dSparkle(e.x, 1.6, e.z, '#42d4f4', 36, 6)
        dMadePops.push({ x: e.x, y: 2.9, z: e.z, text: '🤖 永続化!', col: '#7ceeff', t: 0 })
      } else if (e.type === 'aiGen') {
        const col = e.rare === 'bp' ? '#ff85d0' : e.rare === 'core' ? '#ffd166' : e.rare === 'medal' ? '#42d4f4' : '#c77dff'
        dSparkle(e.x, 2.0, e.z, col, e.rare ? 12 : 4, e.rare ? 3.5 : 1.8)
        if (e.made && e.made.length && dMadePops.length < 24) {
          const ico = { mats: '🧱', omoi: '✦', good4: '⚙', good5: '▦', good6: '🔥', good7: '◆', ai: '♥', bp: '📜', medal: '🏅' }
          const txt = e.made.map((m) => `${ico[m.k] || '★'}+${m.n}`).join(' ')
          dMadePops.push({ x: e.x, y: 2.8, z: e.z, text: txt, col, t: 0 })
        }
      } else if (e.type === 'tankBlast') {
        const p = dPiles.find((q) => q.i === e.m)
        if (p) {
          e.idxs.forEach((j) => p.row[p.M.types[j]].setMatrixAt(p.map[j], ZERO))
          for (const m of p.row) m.instanceMatrix.needsUpdate = true
        }
        dSparkle(e.x, 2.0, e.z, '#ff6a1e', 24, 7)
        dPuff(e.x, 1.4, e.z, '#5a4038', 12, 2.5)
      }
    }
    dsim.events.length = 0

    // Sync new dynamically-built devices in demo (e.g. shopkeeper auto-build in allyHaul_2)
    for (const [id, v] of dViews) if (!dsim.byId.has(id)) { dScene.remove(v.g); if (v.tex) v.tex.dispose(); dViews.delete(id) }
    for (const d of dsim.devs) {
      if (d.kind === 'dealer' || dViews.has(d.id)) continue
      const v = makeView(d, dScene, true); v.pop = 1; dViews.set(d.id, v)
    }

    for (const p of dPiles) {
      const s = p.M.remaining > 0 ? p.M.curR / p.M.r : 0
      if (Math.abs(s - p.laid) > 0.02) layoutDemoPile(p)
    }

    for (const o of dDealerNpcs) if (o.npc.visible) o.mx.update(dt)
    if (dMysticGroup.visible) { dMysticMixer.update(dt); dMysticRing.rotation.z += dt * 1.1 }
    if (dAiNpc.visible && dsim.aiBot) {
      const A = dsim.aiBot
      dAiNpc.position.set(A.x, 0, A.z); dAiNpc.rotation.y = A.dir || 0
      const next = (A.moving ? dAiActs.run : dAiActs.idle) || dAiActs.idle
      if (next && next !== dAiCur) { next.reset().play(); if (dAiCur) dAiCur.crossFadeTo(next, 0.14, false); dAiCur = next }
      dAiMixer.update(dt)
      for (let i = 0; i < Math.min(6, A.cargo.length); i++) dDynPush(A.cargo[i], A.x - Math.sin(A.dir) * 0.3, 1.0 + i * 0.24, A.z - Math.cos(A.dir) * 0.3, 0, i * 1.3, 0, 0.6)
    }
    // Demo workers + shift gauges
    if (dsim.workers) {
      const aliveW = new Set(dsim.workers.map((w) => w.id))
      for (const [id, wv] of dWorkers) if (!aliveW.has(id)) { dScene.remove(wv.pivot); if (wv.bar) { dScene.remove(wv.bar.g); wv.bar.fill.material.dispose() } dWorkers.delete(id) }
      for (const w of dsim.workers) {
        let wv = dWorkers.get(w.id)
        if (!wv) { wv = makeWorkerView(w, dScene); dWorkers.set(w.id, wv) }
        let hopY = 0; let promoSc = 1
        if (wv.promoT > 0) {
          wv.promoT = Math.max(0, wv.promoT - dt)
          hopY = Math.abs(Math.sin(wv.promoT * 9)) * Math.min(1.2, wv.promoT * 0.8)
          promoSc = 1 + Math.min(0.35, wv.promoT * 0.22)
        }
        wv.pivot.position.set(w.x, hopY, w.z)
        wv.yaw = lerpAngle(wv.yaw, w.dir || 0, Math.min(1, dt * 12))
        wv.pivot.rotation.y = wv.yaw
        wv.pivot.scale.setScalar((0.84 + Math.min(9, w.lv - 1) * 0.025) * promoSc)
        wv.play(w.moving ? 'run' : 'idle', w.moving ? Math.min(2.4, 1.3 + (w.lv - 1) * 0.12) : 1)
        wv.ringM.rotation.z += dt * (w.robo ? 3.2 : w.lv >= 6 ? 2.2 : 1.0)
        wv.ringM.material.color.set(w.robo ? '#42d4f4' : w.lv >= 6 ? '#d68cff' : w.shop < 3 ? MAT_COLORS[w.shop] : w.shop === 4 ? '#42d4f4' : '#7ceeff')
        wv.orb.visible = w.shop >= 3 || !!w.robo
        wv.orb.position.y = 2.05 + Math.sin(dTime * 4.5 + w.id) * 0.12
        const timed = !w.robo && Number.isFinite(w.life)
        wv.bar.g.visible = timed
        if (timed) {
          const fr = Math.max(0, Math.min(1, w.life / (w.maxLife || 45)))
          wv.bar.g.position.set(w.x, hopY + 2.55, w.z); wv.bar.g.quaternion.copy(dCam.quaternion)
          wv.bar.fill.scale.x = Math.max(0.001, fr); wv.bar.fill.position.x = -(1 - fr) * 0.58
          wv.bar.fill.material.color.set(fr > 0.5 ? WBAR_COL.ok : fr > 0.25 ? WBAR_COL.mid : WBAR_COL.low)
        }
        if (w.cargo && w.cargo.length) {
          for (let i = 0; i < Math.min(5, w.cargo.length); i++) dDynPush(w.cargo[i], w.x + Math.sin(w.dir) * 0.45, 0.95 + i * 0.24, w.z + Math.cos(w.dir) * 0.45, 0, i * 1.4, 0, 0.56)
        }
        wv.mixer.update(dt)
      }
    }
    if (dsim.tanks) {
      for (const tk of dsim.tanks) {
        let tv = dTanks.get(tk.id)
        if (!tv) { tv = makeTankView(tk, dScene); dTanks.set(tk.id, tv) }
        tv.g.position.set(tk.x, 0, tk.z)
        tv.yaw = lerpAngle(tv.yaw, tk.dir || 0, Math.min(1, dt * 6)); tv.hull.rotation.y = tv.yaw
        tv.tyaw = lerpAngle(tv.tyaw, tk.turret || 0, Math.min(1, dt * 8)); tv.turret.rotation.y = tv.tyaw
        tv.core.rotation.y += dt * 3.5; tv.ringM.rotation.z -= dt * 1.4
      }
    }
    const b0 = dsim.blasts[0]
    dCharge.visible = !!b0
    if (b0) { dCharge.position.set(b0.x, 0, b0.z); dCharge.scale.setScalar(1 + 0.12 * Math.sin(dTime * (b0.t > 1 ? 12 : 30))) }

    for (const d of dsim.devs) {
      const v = dViews.get(d.id)
      if (!v) continue
      v.kick = Math.max(0, v.kick - dt * 3)
      const S = SPEC[d.kind]
      if (d.proc) {
        const j = d.kind === 'dealer' ? 0 : v.kick * 0.1
        const b0s = v.base || 1
        v.body.scale.set(b0s * (1 + j * Math.sin(dTime * 60)), b0s * (1 - j * Math.sin(dTime * 60)), b0s * (1 + j * Math.sin(dTime * 60)))
        if (d.dispose && d.buf.length && Math.random() < dt * 8) dSmoke.spawn(d.x + 0.3, 2.8, d.z - 0.2, (Math.random() - 0.5) * 0.4, 1.4, (Math.random() - 0.5) * 0.4, 1.6, 0.5, 1.5, '#3a2c2c', '#6a5a52', 0.55, -0.2, 0.4)
        if (d.kind === 'furnace' && d.buf.length && Math.random() < dt * 14) dSmoke.spawn(d.x + 0.9, 4.4, d.z - 0.3, (Math.random() - 0.5) * 0.4, 1.6, (Math.random() - 0.5) * 0.4, 1.8, 0.5, 1.5, '#6a625c', '#9a928a', 0.45, -0.2, 0.4)
        for (let i = 0; i < Math.min(8, d.buf.length); i++) { dropPoint(d, tmpP, i); dDynPush(d.buf[i], tmpP.x, tmpP.y, tmpP.z, 0, i * 1.9, 0, 0.7) }
      } else if (d.mach) {
        const sh = d.crafting ? 0.03 * Math.sin(dTime * 26) : 0
        v.body.scale.set(1 + sh, 1 - sh, 1 + sh)
        for (let i = 0; i < Math.min(8, d.buf.length); i++) { dropPoint(d, tmpP, i); dDynPush(d.buf[i], tmpP.x, tmpP.y, tmpP.z, 0, i * 1.9, 0, 0.7) }
        for (let i = 0; i < Math.min(4, d.obuf.length); i++) dDynPush(d.obuf[i], d.x + (i - 1.5) * 0.55, 2.7, d.z - 0.9, 0, dTime * 1.5 + i, 0, 0.8)
        if (d.crafting && Math.random() < dt * 10) dSparks.spawn(d.x + (Math.random() - 0.5) * 1.2, 1.6, d.z - 0.2, (Math.random() - 0.5), 1.5, (Math.random() - 0.5), 0.5, 0.18, 0.02, '#ffe9a0', devColor(d), 0.9, 4, 0.5)
      } else if (S.mover) {
        const c = d.v
        v.dir = lerpAngle(v.dir, c.dir, Math.min(1, dt * 8))
        const flying = S.fly && c.state !== 'idle'
        const wantY = S.fly ? (c.state === 'idle' ? 0.05 : c.state === 'unload' || c.state === 'load' ? 2.4 : 4.8) : 0
        v.y += (wantY - v.y) * Math.min(1, dt * 4)
        const bob = S.fly ? (flying ? Math.sin(dTime * 5 + d.id) * 0.12 : 0) : c.state === 'idle' ? 0 : Math.abs(Math.sin(dTime * 14 + d.id)) * 0.04
        v.body.position.set(c.x, v.y + bob, c.z); v.body.rotation.y = v.dir
        if (S.fly) v.body.rotation.x = c.state === 'toSrc' || c.state === 'toDst' || c.state === 'back' ? 0.18 : 0
        v.body.scale.setScalar(v.base || 1)
        if (v.stripe) v.stripe.material.color.set(d.to === AUTO ? '#ffd166' : matColor(d))
        for (let i = 0; i < Math.min(12, d.buf.length); i++) { dropPoint(d, tmpP, i); dDynPush(d.buf[i], tmpP.x, tmpP.y, tmpP.z, 0, i * 1.7, 0, 0.72) }
        const cs = Math.cos(c.dir); const sn = Math.sin(c.dir); const k = v.base || 1
        const cn = Math.min(S.fly ? 4 : d.kind === 'autoCarrier' ? 10 : 6, c.cargo.length)
        for (let i = 0; i < cn; i++) {
          const lx = ((i % 2) - 0.5) * 0.45 * k; const lz = S.fly ? 0 : ((Math.floor(i / 2) % 3) - 1) * 0.45 * k - 0.1
          dDynPush(c.cargo[i], c.x + lx * cs + lz * sn, (S.fly ? v.y + 0.25 + Math.floor(i / 2) * 0.2 : 0.95 * k + Math.floor(i / 6) * 0.3) + bob, c.z - lx * sn + lz * cs, 0, i * 2.1 + c.dir, 0, S.fly ? 0.5 : 0.66)
        }
      } else if (isBelt(d)) {
        if (d.moving) v.tex.offset.x -= dt * SPEC[d.kind].speed * dsim.boost / 1.1
        v.funnel.visible = !d.from
        const ux = (d.x2 - d.x) / d.len; const uz = (d.z2 - d.z) / d.len
        for (let i = 0; i < d.items.length; i++) { const it = d.items[i]; dDynPush(it.t, d.x + ux * it.d, 0.78, d.z + uz * it.d, 0.3, i * 1.3 + it.d, 0, 0.62) }
        for (let i = 0; i < d.buf.length; i++) dDynPush(d.buf[i], d.x + 0.2, 0.95 + i * 0.2, d.z, 0, i * 1.7, 0, 0.6)
      } else if (S.mobile) {
        v.dir = lerpAngle(v.dir, d.dir, Math.min(1, dt * 8))
        if (d.st === 'suck') v.spin += dt * 5
        v.body.position.set(d.x, 0, d.z); v.body.rotation.y = v.dir + Math.sin(v.spin) * 0.5
        v.body.scale.setScalar(v.base || 1)
      } else if (isCrane(d)) {
        const T = dsim.byId.get(d.to)
        const yawM = d.dir; const yawT = T ? Math.atan2(T.ix - d.x, T.iz - d.z) : yawM
        const a = d.aim * d.aim * (3 - 2 * d.aim)
        v.dir = lerpAngle(yawM, yawT, a)
        v.dip = d.st === 'grab' ? Math.sin(clamp01(1 - d.t / 0.45) * Math.PI) : 0
        v.body.rotation.y = v.dir; v.body.children[0].rotation.x = v.dip * 0.2
        v.body.scale.setScalar(v.base)
        clawPoint(d, v, claw)
        for (let i = 0; i < d.hold.length; i++) dDynPush(d.hold[i], claw.x + ((i % 3) - 1) * 0.3, claw.y - Math.floor(i / 3) * 0.28, claw.z + ((i % 2) - 0.5) * 0.3, i, i * 1.7, 0, 0.7)
      } else if (isCannon(d)) {
        const T = dsim.byId.get(d.to)
        if (T) d.dir = Math.atan2(T.ix - d.x, T.iz - d.z)
        v.dir = lerpAngle(v.dir, d.dir, Math.min(1, dt * 6))
        v.body.rotation.y = v.dir
        v.body.scale.set(v.base * (1 + v.kick * 0.08), v.base * (1 - v.kick * 0.1), v.base * (1 - v.kick * 0.12))
      } else if (isHopper(d)) {
        v.body.scale.setScalar(v.base)
        for (let i = 0; i < Math.min(12, d.buf.length); i++) { dropPoint(d, tmpP, i); dDynPush(d.buf[i], tmpP.x, tmpP.y, tmpP.z, i, i * 1.7, 0, 0.66) }
        if (d.reason === 'clogged' && Math.random() < dt * 7) dSmoke.spawn(d.x + (Math.random() - 0.5), 2.6, d.z + (Math.random() - 0.5), 0, 1.3, 0, 1.4, 0.45, 1.3, '#2b2620', '#4a4036', 0.65, -0.2, 0.5)
      } else if (d.kind === 'extractor') {
        const pump = d.reason === 'working' ? Math.sin(dTime * 9) * 0.05 : 0
        v.body.scale.set(v.base, v.base * (1 + pump), v.base)
        for (let i = 0; i < Math.min(6, d.buf.length); i++) dDynPush(d.buf[i], d.x + ((i % 3) - 1) * 0.4, 0.3 + Math.floor(i / 3) * 0.4, d.z + 1.2, 0, i * 1.3, 0, 0.62)
      }
      if (v.zone) {
        v.zone.rotation.z += dt * 0.25
        if (!d.proc) v.zone.material.color.set(matColor(d))
      }
      if (d.cursed) {
        if (!v.aura) {
          const ar = isBelt(d) ? 1.4 : Math.max(1.8, (SPEC[d.kind].r || 1.4) * 1.35)
          v.aura = auraRing(ar); v.aura.renderOrder = 6; v.g.add(v.aura)
        }
        const ax = isBelt(d) ? (d.x + d.x2) / 2 : d.v ? d.v.x : d.x
        const az = isBelt(d) ? (d.z + d.z2) / 2 : d.v ? d.v.z : d.z
        v.aura.visible = true; v.aura.position.set(ax, 0.065, az); v.aura.rotation.z += dt * 1.6
        v.aura.scale.setScalar(1 + 0.08 * Math.sin(dTime * 5 + d.id))
        if (Math.random() < dt * 9) dSparks.spawn(ax + (Math.random() - 0.5) * 1.8, 0.5 + Math.random() * 0.8, az + (Math.random() - 0.5) * 1.8, 0, 2.0 + Math.random(), 0, 0.7, 0.28, 0.04, '#e0aaff', '#7b2cbf', 0.9, 0, 0)
      } else if (v.aura) v.aura.visible = false
    }

    for (let i = dFlyers.length - 1; i >= 0; i--) {
      const f = dFlyers[i]
      f.t += dt / f.dur
      if (f.t >= 1) { dFlyers.splice(i, 1); continue }
      const to = f.target()
      const tt = f.trail ? f.t : f.t * f.t * (3 - 2 * f.t)
      const x = f.fx + (to.x - f.fx) * tt; const y = f.fy + (to.y - f.fy) * tt + Math.sin(f.t * Math.PI) * f.h; const z = f.fz + (to.z - f.fz) * tt
      dDynPush(f.type, x, y, z, f.rot + f.t * 6, f.rot * 2 + f.t * 4, 0, f.trail ? 0.9 : 1 - f.t * 0.35)
      if (f.trail && Math.random() < dt * 22) dSmoke.spawn(x, y, z, 0, 0.2, 0, 0.5, 0.3, 0.6, '#efe6d2', '#d8cdb8', 0.4, 0, 1)
    }
    for (let i = dDebris.length - 1; i >= 0; i--) {
      const b = dDebris[i]
      b.life -= dt
      if (b.life <= 0) { dDebris.splice(i, 1); continue }
      b.vy -= 22 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      if (b.y < 0.15) { b.y = 0.15; b.vy = -b.vy * 0.35; b.vx *= 0.6; b.vz *= 0.6 }
      dDynPush(b.type, b.x, b.y, b.z, b.rx + dTime * 5, b.ry + dTime * 4, 0, b.s * Math.min(1, b.life))
    }
    for (const m of dDyn) m.instanceMatrix.needsUpdate = true
    dSmoke.update(dt); dSparks.update(dt)

    // Render into a sub-viewport of the shared WebGLRenderer and copy to targetCanvas
    renderer.getSize(dSize)
    const vw = Math.min(dSize.x, cw)
    const vh = Math.min(dSize.y, ch)
    dCam.aspect = cw / ch
    dCam.position.set(...demo.cam.pos)
    dCam.lookAt(...demo.cam.look)
    dCam.updateProjectionMatrix()
    dCam.updateMatrixWorld()

    const pr = renderer.getPixelRatio()
    renderer.setViewport(0, 0, vw, vh)
    renderer.setScissor(0, 0, vw, vh)
    renderer.setScissorTest(true)
    renderer.render(dScene, dCam)
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, dSize.x, dSize.y)

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const tw = Math.round(cw * dpr); const th = Math.round(ch * dpr)
    if (targetCanvas.width !== tw || targetCanvas.height !== th) { targetCanvas.width = tw; targetCanvas.height = th }
    const g2 = targetCanvas.getContext('2d')
    const sw = Math.round(vw * pr); const sh = Math.round(vh * pr)
    g2.drawImage(renderer.domElement, 0, renderer.domElement.height - sh, sw, sh, 0, 0, tw, th)

    // Draw crisp game-style 3D labels & floating made-icons on top of the live 3D render
    if (labelFn) {
      g2.save()
      g2.scale(dpr, dpr)
      for (let i = dMadePops.length - 1; i >= 0; i--) {
        const P = dMadePops[i]
        P.t += dt
        if (P.t > 1.35) { dMadePops.splice(i, 1); continue }
        dProj.set(P.x, P.y + P.t * 1.3, P.z).project(dCam)
        if (dProj.z > 1 || dProj.z < -1) continue
        const sx = (dProj.x * 0.5 + 0.5) * cw; const sy = (-dProj.y * 0.5 + 0.5) * ch
        g2.save()
        g2.globalAlpha = Math.max(0, 1 - P.t / 1.35)
        g2.font = '800 14px "Dela Gothic One", "M PLUS Rounded 1c", sans-serif'
        const mw = g2.measureText(P.text).width
        g2.beginPath(); g2.roundRect(sx - mw / 2 - 8, sy - 13, mw + 16, 24, 8)
        g2.fillStyle = 'rgba(34, 48, 58, 0.92)'; g2.fill()
        g2.lineWidth = 2; g2.strokeStyle = P.col; g2.stroke()
        g2.fillStyle = '#ffffff'; g2.textAlign = 'center'; g2.textBaseline = 'middle'
        g2.fillText(P.text, sx, sy - 0.5)
        g2.restore()
      }
      if (demo.labels && demo.labels.length) {
        for (const L of demo.labels) {
          dProj.set(L.x, L.y, L.z).project(dCam)
          if (dProj.z > 1 || dProj.z < -1) continue
          const sx = Math.min(cw - 76, Math.max(76, (dProj.x * 0.5 + 0.5) * cw))
          const sy = Math.min(ch - 14, Math.max(30, (-dProj.y * 0.5 + 0.5) * ch))
          const txt = labelFn(L.key)
          const alarm = L.cls === 'alarm'
          const psi = L.cls === 'psi'
          const em = L.cls === 'em'
          const pulse = alarm || psi ? 1 + 0.05 * Math.sin(dTime * 7) : 1
          g2.save()
          g2.translate(sx, sy)
          g2.scale(pulse, pulse)
          g2.font = alarm ? '400 17px "Dela Gothic One", sans-serif' : em || psi ? '800 14px "M PLUS Rounded 1c", sans-serif' : '700 12.5px "M PLUS Rounded 1c", sans-serif'
          const mw = g2.measureText(txt).width
          const pw = mw + (alarm ? 26 : 18)
          const ph = alarm ? 32 : 24
          const rx = -pw / 2; const ry = -ph
          g2.beginPath()
          g2.roundRect(rx, ry, pw, ph, alarm ? 10 : 8)
          g2.fillStyle = alarm ? '#e5484d' : psi ? '#6a1bb8' : em ? '#ffd166' : 'rgba(34, 48, 58, 0.9)'
          g2.fill()
          g2.lineWidth = alarm ? 3 : 2.2
          g2.strokeStyle = psi ? '#e0aaff' : '#22303a'
          g2.stroke()
          g2.fillStyle = alarm || psi ? '#ffffff' : em ? '#22303a' : '#f4ead2'
          g2.textAlign = 'center'
          g2.textBaseline = 'middle'
          g2.fillText(txt, 0, ry + ph / 2 + 0.5)
          g2.restore()
        }
      }
      g2.restore()
    }
  }

  return {
    lowerQuality,
    renderer, scene, camera, cam, player, dealers, models, attach, update, handleEvent, resize, toScreen, groundAt, setGhost,
    renderDemo, clearDemo,
    explodeMountain, explosion, sparkle, puff, ring,
    render: () => renderer.render(scene, camera),
    setTod: (p) => { todTarget = p },
    get tod() { return tod },
    showVacpack: (on) => { vacpack.visible = on },
    pileScale: (M) => pileLaid[M.i] ?? 1,
  }
}

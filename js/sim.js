// Pure simulation of Auto Scavenger: no three.js, no DOM. Runs in the browser and in node (tools/simtest.mjs).
//
// Everything the player builds is a "device" placed freely on the ground. Devices that take junk in are "inlets":
// dealers, decomposers, furnaces, carrier / drone pads, belt starts, hoppers and cannons. The player chooses where
// every mover sends its junk (to) and which materials it handles (filter). What an inlet accepts follows from the
// chain behind it, so junk never enters a route that cannot process it.
import {
  ITEM_TYPES, TREASURE, MOUNTAINS, DEALERS, MYSTIC_POS, AI_BOT_POS, AI_STALL_POS, FLOOR, SPAWN, BOUNDS, BUTTON_POS, WORKBENCH, AUTO,
  SPEC, PLAYER, BUILDS, TURBO_STEP, BLAST, BELT_COST, BELT2_COST, CLEAR_BONUS, UNLOCK_AT, profile, wobble,
  NM, NS, NC, JUNK_TYPES, recipesOf, isCrane, isCannon, isHopper, isBelt, isBeltId, MOLOTOV,
  PSI, MERCHANT, RESEARCH, actualMult, dispPerActual, infuseCostOf, guideKeyOf, allyGuideKeyOf,
} from './data.js'

const MAT = ITEM_TYPES.map((t) => t.mat)
const hyp = Math.hypot

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------- mountains

function makeMountain(def, i, loop = 1) {
  const rnd = mulberry32(1000 + i * 7919)
  const mult = actualMult(loop)
  const vn = def.n
  const n = vn * mult
  const types = new Uint8Array(vn)
  const upos = new Float32Array(vn * 3)   // position on the unit mound (radius 1, height 1)
  const lift = new Float32Array(vn)
  const rot = new Float32Array(vn * 3)
  const scale = new Float32Array(vn)
  const ang = new Float32Array(vn)
  const jit = new Float32Array(vn)
  const p1 = rnd() * 6.28; const p2 = rnd() * 6.28
  const remBy = [0, 0, 0, 0]
  for (let j = 0; j < vn; j++) {
    let u = Math.pow(rnd(), 0.6)
    if (rnd() < 0.07) u = 1 + rnd() * 0.09   // scree around the foot
    const a = rnd() * Math.PI * 2 - Math.PI
    const w = wobble(a, p1, p2)
    types[j] = Math.floor(rnd() * (def.grp === 2 && i >= 4 ? JUNK_TYPES : 6))   // oil junk only in the late mountains
    upos[j * 3] = Math.cos(a) * u * w; upos[j * 3 + 1] = profile(u); upos[j * 3 + 2] = Math.sin(a) * u * w
    lift[j] = 0.1 + rnd() * 0.36
    rot[j * 3] = rnd() * 6.28; rot[j * 3 + 1] = rnd() * 6.28; rot[j * 3 + 2] = rnd() * 6.28
    scale[j] = 1.45 + rnd() * 0.8
    ang[j] = a
    jit[j] = rnd() * 1.5 + (1 - Math.min(1, u)) * 0.5
    remBy[MAT[types[j]]] += mult
  }
  const M = {
    i, x: def.x, z: def.z, r: def.r, h: def.h, vn, baseN: def.n, mult, n, p1, p2, types, upos, lift, rot, scale, ang, jit,
    alive: new Uint8Array(vn).fill(1), stock: new Uint16Array(vn).fill(mult), remaining: n, removed: 0, remBy, unlocked: i === 0, grp: def.grp, curR: def.r, cleared: false,
    treasureAlive: false, treasureRank: 0,
  }
  if (i === MOUNTAINS.length - 1) {
    M.treasureAlive = true
    M.treasureRank = Math.floor(n * (0.8 + 0.12 * rnd()))
  }
  return M
}

function updateCurR(M) {
  M.curR = M.remaining > 0 ? Math.max(1.3, M.r * Math.sqrt(M.remaining / M.n)) : M.treasureAlive ? 1.3 : 0
}

export function mountainEmpty(M) { return M.remaining === 0 && !M.treasureAlive }
/** mask = [silver, copper, plastic] wanted. */
export function mountainHas(M, mask) {
  if (M.treasureAlive && M.removed >= M.treasureRank) return true
  return (mask[0] && M.remBy[0] > 0) || (mask[1] && M.remBy[1] > 0) || (mask[2] && M.remBy[2] > 0) || (mask[3] && M.remBy[3] > 0)
}
const ALL = [1, 1, 1, 1]

/**
 * Takes an item off a mountain. side = how strongly the side facing (px, pz) is preferred: the player takes what is in
 * front of them, machines thin the pile out evenly so it keeps its cover while it shrinks.
 * Returns { idx, type } or null. idx -1 is the treasure.
 */
function pickItem(M, mask, px, pz, side = 0.3) {
  if (M.treasureAlive && M.removed >= M.treasureRank) { M.treasureAlive = false; updateCurR(M); return { idx: -1, type: TREASURE, gone: true } }
  if (!mountainHas(M, mask)) return null
  const want = Math.atan2(pz - M.z, px - M.x)
  let best = -1; let bs = 1e9
  const { types, alive, ang, jit, vn } = M
  for (let j = 0; j < vn; j++) {
    if (!alive[j] || !mask[MAT[types[j]]]) continue
    let da = Math.abs(ang[j] - want); if (da > Math.PI) da = 2 * Math.PI - da
    const s = da * side + jit[j]
    if (s < bs) { bs = s; best = j }
  }
  if (best < 0) return null
  const gone = takeOff(M, best)
  return { idx: best, type: types[best], gone }
}
function takeOff(M, j) {
  M.stock[j]--
  const gone = M.stock[j] <= 0
  if (gone) { M.stock[j] = 0; M.alive[j] = 0 }
  M.remaining--; M.removed++
  M.remBy[MAT[M.types[j]]]--
  updateCurR(M)
  return gone
}

function bytesToB64(u8) {
  let s = ''
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i])
  return btoa(s)
}
function b64ToBytes(s) {
  const b = atob(s); const u8 = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i)
  return u8
}

// ---------------------------------------------------------------- build menu helpers

export function buildCount(sim, id) {
  switch (id) {
    case 'vacuum': return sim.vacuum ? 1 : 0
    case 'boots': return sim.boots ? 1 : 0
    case 'boots2': return sim.boots2 ? 1 : 0
    case 'pack2': return sim.pack2 ? 1 : 0
    case 'turbo': return sim.turbo
    case 'blast': return sim.blastN
    case 'dec': return sim.devs.reduce((a, d) => a + (d.kind === 'decS' || d.kind === 'decC' || d.kind === 'decP' ? 1 : 0), 0)
    case 'goods': return 0
  }
  let n = 0
  for (const d of sim.devs) if (d.kind === id) n++
  return n
}
export function beltCost(len, id = 'belt') {
  const bc = id === 'belt2' ? BELT2_COST : BELT_COST
  const c = bc.base + Math.ceil(len * bc.perM)
  return [c, c, c, 0, 0, 0, 0, 0]
}
/** Price of the next copy. For belts pass { len }. */
export function buildCost(sim, def, o) {
  if (isBeltId(def.id)) return beltCost(o && o.len ? o.len : SPEC[def.id].min, def.id)
  const k = Math.pow(def.grow || 1, buildCount(sim, def.id))
  return def.cost.map((c) => Math.round(c * k))
}
export function buildVisible(sim, def) {
  if (def.loop && sim.loop < def.loop) return false
  if (def.bp && !(sim.blueprints && sim.blueprints[def.bp])) return false
  return (!def.stage || sim.stage >= def.stage) && (!def.req || buildCount(sim, def.req[0]) >= def.req[1])
}
export function canAfford(sim, cost) { return cost.every((c, m) => sim.mats[m] >= c) }

// ---------------------------------------------------------------- devices

export const isInlet = (d) => !d.mobile && !isCrane(d) && d.kind !== 'extractor' && !(isBelt(d) && d.from)
export const homeOf = (d) => (d.kind === 'drone' ? { x: d.x, z: d.z } : { x: d.x - 0.55, z: d.z - 0.3 })

function addDev(sim, kind, x, z, o = {}) {
  const S = SPEC[kind]
  let no = 0
  for (const e of sim.devs) if (e.kind === kind && e.no > no) no = e.no
  const d = {
    id: sim.nextId++, kind, no: no + 1, x, z, ix: x, iz: z, zone: S.zone || 0, cap: S.cap || 0,
    buf: [], cnt: new Array(NC).fill(0), inc: 0, to: 0, filter: [1, 1, 1, 1], acc: new Array(NC).fill(0), util: 0, reason: 'idle', paid: new Array(NS).fill(0),
    proc: !!S.proc, goods: !!S.goods, dispose: !!S.dispose, mach: !!S.mach, mobile: !!S.mobile, mat: S.mat ?? -1, prog: 0, done: 0, dir: 0,
    cursed: false,
  }
  d.incC = new Array(NC).fill(0)   // incoming items already on their way, per category
  if (S.mach) { d.recipe = 0; d.obuf = []; d.crafting = false; d.giveT = 0 }
  if (kind === 'dealer') { d.mat = o.mat; d.ix = DEALERS[o.mat].ix; d.iz = DEALERS[o.mat].iz; d.fixed = true } else if (S.front) d.iz = z + S.front
  if (S.mover) {
    const h = homeOf(d)
    d.v = { x: h.x, z: h.z, dir: Math.PI, cargo: [], state: 'idle', idleT: 0, actT: 0, stops: [], stopIdx: 0 }
    if (kind === 'autoCarrier' || kind === 'drone') d.to = AUTO
    if (kind === 'drone') { d.v.job = null; d.v.scanT = 0 }
  }
  if (isBeltId(kind)) { d.x2 = o.x2; d.z2 = o.z2; d.len = hyp(o.x2 - x, o.z2 - z); d.items = []; d.from = 0 }
  if (kind === 'cannon' || kind === 'longCannon' || kind === 'hyperCannon') { d.shots = []; d.cool = 0 }
  if (kind === 'extractor') { d.src = 0; d.t = 0 }
  if (kind === 'crane' || kind === 'bigCrane' || kind === 'hyperCrane') { d.m = -1; d.st = 'idle'; d.t = 0; d.hold = []; d.aim = 0; d.scanT = 0 }
  if (S.mobile) { d.m = o.m ?? -1; d.cargo = []; d.st = 'toM'; d.actT = 0; d.idleT = 0; if (kind === 'omniVac') { d.to = AUTO; d.autoDst = 0 } }
  sim.devs.push(d); sim.byId.set(d.id, d); sim.dirty = true
  return d
}

/** Nearest inlet whose hand-over point is within reach of (x, z). slack widens the reach (for clicks). */
export function inletAt(sim, x, z, exceptId = 0, slack = 0) {
  let best = null; let bd = 1e9
  for (const d of sim.devs) {
    if (d.id === exceptId || !isInlet(d)) continue
    const dist = hyp(d.ix - x, d.iz - z)
    if (dist < d.zone * 0.75 + slack && dist < bd) { bd = dist; best = d }
  }
  return best
}

/** Belts are wired by where they start and end. */
function relink(sim) {
  for (const b of sim.devs) {
    if (!isBelt(b)) continue
    let from = 0; let bd = 1.2
    for (const h of sim.devs) if (isHopper(h) || h.kind === 'extractor') { const dd = hyp(h.ix - b.x, h.iz - b.z); if (dd < bd) { bd = dd; from = h.id } }
    b.from = from
  }
  for (const e of sim.devs) {
    if (e.kind !== 'extractor') continue
    let src = 0; let bd = SPEC.extractor.near
    for (const h of sim.devs) if (isHopper(h)) { const dd = hyp(h.x - e.x, h.z - e.z); if (dd < bd) { bd = dd; src = h.id } }
    e.src = src
  }
  for (const b of sim.devs) {
    if (!isBelt(b)) continue
    let to = 0; let bd = 1e9
    for (const d of sim.devs) {
      if (d === b || !isInlet(d) || d.id === b.from) continue
      const dd = hyp(d.ix - b.x2, d.iz - b.z2)
      if (dd < d.zone * 0.75 && dd < bd) { bd = dd; to = d.id }
    }
    b.to = to
  }
}

/** What every inlet accepts: its own filter and whatever the chain behind it can process. */
function refreshAccepts(sim) {
  relink(sim)
  const sink = new Array(NC).fill(0)   // categories that some processor or machine takes
  for (const d of sim.devs) {
    if (d.to > 0 && !sim.byId.has(d.to)) d.to = 0
    const a = new Array(NC).fill(0)
    if (d.proc) {
      if (d.goods) for (let c = 4; c < 8; c++) a[c] = 1   // gears, circuits, molotovs, cores (no oil cans)
      else if (d.dispose) a[11] = 1                       // oil cans only: oil junk must go through a refinery first
      else if (d.mat < 0) for (let c = 0; c < NM; c++) a[c] = 1
      else a[d.mat] = 1
    } else if (d.mach) for (const [c] of recipesOf(d.kind)[d.recipe].in) a[c] = 1
    d.acc = a
    if (d.proc || d.mach) for (let c = 0; c < NC; c++) if (a[c]) sink[c] = 1
  }
  const pass = (d, T) => { const a = new Array(NC).fill(0); if (T) for (let c = 0; c < NC; c++) a[c] = (c < NM ? d.filter[c] : 1) & T.acc[c]; return a }
  for (let it = 0; it < 12; it++) {
    let changed = false
    for (const d of sim.devs) {
      if (d.proc || d.mach || d.mobile || isCrane(d) || d.kind === 'extractor') continue
      let a
      if (isHopper(d)) {
        a = new Array(NC).fill(0)
        for (const b of sim.devs) if (isBelt(b) && b.from === d.id) for (let c = 0; c < NC; c++) a[c] |= b.acc[c]
        if (d.kind === 'hopper') a[3] = 1   // a plain hopper swallows oil too, but cannot pass it on: it clogs until an extractor drains it
      } else if (d.to === AUTO) { a = new Array(NC).fill(0); for (let c = 0; c < NC; c++) a[c] = (c < NM ? d.filter[c] : 1) & sink[c] } else a = pass(d, sim.byId.get(d.to))
      if (a.some((v, c) => v !== d.acc[c])) { d.acc = a; changed = true }
    }
    if (!changed) break
  }
  sim.dirty = false
}

/** Priority order for important-first auto routing (Psychokinesis & Super Robo Vac): Press/Refinery -> Decomposer/Furnace -> Hopper -> Dealer. */
function importantTier(p) {
  if (p.kind === 'press' || p.kind === 'decL') return 0
  if (p.kind === 'furnace' || p.kind === 'decS' || p.kind === 'decC' || p.kind === 'decP') return 1
  if (isHopper(p)) return 2
  if (p.kind === 'dealer') return 3
  return 99
}

/** What a collector (crane, robo vac) may pick from a mountain: its filter and what its destination accepts. */
function maskFor(sim, d) {
  if (d.to === AUTO) {
    const m = [0, 0, 0, 0]
    for (const p of sim.devs) {
      if (importantTier(p) >= 99) continue
      for (let c = 0; c < NM; c++) {
        if (!d.filter[c] || !p.acc[c]) continue
        if (p.kind === 'hopper' && c === 3) continue
        m[c] = 1
      }
    }
    return m[0] || m[1] || m[2] || m[3] ? m : null
  }
  const T = sim.byId.get(d.to)
  if (!T) return null
  const m = [0, 1, 2, 3].map((c) => d.filter[c] & T.acc[c])
  return m[0] || m[1] || m[2] || m[3] ? m : null
}

function push(d, type) { d.buf.push(type); if (type !== TREASURE) d.cnt[MAT[type]]++ }
function takeAt(d, i) { const t = d.buf.splice(i, 1)[0]; if (t !== TREASURE) d.cnt[MAT[t]]--; return t }
/** Room kept for items on their way (drones, launcher shots), counted per category. */
function reserve(T, t, n) { if (t === TREASURE || n <= 0) return; T.inc += n; T.incC[MAT[t]] += n }
function unreserve(T, t, n) { if (t === TREASURE || n <= 0) return; n = Math.min(n, T.incC[MAT[t]]); T.inc -= n; T.incC[MAT[t]] -= n }
/** A plain hopper full of oil takes nothing any more. */
export const clogged = (d) => d.kind === 'hopper' && d.cnt[3] >= SPEC.hopper.clog
/** How many of a category a machine keeps waiting: four crafts' worth. */
function machLimit(d, cat) { const r = recipesOf(d.kind)[d.recipe].in.find(([c]) => c === cat); return !r ? 0 : d.kind === 'decL' ? 24 : r[1] * 4 }   // the refinery keeps a big tank of oil junk
export function room(d, type) {
  if (d.buf.length + d.inc >= d.cap) return false
  if (type === TREASURE) return true
  if (isHopper(d)) return !clogged(d) && d.cnt[MAT[type]] < d.cap / 3
  if (d.mach) return d.cnt[MAT[type]] + d.incC[MAT[type]] < machLimit(d, MAT[type])   // per material: one input on its way must not block another
  return true
}
export function takes(d, type) { return type === TREASURE || !!d.acc[MAT[type]] }

function emit(sim, e) { if (sim.events.length < 500) sim.events.push(e) }

/** Junk that has nowhere to go is sold off on the spot at the dealers' rate. */
function spill(sim, type, x, z) {
  if (type === TREASURE) { if (sim.treasure !== 'found') startCourier(sim, 1); return }
  const it = ITEM_TYPES[type]; const y = [0, 0, 0, 0]
  const sm = it.mat < NM ? it.mat : it.mat >= 8 ? it.mat - 8 : -1   // junk and blocks sell for half of what is in them
  if (sm === 3) { /* oil is never stocked: it is simply lost */ } else if (sm >= 0) { y[sm] = Math.floor(it.y[sm] / 2); sim.mats[sm] += y[sm] } else sim.mats[it.mat] += 1   // goods are given back
  emit(sim, { type: 'spill', x, z, item: type, y })
}

// ---------------------------------------------------------------- placing, moving and wiring (called from the UI)

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax; const dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return hyp(px - (ax + dx * t), pz - (az + dz * t))
}
export function distToDev(d, x, z) {
  if (isBelt(d)) return segDist(x, z, d.x, d.z, d.x2, d.z2)
  return Math.min(hyp(d.x - x, d.z - z), SPEC[d.kind].front ? hyp(d.ix - x, d.iz - z) : 1e9)
}

function fixedColliders(loop = 1) {
  const list = [
    ...DEALERS.map((p) => ({ x: p.x, z: p.z, r: 2.1 })),
    ...DEALERS.map((p) => ({ x: p.ix, z: p.iz, r: 1.6, soft: true })),
    { x: WORKBENCH.x, z: WORKBENCH.z, r: 1.5 },
    { x: BUTTON_POS.x, z: BUTTON_POS.z, r: 2.4, soft: true },
  ]
  if (loop >= 2) {
    list.push({ x: MYSTIC_POS.x, z: MYSTIC_POS.z, r: 2.1 })
    list.push({ x: MYSTIC_POS.hx, z: MYSTIC_POS.hz, r: 1.6, soft: true })
  }
  if (loop >= 3) {
    list.push({ x: AI_STALL_POS.x, z: AI_STALL_POS.z, r: 2.1 })
    list.push({ x: AI_STALL_POS.hx, z: AI_STALL_POS.hz, r: 1.6, soft: true })
  }
  return list
}
const FIXED1 = fixedColliders(1)
const FIXED2 = fixedColliders(2)
const FIXED3 = fixedColliders(3)
const fixedOf = (sim) => (sim.loop >= 3 ? FIXED3 : sim.loop >= 2 ? FIXED2 : FIXED1)

/**
 * Can this be put here? Returns '' or the reason (a dictionary key suffix).
 * o = { x, z, x2, z2 }. self = the device being moved (ignored in the checks).
 */
export function canPlace(sim, id, o, self = null) {
  const S = SPEC[id] || {}
  const { x, z } = o
  const inB = (px, pz, m) => px > BOUNDS.x0 + m && px < BOUNDS.x1 - m && pz > BOUNDS.z0 + m && pz < BOUNDS.z1 - m
  if (!inB(x, z, 1.5)) return 'bounds'
  if (id === 'blast') {
    for (const M of sim.mountains) if (M.unlocked && M.remaining > 0 && Math.abs(hyp(M.x - x, M.z - z) - M.curR) < BLAST.near) return ''
    return 'needMountain'
  }
  const r = S.r || 0
  for (const M of sim.mountains) {
    if (!M.unlocked) { if (hyp(M.x - x, M.z - z) < M.r + Math.max(0.4, r * 0.6)) return 'locked'; continue }
    if (M.curR <= 0) continue
    if (hyp(M.x - x, M.z - z) < M.curR + Math.max(0.4, r * 0.6)) return 'mountain'
  }
  if (isBeltId(id)) {
    if (o.x2 == null) return ''
    if (!inB(o.x2, o.z2, 1.5)) return 'bounds'
    const len = hyp(o.x2 - x, o.z2 - z)
    if (len < S.min) return 'short'
    if (len > S.max + 0.01) return 'long'
    for (const M of sim.mountains) {
      if (!M.unlocked) { if (segDist(M.x, M.z, x, z, o.x2, o.z2) < M.r) return 'locked'; continue }
      if (M.curR > 0 && segDist(M.x, M.z, x, z, o.x2, o.z2) < M.curR * 0.9) return 'cross'
    }
    for (const c of fixedOf(sim)) if (!c.soft && segDist(c.x, c.z, x, z, o.x2, o.z2) < c.r * 0.55) return 'overlap'
    return ''
  }
  const F = floorRect(sim)
  if (S.floor && !(x > F.x0 + r * 0.6 && x < F.x1 - r * 0.6 && z > F.z0 + r * 0.6 && z + (S.front || 0) < F.z1)) return 'floor'
  for (const c of fixedOf(sim)) if (hyp(c.x - x, c.z - z) < c.r + r * 0.8) return 'overlap'
  for (const d of sim.devs) {
    if (d === self || d.fixed || d.mobile || isBelt(d)) continue
    const rr = (SPEC[d.kind].r + r) * 0.82
    if (hyp(d.x - x, d.z - z) < rr) return 'overlap'
    if (SPEC[d.kind].front && hyp(d.ix - x, d.iz - z) < r * 0.7 + 0.8) return 'overlap'
    if (S.front && hyp(d.x - x, d.z - (z + S.front)) < SPEC[d.kind].r * 0.7 + 0.8) return 'overlap'
  }
  if ((id === 'crane' || id === 'bigCrane') && !craneMountain(sim, x, z, ALL, SPEC[id].reach * (self && self.cursed ? PSI.infuseRangeMult : 1))) return 'needMountain'
  return ''
}

function craneMountain(sim, x, z, mask = ALL, reach = SPEC.crane.reach) {
  let best = null; let bd = 1e9
  for (const M of sim.mountains) {
    if (!M.unlocked || !mountainHas(M, mask)) continue
    const dd = hyp(M.x - x, M.z - z) - M.curR
    if (dd <= reach && dd < bd) { bd = dd; best = M }
  }
  return best
}

/** Research multipliers (range & Curse Power). */
export const researchRangeMult = (sim) => (sim && sim.research ? 1 + sim.research.lv * RESEARCH.rangeStep : 1)
export const researchPsiMult = (sim) => (sim && sim.research ? 1 + sim.research.lv * RESEARCH.psiStep : 1)
/** Effective crane/machine reach (cursed cranes reach 1.5x farther; research boosts crane reach). */
export const devReach = (d, sim = null) => (SPEC[d.kind].reach || 0) * (isCrane(d) && d.cursed ? PSI.infuseRangeMult : 1) * (isCrane(d) ? researchRangeMult(sim) : 1)
/** Effective cannon max range (cursed cannons shoot 1.5x farther; research boosts cannon range). */
export const devMaxRange = (d, sim = null) => (SPEC[d.kind].max || 0) * (isCannon(d) && d.cursed ? PSI.infuseRangeMult : 1) * (isCannon(d) ? researchRangeMult(sim) : 1)
/** Effective drone carry capacity (cursed drones carry 2x). */
export const devVcap = (d) => (SPEC[d.kind].vcap || 0) * (d.kind === 'drone' && d.cursed ? PSI.infuseDroneCapMult : 1)

/** Can device d send to T? Returns '' or the reason. */
export function canTarget(sim, d, T) {
  if (!T || T === d || !isInlet(T)) return 'notInlet'
  if (isBelt(d) || d.proc || isHopper(d) || d.kind === 'extractor') return 'notInlet'
  const dist = hyp(T.ix - d.x, T.iz - d.z)
  if (isCrane(d) && dist > devReach(d, sim)) return 'far'
  if (d.mach && dist > SPEC[d.kind].reach) return 'far'
  if (isCannon(d) && (dist < SPEC[d.kind].min || dist > devMaxRange(d, sim))) return dist < SPEC[d.kind].min ? 'near' : 'far'
  return ''
}

export function buildMax(sim, def) {
  if (!def) return 0
  if (def.max <= 1 || def.max >= 90 || def.id === 'turbo') return def.max
  return def.max + (sim.research ? sim.research.lv * RESEARCH.capStep : 0)
}
/** The factory floor, wider with every research level (owner, 2026-12-01: more devices need more room). */
export const floorRect = (sim) => {
  const g = sim && sim.research ? Math.min(RESEARCH.maxLv, sim.research.lv) * RESEARCH.floorStep : 0
  return { x0: FLOOR.x0 - g, x1: FLOOR.x1 + g, z0: FLOOR.z0, z1: FLOOR.z1 }
}
export const researchBoost = (sim) => (sim.research ? 1 + sim.research.lv * RESEARCH.perfStep : 1)

/**
 * Builds one thing from the menu. o = { x, z, x2, z2, free }. Returns the new device (or true for upgrades), or null.
 */
export function build(sim, id, o = {}) {
  const def = BUILDS.find((b) => b.id === id)
  if (!def || !buildVisible(sim, def) || buildCount(sim, id) >= buildMax(sim, def)) return null
  const P = sim.player
  if (def.place === 'none' && SPEC[id]) { o = { ...o, x: P.x + 1.2, z: P.z + 0.6 } } else if (def.place !== 'none') {
    if (o.x == null || canPlace(sim, id, o)) return null
  }
  const cost = buildCost(sim, def, isBeltId(id) ? { len: hyp(o.x2 - o.x, o.z2 - o.z) } : null)
  if (!o.free) {
    if (!canAfford(sim, cost)) return null
    cost.forEach((c, m) => { sim.mats[m] -= c })
  }
  let ref = true
  if (id === 'vacuum') sim.vacuum = true
  else if (id === 'boots') sim.boots = true
  else if (id === 'boots2') sim.boots2 = true
  else if (id === 'pack2') sim.pack2 = true
  else if (id === 'turbo') { sim.turbo++; sim.boost = 1 + TURBO_STEP * sim.turbo } else if (id === 'blast') {
    let m = -1; let bd = 1e9
    for (const M of sim.mountains) { if (!M.unlocked || M.remaining <= 0) continue; const dd = Math.abs(hyp(M.x - o.x, M.z - o.z) - M.curR); if (dd < bd) { bd = dd; m = M.i } }
    ref = { x: o.x, z: o.z, m, t: BLAST.fuse, beep: 0 }
    sim.blasts.push(ref); sim.blastN++
  } else {
    ref = addDev(sim, id, o.x, o.z, o)
    if (!o.free) ref.paid = cost
    if (ref.mobile) {
      let bd = 1e9
      for (const M of sim.mountains) { if (!M.unlocked || M.remaining <= 0) continue; const dd = hyp(M.x - P.x, M.z - P.z) - M.curR; if (dd < bd) { bd = dd; ref.m = M.i } }
    }
  }
  sim.stats.built++
  emit(sim, { type: 'build', id, ref, x: o.x ?? P.x, z: o.z ?? P.z })
  return ref
}

/** Takes a device away: its price comes back, junk inside is sold off. */
export function removeDev(sim, d) {
  if (!d || d.fixed) return false
  const dump = [...d.buf, ...(d.obuf || []), ...(d.v ? d.v.cargo : []), ...(d.cargo || []), ...(d.hold || []), ...(d.items ? d.items.map((i) => i.t) : []), ...(d.shots ? d.shots.map((s) => s.type) : [])]
  if (d.shots) for (const s of d.shots) { const T = sim.byId.get(s.to); if (T) unreserve(T, s.type, 1) }
  for (const t of dump) spill(sim, t, d.x, d.z)
  for (let m = 0; m < NS; m++) sim.mats[m] += d.paid[m]
  if (d.cursed) sim.psi.omoi += infuseCostOf(d)
  sim.devs.splice(sim.devs.indexOf(d), 1); sim.byId.delete(d.id)
  for (const e of sim.devs) if (e.to === d.id) e.to = 0
  sim.dirty = true
  emit(sim, { type: 'remove', ref: d })
  return true
}

/** Moves a device (free, except that a belt pays or gets back the difference in length). */
export function moveDev(sim, d, o) {
  if (!d || d.fixed || d.mobile || SPEC[d.kind].anchored || canPlace(sim, d.kind, o, d)) return false
  if (isBelt(d)) {
    const cost = beltCost(hyp(o.x2 - o.x, o.z2 - o.z), d.kind)
    const diff = cost.map((c, m) => c - d.paid[m])
    if (!diff.every((c, m) => sim.mats[m] >= c)) return false
    diff.forEach((c, m) => { sim.mats[m] -= c })
    d.paid = cost
    for (const it of d.items) spill(sim, it.t, d.x, d.z)
    d.items.length = 0
    d.x2 = o.x2; d.z2 = o.z2; d.len = hyp(o.x2 - o.x, o.z2 - o.z)
  }
  d.x = d.ix = o.x; d.z = d.iz = o.z
  if (SPEC[d.kind].front) d.iz = o.z + SPEC[d.kind].front
  if (d.v) {
    const h = homeOf(d)
    for (const t of d.v.cargo) push(d, t)
    Object.assign(d.v, { x: h.x, z: h.z, cargo: [], state: 'idle', stops: [], stopIdx: 0, idleT: 0 })
  }
  if (isCrane(d)) { for (const t of d.hold) spill(sim, t, d.x, d.z); d.hold.length = 0; d.st = 'idle'; d.m = -1; d.aim = 0 }
  // a destination that is now out of reach is dropped; devices that pointed here are checked too
  for (const e of sim.devs) { if (e.to > 0 && !isBelt(e) && (e === d || e.to === d.id)) { const T = sim.byId.get(e.to); if (canTarget(sim, e, T)) e.to = 0 } }
  sim.dirty = true
  emit(sim, { type: 'move', ref: d })
  return true
}

export function setTo(sim, d, id) {
  if (d.kind === 'drone') return false   // drones choose by themselves
  if (id === AUTO) { if (d.kind !== 'autoCarrier' && d.kind !== 'omniVac') return false; d.to = AUTO; d.autoDst = 0; sim.dirty = true; if (d.mobile && d.st === 'idle') d.st = 'toM'; return true }
  const T = sim.byId.get(id)
  if (canTarget(sim, d, T)) return false
  d.to = id; sim.dirty = true
  if (d.mobile && d.st === 'idle') d.st = 'toM'
  return true
}
export function setRecipe(sim, d, r) {
  const list = recipesOf(d.kind)
  if (!list[r] || r === d.recipe) return false
  d.recipe = r; d.crafting = false; d.prog = 0
  const keep = list[r].in.map(([c]) => c)
  for (let i = d.buf.length - 1; i >= 0; i--) if (!keep.includes(MAT[d.buf[i]])) spill(sim, takeAt(d, i), d.x, d.z)
  sim.dirty = true
  return true
}
export function setFilter(sim, d, m, on) {
  if (m < 0 || m >= NM) return
  d.filter[m] = on ? 1 : 0; sim.dirty = true
  if (d.mobile && d.st === 'idle') d.st = 'toM'
}
export function setMountain(sim, d, m) {
  if (!d.mobile || !sim.mountains[m] || !sim.mountains[m].unlocked) return false
  d.m = m
  if (d.st === 'idle' || d.st === 'toM' || d.st === 'suck') d.st = 'toM'
  return true
}

function checkUnlocks(sim) {
  const Ms = sim.mountains
  const done = (M) => M.remaining <= M.n * UNLOCK_AT
  const open = (stage) => {
    sim.stage = stage
    for (const M of Ms) if (M.grp === stage - 1 && !M.unlocked) { M.unlocked = true; emit(sim, { type: 'unlock', m: M.i }) }
    emit(sim, { type: 'stage', stage })
  }
  if (sim.stage < 2 && done(Ms[0])) open(2)
  if (sim.stage === 2 && Ms.filter((M) => M.grp === 1).every(done)) open(3)
}
function afterRemoval(sim, M) {
  checkUnlocks(sim)
  if (M.remaining === 0 && !M.cleared && !M.treasureAlive) {
    M.cleared = true
    const b = Math.round(M.baseN * CLEAR_BONUS)
    for (let m = 0; m < 3; m++) sim.mats[m] += b
    const aiBonus = sim.loop >= 2 ? PSI.clearAiBonus : 0
    if (aiBonus > 0) sim.psi.ai += aiBonus
    emit(sim, { type: 'cleared', m: M.i, bonus: b, aiBonus })
  }
}

// ---------------------------------------------------------------- curse power (Loop 2+)

const devBoost = (sim, d) => sim.boost * researchBoost(sim) * (d && d.cursed ? PSI.infuseMult : 1)

export const psiMaxEnergy = (sim) => (PSI.baseEnergy + sim.psi.lvDur * 6) * researchPsiMult(sim)
export const psiRegen = (sim) => (PSI.baseRegen + sim.psi.lvDur * 0.7) * researchPsiMult(sim)
export const psiReach = (sim) => PSI.reachLevels[Math.min(PSI.reachLevels.length - 1, Math.max(0, sim.psi.lvRng | 0))]
export const psiRate = (sim) => PSI.baseRate * Math.pow(1.14, sim.psi.lvPow) * (1 + sim.psi.lvRng * 0.14) * (sim.psi.overdrive ? 2.0 : 1) * researchPsiMult(sim)

export function psiUpgradeVisible(sim, u) {
  if (!u.bp) return true
  if (u.id === 'explosion' && sim.psi.explosion) return true
  if (u.id === 'tank' && sim.tanks && sim.tanks.length > 0) return true
  return !!(sim.blueprints && sim.blueprints[u.bp])
}
export function psiUpgradeMax(sim, id) {
  const def = PSI.upgrades.find((u) => u.id === id)
  if (!def) return 0
  if (id === 'spd') return Infinity
  if ((id === 'dur' || id === 'pow') && ((sim.blueprints && sim.blueprints.psiBook) || (sim.research && sim.research.lv >= 1))) {
    return def.costs.length   // expanded from 10 to 15 via research / Curse Enhancement Blueprint!
  }
  return def.max
}
export function psiLevel(sim, id) {
  const P = sim.psi
  switch (id) {
    case 'dur': return P.lvDur
    case 'pow': return P.lvPow
    case 'rng': return P.lvRng
    case 'spd': return P.lvSpd || 0
    case 'infuse': return P.infuse ? 1 : 0
    case 'overdrive': return P.overdrive ? 1 : 0
    case 'auto': return P.auto ? 1 : 0
    case 'explosion': return P.explosion ? 1 : 0
    case 'tank': return sim.tanks ? sim.tanks.length : 0
    default: return 0
  }
}
export function psiUpgradeCost(sim, id) {
  const def = PSI.upgrades.find((u) => u.id === id)
  if (!def || !psiUpgradeVisible(sim, def)) return null
  const lv = psiLevel(sim, id)
  if (id === 'spd') return { cur: def.cur, cost: PSI.spdCost(lv) }
  if (lv >= psiUpgradeMax(sim, id)) return null
  return { cur: def.cur, cost: def.costs[lv] }
}
export function canAffordPsi(sim, id) {
  const c = psiUpgradeCost(sim, id)
  return !!c && sim.psi[c.cur] >= c.cost
}
function spawnTank(sim) {
  const n = sim.tanks.length
  const x = -8 + n * 8; const z = -20.5
  const t = { id: sim.nextTankId++, x, z, dir: Math.PI, turret: Math.PI, m: -1, cool: 0.6, moving: false, kick: 0 }
  sim.tanks.push(t)
  emit(sim, { type: 'tankSpawn', tank: t, x, z })
  return t
}
export function buyPsiUpgrade(sim, id) {
  const c = psiUpgradeCost(sim, id)
  if (!c || sim.psi[c.cur] < c.cost) return false
  sim.psi[c.cur] -= c.cost
  const P = sim.psi
  if (id === 'dur') { P.lvDur++; P.energy = Math.min(psiMaxEnergy(sim), P.energy + 6) }
  else if (id === 'pow') P.lvPow++
  else if (id === 'rng') P.lvRng++
  else if (id === 'spd') P.lvSpd = (P.lvSpd || 0) + 1
  else if (id === 'infuse') P.infuse = true
  else if (id === 'overdrive') P.overdrive = true
  else if (id === 'auto') { P.auto = true; P.exhausted = false; P.energy = psiMaxEnergy(sim) }
  else if (id === 'explosion') { P.explosion = true; P.exCd = 0 }
  else if (id === 'tank') spawnTank(sim)
  emit(sim, { type: 'psiUpgrade', id })
  return true
}
export function castExplosion(sim) {
  if (!sim.psi || !sim.psi.explosion) return 'noExplosion'
  if (sim.psi.exCd > 0) return 'explosionCd'
  const P = sim.player
  const open = sim.mountains.filter((M) => M.unlocked && M.remaining > 0)
  if (!open.length) return 'noMountain'
  open.sort((a, b) => (hyp(a.x - P.x, a.z - P.z) - a.curR) - (hyp(b.x - P.x, b.z - P.z) - b.curR))
  const M = open[0]
  const power = Math.round(PSI.explosion.baseN * (1 + sim.psi.lvPow * 0.25) * researchPsiMult(sim))
  const maxSafe = M.treasureAlive ? Math.max(0, M.treasureRank - M.removed) : M.remaining
  const count = Math.min(power, maxSafe > 0 ? maxSafe : M.remaining)
  if (count <= 0) return 'noMountain'
  const idxs = []
  let removed = 0
  for (let j = 0; j < M.vn && removed < count; j++) {
    if (!M.alive[j]) continue
    while (M.stock[j] > 0 && removed < count) {
      const gone = takeOff(M, j)
      removed++
      if (gone) idxs.push(j)
    }
  }
  sim.psi.exCd = PSI.explosion.cd
  sim.stats.blasted += removed
  emit(sim, { type: 'blast', m: M.i, idxs, n: removed, x: M.x, z: M.z, explosion: true })
  afterRemoval(sim, M)
  return ''
}
export function unlockPsi(sim) {
  if (sim.psi.unlocked) return false
  sim.psi.unlocked = true
  sim.psi.energy = psiMaxEnergy(sim)
  sim.psi.exhausted = false
  emit(sim, { type: 'psiAwake' })
  return true
}
export function infuseDev(sim, d) {
  const cost = d ? infuseCostOf(d) : 0
  if (!sim.psi.infuse || !d || d.fixed || d.cursed || sim.psi.omoi < cost) return false
  sim.psi.omoi -= cost
  d.cursed = true
  if (d.kind === 'drone' || isHopper(d)) d.cap = SPEC[d.kind].cap * PSI.infuseDroneCapMult
  emit(sim, { type: 'infuse', node: d })
  return true
}
function rollPsiDrops(sim, count, x, z, mult = 1) {
  if (sim.loop < 2) return
  const P = sim.psi
  const oCh = PSI.omoiChance * mult
  const aCh = PSI.aiChance * mult
  for (let i = 0; i < count; i++) {
    if (Math.random() < oCh) {
      P.omoi++
      emit(sim, { type: 'psiDrop', kind: 'omoi', x, z })
    }
    P.pityAi += mult
    if (Math.random() < aCh || P.pityAi >= PSI.aiPity) {
      P.pityAi = 0
      P.ai++
      emit(sim, { type: 'psiDrop', kind: 'ai', x, z })
    }
  }
}

// ---------------------------------------------------------------- processors

function yieldOf(p, type) {
  const y = ITEM_TYPES[type].y
  if (p.kind === 'dealer') return [0, 1, 2, 3].map((m) => (m === p.mat ? Math.floor(y[m] * 0.5) : 0))
  if (p.mat >= 0) return [0, 1, 2, 3].map((m) => (m === p.mat ? y[m] : 0))
  return [y[0], y[1], y[2], 0]   // oil is never stocked
}

function startCourier(sim, dealer) {
  const home = DEALERS[dealer]
  sim.treasure = 'courier'
  sim.courier = { active: true, dealer, x: home.hx, z: home.hz, state: 'deliver', dir: 0 }
  emit(sim, { type: 'courier', dealer })
}

function stepProc(sim, p, dt) {
  const busy = p.buf.length > 0
  p.util += ((busy ? 1 : 0) - p.util) * Math.min(1, dt / 12)
  p.reason = busy ? (p.buf.length >= p.cap ? 'queueFull' : 'working') : 'idle'
  if (!busy) { p.prog = 0; return }
  const rate = SPEC[p.kind].rate
  const dMult = p.kind === 'dealer' && sim.merchants && sim.merchants[p.mat] ? MERCHANT.rateMult[sim.merchants[p.mat].lv - 1] : 1
  p.prog += p.kind === 'dealer' ? dt * dMult : dt * devBoost(sim, p)
  while (p.prog >= rate && p.buf.length) {
    p.prog -= rate
    const t = takeAt(p, 0)
    p.done++
    if (t === TREASURE) {
      if (sim.treasure !== 'found') startCourier(sim, p.kind === 'dealer' ? p.mat : 1)
      emit(sim, { type: 'jam', node: p })
      continue
    }
    sim.stats.processed++
    if (p.dispose) { emit(sim, { type: 'disposed', node: p, item: t }); continue }
    const y = yieldOf(p, t)
    for (let m = 0; m < NM; m++) sim.mats[m] += y[m]
    const good = p.goods ? MAT[t] : -1
    if (good >= 4 && good < 8) { sim.mats[good]++; sim.stats.goods++ }
    if (!p.goods) rollPsiDrops(sim, 1, p.x, p.z, p.cursed ? PSI.infuseDropMult : 1)
    emit(sim, { type: 'processed', node: p, item: t, y, good })
  }
}

/** Presses and assemblers: take what the recipe needs, craft, and hand the result to the destination. */
function stepMach(sim, d, dt) {
  const R = recipesOf(d.kind)[d.recipe]
  const T = sim.byId.get(d.to)
  const outCat = ITEM_TYPES[R.out].mat
  const b = devBoost(sim, d)
  d.giveT -= dt
  if (d.obuf.length && d.giveT <= 0 && T && takes(T, d.obuf[0]) && room(T, d.obuf[0])) {
    const t = d.obuf.shift(); push(T, t); d.giveT = 0.22 / b
    emit(sim, { type: 'give', fx: d.x, fz: d.z - 0.6, fy: 2.2, node: T, item: t })
  }
  if (!d.crafting && d.obuf.length < 8 && R.in.every(([c, n]) => d.cnt[c] >= n)) {
    for (const [c, n] of R.in) for (let k = 0; k < n; k++) takeAt(d, d.buf.findIndex((t) => MAT[t] === c))
    d.crafting = true; d.prog = 0
  }
  if (d.crafting) {
    d.prog += dt * b
    if (d.prog >= R.time) {
      d.crafting = false; d.obuf.push(R.out); d.done++; sim.stats.made++
      if (d.kind === 'decL') rollPsiDrops(sim, 1, d.x, d.z, d.cursed ? PSI.infuseDropMult : 1)
      else if (d.kind === 'press') rollPsiDrops(sim, 4, d.x, d.z, d.cursed ? PSI.infuseDropMult : 1)
      emit(sim, { type: 'crafted', node: d, item: R.out })
    }
  }
  const busy = d.crafting
  d.util += ((busy ? 1 : 0) - d.util) * Math.min(1, dt / 12)
  d.reason = d.obuf.length >= 8 ? 'queueFull' : !T ? (sim.devs.some((e) => e.kind === 'drone') ? (d.obuf.length ? 'waitPickup' : busy ? 'working' : d.buf.length ? 'waitInput' : 'idle') : 'noTarget') : !T.acc[outCat] ? 'noAccept' : busy ? 'working' : d.buf.length ? 'waitInput' : 'idle'
  if (T && d.obuf.length && !takes(T, d.obuf[0])) d.reason = 'noAccept'
}

// ---------------------------------------------------------------- movement helpers

function moveTo(e, tx, tz, speed, dt) {
  const dx = tx - e.x; const dz = tz - e.z
  const d = hyp(dx, dz)
  if (d < 0.001) return true
  const step = speed * dt
  e.dir = Math.atan2(dx, dz)
  if (d <= step) { e.x = tx; e.z = tz; return true }
  e.x += (dx / d) * step; e.z += (dz / d) * step
  return false
}

/** Moves toward a target while sliding around mountains that are in the way. */
function steerTo(sim, e, tx, tz, speed, dt, skipMountain = -1) {
  let dx = tx - e.x; let dz = tz - e.z
  const d = hyp(dx, dz)
  if (d <= speed * dt) { e.x = tx; e.z = tz; return true }
  dx /= d; dz /= d
  for (const M of sim.mountains) {
    if (M.i === skipMountain || M.curR <= 0 || !M.unlocked) continue
    const ox = e.x - M.x; const oz = e.z - M.z
    const od = hyp(ox, oz); const lim = M.curR + 1.8
    if (od < lim && od > 0.01) {
      if (hyp(tx - M.x, tz - M.z) < lim && d < 4) continue   // the goal itself is at this pile
      const w = (lim - od) / 1.8
      const nx = ox / od; const nz = oz / od
      let txx = -nz; let tzz = nx
      if (txx * dx + tzz * dz < 0) { txx = -txx; tzz = -tzz }
      dx += (nx * 1.2 + txx * 1.6) * w; dz += (nz * 1.2 + tzz * 1.6) * w
    }
  }
  const l = hyp(dx, dz) || 1
  e.x += (dx / l) * speed * dt; e.z += (dz / l) * speed * dt
  e.dir = Math.atan2(dx, dz)
  return false
}

// ---------------------------------------------------------------- carriers, auto carriers and drones

/** Auto carrier chooses the nearest valid consumer (dealers, decomposers, presses, refineries, furnaces, depots). */
function bestProc(sim, type, x, z) {
  let best = null; let bs = 1e9
  const m = MAT[type]
  for (const p of sim.devs) {
    if (!(p.proc || p.mach) || !p.acc[m]) continue
    const s = (p.dispose ? 1e5 : 0) + (!room(p, type) ? 2000 : 0) + hyp(p.ix - x, p.iz - z)
    if (s < bs) { bs = s; best = p }
  }
  return best
}

/** Important-first destination (Press/Refinery -> Decomposer/Furnace -> Hopper -> Dealer), used by Psychokinesis and Super Robo Vac. */
function bestImportantTarget(sim, type, x, z) {
  let best = null; let bs = 1e9
  const m = MAT[type]
  for (const p of sim.devs) {
    const tier = importantTier(p)
    if (tier >= 99 || !p.acc[m] || !room(p, type)) continue
    if (p.kind === 'hopper' && m === 3) continue
    const s = tier * 10000 + hyp(p.ix - x, p.iz - z)
    if (s < bs) { bs = s; best = p }
  }
  return best
}

function planStops(sim, d) {
  const v = d.v
  if (d.to !== AUTO) { v.stops = [{ id: d.to, items: v.cargo.slice() }]; return }
  const groups = new Map()
  let first = 0
  for (const t of v.cargo) {
    if (t === TREASURE) continue
    const p = bestProc(sim, t, d.x, d.z)
    if (!p) { v.cargo.splice(v.cargo.indexOf(t), 1); spill(sim, t, v.x, v.z); continue }   // nobody takes it any more: sell it
    if (!first) first = p.id
    if (!groups.has(p.id)) groups.set(p.id, [])
    groups.get(p.id).push(t)
  }
  if (v.cargo.includes(TREASURE)) {
    const id = first || sim.devs[1].id
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(TREASURE)
  }
  // visit the stops nearest first
  const stops = [...groups.entries()].map(([id, items]) => ({ id, items }))
  const out = []; let cx = v.x; let cz = v.z
  while (stops.length) {
    let bi = 0; let bd = 1e9
    stops.forEach((s, i) => { const p = sim.byId.get(s.id); const dd = hyp(p.ix - cx, p.iz - cz); if (dd < bd) { bd = dd; bi = i } })
    const s = stops.splice(bi, 1)[0]; const p = sim.byId.get(s.id)
    cx = p.ix; cz = p.iz; out.push(s)
  }
  v.stops = out
}

function stepCarrier(sim, d, dt) {
  const v = d.v; const S = SPEC[d.kind]
  const b = devBoost(sim, d)
  const speed = S.speed * b * (d.cursed ? PSI.infuseCarrierSpd : 1)
  const busy = v.state !== 'idle'
  d.util += ((busy ? 1 : 0) - d.util) * Math.min(1, dt / 12)
  v.actT -= dt
  const go = (tx, tz) => (S.fly ? moveTo(v, tx, tz, speed, dt) : steerTo(sim, v, tx, tz, speed, dt))
  switch (v.state) {
    case 'idle': {
      const T = d.to === AUTO ? true : sim.byId.get(d.to)
      if (!T) { d.reason = 'noTarget'; v.idleT = 0; break }
      d.reason = 'idle'
      if (d.buf.length) {
        v.idleT += dt
        if (d.buf.length >= S.vcap || v.idleT > 1.2) {
          v.cargo = d.buf.splice(0, S.vcap)
          for (const t of v.cargo) if (t !== TREASURE) d.cnt[MAT[t]]--
          planStops(sim, d)
          v.stopIdx = 0; v.state = v.stops.length ? 'go' : 'back'; v.idleT = 0
          emit(sim, { type: 'depart', carrier: d })
        }
      } else v.idleT = 0
      break
    }
    case 'go': {
      d.reason = 'moving'
      const T = sim.byId.get(v.stops[v.stopIdx].id)
      if (!T) { nextStop(v); break }
      const a = d.id * 2.4
      if (go(T.ix + Math.cos(a) * 1.1, T.iz + Math.sin(a) * 1.1 + 0.4)) { v.state = 'unload'; v.actT = 0.15 }
      break
    }
    case 'unload': {
      const stop = v.stops[v.stopIdx]
      const T = sim.byId.get(stop.id)
      d.reason = 'unloading'
      if (!T || !stop.items.length) { nextStop(v); break }
      if (v.actT > 0) break
      const t = stop.items[0]
      if (!takes(T, t)) { stop.items.shift(); v.cargo.splice(v.cargo.indexOf(t), 1); spill(sim, t, v.x, v.z); break }
      if (!room(T, t)) { d.reason = 'queueFull'; break }
      stop.items.shift(); v.cargo.splice(v.cargo.indexOf(t), 1)
      push(T, t)
      v.actT = (d.kind === 'carrier' ? 0.12 : 0.05) / b
      emit(sim, { type: 'give', fx: v.x, fz: v.z, fy: S.fly ? 2.2 : 0.9, node: T, item: t })
      break
    }
    case 'back': {
      d.reason = 'moving'
      const h = homeOf(d)
      if (go(h.x, h.z)) {
        v.state = 'idle'; v.idleT = 0; v.dir = Math.PI
        for (const t of v.cargo) push(d, t)
        v.cargo = []
      }
      break
    }
  }
}
function nextStop(v) {
  v.stopIdx++
  if (v.stopIdx >= v.stops.length) { v.state = 'back'; v.stops = []; v.stopIdx = 0 } else v.state = 'go'
}


// ---------------------------------------------------------------- drones: find waiting junk and free room by themselves

/** Places a drone may take items from: drone pads, hoppers, and the finished output of machines. */
function pickups(sim) {
  const out = []
  for (const d of sim.devs) {
    if (d.kind === 'drone' || isHopper(d) || d.kind === 'extractor') { if (d.buf.length) out.push({ d, list: d.buf, obuf: false, noOil: d.kind === 'hopper' }) } else if (d.mach && d.obuf.length) out.push({ d, list: d.obuf, obuf: true })
  }
  return out
}
/** Places a drone may deliver to: everything that turns items into something (dealers, decomposers, machines, depots). */
const isConsumer = (d) => d.proc || d.mach
function tierOf(T) { return T.mach ? 0 : T.kind === 'furnace' || T.kind === 'depot' ? 1 : T.kind === 'dealer' ? 3 : T.dispose ? 6 : 1 }   // the disposer only gets what nobody else wants
const droneTakes = (d, t) => t !== TREASURE && (MAT[t] >= NM || d.filter[MAT[t]])

/** The best job for a drone at (x, z): covers farthest pickup/delivery routes first (waste oil disposer always last). */
function findJob(sim, d, x, z) {
  let best = null; let bs = 1e9
  const dests = sim.devs.filter(isConsumer)
  for (const src of pickups(sim)) {
    const seen = new Set()
    for (const t of src.list) {
      if (seen.has(t) || !droneTakes(d, t) || (src.noOil && MAT[t] === 3)) continue
      seen.add(t)
      for (const T of dests) {
        if (T === src.d || !takes(T, t) || !room(T, t)) continue
        const dist = hyp(src.d.x - x, src.d.z - z) + hyp(T.ix - src.d.x, T.iz - src.d.z)
        const sc = (T.dispose ? 1e6 : 0) - dist
        if (sc < bs) { bs = sc; best = { src: src.d.id, obuf: src.obuf, type: t, dst: T.id } }
      }
    }
  }
  return best
}
/** Free room for one more item in a destination, counting what is already on its way. */
function freeFor(T, t) {
  if (!takes(T, t)) return 0
  if (T.mach) return Math.max(0, machLimit(T, MAT[t]) - T.cnt[MAT[t]] - T.incC[MAT[t]])
  return Math.max(0, T.cap - T.buf.length - T.inc)
}

function stepDrone(sim, d, dt) {
  const v = d.v; const S = SPEC.drone
  const b = devBoost(sim, d)
  const speed = S.speed * b
  const busy = v.state !== 'idle'
  d.util += ((busy ? 1 : 0) - d.util) * Math.min(1, dt / 12)
  v.actT -= dt
  const release = () => { const T = v.job && sim.byId.get(v.job.dst); if (T) unreserve(T, v.job.type, v.job.res || 0); if (v.job) v.job.res = 0 }
  const plan = () => {
    // first deliver what is still on board, then look for new work
    if (v.cargo.length) {
      const t = v.cargo[0]
      let T = null; let bs = 1e9
      for (const e of sim.devs) if (isConsumer(e) && takes(e, t) && room(e, t)) { const sc = (e.dispose ? 1e6 : 0) - hyp(e.ix - v.x, e.iz - v.z); if (sc < bs) { bs = sc; T = e } }
      if (T) { v.job = { dst: T.id, type: t, res: 0 }; v.state = 'toDst'; return true }
      return false
    }
    const job = findJob(sim, d, v.x, v.z)
    if (!job) return false
    const T = sim.byId.get(job.dst)
    job.res = Math.min(devVcap(d), freeFor(T, job.type) || 1)
    reserve(T, job.type, job.res)
    v.job = job; v.state = 'toSrc'
    emit(sim, { type: 'depart', carrier: d })
    return true
  }
  switch (v.state) {
    case 'idle': {
      d.reason = 'idle'
      v.scanT -= dt
      if (v.scanT <= 0) { v.scanT = 0.5; if (!plan()) d.reason = v.cargo.length ? 'noAccept' : 'idle' }
      break
    }
    case 'toSrc': {
      d.reason = 'moving'
      const src = sim.byId.get(v.job.src)
      if (!src) { release(); v.job = null; v.state = 'back'; break }
      if (moveTo(v, src.x + 0.4, src.z - 0.4, speed, dt)) { v.state = 'load'; v.actT = 0.15 }
      break
    }
    case 'load': {
      d.reason = 'loading'
      if (v.actT > 0) break
      const src = sim.byId.get(v.job.src); const T = sim.byId.get(v.job.dst)
      const list = src ? (v.job.obuf ? src.obuf : src.buf) : []
      const k = list.indexOf(v.job.type)
      if (src && T && k >= 0 && v.cargo.length < v.job.res) {
        const t = v.job.obuf ? list.splice(k, 1)[0] : takeAt(src, k)
        v.cargo.push(t); v.actT = S.load / b
        emit(sim, { type: 'droneLoad', drone: d, node: src, item: t })
        break
      }
      // loaded what there was: give back the room that was kept but not used
      if (T) unreserve(T, v.job.type, v.job.res - v.cargo.length)
      v.job.res = v.cargo.length
      if (!v.cargo.length) { v.job = null; v.state = 'idle'; v.scanT = 0.2; break }
      v.state = 'toDst'
      break
    }
    case 'toDst': {
      d.reason = 'moving'
      const T = sim.byId.get(v.job.dst)
      if (!T) { v.job = null; if (!plan()) v.state = 'back'; break }
      const a = d.id * 2.4
      if (moveTo(v, T.ix + Math.cos(a) * 1.1, T.iz + Math.sin(a) * 1.1 + 0.4, speed, dt)) { v.state = 'unload'; v.actT = 0.15 }
      break
    }
    case 'unload': {
      d.reason = 'unloading'
      const T = sim.byId.get(v.job.dst)
      if (v.actT > 0) break
      const t = v.cargo[0]
      if (T && t != null && takes(T, t) && (v.job.res > 0 || room(T, t))) {
        if (v.job.res > 0) { unreserve(T, t, 1); v.job.res-- }
        if (room(T, t)) {
          v.cargo.shift(); push(T, t); v.actT = S.load / b
          emit(sim, { type: 'give', fx: v.x, fz: v.z, fy: 2.2, node: T, item: t })
          break
        }
      }
      release()
      v.job = null
      if (!plan()) { v.state = v.cargo.length ? 'back' : 'idle'; v.scanT = 0.3; if (!v.cargo.length) v.state = 'back' }
      break
    }
    case 'back': {
      d.reason = 'moving'
      v.scanT -= dt
      if (v.scanT <= 0) { v.scanT = 0.5; if (plan()) break }
      const h = homeOf(d)
      if (moveTo(v, h.x, h.z, speed, dt)) {
        v.state = 'idle'; v.dir = Math.PI; v.scanT = 0.5
        for (const t of v.cargo) push(d, t)
        v.cargo = []
      }
      break
    }
  }
}

// ---------------------------------------------------------------- oil extractors: drain the oil that clogs a hopper

function stepExtractor(sim, d, dt) {
  const S = SPEC.extractor
  const H = sim.byId.get(d.src)
  d.t -= dt * devBoost(sim, d)
  let moved = false
  if (H && d.buf.length < S.cap && d.t <= 0) {
    const k = H.buf.findIndex((t) => MAT[t] === 3)
    if (k >= 0) { const t = takeAt(H, k); push(d, t); d.t = S.rate; moved = true; emit(sim, { type: 'extract', node: d, from: H, item: t }) }
  }
  d.util += ((moved || (H && d.t > 0 && d.buf.length < S.cap) ? 1 : 0) - d.util) * Math.min(1, dt / 12)
  const out = sim.devs.some((b) => isBelt(b) && b.from === d.id) || sim.devs.some((e) => e.kind === 'drone')
  d.reason = !H ? 'noHopper' : d.buf.length >= S.cap ? (out ? 'queueFull' : 'noTarget') : H.cnt[3] ? 'working' : 'idle'
}

// ---------------------------------------------------------------- belts

function stepBelt(sim, d, dt) {
  const B = SPEC[d.kind]
  const T = sim.byId.get(d.to)
  const sp = B.speed * devBoost(sim, d)
  const stepDist = sp * dt
  const items = d.items   // front of the belt first
  let moved = false
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const lim = i === 0 ? d.len : items[i - 1].d - B.gap
    const nd = Math.min(it.d + stepDist, lim)
    if (nd > it.d + 1e-5) { it.d = nd; moved = true }
  }
  let blocked = false
  let safety = 0
  while (items.length && items[0].d >= d.len - 1e-3 && safety++ < 16) {
    const t = items[0].t
    if (T && !takes(T, t)) { items.shift(); spill(sim, t, d.x2, d.z2); moved = true }
    else if (T && room(T, t)) { items.shift(); push(T, t); moved = true; emit(sim, { type: 'beltOut', node: T, item: t }) }
    else { blocked = true; break }
    // advance remaining items slightly if we have high speed (> gap per tick)
    if (stepDist > B.gap) {
      for (let i = 0; i < items.length; i++) {
        const lim = i === 0 ? d.len : items[i - 1].d - B.gap
        items[i].d = Math.min(items[i].d + B.gap, lim)
      }
    }
  }
  const maxPull = Math.max(1, Math.min(8, Math.ceil(stepDist / B.gap)))
  for (let p = 0; p < maxPull; p++) {
    if (!T) break
    const tail = items.length ? items[items.length - 1].d : d.len
    if (items.length && tail < B.gap) break
    let t = -1
    if (d.from) {
      const H = sim.byId.get(d.from)
      if (H) { const k = H.buf.findIndex((x) => takes(d, x) && !(H.kind === 'hopper' && MAT[x] === 3)); if (k >= 0) t = takeAt(H, k) }
    } else if (d.buf.length) t = takeAt(d, 0)
    if (t < 0) break
    const pos = p === 0 ? 0 : Math.max(0, Math.min(stepDist - p * B.gap, tail - B.gap))
    items.push({ t, d: pos }); moved = true
  }
  d.util += ((moved ? 1 : 0) - d.util) * Math.min(1, dt / 12)
  d.reason = !T ? 'noTarget' : moved ? 'working' : blocked ? 'queueFull' : 'idle'
  d.moving = moved
}

// ---------------------------------------------------------------- junk cannons

function stepCannon(sim, d, dt) {
  const C = SPEC[d.kind]
  d.cool -= dt * devBoost(sim, d)
  for (let i = d.shots.length - 1; i >= 0; i--) {
    const s = d.shots[i]
    s.t -= dt
    if (s.t > 0) continue
    d.shots.splice(i, 1)
    const T = sim.byId.get(s.to)
    if (T) { unreserve(T, s.type, 1); push(T, s.type); emit(sim, { type: 'land', node: T, item: s.type }) } else spill(sim, s.type, d.x, d.z)
    // (a volley is several shots that leave together)
  }
  const T = sim.byId.get(d.to)
  let fired = false
  if (!T) d.reason = 'noTarget'
  else if (!d.buf.length) d.reason = 'idle'
  else if (d.cool <= 0) {
    const k = d.buf.findIndex((t) => takes(T, t))
    if (k < 0) { spill(sim, takeAt(d, 0), d.x, d.z) } else if (room(T, d.buf[k])) {
      // a volley: up to `batch` pieces leave together, so a launcher keeps up with a crane
      const dist = hyp(T.ix - d.x, T.iz - d.z)
      d.dir = Math.atan2(T.ix - d.x, T.iz - d.z)
      for (let n = 0; n < (C.batch || 1); n++) {
        const j = d.buf.findIndex((x) => takes(T, x) && room(T, x))
        if (j < 0) break
        const t = takeAt(d, j)
        const dur = 0.8 + dist / 45 + n * 0.06
        reserve(T, t, 1)
        d.shots.push({ t: dur, type: t, to: T.id })
        emit(sim, { type: 'shot', from: d, node: T, item: t, dur, n })
      }
      d.cool = C.rate
      fired = true
      d.reason = 'working'
    } else d.reason = 'queueFull'
  } else d.reason = 'working'
  d.util += ((fired || (d.buf.length && d.reason === 'working') ? 1 : 0) - d.util) * Math.min(1, dt / 12)
}

// ---------------------------------------------------------------- cranes

function stepCrane(sim, d, dt) {
  const C = SPEC[d.kind]
  const T = sim.byId.get(d.to)
  const k = devBoost(sim, d)
  d.t -= dt * k
  const working = d.st !== 'idle'
  d.util += ((working ? 1 : 0) - d.util) * Math.min(1, dt / 12)
  switch (d.st) {
    case 'idle': {
      d.aim += (0 - d.aim) * Math.min(1, dt * 4)
      if (!T) { d.reason = 'noTarget'; break }
      const mask = maskFor(sim, d)
      if (!mask) { d.reason = 'noAccept'; break }
      d.scanT -= dt
      if (d.scanT > 0) break
      d.scanT = 0.5
      const reach = devReach(d, sim)
      const M = craneMountain(sim, d.x, d.z, mask, reach)
      if (!M) { d.reason = craneMountain(sim, d.x, d.z, ALL, reach) ? 'noItems' : 'noReach'; d.m = -1; break }
      d.m = M.i; d.st = 'grab'; d.t = 0.45; d.reason = 'sucking'
      d.dir = Math.atan2(M.x - d.x, M.z - d.z)
      break
    }
    case 'grab': {
      d.reason = 'sucking'
      if (d.t > 0) break
      const M = sim.mountains[d.m]
      const mask = maskFor(sim, d)
      if (mask && M) {
        for (let i = 0; i < C.scoop; i++) {
          const it = pickItem(M, mask, d.x, d.z)
          if (!it) break
          d.hold.push(it.type)
          sim.stats.picked++
          emit(sim, { type: 'pick', m: M.i, idx: it.idx, item: it.type, by: d, crane: true, gone: it.gone })
          if (it.type === TREASURE) { sim.treasure = 'transit'; sim.treasureT = 0; emit(sim, { type: 'vacTreasure', vac: d }) }
        }
        afterRemoval(sim, M)
      }
      if (!d.hold.length) { d.st = 'idle'; d.scanT = 0.3; break }
      d.st = 'swing'; d.t = 0.75
      break
    }
    case 'swing': {
      d.reason = 'moving'
      d.aim = Math.min(1, 1 - d.t / 0.75)
      if (d.t <= 0) { d.st = 'drop'; d.t = 0; d.aim = 1 }
      break
    }
    case 'drop': {
      d.reason = 'dropping'
      if (!d.hold.length) { d.st = 'back'; d.t = 0.75; break }
      if (d.t > 0) break
      const t = d.hold[0]
      if (!T || !takes(T, t)) { d.hold.shift(); spill(sim, t, d.x, d.z); break }
      if (!room(T, t)) { d.reason = 'queueFull'; break }
      d.hold.shift(); push(T, t); d.t = 0.06
      emit(sim, { type: 'give', fx: d.x + (T.ix - d.x) * 0.6, fz: d.z + (T.iz - d.z) * 0.6, fy: 2.6, node: T, item: t })
      break
    }
    case 'back': {
      d.reason = 'moving'
      d.aim = Math.max(0, d.t / 0.75)
      if (d.t <= 0) { d.st = 'idle'; d.scanT = 0; d.aim = 0 }
      break
    }
  }
}

// ---------------------------------------------------------------- robot vacuums

function nearestMountainWith(sim, v, mask) {
  let best = -1; let bd = 1e9
  for (const M of sim.mountains) {
    if (!M.unlocked || !mountainHas(M, mask)) continue
    const d = hyp(M.x - v.x, M.z - v.z)
    if (d < bd) { bd = d; best = M.i }
  }
  return best
}

/** Keeps a vacuum on a mountain that still has what it collects; otherwise picks the nearest open one. */
function retarget(sim, v, mask) {
  const M = sim.mountains[v.m]
  if (M && M.unlocked && mountainHas(M, mask)) return true
  const m = nearestMountainWith(sim, v, mask)
  if (m < 0) return false
  if (M && m !== v.m) emit(sim, { type: 'vacMove', vac: v, from: v.m, to: m })
  v.m = m
  return true
}

function pickAutoVacTarget(sim, v) {
  let best = null; let bs = 1e9
  const seen = new Set()
  for (const t of v.cargo) {
    if (t === TREASURE) continue
    if (seen.has(t)) continue
    seen.add(t)
    const T = bestImportantTarget(sim, t, v.x, v.z)
    if (!T) continue
    const s = importantTier(T) * 10000 + hyp(T.ix - v.x, T.iz - v.z)
    if (s < bs) { bs = s; best = T }
  }
  if (!best && v.cargo.includes(TREASURE)) best = sim.devs[1]
  return best
}

function stepVac(sim, v, dt) {
  const S = SPEC[v.kind]
  const b = devBoost(sim, v)
  const auto = v.to === AUTO
  let T = auto ? sim.byId.get(v.autoDst) : sim.byId.get(v.to)
  if (auto && v.cargo.length) {
    if (!T || !v.cargo.some((t) => takes(T, t) && room(T, t))) {
      T = pickAutoVacTarget(sim, v)
      v.autoDst = T ? T.id : 0
    }
  }
  const mask = maskFor(sim, v)
  const M = sim.mountains[v.m]
  const working = v.st === 'toM' || v.st === 'suck' || v.st === 'toT' || (v.st === 'drop' && v.reason !== 'queueFull')
  v.util += ((working ? 1 : 0) - v.util) * Math.min(1, dt / 12)
  v.actT -= dt
  if (!auto && !T) { v.reason = 'noTarget'; if (v.st !== 'idle') { v.st = 'idle'; v.idleT = 0 } return }
  switch (v.st) {
    case 'idle': {
      v.idleT += dt
      if (v.idleT > 1) {
        v.idleT = 0
        if (v.cargo.length) { v.st = 'toT'; break }
        if (!mask) { v.reason = 'noAccept'; break }
        if (retarget(sim, v, mask)) { v.st = 'toM'; v.reason = 'moving' } else v.reason = 'noItems'
      }
      break
    }
    case 'toM': {
      v.reason = 'moving'
      if (mask && !(M && M.unlocked && mountainHas(M, mask)) && retarget(sim, v, mask)) break   // this pile is used up: on to the next one
      if (!mask || !M || !M.unlocked || !mountainHas(M, mask)) { v.st = v.cargo.length ? 'toT' : 'idle'; v.reason = mask ? 'noItems' : 'noAccept'; v.idleT = 0.6; if (!v.cargo.length && mask) emit(sim, { type: 'vacIdle', vac: v }); break }
      const dx = v.x - M.x; const dz = v.z - M.z
      const d = hyp(dx, dz) || 1
      const rr = M.curR + 0.9
      if (d <= rr + 0.3) { v.st = 'suck'; v.actT = 0.2; break }
      steerTo(sim, v, M.x + (dx / d) * rr, M.z + (dz / d) * rr, S.speed * b, dt, M.i)
      break
    }
    case 'suck': {
      v.reason = 'sucking'
      if (v.cargo.length >= S.vcap || !mask) { v.st = 'toT'; if (auto) v.autoDst = 0; break }
      if (v.actT <= 0) {
        const it = pickItem(M, mask, v.x, v.z)
        if (!it) { v.st = v.cargo.length ? 'toT' : 'idle'; v.idleT = 0.5; if (auto) v.autoDst = 0; break }
        v.cargo.push(it.type)
        sim.stats.picked++
        v.actT = 1 / (S.rate * b)
        emit(sim, { type: 'pick', m: M.i, idx: it.idx, item: it.type, by: v, gone: it.gone })
        if (it.type === TREASURE) { sim.treasure = 'transit'; sim.treasureT = 0; emit(sim, { type: 'vacTreasure', vac: v }) }
        // creep toward the shrinking pile
        const dx = v.x - M.x; const dz = v.z - M.z; const d = hyp(dx, dz) || 1; const rr = M.curR + 0.9
        if (d > rr + 0.3) moveTo(v, M.x + (dx / d) * rr, M.z + (dz / d) * rr, S.speed, 0.05)
        afterRemoval(sim, M)
      }
      break
    }
    case 'toT': {
      v.reason = 'moving'
      if (!T) { v.reason = 'queueFull'; break }
      const a = v.id * 1.9
      if (steerTo(sim, v, T.ix + Math.cos(a) * 1.3, T.iz + Math.sin(a) * 1.3, S.speed * b, dt)) { v.st = 'drop'; v.actT = 0.1 }
      break
    }
    case 'drop': {
      v.reason = 'dropping'
      if (!v.cargo.length) { v.autoDst = 0; v.st = 'toM'; if (mask && (!M || !mountainHas(M, mask)) && !retarget(sim, v, mask)) { v.st = 'idle'; v.idleT = 1 } break }
      if (!T) { v.st = 'toT'; break }
      if (hyp(T.ix - v.x, T.iz - v.z) > 3.2) { v.st = 'toT'; break }
      if (v.actT > 0) break
      if (auto) {
        const k = v.cargo.findIndex((t) => takes(T, t) && room(T, t))
        if (k < 0) { v.autoDst = 0; v.st = 'toT'; break }
        const t = v.cargo.splice(k, 1)[0]
        push(T, t)
        v.actT = (v.kind === 'omniVac' ? 0.04 : 0.1) / b
        emit(sim, { type: 'give', fx: v.x, fz: v.z, fy: 0.5, node: T, item: t })
        break
      }
      const t = v.cargo[0]
      if (!takes(T, t)) { v.cargo.shift(); spill(sim, t, v.x, v.z); break }
      if (!room(T, t)) { v.reason = 'queueFull'; break }
      v.cargo.shift(); push(T, t)
      v.actT = (v.kind === 'omniVac' ? 0.04 : 0.1) / b
      emit(sim, { type: 'give', fx: v.x, fz: v.z, fy: 0.5, node: T, item: t })
      break
    }
  }
}

// ---------------------------------------------------------------- blasting charges

function stepBlasts(sim, dt) {
  for (let i = sim.blasts.length - 1; i >= 0; i--) {
    const b = sim.blasts[i]
    b.t -= dt
    b.beep -= dt
    if (b.beep <= 0 && b.t > 0) { b.beep = b.t > 1 ? 0.5 : 0.18; emit(sim, { type: 'blastTick', b }) }
    if (b.t > 0) continue
    sim.blasts.splice(i, 1)
    const M = sim.mountains[b.m]
    const idxs = []
    let removed = 0
    if (M && M.remaining > 0) {
      const want = Math.atan2(b.z - M.z, b.x - M.x)
      const cand = []
      for (let j = 0; j < M.vn; j++) {
        if (!M.alive[j]) continue
        let da = Math.abs(M.ang[j] - want); if (da > Math.PI) da = 2 * Math.PI - da
        cand.push([da * 0.12 + M.jit[j], j])
      }
      cand.sort((p, q) => p[0] - q[0])
      const target = b.n || BLAST.n
      for (let q = 0; q < cand.length && removed < target; q++) {
        const j = cand[q][1]
        while (M.stock[j] > 0 && removed < target) {
          const gone = takeOff(M, j)
          removed++
          if (gone) idxs.push(j)
        }
      }
      sim.stats.blasted += removed
    }
    emit(sim, { type: 'blast', m: b.m, idxs, n: removed, x: b.x, z: b.z, molotov: !!b.molotov })
    if (M) afterRemoval(sim, M)
  }
}

// ---------------------------------------------------------------- player

function collide(sim, e, radius) {
  for (const M of sim.mountains) {
    if (M.curR <= 0 || !M.unlocked) continue
    const rr = M.curR * 0.92 + radius
    const dx = e.x - M.x; const dz = e.z - M.z; const d = hyp(dx, dz)
    if (d < rr && d > 0.001) { e.x = M.x + (dx / d) * rr; e.z = M.z + (dz / d) * rr }
  }
  for (const c of fixedOf(sim)) {
    if (c.soft) continue
    const rr = c.r + radius
    const dx = e.x - c.x; const dz = e.z - c.z; const d = hyp(dx, dz)
    if (d < rr && d > 0.001) { e.x = c.x + (dx / d) * rr; e.z = c.z + (dz / d) * rr }
  }
  for (const c of sim.devs) {
    const s = SPEC[c.kind].solid
    if (!s || c.fixed) continue
    const rr = s + radius
    const dx = e.x - c.x; const dz = e.z - c.z; const d = hyp(dx, dz)
    if (d < rr && d > 0.001) { e.x = c.x + (dx / d) * rr; e.z = c.z + (dz / d) * rr }
  }
  e.x = Math.min(BOUNDS.x1, Math.max(BOUNDS.x0, e.x)); e.z = Math.min(BOUNDS.z1, Math.max(BOUNDS.z0, e.z))
}

function foundTreasure(sim, how) {
  if (sim.treasure === 'found') return
  sim.treasure = 'found'
  sim.phase = 'found'
  sim.courier.state = sim.courier.active ? 'return' : 'idle'
  emit(sim, { type: 'treasure', how })
}

/** Throws a molotov at the nearest open mountain within reach. Returns '' or why it could not. */
export function throwMolotov(sim) {
  if (sim.mats[6] <= 0) return 'noMolotov'
  const P = sim.player
  let best = null; let bd = MOLOTOV.reach
  for (const M of sim.mountains) {
    if (!M.unlocked || M.remaining <= 0) continue
    const d = hyp(M.x - P.x, M.z - P.z) - M.curR
    if (d < bd) { bd = d; best = M }
  }
  if (!best) return 'noMountain'
  sim.mats[6]--
  const a = Math.atan2(P.z - best.z, P.x - best.x)
  const x = best.x + Math.cos(a) * best.curR * 0.6; const z = best.z + Math.sin(a) * best.curR * 0.6
  sim.blasts.push({ x, z, m: best.i, t: MOLOTOV.flight, beep: 99, n: MOLOTOV.n, molotov: true })
  P.dir = Math.atan2(best.x - P.x, best.z - P.z)
  emit(sim, { type: 'molotovThrow', fx: P.x, fz: P.z, x, z, dur: MOLOTOV.flight })
  return ''
}

export function bagCap(sim) { return sim.pack2 ? PLAYER.packCap : sim.vacuum ? PLAYER.vacCap : PLAYER.handCap }
export function playerSpeed(sim) {
  return PLAYER.speed * (sim.boots2 ? PLAYER.boots2 : sim.boots ? PLAYER.boots : 1) * (1 + (sim.psi ? (sim.psi.lvSpd || 0) * PSI.spdStep : 0))
}

function bestPsiTarget(sim, type, x, z) {
  return bestImportantTarget(sim, type, x, z)
}

function psiAcceptMask(sim) {
  const mask = [0, 0, 0, 0]
  const sample = [0, 2, 4, 6]   // representative junk item type for each material 0..3
  for (const p of sim.devs) {
    if (importantTier(p) >= 99) continue
    for (let m = 0; m < NM; m++) {
      if (!p.acc[m]) continue
      if (m === 3 && p.kind === 'hopper') continue
      if (m === 3 && !sim.psi.overdrive && p.kind !== 'decL' && p.kind !== 'hopper2') continue
      if (!room(p, sample[m])) continue
      mask[m] = 1
    }
  }
  return mask
}

/** Psychokinesis step. Returns true if manual psychokinesis consumed Space this frame. */
function stepPsi(sim, input, dt) {
  const psi = sim.psi
  if (!psi.unlocked) { psi.active = false; psi.beamM = -1; return false }
  const P = sim.player
  const maxE = psiMaxEnergy(sim)
  const reach = psiReach(sim)
  let nearM = null; let bd = 1e9
  for (const M of sim.mountains) {
    if (!M.unlocked || mountainEmpty(M)) continue
    const d = hyp(P.x - M.x, P.z - M.z) - M.curR
    if (d <= reach && d < bd) { bd = d; nearM = M }
  }
  if (!psi.auto) {
    // Once drained, stays on cooldown until Curse Energy fully refills to MAX
    if (psi.exhausted && psi.energy >= maxE - 1e-4) { psi.energy = maxE; psi.exhausted = false }
  }
  const wants = psi.auto
    ? !!nearM
    : !!nearM && (input.action || input.actionPressed) && psi.energy > 0 && !psi.exhausted

  if (!wants) {
    psi.active = false; psi.beamM = -1; psi.acc = 0
    psi.energy = Math.min(maxE, psi.energy + psiRegen(sim) * dt)
    if (psi.exhausted && psi.energy >= maxE - 1e-4) { psi.energy = maxE; psi.exhausted = false }
    return false
  }

  psi.active = true
  psi.beamM = nearM.i
  if (psi.auto) {
    psi.energy = maxE
  } else {
    psi.energy -= dt
    if (psi.energy <= 0) { psi.energy = 0; psi.exhausted = true }
  }

  psi.acc = Math.min(8, (psi.acc || 0) + psiRate(sim) * dt)
  while (psi.acc >= 1 && !mountainEmpty(nearM)) {
    const mask = psiAcceptMask(sim)
    if (!mask[0] && !mask[1] && !mask[2] && !mask[3]) { psi.acc = 1; break }
    const it = pickItem(nearM, mask, P.x, P.z, 0.35)
    if (!it) { psi.acc = 0; break }
    psi.acc -= 1
    sim.stats.picked++
    if (!psi.auto) P.dir = Math.atan2(nearM.x - P.x, nearM.z - P.z)
    if (it.type === TREASURE) {
      emit(sim, { type: 'pick', m: nearM.i, idx: it.idx, item: it.type, by: P, player: true, gone: true })
      foundTreasure(sim, 'self')
      afterRemoval(sim, nearM)
      break
    }
    const T = bestPsiTarget(sim, it.type, P.x, P.z)
    if (T) {
      push(T, it.type)
      emit(sim, { type: 'psiPick', m: nearM.i, idx: it.idx, item: it.type, node: T, gone: it.gone })
    } else {
      spill(sim, it.type, nearM.x, nearM.z)
    }
    afterRemoval(sim, nearM)
  }
  return !psi.auto
}

/** input: { mx, mz (-1..1 world axes), action (held), actionPressed (this frame) } */
function stepPlayer(sim, input, dt) {
  const P = sim.player
  const l = hyp(input.mx, input.mz)
  P.moving = l > 0.1
  if (P.moving) {
    const k = (Math.min(1, l) / l) * playerSpeed(sim)
    P.x += input.mx * k * dt; P.z += input.mz * k * dt
    P.dir = Math.atan2(input.mx, input.mz)
    collide(sim, P, 0.45)
  }
  // what is near
  P.near = -1; let bd = 1e9
  for (const M of sim.mountains) {
    if (!M.unlocked || mountainEmpty(M)) continue
    const d = hyp(P.x - M.x, P.z - M.z) - M.curR
    if (d < 2.4 && d < bd) { bd = d; P.near = M.i }
  }
  // the inlet the player stands at: the nearest one that takes something from the bag, else simply the nearest
  let node = null; let nd = 1e9; let any = null; let ad = 1e9
  for (const d of sim.devs) {
    if (!isInlet(d)) continue
    const dist = hyp(P.x - d.ix, P.z - d.iz)
    if (dist >= d.zone) continue
    if (dist < ad) { ad = dist; any = d }
    if (dist < nd && sim.bag.some((t) => takes(d, t))) { nd = dist; node = d }
  }
  P.nearNode = (node || any) ? (node || any).id : 0

  // psychokinesis (if manual mode is active, it consumes Space until Curse Energy runs out, then falls back to normal picking)
  const psiUsedAction = stepPsi(sim, input, dt)

  // picking
  P.pickT -= dt
  P.sucking = false
  const cap = bagCap(sim)
  const pmask = [1, 1, 1, 0]   // oil cannot be carried by hand: only machines handle it
  if (!psiUsedAction && P.near >= 0 && (input.action || input.actionPressed)) {
    const M = sim.mountains[P.near]
    if (sim.vacuum) P.sucking = true
    const ready = sim.vacuum ? P.pickT <= 0 : (input.actionPressed && P.pickT <= PLAYER.handHold - PLAYER.handInterval) || P.pickT <= 0
    if (ready) {
      if (sim.bag.length >= cap) {
        if (input.actionPressed || sim.hintT <= 0) { emit(sim, { type: 'bagFull' }); sim.hintT = 1.5 }
        P.pickT = 0.3
      } else {
        const it = pickItem(M, pmask, P.x, P.z, 1.2)
        if (it) {
          sim.stats.picked++
          P.pickT = sim.vacuum ? 1 / PLAYER.vacRate : PLAYER.handHold
          P.dir = Math.atan2(M.x - P.x, M.z - P.z)
          emit(sim, { type: 'pick', m: M.i, idx: it.idx, item: it.type, by: P, player: true, gone: it.gone })
          if (it.type === TREASURE) foundTreasure(sim, 'self')
          else sim.bag.push(it.type)
          afterRemoval(sim, M)
        }
      }
    }
  }
  sim.hintT -= dt

  // handing over (automatic while standing in the zone)
  P.giveT -= dt
  if (P.giveT <= 0 && sim.bag.length && (node || any)) {
    const T = node || any
    const k = sim.bag.findIndex((t) => takes(T, t))
    if (k >= 0 && room(T, sim.bag[k])) {
      const t = sim.bag.splice(k, 1)[0]
      push(T, t)
      if (T.proc) sim.stats.given++; else sim.stats.fed++
      emit(sim, { type: 'give', fx: P.x, fz: P.z, fy: 1.1, node: T, item: t, player: true })
      P.giveT = sim.vacuum ? 0.07 : 0.14
    } else if (sim.hintT <= 0 && !P.moving) {
      const noWay = !T.proc && !T.acc[0] && !T.acc[1] && !T.acc[2]
      emit(sim, { type: k >= 0 ? 'queueFull' : noWay ? 'noRoute' : 'mismatch', node: T })
      sim.hintT = 2.5
    }
  }
}

function stepCourier(sim, dt) {
  const c = sim.courier
  if (!c.active) return
  const P = sim.player
  if (c.state === 'deliver') {
    const d = hyp(P.x - c.x, P.z - c.z)
    if (d < 1.5) { foundTreasure(sim, 'dealer'); c.state = 'return'; c.wait = 2.2 } else steerTo(sim, c, P.x, P.z, 9, dt)
    c.moving = true
  } else if (c.state === 'return') {
    c.wait = (c.wait || 0) - dt
    if (c.wait > 0) { c.moving = false; c.dir = Math.atan2(P.x - c.x, P.z - c.z); return }
    const home = DEALERS[c.dealer]
    c.moving = true
    if (steerTo(sim, c, home.hx, home.hz, 6, dt)) { c.active = false; c.state = 'idle'; c.moving = false }
  }
}

// ---------------------------------------------------------------- Loop 3+: AI Robot companion, Part-Time Workers, Robo-ization, AI Education & Blueprints

export function nearAiBot(sim) {
  return sim.loop >= 3 && sim.aiBot && hyp(sim.player.x - sim.aiBot.x, sim.player.z - sim.aiBot.z) < 3.4
}
export function wakeAiBot(sim) {
  if (sim.loop < 3 || !sim.aiBot || sim.aiBot.active) return false
  sim.aiBot.active = true
  sim.aiBot.st = 'toM'
  emit(sim, { type: 'aiWake' })
  return true
}

export function maxTotalWorkers(sim) {
  if (!sim.merchants) return MERCHANT.baseGlobalCap
  let ups = 0
  for (const m of sim.merchants) ups += Math.max(0, m.lv - 1)
  return MERCHANT.baseGlobalCap + Math.round(ups * MERCHANT.capPerLevelUp)
}
export function totalWorkerCount(sim) { return sim.workers ? sim.workers.length : 0 }
export function shopWorkerCount(sim, idx) {
  if (!sim.workers) return 0
  let n = 0
  for (const w of sim.workers) if (w.shop === idx) n++
  return n
}
export function aiEduLv(sim) { return sim.merchants && sim.merchants[4] ? sim.merchants[4].lv : 1 }
/** Promotion chance for a worker of level lv before 愛: the level's base rate plus the AI stall's education bonus. */
export function promoteChance(sim, lv = 1) {
  const base = MERCHANT.promoteByLv[Math.min(MERCHANT.promoteByLv.length - 1, Math.max(0, (lv | 0) - 1))]
  return Math.min(0.85, base + (aiEduLv(sim) - 1) * MERCHANT.aiEduPromoteStep)
}
export function workerLoveBonus(lv) {
  const i = Math.min(MERCHANT.loveBoostByLv.length - 1, Math.max(0, (lv | 0) - 1))
  return MERCHANT.loveBoostByLv[i]
}
export function workerPromoteCap(lv) {
  if (lv >= MERCHANT.maxLv) return 0
  const i = Math.min(MERCHANT.promoteCapByLv.length - 1, Math.max(0, (lv | 0) - 1))
  return MERCHANT.promoteCapByLv[i]
}
export function workerPromoteChance(sim, w) {
  if (!w || w.robo || w.lv >= MERCHANT.maxLv) return 0
  return Math.min(workerPromoteCap(w.lv), promoteChance(sim, w.lv) + (w.loveBoost || 0))
}
export function canGiftLove(sim, w) {
  if (sim.loop < 3 || !w || w.robo || w.lv >= MERCHANT.maxLv) return false
  if (!sim.psi || sim.psi.ai < 1) return false
  return workerPromoteChance(sim, w) < workerPromoteCap(w.lv) - 0.0005
}
export function giftLoveToWorker(sim, workerId) {
  if (sim.loop < 3 || !sim.workers) return false
  const w = sim.workers.find((x) => x.id === workerId)
  if (!canGiftLove(sim, w)) return false
  sim.psi.ai -= 1
  const cap = workerPromoteCap(w.lv)
  const base = promoteChance(sim, w.lv)
  const add = workerLoveBonus(w.lv)
  w.loveBoost = Math.min(Math.max(0, cap - base), (w.loveBoost || 0) + add)
  emit(sim, { type: 'workerLove', w, shop: w.shop, lv: w.lv, pct: Math.round(workerPromoteChance(sim, w) * 100), x: w.x, z: w.z })
  return true
}
export function maxHireLv(sim) {
  return Math.min(MERCHANT.maxHireLvCap, MERCHANT.baseHireLv + Math.floor((aiEduLv(sim) - 1) / 3))
}
export function hireLevel(sim, idx) {
  const m = sim.merchants && sim.merchants[idx]
  if (!m) return 1
  return Math.min(maxHireLv(sim), Math.max(1, m.lv))   // Lv 3 -> up to Lv 5 with AI Stall education!
}
export function hireCost(sim, idx) {
  return MERCHANT.hireCosts[hireLevel(sim, idx) - 1]
}
export function canHireWorker(sim, idx) {
  if (sim.loop < 3 || idx < 0 || idx > 4) return false
  if (totalWorkerCount(sim) >= maxTotalWorkers(sim)) return false
  const c = hireCost(sim, idx)
  if (!c) return false
  return sim.mats[0] >= c.mat && sim.mats[1] >= c.mat && sim.mats[2] >= c.mat && sim.psi.omoi >= c.omoi
}
export function roboCost(w) {
  if (!w || w.lv < 3) return null
  return MERCHANT.roboCost(w.lv)
}
export function canRoboizeWorker(sim, w) {
  if (sim.loop < 3 || !w || w.robo || w.lv < 3) return false
  const c = roboCost(w)
  return !!c && sim.roboMedals >= c.medals && sim.mats[0] >= c.mat && sim.mats[1] >= c.mat && sim.mats[2] >= c.mat
}
export function roboizeWorker(sim, workerId) {
  if (sim.loop < 3 || !sim.workers) return false
  const w = sim.workers.find((x) => x.id === workerId)
  if (!canRoboizeWorker(sim, w)) return false
  const c = roboCost(w)
  sim.roboMedals -= c.medals
  sim.mats[0] -= c.mat; sim.mats[1] -= c.mat; sim.mats[2] -= c.mat
  w.robo = true
  w.life = Infinity   // eternal life! Never expires, never promotes/evolves further.
  emit(sim, { type: 'workerRobo', w, shop: w.shop, lv: w.lv, x: w.x, z: w.z })
  return true
}
function workerHomeSpot(shop, slot) {
  if (shop === 3 || shop === 4) {
    const P = shop === 3 ? MYSTIC_POS : AI_STALL_POS
    const ring = Math.floor(slot / 6)
    const k = slot % 6
    const a = -0.3 + (k / 5) * (Math.PI + 0.6) + ring * 0.25
    const r = 3.0 + ring * 1.65
    return { x: P.hx + Math.cos(a) * r, z: P.hz + Math.sin(a) * r }
  }
  const D = DEALERS[shop]
  const off = ((slot % 10) - 4.5) * 0.52
  const row = Math.floor(slot / 10) * 0.9
  return { x: D.ix + off, z: D.iz + 0.8 + row }
}
export function hireWorker(sim, idx, opts = {}) {
  if (sim.loop < 3 || idx < 0 || idx > 4) return null
  if (totalWorkerCount(sim) >= maxTotalWorkers(sim)) return null
  const c = hireCost(sim, idx)
  if (!c) return null
  if (!opts.free) {
    if (!canHireWorker(sim, idx)) return null
    sim.mats[0] -= c.mat; sim.mats[1] -= c.mat; sim.mats[2] -= c.mat
    sim.psi.omoi -= c.omoi
  }
  const used = new Set(sim.workers.filter((w) => w.shop === idx).map((w) => w.slot))
  let slot = 0
  while (used.has(slot)) slot++
  const lv = hireLevel(sim, idx)
  const pos = workerHomeSpot(idx, slot)
  const w = {
    id: sim.nextWorkerId++, shop: idx, lv, robo: false, loveBoost: 0,
    x: pos.x, z: pos.z, dir: 0, moving: false,
    st: idx >= 3 ? 'ai' : 'toM', m: -1, cargo: [], grabAcc: 0,
    actT: idx === 3 ? 0.4 + (slot % 4) * 0.25 : idx === 4 ? 1.5 + (slot % 5) * 0.4 : 0,
    life: MERCHANT.shiftDur,
    maxLife: MERCHANT.shiftDur, slot,
  }
  sim.workers.push(w)
  emit(sim, { type: 'workerHire', w, shop: idx, lv, x: w.x, z: w.z })
  return w
}
export function hireWorkers(sim, idx, count = 5) {
  let n = 0
  for (let i = 0; i < count; i++) {
    if (!hireWorker(sim, idx)) break
    n++
  }
  return n
}
function promoteWorker(sim, w) {
  if (w.robo || w.lv >= MERCHANT.maxLv) return false
  w.lv = Math.min(MERCHANT.maxLv, w.lv + 1)
  w.loveBoost = 0   // owner, 2026-12-01: 愛 given before is used up by the promotion; the next chance starts from the new level's rate
  w.life = MERCHANT.shiftDur
  w.maxLife = MERCHANT.shiftDur
  sim.stats.promoted = (sim.stats.promoted || 0) + 1
  const first = sim.stats.promoted === 1
  const shop = sim.merchants[w.shop]
  const shopUp = w.lv > shop.lv
  if (shopUp) {
    shop.lv = w.lv
    if (w.shop < 3 && sim.devs[w.shop]) sim.devs[w.shop].cap = MERCHANT.caps[w.lv - 1]
    emit(sim, { type: 'merchantUp', idx: w.shop, lv: w.lv, x: shop.hx, z: shop.hz, first })
  }
  emit(sim, { type: 'workerPromote', w, shop: w.shop, lv: w.lv, x: w.x, z: w.z, first, shopUp })
  return true
}
const BP_ORDER = ['hyperCrane', 'hyperCannon', 'explosion', 'tank', 'psiBook']
function discoverBlueprint(sim, x, z) {
  const next = BP_ORDER.find((k) => !sim.blueprints[k])
  if (next) {
    sim.blueprints[next] = true
    if (next === 'psiBook') { sim.psi.omoi += 15; sim.psi.ai += 1 }
    emit(sim, { type: 'blueprint', id: next, x, z })
    return next
  }
  // All blueprints discovered: grant Curse Enhancement materials & research boost!
  sim.psi.omoi += 20
  sim.psi.ai += 1
  addResearch(sim, 10)
  emit(sim, { type: 'psiDrop', kind: 'ai', x, z })
  return 'bundle'
}
function addResearch(sim, pts) {
  if (!sim.research || sim.research.lv >= RESEARCH.maxLv || pts <= 0) return
  sim.research.prog += pts
  while (sim.research.lv < RESEARCH.maxLv && sim.research.prog >= sim.research.need) {
    sim.research.prog -= sim.research.need
    sim.research.lv++
    sim.research.need = RESEARCH.costFor(sim.research.lv)
    emit(sim, { type: 'researchUp', lv: sim.research.lv, x: MYSTIC_POS.hx, z: MYSTIC_POS.hz })
  }
}

/** AI robot multiplier: +1% per robo-medal earned (spent medals still count). */
export const aiBotBoost = (sim) => 1 + MERCHANT.aiBotPerMedal * (sim.medalsEarned || 0)
function stepAiBot(sim, dt) {
  const A = sim.aiBot
  if (sim.loop < 3 || !A || !A.active) return
  // owner, 2026-12-01: every robo-medal ever made at the AI stall makes the AI robot 1% better at carrying, moving and handling
  const b = aiBotBoost(sim)
  const speed = playerSpeed(sim) * b
  const cap = Math.round(bagCap(sim) * b)
  const pickInterval = (sim.vacuum ? 1 / PLAYER.vacRate : PLAYER.handHold) / b
  const giveInterval = (sim.vacuum ? 0.07 : 0.14) / b
  const pmask = [1, 1, 1, 0]
  A.actT -= dt
  A.moving = false
  A.sucking = false
  if (A.st === 'toM' || A.st === 'idle') {
    let M = sim.mountains[A.m]
    if (!M || !M.unlocked || !mountainHas(M, pmask)) {
      let best = -1; let bd = 1e9
      for (const N of sim.mountains) {
        if (!N.unlocked || !mountainHas(N, pmask)) continue
        const dd = hyp(N.x - A.x, N.z - A.z)
        if (dd < bd) { bd = dd; best = N.i }
      }
      A.m = best
      M = sim.mountains[A.m]
    }
    if (!M) { if (A.cargo.length) A.st = 'toT'; else A.st = 'idle'; return }
    const dx = A.x - M.x; const dz = A.z - M.z
    const d = hyp(dx, dz) || 1; const rr = M.curR + 1.0
    if (d <= rr + 0.4) { A.st = 'suck'; A.actT = Math.min(A.actT, 0.1) }
    else { A.moving = true; steerTo(sim, A, M.x + (dx / d) * rr, M.z + (dz / d) * rr, speed, dt, M.i) }
  } else if (A.st === 'suck') {
    const M = sim.mountains[A.m]
    if (A.cargo.length >= cap || !M || !M.unlocked || !mountainHas(M, pmask)) { A.st = A.cargo.length ? 'toT' : 'toM'; A.autoDst = 0; return }
    A.sucking = sim.vacuum
    A.dir = Math.atan2(M.x - A.x, M.z - A.z)
    if (A.actT <= 0) {
      const it = pickItem(M, pmask, A.x, A.z, 0.8)
      if (!it) { A.st = A.cargo.length ? 'toT' : 'toM'; A.autoDst = 0; return }
      sim.stats.picked++
      A.actT = pickInterval
      emit(sim, { type: 'pick', m: M.i, idx: it.idx, item: it.type, by: A, gone: it.gone })
      if (it.type === TREASURE) foundTreasure(sim, 'self')
      else A.cargo.push(it.type)
      afterRemoval(sim, M)
    }
  } else if (A.st === 'toT') {
    if (!A.cargo.length) { A.st = 'toM'; A.autoDst = 0; return }
    let T = sim.byId.get(A.autoDst)
    if (!T || !A.cargo.some((t) => takes(T, t) && room(T, t))) {
      T = null; let bs = 1e9
      for (const t of A.cargo) {
        const cand = bestImportantTarget(sim, t, A.x, A.z)
        if (!cand) continue
        const s = importantTier(cand) * 10000 + hyp(cand.ix - A.x, cand.iz - A.z)
        if (s < bs) { bs = s; T = cand }
      }
      A.autoDst = T ? T.id : 0
    }
    if (!T) return
    A.moving = true
    if (steerTo(sim, A, T.ix, T.iz + 0.3, speed, dt)) { A.st = 'drop'; A.actT = 0.05 }
  } else if (A.st === 'drop') {
    if (!A.cargo.length) { A.autoDst = 0; A.st = 'toM'; return }
    const T = sim.byId.get(A.autoDst)
    if (!T || hyp(T.ix - A.x, T.iz - A.z) > 3.2) { A.st = 'toT'; return }
    if (A.actT > 0) return
    const k = A.cargo.findIndex((t) => takes(T, t) && room(T, t))
    if (k < 0) { A.autoDst = 0; A.st = 'toT'; return }
    const t = A.cargo.splice(k, 1)[0]
    push(T, t)
    A.actT = giveInterval
    emit(sim, { type: 'give', fx: A.x, fz: A.z, fy: 1.0, node: T, item: t })
  }
}

function findRimSpot(sim, id, M, extra) {
  for (let k = 0; k < 28; k++) {
    const a = Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.24
    const o = { x: M.x + Math.cos(a) * (M.curR + extra), z: M.z + Math.sin(a) * (M.curR + extra) }
    if (!canPlace(sim, id, o)) return o
  }
  return null
}
function findFloorSpot(sim, id) {
  const F = floorRect(sim)
  for (let z = F.z0 + 3; z < F.z1 - 4; z += 6) {
    for (let x = F.x0 + 4; x < F.x1 - 3; x += 6) {
      if (!canPlace(sim, id, { x, z })) return { x, z }
    }
  }
  return null
}
export function autoWireDevice(sim, d) {
  if (d.kind === 'drone' || d.proc || isHopper(d) || isBelt(d) || d.kind === 'extractor') return false
  if (d.kind === 'autoCarrier' || d.kind === 'omniVac') return setTo(sim, d, AUTO)
  const cands = sim.devs.filter((T) => isInlet(T) && !canTarget(sim, d, T))
  if (!cands.length) return false
  if (d.mach) {
    const outCat = ITEM_TYPES[recipesOf(d.kind)[d.recipe].out].mat
    const fed = feederCounts(sim, d)
    const T = cands.filter((c) => c.acc[outCat]).sort((a, b) => (fed.get(a.id) || 0) - (fed.get(b.id) || 0))[0]
    return T ? setTo(sim, d, T.id) : false
  }
  // owner, 2026-12-01: spread the load. Within a tier, prefer the target fewest other devices already send to, then the nearest.
  const fed = feederCounts(sim, d)
  cands.sort((a, b) => importantTier(a) - importantTier(b) || (fed.get(a.id) || 0) - (fed.get(b.id) || 0) || hyp(a.ix - d.x, a.iz - d.z) - hyp(b.ix - d.x, b.iz - d.z))
  const T = cands.find((c) => c.acc[0] || c.acc[1] || c.acc[2] || c.acc[3]) || cands[0]
  return T ? setTo(sim, d, T.id) : false
}

/** Where a crane can drop what it grabs: a carrier / auto carrier / drone pad or a launcher within its reach. */
const isCranePartner = (T) => T.kind === 'carrier' || T.kind === 'autoCarrier' || T.kind === 'drone' || isCannon(T)
function cranePartner(sim, crane) {
  // least-used partner first (owner, 2026-12-01: cranes must not all pile onto the same carrier), then the nearest
  const fed = feederCounts(sim, crane)
  return sim.devs.filter((T) => isCranePartner(T) && !canTarget(sim, crane, T) && (T.kind === 'drone' || T.to))
    .sort((a, b) => (fed.get(a.id) || 0) - (fed.get(b.id) || 0) || hyp(a.ix - crane.x, a.iz - crane.z) - hyp(b.ix - crane.x, b.iz - crane.z))[0] || null
}
/** How many devices (other than `self`) already send to each device id. Belts are wired by position, so they do not count. */
function feederCounts(sim, self) {
  const m = new Map()
  for (const e of sim.devs) if (e !== self && e.to > 0 && !isBelt(e)) m.set(e.to, (m.get(e.to) || 0) + 1)
  return m
}
/**
 * Gives a crane somewhere to drop its junk: an existing partner in reach, or a new drone pad / launcher / carrier built beside it
 * (owner, 2026-12-01: shopkeepers must never leave a crane without a destination). Returns the partner or null.
 */
function ensureCranePartner(sim, crane) {
  const shared = cranePartner(sim, crane)
  // a free partner is used as it is; a partner already fed by another device is only the fallback when nothing new can be built
  let P = shared && !feederCounts(sim, crane).get(shared.id) ? shared : null
  if (!P) {
    const reach = devReach(crane, sim)
    for (const id of ['drone', 'cannon', 'carrier']) {
      const def = BUILDS.find((b) => b.id === id)
      if (!def || !buildVisible(sim, def) || buildCount(sim, id) >= buildMax(sim, def) || !canAfford(sim, buildCost(sim, def))) continue
      // try spots between the crane and the yard (south, +z), close enough for the crane to reach
      let o = null
      for (const r of [4.5, 6.5, 8.5]) {
        if (r > reach - 1) break
        for (let k = 0; k < 9 && !o; k++) {
          const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35
          const c = { x: crane.x + Math.sin(a) * r, z: crane.z + Math.cos(a) * r }
          if (!canPlace(sim, id, c)) o = c
        }
        if (o) break
      }
      if (!o) continue
      const r = build(sim, id, o)
      if (!r || r === true) continue
      if (id !== 'drone' && !autoWireDevice(sim, r)) { removeDev(sim, r); continue }   // a launcher / carrier that cannot deliver anywhere is no use
      if (canTarget(sim, crane, r)) { removeDev(sim, r); continue }
      P = r
      break
    }
  }
  if (!P) P = shared
  if (!P) return null
  setTo(sim, crane, P.id)
  return P
}

function runSilverSkill(sim, lv) {
  // 1) Fix unwired / noTarget / noAccept machines
  for (const d of sim.devs) {
    if (d.fixed || d.proc || isHopper(d) || isBelt(d) || d.kind === 'extractor' || d.kind === 'drone') continue
    if (!d.to || d.reason === 'noTarget' || d.reason === 'noAccept') {
      if (autoWireDevice(sim, d)) { emit(sim, { type: 'merchantSkill', idx: 0, x: d.x, z: d.z }); return }
    }
  }
  // 2) Reposition idle movable cranes onto an active open mountain
  const activeM = sim.mountains.filter((M) => M.unlocked && M.remaining > 0).sort((a, b) => b.remaining - a.remaining)[0]
  if (activeM) {
    for (const d of sim.devs) {
      if (isCrane(d) && (d.reason === 'noReach' || d.reason === 'noItems')) {
        const o = findRimSpot(sim, d.kind, activeM, 2.0)
        if (o && moveDev(sim, d, o)) { if (!ensureCranePartner(sim, d)) autoWireDevice(sim, d); emit(sim, { type: 'merchantSkill', idx: 0, x: d.x, z: d.z }); return }
      }
    }
  }
  // 3) Sweep stranded items from unwired pads/hoppers directly into valid consumers
  let moved = 0; const lim = 12 * (lv - 5)
  for (const d of sim.devs) {
    if (d.proc || d.mach || !d.buf.length || (d.to && d.reason === 'working')) continue
    for (let i = d.buf.length - 1; i >= 0 && moved < lim; i--) {
      const t = d.buf[i]
      const T = bestImportantTarget(sim, t, d.x, d.z)
      if (T) { takeAt(d, i); push(T, t); moved++ }
    }
    if (moved > 0) { emit(sim, { type: 'merchantSkill', idx: 0, x: d.x, z: d.z }); return }
  }
}

function runCopperSkill(sim) {
  // 1) Auto-infuse uncursed machines if player has unlocked Curse-Infuse and has enough 想い
  if (sim.psi.infuse) {
    const prio = ['furnace', 'hyperCrane', 'bigCrane', 'crane', 'hyperCannon', 'longCannon', 'decS', 'decC', 'decP', 'drone', 'autoCarrier', 'omniVac', 'cannon', 'press', 'decL', 'assembler', 'belt2', 'belt']
    for (const k of prio) {
      const d = sim.devs.find((e) => e.kind === k && !e.cursed)
      if (d && sim.psi.omoi >= infuseCostOf(d) && infuseDev(sim, d)) {
        emit(sim, { type: 'merchantSkill', idx: 1, x: d.x, z: d.z })
        return
      }
    }
  }
  // 2) Auto-build missing helpful machines if affordable & under max
  const activeM = sim.mountains.filter((M) => M.unlocked && M.remaining > 0).sort((a, b) => b.remaining - a.remaining)[0]
  const plan = ['decS', 'decC', 'decP', 'furnace', 'omniVac', 'hyperCrane', 'bigCrane', 'crane', 'autoCarrier', 'drone', 'robovac']
  for (const id of plan) {
    const def = BUILDS.find((b) => b.id === id)
    if (!def || !buildVisible(sim, def) || buildCount(sim, id) >= buildMax(sim, def) || !canAfford(sim, buildCost(sim, def))) continue
    let o = null
    if (def.place === 'none') o = {}
    else if (SPEC[id].floor || id === 'drone') o = findFloorSpot(sim, id)
    else if (activeM) o = findRimSpot(sim, id, activeM, id === 'crane' || id === 'bigCrane' || id === 'hyperCrane' ? 2.0 : 4.2)
    if (!o) continue
    const r = build(sim, id, o)
    if (r && r !== true) {
      if (isCrane(r)) {
        // a crane always comes with a carrier / launcher / drone to hand its junk to; without one, take it back (full refund)
        if (!ensureCranePartner(sim, r)) { removeDev(sim, r); continue }
      } else autoWireDevice(sim, r)
      emit(sim, { type: 'merchantSkill', idx: 1, x: r.x, z: r.z })
      return
    }
  }
}

function runPlasticSkill(sim, lv) {
  // Auto-blast unneeded open mountains (prefer cleared-threshold / non-mega mountains first; safely uncover mega mountain without losing treasure)
  const open = sim.mountains.filter((M) => M.unlocked && M.remaining > 0)
  if (!open.length) return
  const nonMega = open.filter((M) => M.i < MOUNTAINS.length - 1).sort((a, b) => a.remaining - b.remaining)
  const M = nonMega[0] || open[0]
  const blastN = [160, 360, 750, 1400, 2600][Math.min(4, lv - 6)]
  const maxSafe = M.treasureAlive ? Math.max(0, M.treasureRank - M.removed) : M.remaining
  const count = Math.min(blastN, maxSafe > 0 ? maxSafe : M.remaining)
  if (count <= 0) return
  const idxs = []
  let removed = 0
  for (let j = 0; j < M.vn && removed < count; j++) {
    if (!M.alive[j]) continue
    while (M.stock[j] > 0 && removed < count) {
      const gone = takeOff(M, j)
      removed++
      if (gone) idxs.push(j)
    }
  }
  sim.stats.blasted += removed
  emit(sim, { type: 'blast', m: M.i, idxs, n: removed, x: M.x, z: M.z + M.curR * 0.5, merchant: true })
  afterRemoval(sim, M)
}

function stepWorkers(sim, dt) {
  if (sim.loop < 3 || !sim.workers || !sim.workers.length) return
  const pChance = promoteChance(sim)
  for (let wi = sim.workers.length - 1; wi >= 0; wi--) {
    const w = sim.workers[wi]
    // All non-robo workers expire after shiftDur (even Lv 10); Robo-ized workers have eternal life & never evolve.
    if (!w.robo && Number.isFinite(w.life)) {
      w.life -= dt
      if (w.life <= 0) {
        if (w.lv < MERCHANT.maxLv && Math.random() < workerPromoteChance(sim, w)) {
          promoteWorker(sim, w)
        } else {
          for (const t of w.cargo) {
            if (t === TREASURE) { if (sim.treasure !== 'found') startCourier(sim, w.shop < 3 ? w.shop : 1) }
            else spill(sim, t, w.x, w.z)
          }
          emit(sim, { type: 'workerLeave', shop: w.shop, lv: w.lv, x: w.x, z: w.z })
          sim.workers.splice(wi, 1)
          continue
        }
      }
    }
    const li = Math.min(MERCHANT.maxLv, Math.max(1, w.lv)) - 1
    w.moving = false
    if (w.shop === 3) {
      // Curse Merchant Worker: Lv 1 lots of basic mats, Lv 2+ composites/circuits, Lv 4+ cores/love, Lv 6+ Blueprints & Research!
      const spot = workerHomeSpot(3, w.slot)
      if (hyp(w.x - spot.x, w.z - spot.z) > 0.25) {
        w.moving = true
        moveTo(w, spot.x, spot.z, 10, dt)
      } else {
        w.dir = Math.atan2(MYSTIC_POS.hx - w.x, MYSTIC_POS.hz - w.z)
        w.actT -= dt
        if (w.actT <= 0) {
          w.actT = MERCHANT.curseInterval[li]
          const amt = Math.max(2, Math.round(MERCHANT.curseMatAmt[li] / 3))
          sim.mats[0] += amt; sim.mats[1] += amt; sim.mats[2] += amt
          let rare = ''
          const made = [{ k: 'mats', n: amt }]   // what this cycle made, shown above the worker's head
          if (Math.random() < MERCHANT.curseOmoiChance[li]) { sim.psi.omoi += MERCHANT.curseOmoiAmt[li]; made.push({ k: 'omoi', n: MERCHANT.curseOmoiAmt[li] }) }
          if (w.lv >= 2 && Math.random() < MERCHANT.curseGoodsChance[li]) {
            const gSlot = 4 + Math.floor(Math.random() * 3)   // gear(4), circuit(5), molotov(6)
            sim.mats[gSlot] += w.lv >= 7 ? 2 : 1
            sim.stats.goods++
            rare = 'good'
            made.push({ k: 'good' + gSlot, n: w.lv >= 7 ? 2 : 1 })
          }
          if (w.lv >= 4 && Math.random() < MERCHANT.curseCoreChance[li]) {
            sim.mats[7] += 1   // core(7)
            sim.stats.goods++
            rare = 'core'
            made.push({ k: 'good7', n: 1 })
          }
          if (w.lv >= 4 && Math.random() < MERCHANT.curseLoveChance[li]) {
            sim.psi.ai += 1
            emit(sim, { type: 'psiDrop', kind: 'ai', x: w.x, z: w.z })
            rare = 'ai'
            made.push({ k: 'ai', n: 1 })
          }
          if (w.lv >= 6 && Math.random() < MERCHANT.curseBpChance[li]) {
            discoverBlueprint(sim, w.x, w.z)
            rare = 'bp'
            made.push({ k: 'bp', n: 1 })
          }
          emit(sim, { type: 'aiGen', x: w.x, z: w.z, lv: w.lv, rare, made, worker: w.id })
        }
        if (w.lv >= 6) addResearch(sim, MERCHANT.aiResearchRate[li] * dt)
      }
      continue
    }
    if (w.shop === 4) {
      // AI Stall Worker: continuously produces Robo-Medals for Robo-ization (+ research at Lv 6+)!
      const spot = workerHomeSpot(4, w.slot)
      if (hyp(w.x - spot.x, w.z - spot.z) > 0.25) {
        w.moving = true
        moveTo(w, spot.x, spot.z, 10, dt)
      } else {
        w.dir = Math.atan2(AI_STALL_POS.hx - w.x, AI_STALL_POS.hz - w.z)
        w.actT -= dt
        if (w.actT <= 0) {
          w.actT = MERCHANT.aiMedalInterval[li]
          sim.roboMedals += w.lv >= 8 ? 2 : 1
          sim.medalsEarned = (sim.medalsEarned || 0) + (w.lv >= 8 ? 2 : 1)
          emit(sim, { type: 'aiGen', x: w.x, z: w.z, lv: w.lv, rare: 'medal', made: [{ k: 'medal', n: w.lv >= 8 ? 2 : 1 }], worker: w.id })
        }
        if (w.lv >= 6) addResearch(sim, MERCHANT.aiResearchRate[li] * 0.4 * dt)
      }
      continue
    }
    // Shops 0..2: Part-Time Haul Worker (mountain -> stall)
    const speed = MERCHANT.workerSpeed[li]
    const batch = MERCHANT.workerBatch[li]
    const grabRate = MERCHANT.workerGrab[li]
    const prefMask = w.lv >= 4 ? [1, 1, 1, 0] : [w.shop === 0 ? 1 : 0, w.shop === 1 ? 1 : 0, w.shop === 2 ? 1 : 0, 0]
    const anyMask = [1, 1, 1, 0]
    const stall = sim.devs[w.shop]
    if (w.st === 'toM') {
      let M = sim.mountains[w.m]
      if (!M || !M.unlocked || (!mountainHas(M, prefMask) && !mountainHas(M, anyMask))) {
        let best = -1; let bd = 1e9
        for (const N of sim.mountains) {
          if (!N.unlocked || !mountainHas(N, prefMask)) continue
          const dd = hyp(N.x - w.x, N.z - w.z)
          if (dd < bd) { bd = dd; best = N.i }
        }
        if (best < 0) {
          for (const N of sim.mountains) {
            if (!N.unlocked || !mountainHas(N, anyMask)) continue
            const dd = hyp(N.x - w.x, N.z - w.z)
            if (dd < bd) { bd = dd; best = N.i }
          }
        }
        w.m = best; M = sim.mountains[w.m]
      }
      if (!M) { if (w.cargo.length) w.st = 'toShop'; continue }
      const dx = w.x - M.x; const dz = w.z - M.z
      const d = hyp(dx, dz) || 1; const rr = M.curR + 1.0
      if (d <= rr + 0.6) { w.st = 'grab'; w.grabAcc = 0 }
      else { w.moving = true; steerTo(sim, w, M.x + (dx / d) * rr, M.z + (dz / d) * rr, speed, dt, M.i) }
    } else if (w.st === 'grab') {
      const M = sim.mountains[w.m]
      if (w.cargo.length >= batch || !M || !M.unlocked || !mountainHas(M, anyMask)) {
        w.st = w.cargo.length ? 'toShop' : 'toM'
        continue
      }
      w.dir = Math.atan2(M.x - w.x, M.z - w.z)
      w.grabAcc += grabRate * dt
      const mask = mountainHas(M, prefMask) ? prefMask : anyMask
      while (w.grabAcc >= 1 && w.cargo.length < batch && !mountainEmpty(M)) {
        const it = pickItem(M, mask, w.x, w.z, 0.5)
        if (!it) { w.grabAcc = 0; break }
        w.grabAcc -= 1
        sim.stats.picked++
        if (it.gone) emit(sim, { type: 'pick', m: M.i, idx: it.idx, item: it.type, by: w, gone: true })
        if (it.type === TREASURE) {
          if (sim.treasure !== 'found') startCourier(sim, w.shop)
        } else {
          w.cargo.push(it.type)
        }
        afterRemoval(sim, M)
      }
      if (w.cargo.length >= batch) w.st = 'toShop'
    } else if (w.st === 'toShop') {
      if (!w.cargo.length) { w.st = 'toM'; continue }
      w.moving = true
      if (steerTo(sim, w, stall.ix, stall.iz + 0.5, speed, dt)) w.st = 'drop'
    } else if (w.st === 'drop') {
      if (!w.cargo.length) { w.st = 'toM'; continue }
      w.dir = Math.atan2(stall.x - w.x, stall.z - w.z)
      let shown = 0
      while (w.cargo.length) {
        const t = w.cargo.pop()
        if (takes(stall, t) && room(stall, t)) {
          push(stall, t)
        } else {
          const y = ITEM_TYPES[t].y
          for (let k = 0; k < 3; k++) sim.mats[k] += y[k]
          sim.stats.processed++
          rollPsiDrops(sim, 1, stall.ix, stall.iz, 1)
        }
        if (shown < 3) {
          shown++
          emit(sim, { type: 'workerDrop', fx: w.x, fz: w.z, node: stall, item: t })
        }
      }
      w.st = 'toM'
    }
  }
}

function stepTanks(sim, dt) {
  if (!sim.tanks || !sim.tanks.length) return
  const spd = PSI.tank.speed * Math.min(2.2, researchBoost(sim))
  for (const tk of sim.tanks) {
    tk.moving = false
    tk.cool -= dt
    tk.kick = Math.max(0, (tk.kick || 0) - dt * 3)
    let M = sim.mountains[tk.m]
    if (!M || !M.unlocked || M.remaining <= 0) {
      let best = -1; let bd = 1e9
      for (const N of sim.mountains) {
        if (!N.unlocked || N.remaining <= 0) continue
        const dd = hyp(N.x - tk.x, N.z - tk.z) - N.curR
        if (dd < bd) { bd = dd; best = N.i }
      }
      tk.m = best; M = sim.mountains[tk.m]
    }
    if (!M) continue
    const dx = tk.x - M.x; const dz = tk.z - M.z
    const d = hyp(dx, dz) || 1
    const wantR = M.curR + 7.5
    tk.turret = Math.atan2(M.x - tk.x, M.z - tk.z)
    if (d > wantR + 2.5) {
      tk.moving = true
      steerTo(sim, tk, M.x + (dx / d) * wantR, M.z + (dz / d) * wantR, spd, dt, M.i)
    } else {
      // Gently patrol around the mountain rim while shelling it
      const ang = Math.atan2(dz, dx) + 0.38 * dt
      tk.moving = true
      steerTo(sim, tk, M.x + Math.cos(ang) * wantR, M.z + Math.sin(ang) * wantR, spd * 0.45, dt, M.i)
    }
    if (tk.cool <= 0 && d <= wantR + 12) {
      tk.cool = PSI.tank.rate
      tk.kick = 1
      const power = Math.round(PSI.tank.blastN * researchBoost(sim))
      const maxSafe = M.treasureAlive ? Math.max(0, M.treasureRank - M.removed) : M.remaining
      const count = Math.min(power, maxSafe > 0 ? maxSafe : M.remaining)
      if (count > 0) {
        const idxs = []
        let removed = 0
        for (let j = 0; j < M.vn && removed < count; j++) {
          if (!M.alive[j]) continue
          while (M.stock[j] > 0 && removed < count) {
            const gone = takeOff(M, j)
            removed++
            if (gone) idxs.push(j)
          }
        }
        sim.stats.blasted += removed
        const sx = M.x + (Math.random() - 0.5) * M.curR * 0.7
        const sz = M.z + (Math.random() - 0.5) * M.curR * 0.7
        emit(sim, { type: 'tankBlast', tank: tk, m: M.i, idxs, n: removed, fx: tk.x, fz: tk.z, x: sx, z: sz })
        afterRemoval(sim, M)
      }
    }
  }
}

function stepMerchants(sim, dt) {
  if (sim.loop < 3 || !sim.merchants) return
  for (let idx = 0; idx < sim.merchants.length; idx++) {
    const M = sim.merchants[idx]
    // Shopkeepers always stay at their stalls (workers do the running!)
    M.x = M.hx; M.z = M.hz; M.moving = false
    if (M.lv < 4) continue
    // Lv 4+: shopkeepers passively produce materials right from their stalls (AI Stall crafts passive Robo-Medals!)
    const li = Math.min(MERCHANT.maxLv, M.lv) - 1
    if (idx === 4) {
      M.skillT -= dt
      if (M.skillT <= 0) {
        M.skillT = Math.max(3, 12 - M.lv)
        sim.roboMedals++
        sim.medalsEarned = (sim.medalsEarned || 0) + 1
        emit(sim, { type: 'aiGen', x: M.hx, z: M.hz, lv: M.lv, rare: 'medal' })
      }
      continue
    }
    const gen = MERCHANT.shopGenRate[li]
    if (gen > 0) {
      M.acc = (M.acc || 0) + gen * dt
      if (M.acc >= 1) {
        const n = Math.floor(M.acc)
        M.acc -= n
        if (idx === 3) {
          const each = Math.max(1, Math.round(n / 3))
          sim.mats[0] += each; sim.mats[1] += each; sim.mats[2] += each
        } else if (M.lv >= 6) {
          sim.mats[idx] += n
          const extra = Math.max(1, Math.floor(n / 2))
          sim.mats[(idx + 1) % 3] += extra; sim.mats[(idx + 2) % 3] += extra
        } else {
          sim.mats[idx] += n
        }
      }
    }
    // Lv 6+: Unique Shop Specialties (triggered from the stall)
    if (M.lv >= 6) {
      M.skillT -= dt
      if (idx === 3) {
        addResearch(sim, MERCHANT.aiResearchRate[li] * 0.5 * dt)
        M.aiT = (M.aiT || 0) - dt
        if (M.skillT <= 0) {
          M.skillT = 2.5
          sim.psi.omoi += [2, 5, 10, 18, 30][Math.min(4, M.lv - 6)]
          emit(sim, { type: 'merchantSkill', idx: 3, x: M.hx, z: M.hz })
        }
        if (M.aiT <= 0) {
          M.aiT = [16, 13, 10, 8, 6][Math.min(4, M.lv - 6)]
          sim.psi.ai += 1
          emit(sim, { type: 'psiDrop', kind: 'ai', x: M.hx, z: M.hz })
        }
      } else if (M.skillT <= 0) {
        if (idx === 0) { M.skillT = [6, 4.5, 3.2, 2.2, 1.4][Math.min(4, M.lv - 6)]; runSilverSkill(sim, M.lv) }
        else if (idx === 1) { M.skillT = [7, 5.2, 3.8, 2.6, 1.8][Math.min(4, M.lv - 6)]; runCopperSkill(sim) }
        else if (idx === 2) { M.skillT = [5, 3.8, 2.8, 1.9, 1.2][Math.min(4, M.lv - 6)]; runPlasticSkill(sim, M.lv) }
      }
    }
  }
}

// ---------------------------------------------------------------- the world

export function createSim(save, opts = {}) {
  const loop = Math.max(1, (save && save.loop) || opts.loop || 1)
  const sim = {
    t: 0,
    loop,
    mats: new Array(NS).fill(0),
    stage: 1,   // 1 first mountain only, 2 the next three, 3 everything
    bag: [],
    vacuum: false, boots: false, boots2: false, pack2: false, turbo: 0, boost: 1, blastN: 0,
    psi: { unlocked: false, energy: 0, exhausted: false, omoi: 0, ai: 0, lvDur: 0, lvPow: 0, lvRng: 0, lvSpd: 0, infuse: false, overdrive: false, auto: false, explosion: false, exCd: 0, pityAi: 0, active: false, beamM: -1, acc: 0 },
    aiBot: { active: false, x: AI_BOT_POS.x, z: AI_BOT_POS.z, dir: Math.PI, moving: false, sucking: false, st: 'idle', m: -1, cargo: [], actT: 0, autoDst: 0 },
    merchants: [
      ...DEALERS.map((p, i) => ({ idx: i, lv: 1, x: p.hx, z: p.hz, hx: p.hx, hz: p.hz, dir: 0.5, moving: false, m: -1, acc: 0, skillT: 2, aiT: 10, fxT: 0 })),
      { idx: 3, lv: 1, x: MYSTIC_POS.hx, z: MYSTIC_POS.hz, hx: MYSTIC_POS.hx, hz: MYSTIC_POS.hz, dir: 0.4, moving: false, m: -1, acc: 0, skillT: 2, aiT: 10, fxT: 0 },
      { idx: 4, lv: 1, x: AI_STALL_POS.hx, z: AI_STALL_POS.hz, hx: AI_STALL_POS.hx, hz: AI_STALL_POS.hz, dir: -0.4, moving: false, m: -1, acc: 0, skillT: 6, aiT: 10, fxT: 0 },
    ],
    workers: [],
    nextWorkerId: 1,
    tanks: [],
    nextTankId: 1,
    roboMedals: 0,
    medalsEarned: 0,
    blueprints: { hyperCrane: false, hyperCannon: false, explosion: false, tank: false, psiBook: false },
    research: { lv: 0, prog: 0, need: RESEARCH.costFor(0) },
    player: { x: SPAWN.x, z: SPAWN.z, dir: Math.PI, moving: false, sucking: false, pickT: 0, giveT: 0, near: -1, nearNode: 0 },
    mountains: MOUNTAINS.map((def, i) => makeMountain(def, i, loop)),
    devs: [], byId: new Map(), blasts: [],
    courier: { active: false, dealer: 0, x: 0, z: 0, state: 'idle' },
    treasure: 'buried', // buried | transit | courier | found
    treasureT: 0,
    phase: 'play', // play | found | boom
    stats: { picked: 0, given: 0, fed: 0, processed: 0, built: 0, manage: 0, rate: 0, blasted: 0, wired: 0, goods: 0, made: 0 },
    guides: {},
    events: [],
    nextId: 1,
    hintT: 0,
    dirty: true,
  }
  DEALERS.forEach((p, m) => addDev(sim, 'dealer', p.x, p.z, { mat: m }))
  if (save) applySave(sim, save)
  sim.boost = 1 + TURBO_STEP * sim.turbo
  for (const M of sim.mountains) updateCurR(M)
  refreshAccepts(sim)
  return sim
}

export function step(sim, input, dt) {
  sim.t += dt
  if (sim.dirty) refreshAccepts(sim)
  const before = sim.stats.processed
  stepPlayer(sim, input, dt)
  for (const d of sim.devs) {
    if (d.proc) stepProc(sim, d, dt)
    else if (d.mach) stepMach(sim, d, dt)
    else if (d.kind === 'drone') stepDrone(sim, d, dt)
    else if (d.v) stepCarrier(sim, d, dt)
    else if (isBelt(d)) stepBelt(sim, d, dt)
    else if (isCannon(d)) stepCannon(sim, d, dt)
    else if (isCrane(d)) stepCrane(sim, d, dt)
    else if (d.mobile) stepVac(sim, d, dt)
    else if (d.kind === 'extractor') stepExtractor(sim, d, dt)
    else if (isHopper(d)) {
      const c = clogged(d)
      if (c && !d.wasClogged) emit(sim, { type: 'clogged', node: d })
      d.wasClogged = c
      d.reason = c ? 'clogged' : d.buf.length >= d.cap ? 'queueFull' : !d.acc[0] && !d.acc[1] && !d.acc[2] ? 'noTarget' : d.buf.length ? 'working' : 'idle'
    }
  }
  if (sim.blasts.length) stepBlasts(sim, dt)
  if (sim.psi && sim.psi.exCd > 0) sim.psi.exCd = Math.max(0, sim.psi.exCd - dt)
  stepAiBot(sim, dt)
  stepWorkers(sim, dt)
  stepTanks(sim, dt)
  stepMerchants(sim, dt)
  stepCourier(sim, dt)
  // a treasure that a machine picked up must not get lost on a route that leads nowhere
  if (sim.treasure === 'transit') { sim.treasureT += dt; if (sim.treasureT > 30) startCourier(sim, 1) }
  sim.stats.rate += (((sim.stats.processed - before) / dt) * 60 - sim.stats.rate) * Math.min(1, dt / 10)
}

export function totalRemaining(sim) { return sim.mountains.reduce((a, M) => a + M.remaining, 0) }
export function totalItems(sim) { return sim.mountains.reduce((a, M) => a + M.n, 0) }
export function displayCount(sim, actual) { return actual * dispPerActual(sim.loop) }
export function nearButton(sim) { return hyp(sim.player.x - BUTTON_POS.x, sim.player.z - BUTTON_POS.z) < 2.6 }
export function nearMystic(sim) { return sim.loop >= 2 && hyp(sim.player.x - MYSTIC_POS.hx, sim.player.z - MYSTIC_POS.hz) < 3.4 }

// ---------------------------------------------------------------- save / load

const r1 = (v) => Math.round(v * 10) / 10

export function toSave(sim) {
  // Things in transit are credited so nothing is lost: the bag stays, everything inside machines is sold at the dealers' rate.
  const mats = sim.mats.slice()
  let transitTreasure = sim.treasure === 'transit' || sim.treasure === 'courier'
  const credit = (t) => {
    if (t === TREASURE) { transitTreasure = true; return }
    const it = ITEM_TYPES[t]; const sm = it.mat < NM ? it.mat : it.mat >= 8 ? it.mat - 8 : -1
    if (sm === 3) return
    if (sm >= 0) mats[sm] += Math.floor(it.y[sm] / 2); else mats[it.mat] += 1
  }
  if (sim.aiBot && sim.aiBot.cargo) for (const t of sim.aiBot.cargo) credit(t)
  if (sim.workers) for (const w of sim.workers) for (const t of w.cargo) credit(t)
  const index = new Map(); sim.devs.forEach((d, i) => index.set(d.id, i))
  const devs = []
  for (const d of sim.devs) {
    for (const t of d.buf) credit(t)
    if (d.obuf) for (const t of d.obuf) credit(t)
    if (d.v) for (const t of d.v.cargo) credit(t)
    if (d.cargo) for (const t of d.cargo) credit(t)
    if (d.hold) for (const t of d.hold) credit(t)
    if (d.items) for (const it of d.items) credit(it.t)
    if (d.shots) for (const s of d.shots) credit(s.type)
    if (d.fixed) { devs.push(0); continue }
    const o = { k: d.kind, x: r1(d.x), z: r1(d.z), n: d.no, f: d.filter[0] | (d.filter[1] << 1) | (d.filter[2] << 2) | (d.filter[3] << 3), p: d.paid, to: d.to === AUTO ? -1 : d.to > 0 && index.has(d.to) ? index.get(d.to) + 1 : 0 }
    if (isBelt(d)) { o.x = d.x; o.z = d.z; o.x2 = d.x2; o.z2 = d.z2 }
    if (d.mobile) o.m = d.m
    if (d.mach) o.r = d.recipe
    if (d.cursed) o.cu = 1
    devs.push(o)
  }
  const P = sim.psi
  return {
    v: 5, loop: sim.loop, t: Math.round(sim.t), mats, bag: sim.bag.slice(), vac: sim.vacuum ? 1 : 0, bt: sim.boots ? 1 : 0, bt2: sim.boots2 ? 1 : 0, pk2: sim.pack2 ? 1 : 0, tb: sim.turbo, bl: sim.blastN,
    psi: { u: P.unlocked ? 1 : 0, e: r1(P.energy), o: P.omoi, a: P.ai, d: P.lvDur, p: P.lvPow, r: P.lvRng, sp: P.lvSpd || 0, inf: P.infuse ? 1 : 0, ov: P.overdrive ? 1 : 0, au: P.auto ? 1 : 0, ex: P.explosion ? 1 : 0, pit: P.pityAi },
    ai: sim.aiBot ? { a: sim.aiBot.active ? 1 : 0, x: r1(sim.aiBot.x), z: r1(sim.aiBot.z) } : undefined,
    mr: sim.merchants ? sim.merchants.map((m) => m.lv) : undefined,
    wk: sim.workers && sim.workers.length ? sim.workers.map((w) => ({ s: w.shop, l: w.lv, t: w.robo ? -1 : r1(w.life), sl: w.slot, rb: w.robo ? 1 : 0, lb: w.loveBoost ? Math.round(w.loveBoost * 100) : 0 })) : undefined,
    tk: sim.tanks ? sim.tanks.length : 0,
    rm: sim.roboMedals || 0,
    me: sim.medalsEarned || 0,
    bp: sim.blueprints ? { ...sim.blueprints } : undefined,
    rs: sim.research ? { l: sim.research.lv, p: r1(sim.research.prog) } : undefined,
    devs,
    ms: sim.mountains.map((M) => {
      if (M.mult === 1) {
        const bits = new Uint8Array(Math.ceil(M.vn / 8))
        for (let j = 0; j < M.vn; j++) if (M.alive[j]) bits[j >> 3] |= 1 << (j & 7)
        return { u: M.unlocked ? 1 : 0, c: M.cleared ? 1 : 0, a: bytesToB64(bits) }
      }
      if (M.mult <= 255) {
        const u8 = new Uint8Array(M.vn)
        for (let j = 0; j < M.vn; j++) u8[j] = M.stock[j]
        return { u: M.unlocked ? 1 : 0, c: M.cleared ? 1 : 0, s1: bytesToB64(u8) }
      }
      const u8 = new Uint8Array(M.vn * 2)
      for (let j = 0; j < M.vn; j++) { u8[j * 2] = M.stock[j] & 255; u8[j * 2 + 1] = (M.stock[j] >> 8) & 255 }
      return { u: M.unlocked ? 1 : 0, c: M.cleared ? 1 : 0, s2: bytesToB64(u8) }
    }),
    tr: sim.treasure === 'found' ? 'found' : transitTreasure ? 'transit' : 'buried',
    st: { ...sim.stats, rate: 0 },
    gd: Object.keys(sim.guides || {}).filter((k) => sim.guides[k]),
    px: r1(sim.player.x), pz: r1(sim.player.z),
  }
}

function applySave(sim, s) {
  sim.t = s.t || 0
  sim.mats = Array.from({ length: NS }, (_, i) => Math.max(0, (s.mats[i] || 0) | 0))
  sim.bag = (s.bag || []).filter((t) => t >= 0 && t < JUNK_TYPES)
  sim.vacuum = !!s.vac; sim.boots = !!s.bt; sim.boots2 = !!s.bt2; sim.pack2 = !!s.pk2
  sim.turbo = Math.min(5, Math.max(0, s.tb | 0))
  sim.blastN = Math.max(0, s.bl | 0)
  if (s.psi) {
    const q = s.psi
    Object.assign(sim.psi, {
      unlocked: !!q.u, energy: Math.max(0, q.e || 0), omoi: Math.max(0, q.o | 0), ai: Math.max(0, q.a | 0),
      lvDur: Math.max(0, q.d | 0), lvPow: Math.max(0, q.p | 0), lvRng: Math.max(0, q.r | 0), lvSpd: Math.max(0, q.sp | 0),
      infuse: !!q.inf, overdrive: !!q.ov, auto: !!q.au, explosion: !!q.ex, exCd: 0, pityAi: Math.max(0, q.pit | 0),
    })
  }
  if (s.ai && sim.aiBot) {
    sim.aiBot.active = !!s.ai.a
    if (s.ai.x != null) sim.aiBot.x = s.ai.x
    if (s.ai.z != null) sim.aiBot.z = s.ai.z
    if (sim.aiBot.active) sim.aiBot.st = 'toM'
  }
  if (Array.isArray(s.mr) && sim.merchants) {
    s.mr.forEach((lv, i) => {
      if (!sim.merchants[i]) return
      const v = Math.min(MERCHANT.maxLv, Math.max(1, lv | 0))
      sim.merchants[i].lv = v
      if (i < 3 && sim.devs[i]) sim.devs[i].cap = MERCHANT.caps[v - 1]
    })
  }
  sim.roboMedals = Math.max(0, s.rm | 0)
  sim.medalsEarned = Math.max(sim.roboMedals, s.me | 0)   // saves from before 2026-12-01 count the medals on hand
  if (s.bp && sim.blueprints) Object.assign(sim.blueprints, { hyperCrane: !!s.bp.hyperCrane, hyperCannon: !!s.bp.hyperCannon, explosion: !!s.bp.explosion, tank: !!s.bp.tank, psiBook: !!s.bp.psiBook })
  if (Array.isArray(s.wk)) {
    for (const o of s.wk) {
      const shop = Math.min(4, Math.max(0, o.s | 0))
      const lv = Math.min(MERCHANT.maxLv, Math.max(1, o.l | 0))
      const slot = Math.max(0, o.sl | 0)
      const robo = !!o.rb
      const pos = workerHomeSpot(shop, slot)
      sim.workers.push({
        id: sim.nextWorkerId++, shop, lv, robo, loveBoost: Math.max(0, (o.lb | 0) / 100),
        x: pos.x, z: pos.z, dir: 0, moving: false,
        st: shop >= 3 ? 'ai' : 'toM', m: -1, cargo: [], grabAcc: 0,
        actT: shop >= 3 ? 0.5 : 0,
        life: robo ? Infinity : Math.max(1, o.t > 0 ? o.t : MERCHANT.shiftDur),
        maxLife: MERCHANT.shiftDur, slot,
      })
    }
  }
  const tkN = Math.min(3, Math.max(0, s.tk | 0))
  for (let i = 0; i < tkN; i++) spawnTank(sim)
  if (s.rs && sim.research) {
    sim.research.lv = Math.min(RESEARCH.maxLv, Math.max(0, s.rs.l | 0))
    sim.research.prog = Math.max(0, s.rs.p || 0)
    sim.research.need = RESEARCH.costFor(sim.research.lv)
  }
  const made = []
  ;(s.devs || []).forEach((o, i) => {
    if (!o) { made.push(sim.devs[i] || null); return }
    if (!SPEC[o.k] || o.k === 'dealer') { made.push(null); return }
    const d = addDev(sim, o.k, o.x, o.z, o)
    d.no = o.n || d.no
    d.filter = [o.f & 1, (o.f >> 1) & 1, (o.f >> 2) & 1, (o.f >> 3) & 1]
    d.paid = Array.from({ length: NS }, (_, k) => (Array.isArray(o.p) ? o.p[k] || 0 : 0))
    if (d.mach) d.recipe = Math.min(o.r | 0, recipesOf(d.kind).length - 1)
    if (d.mobile) d.m = o.m ?? -1
    if (o.cu) { d.cursed = true; if (d.kind === 'drone' || isHopper(d)) d.cap = SPEC[d.kind].cap * PSI.infuseDroneCapMult }
    made.push(d)
  })
  ;(s.devs || []).forEach((o, i) => {
    const d = made[i]
    if (!o || !d) return
    if (d.kind === 'drone') d.to = AUTO
    else if (o.to === -1 && (d.kind === 'autoCarrier' || d.kind === 'omniVac')) d.to = AUTO
    else if (o.to > 0 && made[o.to - 1] && !isBelt(d)) d.to = made[o.to - 1].id
  })
  s.ms.forEach((ms, i) => {
    const M = sim.mountains[i]
    if (!M) return
    M.unlocked = !!ms.u || i === 0
    M.cleared = !!ms.c
    M.remaining = 0; M.remBy = [0, 0, 0, 0]
    if (ms.s2) {
      const u8 = b64ToBytes(ms.s2)
      for (let j = 0; j < M.vn; j++) {
        const st = u8[j * 2] | (u8[j * 2 + 1] << 8)
        M.stock[j] = st; M.alive[j] = st > 0 ? 1 : 0
        if (st > 0) { M.remaining += st; M.remBy[MAT[M.types[j]]] += st }
      }
    } else if (ms.s1) {
      const u8 = b64ToBytes(ms.s1)
      for (let j = 0; j < M.vn; j++) {
        const st = u8[j]
        M.stock[j] = st; M.alive[j] = st > 0 ? 1 : 0
        if (st > 0) { M.remaining += st; M.remBy[MAT[M.types[j]]] += st }
      }
    } else if (ms.a) {
      const bits = b64ToBytes(ms.a)
      for (let j = 0; j < M.vn; j++) {
        const a = (bits[j >> 3] >> (j & 7)) & 1
        M.alive[j] = a; M.stock[j] = a ? M.mult : 0
        if (a) { M.remaining += M.mult; M.remBy[MAT[M.types[j]]] += M.mult }
      }
    }
    M.removed = M.n - M.remaining
  })
  sim.stage = sim.mountains[4].unlocked ? 3 : sim.mountains[1].unlocked ? 2 : 1
  const last = sim.mountains[sim.mountains.length - 1]
  sim.treasure = s.tr || 'buried'
  if (sim.treasure !== 'buried') last.treasureAlive = false
  if (sim.treasure === 'found') sim.phase = 'found'
  if (sim.treasure === 'transit') startCourier(sim, 1)
  Object.assign(sim.stats, s.st || {})
  if (Array.isArray(s.gd)) {
    for (const k of s.gd) sim.guides[k] = true
  } else {
    // Older saves before guides existed: treat already-built device types as seen
    for (const d of sim.devs) { const k = guideKeyOf(d.kind); if (k) sim.guides[k] = true }
    if (sim.blastN > 0) sim.guides.blast = true
    if (sim.psi && sim.psi.infuse) sim.guides.psiInfuse = true
    for (const w of sim.workers) { const ak = allyGuideKeyOf(w.shop); if (ak) sim.guides[ak] = true }
  }
  sim.player.x = s.px ?? SPAWN.x; sim.player.z = s.pz ?? SPAWN.z
  sim.events.length = 0
  sim.dirty = true
}

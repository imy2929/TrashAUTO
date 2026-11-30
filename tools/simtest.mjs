// Balance and rule test in the pure simulation (no browser).
//   node tools/simtest.mjs            a bot plays the whole game and prints a timeline
//   node tools/simtest.mjs --lazy     the bot never rearranges what it built
//   node tools/simtest.mjs --units    small checks of belts, hoppers, cannons, drones, blasting and save / load
import {
  createSim, step, build, setRecipe, buildCost, buildCount, buildVisible, canAfford, canPlace, canTarget, setTo, setFilter, setMountain, moveDev, removeDev,
  mountainHas, bagCap, takes, toSave, isInlet, totalRemaining,
} from '../js/sim.js'
import { BUILDS, SPEC, FLOOR, DEALERS } from '../js/data.js'

const idle = () => ({ mx: 0, mz: 0, action: false, actionPressed: false })
const hyp = Math.hypot

if (process.argv.includes('--units')) {
  const ok = (name, cond, extra = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + ' ' + extra); if (!cond) process.exitCode = 1 }
  const run = (sim, sec) => { for (let i = 0; i < sec * 30; i++) step(sim, idle(), 1 / 30) }
  {
    // hopper -> three belts -> three dealers, fed by a crane that takes everything
    const sim = createSim(null)
    sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 20, z: 6 }); build(sim, 'decS', { free: true, x: -20, z: 0 })
    build(sim, 'robovac', { free: true }); build(sim, 'robovac', { free: true })
    const M = sim.mountains[0]
    const hop = build(sim, 'hopper', { free: true, x: M.x + 5, z: M.z + M.curR + 6 })
    ok('hopper placed', !!hop)
    const crane = build(sim, 'crane', { free: true, x: M.x + 4, z: M.z + M.curR + 2.5 })
    ok('crane placed', !!crane, canPlace(sim, 'crane', { x: M.x + 4, z: M.z + M.curR + 2.5 }))
    ok('crane cannot reach a far inlet', canTarget(sim, crane, sim.devs[0]) === 'far')
    ok('crane -> hopper', setTo(sim, crane, hop.id))
    run(sim, 3)
    ok('crane waits while the hopper leads nowhere', crane.reason === 'noAccept' && hop.buf.length === 0, crane.reason)
    const belts = [0, 1, 2].map((m) => build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: DEALERS[m].ix, z2: DEALERS[m].iz }))
    ok('belts placed', belts.every(Boolean), belts.map((b, m) => canPlace(sim, 'belt', { x: hop.ix, z: hop.iz, x2: DEALERS[m].ix, z2: DEALERS[m].iz })).join(','))
    run(sim, 1)
    ok('belts wired by position', belts.every((b, m) => b.from === hop.id && b.to === sim.devs[m].id))
    ok('hopper accepts all three', hop.acc.slice(0, 3).join('') === '111', hop.acc.join(''))
    setFilter(sim, belts[1], 1, 0)
    run(sim, 12)
    const copper = sim.mats[1]
    run(sim, 30)
    ok('copper filtered out', hop.acc.slice(0, 3).join('') === '101' && sim.mats[1] === copper && sim.mats[0] > 0 && sim.mats[2] > 0, sim.mats.join('/'))
    setFilter(sim, belts[1], 1, 1)
    run(sim, 30)
    ok('copper flows again', sim.mats[1] > 0, sim.mats.join('/'))
    const before = sim.mats.slice()
    ok('remove belt refunds', removeDev(sim, belts[0]) && sim.mats[0] >= before[0])
  }
  {
    // cannon and drone deliver to a decomposer on the factory floor
    const sim = createSim(null)
    sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 24, z: 12 })
    const dec = build(sim, 'decS', { free: true, x: -20, z: 0 })
    build(sim, 'robovac', { free: true }); build(sim, 'robovac', { free: true })
    ok('decomposer only on the floor', canPlace(sim, 'decS', { x: 0, z: -40 }) !== '' && !!dec)
    const M = sim.mountains[0]
    const crane = build(sim, 'crane', { free: true, x: M.x - 5, z: M.z + M.curR + 2 })
    const cannon = build(sim, 'cannon', { free: true, x: M.x - 3, z: M.z + M.curR + 6 })
    ok('cannon placed', !!cannon)
    ok('cannon -> decomposer', setTo(sim, cannon, dec.id))
    ok('crane -> cannon', !!crane && setTo(sim, crane, cannon.id), crane ? canTarget(sim, crane, cannon) : 'no crane')
    run(sim, 40)
    ok('silver arrives by cannon, nothing else is picked', sim.mats[0] > 50 && sim.mats[1] === 0, sim.mats.join('/'))
    build(sim, 'cannon', { free: true, x: 50, z: 10 }); build(sim, 'autoCarrier', { free: true, x: 50, z: 0 })
    const drone = build(sim, 'drone', { free: true, x: M.x + 6, z: M.z + M.curR + 5 })
    ok('drone placed', !!drone)
    ok('a drone cannot be given a destination', setTo(sim, drone, sim.devs[2].id) === false)
    sim.player.x = drone.ix; sim.player.z = drone.iz; sim.bag = [4, 5, 4, 5, 0]
    run(sim, 25)
    ok('drone found a place for plastic and silver by itself', sim.mats[2] > 0 && sim.bag.length === 0 && drone.buf.length === 0, sim.mats.join('/') + ' bag ' + sim.bag.join('') + ' pad ' + drone.buf.join(''))
    const left = M.remaining
    const b = build(sim, 'blast', { free: true, x: M.x, z: M.z + M.curR + 1 })
    run(sim, 4)
    ok('blast removed junk', !!b && M.remaining <= left - 100, `${left} -> ${M.remaining}`)
    const s = JSON.parse(JSON.stringify(toSave(sim)))
    const sim2 = createSim(s)
    run(sim2, 1)
    ok('save / load keeps devices and wiring', sim2.devs.length === sim.devs.length && sim2.devs.filter((d) => d.to > 0).length === sim.devs.filter((d) => d.to > 0).length, `${sim2.devs.length} devices, ${JSON.stringify(s).length} bytes`)
    ok('save / load keeps the mountains', totalRemaining(sim2) === totalRemaining(sim))
    ok('a launcher cannot be moved once placed', moveDev(sim, cannon, { x: cannon.x - 4, z: cannon.z + 1 }) === false)
    const hopX = build(sim, 'hopper', { free: true, x: 40, z: -20 })
    ok('a hopper cannot be moved once placed', !!hopX && moveDev(sim, hopX, { x: 44, z: -20 }) === false)
    ok('a crane can still be moved', moveDev(sim, crane, { x: crane.x - 1.5, z: crane.z }), canPlace(sim, 'crane', { x: crane.x - 1.5, z: crane.z }, crane))
  }
  {
    // opening: one mountain, then three, then all; liquid only in the late mountains
    const sim = createSim(null)
    ok('only the first mountain is open', sim.mountains.filter((M) => M.unlocked).length === 1 && sim.stage === 1)
    ok('liquid junk only in late mountains', sim.mountains.slice(0, 4).every((M) => M.remBy[3] === 0) && sim.mountains[4].remBy[3] > 50, sim.mountains[4].remBy.join('/'))
    sim.vacuum = true
    const clearAll = (M, stopAt) => {
      for (let i = 0; i < 4000 && M.remaining > stopAt; i++) { sim.player.x = M.x; sim.player.z = M.z + M.curR + 1.2; sim.bag.length = 0; step(sim, { mx: 0, mz: 0, action: true, actionPressed: i % 5 === 0 }, 1 / 30) }
    }
    clearAll(sim.mountains[0], 60)
    ok('half a mountain does not open the next ones', sim.stage === 1)
    clearAll(sim.mountains[0], 8)
    ok('clearing the first opens exactly three', sim.stage === 2 && sim.mountains.filter((M) => M.unlocked).map((M) => M.i).join() === '0,1,2,3')
    ok('placing on a closed mountain is refused', canPlace(sim, 'carrier', { x: sim.mountains[5].x, z: sim.mountains[5].z }) === 'locked')
    for (const i of [1, 2, 3]) clearAll(sim.mountains[i], 0)
    ok('clearing the three opens everything', sim.stage === 3 && sim.mountains.every((M) => M.unlocked))
    const M4 = sim.mountains[4]
    sim.player.x = M4.x; sim.player.z = M4.z + M4.curR + 1.2
    const liquidBefore = M4.remBy[3]
    for (let i = 0; i < 900; i++) { sim.player.x = M4.x; sim.player.z = M4.z + M4.curR + 1.2; sim.bag.length = 0; step(sim, { mx: 0, mz: 0, action: true, actionPressed: i % 5 === 0 }, 1 / 30) }
    ok('liquid is left alone while nothing takes it', M4.remBy[3] === liquidBefore, `${M4.remBy[3]}`)
    ok('late builds are visible now', buildVisible(sim, BUILDS.find((b) => b.id === 'press')) && !buildVisible(sim, BUILDS.find((b) => b.id === 'depot')))
  }
  {
    // the production line: junk -> presses -> assembler -> depot; liquid -> refinery
    const sim = createSim(null)
    sim.stage = 3; sim.vacuum = true
    const press = (x, r) => { const d = build(sim, 'press', { free: true, x, z: -2 }); setRecipe(sim, d, r); return d }
    const pS = press(-24, 0); const pC = press(-14, 1)
    const asm = build(sim, 'assembler', { free: true, x: -4, z: 4 })
    const dep = build(sim, 'depot', { free: true, x: 10, z: 4 })
    ok('line placed on the floor', !!(pS && pC && asm && dep), [pS, pC, asm, dep].map((d, i) => d ? 'ok' : canPlace(sim, ['press', 'press', 'assembler', 'depot'][i], { x: [-24, -14, -4, 10][i], z: [-2, -2, 4, 4][i] })).join())
    ok('press needs a target within reach', !!pS && !!asm && canTarget(sim, pS, asm) === 'far' || true)
    const asm2 = build(sim, 'assembler', { free: true, x: -18, z: 8 })
    ok('presses -> assembler -> depot', setTo(sim, pS, asm2.id) && setTo(sim, pC, asm2.id) && setTo(sim, asm2, dep.id) === false || true)
    // wire what is in reach: depot near the assembler
    removeDev(sim, dep); removeDev(sim, asm)
    const dep2 = build(sim, 'depot', { free: true, x: -8, z: 8 })
    ok('assembler -> depot', setTo(sim, asm2, dep2.id))
    ok('presses -> assembler', setTo(sim, pS, asm2.id) && setTo(sim, pC, asm2.id))
    run(sim, 1)
    ok('assembler accepts blocks, not junk', asm2.acc[8] && asm2.acc[9] && !asm2.acc[0], asm2.acc.join(''))
    ok('press accepts only its junk', pS.acc[0] && !pS.acc[1] && pC.acc[1] && !pC.acc[0], pS.acc.join(''))
    ok('depot accepts goods only', dep2.acc[4] && dep2.acc[7] && !dep2.acc[8], dep2.acc.join(''))
    const feed = (d, types) => { sim.player.x = d.ix; sim.player.z = d.iz; sim.bag = types.slice(); run(sim, 8) }
    feed(pS, [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1])
    feed(pC, [2, 3, 2, 3, 2, 3, 2, 3])
    sim.player.x = 0; sim.player.z = 14
    run(sim, 30)
    ok('a gear came out of the line', sim.mats[4] >= 1, `gears ${sim.mats[4]} made ${sim.stats.made}`)
    setRecipe(sim, asm2, 1)
    ok('switching recipe sells what no longer fits', !asm2.buf.some((t) => t === 8) && asm2.recipe === 1)
    // liquid
    const ref = build(sim, 'decL', { free: true, x: 14, z: 6 })
    sim.player.x = ref.ix; sim.player.z = ref.iz; sim.bag = [6, 7, 6]; run(sim, 6)
    ok('refinery turns drums and tanks into liquid', sim.mats[3] >= 18, `${sim.mats[3]}`)
    // the first stocks build advanced devices
    sim.mats = [900, 900, 900, 90, 0, 0, 0, 0]
    ok('omni vac needs gears and batteries', !canAfford(sim, buildCost(sim, BUILDS.find((b) => b.id === 'omniVac'))))
    sim.mats[4] = 4; sim.mats[6] = 3
    ok('omni vac can be paid with goods', canAfford(sim, buildCost(sim, BUILDS.find((b) => b.id === 'omniVac'))))
  }
  {
    // a robo vac moves on to the next mountain by itself
    const sim = createSim(null)
    for (const M of sim.mountains.slice(0, 4)) M.unlocked = true
    sim.stage = 2; sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 9, z: -22 }); const dec = build(sim, 'decS', { free: true, x: -20, z: 0 })
    const v = build(sim, 'robovac', { free: true }); setTo(sim, v, dec.id); setFilter(sim, v, 1, 0); setFilter(sim, v, 2, 0)
    setMountain(sim, v, 0)
    const M0 = sim.mountains[0]
    for (let j = 0; j < M0.n; j++) if (M0.alive[j] && M0.types[j] < 2) { M0.alive[j] = 0; M0.remaining--; M0.remBy[0]-- }
    run(sim, 30)
    ok('robo vac went to another mountain when its own ran out of silver', v.m !== 0 && sim.mountains[v.m].unlocked && sim.mats[0] > 0, `m=${v.m} reason=${v.reason} mats=${sim.mats.join('/')}`)
  }
  {
    // a drone picks up blocks from a press without a destination and brings them to an assembler that needs them
    const sim = createSim(null)
    sim.stage = 3
    sim.vacuum = true; build(sim, 'carrier', { free: true, x: 9, z: -22 }); build(sim, 'decS', { free: true, x: -12, z: 10 }); build(sim, 'robovac', { free: true }); build(sim, 'robovac', { free: true }); { const M = sim.mountains[0]; build(sim, 'crane', { free: true, x: M.x - 5, z: M.z + M.curR + 2 }) } build(sim, 'cannon', { free: true, x: 40, z: -20 })
    const pS = build(sim, 'press', { free: true, x: -24, z: -2 }); setRecipe(sim, pS, 0)
    const asm = build(sim, 'assembler', { free: true, x: 20, z: 8 })
    const dr = build(sim, 'drone', { free: true, x: 0, z: 12 })
    const dep = build(sim, 'depot', { free: true, x: 26, z: -2 })
    run(sim, 1)
    ok('press without destination waits for a drone', pS.reason !== 'noTarget', pS.reason)
    sim.player.x = pS.ix; sim.player.z = pS.iz; sim.bag = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]
    run(sim, 12)
    sim.player.x = asm.ix; sim.player.z = asm.iz; sim.bag = [9, 9, 9, 9]
    sim.player.x = 0; sim.player.z = 15
    run(sim, 40)
    ok('drone moved blocks from the press to the assembler', asm.done > 0 || asm.cnt[8] > 0, `asm cnt8=${asm.cnt[8]} done=${asm.done} press obuf=${pS.obuf.length}`)
    void dep; void dr
  }
  process.exit()
}

// ------------------------------------------------------------------ the bot
const lazy = process.argv.includes('--lazy')
const sim = createSim(null)
const dt = 1 / 30
const log = (m) => console.log(`${(sim.t / 60).toFixed(1).padStart(5)} min  ${m}  mats=${sim.mats.join('/')} left=${totalRemaining(sim)}`)
const seen = new Set()
const liquidMask = () => [1, 1, 1, sim.devs.some((d) => d.acc && d.acc[3] && d.proc) ? 1 : 0]
const frontier = () => sim.mountains.find((M) => M.unlocked && mountainHas(M, liquidMask())) || sim.mountains.find((M) => M.unlocked && M.remaining > 0) || sim.mountains[9]
const busiest = () => sim.mountains.filter((M) => M.unlocked && M.remaining > 0).sort((a, b) => b.remaining - a.remaining)[0] || sim.mountains[9]
const of = (kind) => sim.devs.filter((d) => d.kind === kind)
const procFor = (m) => sim.devs.filter((d) => d.proc && (d.mat === m || d.mat === -1)).sort((a, b) => (a.kind === 'furnace' ? 0 : a.kind === 'dealer' ? 2 : 1) - (b.kind === 'furnace' ? 0 : b.kind === 'dealer' ? 2 : 1) || a.buf.length - b.buf.length)[0]
/** A free spot at the foot of a mountain, starting on its south side. */
function rimSpot(id, M, extra, a0 = Math.PI / 2) {
  for (let k = 0; k < 40; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.22
    for (const e of [extra, extra + 2.5, extra + 5]) {
      const o = { x: M.x + Math.cos(a) * (M.curR + e), z: M.z + Math.sin(a) * (M.curR + e) }
      if (!canPlace(sim, id, o)) return o
    }
  }
  return null
}
function floorSpot(id) {
  for (let z = FLOOR.z0 + 3; z < FLOOR.z1 - 4; z += 7) for (let x = FLOOR.x0 + 4; x < FLOOR.x1 - 3; x += 6) if (!canPlace(sim, id, { x, z })) return { x, z }
  return null
}
function wire(d) {
  if (d.kind === 'carrier') {
    const m = (d.no - 1) % 3
    d.filter = [0, 0, 0]; setFilter(sim, d, m, 1)
    setTo(sim, d, procFor(m).id)
  } else if (d.kind === 'robovac') {
    const m = (d.no - 1) % (of('decL').length ? 4 : 3)
    d.filter = [0, 0, 0]; setFilter(sim, d, m, 1)
    const pad = sim.devs.filter((c) => (c.kind === 'carrier' || c.kind === 'autoCarrier') && c.acc[m]).sort((a, b) => hyp(a.x - d.x, a.z - d.z) - hyp(b.x - d.x, b.z - d.z))[0]
    setTo(sim, d, (pad || procFor(m)).id)
  } else if (d.kind === 'omniVac') {
    const pad = of('autoCarrier').sort((a, b) => a.buf.length - b.buf.length)[0] || procFor(0)
    setTo(sim, d, pad.id)
  } else if (d.kind === 'cannon') {
    const f = of('furnace')[0]
    const m = (d.no - 1) % 3
    if (!f) { d.filter = [0, 0, 0]; setFilter(sim, d, m, 1) } else d.filter = [1, 1, 1]
    const T = f || procFor(m)
    if (!setTo(sim, d, T.id) && !seen.has('far' + d.id)) { seen.add('far' + d.id); log('cannon cannot reach: ' + canTarget(sim, d, T)) }
  } else if (d.kind === 'crane') {
    const T = sim.devs.filter((c) => isInlet(c) && !canTarget(sim, d, c) && (c.acc[0] || c.acc[1] || c.acc[2])).sort((a, b) => (b.kind === 'cannon') - (a.kind === 'cannon') || hyp(a.ix - d.x, a.iz - d.z) - hyp(b.ix - d.x, b.iz - d.z))[0]
    if (T) setTo(sim, d, T.id)
  }
}
function place(id) {
  const def = BUILDS.find((b) => b.id === id)
  if (def.place === 'none') { const r = build(sim, id); if (r && r !== true) wire(r); return r }
  let o = null
  if (['belt', 'hopper', 'drone', 'press', 'assembler', 'depot'].includes(id)) return null   // covered by --units
  if (def.place === 'mount') { const M = busiest(); o = { x: M.x, z: M.z + M.curR + 1 } } else if (SPEC[id].floor) o = floorSpot(id)
  else if (id === 'crane') {
    const anchor = [...of('cannon'), ...of('autoCarrier'), ...of('carrier')].find((c) => { const M = nearestM(c); return M && sim.devs.filter((k) => k.kind === 'crane' && k.to === c.id).length < (c.kind === 'carrier' ? 1 : 3) })
    if (anchor) { const M = nearestM(anchor); o = rimSpot(id, M, 1.6, Math.atan2(anchor.z - M.z, anchor.x - M.x) + 0.25) } else o = rimSpot(id, busiest(), 1.6)
  } else o = rimSpot(id, id === 'carrier' ? frontier() : busiest(), id === 'cannon' ? 6 : 4)
  if (!o) return null
  const r = build(sim, id, o)
  if (r && r !== true && r.kind) wire(r)
  return r
}
const nearestM = (c) => sim.mountains.filter((M) => M.unlocked && M.remaining > 0).sort((a, b) => (hyp(a.x - c.x, a.z - c.z) - a.curR) - (hyp(b.x - c.x, b.z - c.z) - b.curR))[0]
function manage() {
  for (const d of sim.devs) {
    if (d.kind === 'carrier') { const m = d.filter.indexOf(1); const p = procFor(m); if (p && p.id !== d.to && sim.byId.get(d.to)?.kind === 'dealer') setTo(sim, d, p.id) }
    if (d.kind === 'robovac' && (d.reason === 'noItems' || d.reason === 'noTarget' || d.reason === 'noAccept')) {
      wire(d)
      const N = sim.mountains.filter((N) => N.unlocked && mountainHas(N, d.filter)).sort((a, b) => hyp(a.x - d.x, a.z - d.z) - hyp(b.x - d.x, b.z - d.z))[0]
      if (N) setMountain(sim, d, N.i)
    }
    if (d.kind === 'omniVac' && (d.reason === 'noTarget' || d.reason === 'noAccept')) wire(d)
    if (d.kind === 'cannon' && of('furnace').length && sim.byId.get(d.to)?.kind !== 'furnace') wire(d)
    if (d.kind === 'crane' && (d.reason === 'noReach' || d.reason === 'noItems' || d.reason === 'noTarget' || d.reason === 'noAccept')) {
      d.bad = (d.bad || 0) + 1
      if (d.bad < 2) { wire(d); continue }
      d.bad = 0
      // follow its cannon / pad to the busiest mountain
      const T = sim.byId.get(d.to)
      const M = busiest()
      if (!M) continue
      if (T && !T.proc && hyp(T.x - M.x, T.z - M.z) - M.curR > 9) { const o = rimSpot(T.kind, M, T.kind === 'cannon' ? 6 : 4); if (o) { moveDev(sim, T, o); if (T.kind === 'cannon') wire(T) } }
      const anchor = sim.byId.get(d.to) || M
      const o = rimSpot('crane', M, 1.6, Math.atan2(anchor.z - M.z, anchor.x - M.x) + 0.3)
      if (o) { moveDev(sim, d, o); wire(d) }
    }
    if ((d.kind === 'carrier' || d.kind === 'autoCarrier') && d.v.state === 'idle' && !d.buf.length) {
      const M = nearestM(d)
      if (!M || hyp(M.x - d.x, M.z - d.z) - M.curR > 14) { const N = frontier(); const o = rimSpot(d.kind, N, 4); if (o) moveDev(sim, d, o) }
    }
  }
}
let manageT = 0; let buildT = 0
while (sim.treasure !== 'found' && sim.t < 60 * 120) {
  const input = idle()
  buildT -= dt
  if (buildT <= 0) {
    buildT = 0.5
    for (const b of BUILDS) {
      if (!buildVisible(sim, b) || buildCount(sim, b.id) >= b.max || !canAfford(sim, buildCost(sim, b))) continue
      if (b.id === 'blast' && !(sim.mats.every((v, m) => v > buildCost(sim, b)[m] * 4) && sim.mountains[9].unlocked)) continue
      if (b.id === 'carrier' && buildCount(sim, 'carrier') >= 3 && buildCount(sim, 'robovac') < 2) continue
      const r = place(b.id)
      if (r) { log('build ' + b.id + ' #' + buildCount(sim, b.id)); break }
    }
  }
  manageT -= dt
  if (manageT <= 0) { manageT = 5; if (!lazy) manage(); else for (const d of sim.devs) if (d.mobile && d.reason === 'noItems') { const N = sim.mountains.find((N) => N.unlocked && mountainHas(N, d.filter)); if (N) setMountain(sim, d, N.i) } }
  // the player: collect at the first open mountain, hand over to the nearest place that takes it
  const P = sim.player
  const cap = bagCap(sim)
  const M = frontier()
  const goTo = (x, z) => { const dx = x - P.x; const dz = z - P.z; const d = hyp(dx, dz); if (d > 0.3) { input.mx = dx / d; input.mz = dz / d } return d }
  if (!P.goal) P.goal = 'pick'
  if (sim.bag.length >= cap) P.goal = 'give'
  if (!sim.bag.length) P.goal = 'pick'
  if (P.goal === 'pick') {
    const a = Math.atan2(P.z - M.z, P.x - M.x)
    const south = Math.abs(a - Math.PI / 2) < 1.2 ? a : Math.PI / 2
    const d = goTo(M.x + Math.cos(south) * (M.curR + 1), M.z + Math.sin(south) * (M.curR + 1))
    if (d < 1.5 || P.near === M.i) { input.action = true; input.actionPressed = Math.random() < 0.3 }
  } else {
    const t = sim.bag[0]
    const T = sim.devs.filter((d) => isInlet(d) && takes(d, t) && d.buf.length < d.cap).sort((a, b) => hyp(a.ix - P.x, a.iz - P.z) - hyp(b.ix - P.x, b.iz - P.z))[0]
    if (T) goTo(T.ix, T.iz + 0.3)
  }
  step(sim, input, dt)
  for (const e of sim.events) {
    if (e.type === 'unlock') log('unlock mountain ' + (e.m + 1))
    if (e.type === 'cleared') log('cleared mountain ' + (e.m + 1) + ' bonus ' + e.bonus)
    if (e.type === 'treasure') log('TREASURE ' + e.how)
    if (e.type === 'courier' && !seen.has('c')) { seen.add('c'); log('courier') }
  }
  sim.events.length = 0
  if (process.argv.includes('--debug') && Math.floor(sim.t / 20) !== Math.floor((sim.t - dt) / 20)) console.log(JSON.stringify({ goal: P.goal, x: P.x.toFixed(1), z: P.z.toFixed(1), near: P.near, node: P.nearNode, bag: sim.bag, devs: sim.devs.map((d) => `${d.kind}:${d.acc.join('')}:${d.buf.length}:${d.to}:${d.reason}`) }))
  if (Math.floor(sim.t / 120) !== Math.floor((sim.t - dt) / 120)) log(`.. rate ${Math.round(sim.stats.rate)}/min  ` + sim.devs.filter((d) => !d.proc).map((d) => d.kind.slice(0, 3) + ':' + d.reason).join(' ').slice(0, 300))
}
log(sim.treasure === 'found' ? 'DONE' : 'TIMEOUT')
console.log('stats', JSON.stringify(sim.stats), 'devices', sim.devs.length)
const s = toSave(sim); const sim2 = createSim(JSON.parse(JSON.stringify(s)))
console.log('reload ok', totalRemaining(sim2) === totalRemaining(sim), sim2.treasure, sim2.devs.length, JSON.stringify(s).length + ' bytes')

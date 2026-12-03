// Live 3D miniature simulation scenes for item usage guide popups.
// Runs the real simulation (sim.js) with real devices and mountains so the player sees actual gameplay in action.
import { ITEM_TYPES, DEALERS, MOUNTAINS, MYSTIC_POS, AI_STALL_POS, AUTO } from './data.js'
import { createSim, build, removeDev, setTo, setFilter, setMountain, setRecipe, unlockPsi, infuseDev, wakeAiBot, hireWorker, roboizeWorker, buyPsiUpgrade, step } from './sim.js'

const IDLE = { mx: 0, mz: 0, action: false, actionPressed: false }

function stuff(d, types) {
  for (const t of types) {
    if (d.buf.length >= d.cap) break
    d.buf.push(t)
    d.cnt[ITEM_TYPES[t].mat]++
  }
}

function warmup(sim, sec, feed) {
  const n = Math.round(sec * 30)
  for (let i = 0; i < n; i++) {
    if (feed && i % 15 === 0) feed(sim)
    step(sim, IDLE, 1 / 30)
    sim.events.length = 0
  }
}

/** Temporarily builds off-screen prerequisite devices so any build id can be constructed cleanly. */
function unlockPrereqs(sim) {
  sim.loop = 3
  sim.vacuum = true
  sim.stage = 3
  sim.mats = [99999, 99999, 99999, 0, 999, 999, 999, 999]
  sim.blueprints = { hyperCrane: true, hyperCannon: true, explosion: true, tank: true, psiBook: true }
  const dummies = []
  const add = (id, o) => { const d = build(sim, id, { free: true, ...o }); if (d && d !== true) dummies.push(d); return d }
  add('carrier', { x: 52, z: 10 })
  add('decS', { x: 26, z: 12 })
  add('robovac', {})
  add('robovac', {})
  add('hopper', { x: 52, z: 4 })
  add('crane', { x: 8, z: -26 })
  add('autoCarrier', { x: 52, z: -8 })
  add('decL', { x: 26, z: 4 })
  add('press', { x: 26, z: -3 })
  add('assembler', { x: 20, z: 12 })
  add('hopper2', { x: 46, z: 10 })
  add('omniVac', {})
  return dummies
}

/** Build a miniature real-sim scene for a given guide page key. */
export function createDemo(pageKey) {
  const sim = createSim(null)
  const dummies = unlockPrereqs(sim)
  const cleanDummies = () => { while (dummies.length) removeDev(sim, dummies.pop()) }
  // Hide player off-camera so the machines are the star of the preview
  sim.player.x = 58
  sim.player.z = 18

  let cam = { pos: [0, 15, 14], look: [0, 1, -2] }
  let labels = []   // { x, y, z, key, cls }
  let feed = null
  let warmSec = 0
  let resetAfter = 0
  let showMountains = false
  let showDealers = false
  let showAllDealers = false
  let showMystic = false
  let showAiStall = false
  let showAiBot = false
  let onTick = null

  switch (pageKey) {
    case 'dec': {
      // Carrier brings silver junk onto the factory floor into a Silver Decomposer
      const dec = build(sim, 'decS', { free: true, x: 4, z: 0 })
      const car = build(sim, 'carrier', { free: true, x: -7, z: -8.5 })
      setTo(sim, car, dec.id)
      feed = () => { if (car.buf.length < 10) stuff(car, [0, 1, 0, 1, 0, 1]) }
      feed(sim)
      warmSec = 2.4
      cam = { pos: [-1.5, 10.5, 9.2], look: [-1.5, 0.9, -3.8] }
      labels = [
        { x: car.x, y: 2.3, z: car.z, key: 'demo_carrier' },
        { x: dec.x, y: 3.3, z: dec.z, key: 'demo_decFloor', cls: 'em' },
      ]
      break
    }

    case 'hopper': {
      // Sorting hopper -> 3 colour-filtered belts -> Silver, Copper, Plastic decomposers on the factory floor
      const hop = build(sim, 'hopper', { free: true, x: 0, z: -10 })
      const dS = build(sim, 'decS', { free: true, x: -8.5, z: 0 })
      const dC = build(sim, 'decC', { free: true, x: 0, z: 1.5 })
      const dP = build(sim, 'decP', { free: true, x: 8.5, z: 0 })
      const bS = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dS.ix, z2: dS.iz })
      const bC = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dC.ix, z2: dC.iz })
      const bP = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dP.ix, z2: dP.iz })
      setFilter(sim, bS, 1, 0); setFilter(sim, bS, 2, 0); setFilter(sim, bS, 3, 0)
      setFilter(sim, bC, 0, 0); setFilter(sim, bC, 2, 0); setFilter(sim, bC, 3, 0)
      setFilter(sim, bP, 0, 0); setFilter(sim, bP, 1, 0); setFilter(sim, bP, 3, 0)
      feed = () => { if (hop.buf.length < 18) stuff(hop, [0, 2, 4, 1, 3, 5]) }
      feed(sim)
      warmSec = 10
      cam = { pos: [0, 17, 15.5], look: [0, 0.8, -3.5] }
      labels = [
        { x: hop.x, y: 3.1, z: hop.z, key: 'demo_hopper', cls: 'em' },
        { x: dS.x, y: 3.1, z: dS.z, key: 'build_decS' },
        { x: dC.x, y: 3.1, z: dC.z, key: 'build_decC' },
        { x: dP.x, y: 3.1, z: dP.z, key: 'build_decP' },
      ]
      break
    }

    case 'belt': {
      // Belt directly from a junk drop-off next to a mountain straight into a Decomposer on the factory floor
      showMountains = true
      sim.mountains[0].unlocked = true
      const dec = build(sim, 'decS', { free: true, x: -5, z: -1 })
      const b = build(sim, 'belt', { free: true, x: -5, z: -22, x2: dec.ix, z2: dec.iz })
      feed = () => { if (b.buf.length < 3) stuff(b, [0, 1]) }
      feed(sim)
      warmSec = 16
      cam = { pos: [6, 15, 4], look: [-5, 1.0, -13] }
      labels = [
        { x: -5, y: 2.2, z: -22, key: 'demo_drop', cls: 'em' },
        { x: -5, y: 1.8, z: -11, key: 'build_belt' },
        { x: dec.x, y: 3.2, z: dec.z, key: 'build_decS' },
      ]
      break
    }

    case 'robovac': {
      // Robo vac automatically hauls from Mountain 1 to the Copper Dealer, then moves on to Mountain 2 when Mountain 1 empties
      showMountains = true
      showDealers = true
      sim.mountains[0].unlocked = true
      sim.mountains[2].unlocked = true
      // Keep only 5 copper items on Mountain 0 so the player watches it clear and auto-move to Mountain 2!
      const M0 = sim.mountains[0]
      let kept = 0
      M0.remaining = 0
      M0.remBy = [0, 0, 0, 0]
      for (let j = 0; j < M0.vn; j++) {
        const isCopper = ITEM_TYPES[M0.types[j]].mat === 1
        if (isCopper && kept < 5) {
          M0.alive[j] = 1; M0.stock[j] = 1; M0.remaining++; M0.remBy[1]++; kept++
        } else {
          M0.alive[j] = 0; M0.stock[j] = 0
        }
      }
      M0.curR = 2.6
      const vac = build(sim, 'robovac', { free: true })
      vac.x = 2; vac.z = -23
      setMountain(sim, vac, 0)
      setFilter(sim, vac, 0, 0); setFilter(sim, vac, 2, 0); setFilter(sim, vac, 3, 0)
      setTo(sim, vac, sim.devs[1].id)   // Copper dealer!
      warmSec = 1.5
      resetAfter = 18
      cam = { pos: [8, 19, -2], look: [7, 1.0, -24] }
      labels = [
        { x: DEALERS[1].x, y: 4.1, z: DEALERS[1].z, key: 'name_dealer1', cls: 'em' },
        { x: MOUNTAINS[0].x, y: 3.2, z: MOUNTAINS[0].z, key: 'demo_m1' },
        { x: MOUNTAINS[2].x, y: 5.5, z: MOUNTAINS[2].z, key: 'demo_m2' },
      ]
      break
    }

    case 'oil_1': {
      // Page 1: Oil junk clogs a plain Sorting Hopper with red alarm and dark smoke
      const hop = build(sim, 'hopper', { free: true, x: 0, z: -10 })
      const dS = build(sim, 'decS', { free: true, x: -7, z: -1 })
      const dP = build(sim, 'decP', { free: true, x: 7, z: -1 })
      const bS = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dS.ix, z2: dS.iz })
      const bP = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dP.ix, z2: dP.iz })
      setFilter(sim, bS, 1, 0); setFilter(sim, bS, 2, 0); setFilter(sim, bS, 3, 0)
      setFilter(sim, bP, 0, 0); setFilter(sim, bP, 1, 0); setFilter(sim, bP, 3, 0)
      stuff(hop, [6, 7, 6, 7, 6, 7, 6, 7, 6, 7, 6, 7, 0, 4])
      warmSec = 1.2
      cam = { pos: [0, 11.5, 2.5], look: [0, 1.8, -9.5] }
      labels = [
        { x: hop.x, y: 3.6, z: hop.z, key: 'st_clogged', cls: 'alarm' },
      ]
      break
    }

    case 'oil_2': {
      // Page 2: Oil Extractor beside the clogged hopper sucks oil out -> belt -> Refinery on factory floor
      const hop = build(sim, 'hopper', { free: true, x: -4.5, z: -10 })
      const ext = build(sim, 'extractor', { free: true, x: -0.8, z: -10 })
      const ref = build(sim, 'decL', { free: true, x: 4.5, z: -1 })
      const dsp = build(sim, 'disposer', { free: true, x: 14, z: 9 }) // off-camera drain so refinery keeps flowing nonstop
      setTo(sim, ref, dsp.id)
      build(sim, 'belt', { free: true, x: ext.ix, z: ext.iz, x2: ref.ix, z2: ref.iz })
      feed = () => { if (hop.buf.length < 10) stuff(hop, [6, 7, 6, 7]) }
      feed(sim)
      warmSec = 9
      cam = { pos: [0.5, 13.5, 8.5], look: [0.5, 1.0, -5.5] }
      labels = [
        { x: hop.x, y: 3.1, z: hop.z, key: 'demo_hopper' },
        { x: ext.x, y: 2.9, z: ext.z, key: 'build_extractor', cls: 'em' },
        { x: ref.x, y: 3.6, z: ref.z, key: 'build_decL', cls: 'em' },
      ]
      break
    }

    case 'oil_3': {
      // Page 3: Refinery turns oil junk into Oil Cans -> Drones deliver to Assembler (parts) and Oil Disposal Plant (burn surplus)
      const ref = build(sim, 'decL', { free: true, x: -8, z: 0 })
      const prS = build(sim, 'press', { free: true, x: 0, z: -4 })
      setRecipe(sim, prS, 0)
      const asm = build(sim, 'assembler', { free: true, x: 0, z: 2 })
      setRecipe(sim, asm, 0) // gear = silver block + oil can
      setTo(sim, prS, asm.id)
      const dep = build(sim, 'depot', { free: true, x: 0, z: 9 })
      setTo(sim, asm, dep.id)
      const dsp = build(sim, 'disposer', { free: true, x: 9, z: 1 })
      build(sim, 'drone', { free: true, x: -4, z: 7 })
      build(sim, 'drone', { free: true, x: 5, z: 7 })
      feed = () => {
        if (ref.buf.length < 14) stuff(ref, [6, 7, 6, 7, 6, 7])
        if (prS.buf.length < 12) stuff(prS, [0, 1, 0, 1])
      }
      feed(sim)
      warmSec = 5
      cam = { pos: [0.5, 17, 19], look: [0.5, 1.0, 2] }
      labels = [
        { x: ref.x, y: 3.7, z: ref.z, key: 'demo_refOil', cls: 'em' },
        { x: asm.x, y: 3.5, z: asm.z, key: 'demo_asmPart' },
        { x: dsp.x, y: 3.5, z: dsp.z, key: 'demo_disposer', cls: 'em' },
      ]
      break
    }

    case 'factory': {
      // Full production line on the factory floor: Press (Silver Block) + Refinery (Oil Can) -> Assembler (Gear) -> Depot (Stock!)
      const prS = build(sim, 'press', { free: true, x: -9.5, z: -2 })
      setRecipe(sim, prS, 0)
      const ref = build(sim, 'decL', { free: true, x: -9.5, z: 4.5 })
      const asm = build(sim, 'assembler', { free: true, x: 0, z: 1 })
      setRecipe(sim, asm, 0)
      const dep = build(sim, 'depot', { free: true, x: 9.5, z: 1 })
      setTo(sim, prS, asm.id)
      setTo(sim, ref, asm.id)
      setTo(sim, asm, dep.id)
      feed = () => {
        if (prS.buf.length < 16) stuff(prS, [0, 1, 0, 1, 0, 1, 0, 1])
        if (ref.buf.length < 10) stuff(ref, [6, 7, 6, 7])
      }
      feed(sim)
      warmSec = 6
      cam = { pos: [0, 16.5, 17.5], look: [0, 1.0, 1] }
      labels = [
        { x: prS.x, y: 3.4, z: prS.z, key: 'build_press', cls: 'em' },
        { x: ref.x, y: 3.6, z: ref.z, key: 'build_decL' },
        { x: asm.x, y: 3.6, z: asm.z, key: 'build_assembler', cls: 'em' },
        { x: dep.x, y: 3.4, z: dep.z, key: 'build_depot', cls: 'em' },
      ]
      break
    }

    case 'crane':
    case 'bigCrane':
    case 'hyperCrane': {
      showMountains = true
      sim.mountains[0].unlocked = true
      const M = sim.mountains[0]
      const hop = build(sim, 'hopper', { free: true, x: M.x + 7, z: M.z + M.curR + 5 })
      const cr = build(sim, pageKey, { free: true, x: M.x + 3.5, z: M.z + M.curR + 2.2 })
      setTo(sim, cr, hop.id)
      const dec = build(sim, 'decS', { free: true, x: 10, z: 0 })
      build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dec.ix, z2: dec.iz })
      warmSec = 2
      cam = { pos: [4, 15, M.z + M.curR + 16], look: [3, 1.5, M.z + 2] }
      labels = [
        { x: cr.x, y: 5.0, z: cr.z, key: 'build_' + pageKey, cls: 'em' },
        { x: hop.x, y: 3.0, z: hop.z, key: 'demo_hopper' },
      ]
      break
    }

    case 'cannon':
    case 'longCannon':
    case 'hyperCannon': {
      const can = build(sim, pageKey, { free: true, x: -16, z: -18 })
      const hop = build(sim, 'hopper', { free: true, x: 2, z: -4 })
      setTo(sim, can, hop.id)
      const dS = build(sim, 'decS', { free: true, x: 2, z: 5 })
      build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dS.ix, z2: dS.iz })
      feed = () => { if (can.buf.length < 14) stuff(can, [0, 1, 0, 1, 0, 1]) }
      feed(sim)
      warmSec = 2.5
      cam = { pos: [-5, 17, 10], look: [-7, 1.5, -10] }
      labels = [
        { x: can.x, y: 3.4, z: can.z, key: 'build_' + pageKey, cls: 'em' },
        { x: hop.x, y: 3.1, z: hop.z, key: 'demo_hopper' },
      ]
      break
    }

    case 'blast': {
      showMountains = true
      sim.mountains[0].unlocked = true
      const M = sim.mountains[0]
      build(sim, 'blast', { free: true, x: M.x, z: M.z + M.curR + 1.2 })
      resetAfter = 5.5
      cam = { pos: [0, 15, M.z + 18], look: [0, 2, M.z] }
      labels = [
        { x: M.x, y: 2.0, z: M.z + M.curR + 1.2, key: 'build_blast', cls: 'em' },
      ]
      break
    }

    case 'autoCarrier': {
      const ac = build(sim, 'autoCarrier', { free: true, x: 0, z: -10 })
      const dS = build(sim, 'decS', { free: true, x: -7, z: 0 })
      const dC = build(sim, 'decC', { free: true, x: 0, z: 0 })
      const dP = build(sim, 'decP', { free: true, x: 7, z: 0 })
      feed = () => { if (ac.buf.length < 18) stuff(ac, [0, 2, 4, 1, 3, 5]) }
      feed(sim)
      warmSec = 2
      cam = { pos: [0, 16, 13], look: [0, 1, -4] }
      labels = [
        { x: ac.x, y: 2.3, z: ac.z, key: 'build_autoCarrier', cls: 'em' },
        { x: dS.x, y: 3.1, z: dS.z, key: 'build_decS' },
        { x: dC.x, y: 3.1, z: dC.z, key: 'build_decC' },
        { x: dP.x, y: 3.1, z: dP.z, key: 'build_decP' },
      ]
      break
    }

    case 'drone': {
      const hop = build(sim, 'hopper', { free: true, x: -9, z: -11 })
      const dS = build(sim, 'decS', { free: true, x: 7, z: -1 })
      const dC = build(sim, 'decC', { free: true, x: 7, z: 6 })
      const dr1 = build(sim, 'drone', { free: true, x: -8, z: 2 })
      build(sim, 'drone', { free: true, x: -2, z: 5 })
      feed = () => { if (hop.buf.length < 20) stuff(hop, [0, 2, 1, 3, 0, 2]) }
      feed(sim)
      warmSec = 2
      cam = { pos: [-1, 17, 15], look: [-1, 1.5, -3] }
      labels = [
        { x: hop.x, y: 3.1, z: hop.z, key: 'demo_hopper' },
        { x: dr1.x, y: 2.5, z: dr1.z, key: 'build_drone', cls: 'em' },
        { x: dS.x, y: 3.1, z: dS.z, key: 'build_decS' },
      ]
      break
    }

    case 'hopper2': {
      const hop = build(sim, 'hopper2', { free: true, x: 0, z: -10 })
      const dS = build(sim, 'decS', { free: true, x: -9, z: 0 })
      const dC = build(sim, 'decC', { free: true, x: -3, z: 2 })
      const dP = build(sim, 'decP', { free: true, x: 3, z: 2 })
      const ref = build(sim, 'decL', { free: true, x: 9, z: 0 })
      const dsp = build(sim, 'disposer', { free: true, x: 15, z: 9 })
      setTo(sim, ref, dsp.id)
      const bS = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dS.ix, z2: dS.iz })
      const bC = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dC.ix, z2: dC.iz })
      const bP = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: dP.ix, z2: dP.iz })
      const bL = build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: ref.ix, z2: ref.iz })
      setFilter(sim, bS, 1, 0); setFilter(sim, bS, 2, 0); setFilter(sim, bS, 3, 0)
      setFilter(sim, bC, 0, 0); setFilter(sim, bC, 2, 0); setFilter(sim, bC, 3, 0)
      setFilter(sim, bP, 0, 0); setFilter(sim, bP, 1, 0); setFilter(sim, bP, 3, 0)
      setFilter(sim, bL, 0, 0); setFilter(sim, bL, 1, 0); setFilter(sim, bL, 2, 0)
      feed = () => { if (hop.buf.length < 24) stuff(hop, [0, 2, 4, 6, 1, 3, 5, 7]) }
      feed(sim)
      warmSec = 9
      cam = { pos: [0, 17, 16], look: [0, 0.8, -3] }
      labels = [
        { x: hop.x, y: 3.6, z: hop.z, key: 'build_hopper2', cls: 'em' },
        { x: ref.x, y: 3.6, z: ref.z, key: 'build_decL' },
      ]
      break
    }

    case 'belt2': {
      // Side by side: plain belt vs high-speed belt (10x!)
      const d1 = build(sim, 'decS', { free: true, x: -5, z: 0 })
      const d2 = build(sim, 'decS', { free: true, x: 5, z: 0 })
      const b1 = build(sim, 'belt', { free: true, x: -5, z: -13, x2: d1.ix, z2: d1.iz })
      const b2 = build(sim, 'belt2', { free: true, x: 5, z: -13, x2: d2.ix, z2: d2.iz })
      feed = () => {
        if (b1.buf.length < 3) stuff(b1, [0, 1])
        if (b2.buf.length < 12) stuff(b2, [0, 1, 0, 1, 0, 1, 0, 1])
      }
      feed(sim)
      warmSec = 6
      cam = { pos: [0, 15, 11], look: [0, 0.8, -6] }
      labels = [
        { x: -5, y: 1.9, z: -7, key: 'build_belt' },
        { x: 5, y: 2.1, z: -7, key: 'build_belt2', cls: 'em' },
      ]
      break
    }

    case 'omniVac': {
      showMountains = true
      sim.mountains[0].unlocked = true
      const dS = build(sim, 'decS', { free: true, x: 0, z: -1 })
      const ov = build(sim, 'omniVac', { free: true })
      ov.x = 0; ov.z = -18
      setMountain(sim, ov, 0)
      setTo(sim, ov, AUTO)
      warmSec = 2
      cam = { pos: [8, 17, 4], look: [0, 1, -15] }
      labels = [
        { x: dS.x, y: 3.2, z: dS.z, key: 'build_decS' },
        { x: MOUNTAINS[0].x, y: 4.5, z: MOUNTAINS[0].z, key: 'demo_m1' },
      ]
      break
    }

    case 'furnace': {
      const f = build(sim, 'furnace', { free: true, x: 0, z: 0 })
      const b = build(sim, 'belt2', { free: true, x: 0, z: -13, x2: f.ix, z2: f.iz })
      feed = () => { if (b.buf.length < 14) stuff(b, [0, 2, 4, 1, 3, 5]) }
      feed(sim)
      warmSec = 3
      cam = { pos: [4, 14, 13], look: [0, 1.5, -4] }
      labels = [
        { x: f.x, y: 5.0, z: f.z, key: 'build_furnace', cls: 'em' },
      ]
      break
    }

    case 'psiInfuse': {
      // Normal decomposer+carrier on the left vs Curse-Infused (purple aura, 4x speed!) on the right
      unlockPsi(sim)
      sim.psi.infuse = true
      sim.psi.omoi = 999
      const dNorm = build(sim, 'decS', { free: true, x: -5.5, z: 1 })
      const cNorm = build(sim, 'carrier', { free: true, x: -5.5, z: -9 })
      setTo(sim, cNorm, dNorm.id)
      const dCur = build(sim, 'decS', { free: true, x: 5.5, z: 1 })
      const cCur = build(sim, 'carrier', { free: true, x: 5.5, z: -9 })
      setTo(sim, cCur, dCur.id)
      infuseDev(sim, dCur)
      infuseDev(sim, cCur)
      feed = () => {
        if (cNorm.buf.length < 10) stuff(cNorm, [0, 1, 0, 1])
        if (cCur.buf.length < 20) stuff(cCur, [0, 1, 0, 1, 0, 1, 0, 1])
      }
      feed(sim)
      warmSec = 2
      cam = { pos: [0, 14.5, 13], look: [0, 0.8, -3.5] }
      labels = [
        { x: -5.5, y: 3.3, z: 1, key: 'demo_normalDev' },
        { x: 5.5, y: 3.5, z: 1, key: 'demo_cursedDev', cls: 'psi' },
      ]
      break
    }

    case 'allyHaul_1': {
      // Silver, Copper & Plastic shop workers hauling junk rapidly from mountains to stalls
      showAllDealers = true
      showMountains = true
      sim.mountains[0].unlocked = true
      sim.mountains[1].unlocked = true
      sim.mountains[2].unlocked = true
      for (let s = 0; s < 3; s++) {
        for (let k = 0; k < 3; k++) hireWorker(sim, s, { free: true })
      }
      warmSec = 3.5
      cam = { pos: [0, 21, 0], look: [0, 1.0, -23] }
      labels = [
        { x: DEALERS[0].x, y: 4.2, z: DEALERS[0].z, key: 'name_dealer0' },
        { x: DEALERS[1].x, y: 4.2, z: DEALERS[1].z, key: 'name_dealer1', cls: 'em' },
        { x: DEALERS[2].x, y: 4.2, z: DEALERS[2].z, key: 'name_dealer2' },
      ]
      break
    }

    case 'allyHaul_2': {
      // Lv 4+ & Lv 6+ shopkeeper bonuses: fast high-level workers, auto-built crane/cannon & remote mountain blasts!
      showAllDealers = true
      showMountains = true
      sim.mountains[0].unlocked = true
      sim.mountains[1].unlocked = true
      sim.mountains[2].unlocked = true
      unlockPsi(sim); sim.psi.infuse = true; sim.psi.omoi = 999
      for (let s = 0; s < 3; s++) {
        sim.merchants[s].lv = 7
        sim.merchants[s].skillT = 0.8 + s * 0.9
        for (let k = 0; k < 2; k++) {
          const w = hireWorker(sim, s, { free: true })
          if (w) { w.lv = 7; w.life = 40 }
        }
      }
      warmSec = 3
      resetAfter = 14
      cam = { pos: [0, 22, 1], look: [0, 1.2, -23] }
      labels = [
        { x: DEALERS[0].x, y: 4.4, z: DEALERS[0].z, key: 'demo_haulSkill0', cls: 'em' },
        { x: DEALERS[1].x, y: 4.4, z: DEALERS[1].z, key: 'demo_haulSkill1', cls: 'em' },
        { x: DEALERS[2].x, y: 4.4, z: DEALERS[2].z, key: 'demo_haulSkill2', cls: 'em' },
      ]
      break
    }

    case 'allyHaul_3': {
      // Worker shift ends -> promotes -> raises Shop Lv! Alongside a Robo-ized eternal worker
      showDealers = true
      showMountains = true
      sim.mountains[0].unlocked = true
      sim.merchants[1].lv = 2
      const wPromo = hireWorker(sim, 1, { free: true })
      if (wPromo) { wPromo.lv = 2; wPromo.life = 2.0; wPromo.maxLife = 10; wPromo.loveBoost = 1.0; wPromo.x = DEALERS[1].ix - 1.4; wPromo.z = DEALERS[1].iz + 1.2 }
      const wRobo = hireWorker(sim, 1, { free: true })
      if (wRobo) { wRobo.lv = 5; sim.roboMedals = 200; roboizeWorker(sim, wRobo.id); wRobo.x = DEALERS[1].ix + 1.6; wRobo.z = DEALERS[1].iz + 1.2 }
      resetAfter = 6.5
      cam = { pos: [2, 11.5, -2.5], look: [1.5, 1.4, -14.5] }
      labels = [
        { x: DEALERS[1].x, y: 4.3, z: DEALERS[1].z, key: 'demo_shopLvUp', cls: 'em' },
        { x: DEALERS[1].ix + 2.2, y: 3.3, z: DEALERS[1].iz + 1.2, key: 'demo_roboForever' },
      ]
      break
    }

    case 'allyCurse_1': {
      // Curse shop workers praying around the Mysterious Old Man, generating basic mats & Thought (想い)
      showMystic = true
      unlockPsi(sim)
      for (let k = 0; k < 4; k++) {
        const w = hireWorker(sim, 3, { free: true })
        if (w) { w.lv = 1; w.actT = 0.3 + k * 0.4 }
      }
      warmSec = 1.5
      cam = { pos: [MYSTIC_POS.hx + 1, 11.5, MYSTIC_POS.hz + 11.5], look: [MYSTIC_POS.hx, 1.3, MYSTIC_POS.hz + 0.5] }
      labels = [
        { x: MYSTIC_POS.x, y: 4.2, z: MYSTIC_POS.z, key: 'merchant_3', cls: 'psi' },
        { x: MYSTIC_POS.hx, y: 3.3, z: MYSTIC_POS.hz + 3.2, key: 'demo_curseGen1', cls: 'em' },
      ]
      break
    }

    case 'allyCurse_2': {
      // High-level Curse workers generating Gears, Cores, Love, Blueprints & Research + Autonomous Tank!
      showMystic = true
      showMountains = true
      sim.mountains[1].unlocked = true
      unlockPsi(sim)
      sim.merchants[3].lv = 8
      for (let k = 0; k < 5; k++) {
        const w = hireWorker(sim, 3, { free: true })
        if (w) { w.lv = 8; w.actT = 0.2 + k * 0.2 }
      }
      sim.psi.ai = 200
      buyPsiUpgrade(sim, 'tank')
      if (sim.tanks[0]) { sim.tanks[0].x = MYSTIC_POS.hx + 6.5; sim.tanks[0].z = MYSTIC_POS.hz - 2 }
      warmSec = 1.5
      cam = { pos: [MYSTIC_POS.hx + 3, 14, MYSTIC_POS.hz + 14], look: [MYSTIC_POS.hx + 2, 1.4, MYSTIC_POS.hz - 2] }
      labels = [
        { x: MYSTIC_POS.hx, y: 3.6, z: MYSTIC_POS.hz + 3.0, key: 'demo_curseGen2', cls: 'psi' },
        { x: MYSTIC_POS.hx + 6.5, y: 3.2, z: MYSTIC_POS.hz - 3, key: 'psi_tank', cls: 'em' },
      ]
      break
    }

    case 'allyCurse_3': {
      // Curse worker shift ends -> promotes with Love bonus -> raises Curse Shop Lv! + Robo-ized eternal Curse worker
      showMystic = true
      unlockPsi(sim)
      sim.merchants[3].lv = 3
      const wP = hireWorker(sim, 3, { free: true })
      if (wP) { wP.lv = 3; wP.life = 2.0; wP.maxLife = 10; wP.loveBoost = 1.0 }
      const wR = hireWorker(sim, 3, { free: true })
      if (wR) { wR.lv = 6; sim.roboMedals = 200; roboizeWorker(sim, wR.id) }
      resetAfter = 6.5
      cam = { pos: [MYSTIC_POS.hx + 1, 11.5, MYSTIC_POS.hz + 11.5], look: [MYSTIC_POS.hx, 1.3, MYSTIC_POS.hz + 0.8] }
      labels = [
        { x: MYSTIC_POS.x, y: 4.3, z: MYSTIC_POS.z, key: 'demo_shopLvUp', cls: 'psi' },
        { x: MYSTIC_POS.hx + 2.4, y: 3.2, z: MYSTIC_POS.hz + 2.5, key: 'demo_roboForever', cls: 'em' },
      ]
      break
    }

    case 'allyAi_1': {
      // AI Stall workers crafting Robo-Medals while the AI Robot companion hauls junk nearby
      showAiStall = true
      showAiBot = true
      showMountains = true
      sim.mountains[2].unlocked = true
      wakeAiBot(sim)
      sim.medalsEarned = 40
      sim.aiBot.x = AI_STALL_POS.x - 6; sim.aiBot.z = AI_STALL_POS.z - 3
      for (let k = 0; k < 4; k++) {
        const w = hireWorker(sim, 4, { free: true })
        if (w) { w.lv = 5; w.actT = 0.4 + k * 0.8 }
      }
      warmSec = 1.5
      cam = { pos: [AI_STALL_POS.x - 1, 14.5, AI_STALL_POS.z + 15], look: [AI_STALL_POS.x - 2, 1.3, AI_STALL_POS.z - 2] }
      labels = [
        { x: AI_STALL_POS.x, y: 4.3, z: AI_STALL_POS.z, key: 'merchant_4', cls: 'em' },
        { x: AI_STALL_POS.hx, y: 3.3, z: AI_STALL_POS.hz + 3.2, key: 'demo_aiMedal' },
      ]
      break
    }

    case 'allyAi_2': {
      // High-level AI Stall raising Education Power (higher promotion % & direct hire up to Lv 5!)
      showAiStall = true
      sim.merchants[4].lv = 8
      for (let k = 0; k < 5; k++) {
        const w = hireWorker(sim, 4, { free: true })
        if (w) { w.lv = 8; w.actT = 0.25 + k * 0.35 }
      }
      warmSec = 1.5
      cam = { pos: [AI_STALL_POS.hx, 11.5, AI_STALL_POS.hz + 11.5], look: [AI_STALL_POS.hx, 1.3, AI_STALL_POS.hz + 0.5] }
      labels = [
        { x: AI_STALL_POS.x, y: 4.4, z: AI_STALL_POS.z, key: 'demo_aiEdu', cls: 'em' },
        { x: AI_STALL_POS.hx, y: 3.2, z: AI_STALL_POS.hz + 3.2, key: 'demo_aiDirect5' },
      ]
      break
    }

    case 'allyAi_3': {
      // AI Stall worker promotes -> raises AI Stall Lv, and a high-level worker is Robo-ized with medals!
      showAiStall = true
      sim.merchants[4].lv = 3
      const wP = hireWorker(sim, 4, { free: true })
      if (wP) { wP.lv = 3; wP.life = 1.8; wP.maxLife = 10; wP.loveBoost = 1.0 }
      const wR = hireWorker(sim, 4, { free: true })
      if (wR) { wR.lv = 5; wR.life = 30 }
      let roboDone = false
      onTick = (s, elapsed) => {
        if (!roboDone && elapsed > 3.2 && wR && !wR.robo) {
          roboDone = true
          s.roboMedals = 200
          roboizeWorker(s, wR.id)
        }
      }
      resetAfter = 6.8
      cam = { pos: [AI_STALL_POS.hx, 11.5, AI_STALL_POS.hz + 11.5], look: [AI_STALL_POS.hx, 1.3, AI_STALL_POS.hz + 0.8] }
      labels = [
        { x: AI_STALL_POS.x, y: 4.3, z: AI_STALL_POS.z, key: 'demo_shopLvUp', cls: 'em' },
        { x: AI_STALL_POS.hx + 2.2, y: 3.2, z: AI_STALL_POS.hz + 2.5, key: 'demo_roboForever' },
      ]
      break
    }
  }

  // Remove temporary off-screen prerequisite devices so only the demo devices exist and run
  cleanDummies()
  if (warmSec > 0) warmup(sim, warmSec, feed)
  sim.events.length = 0
  return { pageKey, sim, cam, labels, feed, onTick, resetAfter, showMountains, showDealers, showAllDealers, showMystic, showAiStall, showAiBot, t: 0, feedT: 0, dirtyAttach: true }
}

/** Advances the live miniature simulation by dt seconds. Returns true if the demo reset (re-attach meshes). */
export function stepDemo(demo, dt) {
  if (!demo) return false
  demo.t += dt
  if (demo.resetAfter > 0 && demo.t >= demo.resetAfter) {
    const fresh = createDemo(demo.pageKey)
    Object.assign(demo, fresh)
    return true
  }
  if (demo.onTick) demo.onTick(demo.sim, demo.t)
  demo.feedT -= dt
  if (demo.feed && demo.feedT <= 0) {
    demo.feedT = 0.45
    demo.feed(demo.sim)
  }
  let left = Math.min(0.1, dt)
  while (left > 0.0001) {
    const h = Math.min(left, 1 / 30)
    step(demo.sim, IDLE, h)
    left -= h
  }
  return false
}

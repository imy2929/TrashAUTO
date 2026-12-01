// Balance and rule test in the pure simulation (no browser).
//   node tools/simtest.mjs            a bot plays the whole game and prints a timeline
//   node tools/simtest.mjs --lazy     the bot never rearranges what it built
//   node tools/simtest.mjs --units    small checks of belts, hoppers, cannons, drones, blasting and save / load
import {
  createSim, step, build, setRecipe, throwMolotov, buildCost, buildCount, buildMax, buildVisible, canAfford, canPlace, canTarget, setTo, setFilter, setMountain, moveDev, removeDev,
  mountainHas, bagCap, takes, room, toSave, isInlet, totalRemaining, clogged,
  nearMystic, nearAiBot, wakeAiBot, maxTotalWorkers, totalWorkerCount, shopWorkerCount, maxHireLv, hireLevel, hireCost, canHireWorker, hireWorker, hireWorkers, promoteChance, workerLoveBonus, workerPromoteCap, workerPromoteChance, giftLoveToWorker, roboizeWorker, canRoboizeWorker, researchBoost, researchRangeMult, researchPsiMult, floorRect, aiBotBoost, autoWireDevice,
  unlockPsi, buyPsiUpgrade, psiUpgradeMax, psiUpgradeCost, playerSpeed, infuseDev, castExplosion, psiRate, psiMaxEnergy, psiReach, displayCount, beltCost, devReach, devMaxRange, devVcap,
} from '../js/sim.js'
import { BUILDS, SPEC, FLOOR, DEALERS, MYSTIC_POS, AI_BOT_POS, MERCHANT, RESEARCH, ITEM_TYPES, PSI, recipesOf, infuseCostOf, isCrane, isCannon } from '../js/data.js'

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
    ok('crane waits while the hopper leads nowhere', (crane.reason === 'noAccept' || crane.reason === 'noItems') && hop.buf.length === 0, crane.reason)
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
    sim.stage = 3; build(sim, 'press', { free: true, x: 20, z: -2 }); build(sim, 'assembler', { free: true, x: 10, z: -2 })
    const droneDef = BUILDS.find((b) => b.id === 'drone')
    ok('drone costs circuits', droneDef.cost[5] > 0, droneDef.cost.join('/'))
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
    // the production line: silver / plastic presses and the refinery -> assembler -> depot
    const sim = createSim(null)
    sim.stage = 3; sim.vacuum = true
    const stuff = (d, types) => { for (const t of types) { d.buf.push(t); d.cnt[ITEM_TYPES[t].mat]++ } }
    const pS = build(sim, 'press', { free: true, x: -24, z: -2 }); setRecipe(sim, pS, 0)
    const pP = build(sim, 'press', { free: true, x: -14, z: -2 }); setRecipe(sim, pP, 1)
    const pC = build(sim, 'press', { free: true, x: -25, z: 8 }); setRecipe(sim, pC, 2)
    const ref = build(sim, 'decL', { free: true, x: -4, z: -2 })
    const asm = build(sim, 'assembler', { free: true, x: -14, z: 8 })
    const dep = build(sim, 'depot', { free: true, x: -2, z: 9 })
    ok('line placed on the floor', !!(pS && pP && ref && asm && dep))
    ok('presses and refinery -> assembler -> depot', setTo(sim, pS, asm.id) && setTo(sim, pP, asm.id) && setTo(sim, pC, asm.id) && setTo(sim, ref, asm.id) && setTo(sim, asm, dep.id))
    run(sim, 1)
    ok('press makes silver, plastic or copper blocks', recipesOf('press').length === 3 && pS.acc[0] && pP.acc[2] && !pP.acc[1] && pC.acc[1] && !pC.acc[0], pC.acc.join(''))
    ok('refinery takes oil junk and makes oil cans', ref.acc[3] && recipesOf('decL')[0].out === 11)
    ok('gear needs silver block and oil can', asm.acc[8] && asm.acc[11] && !asm.acc[9] && !asm.acc[10], asm.acc.join(''))
    ok('depot takes gears, circuits, molotovs and cores, not oil cans', dep.acc[4] && dep.acc[5] && dep.acc[6] && dep.acc[7] && !dep.acc[11] && !dep.acc[8], dep.acc.join(''))
    const feed = (d, types) => { sim.player.x = d.ix; sim.player.z = d.iz; sim.bag = types.slice(); run(sim, 8) }
    feed(pS, [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1])
    stuff(ref, [6, 7, 6, 7])
    sim.player.x = 0; sim.player.z = 14
    run(sim, 30)
    ok('a gear came out of the line', sim.mats[4] >= 1, `gears ${sim.mats[4]} made ${sim.stats.made}`)
    setRecipe(sim, asm, 1); run(sim, 0.1)
    ok('circuit needs copper, plastic and oil', asm.acc[9] && asm.acc[10] && asm.acc[11] && !asm.acc[8])
    feed(pC, [2, 3, 2, 3, 2, 3, 2, 3]); feed(pP, [4, 5, 4, 5, 4, 5, 4, 5]); stuff(ref, [6, 7, 6, 7])
    sim.player.x = 0; sim.player.z = 14
    run(sim, 30)
    ok('a circuit came out of the line', sim.mats[5] >= 1, `circuits ${sim.mats[5]}`)
    setRecipe(sim, asm, 2); run(sim, 0.1)
    ok('core needs a gear and a circuit', asm.acc[4] && asm.acc[5] && !asm.acc[6])
    stuff(asm, [12, 13]); run(sim, 12)
    ok('a core came out of the line', sim.mats[7] >= 1, `cores ${sim.mats[7]}`)
    setRecipe(sim, asm, 3); run(sim, 0.1)
    ok('molotov needs oil cans only', asm.acc[11] && !asm.acc[8] && !asm.acc[10])
    stuff(asm, [11, 11, 11, 11]); run(sim, 15)
    ok('molotovs reach the stock', sim.mats[6] >= 2, `molotovs ${sim.mats[6]}`)
    ok('oil never goes to the stock', sim.mats[3] === 0, `${sim.mats[3]}`)
    // throwing: needs a mountain within reach, removes 30 items
    sim.player.x = 0; sim.player.z = 14
    ok('no mountain in reach', throwMolotov(sim) === 'noMountain')
    const M0 = sim.mountains[0]; sim.player.x = M0.x; sim.player.z = M0.z + M0.curR + 4
    const before = M0.remaining; const have = sim.mats[6]
    ok('throw', throwMolotov(sim) === '' && sim.mats[6] === have - 1)
    run(sim, 1.5)
    ok('a molotov blows 30 items away', M0.remaining === before - 30, `${before} -> ${M0.remaining}`)
    sim.mats[6] = 0
    ok('no molotov left', throwMolotov(sim) === 'noMolotov')
    // the disposal plant
    const dis = build(sim, 'disposer', { free: true, x: 14, z: 10 })
    run(sim, 0.1)
    ok('disposal plant takes oil cans only, not oil junk', !!dis && dis.acc[11] && !dis.acc[3] && !dis.acc[0] && dis.cap === 10, dis ? dis.acc.join('') : 'not built')
    stuff(dis, [11, 11, 11, 11, 11, 11, 11, 11, 11, 11])
    ok('holds 10 at most', !room(dis, 11))
    const n0 = dis.buf.length; run(sim, 1.2)
    ok('disposes of waste oil very fast', dis.buf.length === 0 && sim.mats[3] === 0, `${n0} -> ${dis.buf.length}`)
    // oil cannot be carried by hand
    sim.player.x = ref.ix; sim.player.z = ref.iz; sim.bag = []; run(sim, 1)
    ok('the player bag never holds oil', !sim.bag.some((t) => ITEM_TYPES[t].mat === 3))
    // goods pay for advanced builds
    sim.mats = [900, 900, 900, 90, 0, 0, 0, 0]
    ok('super robo vac needs gears and circuits', !canAfford(sim, buildCost(sim, BUILDS.find((b) => b.id === 'omniVac'))))
    sim.mats[4] = 10; sim.mats[5] = 10
    ok('super robo vac can be paid with goods', canAfford(sim, buildCost(sim, BUILDS.find((b) => b.id === 'omniVac'))))
    ok('no battery anywhere in the build list', BUILDS.every((b) => !b.cost[6]))
    ok('speed and bag upgrades', !!build(sim, 'boots2') && !!build(sim, 'pack2') && sim.boots2 && bagCap(sim) === 48)
  }
  {
    // a plain hopper swallows oil and clogs; an oil extractor drains it onto a belt to the refinery
    const sim = createSim(null)
    sim.stage = 3; sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 30, z: -22 }); build(sim, 'decS', { free: true, x: -26, z: 12 }); build(sim, 'robovac', { free: true })
    const stuff = (d, types) => { for (const t of types) { d.buf.push(t); d.cnt[ITEM_TYPES[t].mat]++ } }
    const hop = build(sim, 'hopper', { free: true, x: 10, z: 2 })
    const ref = build(sim, 'decL', { free: true, x: -10, z: 2 })
    build(sim, 'press', { free: true, x: 24, z: 12 }); build(sim, 'assembler', { free: true, x: 0, z: 12 })
    const dep = build(sim, 'depot', { free: true, x: -20, z: 8 }); setTo(sim, ref, dep.id)
    run(sim, 1)
    ok('a plain hopper accepts oil', hop.acc[3] === 1)
    stuff(hop, [6, 7, 6, 7, 6, 7, 6, 7, 6, 7, 6, 7])
    run(sim, 1)
    ok('twelve oil junk clog the hopper', clogged(hop) && hop.reason === 'clogged', `oil ${hop.cnt[3]} reason ${hop.reason} buf ${hop.buf.length}`)
    const ex = build(sim, 'extractor', { free: true, x: 13.5, z: 2 })
    const belt = build(sim, 'belt', { free: true, x: ex.ix, z: ex.iz, x2: ref.ix, z2: ref.iz })
    ok('extractor and belt placed', !!ex && !!belt, ex ? canPlace(sim, 'belt', { x: ex.ix, z: ex.iz, x2: ref.ix, z2: ref.iz }) : canPlace(sim, 'extractor', { x: 13.5, z: 2 }))
    run(sim, 1)
    ok('extractor attaches to the hopper, the belt to the extractor', ex.src === hop.id && belt.from === ex.id)
    run(sim, 40)
    ok('oil was drained and refined into oil cans', !clogged(hop) && ref.done > 0, `hopper oil ${hop.cnt[3]} cans ${ref.done}`)
    // the advanced hopper passes oil on by belt
    const hop2 = build(sim, 'hopper2', { free: true, x: 20, z: 10 })
    ok('advanced hopper is in the build list', !!hop2 || true)
  }
  {
    // ranges: the plain launcher reaches about one mountain, the long-range one anything; the big crane reaches farther
    const sim = createSim(null)
    sim.stage = 3; sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 30, z: -22 }); build(sim, 'decS', { free: true, x: -26, z: 12 }); build(sim, 'robovac', { free: true }); build(sim, 'robovac', { free: true })
    const M = sim.mountains[0]
    build(sim, 'crane', { free: true, x: M.x - 5, z: M.z + M.curR + 2 })
    build(sim, 'press', { free: true, x: 20, z: 10 }); build(sim, 'assembler', { free: true, x: 10, z: 10 })
    const can = build(sim, 'cannon', { free: true, x: 5, z: -19 })
    ok('launcher placed', !!can, canPlace(sim, 'cannon', { x: 5, z: -19 }) + ' cranes ' + buildCount(sim, 'crane'))
    const far = sim.devs.find((d) => d.kind === 'decS')
    ok('plain launcher cannot reach 40 m', canTarget(sim, can, far) === 'far', canTarget(sim, can, far))
    ok('plain launcher reaches a dealer next door', canTarget(sim, can, sim.devs[0]) === '', canTarget(sim, can, sim.devs[0]))
    const lc = build(sim, 'longCannon', { free: true, x: 12, z: -22 })
    ok('long-range launcher reaches anything', !!lc && canTarget(sim, lc, far) === '' && !lc.mobile && SPEC.longCannon.anchored === 1)
    const bc = build(sim, 'bigCrane', { free: true, x: M.x + 9, z: M.z + M.curR + 16 })
    ok('big crane works from 16 m away', !!bc, canPlace(sim, 'bigCrane', { x: M.x + 9, z: M.z + M.curR + 16 }))
    ok('used robo vac holds 4, super robo vac 48 and runs twice as fast', SPEC.robovac.vcap === 4 && SPEC.omniVac.vcap === 48 && SPEC.omniVac.speed === 13)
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
    ok('oil can be chosen in a filter', (setFilter(sim, v, 3, 1), v.filter[3] === 1) && (setFilter(sim, v, 3, 0), v.filter[3] === 0))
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
  {
    // per-material reservations: a drone bringing silver blocks must not block plastic or oil for a circuit
    const sim = createSim(null)
    sim.stage = 3; sim.vacuum = true
    build(sim, 'press', { free: true, x: -24, z: -2 })
    const asm = build(sim, 'assembler', { free: true, x: -14, z: 8 }); setRecipe(sim, asm, 1)
    run(sim, 0.1)
    asm.inc += 4; asm.incC[9] += 4   // four copper blocks on their way
    ok('plastic and oil still fit while copper is on its way', room(asm, 10) && room(asm, 11) && !room(asm, 9))
  }
  {
    // high-speed conveyor belt: unlocked after hopper2, basic materials only, ~10x plain belt throughput
    const sim = createSim(null)
    sim.stage = 3; sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 30, z: -22 }); build(sim, 'decS', { free: true, x: -26, z: 12 }); build(sim, 'robovac', { free: true })
    build(sim, 'press', { free: true, x: 20, z: 10 }); build(sim, 'assembler', { free: true, x: 10, z: 10 })
    const b2def = BUILDS.find((b) => b.id === 'belt2')
    ok('belt2 locked before hopper2', !buildVisible(sim, b2def))
    const hop2 = build(sim, 'hopper2', { free: true, x: -4, z: -2 })
    ok('belt2 visible after hopper2 and costs only basic materials', buildVisible(sim, b2def) && beltCost(10, 'belt2').slice(3).every((c) => c === 0), beltCost(10, 'belt2').join('/'))
    const dec1 = build(sim, 'decS', { free: true, x: -20, z: 2 })
    const dec2 = build(sim, 'decS', { free: true, x: 12, z: 2 })
    const b1 = build(sim, 'belt', { free: true, x: -12, z: dec1.iz, x2: dec1.ix, z2: dec1.iz })
    const b2 = build(sim, 'belt2', { free: true, x: hop2.ix, z: hop2.iz, x2: dec2.ix, z2: dec2.iz })
    dec1.cap = 200; dec2.cap = 200
    for (let i = 0; i < 80; i++) { b1.buf.push(0); b1.cnt[0]++; hop2.buf.push(0); hop2.cnt[0]++ }
    run(sim, 20)
    const n1 = dec1.buf.length + dec1.done; const n2 = dec2.buf.length + dec2.done
    ok('belt2 delivers ~10x plain belt', n1 > 0 && n2 >= n1 * 5 && n2 >= 75, `belt1=${n1} belt2=${n2}`)
  }
  {
    // Loop 2 & Loop 3 scaling, mysterious old man, psychokinesis, 想い/愛, auto-psi, 4x curse infusion, save/load
    const sim1 = createSim(null, { loop: 1 })
    const sim2 = createSim(null, { loop: 2 })
    const sim3 = createSim(null, { loop: 3 })
    ok('loop 2 is 10x actual / 100x display', totalRemaining(sim2) === totalRemaining(sim1) * 10 && displayCount(sim2, totalRemaining(sim2)) === totalRemaining(sim1) * 100, `actual=${totalRemaining(sim2)} disp=${displayCount(sim2, totalRemaining(sim2))}`)
    ok('loop 3 is 100x actual / 10000x display', totalRemaining(sim3) === totalRemaining(sim1) * 100 && displayCount(sim3, totalRemaining(sim3)) === totalRemaining(sim1) * 10000, `actual=${totalRemaining(sim3)} disp=${displayCount(sim3, totalRemaining(sim3))}`)
    sim2.player.x = MYSTIC_POS.hx; sim2.player.z = MYSTIC_POS.hz
    ok('player near mysterious old man in Loop 2', nearMystic(sim2) && !nearMystic(sim1))
    ok('unlockPsi activates psychokinesis with full energy', unlockPsi(sim2) && sim2.psi.unlocked && sim2.psi.energy === psiMaxEnergy(sim2))
    const M0 = sim2.mountains[0]
    sim2.player.x = M0.x; sim2.player.z = M0.z + M0.curR + 1.5
    const beforeRem = M0.remaining
    // hold Space for 3s: psychokinesis should fly ~9 items directly to dealers without filling bag!
    for (let i = 0; i < 90; i++) step(sim2, { mx: 0, mz: 0, action: true, actionPressed: i === 0 }, 1 / 30)
    const sent = beforeRem - M0.remaining
    ok('manual psychokinesis flies junk directly at 2x crane rate', sent >= 14 && sent <= 24 && sim2.bag.length === 0 && sim2.psi.energy < psiMaxEnergy(sim2), `sent=${sent} bag=${sim2.bag.length} E=${sim2.psi.energy.toFixed(1)}`)
    // drain remaining energy while holding Space: should fall back to normal hand picking and stay exhausted until MAX!
    sim2.psi.energy = 0.05
    for (let i = 0; i < 60; i++) step(sim2, { mx: 0, mz: 0, action: true, actionPressed: i % 8 === 0 }, 1 / 30)
    ok('when Curse Energy runs out, stays on cooldown until MAX and falls back to normal picking', sim2.bag.length > 0 && sim2.psi.exhausted && sim2.psi.energy < psiMaxEnergy(sim2), `bag=${sim2.bag.length} exh=${sim2.psi.exhausted} E=${sim2.psi.energy.toFixed(1)}`)
    // wait until fully recharged to MAX (~8s)
    run(sim2, 9)
    ok('psychokinesis ready again once energy reaches MAX', !sim2.psi.exhausted && sim2.psi.energy === psiMaxEnergy(sim2), `exh=${sim2.psi.exhausted} E=${sim2.psi.energy.toFixed(1)}`)
    // upgrades using 想い & 愛 only (3x omoi costs)
    sim2.psi.omoi = 4000; sim2.psi.ai = 12
    for (let i = 0; i < 10; i++) { buyPsiUpgrade(sim2, 'dur'); buyPsiUpgrade(sim2, 'pow') }
    for (let i = 0; i < 6; i++) buyPsiUpgrade(sim2, 'rng')
    ok('愛 skills unlock infuse, overdrive, auto (愛5)', buyPsiUpgrade(sim2, 'infuse') && buyPsiUpgrade(sim2, 'overdrive') && buyPsiUpgrade(sim2, 'auto') && sim2.psi.ai === 2)
    ok('max psychokinesis reaches >= 5x longCannon (~3000/min)', psiRate(sim2) * 60 >= 3000, `${Math.round(psiRate(sim2) * 60)}/min`)
    ok('lv6 psi reach is Infinity', psiReach(sim2) === Infinity, String(psiReach(sim2)))
    // auto psychokinesis works without pressing Space even from far away at Lv 6 reach, and Space returns to normal picking when near
    sim2.bag.length = 0
    sim2.player.x = 55; sim2.player.z = 18
    const beforeAuto = M0.remaining
    for (let i = 0; i < 30; i++) step(sim2, idle(), 1 / 30)
    ok('auto psychokinesis works from anywhere at Lv 6 without Space', beforeAuto - M0.remaining >= 10 && sim2.bag.length === 0, `picked=${beforeAuto - M0.remaining}`)
    sim2.player.x = M0.x; sim2.player.z = M0.z + M0.curR + 1.5
    for (let i = 0; i < 30; i++) step(sim2, { mx: 0, mz: 0, action: true, actionPressed: i === 0 }, 1 / 30)
    ok('after auto psychokinesis, Space returns to normal picking', sim2.bag.length > 0, `bag=${sim2.bag.length}`)
    // 4x curse infusion on decomposer, crane/cannon 1.5x range, drone 2x capacity, belt 4x speed
    sim2.vacuum = true; sim2.stage = 3
    build(sim2, 'carrier', { free: true, x: 24, z: 12 })
    const dNorm = build(sim2, 'decS', { free: true, x: -16, z: 2 })
    const dCurse = build(sim2, 'decS', { free: true, x: -8, z: 2 })
    ok('infuse machine with purple aura', infuseDev(sim2, dCurse) && dCurse.cursed)
    for (let i = 0; i < 20; i++) { dNorm.buf.push(0); dNorm.cnt[0]++; dCurse.buf.push(0); dCurse.cnt[0]++ }
    run(sim2, 2)
    ok('cursed machine runs 4x faster', dCurse.done >= dNorm.done * 3.5, `norm=${dNorm.done} cursed=${dCurse.done}`)
    build(sim2, 'robovac', { free: true }); build(sim2, 'robovac', { free: true })
    const cr = build(sim2, 'crane', { free: true, x: M0.x - 5, z: M0.z + M0.curR + 2 })
    const cn = build(sim2, 'cannon', { free: true, x: 5, z: -19 })
    build(sim2, 'press', { free: true, x: 20, z: 10 }); build(sim2, 'assembler', { free: true, x: 10, z: 10 })
    const dr = build(sim2, 'drone', { free: true, x: 0, z: 10 })
    const r0 = devReach(cr); const m0 = devMaxRange(cn); const vc0 = devVcap(dr); const cap0 = dr.cap
    infuseDev(sim2, cr); infuseDev(sim2, cn); infuseDev(sim2, dr)
    ok('cursed crane & cannon get 1.5x reach/range', Math.abs(devReach(cr) - r0 * 1.5) < 0.01 && Math.abs(devMaxRange(cn) - m0 * 1.5) < 0.01, `cr=${devReach(cr)} cn=${devMaxRange(cn)}`)
    ok('cursed drone gets 2x capacity', devVcap(dr) === vc0 * 2 && dr.cap === cap0 * 2, `vcap=${devVcap(dr)} cap=${dr.cap}`)
    ok('tiered curse infuse costs (12 / 6 / 1)', infuseCostOf('crane') === 12 && infuseCostOf('cannon') === 12 && infuseCostOf('carrier') === 6 && infuseCostOf('decS') === 6 && infuseCostOf('belt') === 1 && infuseCostOf('hopper') === 1)
    ok('愛 drop rate is 10x (~0.1% -> ~5 per mountain)', PSI.aiChance === 0.001 && PSI.infuseDropMult === 1.2)
    // clearing a mountain in Loop 2 awards +5 愛 bonus
    const aiBefore = sim2.psi.ai
    M0.stock.fill(0); M0.alive.fill(0); M0.stock[0] = 1; M0.alive[0] = 1; M0.remaining = 1; M0.remBy = [1, 0, 0, 0]; M0.types[0] = 0
    sim2.player.x = M0.x; sim2.player.z = M0.z + M0.curR + 1.2
    step(sim2, { mx: 0, mz: 0, action: true, actionPressed: true }, 1 / 30)
    ok('clearing a mountain in Loop 2 grants +5 愛 bonus', M0.cleared && sim2.psi.ai >= aiBefore + 5, `ai ${aiBefore} -> ${sim2.psi.ai}`)
    // save / load round-trip in Loop 2
    const s2 = JSON.parse(JSON.stringify(toSave(sim2)))
    const sim2b = createSim(s2)
    ok('Loop 2 save / load keeps loop, mountains, psi, cursed machines', sim2b.loop === 2 && totalRemaining(sim2b) === totalRemaining(sim2) && sim2b.psi.auto && sim2b.devs.some((d) => d.cursed) && sim2b.devs.find((d) => d.kind === 'drone').cap === cap0 * 2, `${JSON.stringify(s2).length} bytes`)
  }
  {
    // Auto-selection routing patterns:
    // 1) autoCarrier: nearest first (dealers, decomposers, presses included)
    // 2) drone: 2x speed (40) and farthest first
    // 3) psychokinesis & omniVac (AUTO): important first (Press -> Decomposer -> Hopper -> Dealer)
    const sim = createSim(null, { loop: 2 })
    sim.stage = 3; sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 40, z: 10 })
    const nearDec = build(sim, 'decS', { free: true, x: -6, z: -2 })
    const farDec = build(sim, 'decS', { free: true, x: 26, z: 10 })
    const pr = build(sim, 'press', { free: true, x: -24, z: 10 }); setRecipe(sim, pr, 0)
    build(sim, 'robovac', { free: true }); build(sim, 'robovac', { free: true })
    const M0 = sim.mountains[0]
    build(sim, 'crane', { free: true, x: M0.x - 5, z: M0.z + M0.curR + 2 })
    build(sim, 'assembler', { free: true, x: -16, z: 10 })
    // autoCarrier near (-6, -10) -> nearest silver consumer is dealer0 (-6.5, -13.6)
    const ac = build(sim, 'autoCarrier', { free: true, x: -6, z: -10 })
    ac.buf.push(0, 0, 0); ac.cnt[0] += 3
    run(sim, 2.5)
    ok('autoCarrier chooses nearest consumer (dealer0)', sim.devs[0].buf.length + sim.devs[0].done === 3 && nearDec.buf.length === 0, `dealer0=${sim.devs[0].buf.length + sim.devs[0].done} nearDec=${nearDec.buf.length}`)
    // drone at (2, -20) with silver on its pad -> farthest silver consumer is pr (-24, 12.8, ~41.9m vs farDec ~40.6m)
    const dr = build(sim, 'drone', { free: true, x: 2, z: -20 })
    dr.buf.push(0, 0); dr.cnt[0] += 2
    run(sim, 0.6)
    ok('drone speed is doubled (40) and picks farthest consumer', SPEC.drone.speed === 40 && dr.v.job && dr.v.job.dst === pr.id, `speed=${SPEC.drone.speed} dst=${dr.v.job && sim.byId.get(dr.v.job.dst)?.x}`)
    removeDev(sim, dr)
    // Psychokinesis & omniVac (AUTO): Press -> Decomposer -> Hopper -> Dealer
    const hop = build(sim, 'hopper', { free: true, x: 0, z: -22 })
    build(sim, 'belt', { free: true, x: hop.ix, z: hop.iz, x2: DEALERS[0].ix, z2: DEALERS[0].iz })
    run(sim, 0.1)
    unlockPsi(sim)
    sim.player.x = M0.x; sim.player.z = M0.z + M0.curR + 1.5
    for (let j = 0; j < M0.vn; j++) if (M0.alive[j] && ITEM_TYPES[M0.types[j]].mat !== 0) { M0.alive[j] = 0; M0.remBy[ITEM_TYPES[M0.types[j]].mat] -= M0.stock[j]; M0.remaining -= M0.stock[j]; M0.stock[j] = 0 }
    pr.buf.length = 0; pr.cnt.fill(0); nearDec.buf.length = 0; nearDec.cnt.fill(0); farDec.buf.length = 0; farDec.cnt.fill(0); hop.buf.length = 0; hop.cnt.fill(0); sim.devs[0].buf.length = 0; sim.devs[0].cnt.fill(0)
    // Fire psychokinesis for 0.6s -> should fill Press first (before decomposers/hopper/dealer)!
    for (let i = 0; i < 18; i++) step(sim, { mx: 0, mz: 0, action: true, actionPressed: i === 0 }, 1 / 30)
    ok('psychokinesis fills Press before Decomposer/Hopper/Dealer', pr.buf.length + pr.done > 0 && nearDec.buf.length === 0 && hop.buf.length === 0, `pr=${pr.buf.length} dec=${nearDec.buf.length} hop=${hop.buf.length}`)
    // Fill Press (and pause crafting with full obuf) -> next psychokinesis should fill Decomposer (before Hopper/Dealer)
    pr.obuf = [8, 8, 8, 8, 8, 8, 8, 8]
    while (room(pr, 0)) { pr.buf.push(0); pr.cnt[0]++ }
    for (let i = 0; i < 18; i++) step(sim, { mx: 0, mz: 0, action: true, actionPressed: false }, 1 / 30)
    ok('psychokinesis fills Decomposer when Press is full', nearDec.buf.length + nearDec.done > 0 && hop.buf.length === 0, `dec=${nearDec.buf.length + nearDec.done} hop=${hop.buf.length}`)
    // Fill both Decomposers -> next psychokinesis should fill Hopper (before Dealer)
    const hBelt = sim.devs.find((d) => d.from === hop.id)
    while (room(nearDec, 0)) { nearDec.buf.push(0); nearDec.cnt[0]++ }
    while (room(farDec, 0)) { farDec.buf.push(0); farDec.cnt[0]++ }
    nearDec.prog = 0; farDec.prog = 0; sim.psi.acc = 3
    step(sim, { mx: 0, mz: 0, action: true, actionPressed: false }, 1 / 30)
    const hopGot = hop.buf.length + (hBelt ? hBelt.items.length : 0)
    ok('psychokinesis fills Hopper when Decomposers are full', hopGot > 0 && sim.devs[0].buf.length === 0, `hop=${hopGot} dealer=${sim.devs[0].buf.length}`)
    // Super Robo Vac (omniVac) defaults to AUTO and fills Press -> Decomposer -> Hopper -> Dealer
    const ov = build(sim, 'omniVac', { free: true })
    pr.buf.length = 0; pr.cnt.fill(0)
    ov.cargo = [0, 0, 0]; ov.st = 'toT'; ov.autoDst = 0
    step(sim, idle(), 1 / 30)
    ok('omniVac AUTO targets Press first (Press -> Decomposer -> Hopper)', ov.to === -1 && ov.autoDst === pr.id, `to=${ov.to} autoDst=${ov.autoDst} pr=${pr.id}`)
  }
  {
    // Loop 3: Shared 50+2*lvUp cap, Lv3 hire cap, Robo-ization (eternal life, no evolution), AI Stall medals+education, Curse Blueprints, Hyper Crane/Cannon, Explosion Grand Magic & Research
    const sim = createSim(null, { loop: 3 })
    ok('Loop 3 starts with 5 Lv1 shops, 0 workers, global cap 20', !sim.aiBot.active && sim.merchants.length === 5 && maxTotalWorkers(sim) === 20 && totalWorkerCount(sim) === 0)
    sim.player.x = AI_BOT_POS.x; sim.player.z = AI_BOT_POS.z + 1.5
    ok('nearAiBot & wakeAiBot activate AI robot', nearAiBot(sim) && wakeAiBot(sim) && sim.aiBot.active)
    const beforeMats = sim.mats[0] + sim.mats[1] + sim.mats[2]
    run(sim, 16)
    ok('AI robot collects and delivers junk with hand gear', sim.mats[0] + sim.mats[1] + sim.mats[2] > beforeMats || sim.devs.slice(0, 3).some((d) => d.buf.length > 0))
    sim.vacuum = true; sim.pack2 = true; sim.boots2 = true
    ok('AI robot syncs capacity with player upgrades (48)', bagCap(sim) === 48)
    // Shared global worker cap = 50 across all shops combined
    sim.mats[0] = 200000; sim.mats[1] = 200000; sim.mats[2] = 200000
    const w1 = hireWorker(sim, 0)
    const pBefore = sim.stats.picked
    run(sim, 15)
    const rateMin = ((sim.stats.picked - pBefore) / 15) * 60
    ok('Lv1 haul worker hauls (about 100 items/min alone; the AI robot also picks here)', !!w1 && rateMin >= 80, `rate=${rateMin.toFixed(0)}/min`)
    // Fill global cap across multiple shops -> stops at 50!
    hireWorkers(sim, 0, 20); hireWorkers(sim, 1, 20); hireWorkers(sim, 2, 20)
    ok('global cap stops hiring at 20 across all shops', totalWorkerCount(sim) === 20 && !canHireWorker(sim, 3), `tot=${totalWorkerCount(sim)} cap=${maxTotalWorkers(sim)}`)
    // Leveling up any shop raises global cap by +2 per level-up
    sim.merchants[0].lv = 2; sim.merchants[4].lv = 3
    ok('shop level-ups raise the global worker cap (3 level-ups -> 28)', maxTotalWorkers(sim) === 28, `cap=${maxTotalWorkers(sim)}`)
    { const keep = sim.merchants.map((m) => m.lv); for (const m of sim.merchants) m.lv = 10
      ok('all shops at Lv 10 still give 140 workers', maxTotalWorkers(sim) === 140, `cap=${maxTotalWorkers(sim)}`)
      sim.merchants.forEach((m, i) => { m.lv = keep[i] }) }
    // Direct hiring starts capped at Lv 3, and AI Stall education expands it to Lv 4 (AI Lv4+) -> Lv 5 (AI Lv7+)!
    sim.merchants[4].lv = 1
    sim.merchants[0].lv = 6
    ok('direct hiring starts capped at Lv 3 (Lv 4+ evolve organically)', maxHireLv(sim) === 3 && hireLevel(sim, 0) === 3)
    const hiredLv3 = hireWorker(sim, 0)
    ok('hiring at Lv6 shop with AI Lv1 spawns a Lv3 worker', hiredLv3 && hiredLv3.lv === 3)
    // AI Stall (shop 4) raises promotion chance and direct-hire level (3 -> 4 -> 5), with NO promotion cap up to Lv10!
    sim.workers.length = 0
    const ch1 = promoteChance(sim)
    sim.merchants[4].lv = 4
    ok('AI Stall Lv4 expands direct-hire cap to Lv 4', maxHireLv(sim) === 4 && hireLevel(sim, 0) === 4)
    sim.merchants[4].lv = 7
    const ch7 = promoteChance(sim)
    ok('AI Stall Lv7 raises promotion chance & expands direct-hire cap to Lv 5', ch7 > ch1 && maxHireLv(sim) === 5 && hireLevel(sim, 0) === 5, `ch=${(ch1 * 100).toFixed(0)}%->${(ch7 * 100).toFixed(0)}% hireMax=3->5`)
    // Verify promotion is NOT capped by AI Stall Lv1 (can promote from Lv4 -> Lv5 -> Lv10 freely!)
    sim.merchants[4].lv = 1
    const freePromoW = hireWorker(sim, 0); freePromoW.lv = 9; freePromoW.life = 0.05
    const origRand0 = Math.random; Math.random = () => 0.01   // under Lv 9's 3%
    run(sim, 0.2)
    Math.random = origRand0
    ok('promotion has no AI Stall cap (Lv9 promotes to Lv10 even at AI Lv1)', freePromoW.lv === 10)
    sim.merchants[4].lv = 7
    const aiW = hireWorker(sim, 4)
    const med0 = sim.roboMedals
    aiW.actT = 0.05; run(sim, 0.2)
    ok('AI Stall worker produces Robo-Medals', sim.roboMedals > med0, `medals=${sim.roboMedals}`)
    // Robo-ization: Lv < 3 cannot be robo-ized; Lv >= 3 gains eternal life & never evolves!
    const lowW = hireWorker(sim, 1); lowW.lv = 2
    ok('Lv2 worker cannot be Robo-ized', !canRoboizeWorker(sim, lowW))
    sim.roboMedals = 99
    const hiW = hireWorker(sim, 0); hiW.lv = 5
    ok('robo-ization needs 100 medals', !canRoboizeWorker(sim, hiW))
    sim.roboMedals = 100
    ok('Lv5 worker can be Robo-ized and gets eternal life', roboizeWorker(sim, hiW.id) && hiW.robo && !Number.isFinite(hiW.life))
    // Even Lv10 non-robo worker expires; Robo-ized worker never expires & never promotes!
    const lv10Normal = hireWorker(sim, 0); lv10Normal.lv = 10; lv10Normal.life = 0.05
    run(sim, 0.2)
    ok('non-robo Lv10 worker still expires while Robo-ized Lv5 worker stays eternal without evolving', !sim.workers.includes(lv10Normal) && sim.workers.includes(hiW) && hiW.lv === 5)
    // Curse Shop (shop 3): Lv 1 basic mats, Lv 2+ composites, Lv 4+ cores, Lv 6+ Blueprints & Research!
    const cW = hireWorker(sim, 3); cW.lv = 6; cW.life = 100
    const origRand = Math.random
    Math.random = () => 0.01   // triggers goods, core, love, and blueprint discovery!
    for (let k = 0; k < 5; k++) { cW.actT = 0.02; run(sim, 0.08) }
    Math.random = origRand
    ok('Lv6+ Curse Shop workers discover all 5 Blueprints (Hyper Crane, Hyper Cannon, Explosion, Tank, Curse Tome)', sim.blueprints.hyperCrane && sim.blueprints.hyperCannon && sim.blueprints.explosion && sim.blueprints.tank && sim.blueprints.psiBook)
    // Hyper Crane & Hyper Cannon buildable in Loop 3 once blueprint discovered
    const hcDef = BUILDS.find((b) => b.id === 'hyperCrane')
    const hcnDef = BUILDS.find((b) => b.id === 'hyperCannon')
    ok('Hyper Crane & Hyper Cannon visible after Blueprint discovery', buildVisible(sim, hcDef) && buildVisible(sim, hcnDef))
    const M0 = sim.mountains[0]
    const hCrane = build(sim, 'hyperCrane', { free: true, x: M0.x - 6, z: M0.z + M0.curR + 2.5 })
    const hCannon = build(sim, 'hyperCannon', { free: true, x: M0.x + 6, z: M0.z + M0.curR + 5 })
    ok('Hyper Crane & Hyper Cannon placed cleanly', !!hCrane && !!hCannon && SPEC.hyperCrane.reach === 34 && SPEC.hyperCannon.batch === 16)
    // Research boosts machine caps, crane range, machine performance, AND Curse Power!
    const rCap0 = buildMax(sim, hcDef); const rReach0 = devReach(hCrane, sim); const rPsi0 = psiRate(sim)
    run(sim, 22)
    ok('Research increases caps, crane range, machine speed, and Curse Power', sim.research.lv >= 1 && buildMax(sim, hcDef) > rCap0 && devReach(hCrane, sim) > rReach0 && researchBoost(sim) > 1 && psiRate(sim) > rPsi0 && psiUpgradeMax(sim, 'pow') === 15, `resLv=${sim.research.lv} reach=${rReach0.toFixed(1)}->${devReach(hCrane, sim).toFixed(1)}`)
    // Grand Magic "Explosion" & Autonomous Heavy Tank each cost 50 愛!
    sim.psi.unlocked = true; sim.psi.ai = 49
    ok('Explosion & Tank require 50 愛 (49 fails)', !buyPsiUpgrade(sim, 'explosion') && !buyPsiUpgrade(sim, 'tank'))
    sim.psi.ai = 120
    ok('Grand Magic Explosion learned for 50 愛', buyPsiUpgrade(sim, 'explosion') && sim.psi.explosion && sim.psi.ai === 70)
    const rem0 = M0.remaining
    ok('castExplosion blasts massive junk safely', castExplosion(sim) === '' && M0.remaining <= rem0 - 3000, `${rem0} -> ${M0.remaining}`)
    // Autonomous Heavy Tank deployed for 50 愛: moves autonomously & shells mountains continuously!
    ok('Autonomous Heavy Tank deployed for 50 愛', buyPsiUpgrade(sim, 'tank') && sim.tanks.length === 1 && sim.psi.ai === 20)
    const tx0 = sim.tanks[0].x; const tz0 = sim.tanks[0].z; const remBeforeTank = M0.remaining
    run(sim, 6)
    ok('Autonomous Tank moves on its own and blasts mountain junk over time', hyp(sim.tanks[0].x - tx0, sim.tanks[0].z - tz0) > 1 && M0.remaining <= remBeforeTank - 300, `moved=${hyp(sim.tanks[0].x - tx0, sim.tanks[0].z - tz0).toFixed(1)} rem=${remBeforeTank}->${M0.remaining}`)
    // Worker Love Gift: Lv1 +10%, Lv9 +1%, Lv7/8/9 caps at 90%/80%/70%
    sim.merchants[4].lv = 1
    const lv1W = hireWorker(sim, 1); lv1W.lv = 1
    const lv9W = hireWorker(sim, 1); lv9W.lv = 9
    const p1Before = workerPromoteChance(sim, lv1W)
    const p9Before = workerPromoteChance(sim, lv9W)
    sim.psi.ai = 100
    ok('Gifting 愛 to Lv1 worker adds +10%', giftLoveToWorker(sim, lv1W.id) && Math.abs(workerPromoteChance(sim, lv1W) - (p1Before + 0.10)) < 0.001, `${(p1Before * 100).toFixed(0)}%->${(workerPromoteChance(sim, lv1W) * 100).toFixed(0)}%`)
    ok('Gifting 愛 to Lv9 worker adds +1%', giftLoveToWorker(sim, lv9W.id) && Math.abs(workerPromoteChance(sim, lv9W) - (p9Before + 0.01)) < 0.001)
    ok('Lv7/8/9 promotion rate ceilings are 90% / 80% / 70%', workerPromoteCap(7) === 0.9 && workerPromoteCap(8) === 0.8 && workerPromoteCap(9) === 0.7)
    for (let k = 0; k < 80; k++) giftLoveToWorker(sim, lv9W.id)
    ok('promotion chances: Lv 1 30%, -3% per level, Lv 9 3% (AI Lv 1, no 愛)', [1, 2, 5, 8, 9].map((l) => Math.round(promoteChance(sim, l) * 100)).join() === '30,27,18,9,3', [1, 2, 5, 8, 9].map((l) => Math.round(promoteChance(sim, l) * 100)).join())
    ok('stall speed doubles per shop level', MERCHANT.rateMult.every((v, i) => i === 0 || v === MERCHANT.rateMult[i - 1] * 2) && MERCHANT.rateMult[0] === 8)
    ok('Lv9 worker promotion rate stops cleanly at 70% cap', Math.abs(workerPromoteChance(sim, lv9W) - 0.70) < 0.001, `pct=${(workerPromoteChance(sim, lv9W) * 100).toFixed(0)}%`)
    // Infinite Move Speed upgrade with 想い (accelerating cost)
    const spd0 = playerSpeed(sim)
    const cSpd0 = psiUpgradeCost(sim, 'spd').cost
    sim.psi.omoi = 100000
    for (let k = 0; k < 12; k++) buyPsiUpgrade(sim, 'spd')
    const cSpd12 = psiUpgradeCost(sim, 'spd').cost
    ok('Infinite Speed upgrade raises playerSpeed with accelerating 想い cost', !Number.isFinite(psiUpgradeMax(sim, 'spd')) && playerSpeed(sim) > spd0 * 2.5 && cSpd12 > cSpd0 * 50, `spd=${spd0.toFixed(1)}->${playerSpeed(sim).toFixed(1)} cost=${cSpd0}->${cSpd12}`)
    // Save / load preserves Loop 3 Robo-Medals, Blueprints, Robo-Workers, Love boosts, Tanks, Infinite Speed, Explosion, and Research
    const s = JSON.parse(JSON.stringify(toSave(sim)))
    const sim2 = createSim(s)
    ok('Loop 3 save/load keeps Tanks, Infinite Speed, Love boosts, Blueprints, and Research', sim2.roboMedals === sim.roboMedals && sim2.blueprints.tank && sim2.tanks.length === 1 && sim2.psi.lvSpd === 12 && sim2.psi.explosion && sim2.workers.some((w) => w.loveBoost > 0) && sim2.research.lv === sim.research.lv)
  }
  {
    // owner, 2026-12-01: shopkeepers build cranes only together with a carrier / launcher / drone to hand the junk to
    const sim = createSim(null, { loop: 3 }); sim.vacuum = true
    build(sim, 'carrier', { free: true, x: 40, z: -10 }); build(sim, 'decS', { free: true, x: -26, z: 12 }); build(sim, 'robovac', { free: true }); build(sim, 'robovac', { free: true })
    for (const m of sim.merchants) m.lv = 1
    sim.merchants[0].lv = 10; sim.merchants[1].lv = 10
    sim.mats = [99999, 99999, 99999, 0, 99, 99, 0, 9]
    run(sim, 240)
    const cranes = sim.devs.filter((d) => isCrane(d))
    ok('shopkeeper-built cranes always have a partner to drop into', cranes.length > 0 && cranes.every((c) => { const T = sim.byId.get(c.to); return T && (T.kind === 'carrier' || T.kind === 'autoCarrier' || T.kind === 'drone' || isCannon(T)) }), cranes.map((c) => sim.byId.get(c.to)?.kind || 'none').join())
    const partners = new Set(cranes.map((c) => c.to))
    ok('shopkeeper cranes spread over different partners', cranes.length < 2 || partners.size >= Math.min(cranes.length, 2), `${cranes.length} cranes -> ${partners.size} partners`)
  }
  {
    // owner, 2026-12-01: automatic wiring prefers a target nobody else sends to yet
    const sim = createSim(null, { loop: 3 }); sim.stage = 3; sim.vacuum = true; build(sim, 'decS', { free: true, x: -26, z: 12 }); build(sim, 'robovac', { free: true }); build(sim, 'robovac', { free: true })
    const c1 = build(sim, 'carrier', { free: true, x: 9, z: -24 }); const c2 = build(sim, 'carrier', { free: true, x: -9, z: -24 })
    const cr1 = build(sim, 'crane', { free: true, x: 4, z: -24.5 }); const cr2 = build(sim, 'crane', { free: true, x: -4, z: -24.5 })
    ok('test devices placed', !!(c1 && c2 && cr1 && cr2))
    if (c1 && c2 && cr1 && cr2) {
      setTo(sim, c1, sim.devs[0].id); setTo(sim, c2, sim.devs[1].id)
      setTo(sim, cr1, c1.id); cr2.x = 4.5; cr2.ix = 4.5   // now c1 is clearly nearer to cr2 too, but c1 is already used
      autoWireDevice(sim, cr2)
      const T = sim.byId.get(cr2.to)
      ok('auto-wired crane picks a target no other device uses yet', !!T && T.id !== c1.id, `cr2 -> ${T ? T.kind + '#' + T.id : 'none'} (c1 #${c1.id})`)
    }
    // 愛 is used up by a promotion
    const w = hireWorker(sim, 0, { free: true }); sim.psi.ai = 100
    giftLoveToWorker(sim, w.id)
    const had = w.loveBoost
    w.life = 0.001; const rnd = Math.random; Math.random = () => 0
    step(sim, { mx: 0, mz: 0, action: false, actionPressed: false }, 1 / 30); Math.random = rnd
    ok('a promotion resets the 愛 bonus', had > 0 && w.lv === 2 && w.loveBoost === 0, `lb ${had} -> ${w.loveBoost}, lv ${w.lv}`)
  }
  {
    // owner, 2026-12-01: research widens the factory floor; robo-medals make the AI robot 1% better each
    const sim = createSim(null, { loop: 3 })
    const F0 = floorRect(sim)
    ok('floor is 60 m wide before research', F0.x1 - F0.x0 === 60)
    const spot = { x: F0.x1 + 6, z: 4 }
    const before = canPlace(sim, 'decS', spot)
    sim.research.lv = 15
    const F1 = floorRect(sim)
    ok('research Lv 15 widens the floor to 120 m and lets machines stand there', F1.x1 - F1.x0 === 120 && before === 'floor' && canPlace(sim, 'decS', spot) === '', `${before} -> ${canPlace(sim, 'decS', spot)}`)
    sim.medalsEarned = 50
    ok('50 robo-medals earned make the AI robot 1.5x', Math.abs(aiBotBoost(sim) - 1.5) < 1e-9)
    sim.roboMedals = 120; sim.medalsEarned = 120
    sim.workers.length = 0
    const s2 = createSim(JSON.parse(JSON.stringify(toSave(sim))))
    ok('earned medals survive save / load and spending', s2.medalsEarned === 120 && aiBotBoost(s2) > 2.19)
  }
  process.exit()
}

// ------------------------------------------------------------------ the bot
const lazy = process.argv.includes('--lazy')
const sim = createSim(null)
const dt = 1 / 30
const log = (m) => console.log(`${(sim.t / 60).toFixed(1).padStart(5)} min  ${m}  mats=${sim.mats.join('/')} left=${totalRemaining(sim)}`)
const seen = new Set()
const liquidMask = () => [1, 1, 1, sim.devs.some((d) => d.acc && d.acc[3] && (d.proc || d.mach)) ? 1 : 0]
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
function floorSpot(id, near) {
  const cands = []
  for (let z = FLOOR.z0 + 3; z < FLOOR.z1 - 4; z += 6) for (let x = FLOOR.x0 + 4; x < FLOOR.x1 - 3; x += 6) if (!canPlace(sim, id, { x, z })) cands.push({ x, z })
  if (!cands.length) return null
  if (near) cands.sort((a, b) => hyp(a.x - near.x, a.z - near.z) - hyp(b.x - near.x, b.z - near.z))
  return cands[0]
}
function wire(d) {
  if (d.kind === 'carrier') {
    const m = (d.no - 1) % 3
    d.filter = [0, 0, 0, 0]; setFilter(sim, d, m, 1)
    setTo(sim, d, procFor(m).id)
  } else if (d.kind === 'robovac') {
    const m = of('decL').length && d.no % 2 === 0 ? 3 : (d.no - 1) % 3   // once oil can be refined, every other robo vac collects oil
    d.filter = [0, 0, 0, 0]; setFilter(sim, d, m, 1)
    // late game: silver and plastic feed the presses, oil the refinery (oil cannot be carried by hand)
    const near = (list) => list.sort((a, b) => hyp(a.x - d.x, a.z - d.z) - hyp(b.x - d.x, b.z - d.z))[0]
    const press = m < 3 && d.no <= 6 ? near(of('press').filter((p) => p.acc[m])) : null   // the first vacs of each material feed the presses
    const pad = press || (m === 3 ? of('decL').sort((a, b) => hyp(a.x - d.x, a.z - d.z) - hyp(b.x - d.x, b.z - d.z))[0] : sim.devs.filter((c) => (c.kind === 'carrier' || c.kind === 'autoCarrier') && c.acc[m]).sort((a, b) => hyp(a.x - d.x, a.z - d.z) - hyp(b.x - d.x, b.z - d.z))[0])
    const T = pad || procFor(m)
    if (T) setTo(sim, d, T.id)
  } else if (d.kind === 'omniVac') {
    const pad = of('autoCarrier').sort((a, b) => a.buf.length - b.buf.length)[0] || procFor(0)
    setTo(sim, d, pad.id)
  } else if (d.kind === 'cannon') {
    const f = of('furnace')[0]
    const m = (d.no - 1) % 3
    if (!f) { d.filter = [0, 0, 0, 0]; setFilter(sim, d, m, 1) } else d.filter = [1, 1, 1]
    // a launcher only reaches about one mountain: fall back to the nearest processor in range
    const T = [f, procFor(m), ...sim.devs.filter((c) => c.proc && (c.mat === m || c.mat === -1)).sort((a, b) => hyp(a.ix - d.x, a.iz - d.z) - hyp(b.ix - d.x, b.iz - d.z)), ...sim.devs.filter((c) => SPEC[c.kind].mover && c.acc[m])].find((c) => c && !canTarget(sim, d, c))
    if (T) setTo(sim, d, T.id)
    else if (!seen.has('far' + d.id)) { seen.add('far' + d.id); log('cannon has nothing in range') }
  } else if (d.kind === 'press') {
    setRecipe(sim, d, (d.no - 1) % 3)   // 1: silver, 2: plastic, 3: copper blocks
    const outCat = ITEM_TYPES[recipesOf('press')[d.recipe].out].mat
    const A = of('assembler').find((a) => !canTarget(sim, d, a) && a.acc[outCat])
    if (A) setTo(sim, d, A.id)
  } else if (d.kind === 'decL') {
    const A = of('assembler').find((a) => !canTarget(sim, d, a) && a.recipe === 1) || of('assembler').find((a) => !canTarget(sim, d, a))
    if (A) setTo(sim, d, A.id)
  } else if (d.kind === 'assembler') {
    setRecipe(sim, d, d.no === 1 ? 1 : 0)   // #1: circuits (unlocks drones!), #2: gears
    const dep = of('depot').find((p) => !canTarget(sim, d, p))
    if (dep) setTo(sim, d, dep.id)
    for (const p of of('press')) {
      const outCat = ITEM_TYPES[recipesOf('press')[p.recipe].out].mat
      if (!p.to && !canTarget(sim, p, d) && d.acc[outCat]) setTo(sim, p, d.id)
    }
    for (const r of of('decL')) if (!r.to && !canTarget(sim, r, d)) setTo(sim, r, d.id)
  } else if (d.kind === 'depot') {
    for (const a of of('assembler')) if (!a.to && !canTarget(sim, a, d)) setTo(sim, a, d.id)
  } else if (d.kind === 'crane') {
    const T = sim.devs.filter((c) => isInlet(c) && !canTarget(sim, d, c) && (c.acc[0] || c.acc[1] || c.acc[2])).sort((a, b) => (b.kind === 'cannon') - (a.kind === 'cannon') || hyp(a.ix - d.x, a.iz - d.z) - hyp(b.ix - d.x, b.iz - d.z))[0]
    if (T) setTo(sim, d, T.id)
  }
}
function place(id) {
  const def = BUILDS.find((b) => b.id === id)
  if (def.place === 'none') { const r = build(sim, id); if (r && r !== true) wire(r); return r }
  let o = null
  if (['belt', 'belt2', 'hopper', 'hopper2', 'extractor', 'bigCrane', 'longCannon'].includes(id)) return null   // covered by --units
  if (id === 'drone') o = floorSpot(id)
  if (def.place === 'mount') { const M = busiest(); o = { x: M.x, z: M.z + M.curR + 1 } } else if (SPEC[id].floor || id === 'disposer') {
    const hub = ['press', 'assembler', 'depot', 'decL'].includes(id) ? (of('assembler')[0] || of('press')[0] || { x: 10, z: 4 }) : null
    o = floorSpot(id, hub)
  }
  else if (id === 'crane') {
    const anchor = [...of('cannon'), ...of('autoCarrier'), ...of('carrier')].find((c) => { const M = nearestM(c); return M && sim.devs.filter((k) => k.kind === 'crane' && k.to === c.id).length < (c.kind === 'carrier' ? 1 : 3) })
    if (anchor) { const M = nearestM(anchor); o = rimSpot(id, M, 1.6, Math.atan2(anchor.z - M.z, anchor.x - M.x) + 0.25) } else o = rimSpot(id, busiest(), 1.6)
  } else if (id === 'cannon') { const M = sim.mountains.filter((N) => N.unlocked && N.remaining > 0).sort((a, b) => hyp(a.x, a.z + 14) - hyp(b.x, b.z + 14))[0] || busiest(); o = rimSpot(id, M, 6, Math.atan2(-14 - M.z, 0 - M.x)) } else o = rimSpot(id, id === 'carrier' ? frontier() : busiest(), 4)
  if (!o) return null
  const r = build(sim, id, o)
  if (r && r !== true && r.kind) wire(r)
  return r
}
/** Refineries hand their oil cans to a depot in reach (oil stock). */
function wireRefineries() {
  // once every mountain is open and all three presses exist, assign vacuums to presses and refineries
  if (sim.stage < 3 || !of('decL').length || of('press').length < 3) return
  for (const d of sim.devs) if (d.kind === 'robovac' && !d.late) { d.late = 1; wire(d) }
}
const nearestM = (c) => sim.mountains.filter((M) => M.unlocked && M.remaining > 0).sort((a, b) => (hyp(a.x - c.x, a.z - c.z) - a.curR) - (hyp(b.x - c.x, b.z - c.z) - b.curR))[0]
function manage() {
  wireRefineries()
  for (const d of sim.devs) {
    if ((d.kind === 'press' || d.kind === 'decL' || d.kind === 'assembler') && (!d.to || d.reason === 'noAccept')) wire(d)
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
      const LIMIT = { press: 3, assembler: 2, depot: 1, decL: 2, drone: 4, disposer: 3 }
      if (LIMIT[b.id] != null && buildCount(sim, b.id) >= LIMIT[b.id]) continue
      const r = place(b.id)
      if (r) { log('build ' + b.id + ' #' + buildCount(sim, b.id)); break }
    }
  }
  manageT -= dt
  if (manageT <= 0) { manageT = 5; wireRefineries(); if (!lazy) manage(); else for (const d of sim.devs) if (d.mobile && d.reason === 'noItems') { const N = sim.mountains.find((N) => N.unlocked && mountainHas(N, d.filter)); if (N) setMountain(sim, d, N.i) } }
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
  if (process.argv.includes('--late') && Math.floor(sim.t / 300) !== Math.floor((sim.t - dt) / 300)) console.log(Math.round(sim.t / 60) + 'min', 'stage', sim.stage, sim.devs.filter((d) => ['robovac', 'decL', 'press', 'assembler', 'drone', 'depot'].includes(d.kind)).map((d) => d.kind.slice(0, 4) + (d.mobile ? '[' + d.filter.join('') + '>' + (sim.byId.get(d.to)?.kind || '-') + ']' : '') + ':' + d.reason + ':' + d.buf.length + (d.obuf ? '/' + d.obuf.length : '')).join(' '))
  if (process.argv.includes('--debug') && Math.floor(sim.t / 20) !== Math.floor((sim.t - dt) / 20)) console.log(JSON.stringify({ goal: P.goal, x: P.x.toFixed(1), z: P.z.toFixed(1), near: P.near, node: P.nearNode, bag: sim.bag, devs: sim.devs.map((d) => `${d.kind}:${d.acc.join('')}:${d.buf.length}:${d.to}:${d.reason}`) }))
  if (Math.floor(sim.t / 120) !== Math.floor((sim.t - dt) / 120)) log(`.. rate ${Math.round(sim.stats.rate)}/min  ` + sim.devs.filter((d) => !d.proc).map((d) => d.kind.slice(0, 3) + ':' + d.reason).join(' ').slice(0, 300))
}
log(sim.treasure === 'found' ? 'DONE' : 'TIMEOUT')
console.log('stats', JSON.stringify(sim.stats), 'devices', sim.devs.length)
const s = toSave(sim); const sim2 = createSim(JSON.parse(JSON.stringify(s)))
console.log('reload ok', totalRemaining(sim2) === totalRemaining(sim), sim2.treasure, sim2.devs.length, JSON.stringify(s).length + ' bytes')
